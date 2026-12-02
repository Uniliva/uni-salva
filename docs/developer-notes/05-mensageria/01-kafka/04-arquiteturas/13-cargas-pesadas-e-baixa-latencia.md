---
title: "Cargas pesadas e baixa latência"
sidebar_label: "⚡ Cargas pesadas e baixa latência"
description: "Como ajustar Kafka para alta vazão ou baixa latência: batching, compressão, acks, fetch, partições, mensagens grandes e como medir."
sidebar_position: 13
tags: [kafka, performance, latencia, throughput, tuning]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Vazão e latência puxam para lados opostos. **Lotes maiores, compressão e mais partições** aumentam a vazão; **lotes pequenos, menos esperas e `acks` menos rígidos** reduzem a latência. Escolha o perfil conforme o requisito e **meça** antes de mexer em configuração.
:::

## Quando usar

- Ingestão de volume alto (logs, telemetria, CDC) que precisa de vazão.
- Fluxos sensíveis a tempo (antifraude, pagamentos) que precisam de resposta em milissegundos.
- Consumo que não acompanha o ritmo de produção.

## Desenho da arquitetura

![Diagrama: três blocos lado a lado, producer (batch e linger, compressão, acks e idempotência), broker e tópico (partições, replicação, disco e rede) e consumer (fetch, poll e paralelismo), mostrando os pontos de ajuste de cada etapa](./assets/cargas-pesadas-latencia.svg)

Fonte editável: [cargas-pesadas-latencia.drawio](./assets/cargas-pesadas-latencia.drawio).

## Componentes

### Dois perfis

| Ajuste | Perfil vazão (*throughput*) | Perfil latência |
| ------ | --------------------------- | --------------- |
| `linger.ms` (producer) | Maior (ex.: 20 a 100): junta mais mensagens por lote | Pequeno (0 a poucos ms); o padrão mudou para 5 no Kafka 4.0 |
| `batch.size` | Maior que o padrão de 16 KB (ex.: 64 a 256 KB) | Padrão ou menor |
| `compression.type` | `lz4` ou `zstd` (menos rede e disco) | `lz4` ou nenhuma, se a CPU pesar |
| `acks` | `all` com `min.insync.replicas=2` (durável) | `all` ainda é o recomendado; `1` só se aceitar perder dado |
| `fetch.min.bytes` (consumer) | Maior (espera juntar dados) | 1 (padrão): entrega o que houver |
| `fetch.max.wait.ms` | Padrão (500 ms) | Menor se `fetch.min.bytes` for grande |
| `max.poll.records` | Lotes maiores | Lotes menores, loop curto |
| Partições | Mais, para paralelizar | O suficiente; mais partições não reduzem latência por si só |

### Outros pontos

- **Mensagens grandes:** o limite padrão do broker é cerca de 1 MB. Prefira o padrão *claim check*: guarda o arquivo em objeto/storage e publica só a referência.
- **Rede e disco:** discos rápidos, rede suficiente e brokers e clientes na mesma região; o Kafka depende muito de *page cache* do sistema operacional.
- **Leitura da réplica mais próxima** (`client.rack`, *follower fetching*): reduz tráfego entre zonas, com um pouco mais de latência (confirmar a versão mínima).
- **Schema Registry:** o cache do cliente evita ida ao Registry por mensagem; não desligue.
- **Backpressure:** se o consumer não acompanha, use `pause()` e `resume()` ou limite o processamento por lote.

## Exemplo

Perfil de vazão para um producer de telemetria:

```properties title="producer-vazao.properties"
# junta mensagens por até 50 ms ou até 128 KB por partição antes de enviar
linger.ms=50
batch.size=131072
# comprime o lote inteiro: menos rede e disco
compression.type=lz4
# durabilidade mantida
acks=all
enable.idempotence=true
# memória total de buffer do producer
buffer.memory=67108864
```

Perfil de latência para um fluxo de decisão rápida:

```properties title="producer-latencia.properties"
# envia imediatamente, sem esperar juntar lote
linger.ms=0
compression.type=none
acks=all
# consumer: não espera juntar bytes
# fetch.min.bytes=1
```

Medir antes e depois com as ferramentas que vêm com o Kafka:

```shell title="teste de carga do producer"
kafka-producer-perf-test.sh --topic teste-perf --num-records 1000000 --record-size 1024 \
  --throughput -1 --producer-props bootstrap.servers=<broker:9092> linger.ms=50 batch.size=131072
```

Saída esperada (resumida):

```text
1000000 records sent, ~<registros/s> records/sec (<MB/s> MB/sec), <ms> ms avg latency, <ms> ms max latency
```

## Trade-offs

| Escolha | Ganha | Perde |
| ------- | ----- | ----- |
| `linger.ms` maior | Vazão e eficiência | Latência fim a fim |
| Compressão | Rede, disco, vazão | CPU (e um pouco de latência) |
| `acks=all` + `min.insync.replicas=2` | Durabilidade | Latência de gravação (espera as réplicas) |
| Mais partições | Paralelismo | Memória, arquivos, rebalance e recuperação |
| Transações / exactly-once | Sem duplicata Kafka para Kafka | Latência e vazão ([Idempotência](./10-idempotencia-e-exactly-once.md)) |
| Mensagem grande no Kafka | Simplicidade | Pressão em memória e rede; use claim check |

## Dicas e armadilhas

- Meça **latência fim a fim** (do produtor ao fim do processamento) e o **lag**; olhar só o producer engana.
- Mude **uma** configuração por vez e teste com carga parecida com a real.
- Latência alta quase sempre vem do **consumidor** lento (trabalho por mensagem), não do broker.
- Evite lotes de consumo gigantes: aumentam a latência de cauda e o risco de estourar `max.poll.interval.ms`.
- Alta vazão com ordem por chave exige boa distribuição de chaves ([Particionamento](./11-particionamento-e-chaves.md)).
- Os valores acima são pontos de partida, não receitas; confirme padrões na documentação da versão em uso.

## Referências

- [Kafka: configuração do producer](https://kafka.apache.org/documentation/#producerconfigs)
- [Kafka: configuração do consumer](https://kafka.apache.org/documentation/#consumerconfigs)
- [Kafka: design (filesystem, batching e compressão)](https://kafka.apache.org/documentation/#design)
- [Kafka: notas de upgrade (mudança do `linger.ms` padrão na 4.0)](https://kafka.apache.org/documentation/#upgrade)
