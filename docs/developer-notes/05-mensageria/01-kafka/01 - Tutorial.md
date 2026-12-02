---
title: "Guia Kafka"
description: "Conceitos do Apache Kafka: cluster, tópico, offset, producer, consumer, Schema Registry, Avro e certificados."
sidebar_position: 1
tags: [kafka, mensageria]
updated: 2026-12-02
---

:::info Resumo
**Apache Kafka** é uma plataforma distribuída de streaming de eventos: captura, armazena e entrega mensagens em tempo real. Muito usado entre microsserviços, pipelines de dados e arquiteturas orientadas a eventos. Comandos prontos em [Kafka: comandos úteis](./03%20-%20Comandos.md).
:::

```mermaid
flowchart LR
    P[Producer] --> T
    subgraph T[Tópico]
        P0[Partição 0]
        P1[Partição 1]
    end
    P0 --> G
    P1 --> G
    subgraph G[Consumer group]
        C1[Consumer 1]
        C2[Consumer 2]
    end
```

Cada partição é lida por **um** consumer do grupo; mais partições permitem mais consumers em paralelo.

## Fluxo básico

1. O *producer* envia a mensagem para um tópico.
2. O *broker* grava a mensagem em uma partição e ela recebe um *offset*.
3. O *consumer* lê a partir do offset desejado e confirma (*commit*) o que processou.

Diferente de uma fila tradicional, a mensagem **não some após a leitura**: fica armazenada até expirar pela política de retenção, e pode ser relida.

## Conceitos-chave

### Cluster e broker

Cluster é um conjunto de **brokers** (servidores) que dividem os dados e replicam as partições para ter disponibilidade e tolerância a falhas.

![Cluster Kafka com vários brokers](https://fullcycle.com.br/wp-content/uploads/2019/10/image-13-1024x508.png)

- **Broker**: servidor que armazena e serve os dados.
- **Partição**: divisão do tópico que distribui carga.
- **Replicação**: cópia das partições em outros brokers.
- **Líder**: broker que recebe e serve as gravações de uma partição.

### Tópico

Categoria lógica de eventos (ex.: pedidos, pagamentos). Pode ter várias partições, vários producers e vários consumers; as mensagens ficam guardadas pelo tempo configurado.

![Tópico Kafka](https://fullcycle.com.br/wp-content/uploads/2019/10/image-8.png)

### Offset

Posição sequencial de uma mensagem dentro de uma partição (0, 1, 2...). O consumer usa o offset para saber de onde continuar após reiniciar, e permite reprocessamento (*replay*).

![Offset e partições](https://fullcycle.com.br/wp-content/uploads/2019/10/image-9.png)

### Producer, consumer e consumer group

- **Producer** publica eventos em um tópico, normalmente com chave e valor (ex.: evento "pedido criado" no tópico `pedidos`).
- **Consumer** lê e processa os eventos (atualizar dashboard, notificar, gravar em banco, gerar métricas).
- **Consumer group**: consumers do mesmo grupo dividem as partições; cada partição vai para **um** consumer do grupo, o que dá paralelismo.

![Consumer groups](https://fullcycle.com.br/wp-content/uploads/2019/10/image-19-1024x636.png)

### Schema Registry e Avro

- **Schema Registry** guarda os esquemas das mensagens e as versões, para producer e consumer concordarem com o formato e evoluírem sem quebrar. Veja a [documentação da Confluent](https://docs.confluent.io/platform/current/schema-registry/index.html).
- **Avro** é o formato de serialização que descreve a estrutura por esquema. O producer serializa em Avro e registra o esquema; o consumer busca o esquema e desserializa. Veja o [Apache Avro](https://avro.apache.org/docs/current/).

### Certificados (TLS e mTLS)

Em produção, use TLS para criptografar a comunicação e autenticar o broker; com **mTLS** o cliente também apresenta certificado. Importante em redes públicas, com dados sensíveis ou exigência de conformidade.

## Fluxograma

```mermaid
flowchart LR
    A[Producer cria a mensagem] --> B[Autentica a conexão com certificado]
    B --> C[Serializa em Avro]
    C --> D[Consulta ou registra o schema no Schema Registry]
    D --> F[Publica no tópico]
    F --> G[Kafka grava na partição]
    G --> H[Kafka atribui um offset]
    H --> I[Consumer lê pelo offset]
    I --> J[Busca o schema no Schema Registry]
    J --> K[Desserializa e processa]
```

## Referências

- [Documentação oficial do Kafka](https://kafka.apache.org/documentation/)
- [Full Cycle: Apache Kafka, mensageria e real time](https://fullcycle.com.br/apache-kafka-trabalhando-com-mensageria-e-real-time/)
- [Integrando sistemas com Kafka: principais conceitos](https://danilocardoso.dev/integrando-sistemas-com-kafka-principais-conceitos)
- [Beginners Guide to Kafka](https://datasciencerocks.hashnode.dev/beginners-guide-to-kafka)
