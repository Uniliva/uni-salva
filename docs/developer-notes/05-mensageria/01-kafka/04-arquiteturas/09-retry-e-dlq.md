---
title: "Retry e DLQ"
sidebar_label: "♻️ Retry e DLQ"
description: "Como tratar falhas no consumo de Kafka: retry bloqueante e não bloqueante, tópicos de retry, dead letter queue, poison pill e reprocessamento."
sidebar_position: 9
tags: [kafka, retry, dlq, dead-letter, spring-kafka]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
O Kafka não reentrega sozinho uma mensagem que falhou: o consumer avança o offset. Você decide o que fazer: tentar de novo **na hora** (bloqueia a partição), tentar depois em **tópicos de retry** (não bloqueia) e, esgotadas as tentativas, mandar para uma **DLQ** (*dead letter queue*, em Kafka chamada também de DLT) para análise.
:::

## Quando usar

- Falhas transitórias: banco ou API externa fora do ar por alguns segundos.
- Mensagem inválida (*poison pill*) que, se for repetida sempre, trava o consumo da partição.
- Você precisa investigar e reprocessar o que falhou sem perder a mensagem.

## Desenho da arquitetura

![Diagrama: o consumer lê o tópico principal; em sucesso faz commit; em falha transitória a mensagem vai para tópicos de retry com atraso crescente; esgotadas as tentativas ela vai para o tópico DLT com alerta e reenvio manual; erros de dado vão direto para a DLQ](./assets/retry-dlq.svg)

Fonte editável: [retry-dlq.drawio](./assets/retry-dlq.drawio).

### Que tipo de falha é?

| Falha | Exemplo | Estratégia |
| ----- | ------- | ---------- |
| Transitória | Timeout em API, deadlock | Retry com *backoff* |
| Permanente de dado | JSON inválido, schema que não casa, regra violada | DLQ direto, **sem retry** |
| Permanente de sistema | Bug no consumidor | Corrigir e reprocessar da DLQ |
| Dependência fora por muito tempo | Banco de dados parado | Pausar o consumer (`pause`) ou usar *circuit breaker*, em vez de gastar tentativas |

## Componentes

| Componente | Papel |
| ---------- | ----- |
| Retry bloqueante (`DefaultErrorHandler` com `BackOff`) | Repete a mesma mensagem no mesmo consumer; **mantém a ordem** e trava a partição |
| Tópicos de retry (`@RetryableTopic`) | Repete em tópicos com atraso; não trava, mas **perde a ordem** |
| DLT (*dead letter topic*) | Tópico com o que esgotou as tentativas; guarda também cabeçalhos com a exceção e a origem |
| `ErrorHandlingDeserializer` | Evita que erro de desserialização derrube o consumer (entrega ao handler) |
| Connect (`errors.deadletterqueue.*`) | DLQ para conectores *sink* |
| Kafka Streams (*exception handlers*) | Decide continuar, falhar ou desviar registro ruim |

## Exemplo

Retry bloqueante curto e DLT, com Spring Kafka:

```java title="KafkaErrorConfig.java"
@Bean
DefaultErrorHandler errorHandler(KafkaTemplate<Object, Object> template) {
    // publica na DLT (tópico + ".DLT") depois de esgotar as tentativas
    var recoverer = new DeadLetterPublishingRecoverer(template);
    // 3 retentativas com 1 segundo entre elas (retry bloqueante)
    var handler = new DefaultErrorHandler(recoverer, new FixedBackOff(1000L, 3L));
    // erro de dado não adianta repetir: vai direto para a DLT
    handler.addNotRetryableExceptions(IllegalArgumentException.class);
    return handler;
}
```

Retry **não bloqueante**, com tópicos de retry e DLT:

```java title="PedidoListener.java"
@RetryableTopic(
    attempts = "4",
    backoff = @Backoff(delay = 5000, multiplier = 3.0),   // 5s, 15s, 45s
    dltStrategy = DltStrategy.FAIL_ON_ERROR)
@KafkaListener(topics = "pedidos.pedido-criado.v1", groupId = "faturamento")
public void processar(PedidoCriado evento) {
    faturamentoService.gerarFatura(evento);   // lança exceção se falhar
}

// Chamado quando esgota as tentativas
@DltHandler
public void naDlt(PedidoCriado evento) {
    alertas.avisar("Pedido na DLT: " + evento.getPedidoId());
}
```

Reprocessar a DLT: depois de corrigir o problema, um consumer ou ferramenta lê a DLT e republica no tópico original, **mantendo a chave**.

## Trade-offs

| Critério | Retry bloqueante | Tópicos de retry | Só DLQ |
| -------- | ---------------- | ---------------- | ------ |
| Ordem por chave | **Mantida** | Perdida | Perdida para a mensagem desviada |
| Partição trava durante o retry | Sim | Não | Não |
| Complexidade | Baixa | Média (mais tópicos e consumers) | Baixa |
| Bom para | Falha curta, ordem crítica | Falha longa, volume alto | Erro de dado |
| Custo operacional | Baixo | Mais tópicos para monitorar | Um tópico |

:::warning Atenção
Retry bloqueante longo estoura `max.poll.interval.ms` e causa rebalance. Mantenha o tempo total de tentativas bem abaixo desse limite, ou use tópicos de retry.
:::

## Dicas e armadilhas

- **Sempre** tenha limite de tentativas e DLQ. Retry infinito esconde problema e acumula lag.
- Alerte por **tamanho e idade** da DLQ; uma DLQ que ninguém olha é perda de dado com etapas extras.
- Preserve a chave, os cabeçalhos e o payload original ao reenviar; a ordem entre mensagens do mesmo agregado pode ser quebrada pelo desvio.
- Consumidores precisam ser [idempotentes](./10-idempotencia-e-exactly-once.md): retry e reprocessamento duplicam entrega.
- Nos *share groups* do Kafka 4.x (semântica de fila, KIP-932) existe contagem de entregas e DLQ (KIP-1191, recente); confirmar maturidade e versão antes de usar.

## Referências

- [Spring Kafka: tratamento de erros](https://docs.spring.io/spring-kafka/reference/kafka/annotation-error-handling.html)
- [Spring Kafka: tópicos de retry não bloqueante](https://docs.spring.io/spring-kafka/reference/retrytopic.html)
- [Kafka Connect: erros e DLQ](https://kafka.apache.org/documentation/#connect_errorreporting)
- [Kafka Streams: tratamento de exceções](https://kafka.apache.org/documentation/streams/developer-guide/config-streams/)
