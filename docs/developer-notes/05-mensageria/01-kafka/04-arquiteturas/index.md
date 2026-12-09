---
title: "Boas arquiteturas com Kafka"
sidebar_label: "🏗️ Visão geral"
description: "Mapa das arquiteturas mais usadas com Apache Kafka: eventos entre microsserviços, Avro e Schema Registry, evolução de schemas, event sourcing, outbox, Streams, pipelines, retry, exactly-once, partições e performance."
sidebar_position: 0
tags: [kafka, arquitetura, avro, schema-registry, eventos]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Notas curtas de consulta sobre **qual arquitetura usar com Kafka para cada problema**, incluindo contratos de dados com **Avro e Schema Registry** (e Protobuf e JSON Schema em comparação). Cada nota traz quando usar, o desenho, os componentes, um exemplo curto e uma seção de **trade-offs**. Escrevi com minhas palavras a partir da documentação oficial (links no fim de cada nota). Os conceitos básicos estão em [Guia Kafka](../01%20-%20Tutorial.md) e os comandos em [Kafka: comandos úteis](../03%20-%20Comandos.md).
:::

## Como escolher

Primeiro responda: o que o Kafka vai ser para este sistema? **Barramento de eventos** entre serviços, **fonte da verdade** (log de eventos), **motor de processamento** (streams) ou **esteira de dados** para outros sistemas? A partir daí, as três decisões que mais pesam são o contrato (schema), a chave de partição e a semântica de entrega.

```mermaid
flowchart TD
    A[O que o Kafka será aqui?] --> B[Barramento entre serviços]
    A --> C[Log como fonte da verdade]
    A --> D[Processamento contínuo]
    A --> E[Esteira de dados]
    B --> B1[Eventos entre microsserviços]
    B --> B2[Gravar no banco e publicar: outbox + CDC]
    C --> C1[Event sourcing e CQRS]
    D --> D1[Kafka Streams]
    E --> E1[Pipeline de ingestão com Connect]
    A --> F[Em qualquer caso]
    F --> F1[Contrato: Avro + Schema Registry]
    F --> F2[Falhas: retry e DLQ]
    F --> F3[Entrega: idempotência e exactly-once]
    F --> F4[Escala: chave, partições e consumer groups]
```

## As notas desta seção

| Nota | Para quando |
| ---- | ----------- |
| [Eventos entre microsserviços](./01-eventos-entre-microsservicos.md) | Pub/sub e fan-out entre serviços independentes |
| [Avro e Schema Registry](./02-avro-e-schema-registry.md) | Contrato de dados versionado e mensagens compactas |
| [Evolução e compatibilidade de schemas](./03-evolucao-de-schemas.md) | Mudar o evento sem quebrar producers e consumers |
| [Avro, Protobuf ou JSON Schema](./04-avro-protobuf-json-schema.md) | Escolher o formato de serialização |
| [Event sourcing e CQRS](./05-event-sourcing-cqrs.md) | Log de eventos como fonte da verdade e leitura separada |
| [Outbox e CDC com Debezium](./06-outbox-e-cdc.md) | Gravar no banco e publicar evento sem perder consistência |
| [Processamento com Kafka Streams](./07-kafka-streams.md) | Agregações, joins e janelas em tempo real |
| [Pipeline de ingestão de dados](./08-pipeline-de-ingestao.md) | Levar dados de fontes para lake, warehouse e busca |
| [Retry e DLQ](./09-retry-e-dlq.md) | Tratar falhas sem travar o consumo |
| [Idempotência e exactly-once](./10-idempotencia-e-exactly-once.md) | Evitar duplicidade e efeitos repetidos |
| [Particionamento e chaves](./11-particionamento-e-chaves.md) | Garantir ordem e distribuir carga |
| [Consumer groups e escalabilidade](./12-consumer-groups-e-escala.md) | Escalar o consumo e entender rebalance |
| [Cargas pesadas e baixa latência](./13-cargas-pesadas-e-baixa-latencia.md) | Ajustar vazão e latência |

## Resumo comparativo

Notas de 1 (pior) a 5 (melhor) são minha avaliação relativa, só para comparar. Não são medições; os detalhes estão em cada nota.

| Arquitetura | Desacoplamento | Consistência forte | Complexidade (5 = simples) | Reprocessamento | Quando é a escolha certa |
| ----------- | :------------: | :----------------: | :------------------------: | :-------------: | ------------------------ |
| Pub/sub entre microsserviços | 5 | 2 | 4 | 4 | Vários consumidores independentes |
| Outbox + CDC | 5 | 4 | 3 | 4 | Banco e evento precisam andar juntos |
| Event sourcing + CQRS | 4 | 3 | 1 | 5 | Auditoria total e múltiplas visões |
| Kafka Streams | 3 | 3 | 3 | 4 | Agregação e join contínuos |
| Pipeline com Connect | 4 | 2 | 4 | 4 | Integrar sistemas sem escrever código |
| Retry + DLQ | n/a | n/a | 3 | 4 | Falhas parciais no consumo |
| Exactly-once (transações) | n/a | 4 | 2 | 4 | Kafka para Kafka sem duplicar |

## Princípios que valem para todas

- **Contrato primeiro:** schema registrado, compatibilidade definida (padrão `BACKWARD`) e checagem no CI antes de publicar.
- **Chave é decisão de arquitetura:** a chave define ordem e distribuição; escolha antes do primeiro evento em produção.
- **Entrega é pelo menos uma vez por padrão:** projete consumidores **idempotentes** e só use transações quando o fluxo for Kafka para Kafka.
- **Falha é normal:** separe erro transitório de erro de dado, use retry com limite e DLQ com alerta.
- **Meça o lag:** o atraso do consumer group é o principal indicador de saúde do consumo.
- **Um evento é uma API pública:** versione o nome do tópico ou o schema e documente o dono.

:::tip Regra prática
Comece com **um tópico, chave por agregado, Avro com Schema Registry e consumidores idempotentes**. Só adicione Streams, transações ou event sourcing quando houver um requisito que peça isso. Cada peça extra cobra em operação.
:::

## Referências

- [Documentação oficial do Apache Kafka](https://kafka.apache.org/documentation/)
- [Kafka: design (semânticas de entrega e transações)](https://kafka.apache.org/documentation/#design)
- [Kafka Streams](https://kafka.apache.org/documentation/streams/)
- [Confluent: Schema Registry](https://docs.confluent.io/platform/current/schema-registry/index.html)
- [Debezium: Outbox Event Router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html)
- [microservices.io: padrões de microsserviços](https://microservices.io/patterns/index.html)
