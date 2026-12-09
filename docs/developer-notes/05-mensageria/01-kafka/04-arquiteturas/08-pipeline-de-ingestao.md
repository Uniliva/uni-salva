---
title: "Pipeline de ingestão de dados"
sidebar_label: "🚰 Pipeline de ingestão"
description: "Como usar Kafka e Kafka Connect para levar dados de várias fontes a data lake, warehouse e busca, com camadas raw e curated."
sidebar_position: 8
tags: [kafka, kafka-connect, ingestao, cdc, data-lake]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
O Kafka vira o **ponto central** entre quem produz dados e quem consome. **Kafka Connect** move dados de fontes para o Kafka (*source*) e do Kafka para destinos (*sink*) **sem código**, só com configuração. No meio, tópicos *raw* guardam o dado bruto e tópicos *curated* guardam o dado tratado.
:::

## Quando usar

- Vários sistemas precisam receber os mesmos dados (lake, warehouse, busca, cache) e você quer evitar integração ponto a ponto.
- Replicar mudanças de bancos (CDC) para análise ou outros serviços.
- Coletar logs, eventos de aplicação e telemetria em volume.

## Desenho da arquitetura

![Diagrama: fontes (aplicações, bancos via CDC, logs e IoT) entram por conectores source no Kafka, onde passam pelos tópicos raw, são tratados por Streams ou ksqlDB e vão para tópicos curated; conectores sink entregam ao data lake, ao data warehouse e à busca](./assets/pipeline-ingestao.svg)

Fonte editável: [pipeline-ingestao.drawio](./assets/pipeline-ingestao.drawio).

## Componentes

| Componente | Papel |
| ---------- | ----- |
| Kafka Connect (modo distribuído) | Roda conectores e distribui tarefas entre *workers* |
| Conector *source* | Lê da fonte e escreve no Kafka (ex.: Debezium para bancos) |
| Conector *sink* | Lê do Kafka e escreve no destino (S3, JDBC, Elasticsearch, warehouse) |
| *Converters* | Serializam chave e valor (Avro com Schema Registry, JSON) |
| *SMTs* (*Single Message Transforms*) | Pequenas transformações por mensagem (renomear, mascarar, rotear) |
| Tópicos `raw.*` e `curated.*` | Camadas: bruto, sem perda; tratado, com contrato estável |
| Streams ou ksqlDB | Limpeza, enriquecimento e agregação entre as camadas |

## Exemplo

Conector *sink* para gravar um tópico em arquivos Parquet no S3 (nomes de classe e propriedades conforme o conector da Confluent; confirmar a versão e a licença):

```json title="s3-sink.json"
{
  "name": "pedidos-s3-sink",
  "config": {
    "connector.class": "io.confluent.connect.s3.S3SinkConnector",
    "topics": "curated.pedidos",
    "s3.bucket.name": "<bucket-do-lake>",
    "s3.region": "<regiao>",
    "storage.class": "io.confluent.connect.s3.storage.S3Storage",
    "format.class": "io.confluent.connect.s3.format.parquet.ParquetFormat",
    "flush.size": "10000",

    "value.converter": "io.confluent.connect.avro.AvroConverter",
    "value.converter.schema.registry.url": "<url-do-registry>",

    "errors.tolerance": "all",
    "errors.deadletterqueue.topic.name": "dlq.pedidos-s3-sink",
    "errors.deadletterqueue.context.headers.enable": "true"
  }
}
```

Registrar o conector pela API REST do Connect:

```shell title="criar o conector"
curl -s -X POST -H "Content-Type: application/json" \
  --data @s3-sink.json <url-do-connect>/connectors
```

## Trade-offs

| Critério | Connect + Kafka | Scripts e ETL ponto a ponto | Batch periódico (ex.: dump diário) |
| -------- | --------------- | --------------------------- | ---------------------------------- |
| Latência | Segundos | Variável | Horas |
| Reuso | Um dado serve vários destinos | Uma integração por destino | Uma por destino |
| Código próprio | Pouco (config) | Muito | Médio |
| Reprocessamento | Relendo o tópico | Refazer a extração | Refazer a carga |
| Operação | Cluster Connect e conectores | Muitos scripts | Agendador |
| Garantia de entrega | Pelo menos uma vez (exactly-once depende do conector) | Depende | Depende |

## Dicas e armadilhas

- Guarde o **dado bruto** em `raw.*` sem tratar: dá para refazer o tratamento depois.
- Publique o contrato no `curated.*` e evolua com [compatibilidade](./03-evolucao-de-schemas.md); mudanças no schema chegam aos sinks (colunas novas, tabelas).
- Em *sinks*, `errors.tolerance=all` com DLQ evita que um registro ruim pare o conector; monitore a DLQ (o recurso de DLQ do Connect vale para conectores *sink*).
- Conectores gravam em lote (`flush.size`, intervalos): isso define a latência de chegada ao destino.
- Mascare dados pessoais com SMT ou no tratamento antes do lake (confirmar a política da empresa).
- Dimensione `tasks.max` pelo número de partições; mais tarefas que partições ficam ociosas.

## Referências

- [Kafka Connect (documentação oficial)](https://kafka.apache.org/documentation/#connect)
- [Kafka Connect: tratamento de erros e DLQ](https://kafka.apache.org/documentation/#connect_errorreporting)
- [Debezium: documentação](https://debezium.io/documentation/)
- [Confluent: serdes e converters com Schema Registry](https://docs.confluent.io/platform/current/schema-registry/fundamentals/serdes-develop/index.html)
