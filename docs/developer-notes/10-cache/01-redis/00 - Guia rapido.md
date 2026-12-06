---
title: "Redis"
description: "Guia rápido do Redis: subir com Docker (senha e persistência), acessar com redis-cli, primeiros comandos, prós, contras, quando usar e mapa das notas."
sidebar_position: 0
sidebar_label: "Guia rápido"
tags: [redis, cache, docker, nosql]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
O **Redis** é um banco de dados **chave-valor em memória** (RAM), de resposta quase instantânea. Na prática ele é o cache mais usado do mundo, mas também serve para sessão, contador, ranking, fila leve e mensageria. Esta nota é a porta de entrada: sobe o servidor, mostra os primeiros comandos e aponta para as notas de aprofundamento.
:::

## Em uma frase

Pense no Redis como um **grande dicionário (`chave -> valor`) que mora na memória**, só que com superpoderes: o valor não é só texto, pode ser lista, conjunto, ranking, hash (objeto), stream... e cada chave pode ter prazo de validade. Como ele não vai ao disco a cada leitura, responde em microssegundos e alivia o banco principal.

```mermaid
flowchart LR
    A[Aplicação] -->|1. busca na chave| B[(Redis)]
    B -->|hit: devolve| A
    A -->|2. miss: consulta| C[(Banco principal)]
    C -->|dado| A
    A -->|3. grava com TTL| B
```

:::note Curiosidade
O nome vem de *REmote DIctionary Server*. Ele roda os comandos em uma thread principal, por isso cada comando é atômico, e por isso um comando lento (ou uma chave gigante) trava todo mundo.
:::

## Subindo com Docker

### Com docker run

Sobe o Redis com senha e com persistência AOF, guardando os dados em um volume nomeado (sem o volume, apagar o container apaga os dados).

```shell title="subir o Redis com senha e persistência"
# --requirepass: exige senha | --appendonly yes: grava um log de escritas (AOF)
# -v: volume nomeado em /data, onde o Redis grava os arquivos
docker run --name uni-redis \
  -p 6379:6379 \
  -v uni-redis-data:/data \
  -d redis:7.4 \
  redis-server --requirepass <sua-senha> --appendonly yes
```

A instalação mais simples (sem senha, sem volume) está em [Instalação Docker](./01%20-%20Instala%C3%A7%C3%A3o%20Docker.md); serve para testar, não para guardar nada que importe.

### Com docker-compose

Mesma coisa, só que versionável. O `healthcheck` evita que a aplicação tente conectar antes de o Redis responder.

```yaml title="docker-compose.yml"
services:
  redis:
    image: redis:7.4              # fixe a versão (confira as tags no Docker Hub)
    container_name: uni-redis
    restart: unless-stopped
    # senha por placeholder e AOF ligado para sobreviver a restart
    command: ["redis-server", "--requirepass", "<sua-senha>", "--appendonly", "yes"]
    ports:
      - "127.0.0.1:6379:6379"     # só a própria máquina acessa; nunca exponha na internet
    volumes:
      - redis-data:/data          # arquivos AOF/RDB persistem aqui
    healthcheck:
      test: ["CMD-SHELL", "redis-cli -a <sua-senha> ping | grep PONG"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  redis-data:
```

```shell title="subir e acompanhar"
docker compose up -d
docker compose logs -f redis
```

:::warning Senha no arquivo
`<sua-senha>` é só um placeholder. Em projeto real, leia a senha de uma variável de ambiente ou de um arquivo `.env` que **não** vai para o Git.
:::

## Acessando

### redis-cli dentro do container

```shell title="abrir o redis-cli"
docker exec -it uni-redis redis-cli
# dentro do cli, autentique com o comando AUTH (a senha não fica no histórico do shell)
# para sair: quit ou exit
```

```text title="autenticar e testar"
AUTH <sua-senha>
PING
```

Saída esperada:

```text
OK
PONG
```

### Ferramenta gráfica

O **RedisInsight** mostra chaves, memória e comandos lentos com cara de gente. Veja como subir na nota de [instalação](./01%20-%20Instala%C3%A7%C3%A3o%20Docker.md).

### Exemplo curto de código

Conectar e gravar uma chave com validade usando o cliente `redis-py`.

```python title="conectar e usar (redis-py)"
import redis

# decode_responses=True devolve str em vez de bytes
r = redis.Redis(host="localhost", port=6379, password="<sua-senha>", decode_responses=True)

r.set("saudacao", "oi, redis", ex=60)   # expira em 60 segundos
print(r.get("saudacao"))                 # oi, redis
print(r.ttl("saudacao"))                 # segundos restantes
```

## Primeiros comandos

```text title="no redis-cli"
SET nome "uniliva"          # grava
GET nome                    # lê
EXISTS nome                 # 1 se existe
EXPIRE nome 30              # expira em 30s
TTL nome                    # segundos restantes
INCR visitas                # contador atômico
DEL nome                    # apaga
```

Saída esperada (na ordem):

```text
OK
"uniliva"
(integer) 1
(integer) 1
(integer) 30
(integer) 1
(integer) 1
```

O TTL pode mostrar 29 ou 30, dependendo de quanto tempo passou entre os comandos.

## Vantagens

- **Velocidade**: dados na RAM, resposta em submilissegundos na maioria dos casos (meça no seu ambiente).
- **Estruturas de dados prontas**: strings, hashes, listas, sets, sorted sets, streams, bitmaps. Muita lógica que você escreveria em código já vem pronta e atômica.
- **TTL nativo**: dado de cache some sozinho.
- **Simples de operar** para o básico: um binário, um comando para subir.
- **Operações atômicas**: `INCR`, `SET NX`, scripts Lua. Ótimo para contador, lock e rate limit.
- **Ecossistema**: cliente para praticamente toda linguagem e suporte em todas as nuvens.

## Desvantagens

- **Memória é cara e finita**: o dataset tem que caber na RAM (ou você escolhe o que expulsar).
- **Durabilidade opcional**: com a configuração padrão de cache, um restart pode apagar tudo. RDB/AOF ajudam, mas não é um banco transacional completo.
- **Sem consulta rica**: não existe `JOIN` nem `WHERE`. Você precisa modelar pelo acesso (a chave é o índice).
- **Thread principal única** para comandos: um `KEYS *` ou uma chave gigante congela todos os clientes.
- **Replicação assíncrona**: num failover, as últimas escritas podem se perder.
- **Licenciamento mudou** nos últimos anos; existe o fork aberto **Valkey**. Confira a licença da versão que você vai usar.

## Onde e quando usar

- **Cache** de consultas, páginas e respostas de API (o caso número 1). Veja [Redis como cache na aplicação](./09%20-%20Redis%20como%20cache%20na%20aplicacao.md).
- **Sessão de usuário** compartilhada entre várias instâncias da aplicação.
- **Contadores e rate limit** (`INCR` + TTL).
- **Ranking e leaderboard** com sorted sets.
- **Lock distribuído simples** e deduplicação (`SET NX EX`).
- **Fila leve e eventos** com listas, pub/sub ou streams ([Pub-Sub e Streams](./08%20-%20Pub-Sub%20e%20Streams.md)).
- **Dados efêmeros**: tokens de verificação, códigos OTP, *feature flags* temporárias.

## Quando NÃO usar

- **Fonte única da verdade** de dado que não pode ser perdido (financeiro, pedidos). Use um banco durável e deixe o Redis como acelerador.
- **Dataset enorme e frio**, que não cabe na RAM de forma econômica.
- **Consultas ad hoc, relatórios e relacionamentos** complexos: banco relacional ou analítico faz melhor.
- **Mensageria corporativa pesada** (retenção longa, reprocessamento massivo, roteamento complexo): veja a comparação em [Pub-Sub e Streams](./08%20-%20Pub-Sub%20e%20Streams.md).
- **Quando uma estrutura em memória dentro da própria aplicação resolve** e você não precisa compartilhar o cache entre instâncias.

## Quem usa e por quê

Não vou citar números de ninguém (mudam e é fácil errar). O padrão que se repete em empresas de todos os tamanhos: o Redis fica **na frente do banco principal** para absorver leitura repetida, guarda **sessões**, controla **limite de requisições** e alimenta **rankings** e **feeds** em tempo real. Todas as grandes nuvens oferecem Redis (ou Valkey) gerenciado, o que já mostra o quanto ele virou infraestrutura padrão. Para ver casos reais, busque os blogs de engenharia das empresas e a página de casos de uso do próprio Redis.

## Dicas e armadilhas

:::tip Dicas
- Sempre defina **TTL** em dado de cache e `maxmemory` + política de eviction (detalhes em [Tópicos avançados](./06%20-%20Topicos%20avancados.md)).
- Use um **padrão de chave** com prefixo (`app:tipo:id`). Veja [Padrão de chaves](./03%20-%20Padrao%20de%20chaves.md).
- Prefira `SCAN` a `KEYS` em produção.
:::

:::warning Armadilhas
- Porta 6379 aberta na internet, sem senha: a invasão é questão de tempo. Bind local, senha/ACL e TLS.
- `docker run` sem volume: container apagado, dados idem.
- Usar `latest` na imagem: uma atualização muda o comportamento sem aviso. Fixe a versão.
- Confiar que o cache "sempre tem o dado": a aplicação precisa funcionar (mais lenta) com o Redis vazio ou fora do ar.
:::

## Mapa das notas

Ordem sugerida de leitura:

| Nota | Para que serve |
| --- | --- |
| [Instalação Docker](./01%20-%20Instala%C3%A7%C3%A3o%20Docker.md) | Subir o Redis simples e o RedisInsight |
| [Comandos básicos](./02%20-%20Querys%20basicas.md) | Strings, hashes, expiração, contadores e bits |
| [Padrão de chaves](./03%20-%20Padrao%20de%20chaves.md) | Como nomear chaves |
| [Listas](./04%20-%20Listas.md) | `LPUSH`, `RPOP`, `LRANGE` |
| [Sets e sorted sets](./05%20-%20Sets%20e%20sorted%20sets.md) | Conjuntos e rankings |
| [Tópicos avançados](./06%20-%20Topicos%20avancados.md) | Eviction, persistência, lock, rate limit, cluster, cloud |
| [Strings, hashes e TTL](./07%20-%20Strings,%20hashes%20e%20TTL.md) | Aprofundando os tipos mais usados, `SET NX EX` e prazos de validade |
| [Pub-Sub e Streams](./08%20-%20Pub-Sub%20e%20Streams.md) | Mensageria no Redis e quando preferir Kafka/RabbitMQ |
| [Redis como cache na aplicação](./09%20-%20Redis%20como%20cache%20na%20aplicacao.md) | Cache-aside em Java/Spring e Python, stampede e invalidação |

## Referências

- [Documentação do Redis](https://redis.io/docs/latest/)
- [Tipos de dados do Redis](https://redis.io/docs/latest/develop/data-types/)
- [Imagem oficial no Docker Hub](https://hub.docker.com/_/redis)
- [Valkey](https://valkey.io/)
