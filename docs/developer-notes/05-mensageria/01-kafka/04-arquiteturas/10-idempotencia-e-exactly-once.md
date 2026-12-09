---
title: "Idempotência e exactly-once"
sidebar_label: "🎯 Idempotência e exactly-once"
description: "Como evitar duplicidade no Kafka: producer idempotente, transações, consumer read_committed, exactly-once no Streams e consumidor idempotente para sistemas externos."
sidebar_position: 10
tags: [kafka, idempotencia, exactly-once, transacoes]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Por padrão o Kafka entrega **pelo menos uma vez**. Para não duplicar, há duas ferramentas: o **producer idempotente** e **transações** (exactly-once entre tópicos Kafka), e o **consumidor idempotente** (para efeitos fora do Kafka, como banco e APIs). Exactly-once de ponta a ponta com sistemas externos depende de **você** tornar o efeito idempotente.
:::

## Quando usar

- Um reenvio do producer após timeout não pode gravar a mensagem duas vezes.
- Fluxo "lê do tópico A, processa e escreve no tópico B" sem perder nem duplicar (exactly-once).
- O consumer grava em banco ou chama uma API, e pode receber a mesma mensagem de novo (retry, rebalance, reprocessamento).

## Desenho da arquitetura

![Diagrama: acima, transação atômica Kafka para Kafka (consumer read_committed, lógica, producer transacional que confirma os offsets na mesma transação); abaixo, consumer idempotente que insere o id do evento com chave única e aplica o efeito na mesma transação do banco](./assets/idempotencia-eos.svg)

Fonte editável: [idempotencia-eos.drawio](./assets/idempotencia-eos.drawio).

### Garantias de entrega

| Garantia | Como acontece | Risco |
| -------- | ------------- | ----- |
| No máximo uma vez | Commit do offset **antes** de processar | Perde mensagem se falhar |
| **Pelo menos uma vez** (padrão) | Processa e **depois** faz commit | Duplica se falhar entre os dois |
| Exactly-once (Kafka para Kafka) | Escrita da saída e commit do offset na **mesma transação** | Custo de latência e vazão |
| Efetivamente uma vez (externo) | Pelo menos uma vez + efeito idempotente | Exige projeto do consumidor |

## Componentes

| Componente | Papel |
| ---------- | ----- |
| `enable.idempotence=true` | O broker descarta reenvios duplicados do mesmo producer (ID e número de sequência por partição); é o padrão nas versões atuais, confirmar na sua versão |
| `acks=all` e `min.insync.replicas` | Durabilidade da gravação |
| `transactional.id` | Identifica o producer transacional; reinício aborta transação pendente (fencing de "zumbis") |
| `isolation.level=read_committed` | Consumer só vê mensagens de transações confirmadas |
| `enable.auto.commit=false` | O offset é confirmado pela transação, não pelo consumer |
| Streams `processing.guarantee=exactly_once_v2` | Liga tudo isso automaticamente |
| Tabela de eventos processados | Deduplicação no consumidor externo (`event_id` único) |

## Exemplo

Laço "consumir, processar e produzir" transacional, com os offsets enviados dentro da mesma transação:

```java title="EosLoop.java"
producer.initTransactions();                       // configura transactional.id e faz fencing
while (true) {
    var registros = consumer.poll(Duration.ofMillis(500));
    if (registros.isEmpty()) continue;

    producer.beginTransaction();
    try {
        for (var r : registros) {
            producer.send(new ProducerRecord<>("pedidos.saida.v1", r.key(), transformar(r.value())));
        }
        // o offset só avança se a transação for confirmada
        producer.sendOffsetsToTransaction(proximosOffsets(registros), consumer.groupMetadata());
        producer.commitTransaction();
    } catch (Exception e) {
        producer.abortTransaction();               // erros fatais (ex.: producer "fenced") exigem fechar e recriar o producer
        // e voltar o consumer para o último offset confirmado (seek)
    }
}
```

Configuração mínima:

```properties title="eos.properties"
# producer
enable.idempotence=true
acks=all
transactional.id=<servico>-<instancia>
# consumer
isolation.level=read_committed
enable.auto.commit=false
```

Consumidor idempotente para um banco: a inserção do id do evento e o efeito vão na **mesma transação**:

```sql title="deduplicação no banco"
CREATE TABLE eventos_processados (event_id uuid PRIMARY KEY, processado_em timestamptz DEFAULT now());

-- dentro da mesma transação do efeito de negócio:
INSERT INTO eventos_processados (event_id) VALUES (:eventId);
-- se violar a chave primária, o evento já foi processado: ignore e siga
```

## Trade-offs

| Critério | Producer idempotente | Transações (EOS) | Consumidor idempotente |
| -------- | -------------------- | ---------------- | ---------------------- |
| Escopo | Uma partição, uma sessão do producer | Kafka para Kafka | Qualquer sistema |
| Custo | Quase nenhum | Latência maior e mais coordenação | Uma escrita de controle por evento |
| Evita | Duplicata por retry do producer | Duplicata e perda no fluxo Kafka para Kafka | Efeito repetido |
| Limite | Não cobre reinício do producer sem estado | Não cobre sistema externo | Exige id de evento confiável |

:::warning Atenção
"Exactly-once" do Kafka vale **dentro do Kafka**. Se o consumer envia e-mail ou chama uma API, a transação do Kafka não desfaz isso. Use idempotência no efeito (chave de idempotência, `upsert`) ou o padrão *inbox*.
:::

## Dicas e armadilhas

- O **id do evento** precisa nascer na origem (e atravessar retry e DLQ); não gere um novo a cada tentativa.
- Prefira operações naturalmente idempotentes (`upsert` por chave, `SET` em vez de incrementar).
- Para transações, use uma instância de producer por instância de consumer, como recomenda a documentação.
- Transações exigem cluster saudável: o log de transações pede replicação adequada (3 brokers é o recomendado).
- Mensagens de transação abortada ficam no log; consumidores com `read_uncommitted` as enxergam.
- Cuide do `transaction.timeout.ms`: processamento lento aborta a transação.

## Referências

- [Kafka: semântica de entrega e uso de transações](https://kafka.apache.org/documentation/#semantics)
- [Kafka Streams: garantias de processamento](https://kafka.apache.org/documentation/streams/core-concepts/)
- [Confluent: exactly-once semantics são possíveis](https://www.confluent.io/blog/exactly-once-semantics-are-possible-heres-how-apache-kafka-does-it/)
- [Debezium: outbox e consumidores idempotentes](https://debezium.io/blog/2019/02/19/reliable-microservices-data-exchange-with-the-outbox-pattern/)
