---
title: "Event sourcing e CQRS"
sidebar_label: "🧾 Event sourcing e CQRS"
description: "Usar o Kafka como log de eventos (event sourcing) e separar escrita e leitura (CQRS): desenho, configuração de retenção e limites."
sidebar_position: 5
tags: [kafka, event-sourcing, cqrs, projecao]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Em **event sourcing**, o estado não é guardado como "valor atual": guarda-se a **sequência de eventos** e o estado é recalculado a partir dela. **CQRS** separa o modelo de escrita (comandos) dos modelos de leitura (projeções). O Kafka serve bem como log de eventos e como canal para alimentar as projeções, com alguns limites que vale conhecer.
:::

## Quando usar

- Você precisa de **auditoria completa** e de saber "como chegamos a este estado".
- Quer reconstruir ou criar novas visões dos dados relendo o histórico (*replay*).
- Escrita e leitura têm necessidades muito diferentes (ex.: escreve normalizado, lê em Elasticsearch ou cache).

Não use como padrão para todo CRUD: é uma decisão cara.

## Desenho da arquitetura

![Diagrama: o cliente envia comandos à API de comandos, que acrescenta eventos ao tópico de eventos; um projetor consome o tópico e atualiza o banco de leitura, consultado pela API de consultas](./assets/event-sourcing-cqrs.svg)

Fonte editável: [event-sourcing-cqrs.drawio](./assets/event-sourcing-cqrs.drawio).

## Componentes

| Componente | Papel |
| ---------- | ----- |
| API de comandos | Valida a regra de negócio e produz o evento |
| Tópico de eventos | Log imutável por agregado; chave = id do agregado |
| Projetor | Consumer ou Kafka Streams que monta o modelo de leitura |
| Banco de leitura | Visão otimizada para consulta (SQL, Elasticsearch, Redis) |
| Tópico compactado (opcional) | Guarda o último estado por chave, útil como *snapshot* |
| Event store (alternativa) | Banco com controle de versão do agregado, com Kafka só como canal |

## Exemplo

Tópico de eventos que **não apaga** por tempo (retenção infinita) e tópico de estado compactado (último valor por chave):

```shell title="criar os tópicos"
# Log de eventos: guarda tudo, sem expirar
kafka-topics.sh --bootstrap-server <broker:9092> --create --topic pedidos.eventos.v1 \
  --partitions 6 --replication-factor 3 \
  --config retention.ms=-1 --config min.insync.replicas=2

# Estado atual por pedido: compactado, mantém só a última mensagem de cada chave
kafka-topics.sh --bootstrap-server <broker:9092> --create --topic pedidos.estado.v1 \
  --partitions 6 --replication-factor 3 \
  --config cleanup.policy=compact
```

Projetor simples com Kafka Streams, que reduz os eventos a um estado por pedido (esboço):

```java title="PedidoProjecao.java"
// Para cada pedido (chave), aplica o evento sobre o estado anterior
KTable<String, PedidoEstado> estado = builder
    .<String, PedidoEvento>stream("pedidos.eventos.v1")
    .groupByKey()
    .aggregate(PedidoEstado::new,
               (id, evento, atual) -> atual.aplicar(evento),
               Materialized.as("pedido-estado-store"));

// Publica o estado atual no tópico compactado e alimenta o banco de leitura
estado.toStream().to("pedidos.estado.v1");
```

## Trade-offs

| Critério | Event sourcing + CQRS | CRUD tradicional |
| -------- | --------------------- | ---------------- |
| Auditoria | Completa, nativa | Precisa de tabela de histórico |
| Novas visões | Relendo o log | Migração de dados |
| Consistência na leitura | **Eventual** (projeção atrasa) | Imediata |
| Complexidade | Alta: versionar eventos, projeções, replay | Baixa |
| Evolução de eventos | Eventos antigos valem para sempre (*upcasting*) | Migração de colunas |
| Concorrência na escrita | Kafka **não** tem escrita condicional por versão | Transação e lock otimista no banco |

:::warning Atenção
O Kafka não faz *append* condicional ("só grave se a versão do agregado ainda for N"). Para garantir uma regra por agregado sem conflito, use um único escritor por partição/chave, ou um event store em banco com controle de versão e publique no Kafka com [outbox](./06-outbox-e-cdc.md).
:::

## Dicas e armadilhas

- Eventos são o contrato mais difícil de mudar: pense em [compatibilidade](./03-evolucao-de-schemas.md) com `BACKWARD_TRANSITIVE`, pois o replay lê tudo.
- Reconstruir projeções do offset 0 leva tempo; planeje *snapshots* (tópico compactado) para partir de um estado intermediário.
- Apagar dado pessoal em log imutável é difícil; considere criptografar campos por titular e descartar a chave (confirmar a prática com jurídico e segurança).
- Em CQRS, avise a interface de que a leitura pode estar um pouco atrasada.
- Retenção infinita aumenta disco e tempo de recuperação; avalie o armazenamento em camadas (*tiered storage*), conforme a versão e a distribuição (confirmar).

## Referências

- [Martin Fowler: Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html)
- [Martin Fowler: CQRS](https://martinfowler.com/bliki/CQRS.html)
- [microservices.io: Event sourcing](https://microservices.io/patterns/data/event-sourcing.html)
- [microservices.io: CQRS](https://microservices.io/patterns/data/cqrs.html)
- [Kafka: log compaction](https://kafka.apache.org/documentation/#compaction)
