---
title: "Particionamento e chaves"
sidebar_label: "🔑 Particionamento e chaves"
description: "Como escolher a chave e o número de partições no Kafka: ordem por chave, distribuição de carga, partições quentes e o que acontece ao aumentar partições."
sidebar_position: 11
tags: [kafka, particoes, chave, ordem, particionamento]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
A **chave** da mensagem decide em qual **partição** ela cai. O Kafka só garante **ordem dentro de uma partição**; por isso, a chave certa mantém juntos os eventos que precisam de ordem (ex.: tudo de um pedido). O número de partições define o paralelismo máximo do consumo.
:::

## Quando usar

- Você precisa de ordem entre eventos relacionados (criado, pago, enviado do mesmo pedido).
- Quer distribuir a carga uniformemente e escalar consumidores.
- Vai usar [Kafka Streams](./07-kafka-streams.md) (joins) ou tópicos compactados, que dependem de chave.

## Desenho da arquitetura

![Diagrama: o producer envia mensagens com chave ao partitioner, que calcula murmur2(chave) módulo o número de partições e escolhe a partição; eventos do mesmo pedido ficam na mesma partição, e consumers leem uma ou mais partições](./assets/particionamento-chaves.svg)

Fonte editável: [particionamento-chaves.drawio](./assets/particionamento-chaves.drawio).

## Componentes

| Componente | Papel |
| ---------- | ----- |
| Chave | Normalmente o id do agregado (pedido, cliente, conta) |
| Partitioner padrão | Com chave: hash (murmur2) da chave módulo o número de partições. Sem chave: distribui em lotes entre partições (confirmar o comportamento "sticky" na sua versão) |
| Partições | Unidade de ordem, de paralelismo e de replicação |
| Partitioner customizado | Para regras especiais (ex.: isolar clientes grandes) |

### Regras de ouro

1. **Mesma chave, mesma partição, mesma ordem.** Chaves diferentes não têm ordem entre si.
2. **Escolha a chave pelo que precisa de ordem**, não pelo que é fácil. Para "ordem por cliente", a chave é o cliente.
3. **Chave de baixa cardinalidade gera partição quente** (ex.: chave = país com 80% do tráfego em um valor).
4. **Aumentar partições muda o mapeamento** da chave: novas mensagens da mesma chave podem ir para outra partição, quebrando a ordem em relação às antigas e o estado de joins e agregações.

## Exemplo

Criar o tópico com partições e replicação, e publicar com chave:

```shell title="criar e inspecionar o tópico"
kafka-topics.sh --bootstrap-server <broker:9092> --create \
  --topic pedidos.pedido-criado.v1 --partitions 12 --replication-factor 3

# Mostra partições, líder e réplicas
kafka-topics.sh --bootstrap-server <broker:9092> --describe --topic pedidos.pedido-criado.v1
```

```java title="producer com chave"
// A chave é o id do pedido: todos os eventos do pedido caem na mesma partição
var registro = new ProducerRecord<>("pedidos.pedido-criado.v1", pedido.getId(), evento);
producer.send(registro);
```

Quando uma chave concentra muita carga, dá para **espalhar** com um sufixo, aceitando perder a ordem total dessa chave:

```java title="espalhar chave quente"
// Divide a chave "cliente-grande" em 8 sub-chaves; a ordem vale só dentro de cada sub-chave
String chave = clienteId + "#" + (hash(eventoId) % 8);
```

## Quantas partições?

Regra de bolso: partições ≥ **vazão desejada ÷ vazão que um consumer aguenta numa partição**, com folga para crescer. Exemplo: 100 MB/s alvo e 10 MB/s por consumer pedem pelo menos 10 partições; escolha 12 ou 24 para ter margem. Teste com carga real antes de fixar o número (confirmar os limites de partições por broker na versão e no tamanho do cluster).

## Trade-offs

| Escolha | Vantagem | Custo |
| ------- | -------- | ----- |
| Chave por agregado | Ordem onde importa, distribuição boa | Precisa de chave estável e de alta cardinalidade |
| Sem chave | Distribuição mais uniforme e simples | Sem ordem; sem compactação nem joins por chave |
| Mais partições | Mais paralelismo e vazão | Mais arquivos e memória nos brokers, rebalance e recuperação mais longos |
| Menos partições | Operação mais leve | Teto de consumidores baixo e difícil de aumentar sem efeitos |
| Partitioner customizado | Controle total | Código a manter; risco de skew |

## Dicas e armadilhas

- Defina o número de partições **pensando no futuro**; reduzir não é possível e aumentar tem efeitos na ordem.
- Monitore o tamanho e o lag **por partição** para achar partições quentes.
- Para tópicos compactados e Streams, a chave é obrigatória.
- Em joins no Streams, os tópicos precisam de **mesmo número de partições** e mesma regra de chave (co-particionamento).
- Para migrar para mais partições, crie um novo tópico e republique (ou use um job de cópia), em vez de alterar o existente quando a ordem importa.

## Referências

- [Kafka: tópicos e partições](https://kafka.apache.org/documentation/#intro_concepts_and_terms)
- [Kafka: configuração do producer (partitioner)](https://kafka.apache.org/documentation/#producerconfigs)
- [Kafka Streams: co-particionamento e conceitos](https://kafka.apache.org/documentation/streams/core-concepts/)
