---
title: "Avro e Schema Registry"
sidebar_label: "📜 Avro e Schema Registry"
description: "Como usar Apache Avro com Schema Registry no Kafka: formato da mensagem, subjects, estratégias de nome, configuração de producer e consumer."
sidebar_position: 2
tags: [kafka, avro, schema-registry, confluent, contrato]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
**Avro** descreve a estrutura da mensagem em um schema JSON e serializa em binário compacto. O **Schema Registry** guarda os schemas versionados e dá a cada um um **id**; a mensagem leva só esse id, não o schema inteiro. Assim producer e consumer concordam no contrato e podem evoluí-lo com regras.
:::

## Quando usar

- Vários times consomem o mesmo evento e precisam de um **contrato explícito**.
- Você quer mensagens menores que JSON e validação de formato na publicação.
- O dado vai para Connect, ksqlDB, data lake ou warehouse, que já entendem Avro e Schema Registry.

## Desenho da arquitetura

![Diagrama: o producer registra ou busca o id do schema no Schema Registry, envia ao tópico bytes com magic byte, id do schema e dados Avro, e o consumer busca o schema pelo id e guarda em cache](./assets/avro-schema-registry.svg)

Fonte editável: [avro-schema-registry.drawio](./assets/avro-schema-registry.drawio).

## Conceitos-chave

- **Subject**: nome sob o qual as versões de um schema ficam agrupadas. Cada versão tem um **id global** e um número de versão.
- **Formato da mensagem** (*wire format*): no formato Confluent, o valor tem um byte mágico (`0`), 4 bytes com o id do schema e depois os dados Avro (confirmar na página de serdes da Confluent para sua versão).
- **Schema do escritor e do leitor**: o consumer lê com o schema do escritor (buscado pelo id) e converte para o schema que a aplicação espera; é isso que permite evoluir sem quebrar.
- **Cache no cliente**: serializer e deserializer guardam ids e schemas; o Registry só é chamado na primeira vez de cada id.

### Estratégias de nome do subject

| Estratégia | Subject | Use quando |
| ---------- | ------- | ---------- |
| `TopicNameStrategy` (padrão) | `nome-do-topico-value` | Um tipo de evento por tópico |
| `RecordNameStrategy` | Nome completo do record (`namespace.Nome`) | Vários tipos no mesmo tópico, mesmo schema em tópicos diferentes |
| `TopicRecordNameStrategy` | `topico-namespace.Nome` | Vários tipos por tópico, com versões separadas por tópico |

:::tip Dica
Vários tipos de evento no mesmo tópico (ex.: `PedidoCriado`, `PedidoPago`, `PedidoCancelado`) preservam a **ordem entre eles** para a mesma chave. É a razão mais comum para usar `RecordNameStrategy`.
:::

## Componentes

| Componente | Papel |
| ---------- | ----- |
| Arquivo `.avsc` | Schema Avro versionado no repositório do dono do evento |
| Plugin de geração | Gera classes Java a partir do `.avsc` (Avro Maven/Gradle plugin) |
| `KafkaAvroSerializer` e `KafkaAvroDeserializer` | Serdes da Confluent que falam com o Registry |
| Schema Registry | Serviço HTTP que guarda os schemas (persistidos no tópico interno `_schemas`) |
| CI/CD | Valida compatibilidade e registra o schema antes do deploy |

## Exemplo

Schema com campo opcional (união com `null` e default) e tipos lógicos. O `"null"` vem primeiro porque o default precisa casar com o primeiro tipo da união:

```json title="cliente.avsc"
{
  "type": "record",
  "name": "Cliente",
  "namespace": "br.com.exemplo.clientes",
  "fields": [
    {"name": "id", "type": "string"},
    {"name": "nome", "type": "string"},
    {"name": "telefone", "type": ["null", "string"], "default": null},
    {"name": "criadoEm", "type": {"type": "long", "logicalType": "timestamp-millis"}}
  ]
}
```

Configuração do producer e do consumer (Spring Boot, `application.yml`):

```yaml title="application.yml"
spring:
  kafka:
    bootstrap-servers: <broker:9092>
    properties:
      schema.registry.url: <url-do-registry>
      # em produção, o schema é registrado pelo CI, não pela aplicação
      auto.register.schemas: false
      # usa a versão mais recente já registrada para o subject
      use.latest.version: true
    producer:
      key-serializer: org.apache.kafka.common.serialization.StringSerializer
      value-serializer: io.confluent.kafka.serializers.KafkaAvroSerializer
    consumer:
      group-id: <meu-servico>
      key-deserializer: org.apache.kafka.common.serialization.StringDeserializer
      value-deserializer: io.confluent.kafka.serializers.KafkaAvroDeserializer
      properties:
        # devolve a classe gerada (SpecificRecord) em vez de GenericRecord
        specific.avro.reader: true
```

Consultar e registrar schemas pela API REST do Registry:

```shell title="subjects e versões"
# Lista os subjects
curl -s <url-do-registry>/subjects

# Mostra a última versão do subject
curl -s <url-do-registry>/subjects/pedidos.pedido-criado.v1-value/versions/latest
```

## Trade-offs

| Critério | Avro + Schema Registry | JSON sem schema |
| -------- | ---------------------- | --------------- |
| Tamanho da mensagem | Pequeno (binário, sem nomes de campo) | Maior |
| Contrato | Explícito e versionado | Implícito, quebra em silêncio |
| Leitura humana | Precisa de ferramenta (console Avro, UI) | Direta |
| Dependência extra | Registry no caminho de registro e de leitura inicial | Nenhuma |
| Disponibilidade | Cache reduz o impacto, mas Registry fora do ar bloqueia schema novo | Não se aplica |

## Dicas e armadilhas

- `auto.register.schemas=false` em produção: evita que um deploy registre um schema incompatível por acidente.
- Dê **default** a todo campo novo (veja [Evolução e compatibilidade](./03-evolucao-de-schemas.md)).
- Mude `namespace` ou nome do record e o Avro trata como outro tipo; planeje antes.
- Use `logicalType` para data/hora e `decimal` para dinheiro; evite `double`.
- Rode o Registry com mais de uma instância e monitore (modo primary/secondary; confirmar o desenho exato na documentação da sua versão).
- O Registry também suporta Protobuf e JSON Schema ([comparação](./04-avro-protobuf-json-schema.md)).

## Referências

- [Confluent: Schema Registry (conceitos)](https://docs.confluent.io/platform/current/schema-registry/fundamentals/index.html)
- [Confluent: formatos, serializers e deserializers](https://docs.confluent.io/platform/current/schema-registry/fundamentals/serdes-develop/index.html)
- [Confluent: serdes Avro](https://docs.confluent.io/platform/current/schema-registry/fundamentals/serdes-develop/serdes-avro.html)
- [Apache Avro: especificação](https://avro.apache.org/docs/current/specification/)
- [Confluent: por que usar Avro com Kafka](https://www.confluent.io/blog/avro-kafka-data/)
