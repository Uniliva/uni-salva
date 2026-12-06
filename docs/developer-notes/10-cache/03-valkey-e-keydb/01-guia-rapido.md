---
title: "Valkey e KeyDB"
description: "Guia rápido de Valkey (fork do Redis na Linux Foundation) e KeyDB (fork multithread): compatibilidade, Docker, valkey-cli, migração do Redis e quando escolher cada um."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [valkey, keydb, redis, cache, docker, nosql, open-source]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
**Valkey** é um fork do Redis criado em 2024 sob a Linux Foundation, depois que o Redis saiu da licença BSD. **KeyDB** é um fork mais antigo do Redis, focado em **multithreading**. Os dois falam o **protocolo RESP**, então seus clientes, ferramentas e comandos do Redis quase sempre funcionam sem mudar uma linha. A escolha costuma ser mais sobre **licença, governança e suporte na cloud** do que sobre comandos.
:::

## Em uma frase

Valkey e KeyDB são "o Redis com outro crachá": o mesmo modelo de chave-valor em memória (strings, hashes, listas, sets, sorted sets, streams), mas com donos e rumos diferentes. O Valkey seguiu o caminho da **comunidade e de grandes empresas**; o KeyDB apostou em **usar vários núcleos de CPU** em um único nó.

```mermaid
flowchart LR
    R[Redis até 7.2.x<br/>licença BSD] --> V[Valkey<br/>Linux Foundation]
    R --> K[KeyDB<br/>multithread]
    R --> R2[Redis 7.4 em diante<br/>licença nova]
    A[Seu app<br/>cliente Redis] -->|RESP| V
    A -->|RESP| K
    A -->|RESP| R2
```

:::note Contexto da mudança de licença
Em março de 2024 a Redis Ltd. trocou a licença do código principal: saiu a BSD-3 (permissiva) e entraram licenças de "código disponível" (RSALv2 e SSPLv1), que **não são open source** pela definição da OSI. Pouco depois, a Linux Foundation anunciou o **Valkey**, um fork a partir do Redis 7.2.4 que continua BSD-3. Mais tarde a Redis Ltd. anunciou o AGPLv3 como mais uma opção a partir do Redis 8.

Não confie só na minha memória para isso, licença é assunto sério. Veja como conferir na seção de [referências](#referências) e em "Dicas e armadilhas".
:::

## Subindo com Docker

### Valkey com docker run

Sobe um Valkey com persistência em volume nomeado e senha. O comando do servidor é `valkey-server`, o equivalente do `redis-server`.

```shell title="subir o Valkey"
# --name: nome do container | -p: <porta-host>:<porta-container>
# -v: volume nomeado; a imagem guarda os dados em /data
# --requirepass: exige senha; --appendonly yes liga o AOF (persistência)
docker run --name uni-valkey \
  -p 6379:6379 \
  -v uni-valkey-data:/data \
  -d valkey/valkey:8.0.1 \
  valkey-server --requirepass <sua-senha> --appendonly yes
```

### Valkey com docker-compose

Mesma coisa, versionável. O `healthcheck` usa o `valkey-cli` de dentro da própria imagem.

```yaml title="docker-compose.yml"
services:
  valkey:
    image: valkey/valkey:8.0.1      # versão fixa; confira as tags no Docker Hub
    container_name: uni-valkey
    restart: unless-stopped
    command: ["valkey-server", "--requirepass", "<sua-senha>", "--appendonly", "yes"]
    ports:
      - "127.0.0.1:6379:6379"       # só o seu computador enxerga a porta
    volumes:
      - valkey-data:/data           # dados persistem aqui
    healthcheck:
      test: ["CMD", "valkey-cli", "-a", "<sua-senha>", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  valkey-data:
```

```shell title="subir e acompanhar"
docker compose up -d
docker compose logs -f valkey
```

### KeyDB com docker run

O KeyDB tem imagem própria da EQ Alpha. A flag `--server-threads` é o grande diferencial: quantas threads atendem conexões.

```shell title="subir o KeyDB"
# --server-threads: número de threads de rede/comandos (ajuste aos seus núcleos)
docker run --name uni-keydb \
  -p 6380:6379 \
  -v uni-keydb-data:/data \
  -d eqalpha/keydb:<tag-fixa> \
  keydb-server /etc/keydb/keydb.conf --server-threads 4 --requirepass <sua-senha>
```

Mapeei para a porta `6380` do host só para você poder rodar Valkey e KeyDB lado a lado.

### KeyDB com docker-compose

```yaml title="docker-compose.yml"
services:
  keydb:
    image: eqalpha/keydb:<tag-fixa>  # veja as tags no Docker Hub e fixe uma
    container_name: uni-keydb
    restart: unless-stopped
    command: ["keydb-server", "/etc/keydb/keydb.conf", "--server-threads", "4", "--requirepass", "<sua-senha>"]
    ports:
      - "127.0.0.1:6380:6379"
    volumes:
      - keydb-data:/data

volumes:
  keydb-data:
```

:::tip Tags e imagens oficiais
Os nomes de imagem e as tags mudam com o tempo. Antes de copiar, abra a página da imagem no Docker Hub (`valkey/valkey` e `eqalpha/keydb`) e escolha uma tag **específica**, nunca `latest`. Confira também se existe a imagem oficial curada pelo Docker (`valkey`) e qual delas o seu time prefere.
:::

## Acessando

### CLI dentro do container

O Valkey traz o `valkey-cli`, irmão do `redis-cli`. Os argumentos são os mesmos (`-h`, `-p`, `-a`, `--scan`...).

```shell title="abrir o valkey-cli no container"
docker exec -it uni-valkey valkey-cli -a <sua-senha>
# para sair: exit ou Ctrl+D

# No KeyDB o cliente se chama keydb-cli
docker exec -it uni-keydb keydb-cli -a <sua-senha>
```

### Usando o redis-cli que você já tem

Como o protocolo é o mesmo, o `redis-cli` antigo conecta normalmente no Valkey e no KeyDB.

```shell title="conectar do host com qualquer cliente RESP"
redis-cli -h 127.0.0.1 -p 6379 -a <sua-senha> ping
```

Saída esperada:

```text
PONG
```

### Exemplo curto em código

Clientes Redis funcionam. Existe também cliente próprio do Valkey (`valkey-py`, `valkey-glide`, etc.), mas para começar o que você já usa serve.

```python title="app.py (redis-py apontando para o Valkey)"
import redis

# Mesma biblioteca de sempre: só o endereço muda
r = redis.Redis(host="localhost", port=6379, password="<sua-senha>",
                decode_responses=True)

# Guarda um valor com expiração de 60s
r.set("sessao:42", "ana", ex=60)

# Lê de volta
print(r.get("sessao:42"))   # ana
print(r.ttl("sessao:42"))   # segundos restantes
```

## Primeiros comandos

Dentro do `valkey-cli` (ou `keydb-cli`):

```text
# Teste de vida
PING

# String com expiração (EX = segundos)
SET produto:1 "caneca" EX 120
GET produto:1

# Contador atômico
INCR visitas:home

# Hash: um "objeto" com campos
HSET cliente:7 nome "Ana" cidade "Recife"
HGETALL cliente:7

# Lista usada como fila simples
LPUSH fila:email "msg1" "msg2"
RPOP fila:email

# Informações do servidor (a primeira linha já diz qual é)
INFO server
```

| Comando | O que faz |
| ------- | --------- |
| `INFO server` | versão, modo e uptime (no Valkey aparece `valkey_version`; confira na sua versão) |
| `DBSIZE` | quantas chaves existem |
| `SCAN 0 MATCH sessao:* COUNT 100` | percorre chaves sem travar o servidor |
| `TTL chave` | segundos até expirar (`-1` sem expiração, `-2` não existe) |
| `CONFIG GET maxmemory` | lê configuração em runtime |

:::warning Nunca use KEYS em produção
`KEYS *` varre tudo de uma vez e bloqueia o servidor (no Valkey, que é basicamente single-thread para comandos, trava todo mundo). Use `SCAN`.
:::

## Vantagens

- **Compatibilidade de protocolo**: seus clientes, o `redis-cli`, bibliotecas e boa parte do que você já sabe de Redis continuam valendo.
- **Valkey: licença BSD-3 e governança aberta**, sob a Linux Foundation, com várias empresas contribuindo. Isso tira o risco de nova troca de licença.
- **Valkey: apoio dos grandes provedores**: a AWS oferece Valkey no ElastiCache e no MemoryDB, e outros provedores também têm ofertas. Confira o catálogo atual do seu provedor.
- **Valkey: evolução ativa** em desempenho, uso de threads de I/O, cluster e replicação. Veja as notas de versão para o que entrou em cada release.
- **KeyDB: multithreading de verdade** em um nó, aproveitando vários núcleos sem precisar montar um cluster só para isso.
- **KeyDB: extras próprios**, como replicação ativa multi-master e armazenamento em FLASH (veja os [tópicos avançados](./02-topicos-avancados.md)).
- **Migração tranquila** vindo do Redis open source antigo (detalhes nos tópicos avançados).

## Desvantagens

- **Compatibilidade não é eterna**: os projetos divergem com o tempo. Comandos e módulos novos do Redis 7.4+/8 podem não existir no Valkey, e vice-versa.
- **Módulos do ecossistema Redis** (busca, JSON, séries temporais, probabilísticos) são produtos separados e com licenças próprias. No Valkey existem módulos equivalentes mantidos pela comunidade, mas não são idênticos. Valide o que você usa.
- **KeyDB: ritmo de desenvolvimento incerto**. Verifique no repositório quando foi o último release e o último commit antes de apostar nele em um projeto novo.
- **KeyDB parou em uma base mais antiga do Redis**: não espere paridade com os recursos mais novos (confira a versão base na documentação).
- **Menos material de estudo** que o Redis, embora a maior parte dele sirva igual.
- **Ainda é memória**: tudo que cabe só em RAM custa RAM. Persistência existe, mas não transforma o produto em banco relacional.

## Onde e quando usar

| Cenário | Por que Valkey ou KeyDB servem |
| ------- | ------------------------------ |
| Cache de consultas e de páginas | latência de memória, expiração nativa |
| Sessões de usuário | chave com TTL, simples e rápido |
| Rate limiting e contadores | `INCR` atômico e expiração |
| Filas leves, pub/sub e streams | estruturas nativas |
| Leaderboards e rankings | sorted sets |
| Quer sair da licença nova do Redis | Valkey é o caminho mais comum |
| Nó único com muita CPU sobrando | KeyDB com várias threads |

### Qual escolher, rapidamente

| Situação | Tendência |
| -------- | --------- |
| Projeto novo, sem amarras, quer open source puro | **Valkey** |
| Vai usar serviço gerenciado na AWS | **Valkey** (ElastiCache e MemoryDB) |
| Já usa Redis até 7.2 e quer só trocar de fornecedor | **Valkey** |
| Precisa dos módulos e recursos comerciais do Redis | **Redis** (avalie a licença) |
| Quer multi-master ou FLASH e aceita o risco de projeto menos ativo | **KeyDB** |
| Tem pouco volume e já roda Redis feliz | **fique onde está**, sem pressa |

## Quando NÃO usar

- **Fonte única da verdade com garantias relacionais**: use PostgreSQL ou MySQL. Cache é cache, e pode perder dados em falha.
- **Dataset muito maior que a RAM disponível** e sem necessidade de latência de memória: um banco em disco custa menos.
- **Consultas complexas, joins e relatórios**: banco relacional ou analítico.
- **Dependência pesada de módulos proprietários do Redis**: antes de migrar, teste se o equivalente existe.
- **KeyDB em projeto de longa vida sem plano B**: se a manutenção parar, você herda o risco. Valkey é a aposta mais segura entre os dois.

## Quem usa e por quê

Sem inventar números, aqui vai o que é público e fácil de conferir:

| Quem | Como aparece |
| ---- | ------------ |
| **Linux Foundation e empresas apoiadoras** | o Valkey nasceu sob a LF com apoio de empresas que já contribuíam para o Redis (entre elas a AWS e a Google Cloud; confira a lista atual no site do projeto) |
| **AWS** | oferece Valkey no ElastiCache e no MemoryDB, com opções serverless |
| **Distribuições Linux** | várias já empacotam o Valkey nos repositórios, muitas vezes como substituto do pacote `redis` |
| **Snap** | adquiriu a KeyDB e liberou o código sob licença BSD, segundo o repositório do projeto |

O motivo se repete: **previsibilidade de licença** (Valkey) e **mais desempenho por nó** (KeyDB).

## Dicas e armadilhas

:::tip Como conferir licença e versão você mesmo
- Abra o arquivo `LICENSE` (e o `COPYING`, se houver) no repositório oficial de cada projeto, na tag exata da versão que você usa.
- No Docker, rode `docker run --rm valkey/valkey:<tag> valkey-server --version` e compare com as notas de versão.
- Para compliance, peça ao jurídico para ler a licença da **versão** em produção. Licença muda por versão, não por nome do produto.
:::

:::warning Não exponha a 6379 na internet
Redis, Valkey e KeyDB nasceram para rede confiável. Sem senha e sem firewall, qualquer um escreve no seu cache. Use `127.0.0.1:6379:6379` no Docker, rede privada, ACL e TLS.
:::

- **`redis-cli` e `valkey-cli`**: são intercambiáveis para o dia a dia, mas confira em `--version` o que está instalado para não depender de um recurso que só um deles tem.
- **Fixe a versão**: tag específica, nunca `latest`.
- **Persistência não é backup**: copie o RDB/AOF para fora do servidor.
- **Defina `maxmemory` e a política de despejo** (por exemplo `allkeys-lru` para cache puro). Sem isso, o servidor cresce até o sistema matá-lo.
- **Comparações de desempenho**: desconfie de qualquer número de benchmark que você não rodou na sua carga. Use `valkey-benchmark` (ou `redis-benchmark`) no seu ambiente.
- **Comandos de operação mudam de nome**: scripts que chamam `redis-server` ou `redis-cli` direto podem precisar de ajuste ao migrar.

## Referências

- [Site oficial do Valkey](https://valkey.io/)
- [Documentação do Valkey](https://valkey.io/docs/)
- [Repositório do Valkey no GitHub](https://github.com/valkey-io/valkey)
- [Imagem valkey/valkey no Docker Hub](https://hub.docker.com/r/valkey/valkey)
- [Site e documentação do KeyDB](https://docs.keydb.dev/)
- [Repositório do KeyDB no GitHub](https://github.com/Snapchat/KeyDB)
- [Imagem eqalpha/keydb no Docker Hub](https://hub.docker.com/r/eqalpha/keydb)
- [Repositório do Redis (confira o arquivo LICENSE)](https://github.com/redis/redis)
