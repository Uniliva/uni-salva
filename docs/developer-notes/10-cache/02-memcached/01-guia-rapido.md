---
title: "Memcached"
description: "Guia rápido do Memcached: subir com Docker, acessar por telnet/nc e cliente, primeiros comandos, prós, contras, comparação honesta com Redis e quando (não) usar."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [memcached, cache, chave-valor, docker, redis]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
O **Memcached** é um cache **em memória, chave-valor, multithread e sem persistência**. Ele faz pouca coisa, mas faz muito bem: `set`, `get`, `delete` e expiração, tudo em RAM e bem rápido. Não guarda nada em disco, não replica e nem sabe que existem outros nós: quem distribui as chaves entre servidores é o **cliente**.
:::

## Em uma frase

Pense no Memcached como um **grande quadro de recados na parede do escritório**: você pendura um papel com um título (a chave) e o conteúdo (o valor), e qualquer pessoa lê rapidinho. O quadro tem tamanho fixo, então quando enche, os recados mais antigos e esquecidos caem. Se alguém apagar o quadro, ninguém chora: o que estava ali sempre pôde ser refeito a partir do banco.

```mermaid
flowchart LR
    A[Aplicação + cliente] -->|hash da chave| B[Memcached nó 1]
    A -->|hash da chave| C[Memcached nó 2]
    A -->|hash da chave| D[Memcached nó 3]
    A -.->|cache miss| E[(Banco de dados)]
```

:::note Curiosidade
O Memcached nasceu em 2003, criado por Brad Fitzpatrick para aguentar o tráfego do LiveJournal, que estava derrubando o banco de dados. A ideia era simples: guardar em RAM o que já foi calculado e poupar o banco.
:::

O que define o Memcached, em cinco pontos:

- **Multithread**: usa várias threads (padrão de 4) dentro de um processo só, aproveitando bem vários núcleos. Redis, em contraste, executa os comandos em uma thread principal.
- **Só chave-valor**: o valor é um blob de bytes. Sem listas, sets, hashes ou sorted sets.
- **Sem persistência**: reiniciou, perdeu. É por design.
- **Slab allocator**: ele gerencia a própria memória em blocos de tamanhos pré-definidos para evitar fragmentação (detalhes nos [tópicos avançados](./02-topicos-avancados.md)).
- **Sharding no cliente**: os servidores não se conhecem. O cliente calcula, a partir da chave, em qual servidor ela mora.

## Subindo com Docker

Confira a versão mais recente da série 1.6 na [página da imagem oficial](https://hub.docker.com/_/memcached) e fixe a tag (nos exemplos abaixo, `<versao-fixa>` é um placeholder, tipo `1.6.x`).

### Com docker run

Sobe um Memcached com 128 MB de memória para dados, publicado na porta padrão `11211`.

```shell title="subir o Memcached"
# --name: nome do container | -p: <porta-host>:<porta-container>
# Tudo depois da imagem vai para o próprio memcached:
#   -m 128  -> memória para dados, em MB (o padrão é 64)
#   -c 1024 -> máximo de conexões simultâneas
#   -t 4    -> número de threads de trabalho
docker run --name uni-memcached \
  -p 127.0.0.1:11211:11211 \
  -d memcached:<versao-fixa> \
  -m 128 -c 1024 -t 4
```

### Com docker-compose

Mesma coisa, mas versionável. Não há volume: sem persistência, não há o que guardar em disco.

```yaml title="docker-compose.yml"
services:
  memcached:
    image: memcached:<versao-fixa>   # versão fixa, evita surpresa com "latest"
    container_name: uni-memcached
    restart: unless-stopped
    # Argumentos do próprio memcached
    command: ["-m", "128", "-c", "1024", "-t", "4"]
    ports:
      - "127.0.0.1:11211:11211"      # só o seu computador enxerga (dev)
```

```shell title="subir e acompanhar"
docker compose up -d
docker compose logs -f memcached
```

:::warning Nada de autenticação por padrão
O Memcached puro **não pede senha**. Quem alcança a porta lê e apaga tudo. Por isso o `127.0.0.1:` no mapeamento acima: em dev, só a sua máquina entra. Em servidor, use rede privada e firewall.
:::

## Acessando

### Com nc ou telnet (o jeito mais didático)

O protocolo é **texto puro**, então dá para conversar com o servidor na mão. Isso ajuda muito a entender (e depurar) o que o cliente faz.

```shell title="conversa interativa"
# telnet ou nc: os dois servem
telnet localhost 11211
# ou
nc localhost 11211
# para sair, digite: quit
```

Uma consulta rápida, sem abrir sessão:

```shell title="comando em uma linha"
# Cada comando termina com \r\n. O printf cuida disso.
printf 'stats\r\nquit\r\n' | nc localhost 11211
```

Se o Memcached estiver só no container e você não tiver `nc` na máquina, use o do container da sua imagem (se existir) ou conecte pelo host, já que a porta está publicada.

### Com cliente em código

Em qualquer linguagem existe um cliente. Exemplo em Python com a biblioteca `pymemcache`, mostrando o padrão **cache-aside** (consulta o cache; se não tiver, busca na fonte e guarda).

```python title="cache_aside.py"
from pymemcache.client.base import Client

# Conexão com o servidor (host e porta)
cache = Client(("localhost", 11211))

def buscar_usuario(user_id: int) -> str:
    chave = f"usuario:{user_id}"

    # 1) Tenta o cache primeiro
    valor = cache.get(chave)
    if valor is not None:
        return valor.decode("utf-8")  # o cliente devolve bytes

    # 2) Cache miss: busca na fonte da verdade (aqui, simulado)
    valor = f"dados do usuário {user_id}"

    # 3) Guarda por 300 segundos (5 minutos)
    cache.set(chave, valor, expire=300)
    return valor

print(buscar_usuario(42))  # primeira vez: miss
print(buscar_usuario(42))  # segunda vez: hit
```

Outros clientes comuns: `spymemcached` ou `xmemcached` (Java), `memjs` (Node.js), `Dalli` (Ruby), `libmemcached` (C/C++). Confira a manutenção de cada um antes de escolher, pois alguns são antigos.

## Primeiros comandos

Dentro de uma sessão `telnet`/`nc`, o formato de gravação é: `comando chave flags exptime bytes`, depois uma linha com os dados.

```text title="sessão de exemplo"
set saudacao 0 60 5
ola!!
STORED
get saudacao
VALUE saudacao 0 5
ola!!
END
delete saudacao
DELETED
get saudacao
END
```

Lendo o `set saudacao 0 60 5`: chave `saudacao`, `0` são *flags* de livre uso do cliente, `60` é o tempo de vida em segundos, `5` é o tamanho do valor em bytes. Se o tamanho não bater com o que você enviou, dá erro.

| Comando | O que faz |
| ------- | --------- |
| `set chave flags ttl bytes` | grava (cria ou sobrescreve) |
| `add chave flags ttl bytes` | grava só se a chave **não** existir (ótimo para travas simples) |
| `replace chave flags ttl bytes` | grava só se a chave **já** existir |
| `append` / `prepend` | acrescenta dados ao valor existente |
| `get chave1 chave2 ...` | lê uma ou várias chaves de uma vez |
| `gets chave` | lê e devolve também um token de versão (CAS) |
| `cas chave flags ttl bytes <token>` | grava só se ninguém mexeu desde o `gets` |
| `incr chave 1` / `decr chave 1` | contador atômico (valor numérico) |
| `touch chave ttl` | renova o tempo de vida sem reler o valor |
| `delete chave` | apaga a chave |
| `flush_all` | invalida **tudo** (cuidado!) |
| `stats` | estatísticas do servidor (hits, misses, memória...) |
| `version` | versão do servidor |

```text title="contador atômico"
set visitas 0 0 1
0
STORED
incr visitas 1
1
incr visitas 10
11
```

Um `ttl` de `0` significa "sem expiração" (mas a chave ainda pode ser descartada se faltar memória). Se o valor for maior que 30 dias em segundos, o Memcached o interpreta como um **timestamp Unix** absoluto, e não como duração. Pegadinha clássica.

:::tip Versões novas têm comandos "meta"
A série 1.6 trouxe os **comandos meta** (`mg`, `ms`, `md`, `ma`, `mn`), mais flexíveis e que permitem fazer mais por requisição. O protocolo binário antigo está em desuso. Veja a seção de protocolo nos [tópicos avançados](./02-topicos-avancados.md).
:::

## Vantagens

- **Simplicidade radical**: sobe em um segundo, tem poucos comandos e quase nada para configurar.
- **Multithread de verdade**: aproveita máquinas com muitos núcleos em um único processo.
- **Latência baixíssima e comportamento previsível** para o caso de uso que ele atende.
- **Eficiência de memória para valores simples**: sem estruturas de dados complexas, o overhead é pequeno.
- **Escala horizontal trivial**: precisa de mais cache? Adicione nós e o cliente redistribui (com *consistent hashing*, perde-se só uma fração das chaves).
- **Falha previsível e barata**: nó caiu, as chaves dele viram *miss* e a aplicação vai ao banco. Não há estado para reconstruir.
- **Maduro e leve de operar**: décadas de produção em empresas gigantes e ecossistema de clientes em todas as linguagens.

## Desvantagens

- **Sem persistência**: reinício ou queda apaga tudo. Não é lugar de dado único.
- **Só chave-valor com blobs**: para alterar um campo dentro do valor, você lê tudo, altera e regrava.
- **Sem replicação nem alta disponibilidade nativas**: redundância só com ferramentas externas (ex.: proxies como o mcrouter) ou com a camada gerenciada da cloud.
- **Sharding no cliente**: cada linguagem/biblioteca decide o algoritmo; se dois clientes divergem, as chaves "somem" para um deles.
- **Segurança fraca por padrão**: sem senha e sem TLS ligados (existem SASL e TLS opcionais, que exigem configuração).
- **Limites**: chave de até 250 bytes e valor de até 1 MB por padrão (ajustável com `-I`).
- **Sem consulta por padrão de chave**: não existe "listar todas as chaves" confiável nem `KEYS`/`SCAN`.
- **Sem transações, pub/sub, scripts, streams.** Se você precisa disso, é outro produto.

## Onde e quando usar

| Cenário | Por que o Memcached serve |
| ------- | ------------------------- |
| Cache de resultado de consulta ao banco | `get`/`set` com TTL é exatamente isso |
| Cache de HTML/fragmentos de página renderizados | blobs grandes e simples, fáceis de expirar |
| Cache de respostas de API de terceiros | evita estourar limite de chamadas |
| Sessão de usuário *descartável* | rápido, e perder a sessão só pede novo login |
| Contador aproximado (`incr`) | atômico e barato |
| Camada de cache muito grande, simples e barata | escala horizontal fácil, multithread |

## Quando NÃO usar

- **Dado que não pode ser perdido**: use um banco de verdade. O Memcached pode descartar chaves a qualquer momento (memória cheia, reinício).
- **Estruturas de dados ricas** (ranking, filas, geoespacial, sets): Redis ou Valkey.
- **Persistência ou *warm restart***: Redis com RDB/AOF.
- **Fila de mensagens, pub/sub, streams**: Redis, RabbitMQ, Kafka.
- **Locks distribuídos que precisam de garantias fortes**: `add` com TTL funciona para casos simples, mas não é um sistema de lock confiável.
- **Precisa de HA e replicação nativas sem muito esforço**: avalie Redis/Valkey (ou o serviço gerenciado).

### Memcached ou Redis? Comparação honesta

Não é "um é melhor". É "o que você precisa?".

| Critério | Memcached | Redis |
| -------- | --------- | ----- |
| Modelo de dados | só chave-valor (blob) | strings, hashes, listas, sets, sorted sets, streams... |
| Threads | multithread no núcleo do servidor | execução de comandos em uma thread principal (há threads de I/O em versões novas) |
| Persistência | nenhuma | RDB e AOF opcionais |
| Replicação / HA | não nativa | réplicas, Sentinel e Cluster |
| Sharding | no cliente | Redis Cluster (no servidor) ou no cliente |
| Recursos extras | pouquíssimos | pub/sub, scripts Lua, transações, streams, TTL por campo etc. |
| Complexidade operacional | muito baixa | maior (mais recursos, mais configurações) |
| Despejo de dados (eviction) | LRU por classe de slab | várias políticas configuráveis (`maxmemory-policy`) |

O Memcached tende a brilhar quando o cenário é **só cache de blobs, em grande volume, com muitos núcleos disponíveis**. O Redis ganha quando você quer **um canivete suíço** (cache + fila + ranking + sessão persistente). Na prática, muita gente escolhe Redis (ou Valkey) por padrão porque cobre mais casos com uma ferramenta só, e isso é uma escolha razoável. A vantagem de desempenho de um sobre o outro depende muito da carga: **meça com os seus dados**, não confie em benchmark de blog.

Para o Redis, veja as notas da pasta `01-redis` deste caderno.

## Quem usa e por quê

| Quem | Como usa |
| ---- | -------- |
| **LiveJournal** | berço do projeto: aliviar o banco de dados em um site de blogs muito acessado |
| **Meta (Facebook)** | publicou o artigo *Scaling Memcache at Facebook* (NSDI 2013) e criou o **mcrouter**, um roteador para frotas enormes de Memcached |
| **Wikipedia / MediaWiki** | o software da Wikipédia suporta Memcached como cache de objetos e de sessão |
| **Twitter** | já publicou ferramentas como o **twemproxy** e o **twemcache** em torno do Memcached |
| **WordPress e outros CMS** | existem plugins de *object cache* baseados em Memcached |

O padrão é o mesmo: o banco é caro e lento perto da RAM, e um cache simples e escalável protege o banco. Procure os detalhes e números nas fontes originais antes de citá-los.

## Dicas e armadilhas

:::tip Sempre defina TTL
Sem TTL, chaves velhas ficam até a memória apertar e o LRU decidir. Com TTL, o dado "mentiroso" tem prazo de validade. Escolha um TTL pensando em quanto tempo a informação pode ficar desatualizada sem dor.
:::

:::warning Memcached não é fonte da verdade
Escreva a lógica assumindo que **qualquer chave pode sumir a qualquer momento**. Se a aplicação quebra quando o cache vem vazio, o problema é a aplicação, não o cache.
:::

- **Chave**: até 250 bytes, sem espaços nem caracteres de controle. Use prefixos legíveis (`usuario:42`) e, se a chave puder ser enorme, aplique um hash (ex.: SHA-1) antes.
- **Valor grande demais**: o padrão é 1 MB por item. Prefira comprimir ou quebrar em pedaços, ou pense se isso deve mesmo estar no cache.
- **`get` múltiplo**: buscar várias chaves em uma requisição (`get a b c`) é muito mais barato que várias idas e vindas.
- **Reuse conexões**: abrir conexão a cada requisição desperdiça tempo. Use pool ou conexão persistente.
- **Evicção não é erro**: com a memória cheia, o Memcached descarta itens menos usados. Monitore `evictions` em `stats`; se sobe sempre, falta memória (ou o TTL está longo demais).
- **Observe a taxa de acerto**: `get_hits / (get_hits + get_misses)`. Cache com acerto baixo é só custo extra.
- **`flush_all` apaga tudo** (na prática, invalida). Em produção isso derruba o cache inteiro e manda a carga de volta ao banco de uma vez.
- **UDP e exposição**: nunca exponha a porta na internet. Já houve ataques de amplificação via UDP em servidores abertos; versões recentes desligam UDP por padrão.
- **Fixe a versão da imagem** e leia as *release notes* ao subir de versão.

## Referências

- [Site oficial do Memcached](https://memcached.org/)
- [Documentação e wiki oficial](https://docs.memcached.org/)
- [Protocolo de texto (protocol.txt no GitHub)](https://github.com/memcached/memcached/blob/master/doc/protocol.txt)
- [Imagem oficial no Docker Hub](https://hub.docker.com/_/memcached)
- [pymemcache](https://pymemcache.readthedocs.io/)
- [Scaling Memcache at Facebook (NSDI 2013)](https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala)
- [mcrouter](https://github.com/facebook/mcrouter)
