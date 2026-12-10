---
title: "Redis: sets e sorted sets"
description: "Comandos de conjunto (SADD, SMEMBERS, SINTER) e de conjunto ordenado por pontuação (ZADD, ZRANGE, ZRANK) no Redis."
sidebar_position: 5
tags: [redis, nosql]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
**Set** guarda valores únicos sem ordem; **sorted set** guarda valores únicos ordenados por uma pontuação (*score*), ótimo para rankings.
:::

## Sets

```text title="adicionar, listar e testar"
SADD tags "redis" "docker" "linux"   # adiciona; repetido é ignorado
SMEMBERS tags                         # lista todos
SISMEMBER tags "redis"                # 1 se existe, 0 se não
SCARD tags                            # quantidade de itens
SREM tags "linux"                     # remove
```

```text title="operações entre conjuntos"
SADD a 1 2 3
SADD b 2 3 4
SINTER a b   # interseção: 2 3
SUNION a b   # união: 1 2 3 4
SDIFF a b    # só em a: 1
```

## Sorted sets

```text title="ranking de pontos"
ZADD ranking 100 "ana" 250 "beto" 175 "carla"
ZRANGE ranking 0 -1 WITHSCORES   # do menor para o maior score
ZREVRANGE ranking 0 2 WITHSCORES # top 3, do maior para o menor
ZRANK ranking "ana"              # posição (começa em 0)
ZINCRBY ranking 50 "ana"         # soma 50 ao score
ZREM ranking "beto"
```

:::warning Atenção
`SMEMBERS` em um set muito grande é custoso. Prefira `SSCAN` para percorrer aos poucos.
:::

## Referências

- [Comandos de set (Redis)](https://redis.io/commands/?group=set)
- [Comandos de sorted set (Redis)](https://redis.io/commands/?group=sorted-set)
