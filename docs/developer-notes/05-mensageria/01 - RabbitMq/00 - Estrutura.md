---
title: "RabbitMQ: estrutura"
description: "Producer, exchange, binding e queue no RabbitMQ, e as propriedades de queues, dead letter queues e lazy queues."
sidebar_position: 1
tags: [rabbitmq, mensageria]
created: 2020-08-02
updated: 2026-12-02
---

:::info Resumo
No RabbitMQ o producer publica em uma **exchange**, que roteia a mensagem para uma ou mais **queues** conforme os **bindings**; o consumer lê da queue.
:::

![Fluxo producer, exchange, queue e consumer](./_resources/c40109bd9dadb761091ac8305723bba2.png)

## Exchanges e bindings

| Exchange | Como roteia                                                              |
| -------- | ------------------------------------------------------------------------ |
| `direct` | Para a queue cuja *binding key* é igual à *routing key* da mensagem      |
| `topic`  | Por padrão na routing key (`*` = uma palavra, `#` = zero ou mais)        |
| `fanout` | Para todas as queues ligadas, ignorando a routing key                    |

![Exchanges direct, topic e fanout ligadas a queues por bindings](./_resources/8c415774e5deb7d63c5b37b00213ce5d.png)

## Queues

- Funcionam como **FIFO** (primeiro a entrar, primeiro a sair).
- Propriedades principais:

| Propriedade    | Significado                                                              |
| -------------- | ------------------------------------------------------------------------ |
| Durable        | Sobrevive ao restart do broker                                           |
| Auto-delete    | Removida quando o último consumer se desconecta                          |
| Expiry         | Tempo sem mensagens/consumers até a queue ser removida                   |
| Message TTL    | Tempo de vida de cada mensagem                                           |
| Overflow       | O que fazer ao estourar o limite: `drop head` (descarta a mais antiga) ou `reject publish` |
| Exclusive      | Só o channel que criou pode acessar                                      |
| Max length / bytes | Limite de mensagens ou de tamanho em bytes                           |

## Dead letter queues

Mensagens que não conseguem ser entregues (rejeitadas, expiradas, queue cheia) são enviadas a uma exchange específica que as roteia para uma *dead letter queue*, onde podem ser consumidas e analisadas depois.

## Lazy queues

Guardam as mensagens em **disco**, o que exige mais I/O. Úteis quando uma fila acumula milhões de mensagens e você quer liberar a memória.

## Referências

- [RabbitMQ for beginners: exchanges, routing keys e bindings (CloudAMQP)](https://www.cloudamqp.com/blog/part4-rabbitmq-for-beginners-exchanges-routing-keys-bindings.html)
- [Vídeo explicativo (YouTube)](https://www.youtube.com/watch?v=FcF5iufd2P0&t=401s)
