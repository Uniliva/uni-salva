---
title: "Eventos e streaming"
sidebar_label: "📡 Eventos e streaming"
description: "Quando usar SNS com SQS (fan-out), EventBridge ou Kinesis para integrar serviços e processar fluxos de alto volume."
sidebar_position: 6
tags: [aws, sns, sqs, eventbridge, kinesis, eventos, streaming]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Dois problemas diferentes: **mensageria** (um evento, vários consumidores independentes: SNS + SQS ou EventBridge) e **streaming** (fluxo ordenado, reprocessável e de volume alto: Kinesis). Escolha por necessidade de comunicação, não por aplicação.
:::

## Quando usar

- **Fan-out:** um pedido criado precisa avisar faturamento, estoque e notificação sem que um conheça o outro.
- **Roteamento por regra:** eventos de serviços AWS e SaaS filtrados e entregues a alvos (EventBridge).
- **Streaming:** cliques, telemetria, logs e CDC, com ordem por chave, *replay* e consumidores em tempo real.

## Desenho da arquitetura

![Diagrama: em cima, um serviço publica no SNS que distribui para três filas SQS com consumidores independentes; embaixo, eventos entram no Kinesis Data Streams, processados por Lambda ou Flink e entregues pelo Firehose ao data lake no S3](./assets/eventos-streaming.svg)

Fonte editável: [eventos-streaming.drawio](./assets/eventos-streaming.drawio).

### Escolha rápida

| Necessidade | Serviço |
| ----------- | ------- |
| Fila de trabalho, um consumidor por mensagem, retry e DLQ | SQS |
| Um evento para muitos assinantes, com filtro | SNS (+ SQS por assinante) |
| Roteamento por regra, eventos de serviços AWS e SaaS, replay | EventBridge |
| Fluxo ordenado por partição, alto volume, vários leitores, replay | Kinesis Data Streams |

O padrão **SNS para várias filas SQS** dá a cada consumidor seu próprio buffer, DLQ e ritmo; um consumidor lento não afeta os outros.

## Componentes

| Componente | Papel | Equivalente Azure / GCP |
| ---------- | ----- | ----------------------- |
| SNS | Pub/sub com filtros | Event Grid / Service Bus topics / Pub/Sub |
| SQS | Buffer por consumidor | Service Bus queues / Pub/Sub subscriptions |
| EventBridge | Bus de eventos com regras e *pipes* | Event Grid / Eventarc |
| Kinesis Data Streams | Log de eventos particionado | Event Hubs / Pub/Sub |
| Firehose | Entrega em lote ao S3 e analítico | Event Hubs Capture / Dataflow |

## Trade-offs

| Critério | Fan-out (SNS+SQS) | EventBridge | Kinesis |
| -------- | ----------------- | ----------- | ------- |
| Latência | Baixa (dezenas de ms a poucos s) | Baixa a média | Muito baixa (ms a s) |
| Ordem | Não garantida (FIFO tem limites) | Não garantida | Garantida **por shard** |
| Replay | Não | Sim, com *archive* | Sim, dentro da retenção |
| Custo | Muito baixo por mensagem | Baixo por evento | Cobra capacidade (shards) ou sob demanda: custo base maior |
| Complexidade | Baixa | Baixa a média | Maior: *shards*, chaves, checkpoint, *hot shards* |
| Operação | Mínima | Mínima | Média: monitorar iterator age e throttling |

:::warning Atenção
Kinesis ordena **dentro de um shard**. Uma chave de partição ruim cria um *hot shard* e vira gargalo. Se você só quer uma fila de trabalho, SQS é mais simples e barato.
:::

## Dicas e armadilhas

- Eventos devem ser **idempotentes** e carregar um id de evento único.
- Versione o esquema do evento; mudanças quebram consumidores silenciosamente.
- Defina DLQ por assinante, não uma só para tudo.
- Não use EventBridge para vazão altíssima de dados brutos; para isso, streaming.
- No GCP, o Pub/Sub cobre tanto pub/sub quanto streaming; na AWS são serviços separados.

## Referências

- [Guia de decisão: serviços de integração de aplicações](https://docs.aws.amazon.com/decision-guides/latest/application-integration-on-aws-how-to-choose/application-integration-on-aws-how-to-choose.html)
- [SQS, SNS ou EventBridge?](https://docs.aws.amazon.com/decision-guides/latest/sns-or-sqs-or-eventbridge/sns-or-sqs-or-eventbridge.html)
- [Google Cloud: event-driven architecture com Pub/Sub](https://docs.cloud.google.com/solutions/event-driven-architecture-pubsub)
