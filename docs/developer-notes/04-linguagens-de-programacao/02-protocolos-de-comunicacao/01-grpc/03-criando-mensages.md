---
title: "gRPC: criando mensagens (proto3)"
description: "Sintaxe de mensagens, enums, reserved, tipos aninhados e imports em proto3."
sidebar_position: 2
tags: [grpc, protobuf, proto3]
updated: 2026-12-02
---

:::info Resumo
Mensagens são definidas em `.proto` (sintaxe **proto3**). Cada campo tem um número único que identifica o campo na serialização binária. Referência: [guia proto3](https://protobuf.dev/programming-guides/proto3/).
:::

```protobuf title="exemplo.proto"
syntax = "proto3";

message SearchRequest {
  string query = 1;
  int32 page_number = 2;      // qual página?
  int32 result_per_page = 3;  // quantos resultados por página
}
```

## Campos removidos: `reserved`

Ao remover um campo, não reutilize o número (nem o nome). Marque como reservado para o compilador barrar o reuso.

```protobuf
message Foo {
  reserved 2, 15, 9 to 11;
  reserved "foo", "bar";   // não misture nomes e números no mesmo reserved
}
```

## Enums

O primeiro valor deve ser `0`.

```protobuf
message SearchRequest {
  string query = 1;
  enum Corpus {
    UNIVERSAL = 0;
    WEB = 1;
    IMAGES = 2;
    LOCAL = 3;
    NEWS = 4;
    PRODUCTS = 5;
    VIDEO = 6;
  }
  Corpus corpus = 4;
}
```

Para dois nomes com o mesmo número (alias), é preciso `allow_alias`:

```protobuf
enum EnumAllowingAlias {
  option allow_alias = true;   // sem isso, repetir o número dá erro de compilação
  UNKNOWN = 0;
  STARTED = 1;
  RUNNING = 1;
}
```

## Tipos de mensagem

`repeated` indica uma lista de itens.

```protobuf
message SearchResponse {
  repeated Result results = 1;
}

message Result {
  string url = 1;
  string title = 2;
  repeated string snippets = 3;
}
```

Tipo aninhado e como referenciá-lo de fora:

```protobuf
message SearchResponse {
  message Result {
    string url = 1;
    string title = 2;
    repeated string snippets = 3;
  }
  repeated Result results = 1;
}

message SomeOtherMessage {
  SearchResponse.Result result = 1;
}
```

## Importando outro `.proto`

```protobuf
import "myproject/other_protos.proto";
```
