---
title: "Redis: listas"
description: "Comandos de lista no Redis: LPUSH, RPUSH, LPOP, RPOP, LLEN, LRANGE, LINDEX e LSET."
sidebar_position: 4
tags: [redis, listas]
created: 2021-10-13
updated: 2026-12-02
---

:::info Resumo
Listas do Redis são listas encadeadas: inserir e remover nas pontas (esquerda/direita) é rápido.
:::

![Lista encadeada: LPUSH insere à esquerda e RPOP remove da direita](./_resources/8432bf27cde91f8e8156e8fed987ec9f.png)

```text title="adicionar e remover"
LPUSH nomes "uniliva"   # adiciona à esquerda
RPUSH nomes "beto"      # adiciona à direita
LPUSH nomes "divino"
# lista agora: divino, uniliva, beto

LPOP nomes              # remove da esquerda
RPOP nomes              # remove da direita
```

```text title="consultar e alterar"
LLEN nomes                # tamanho
LRANGE nomes 0 -1         # todos os itens (-1 = até o fim)
LINDEX nomes 2            # item do índice 2 ("beto" na lista acima)
LSET nomes 2 "Roberto"    # substitui o item do índice 2
```

:::warning LRANGE
Em listas grandes, `LRANGE 0 -1` é custoso. Busque faixas menores.
:::

## Referências

- [Comandos de lista (Redis)](https://redis.io/commands/?group=list)
