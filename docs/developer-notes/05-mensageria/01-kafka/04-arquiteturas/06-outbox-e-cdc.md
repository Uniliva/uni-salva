---
title: "Outbox e CDC com Debezium"
sidebar_label: "📮 Outbox e CDC"
description: "Como gravar no banco e publicar o evento no Kafka sem perder consistência usando a tabela outbox e o Debezium (CDC)."
sidebar_position: 6
tags: [kafka, outbox, cdc, debezium, kafka-connect]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
O problema da **dupla escrita**: gravar no banco e publicar no Kafka são duas operações que não participam da mesma transação. No padrão **outbox**, o serviço grava o evento em uma tabela `outbox` **na mesma transação** do dado de negócio; o **Debezium** (CDC) lê o log do banco e publica no Kafka.
:::

## Quando usar

- Toda mudança de estado no banco precisa gerar um evento, sem perder nem inventar evento.
- Você não pode correr o risco de "salvou no banco, mas o Kafka estava fora" (ou o contrário).
- O banco suporta CDC pelo log (PostgreSQL, MySQL, SQL Server, Oracle e outros, via Debezium).

## Desenho da arquitetura

![Diagrama: o serviço grava a tabela de negócio e a tabela outbox na mesma transação; o Debezium lê o log do banco e publica no tópico, onde consumidores leem](./assets/outbox-cdc.svg)

Fonte editável: [outbox-cdc.drawio](./assets/outbox-cdc.drawio).

## Componentes

| Componente | Papel |
| ---------- | ----- |
| Tabela `outbox` | Linha com id, tipo do agregado, id do agregado, tipo do evento e payload |
| Transação local | Garante que dado de negócio e evento são gravados juntos ou nenhum |
| Debezium (Kafka Connect) | Lê o log de transações (WAL/binlog) e emite eventos de mudança |
| `EventRouter` (SMT) | Transforma a linha da outbox em mensagem e escolhe o tópico |
| Consumidores | Tratam o evento de forma idempotente |

## Exemplo

Tabela outbox (PostgreSQL), nas colunas esperadas por padrão pelo `EventRouter` (nomes configuráveis):

```sql title="outbox.sql"
CREATE TABLE outbox (
  id            uuid PRIMARY KEY,
  aggregatetype varchar(255) NOT NULL,   -- vira parte do nome do tópico (ex.: Order)
  aggregateid   varchar(255) NOT NULL,   -- vira a chave da mensagem
  type          varchar(255) NOT NULL,   -- tipo do evento (ex.: OrderCreated)
  payload       jsonb                    -- conteúdo do evento
);
```

Serviço grava negócio e outbox na mesma transação (esboço):

```java title="PedidoService.java"
@Transactional
public void criar(Pedido pedido) {
    pedidoRepository.save(pedido);
    // mesmo commit do banco: ou os dois existem, ou nenhum
    outboxRepository.save(new OutboxEvent(UUID.randomUUID(), "Order",
        pedido.getId().toString(), "OrderCreated", json(pedido)));
}
```

Conector Debezium com o `EventRouter` (valores entre `<>` são placeholders; confirmar nomes de propriedades na versão do Debezium em uso):

```json title="outbox-connector.json"
{
  "name": "pedidos-outbox",
  "config": {
    "connector.class": "io.debezium.connector.postgresql.PostgresConnector",
    "database.hostname": "<host-do-banco>",
    "database.dbname": "<banco>",
    "topic.prefix": "pedidos",
    "table.include.list": "public.outbox",

    "transforms": "outbox",
    "transforms.outbox.type": "io.debezium.transforms.outbox.EventRouter",
    "transforms.outbox.route.by.field": "aggregatetype",
    "transforms.outbox.route.topic.replacement": "outbox.event.${routedByValue}",
    "transforms.outbox.table.field.event.key": "aggregateid",
    "transforms.outbox.table.expand.json.payload": "true"
  }
}
```

Com esta configuração, uma linha com `aggregatetype = Order` vira mensagem no tópico `outbox.event.Order`, com chave `aggregateid`.

Para usar **Avro** no payload, a documentação do Debezium mostra guardar o payload em coluna binária e usar o `BinaryDataConverter` como conversor do valor. Para JSON, `table.expand.json.payload=true` com o `JsonConverter`.

## Trade-offs

| Critério | Outbox + CDC | Polling publisher | Dupla escrita direta |
| -------- | ------------ | ----------------- | -------------------- |
| Consistência | Alta (mesma transação) | Alta | **Baixa** (pode perder ou duplicar) |
| Latência | Baixa (lê o log) | Maior (intervalo de consulta) | Baixa |
| Carga no banco | Baixa (lê o log) | Maior (consultas repetidas) | Nenhuma extra |
| Operação | Connect + Debezium + permissões no banco | Um job simples | Nenhuma |
| Entrega | **Pelo menos uma vez** | Pelo menos uma vez | Indefinida |

:::warning Atenção
A entrega é **pelo menos uma vez**: um consumidor pode receber o mesmo evento de novo (ex.: depois de reiniciar o conector). Use o `id` do evento para deduplicar ([Idempotência](./10-idempotencia-e-exactly-once.md)).
:::

## Dicas e armadilhas

- Use o **id do agregado como chave** para manter a ordem dos eventos do mesmo agregado.
- Limpe a tabela outbox (job ou regra no conector) para ela não crescer sem fim.
- Dê permissão mínima ao usuário do Debezium e proteja o slot de replicação (no PostgreSQL, slot parado acumula WAL e enche o disco).
- Não ponha estado interno do banco no evento; o payload é um contrato público ([Evolução de schemas](./03-evolucao-de-schemas.md)).
- Alternativa sem Kafka Connect: publicar a outbox por um job próprio (*polling*); mais simples, menos eficiente.

## Referências

- [Debezium: Outbox Event Router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html)
- [Debezium: Reliable Microservices Data Exchange With the Outbox Pattern](https://debezium.io/blog/2019/02/19/reliable-microservices-data-exchange-with-the-outbox-pattern/)
- [microservices.io: Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html)
- [Kafka Connect (documentação oficial)](https://kafka.apache.org/documentation/#connect)
