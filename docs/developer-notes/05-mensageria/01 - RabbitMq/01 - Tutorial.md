---
title: "RabbitMQ: subindo com Docker"
description: "Subir o RabbitMQ com painel de gerenciamento e um Postgres de apoio via Docker."
sidebar_position: 2
tags: [rabbitmq, docker]
created: 2020-08-01
updated: 2026-12-02
---

:::info Resumo
Sobe o **RabbitMQ** com a imagem `management` (inclui o painel web) e um Postgres de apoio para os estudos.
:::

```shell title="RabbitMQ com painel"
# 5672 = AMQP, 15672 = painel web
docker run -d --hostname my-rabbit --name rabbitMQ \
  -p 15672:15672 -p 5672:5672 \
  -e RABBITMQ_DEFAULT_USER=<usuario> \
  -e RABBITMQ_DEFAULT_PASS=<senha> \
  rabbitmq:3-management
```

Painel em `http://localhost:15672`, com o usuário e a senha definidos acima.

```shell title="Postgres de apoio"
docker run --name pgbb -e POSTGRES_PASSWORD=<senha> -d -p 5432:5432 postgres
```
