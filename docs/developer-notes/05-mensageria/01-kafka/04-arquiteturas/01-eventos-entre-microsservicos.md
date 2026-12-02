---
title: "Eventos entre microsserviços"
sidebar_label: "📣 Eventos entre microsserviços"
description: "Como usar Kafka como barramento de eventos (pub/sub) entre microsserviços: tópicos, consumer groups, tipos de evento e trade-offs."
sidebar_position: 1
tags: [kafka, eventos, microsservicos, pubsub]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Um serviço **publica um fato** que já aconteceu (ex.: *pedido criado*) em um tópico; qualquer número de serviços **assina** por conta própria, cada um com seu *consumer group*. O produtor não conhece os consumidores. É o uso mais comum do Kafka.
:::

## Quando usar

- Um evento interessa a vários serviços (faturamento, estoque, notificação, analytics) e você não quer o produtor chamando cada um por HTTP.
- Consumidores novos precisam aparecer sem mexer no produtor, inclusive lendo o **histórico** (o Kafka guarda as mensagens pela retenção).
- Cada consumidor tem ritmo próprio e pode ficar fora do ar sem perder eventos.

## Desenho da arquitetura

![Diagrama: serviço de pedidos publica no tópico pedidos.pedido-criado.v1, que é lido por quatro consumer groups independentes (faturamento, estoque, notificações e analytics); o Schema Registry guarda o contrato do evento](./assets/eventos-microsservicos.svg)

Fonte editável: [eventos-microsservicos.drawio](./assets/eventos-microsservicos.drawio).

### Tipos de evento

| Tipo | O que carrega | Bom para | Cuidado |
| ---- | ------------- | -------- | ------- |
| Notificação | Só o id e o tipo do fato | Evento pequeno, consumidor consulta a origem | Volta a acoplar por chamada síncrona e depende da origem estar no ar |
| Estado transferido (*event-carried state transfer*) | Os dados necessários para o consumidor agir | Consumidor autônomo, mantém cópia local | Evento maior e contrato mais sensível a mudanças |
| Evento de domínio | Fato do negócio com intenção clara (`PedidoPago`) | Modelagem orientada a domínio | Exige nomear bem e versionar |

:::tip Dica
Eventos são **fatos no passado** (`PedidoCriado`), não comandos (`CriarPedido`). Comando tem um destinatário; evento tem zero ou mais interessados.
:::

## Componentes

| Componente | Papel |
| ---------- | ----- |
| Tópico | Log particionado do evento; nome estável e versionado, ex.: `pedidos.pedido-criado.v1` |
| Chave da mensagem | Id do agregado (id do pedido): garante ordem por pedido |
| Producer | Serializa (Avro) e publica; idempotente e com `acks=all` |
| Consumer group | Um por serviço assinante; escala por partições |
| Schema Registry | Contrato do evento ([Avro e Schema Registry](./02-avro-e-schema-registry.md)) |
| Cabeçalhos (*headers*) | Metadados: id do evento, correlation id, origem |

## Exemplo

Evento com envelope mínimo (id, tipo, momento) e dados do pedido, em Avro:

```json title="pedido-criado.avsc"
{
  "type": "record",
  "name": "PedidoCriado",
  "namespace": "br.com.exemplo.pedidos",
  "fields": [
    {"name": "eventId", "type": "string"},
    {"name": "occurredAt", "type": {"type": "long", "logicalType": "timestamp-millis"}},
    {"name": "pedidoId", "type": "string"},
    {"name": "clienteId", "type": "string"},
    {"name": "valorTotal", "type": {"type": "bytes", "logicalType": "decimal", "precision": 12, "scale": 2}}
  ]
}
```

Producer e consumer com Spring Kafka (a chave é o id do pedido; o `groupId` identifica o serviço):

```java title="PedidoPublisher.java"
// Publica usando o id do pedido como chave: eventos do mesmo pedido ficam na mesma partição
public void publicar(PedidoCriado evento) {
    kafkaTemplate.send("pedidos.pedido-criado.v1", evento.getPedidoId().toString(), evento);
}
```

```java title="FaturamentoListener.java"
// Cada serviço usa um groupId próprio, então todos recebem todos os eventos
@KafkaListener(topics = "pedidos.pedido-criado.v1", groupId = "faturamento")
public void aoCriar(PedidoCriado evento) {
    // consumidor idempotente: o mesmo eventId pode chegar mais de uma vez
    faturamentoService.gerarFatura(evento);
}
```

## Trade-offs

| Critério | Pub/sub com Kafka | Chamada REST direta | Fila tradicional (RabbitMQ, SQS) |
| -------- | ----------------- | ------------------- | -------------------------------- |
| Acoplamento | Baixo: produtor não conhece consumidores | Alto | Baixo a médio |
| Novo consumidor com histórico | Sim, relendo o log | Não | Em geral não (mensagem some após consumo) |
| Ordem | Por partição (chave) | Não se aplica | Por fila, varia por produto |
| Consistência | Eventual | Imediata | Eventual |
| Operação | Cluster para operar (ou serviço gerenciado) | Nenhuma extra | Média |
| Roteamento complexo por regra | Limitado (tópicos e filtros no consumidor) | Livre | Forte (exchanges no RabbitMQ) |

:::warning Atenção
Publicar o evento **e** gravar no banco são duas escritas separadas. Se uma falhar, o sistema fica inconsistente. A solução é o [Outbox e CDC](./06-outbox-e-cdc.md).
:::

## Dicas e armadilhas

- Defina o **dono do tópico** e a política de compatibilidade; evento é API pública.
- Não faça consumidor chamar de volta o produtor para cada evento (vira acoplamento síncrono disfarçado).
- Um tópico por tipo de evento costuma ser mais claro; um tópico por agregado com vários tipos preserva a ordem entre tipos (veja `RecordNameStrategy` em [Avro e Schema Registry](./02-avro-e-schema-registry.md)).
- Não coloque dados sensíveis em claro; considere criptografia de campo ou tokenização (confirmar a política da empresa).
- Se o consumo precisa de resposta imediata ao usuário, Kafka não é o caminho principal; use síncrono.

## Referências

- [Apache Kafka: introdução e casos de uso](https://kafka.apache.org/documentation/#intro_usecases)
- [microservices.io: Domain event](https://microservices.io/patterns/data/domain-event.html)
- [Martin Fowler: What do you mean by Event-Driven?](https://martinfowler.com/articles/201701-event-driven.html)
- [Confluent: Schema Registry](https://docs.confluent.io/platform/current/schema-registry/index.html)
