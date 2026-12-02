---
title: "Processamento com Kafka Streams"
sidebar_label: "🌊 Kafka Streams"
description: "Quando usar Kafka Streams para agregações, joins e janelas em tempo real: topologia, state store, escala por partição e exactly-once."
sidebar_position: 7
tags: [kafka, kafka-streams, streaming, ksqldb]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
**Kafka Streams** é uma **biblioteca Java** (não um cluster separado) para transformar, agregar e juntar fluxos do Kafka em tempo real. A aplicação é um serviço comum: lê tópicos, mantém estado local e escreve em outros tópicos. Escala rodando mais instâncias.
:::

## Quando usar

- Agregações contínuas (contagem por cliente, total por hora) e *joins* entre fluxos ou com tabelas.
- Enriquecer eventos com dados de referência (tópico compactado como tabela).
- Processar de Kafka para Kafka com **exactly-once** ([Idempotência e exactly-once](./10-idempotencia-e-exactly-once.md)).
- Você quer um serviço simples de implantar, sem cluster de processamento à parte.

## Desenho da arquitetura

![Diagrama: tópicos de entrada alimentam a aplicação Kafka Streams, que tem topologia, state store local em RocksDB, tópico changelog com backup do estado e tasks por partição, e escreve em um tópico de saída](./assets/kafka-streams.svg)

Fonte editável: [kafka-streams.drawio](./assets/kafka-streams.drawio).

## Conceitos-chave

- **KStream**: fluxo de eventos (cada registro é um fato independente).
- **KTable**: tabela com o último valor por chave (vem de tópico compactado ou de agregação).
- **GlobalKTable**: tabela inteira replicada em todas as instâncias (dados de referência pequenos).
- **Operações sem estado** (`filter`, `map`): baratas. **Com estado** (`count`, `aggregate`, `join`, janelas): usam *state store*.
- **State store**: banco local (RocksDB) com cópia no Kafka em um **tópico changelog**; se a instância cai, outra reconstrói o estado a partir dele.
- **Task**: unidade de trabalho, uma por partição de entrada; o paralelismo máximo é o número de partições.
- **Co-particionamento**: para fazer *join*, os tópicos precisam ter a mesma chave e o mesmo número de partições; mudar a chave cria um **tópico de repartição**.

## Componentes

| Componente | Papel |
| ---------- | ----- |
| `StreamsBuilder` e topologia | Define o fluxo de processamento |
| `application.id` | Identifica a aplicação; é o `group.id` e o prefixo dos tópicos internos |
| State store (RocksDB) | Estado local rápido |
| Changelog e repartition topics | Tópicos internos criados pela aplicação |
| Réplicas *standby* (`num.standby.replicas`) | Cópia quente do estado em outra instância, para failover rápido |
| Consultas interativas | Expõe o estado por API sem passar por tópico |

## Exemplo

Contar pedidos por cliente e publicar o resultado:

```java title="PedidosPorCliente.java"
StreamsBuilder builder = new StreamsBuilder();

KStream<String, Pedido> pedidos = builder.stream("pedidos.pedido-criado.v1");

KTable<String, Long> porCliente = pedidos
    .filter((id, p) -> p.getValorTotal().signum() > 0)         // ignora pedidos sem valor
    .groupBy((id, p) -> p.getClienteId().toString())            // muda a chave: cria tópico de repartição
    .count(Materialized.as("pedidos-por-cliente"));             // estado local + changelog

porCliente.toStream().to("pedidos.por-cliente.v1",
    Produced.with(Serdes.String(), Serdes.Long()));
```

Configuração principal:

```properties title="streams.properties"
application.id=pedidos-por-cliente
bootstrap.servers=<broker:9092>
# as dependências de serde Avro vêm de io.confluent:kafka-streams-avro-serde
default.key.serde=org.apache.kafka.common.serialization.Serdes$StringSerde
default.value.serde=io.confluent.kafka.streams.serdes.avro.SpecificAvroSerde
schema.registry.url=<url-do-registry>
# garante exactly-once entre os tópicos Kafka (requer brokers 2.5 ou mais novos)
processing.guarantee=exactly_once_v2
# standby para failover mais rápido
num.standby.replicas=1
```

## Trade-offs

| Critério | Kafka Streams | ksqlDB | Apache Flink |
| -------- | ------------- | ------ | ------------ |
| Modelo | Biblioteca Java dentro do seu serviço | SQL sobre um servidor ksqlDB | Cluster de processamento próprio |
| Operação | Você opera sua aplicação | Opera o servidor ksqlDB | Opera (ou contrata) o cluster Flink |
| Fontes e destinos | Kafka (Connect para o resto) | Kafka | Muitos conectores |
| Linguagem | Java e Kotlin | SQL | Java, SQL, Python |
| Estado e escala | Por partição; estado local com changelog | Idem | Estado gerenciado, escala fina |
| Curva de aprendizado | Média | Baixa | Média a alta |

:::warning Atenção
Com `exactly_once_v2`, a configuração padrão pede **pelo menos 3 brokers** (log de transações) e o `commit.interval.ms` cai para 100 ms. Em desenvolvimento com 1 broker, ajuste `transaction.state.log.replication.factor` e `transaction.state.log.min.isr`.
:::

## Dicas e armadilhas

- A restauração do estado após rebalance pode demorar; use *standby replicas* e *static membership* ([Consumer groups](./12-consumer-groups-e-escala.md)).
- Defina o nome dos stores e repartições (`Materialized.as`, `Grouped.as`) para não quebrar o estado ao reordenar a topologia.
- Para schemas, a Confluent exige compatibilidade restrita em aplicações Streams (confirmar na [documentação de evolução](./03-evolucao-de-schemas.md)).
- Erros de desserialização e de produção têm *handlers* configuráveis (`default.deserialization.exception.handler`); veja [Retry e DLQ](./09-retry-e-dlq.md).
- Não use Streams para chamar APIs externas lentas por evento; isso trava a task.

## Referências

- [Kafka Streams: visão geral](https://kafka.apache.org/documentation/streams/)
- [Kafka Streams: conceitos centrais](https://kafka.apache.org/documentation/streams/core-concepts/)
- [Kafka Streams: configuração](https://kafka.apache.org/documentation/streams/developer-guide/config-streams/)
- [Confluent: arquitetura do Kafka Streams](https://docs.confluent.io/platform/current/streams/architecture.html)
