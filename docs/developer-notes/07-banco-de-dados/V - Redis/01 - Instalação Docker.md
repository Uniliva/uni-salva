---
title: "Redis: instalação com Docker"
description: "Subir o Redis em container, acessar o redis-cli e conectar com o RedisInsight."
sidebar_position: 1
tags: [redis, docker]
created: 2020-12-02
updated: 2026-12-02
---

:::info Resumo
Sobe o **Redis** em um container e mostra como acessar o `redis-cli` e uma ferramenta gráfica.
:::

```shell title="subir o Redis"
docker run --name uni-redis -p 6379:6379 -d redis
```

```shell title="acessar o redis-cli dentro do container"
docker exec -it uni-redis redis-cli
# para sair: quit ou exit
```

## Interface gráfica (RedisInsight)

```shell title="subir o RedisInsight"
docker run -d --name uni-redis-insight -p 8001:8001 -v redisinsight:/db --link uni-redis redislabs/redisinsight:latest
```

Acesse `http://localhost:8001` e, ao adicionar o banco, use o host `uni-redis` (por causa do `--link`) e porta `6379`.

:::note Imagem
A imagem `redislabs/redisinsight` é a antiga; a atual é `redis/redisinsight` (também na porta `5540`). *Confirmar* na documentação do RedisInsight.
:::

## Referências

- [Conectar a um banco Redis (DigitalOcean)](https://www.digitalocean.com/community/cheatsheets/how-to-connect-to-a-redis-database-pt)
- [RedisInsight com Docker](https://redis.io/docs/latest/operate/redisinsight/install/install-on-docker/)
