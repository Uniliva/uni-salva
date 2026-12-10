---
title: "Redis: tópicos avançados"
description: "Eviction e TTL, persistência RDB vs AOF, padrões de cache, lock, rate limit, streams, pipeline, ACL/TLS e Redis na cloud (ElastiCache, MemoryDB, Azure, Memorystore, Redis Cloud)."
sidebar_position: 6
sidebar_label: "Tópicos avançados"
tags: [redis, avancado, cloud, cache]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Depois do básico ([comandos](./02%20-%20Querys%20basicas.md), [chaves](./03%20-%20Padrao%20de%20chaves.md), [listas](./04%20-%20Listas.md), [sets e sorted sets](./05%20-%20Sets%20e%20sorted%20sets.md)), o que pega na vida real: memória cheia e *eviction*, persistência, padrões de cache, lock, rate limit, streams, pipeline, cluster e segurança. Fecha com Redis gerenciado na AWS, Azure e GCP.
:::

## Dicas avançadas

### Memória, TTL e eviction

Redis vive na RAM. Quando enche, o `maxmemory-policy` decide o que acontece: ou ele expulsa chaves (*eviction*) ou recusa escritas com erro `OOM`.

| Política | O que faz | Quando usar |
| --- | --- | --- |
| `noeviction` | Recusa escritas quando enche | Redis como banco/fila, onde perder dado é pior que erro |
| `allkeys-lru` | Expulsa a menos recentemente usada, em qualquer chave | Cache puro (o padrão mais comum) |
| `allkeys-lfu` | Expulsa a menos frequentemente usada | Cache com "chaves quentes" bem definidas |
| `volatile-lru` / `volatile-ttl` | Só expulsa chaves que têm TTL | Mistura de cache (com TTL) e dados permanentes |

```text title="configurar limite e política em runtime"
CONFIG SET maxmemory <limite-ex-2gb>
CONFIG SET maxmemory-policy allkeys-lru
INFO memory            # used_memory, maxmemory, fragmentação
INFO stats             # evicted_keys e expired_keys: se evicted sobe, falta memória
```

:::tip TTL com jitter
Se milhares de chaves nascem juntas com o mesmo TTL, elas morrem juntas e o banco leva uma enxurrada de *cache miss* (*cache stampede*). Some um valor aleatório ao TTL (ex.: 300s mais 0 a 60s).
:::

### Padrões de cache

- **Cache-aside** (o mais usado): a aplicação lê do Redis; no *miss*, busca no banco, grava no Redis com TTL e devolve. Na escrita, atualiza o banco e **apaga** a chave do cache (apagar é mais seguro que reescrever).
- **Write-through**: escreve no cache e no banco juntos. Leitura sempre quente, escrita mais lenta.
- **Write-behind**: escreve no cache e o banco recebe depois, em lote. Rápido, mas pode perder dado se o Redis cair antes.

```python title="cache-aside em Python (redis-py)"
import json, random

def buscar_usuario(r, db, user_id):
    chave = f"user:{user_id}:perfil"
    cache = r.get(chave)
    if cache:                                   # hit: devolve direto
        return json.loads(cache)
    user = db.consultar_usuario(user_id)        # miss: vai no banco
    ttl = 300 + random.randint(0, 60)           # jitter evita expirar tudo junto
    r.set(chave, json.dumps(user), ex=ttl)
    return user
```

Para evitar que 100 requisições façam a mesma consulta pesada ao mesmo tempo num *miss*, use um lock curto (próxima seção) só para quem vai recarregar o valor.

### Lock distribuído

Um `SET` com `NX` e `PX` é o lock mínimo: só um cliente consegue criar a chave, e o TTL evita lock eterno se o dono morrer.

```text title="adquirir lock com dono e expiração"
SET lock:relatorio <token-aleatorio> NX PX 30000
```

Liberar tem que checar se o lock ainda é seu, e isso precisa ser atômico, senão você apaga o lock de outro. Use um script Lua:

```lua title="liberar o lock só se o token for o meu"
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
```

```text title="executar o script"
EVAL "<script-acima>" 1 lock:relatorio <token-aleatorio>
```

:::warning Lock não é garantia absoluta
Num cenário com failover, o lock pode se perder (a réplica promovida não viu a escrita). Para exclusão mútua rígida (dinheiro, estoque), proteja também no banco (versão/constraint) ou use um coordenador feito para isso. Se quiser algo pronto, veja o padrão *Redlock* na documentação oficial e leia as críticas antes de adotar.
:::

### Rate limit

O jeito simples é janela fixa com `INCR` + `EXPIRE`. Para ser atômico, faça num script ou numa transação.

```lua title="rate limit de janela fixa (script Lua)"
-- KEYS[1] = ratelimit:<usuario>:<janela>, ARGV[1] = limite, ARGV[2] = janela em segundos
local n = redis.call("INCR", KEYS[1])
if n == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[2])  -- só a primeira requisição arma o TTL
end
if n > tonumber(ARGV[1]) then
  return 0   -- bloqueado
end
return 1     -- liberado
```

Janela fixa deixa passar rajada na virada da janela. Para algo mais justo use uma janela deslizante com sorted set (`ZADD` com timestamp, `ZREMRANGEBYSCORE` para limpar o antigo, `ZCARD` para contar).

### Pub/Sub e streams

- **Pub/Sub** (`PUBLISH` / `SUBSCRIBE`): fire-and-forget. Quem não estiver conectado na hora **perde** a mensagem. Bom para notificação efêmera.
- **Streams**: log persistente com *consumer groups*, confirmação (`XACK`) e reprocessamento. É o que você usa para fila/eventos de verdade no Redis.

```text title="stream com consumer group"
XADD pedidos * cliente 42 total 99.90          # * = id gerado automaticamente
XGROUP CREATE pedidos workers $ MKSTREAM       # grupo lê só o que chegar daqui pra frente
XREADGROUP GROUP workers <consumidor-1> COUNT 10 BLOCK 5000 STREAMS pedidos >
XACK pedidos workers <id-da-mensagem>          # confirma o processamento
XPENDING pedidos workers                       # o que foi entregue e não confirmado
XTRIM pedidos MAXLEN ~ 100000                  # limita o tamanho (~ = aproximado, mais barato)
```

### Pipeline e transações

*Pipeline* manda vários comandos de uma vez e lê as respostas juntas: corta o custo de ida e volta de rede, que normalmente é o gargalo, não o Redis. Não é atômico por si só.

```python title="pipeline em Python"
pipe = r.pipeline(transaction=False)   # False = só pipeline, sem MULTI/EXEC
for i in range(1000):
    pipe.set(f"cache:item:{i}", "valor", ex=600)
pipe.execute()                         # um round trip só
```

`MULTI` / `EXEC` dá atomicidade de execução (nada entra no meio), mas **não** há rollback se um comando falhar. Para lógica condicional atômica, use Lua (`EVAL`) ou `WATCH`.

### Big keys e hot keys

Uma chave gigante (lista com milhões de itens, hash enorme) trava o servidor, porque o Redis executa comandos em uma thread principal. Procure:

```shell title="achar big keys sem bloquear"
redis-cli --bigkeys                    # amostra por tipo
redis-cli --memkeys                    # maiores consumidores de memória
```

```text title="inspecionar e apagar sem travar"
MEMORY USAGE <chave>                   # bytes aproximados da chave
UNLINK <chave-grande>                  # apaga em background (DEL bloqueia)
SSCAN <set> 0 COUNT 100                # percorrer em pedaços, igual HSCAN/ZSCAN
```

Quebre estruturas grandes em pedaços (*sharding* manual: `user:42:eventos:2026-12`) e evite `SMEMBERS`, `HGETALL` e `LRANGE 0 -1` em coleções que podem crescer sem limite.

### Persistência: RDB vs AOF

| | RDB | AOF |
| --- | --- | --- |
| O que é | Snapshot do dataset em intervalos | Log de cada escrita, reaplicado no restart |
| Perda em crash | Tudo desde o último snapshot | Em geral no máximo ~1s com `appendfsync everysec` |
| Restart | Rápido | Mais lento (replay) |
| Tamanho | Compacto | Maior (reescrito por `BGREWRITEAOF`) |

```text title="redis.conf: AOF com fsync por segundo, mais RDB"
appendonly yes
appendfsync everysec          # equilíbrio entre durabilidade e desempenho
save 3600 1 300 100 60 10000  # RDB: após N segundos com pelo menos M mudanças (confira os padrões da sua versão)
```

Se Redis é só cache, dá para desligar a persistência (`save ""` e `appendonly no`) e ganhar desempenho. Se guarda dado que importa, use AOF (ou o equivalente gerenciado), e teste o restore de verdade.

### Alta disponibilidade e escala

- **Replicação**: réplicas são assíncronas; num failover você pode perder as últimas escritas.
- **Sentinel**: monitora um primário e suas réplicas e promove uma réplica quando o primário cai. Não divide dados.
- **Cluster**: divide as chaves em 16384 *hash slots* entre vários primários. Escala memória e escrita, mas comandos com várias chaves só funcionam se elas caírem no mesmo slot. Use *hash tags*: `{user:42}:carrinho` e `{user:42}:perfil` vão para o mesmo slot.

### Monitoramento

```text title="comandos de diagnóstico"
INFO                           # visão geral (memory, stats, replication, clients)
SLOWLOG GET 10                 # comandos lentos (executados, não de rede)
LATENCY DOCTOR                 # diagnóstico de latência
CLIENT LIST                    # quem está conectado
MONITOR                        # mostra TODOS os comandos: só em debug rápido, pesa em produção
```

Acompanhe: memória usada vs `maxmemory`, `evicted_keys`, taxa de acerto (`keyspace_hits` / `keyspace_misses`), conexões, `connected_slaves`/lag de replicação e latência.

### Segurança

- **ACL**: crie usuários com permissões mínimas em vez de usar a senha única do `default`.
- **TLS** em tudo que sai da máquina; nunca exponha a porta 6379 na internet.
- Desabilite ou renomeie comandos perigosos para apps (`FLUSHALL`, `CONFIG`, `DEBUG`, `KEYS`).

```text title="usuário de app com acesso só ao prefixo dele"
ACL SETUSER app-pedidos on ><senha-forte> ~pedidos:* +@read +@write -@dangerous
ACL LIST
ACL WHOAMI
```

### Backup e restore

```shell title="gerar RDB de fora do servidor"
redis-cli -h <host> -p 6379 --rdb /backup/dump-<data>.rdb
```

Para restaurar num Redis próprio, pare o servidor, coloque o `dump.rdb` (ou os arquivos AOF) no diretório de dados e suba de novo. Backup que nunca foi restaurado não é backup: teste periodicamente.

## Usando na cloud

### Qual serviço escolher

| Nuvem | Serviço | Observação |
| --- | --- | --- |
| AWS | **ElastiCache** (Redis OSS / Valkey) | Cache gerenciado; modo cluster ou não; pode ser *serverless* |
| AWS | **MemoryDB** | Compatível com Redis, com log transacional multi-AZ para **durabilidade**; serve como banco primário |
| Azure | **Azure Cache for Redis** / **Azure Managed Redis** | Confira o status de cada oferta e a página de retirada/migração na documentação, porque a linha de produtos vem mudando |
| GCP | **Memorystore** (for Redis, for Redis Cluster, for Valkey) | Confira qual variante está disponível na sua região |
| Multi | **Redis Cloud** (Redis Inc.) | Funcionalidades do Redis Stack/Enterprise (busca, JSON, séries temporais), em AWS/Azure/GCP |

A licença do Redis mudou nos últimos anos, e o **Valkey** (fork mantido pela Linux Foundation) virou a opção de código aberto adotada por vários provedores. Para uso comum (comandos de cache, listas, streams) a compatibilidade é alta, mas confirme comando a comando e módulos (JSON, busca) antes de migrar.

### Gerenciado vs self-hosted

- **Gerenciado** vale quando você quer failover, patches, backup e métricas sem montar Sentinel/Cluster na mão. É a escolha padrão para produção em equipe pequena.
- **Self-hosted** (Docker, VM, Kubernetes) vale para dev, custo muito sensível, controle de versão/módulos ou ambiente sem nuvem. O preço é operar HA, backup e segurança por conta própria.

### Subir e conectar

Em todos eles o Redis fica dentro de uma rede privada (VPC/VNet), sem IP público. Sua aplicação precisa estar na mesma rede ou conectada por peering/VPN. Exemplo com a AWS CLI:

```shell title="criar um replication group no ElastiCache (exemplo mínimo)"
aws elasticache create-replication-group \
  --replication-group-id <meu-redis> \
  --replication-group-description "cache da aplicacao" \
  --engine valkey \
  --cache-node-type <tipo-de-no> \
  --num-cache-clusters 2 \
  --automatic-failover-enabled \
  --transit-encryption-enabled \
  --at-rest-encryption-enabled \
  --cache-subnet-group-name <subnet-group> \
  --security-group-ids <sg-id>
```

```shell title="conectar com TLS e autenticação"
redis-cli --tls -h <endpoint-do-servico> -p 6379 --user <usuario> --pass <senha>
```

:::tip Confirme as flags
Flags e engines aceitas mudam com o tempo. Rode `aws elasticache create-replication-group help` e veja a documentação do serviço para a sua região antes de copiar.
:::

### Alta disponibilidade, réplicas e backup

- Use pelo menos uma **réplica em outra zona** com failover automático; sem isso, "gerenciado" não te protege de queda de AZ.
- Leituras podem ir para réplicas (endpoint de leitura), sabendo que há atraso de replicação.
- Backups automáticos/snapshots existem nos serviços, com retenção configurável. Para cache puro, nem sempre vale pagar por isso. Para MemoryDB e Redis Cloud, veja a durabilidade que cada plano promete.

### Custos e pegadinhas

- O custo é dominado pelo **tamanho do nó (RAM)**, número de réplicas e tráfego entre zonas. Não vou citar preços: use a calculadora oficial de cada provedor.
- Subdimensionar leva a eviction/`OOM`; superdimensionar custa caro 24 horas por dia. Monitore `used_memory` e `evicted_keys` antes de decidir.
- Alterar tipo de nó, versão ou número de shards pode causar **failover/indisponibilidade breve**: faça em janela de manutenção e teste o cliente com reconexão.
- Cluster gerenciado exige cliente *cluster-aware* e respeita a regra de slots.
- Alguns comandos e configs (`CONFIG`, `DEBUG`, módulos) são restritos no gerenciado; veja a lista de suportados.
- **Lock-in**: usar só o protocolo e comandos padrão mantém a saída fácil (exportar RDB e importar em outro lugar). Recursos exclusivos (módulos do Redis Cloud, parâmetros proprietários) amarram você.

## Boas práticas

- [ ] Defina `maxmemory` e `maxmemory-policy` de propósito (cache: `allkeys-lru`/`lfu`).
- [ ] Todo dado de cache tem TTL, com jitter.
- [ ] Padrão de chaves com prefixo por app/ambiente (ver [padrão de chaves](./03%20-%20Padrao%20de%20chaves.md)).
- [ ] `SCAN`/`SSCAN`/`HSCAN` em vez de `KEYS` e `SMEMBERS` em produção; `UNLINK` para apagar chaves grandes.
- [ ] Pipeline para lotes; Lua para operações atômicas compostas.
- [ ] Pool de conexões reaproveitado, com timeout e retry com *backoff*.
- [ ] ACL com usuário mínimo por aplicação, TLS ligado, sem exposição pública.
- [ ] Alertas em memória, eviction, latência, lag de replicação e conexões.
- [ ] Restore testado, e a aplicação sobrevive ao Redis fora do ar (o banco principal aguenta o tráfego sem o cache?).
- [ ] Sem segredos ou dados sensíveis em chaves (aparecem em logs e métricas).

## Armadilhas clássicas em produção

- **Cache como fonte da verdade**: sem persistência e sem eviction controlada, um restart apaga tudo.
- **Cache stampede**: TTL igual para tudo ou chave quente expirando sem lock de recarga derruba o banco.
- **Big key** no meio do caminho: um `HGETALL` ou `DEL` gigante congela todo mundo, porque a thread é uma só.
- **`KEYS *` e `MONITOR`** deixados em script ou em debug.
- **Failover e escrita perdida**: réplica assíncrona e lock/contador que "sumiu" depois da promoção.
- **Lock sem TTL ou sem token**: processo morre e o lock fica preso, ou um cliente apaga o lock do outro.
- **Pub/Sub tratado como fila**: mensagem perdida sem aviso; use streams.
- **Cluster com multi-chave**: `CROSSSLOT` aparece quando as chaves não compartilham o slot.
- **Senha única, porta aberta e sem TLS**: instâncias Redis expostas na internet são alvo recorrente.
- **Fragmentação e fork**: com RDB/AOF, o `fork` pode dobrar o uso de memória por um instante; deixe folga em vez de ocupar 100% da RAM.
- **Reconexão ingênua**: milhares de clientes reconectando juntos após um failover. Use backoff com jitter.

## Referências

- [Documentação do Redis](https://redis.io/docs/latest/)
- [Eviction e maxmemory](https://redis.io/docs/latest/develop/reference/eviction/)
- [Persistência (RDB e AOF)](https://redis.io/docs/latest/operate/oss_and_stack/management/persistence/)
- [Streams](https://redis.io/docs/latest/develop/data-types/streams/)
- [Distributed locks (Redlock)](https://redis.io/docs/latest/develop/use/patterns/distributed-locks/)
- [ACL](https://redis.io/docs/latest/operate/oss_and_stack/management/security/acl/)
- [Valkey](https://valkey.io/)
- [Amazon ElastiCache](https://docs.aws.amazon.com/elasticache/)
- [Amazon MemoryDB](https://docs.aws.amazon.com/memorydb/)
- [Azure Cache for Redis](https://learn.microsoft.com/azure/azure-cache-for-redis/)
- [Memorystore (Google Cloud)](https://cloud.google.com/memorystore/docs)
- [Redis Cloud](https://redis.io/docs/latest/operate/rc/)
