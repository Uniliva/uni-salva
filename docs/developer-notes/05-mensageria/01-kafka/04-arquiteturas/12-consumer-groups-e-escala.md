---
title: "Consumer groups e escalabilidade"
sidebar_label: "👥 Consumer groups e escala"
description: "Como escalar o consumo no Kafka: consumer groups, relação com partições, rebalance, static membership, commit de offset e escala por lag."
sidebar_position: 12
tags: [kafka, consumer-group, rebalance, escalabilidade, lag]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Consumers com o mesmo `group.id` **dividem as partições** do tópico: cada partição vai para **um** consumer do grupo. Grupos diferentes são independentes e cada um lê tudo. Escalar o consumo é aumentar consumers (até o número de partições) e manter o *rebalance* sob controle.
:::

## Quando usar

- O processamento de um serviço não acompanha o volume e você precisa de mais instâncias.
- Vários serviços leem o mesmo tópico, cada um no seu ritmo.
- As reinicializações e deploys causam pausas no consumo por rebalance.

## Desenho da arquitetura

![Diagrama: o tópico pedidos com 6 partições é lido por dois consumer groups independentes; o grupo faturamento tem 3 consumers com 2 partições cada e o grupo analytics tem 1 consumer lendo todas; notas explicam a regra de uma partição por consumer no grupo e o rebalance](./assets/consumer-groups.svg)

Fonte editável: [consumer-groups.drawio](./assets/consumer-groups.drawio).

## Conceitos-chave

- **Máximo útil de consumers = nº de partições.** Consumers além disso ficam ociosos (mas servem de reserva para falha).
- **Lag**: diferença entre o último offset gravado e o offset confirmado pelo grupo. É o indicador principal para escalar.
- **Rebalance**: redistribuição de partições quando consumers entram, saem ou caem. Durante o protocolo clássico "eager", o grupo todo pode pausar.
- **Estratégias de atribuição**: o *assignor* cooperativo (`CooperativeStickyAssignor`) move só o necessário e evita parar tudo.
- **Protocolo novo de consumer (KIP-848)**: no Kafka 4.0 está disponível como GA, com rebalance mais leve, ativado no cliente por `group.protocol=consumer` (confirmar o padrão na sua versão de cliente e broker).
- **Membership estática** (`group.instance.id`): o consumer mantém suas partições se voltar dentro do `session.timeout.ms`, evitando rebalance em reinício rápido.

## Componentes

| Componente | Papel |
| ---------- | ----- |
| `group.id` | Identifica o grupo; um por serviço |
| `max.poll.records` e `max.poll.interval.ms` | Tamanho do lote e tempo máximo entre `poll()`; excedido causa saída do grupo |
| `session.timeout.ms` e heartbeat | Detecção de consumer morto |
| `enable.auto.commit` e commit manual | Controle de quando o offset avança |
| `auto.offset.reset` | De onde começar sem offset (`earliest` ou `latest`) |
| Concorrência (Spring `concurrency`) | Várias threads de consumer na mesma instância |
| HPA ou KEDA | Escala as instâncias pelo lag |

## Exemplo

Listener com concorrência, commit manual após processar e *static membership*:

```java title="PedidoListener.java"
// 3 threads de consumer nesta instância; cada uma pega suas partições
@KafkaListener(topics = "pedidos.pedido-criado.v1", groupId = "faturamento", concurrency = "3")
public void processar(PedidoCriado evento, Acknowledgment ack) {
    faturamentoService.gerarFatura(evento);
    ack.acknowledge();                      // commit do offset só depois de processar (pelo menos uma vez)
}
```

```yaml title="application.yml"
spring:
  kafka:
    listener:
      ack-mode: manual                      # commit manual com Acknowledgment
    consumer:
      enable-auto-commit: false
      max-poll-records: 200
      properties:
        # mantém as partições se a instância reiniciar rápido (um id fixo por instância)
        group.instance.id: <faturamento-${HOSTNAME}>
        session.timeout.ms: 45000
        partition.assignment.strategy: org.apache.kafka.clients.consumer.CooperativeStickyAssignor
```

Observar o lag do grupo:

```shell title="ver lag por partição"
kafka-consumer-groups.sh --bootstrap-server <broker:9092> --describe --group faturamento
```

Saída esperada (resumida):

```text
GROUP        TOPIC                      PARTITION  CURRENT-OFFSET  LOG-END-OFFSET  LAG
faturamento  pedidos.pedido-criado.v1   0          1520            1523            3
```

## Trade-offs

| Critério | Mais consumers (até as partições) | Paralelismo dentro do consumer | Mais partições |
| -------- | --------------------------------- | ------------------------------ | -------------- |
| Mantém a ordem por chave | Sim | **Não**, a menos que particione por chave | Sim (com cuidado) |
| Esforço | Baixo (escala instâncias) | Médio (controle de commit) | Médio (mudança no tópico) |
| Limite | Nº de partições | CPU e memória da instância | Custo no broker e rebalance |
| Risco | Rebalance mais frequente | Offset commitado antes de terminar | Quebra mapeamento de chaves |

## Dicas e armadilhas

- Processamento lento + `max.poll.interval.ms` curto = o consumer é expulso do grupo e entra em loop de rebalance.
- Faça o commit **depois** de processar; para efeitos externos, torne o consumidor [idempotente](./10-idempotencia-e-exactly-once.md).
- Escale por **lag** (HPA/KEDA), não por CPU, quando o gargalo é o consumo.
- Em Kubernetes, use `group.instance.id` estável (StatefulSet ou nome do pod) e `terminationGracePeriodSeconds` suficiente para fechar o consumer com `close()`.
- Se precisa de mais paralelismo que partições sem perder a ordem por chave, processe com um pool de threads **por chave** dentro do consumer, ou aumente partições (veja [Particionamento](./11-particionamento-e-chaves.md)).
- *Share groups* (KIP-932) trazem semântica de fila com mais consumers que partições; recurso novo do Kafka 4.x, confirmar maturidade antes de adotar.

## Referências

- [Kafka: configuração do consumer](https://kafka.apache.org/documentation/#consumerconfigs)
- [Kafka: protocolo de rebalance do consumer (KIP-848)](https://kafka.apache.org/documentation/#consumer_rebalance_protocol)
- [Kafka: notas de upgrade (4.0 e share groups)](https://kafka.apache.org/documentation/#upgrade)
- [Kafka: design do consumer](https://kafka.apache.org/documentation/#design)
