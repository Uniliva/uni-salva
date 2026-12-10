---
title: "Redis: strings, hashes e TTL"
description: "Strings, contadores com INCR, hashes, EXPIRE/TTL/PERSIST, SET NX EX e os tipos de dados que faltaram nas outras notas (bitmaps, HyperLogLog, geo), com resultados esperados."
sidebar_position: 7
tags: [redis, strings, hashes, ttl, nosql]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Aprofunda o que a nota de [comandos básicos](./02%20-%20Querys%20basicas.md) só tocou: **quando** usar string ou hash, contadores atômicos, o ciclo de vida do **TTL** e o `SET NX EX` (a base de lock e deduplicação). No fim, os tipos que ainda não apareceram: **bitmap, HyperLogLog e geo**. Todos os exemplos rodam no `redis-cli`.
:::

## Strings

String é o tipo base: guarda texto, número ou bytes (até um limite alto por valor; confira na documentação). Também é onde você coloca **JSON serializado** quando quer cachear um objeto inteiro.

```text title="gravar, ler e medir"
SET produto:10:nome "Teclado"
GET produto:10:nome
STRLEN produto:10:nome
APPEND produto:10:nome " mecânico"
GET produto:10:nome
```

Saída esperada:

```text
OK
"Teclado"
(integer) 7
(integer) 17
"Teclado mec\xc3\xa2nico"
```

O `redis-cli` escapa os bytes de acentos; os dados estão corretos (UTF-8). Use `redis-cli --no-raw` ou o RedisInsight para ver os acentos legíveis.

### Vários de uma vez

```text title="MSET e MGET: uma ida e volta de rede só"
MSET produto:11:nome "Mouse" produto:12:nome "Monitor"
MGET produto:11:nome produto:12:nome produto:99:nome
```

Saída esperada:

```text
OK
1) "Mouse"
2) "Monitor"
3) (nil)
```

`(nil)` quer dizer "chave não existe". É assim que você detecta um *cache miss*.

### Alterar e devolver o antigo

```text title="GETSET (obsoleto) e SET com GET"
SET status "ativo"
SET status "inativo" GET     # grava o novo e devolve o valor antigo
```

Saída esperada:

```text
OK
"ativo"
```

## Contadores com INCR

`INCR` é **atômico**: mil clientes incrementando ao mesmo tempo não perdem contagem, sem precisar de lock. Se a chave não existe, ela começa em 0.

```text title="contar acessos"
INCR acessos:home
INCR acessos:home
INCRBY acessos:home 10
GET acessos:home
```

Saída esperada:

```text
(integer) 1
(integer) 2
(integer) 12
"12"
```

Um padrão comum é um contador por período, deixando o TTL limpar sozinho:

```text title="contador diário que se apaga sozinho"
INCR acessos:home:2026-12-05
EXPIRE acessos:home:2026-12-05 172800   # 2 dias: sobra tempo para ler no dia seguinte
```

:::warning Corrida entre INCR e EXPIRE
Se o processo morrer entre os dois comandos, o contador fica sem TTL para sempre. Para rate limit, use o script Lua da nota de [tópicos avançados](./06%20-%20Topicos%20avancados.md) ou `SET <chave> 0 EX <segundos> NX` antes do `INCR`.
:::

Valor que não é inteiro dá erro:

```text title="erro esperado"
SET nome "ana"
INCR nome
```

Saída esperada:

```text
OK
(error) ERR value is not an integer or out of range
```

## Hashes

Um **hash** é um mini-objeto: vários campos sob uma chave só. Comparado a guardar JSON em string:

| | String com JSON | Hash |
| --- | --- | --- |
| Ler um campo | Lê tudo e faz parse na aplicação | `HGET` direto |
| Atualizar um campo | Lê, altera, regrava tudo (corrida possível) | `HSET` só do campo, atômico |
| Estrutura aninhada | Aceita qualquer JSON | Só um nível (campo e valor são strings) |
| TTL | Na chave inteira | Na chave inteira (campos não têm TTL próprio no modelo clássico) |

Regra prática: **objeto plano e atualizado por partes -> hash**. **Objeto aninhado, lido sempre inteiro -> string com JSON**.

```text title="perfil de usuário em hash"
HSET user:42:perfil nome "Ana" plano "free" logins 0
HGET user:42:perfil plano
HINCRBY user:42:perfil logins 1
HMGET user:42:perfil nome logins
HLEN user:42:perfil
HEXISTS user:42:perfil email
```

Saída esperada:

```text
(integer) 3
"free"
(integer) 1
1) "Ana"
2) "1"
(integer) 3
(integer) 0
```

Os comandos `HGETALL`, `HDEL` e `HSCAN` já estão em [comandos básicos](./02%20-%20Querys%20basicas.md).

## TTL: ciclo de vida da chave

A chave nasce sem prazo. Você coloca, consulta e tira o prazo:

```text title="EXPIRE, TTL e PERSIST"
SET sessao:abc "dados"
TTL sessao:abc               # sem prazo
EXPIRE sessao:abc 120
TTL sessao:abc
PERSIST sessao:abc           # remove o prazo
TTL sessao:abc
```

Saída esperada:

```text
OK
(integer) -1
(integer) 1
(integer) 120
(integer) 1
(integer) -1
```

- `-1`: a chave existe e **não** expira.
- `-2`: a chave **não existe** (nunca existiu ou já expirou).

### O que zera o TTL sem você perceber

Gravar de novo com `SET` **remove o TTL** (a menos que use `KEEPTTL`):

```text title="SET sobrescreve o prazo"
SET sessao:abc "v1" EX 100
SET sessao:abc "v2"
TTL sessao:abc
SET sessao:abc "v3" KEEPTTL
```

Saída esperada:

```text
OK
OK
(integer) -1
OK
```

Já `HSET`, `INCR`, `LPUSH` e similares **mantêm** o TTL da chave. Só `SET`, `GETSET` e comandos que recriam a chave o perdem. Se a chave é apagada e recriada, o prazo some junto.

### Variações úteis

```text title="expiração absoluta e condicional"
EXPIREAT <chave> <timestamp-unix>   # expira num instante exato
EXPIRE <chave> 300 NX               # só define se ainda não tem TTL
EXPIRE <chave> 300 GT               # só define se o novo prazo for maior que o atual
EXPIRETIME <chave>                  # instante em que vai expirar
```

As opções `NX`, `XX`, `GT` e `LT` do `EXPIRE` existem a partir do Redis 7; confira a versão com `INFO server` se algo der erro de sintaxe.

:::note Como o Redis expira
Ele apaga as chaves vencidas de duas formas: ao acessá-las (passivo) e com uma varredura periódica em amostras (ativo). Por isso uma chave vencida pode ocupar memória por um tempinho, mas **nunca** é devolvida a quem lê.
:::

## SET NX EX: criar só se não existir

`SET <chave> <valor> NX EX <segundos>` faz tudo em **um comando atômico**: grava só se a chave não existe e já define a validade. É a base de **lock simples**, **deduplicação** e **"faça uma vez só"**.

```text title="quem chegar primeiro leva"
SET job:relatorio "worker-1" NX EX 30
SET job:relatorio "worker-2" NX EX 30
GET job:relatorio
```

Saída esperada:

```text
OK
(nil)
"worker-1"
```

O segundo cliente recebe `(nil)`: não conseguiu, então não executa o trabalho. Quando o worker-1 termina (ou morre), o TTL libera a chave.

Usos típicos:

- **Idempotência**: `SET evento:<id> 1 NX EX 86400` antes de processar um webhook; se voltar `(nil)`, é repetido, ignore.
- **Cache stampede**: só quem conseguiu o `NX` recarrega o cache (ver [Redis como cache na aplicação](./09%20-%20Redis%20como%20cache%20na%20aplicacao.md)).
- **Lock**: guarde um token aleatório como valor e libere só se o token for seu (script Lua em [tópicos avançados](./06%20-%20Topicos%20avancados.md)).

:::tip Nunca separe SETNX e EXPIRE
`SETNX` seguido de `EXPIRE` são dois comandos: se o processo cair no meio, o lock fica eterno. Use sempre o `SET` com `NX` e `EX` juntos.
:::

## Tipos que faltaram

### Bitmaps

Não são um tipo à parte: são strings tratadas como vetor de bits (`SETBIT`, `GETBIT`, `BITCOUNT` estão em [comandos básicos](./02%20-%20Querys%20basicas.md)). Ótimos para "o usuário N fez X hoje?" gastando 1 bit por usuário.

```text title="presença diária por id de usuário"
SETBIT ativos:2026-12-05 1001 1
SETBIT ativos:2026-12-05 1002 1
GETBIT ativos:2026-12-05 1001
BITCOUNT ativos:2026-12-05
```

Saída esperada:

```text
(integer) 0
(integer) 0
(integer) 1
(integer) 2
```

Os `0` das duas primeiras linhas são o valor **anterior** do bit.

### HyperLogLog

Conta **elementos únicos** (visitantes, IPs) com memória pequena e fixa, aceitando um erro estatístico pequeno (a documentação indica a ordem de grandeza; confira). Não dá para listar os elementos depois.

```text title="visitantes únicos"
PFADD visitantes:2026-12-05 "ana" "beto" "ana"
PFADD visitantes:2026-12-05 "carla"
PFCOUNT visitantes:2026-12-05
```

Saída esperada:

```text
(integer) 1
(integer) 1
(integer) 3
```

Para unir dias, use `PFMERGE <destino> <chave1> <chave2>`.

### Geo

Guarda coordenadas num sorted set e permite buscar por distância.

```text title="lojas próximas"
GEOADD lojas -46.6333 -23.5505 "centro" -46.6565 -23.5614 "paulista"
GEODIST lojas centro paulista km
GEOSEARCH lojas FROMLONLAT -46.64 -23.55 BYRADIUS 5 km ASC
```

Saída esperada (a distância é aproximada):

```text
(integer) 2
"2.7..."
1) "centro"
2) "paulista"
```

### Outros

- **Streams** e **Pub/Sub**: veja [Pub-Sub e Streams](./08%20-%20Pub-Sub%20e%20Streams.md).
- **JSON, busca e séries temporais**: vêm de módulos/Redis Stack ou de planos gerenciados; não fazem parte do Redis "puro". Confirme o que a sua instalação suporta antes de depender.
- Para ver o tipo de uma chave qualquer: `TYPE <chave>`.

## Dicas e armadilhas

:::tip Dicas
- Prefira **hash** para objetos planos atualizados por partes, e **string com JSON** para blobs lidos inteiros.
- Prefira `MGET`/`MSET`/pipeline a vários `GET` seguidos.
- Cheque `TTL` das chaves de cache de vez em quando: `TTL = -1` num cache costuma ser bug.
:::

:::warning Armadilhas
- `SET` sem `KEEPTTL` apaga o prazo da chave.
- Contador sem TTL cresce para sempre e nunca é limpo.
- Valor numérico guardado como texto não numérico quebra o `INCR` com erro.
- Hash com milhões de campos vira *big key*; quebre em chaves menores.
:::

## Referências

- [Strings (Redis)](https://redis.io/docs/latest/develop/data-types/strings/)
- [Hashes (Redis)](https://redis.io/docs/latest/develop/data-types/hashes/)
- [EXPIRE (Redis)](https://redis.io/docs/latest/commands/expire/)
- [SET (Redis)](https://redis.io/docs/latest/commands/set/)
- [Bitmaps (Redis)](https://redis.io/docs/latest/develop/data-types/bitmaps/)
- [HyperLogLog (Redis)](https://redis.io/docs/latest/develop/data-types/probabilistic/hyperloglogs/)
- [Geospatial (Redis)](https://redis.io/docs/latest/develop/data-types/geospatial/)
