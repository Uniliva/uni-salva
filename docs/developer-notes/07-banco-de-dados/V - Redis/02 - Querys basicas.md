---
title: "Redis: comandos básicos"
description: "Strings, hashes, expiração, contadores e bits no Redis, com exemplos prontos."
sidebar_position: 2
tags: [redis, nosql]
created: 2020-12-02
updated: 2026-12-02
---

:::info Resumo
Colinha de comandos do `redis-cli` para strings, hashes, expiração, contadores e bits. Chaves seguem o padrão de [Padrão de chaves](./03%20-%20Padrao%20de%20chaves.md).
:::

## Strings

```text title="SET com opções"
SET <chave> <valor> [EX segundos | PX milissegundos] [NX | XX]
```

- `EX` / `PX`: expiração em segundos / milissegundos.
- `NX`: só grava se a chave **não existir**.
- `XX`: só grava se a chave **já existir**.

```text title="exemplos"
SET "resultado:20-01-2020:megasena" "1,5,9,3,8,7" EX 1000 NX
SET "resultado:10-02-2020:megasena" "4,5,9,3,8,7" PX 10000 XX
SET "resultado:08-03-2020:megasena" "1,6,9,7,8,7" EX 50
SET "resultado:06-04-2020:quina" "31,9,5,8,1"

GET "resultado:06-04-2020:quina"
DEL "resultado:06-04-2020:quina"
```

:::note Correção
O original usava `DET`/`HDET`, que não existem: os comandos são `DEL` e `HDEL`. Também estavam trocados os significados de `NX` e `XX`.
:::

### Listar chaves

```text title="KEYS com padrão"
KEYS *                              # todas as chaves
KEYS "resultado:*-05-2015:megasena" # * = qualquer sequência
KEYS "resultado:1?-05-2015:megasena" # ? = exatamente um caractere
KEYS "resultado:?[37]-??-????:megasena" # [37] = 3 ou 7
```

:::warning KEYS em produção
`KEYS` varre o banco inteiro e bloqueia o servidor. Em produção use `SCAN <cursor> MATCH <padrao> COUNT 100`.
:::

## Hashes

Funcionam como objetos com vários campos. Bons para cache de sessão e *rate limit*.

```text title="gravar"
HSET <chave> <campo> <valor> [<campo> <valor> ...]

HSET resultado:24-05-2015:megasena numeros "13, 17, 19, 25, 28, 32" ganhadores 23
HSET user:42 nome uniliva idade 26 roupa:inverno casaco roupa:verao regata
```

`HMSET` ainda funciona, mas está obsoleto: `HSET` já aceita vários campos.

```text title="ler"
HGET user:42 nome                 # um campo
HGETALL user:42                   # todos os campos
HSCAN user:42 0 MATCH roupa:*     # busca campos por padrão, sem bloquear
```

```text title="apagar e incrementar"
HDEL user:42 idade
HINCRBY user:42 idade 3
HINCRBY user:42 idade -1
HINCRBYFLOAT user:43 peso 1.5
```

## Expiração

```text title="definir, ver e remover"
EXPIRE <chave> <segundos>
PEXPIRE <chave> <milissegundos>
TTL <chave>          # segundos restantes (-1 sem expiração, -2 não existe)
PTTL <chave>         # milissegundos restantes
PERSIST <chave>      # remove a expiração
```

## Contadores

```text title="INCR, INCRBY e INCRBYFLOAT"
INCR pagina:/contato:25-05-2015                     # +1
INCRBY compras:25-05-2015:valor 15                  # +15
INCRBYFLOAT compras:25-05-2015:valor 10.50          # +10.5
INCRBYFLOAT compras:25-05-2015:valor -0.50          # float negativo para subtrair

DECR pagina:/contato:25-05-2015                     # -1
DECRBY compras:25-05-2015:valor 2                   # -2
```

:::note Correção
Não existe `DECRBYFLOAT`: para subtrair decimais use `INCRBYFLOAT` com valor negativo.
:::

## Bits

```text title="operações com bits"
SETBIT <chave> <posicao> <0|1>     # grava
GETBIT <chave> <posicao>           # lê
BITCOUNT <chave>                   # conta bits 1
BITOP AND <destino> <chave1> <chave2>
BITOP OR  <destino> <chave1> <chave2>
```

Não existe `DELBIT`: para zerar um bit use `SETBIT <chave> <posicao> 0`, e para apagar a chave use `DEL`.
