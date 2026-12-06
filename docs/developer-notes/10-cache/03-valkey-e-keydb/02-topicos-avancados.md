---
title: "Valkey e KeyDB: tópicos avançados"
description: "Migração do Redis para Valkey, replicação, cluster, ACL, multithreading do KeyDB, ElastiCache e MemoryDB com Valkey, custos, lock-in e armadilhas de produção."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [valkey, keydb, redis, migracao, cluster, replicacao, cloud, aws, elasticache, memorydb]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Em produção, a pergunta raramente é "qual comando existe", e sim **como migrar sem derrubar nada, como manter alta disponibilidade e quanto isso custa**. Do Redis open source para o Valkey a migração costuma ser quase um *drop-in* (troca direta), mas o "quase" mora nos detalhes: versão de origem, módulos, formato do RDB e clientes. Na cloud, a AWS tem Valkey gerenciado (ElastiCache e MemoryDB); o KeyDB você tende a operar por conta própria. Esta nota assume que você leu o [guia rápido](./01-guia-rapido.md).
:::

## Dicas avançadas

### Migrando do Redis para o Valkey

A regra de ouro: **descubra a versão do Redis de origem antes de qualquer coisa**. O Valkey nasceu do Redis 7.2.4, então a compatibilidade é mais forte quando você vem da linha 7.2 ou anterior, e merece teste quando vem de Redis 7.4 em diante.

```shell title="descobrir a versão e os recursos em uso"
# Versão do servidor de origem
redis-cli -h <host-origem> -a <senha> INFO server | grep redis_version

# Módulos carregados (se vier vazio, ótimo: nada a portar)
redis-cli -h <host-origem> -a <senha> MODULE LIST

# Comandos mais usados, para checar se todos existem no destino
redis-cli -h <host-origem> -a <senha> INFO commandstats
```

Checklist de compatibilidade antes de mexer:

| Item | O que verificar |
| ---- | --------------- |
| Versão de origem | 7.2.x ou anterior tende a ser o caminho mais liso; acima disso, teste |
| Módulos | RedisJSON, busca, séries temporais etc. não vêm no núcleo do Valkey; veja os módulos da comunidade e valide funcionalidade e licença |
| Formato do RDB | RDB de versões novas do Redis pode não ser lido pelo Valkey; teste o carregamento em ambiente de homologação |
| Scripts Lua e Functions | rode a suíte de testes que cobre esses scripts |
| Clientes | a maioria funciona sem mudança; confirme o `HELLO`/RESP3 se você usa |
| Ferramentas | scripts que chamam `redis-server` e `redis-cli` pelo nome precisam de ajuste |

:::tip Como verificar de verdade
O projeto publica notas de versão e a documentação de compatibilidade no [site do Valkey](https://valkey.io/). Leia a seção de migração e as *release notes* da versão-alvo. Se um recurso crítico seu não estiver ali, assuma que **não** está garantido e teste.
:::

#### Estratégia 1: réplica e promoção (sem perda)

Funciona bem quando a origem é uma versão compatível. O Valkey entra como réplica do Redis, sincroniza, e você promove na hora da virada.

```shell title="Valkey como réplica do Redis, depois promoção"
# 1) No Valkey novo: aponta para o Redis atual como primário
valkey-cli -a <senha-valkey> REPLICAOF <host-redis> 6379

# 2) Se o Redis tem senha, informe antes
valkey-cli -a <senha-valkey> CONFIG SET masterauth <senha-redis>

# 3) Acompanhe até master_link_status:up e lag próximo de zero
valkey-cli -a <senha-valkey> INFO replication

# 4) Na janela de virada: pare as escritas no Redis, espere zerar o lag,
#    promova o Valkey e aponte os clientes para ele
valkey-cli -a <senha-valkey> REPLICAOF NO ONE
```

Se a sincronização falhar com erro de versão ou de formato, é sinal de incompatibilidade entre as versões: caia para a estratégia 2.

#### Estratégia 2: exportar e importar por chave

Mais lenta, mas independe de formato interno. Você percorre as chaves com `SCAN` e copia com `DUMP`/`RESTORE`, ou usa uma ferramenta de migração.

```shell title="copiar chaves de um servidor para outro (didático)"
# Percorre as chaves de forma segura (SCAN) e copia uma a uma.
# Em volume grande prefira uma ferramenta dedicada, isto é só para entender a ideia.
redis-cli -h <host-origem> -a <senha-origem> --scan --pattern 'sessao:*' | while read -r chave; do
  # MIGRATE move a chave direto entre servidores; COPY mantém na origem
  redis-cli -h <host-origem> -a <senha-origem> \
    MIGRATE <host-destino> 6379 "$chave" 0 5000 COPY AUTH <senha-destino>
done
```

#### Estratégia 3: simplesmente não migrar os dados

Se é **cache puro**, a opção mais simples costuma ser subir o Valkey vazio, apontar a aplicação e deixar o cache esquentar. Planeje o pico de carga no banco de origem durante o aquecimento (veja *cache stampede* nas armadilhas).

:::tip Teste de baixo risco
Suba o Valkey em paralelo, envie uma cópia do tráfego de leitura (*shadow traffic*) e compare resultados e latência antes de virar de verdade.
:::

### Replicação e alta disponibilidade

Os três (Redis, Valkey e KeyDB) usam o mesmo desenho: um primário, réplicas, e um mecanismo de failover.

| Modo | Para que serve | Quando usar |
| ---- | -------------- | ----------- |
| Primário e réplica | cópia para leitura e para recuperação | ambientes simples |
| **Sentinel** | detecta falha e promove uma réplica automaticamente | HA sem particionar dados |
| **Cluster** | divide as chaves em 16384 *hash slots* entre nós | dados maiores que um nó ou mais escrita que um nó aguenta |

```yaml title="docker-compose.yml (Valkey com réplica, para estudo)"
services:
  primario:
    image: valkey/valkey:8.0.1
    command: ["valkey-server", "--appendonly", "yes"]
  replica:
    image: valkey/valkey:8.0.1
    # Aponta para o serviço "primario" da mesma rede do compose
    command: ["valkey-server", "--replicaof", "primario", "6379"]
    depends_on:
      - primario
```

:::warning Replicação é assíncrona
Se o primário cair logo depois de aceitar uma escrita, ela pode não ter chegado à réplica. Para cache isso é aceitável; para qualquer dado que você não pode perder, não é. O comando `WAIT` ajuda a pedir confirmação de réplicas, mas **não** transforma o sistema em consistência forte.
:::

No modo Cluster, o cliente precisa suportar *cluster mode* (redirecionamentos `MOVED`/`ASK`). Comandos com várias chaves só funcionam se todas caírem no mesmo *slot*; use *hash tags* (`{usuario:42}:carrinho` e `{usuario:42}:perfil` vão para o mesmo slot, e as chaves entre chaves definem o slot).

### Segurança: ACL, TLS e rede

```text
# ACL: um usuário de aplicação só com o que precisa (digitar no valkey-cli)
ACL SETUSER app on >'<senha-do-app>' ~sessao:* +get +set +del +expire +ttl
ACL SETUSER default off      # desliga o usuário padrão aberto
ACL LIST                     # confere o resultado
```

- **ACLs** limitam comandos e padrões de chave por usuário; use um usuário por aplicação e, se possível, bloqueie comandos perigosos (`FLUSHALL`, `CONFIG`, `KEYS`).
- **TLS** em trânsito para tudo que sai da máquina; é suportado nos três, configurado por `tls-port` e certificados.
- **Rede privada**: nunca publique a porta na internet. Trate a senha como segredo, não como proteção principal.

### Desempenho e threads

**Valkey** e o Redis moderno mantêm a execução de comandos em uma thread principal e podem usar threads auxiliares para I/O de rede. As versões recentes do Valkey investiram nisso; leia as *release notes* da versão que você usa para saber o que de fato foi entregue e como habilitar (parâmetros como `io-threads`).

**KeyDB** tem outra filosofia: várias threads atendem conexões e executam comandos no mesmo nó.

```text
# Trechos do keydb.conf (nomes de diretivas do KeyDB; confirme na sua versão)
server-threads 4              # número de threads de serviço
server-thread-affinity true   # fixa cada thread em um núcleo (opcional)
```

```text
# Replicação ativa e multi-master do KeyDB (recurso próprio dele)
active-replica yes            # a réplica também aceita escrita
multi-master yes              # vários nós se replicam entre si
replicaof <host-par> 6379     # com multi-master, é possível apontar para pares
```

:::warning Multi-master não é mágica
Quando dois nós aceitam escrita na mesma chave, existe resolução de conflitos (a documentação do KeyDB descreve a regra, por tempo da escrita). Isso é ótimo para alguns cenários e perigoso para outros. Estude a regra e teste partições de rede antes de confiar nisso para dado importante.
:::

:::tip Não acredite em benchmark alheio
Multithread só ajuda se a **CPU do nó** é o gargalo. Se o gargalo é rede, latência de cliente ou comandos lentos, mais threads não mudam nada. Meça com `valkey-benchmark` na sua carga, com o seu tamanho de valor e padrão de comandos.
:::

### Observabilidade

```shell title="comandos de diagnóstico"
# Memória, fragmentação e política de despejo
valkey-cli -a <senha> INFO memory

# Operações por segundo, hits e misses (calcule a taxa de acerto do cache)
valkey-cli -a <senha> INFO stats | grep -E 'keyspace_hits|keyspace_misses|instantaneous_ops'

# Comandos lentos registrados
valkey-cli -a <senha> SLOWLOG GET 10

# Maiores chaves (varre com SCAN, cuidado em produção grande)
valkey-cli -a <senha> --bigkeys

# Latência medida a partir do cliente
valkey-cli -a <senha> --latency
```

Use o *exporter* do Prometheus para Redis (que fala com Valkey também, pelo protocolo; valide a versão) ou as métricas do CloudWatch no serviço gerenciado. Alarmes mínimos: memória usada, `evicted_keys`, conexões, taxa de acerto, latência e lag de replicação.

## Usando na cloud

### AWS (onde o Valkey é cidadão de primeira classe)

| Serviço | O que é | Quando considerar |
| ------- | ------- | ----------------- |
| **Amazon ElastiCache para Valkey** | cache gerenciado, com modo de nós provisionados e modo serverless | cache e sessões, o caso mais comum |
| **Amazon MemoryDB para Valkey** | banco em memória durável (usa um log transacional multi-AZ) | quando você quer usar como banco primário, não só cache |

Pontos de atenção:

- **Disponibilidade das versões e motores muda**: a AWS adicionou Valkey ao ElastiCache e ao MemoryDB em 2024 (o anúncio está no blog *What's New*). Confira a lista de versões e regiões atuais na documentação.
- **Preços**: a AWS divulgou que o Valkey tem preço diferente (menor) que o motor Redis OSS nesses serviços, mas **os valores mudam**. Use a página de preços e a calculadora oficial da AWS para o seu tipo de instância e região.
- **Migração para o gerenciado**: o ElastiCache costuma permitir criar um cluster a partir de um backup (RDB) ou fazer a migração online; veja a documentação de "migração de Redis OSS para Valkey" no serviço. Existe também a atualização de engine de um cluster Redis OSS para Valkey com poucos passos, segundo a documentação (confirme os pré-requisitos).
- **Redis OSS e Valkey lado a lado**: o mesmo serviço pode oferecer ambos os motores durante um período; a política de versões antigas segue o ciclo da AWS.
- **MemoryDB** é mais caro por ser durável; só use quando a durabilidade é requisito. Para cache, ElastiCache.

```shell title="criar um grupo de replicação ElastiCache com Valkey (exemplo da CLI)"
# Confira os parâmetros e a versão do motor na documentação atual antes de rodar
aws elasticache create-replication-group \
  --replication-group-id <meu-cache> \
  --replication-group-description "cache da aplicacao" \
  --engine valkey \
  --engine-version <versao-do-valkey> \
  --cache-node-type <tipo-de-no> \
  --num-node-groups 1 \
  --replicas-per-node-group 1 \
  --automatic-failover-enabled \
  --multi-az-enabled \
  --transit-encryption-enabled \
  --at-rest-encryption-enabled
```

### Azure e Google Cloud

- **Azure**: o serviço de cache gerenciado da Microsoft é baseado no Redis (acordo de licenciamento com a Redis Ltd.) e passou por mudanças de oferta e nomenclatura. **Não conte com Valkey gerenciado nativo na Azure sem conferir o catálogo atual**; se precisar, o caminho comum é rodar o Valkey em AKS ou em VMs por conta própria.
- **Google Cloud**: o Memorystore tem ofertas para Redis e já anunciou suporte a Valkey. Confira na documentação do Memorystore a disponibilidade, modos (cluster ou não) e regiões.
- **Outros**: alguns provedores especializados (por exemplo a Aiven) oferecem Valkey gerenciado. Valide cada oferta pelo site do fornecedor.

### Gerenciado vs self-hosted

| Critério | Gerenciado | Self-hosted (Docker, K8s, VM) |
| -------- | ---------- | ----------------------------- |
| Operação (patch, failover, backup) | do provedor | sua |
| Custo por GB de RAM | maior, tudo incluso | menor, mas você paga em horas de gente |
| Controle de versão e configuração | limitado a parâmetros expostos | total |
| Alta disponibilidade | multi-AZ pronto | você monta (Sentinel ou Cluster) |
| Lock-in | médio (modos e features próprios) | baixo |
| KeyDB | quase nunca disponível | caminho normal |
| Quando faz sentido | equipe pequena, produção séria | custo apertado, requisito de versão ou de feature específica |

### Lock-in e plano de saída

Como Valkey, Redis e KeyDB falam o mesmo protocolo, o lock-in **de protocolo** é baixo. O de **operação** não: nomes de parâmetros, formato de backup, regras de rede e IAM são do provedor. Mantenha o plano de saída em dia:

- Teste periodicamente a restauração de um backup RDB em um Valkey local.
- Evite recursos exclusivos de uma oferta sem justificativa.
- Documente os parâmetros (`maxmemory-policy`, `timeout` etc.) como código, no Terraform ou equivalente.

### HA e custo na prática

- **Multi-AZ** com ao menos uma réplica por shard. Réplica custa o mesmo que o primário; o preço da disponibilidade é dobrar a RAM.
- **Dimensione pela memória**, não só pela CPU. Considere sobra para fragmentação e para *fork* durante o snapshot (por isso reserva de memória).
- **Serverless** é prático para carga imprevisível, mas calcule o custo contra nós provisionados no seu volume real.
- **Transferência entre zonas e regiões** costuma ser a surpresa da fatura: leia pela mesma zona quando possível.

## Boas práticas

Checklist de produção:

- [ ] Versão **fixada** (imagem Docker ou engine do serviço) e plano de atualização.
- [ ] Licença da versão em uso **verificada** no repositório e aprovada pelo jurídico, se necessário.
- [ ] `maxmemory` e `maxmemory-policy` definidos (ex.: `allkeys-lru` para cache).
- [ ] **Todas as chaves de cache com TTL**, com variação aleatória (*jitter*) para evitar expiração em massa.
- [ ] Usuário de aplicação com ACL mínima; usuário `default` desabilitado.
- [ ] TLS e rede privada; porta nunca exposta à internet.
- [ ] Persistência escolhida de propósito (RDB, AOF ou nenhuma) e backup copiado para fora do nó.
- [ ] Restauração de backup **testada**.
- [ ] HA (Sentinel, Cluster ou Multi-AZ) com failover **testado** em homologação.
- [ ] Cliente com *timeout*, *retry* com *backoff* e *connection pool* configurados.
- [ ] Nomes de chave padronizados (`app:entidade:id`) e versionados se o formato do valor mudar.
- [ ] Alarmes: memória, evictions, taxa de acerto, latência, conexões e lag de replicação.
- [ ] Comandos perigosos (`KEYS`, `FLUSHALL`, `CONFIG`) restritos por ACL.
- [ ] Aplicação funciona (mais lenta, mas viva) com o cache **fora do ar**.

## Armadilhas clássicas em produção

:::warning Cache stampede
Uma chave popular expira e centenas de requisições vão ao banco ao mesmo tempo. Mitigue com *jitter* no TTL, *lock* de recomputação (`SET chave valor NX PX 5000`), cache de "valor antigo" enquanto recalcula, ou renovação antecipada.
:::

:::warning Memória sem teto
Sem `maxmemory`, o servidor cresce até o kernel matar o processo (OOM). Com `noeviction`, as escritas passam a falhar quando enche. Escolha a política conscientemente.
:::

- **Fork do snapshot dobra a memória**: RDB e reescrita de AOF fazem `fork`; sob muita escrita o uso de memória pode subir bastante. Deixe margem e monitore.
- **Chaves gigantes (*big keys*) e comandos O(N)**: `HGETALL` num hash de milhões de campos ou `LRANGE 0 -1` numa lista enorme travam o servidor para todo mundo. Pagine com `HSCAN`/`SSCAN`/`ZSCAN`.
- **`KEYS *` em produção**: use `SCAN`.
- **Hot key**: uma chave recebendo tráfego demais satura um nó (e, em cluster, um slot). Replique o valor em vários nomes ou use cache local na aplicação.
- **Failover e conexões**: clientes sem reconexão e sem *timeout* ficam pendurados na promoção de réplica. Teste derrubando o primário.
- **Cluster e operações multi-chave**: `MGET`, transações e scripts com chaves em slots diferentes falham com `CROSSSLOT`. Use *hash tags* de forma consciente.
- **Persistência confundida com durabilidade**: AOF com `everysec` pode perder cerca de 1 segundo de escritas; RDB perde tudo desde o último snapshot. Para durabilidade real, considere o MemoryDB ou outro banco.
- **Mudança de licença nova no futuro**: baixo risco no Valkey pela governança, mas **sempre** revise a licença ao subir de versão major. O mesmo vale para módulos.
- **KeyDB e dependência de projeto**: confira periodicamente a atividade do repositório; tenha plano de migração para Valkey ou Redis.
- **Diferenças sutis entre versões**: scripts Lua, `OBJECT ENCODING`, saída de `INFO` e nomes de métricas podem variar. Rode a suíte de testes da aplicação contra o motor novo antes de migrar.
- **Consistência de dados sensíveis**: não guarde no cache dados que não podem ser reconstruídos sem uma cópia durável em outro lugar.

## Referências

- [Site oficial do Valkey](https://valkey.io/)
- [Documentação e guias de migração do Valkey](https://valkey.io/docs/)
- [Repositório do Valkey](https://github.com/valkey-io/valkey)
- [Documentação do KeyDB](https://docs.keydb.dev/)
- [Repositório do KeyDB](https://github.com/Snapchat/KeyDB)
- [Documentação do Amazon ElastiCache](https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/WhatIs.html)
- [Documentação do Amazon MemoryDB](https://docs.aws.amazon.com/memorydb/latest/devguide/what-is-memorydb.html)
- [Preços do ElastiCache](https://aws.amazon.com/elasticache/pricing/)
- [Documentação do Google Cloud Memorystore](https://cloud.google.com/memorystore/docs)
- [Documentação do Azure Cache for Redis](https://learn.microsoft.com/azure/azure-cache-for-redis/)
- [Especificação do protocolo RESP](https://redis.io/docs/latest/develop/reference/protocol-spec/)
