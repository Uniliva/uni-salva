---
title: "gRPC: compilador protobuf"
description: "Instalar o protoc e gerar código Java a partir de arquivos .proto."
sidebar_position: 1
tags: [grpc, protobuf, java]
updated: 2026-12-02
---

:::info Resumo
O `protoc` compila arquivos `.proto` em classes Java.
:::

```shell title="instalar no Ubuntu/Debian"
sudo apt install libprotobuf-java protobuf-compiler
protoc --version
```

```shell title="gerar código Java"
# -I: diretório raiz dos .proto | --java_out: onde o código é gerado
protoc -I=<pasta-src> --java_out=<pasta-destino> <pasta-src>/<arquivo>.proto
```

:::tip Maven/Gradle
Em projeto real normalmente se usa o plugin de protobuf do Maven ou Gradle em vez de rodar o `protoc` na mão. *Confirmar* o plugin do seu projeto.
:::
