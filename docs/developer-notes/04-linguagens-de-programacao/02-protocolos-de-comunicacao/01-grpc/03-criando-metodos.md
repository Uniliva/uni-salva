---
title: "gRPC: criando métodos"
description: "Os quatro tipos de método de serviço do gRPC: unário, streaming de servidor, de cliente e bidirecional."
sidebar_position: 3
tags: [grpc, protobuf]
updated: 2026-12-02
---

:::info Resumo
O gRPC define métodos no bloco `service` do `.proto`. A palavra `stream` marca onde há fluxo de mensagens.
:::

```mermaid
sequenceDiagram
    participant C as Cliente (stub)
    participant S as Servidor
    C->>S: HelloRequest
    S-->>C: HelloResponse
    Note over C,S: Unário. Nos métodos com stream, uma das setas (ou as duas) vira uma sequência de mensagens.
```

| Tipo                       | Como funciona                                                                 | Definição |
| -------------------------- | ----------------------------------------------------------------------------- | --------- |
| Unário                     | 1 requisição, 1 resposta (como uma chamada de função)                         | `rpc SayHello(HelloRequest) returns (HelloResponse);` |
| Streaming de servidor      | 1 requisição, o servidor devolve um fluxo de mensagens                        | `rpc LotsOfReplies(HelloRequest) returns (stream HelloResponse);` |
| Streaming de cliente       | O cliente envia um fluxo e o servidor responde uma vez ao final               | `rpc LotsOfGreetings(stream HelloRequest) returns (HelloResponse);` |
| Streaming bidirecional     | Os dois enviam fluxos independentes, na ordem que quiserem                    | `rpc BidiHello(stream HelloRequest) returns (stream HelloResponse);` |

```protobuf title="exemplo.proto"
service Greeter {
  rpc SayHello(HelloRequest) returns (HelloResponse);
  rpc LotsOfReplies(HelloRequest) returns (stream HelloResponse);
  rpc LotsOfGreetings(stream HelloRequest) returns (HelloResponse);
  rpc BidiHello(stream HelloRequest) returns (stream HelloResponse);
}
```

A ordem das mensagens dentro de uma mesma chamada é sempre preservada.
