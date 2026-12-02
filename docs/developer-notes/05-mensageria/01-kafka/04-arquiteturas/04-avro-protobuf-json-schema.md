---
title: "Avro, Protobuf ou JSON Schema"
sidebar_label: "⚖️ Avro, Protobuf ou JSON Schema"
description: "Comparativo dos formatos de serialização no Kafka com Schema Registry: tamanho, evolução, ferramentas e quando escolher cada um."
sidebar_position: 4
tags: [kafka, avro, protobuf, json-schema, schema-registry]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
O Schema Registry da Confluent suporta **Avro**, **Protobuf** e **JSON Schema**. Os três dão contrato e validação; mudam o tamanho, a forma de evoluir e o ecossistema. Em geral: **Avro** para dados Kafka-first e integrações, **Protobuf** se você já usa gRPC e geração de código, **JSON Schema** quando a legibilidade e o JSON existente pesam mais.
:::

## Quando usar

- Escolher o formato antes do primeiro evento em produção (trocar depois custa caro).
- Padronizar o formato entre times e linguagens.
- Decidir entre manter JSON simples e migrar para binário com schema.

## Desenho da arquitetura

Não é uma arquitetura nova, e sim uma escolha dentro das anteriores. O fluxo é o mesmo ([Avro e Schema Registry](./02-avro-e-schema-registry.md)); muda o serializer e o arquivo de schema.

```mermaid
flowchart TD
    A[Qual formato?] --> B{Já usa gRPC e Protobuf?}
    B -->|Sim| P[Protobuf]
    B -->|Não| C{Dados vão para Connect, ksqlDB, lake ou warehouse?}
    C -->|Sim| AV[Avro]
    C -->|Não| D{Precisa ler a mensagem a olho nu ou já tem JSON?}
    D -->|Sim| J[JSON Schema]
    D -->|Não| AV
```

## Componentes

| Formato | Serializer (Confluent) |
| ------- | ---------------------- |
| Avro | `io.confluent.kafka.serializers.KafkaAvroSerializer` |
| Protobuf | `io.confluent.kafka.serializers.protobuf.KafkaProtobufSerializer` |
| JSON Schema | `io.confluent.kafka.serializers.json.KafkaJsonSchemaSerializer` |

## Exemplo

O mesmo evento nos três formatos:

```json title="avro (pedido.avsc)"
{"type": "record", "name": "Pedido", "namespace": "br.com.exemplo",
 "fields": [
   {"name": "id", "type": "string"},
   {"name": "valor", "type": "double"},
   {"name": "cupom", "type": ["null", "string"], "default": null}
 ]}
```

```protobuf title="pedido.proto"
syntax = "proto3";
package br.com.exemplo;

message Pedido {
  string id = 1;
  double valor = 2;
  // campo opcional com presença explícita
  optional string cupom = 3;
  // número 4 foi removido: reserve para nunca ser reaproveitado
  reserved 4;
}
```

```json title="json-schema (pedido.schema.json)"
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "Pedido",
  "type": "object",
  "properties": {
    "id": {"type": "string"},
    "valor": {"type": "number"},
    "cupom": {"type": "string"}
  },
  "required": ["id", "valor"]
}
```

## Trade-offs

| Critério | Avro | Protobuf | JSON Schema |
| -------- | ---- | -------- | ----------- |
| Codificação | Binária, sem nomes de campo | Binária, por número de campo | Texto JSON |
| Tamanho | Muito pequeno | Muito pequeno | Maior |
| Leitura a olho nu | Não | Não | Sim |
| Quem identifica o campo | Nome, resolvido com o schema do escritor | **Número do campo** | Nome |
| Evolução | Defaults, uniões e `aliases` | Números de campo nunca reutilizados; `reserved` | Regras mais sutis (conteúdo aberto ou fechado); confirmar caso a caso |
| Compatibilidade recomendada | `BACKWARD` (padrão) | `BACKWARD_TRANSITIVE` | `BACKWARD` com testes |
| Geração de código | Plugin Avro (Maven/Gradle) | `protoc`, muito difundida | Opcional |
| Ecossistema Kafka | Mais maduro (Connect, ksqlDB, Streams, lake) | Bom, cresce | Bom, menos usado em dados analíticos |
| Reuso fora do Kafka | Menor | **Alto** (gRPC) | Alto (REST e OpenAPI) |

:::warning Atenção
No Protobuf, **trocar o número de um campo quebra** a leitura, mesmo que o nome fique igual. Nunca reutilize um número removido; marque com `reserved`.
:::

## Dicas e armadilhas

- Escolha **um** formato por organização; misturar dobra o trabalho de ferramentas e de revisão.
- Evite `double` para dinheiro em qualquer formato; use `decimal` (Avro) ou inteiro em centavos.
- Protobuf no Registry guarda também o índice da mensagem dentro do arquivo, então o `.proto` com várias mensagens exige cuidado (confirmar na documentação).
- JSON Schema aceita campos extras por padrão; sem `additionalProperties` definido, a validação é frouxa.
- Para migrar de JSON puro, publique o formato novo em um tópico `v2` em vez de trocar o formato no mesmo tópico.

## Referências

- [Confluent: formatos, serializers e deserializers](https://docs.confluent.io/platform/current/schema-registry/fundamentals/serdes-develop/index.html)
- [Confluent: Avro](https://docs.confluent.io/platform/current/schema-registry/fundamentals/serdes-develop/serdes-avro.html)
- [Confluent: Protobuf](https://docs.confluent.io/platform/current/schema-registry/fundamentals/serdes-develop/serdes-protobuf.html)
- [Confluent: JSON Schema](https://docs.confluent.io/platform/current/schema-registry/fundamentals/serdes-develop/serdes-json.html)
- [Protobuf: o que fazer e não fazer](https://protobuf.dev/best-practices/dos-donts/)
- [Confluent: schema evolution e compatibilidade](https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html)
