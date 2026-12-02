---
title: "Kafka: comandos úteis"
description: "Comandos de linha de comando para subir o Kafka, criar tópicos, producers e consumers."
sidebar_position: 3
tags: [kafka, mensageria, shell]
created: 2020-10-12
updated: 2026-12-02
---

:::info Resumo
Comandos básicos do **Kafka** pela linha de comando: subir Zookeeper e broker, gerenciar tópicos e testar producer e consumer. Para os conceitos veja [Guia Kafka](./01%20-%20Tutorial.md).
:::

## Pré-requisitos

- Java instalado.
- Kafka baixado em [kafka.apache.org](https://kafka.apache.org/downloads) e descompactado em `<pasta-kafka>`.

:::warning Versões
Os comandos abaixo usam o formato antigo (com Zookeeper). Em versões novas (KRaft, sem Zookeeper) o `kafka-topics.sh` usa `--bootstrap-server localhost:9092` no lugar de `--zookeeper localhost:2181`, e o producer usa `--bootstrap-server` no lugar de `--broker-list`. *Confirmar na versão que estiver usando.*
:::

## Subir o Kafka

Terminais separados, deixe cada um aberto. O Zookeeper precisa estar no ar antes do broker.

```shell title="1. zookeeper"
cd <pasta-kafka>
kafka/bin/zookeeper-server-start.sh kafka/config/zookeeper.properties
```

```shell title="2. broker (kafka server)"
cd <pasta-kafka>
kafka/bin/kafka-server-start.sh kafka/config/server.properties
```

## Tópicos

```shell title="criar tópico"
# 13 partições permitem até 13 consumers lendo em paralelo no mesmo grupo
kafka/bin/kafka-topics.sh --create --zookeeper localhost:2181 --replication-factor 1 --partitions 13 --topic my-topic
```

```shell title="listar e descrever"
kafka/bin/kafka-topics.sh --list --zookeeper localhost:2181
# mostra partições, líderes e réplicas
kafka/bin/kafka-topics.sh --describe --zookeeper localhost:2181 --topic my-topic
```

## Producer e consumer

```shell title="producer (cada linha digitada vira uma mensagem)"
kafka/bin/kafka-console-producer.sh --broker-list localhost:9092 --topic my-topic
```

```shell title="consumer"
# --group faz o consumer entrar no grupo e dividir as partições com os outros
kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic my-topic --group topic_group
```

```shell title="descrever um grupo"
# mostra o offset atual e o atraso (lag) de cada partição
kafka/bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group topic_group --describe
```

## Dicas e armadilhas

:::tip Paralelização
A paralelização vem do número de **partições**: cada partição é consumida por um único consumer dentro de um consumer group. Escolha as partições na criação do tópico conforme o paralelismo desejado.
:::

## Referências

- [Apache Kafka](https://kafka.apache.org/)
