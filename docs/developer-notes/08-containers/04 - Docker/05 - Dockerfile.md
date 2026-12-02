---
title: "Dockerfile: básico"
description: "Um Dockerfile mínimo, como construir e executar a imagem, ver o histórico e o cache de build."
sidebar_position: 6
tags: [docker, dockerfile]
created: 2020-01-27
updated: 2026-12-02
---

:::info Resumo
Um **Dockerfile** descreve como montar uma imagem, camada por camada. Instruções em detalhe em [Dockerfile: instruções](./05%20-%20Dockerfile%20-%20Comandos%20usados.md).
:::

```dockerfile title="Dockerfile"
# Imagem base
FROM ubuntu:18.04

# Responsável pela imagem (opcional; MAINTAINER está depreciado, o atual é LABEL)
LABEL maintainer="<seu-email>"

# Cada RUN gera uma nova camada da imagem
RUN apt-get update

# Comando executado ao iniciar o container
CMD ["echo", "HELLO WORLD"]
```

:::danger Pasta do build
O `docker build` envia tudo que está na pasta do Dockerfile (o *contexto*) para o Docker. Use uma pasta só com o necessário, ou um [.dockerignore](./05%20-%20Ignorando%20arquivos%20na%20geração%20da%20imagem.md).
:::

```shell title="construir, executar e ver o histórico"
docker build -t <nome-imagem>:<versao> <pasta-do-dockerfile>
docker run <nome-imagem>:<versao>       # -d para rodar em segundo plano; Ctrl+P Ctrl+Q sai sem parar
docker history <nome-imagem>:<versao>   # camadas da imagem
```

## Cache de build

A imagem é construída em camadas. No segundo build do mesmo Dockerfile o Docker reaproveita as camadas que não mudaram, e por isso fica muito mais rápido.

![Segundo build usando o cache das camadas](./_resources/cf36e1181895b909d9500ef151d5d8ef.png)

:::tip Teste antes de escrever o Dockerfile
Suba um container de uma imagem base, faça à mão o que precisa (ex.: um script que fica dando ping em um IP) e só depois transcreva os passos que funcionaram para o Dockerfile.
:::
