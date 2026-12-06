---
title: "Redis: Pub-Sub e Streams"
description: "Mensageria no Redis: Pub/Sub (fire-and-forget) e Streams com consumer groups, ACK e reprocessamento, e quando preferir Kafka ou RabbitMQ."
sidebar_position: 8
tags: [redis, pubsub, streams, mensageria]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
O Redis tem dois jeitos de passar mensagens: **Pub/Sub** (rápido, efêmero, quem não estava ouvindo perde) e **Streams** (log persistente com *consumer groups*, confirmação e reprocessamento). Esta nota mostra os dois na prática e ajuda a decidir quando o Redis basta e quando vale partir para Kafka ou RabbitMQ. O resumo de comandos de stream em [tópicos avançados](./06%20-%20Topicos%20avancados.md) é o ponto de partida; aqui vai o fluxo completo.
:::

## Pub/Sub

Funciona como uma rádio: quem publica transmite em um **canal**; quem está sintonizado naquele momento ouve. Não há fila, não há histórico, não há confirmação.

Abra dois terminais com `redis-cli`.

```text title="terminal 1: assinar canais"
SUBSCRIBE notificacoes
```

Saída esperada (fica esperando mensagens):

```text
1) "subscribe"
2) "notificacoes"
3) (integer) 1
```

```text title="terminal 2: publicar"
PUBLISH notificacoes "pedido 123 pago"
```

Saída esperada no terminal 2 (quantos assinantes receberam) e no terminal 1:

```text
(integer) 1

1) "message"
2) "notificacoes"
3) "pedido 123 pago"
```

Se ninguém estava assinando, o `PUBLISH` devolve `(integer) 0` e a mensagem **evapora**.

### Assinar por padrão

```text title="PSUBSCRIBE com padrão"
PSUBSCRIBE notificacoes:*     # recebe notificacoes:pedidos, notificacoes:usuarios...
```

### Exemplo em Python

```python title="assinante e publicador (redis-py)"
import redis

r = redis.Redis(host="localhost", port=6379, password="<sua-senha>", decode_responses=True)

# assinante: roda em um processo/thread dedicado, pois fica bloqueado ouvindo
p = r.pubsub()
p.subscribe("notificacoes")
for msg in p.listen():
    if msg["type"] == "message":
        print("recebi:", msg["data"])

# publicador (outro processo)
r.publish("notificacoes", "pedido 123 pago")
```

### Quando serve (e quando não)

- **Serve**: notificação em tempo real para quem está online (atualizar tela via WebSocket), invalidar cache local em várias instâncias, sinalizar "tem coisa nova, vá olhar no banco".
- **Não serve**: nada que você não possa perder. Assinante caiu, reconectando ou lento? Perdeu. Não existe retentativa, nem "quem processou".

:::warning Pub/Sub não é fila
Mensagem entregue a zero assinantes some, e cada mensagem vai para **todos** os assinantes (não para um só worker). Se precisa que uma tarefa seja processada uma vez por um dos workers, use Streams (ou lista com `BLPOP`).
:::

## Streams

Um **stream** é um log só de adição (*append-only*): cada entrada tem um id e campos. As mensagens ficam guardadas até você cortar o stream, e vários consumidores podem lê-las no seu ritmo.

### Escrever

```text title="adicionar entradas"
XADD pedidos * cliente 42 total 99.90
XADD pedidos * cliente 7 total 15.00
XLEN pedidos
```

Saída esperada (os ids mudam; formato `milissegundos-sequência`):

```text
"1764965000000-0"
"1764965000001-0"
(integer) 2
```

O `*` pede ao Redis para gerar o id.

### Ler sem grupo

```text title="ler o histórico e esperar novidades"
XRANGE pedidos - +                          # tudo, do início ao fim
XREAD COUNT 10 BLOCK 5000 STREAMS pedidos $ # só o que chegar a partir de agora (espera até 5s)
```

Leitura simples serve para um consumidor só. Para dividir o trabalho entre vários, use grupos.

### Consumer groups

Um **grupo** divide as mensagens entre seus consumidores: cada mensagem vai para **um** consumidor do grupo, e fica registrada como "pendente" até alguém dar `XACK`. Grupos diferentes recebem cópias independentes do mesmo stream.

```mermaid
flowchart LR
    P[Produtor] -->|XADD| S[(Stream pedidos)]
    S -->|grupo workers| C1[Consumidor 1]
    S -->|grupo workers| C2[Consumidor 2]
    S -->|grupo auditoria| C3[Consumidor de auditoria]
```

```text title="criar o grupo"
XGROUP CREATE pedidos workers 0 MKSTREAM
```

Use `0` para o grupo ler desde o início, ou `$` para ler só o que chegar daqui para a frente. `MKSTREAM` cria o stream se ele não existir.

```text title="consumir (id especial > = só mensagens novas para o grupo)"
XREADGROUP GROUP workers <consumidor-1> COUNT 10 BLOCK 5000 STREAMS pedidos >
```

Saída esperada:

```text
1) 1) "pedidos"
   2) 1) 1) "1764965000000-0"
         2) 1) "cliente"
            2) "42"
            3) "total"
            4) "99.90"
```

Depois de processar com sucesso, confirme:

```text title="confirmar e inspecionar"
XACK pedidos workers 1764965000000-0
XPENDING pedidos workers                 # resumo do que foi entregue e não confirmado
XINFO GROUPS pedidos                     # estado dos grupos
XINFO CONSUMERS pedidos workers          # consumidores e quantidade de pendentes
```

### E se o consumidor morrer no meio?

A mensagem fica na lista de pendentes do consumidor que morreu. Outro consumidor pode **assumir** mensagens paradas há tempo suficiente:

```text title="reivindicar pendentes antigos"
# assume mensagens pendentes há mais de 60000 ms, começando do início (0-0)
XAUTOCLAIM pedidos workers <consumidor-2> 60000 0-0 COUNT 10
```

Isso é o que dá a garantia **pelo menos uma vez** (*at-least-once*): uma mensagem pode ser entregue de novo, então o processamento precisa ser **idempotente** (veja o `SET NX EX` em [Strings, hashes e TTL](./07%20-%20Strings,%20hashes%20e%20TTL.md)).

### Exemplo em Python

```python title="worker com consumer group (redis-py)"
import redis

r = redis.Redis(host="localhost", port=6379, password="<sua-senha>", decode_responses=True)

try:
    r.xgroup_create("pedidos", "workers", id="0", mkstream=True)
except redis.ResponseError:
    pass  # grupo já existe (BUSYGROUP), segue a vida

while True:
    # block=5000: espera até 5s por mensagens novas ( ">" = nunca entregues ao grupo )
    resp = r.xreadgroup("workers", "<consumidor-1>", {"pedidos": ">"}, count=10, block=5000)
    for _stream, mensagens in resp:
        for msg_id, campos in mensagens:
            processar(campos)                    # sua lógica (idempotente!)
            r.xack("pedidos", "workers", msg_id) # só confirma depois de processar
```

### Controlar o tamanho

Stream cresce até acabar a memória se ninguém cortar.

```text title="limitar por tamanho"
XADD pedidos MAXLEN ~ 100000 * cliente 42 total 99.90   # ~ = aproximado, mais barato
XTRIM pedidos MAXLEN ~ 100000
```

Cuidado: cortar entradas que ainda estão pendentes para algum grupo faz o consumidor perder a mensagem. Monitore `XPENDING` antes de ser agressivo.

## Pub/Sub vs Streams vs lista

| | Pub/Sub | Stream | Lista (`LPUSH`/`BRPOP`) |
| --- | --- | --- | --- |
| Persiste a mensagem | Não | Sim (até cortar) | Sim (até consumir) |
| Vários grupos de consumo | Todos recebem tudo | Sim, por grupo | Não |
| Divide trabalho entre workers | Não | Sim (consumer group) | Sim (quem pegar primeiro) |
| Confirmação e reentrega | Não | Sim (`XACK`, `XAUTOCLAIM`) | Não nativo |
| Reler histórico | Não | Sim | Não (sumiu ao consumir) |
| Complexidade | Mínima | Média | Baixa |

## Redis vs Kafka vs RabbitMQ

Não é uma competição, são ferramentas de pesos diferentes. Como regra de bolso (confirme os detalhes na documentação de cada um):

| Critério | Redis (Streams) | RabbitMQ | Kafka |
| --- | --- | --- | --- |
| Modelo | Log em memória com grupos | Filas e *exchanges* com roteamento | Log distribuído particionado em disco |
| Roteamento flexível | Básico | Excelente | Por tópico/partição |
| Retenção longa e reprocessamento | Limitada pela RAM | Fila esvazia ao consumir | Ponto forte (retenção em disco) |
| Vazão massiva e ordem por partição | Boa para escala moderada | Média | Ponto forte |
| Operação | Já está na sua stack | Servidor próprio | Cluster próprio, mais pesado |
| Latência baixa | Ponto forte | Boa | Boa, mas pensado para vazão |

Quando escolher:

- **Redis (Pub/Sub ou Streams)**: você já tem Redis, o volume é moderado, a latência importa e perder mensagens antigas por limite de memória é aceitável. Ótimo para tarefas em background, eventos internos e notificações.
- **RabbitMQ**: filas de trabalho com roteamento rico, prioridades, *dead-letter*, TTL por mensagem e protocolos variados (AMQP). Bom quando você quer uma fila "de verdade" sem montar um cluster de streaming.
- **Kafka**: eventos como fonte de verdade, retenção por dias ou meses, vários consumidores relendo o histórico, pipelines de dados e volume muito alto.

:::tip Regra de ouro
Comece pelo mais simples que atende. Se o stream do Redis começar a precisar de retenção longa, replay massivo ou garantias fortes de durabilidade, é sinal para migrar para uma plataforma de mensageria dedicada. Para decidir com números, meça com a sua carga.
:::

:::warning Durabilidade
Streams herdam a durabilidade do Redis: sem AOF e com replicação assíncrona, um crash ou failover pode perder as últimas mensagens. Veja persistência e HA em [tópicos avançados](./06%20-%20Topicos%20avancados.md).
:::

## Dicas e armadilhas

:::tip Dicas
- Idempotência sempre: reentrega faz parte do contrato do stream.
- Nomeie consumidores de forma estável (`worker-<host>`): o Redis rastreia pendentes por nome.
- Use `BLOCK` nas leituras em vez de ficar em laço de polling.
:::

:::warning Armadilhas
- Usar Pub/Sub como fila e descobrir a perda de mensagem só em produção.
- Stream sem `MAXLEN` ou `XTRIM`: a memória só cresce.
- Esquecer o `XACK`: o pendente cresce e a mensagem é reentregue sem parar.
- Muitas conexões bloqueadas em `BLOCK` sem timeout ou pool bem dimensionado.
:::

## Referências

- [Pub/Sub (Redis)](https://redis.io/docs/latest/develop/interact/pubsub/)
- [Streams (Redis)](https://redis.io/docs/latest/develop/data-types/streams/)
- [XREADGROUP (Redis)](https://redis.io/docs/latest/commands/xreadgroup/)
- [XAUTOCLAIM (Redis)](https://redis.io/docs/latest/commands/xautoclaim/)
