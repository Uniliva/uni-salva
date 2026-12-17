---
title: "Percentis de latência: p95 e p99"
description: "O que são p50, p95 e p99, por que a média engana e como usar percentis em SLOs, alertas e dimensionamento."
sidebar_position: 4
tags: [system-design, latencia, p95, p99, slo, observabilidade]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
O **p95** é o tempo abaixo do qual ficam 95% das requisições; o **p99**, 99%. Eles mostram a experiência de quem tem sorte ruim, coisa que a **média esconde**. Por isso são a base de SLOs e alertas de latência.
:::

## Quando usar

- Para definir metas de desempenho (SLO) de uma API.
- Para configurar alertas que realmente refletem dor do usuário.
- Para comparar versões ou investigar "está lento só às vezes".

## Pré-requisitos

- [Conceitos de system design](../03-system-design/01-conceitos.md) (latência e throughput).

## Conceitos-chave

- **Percentil** (*percentile*): ordene todas as medições da menor para a maior; o pN é o valor abaixo do qual estão N% delas.
- **p50** (mediana): metade das requisições é mais rápida que isso. É o caso "típico".
- **p95**: 1 em cada 20 requisições é mais lenta que isso.
- **p99**: 1 em cada 100 é mais lenta.
- **Latência de cauda** (*tail latency*): o comportamento de p99 para cima. É onde moram bloqueios, GC, filas e *retries*.

### Por que a média engana

Imagine 100 requisições: 98 levam 100 ms e 2 levam 5 segundos.

```text
média = (98 x 100 ms + 2 x 5000 ms) / 100 = 198 ms   <- parece ótimo
p50   = 100 ms
p95   = 100 ms
p99   = 5000 ms                                     <- 1% dos usuários espera 5 s
```

A média sugere um sistema saudável, mas o p99 revela o problema.

### O efeito da cauda cresce com o fan-out

Se uma tela chama 20 serviços em paralelo e cada um tem p99 de 1 s, a chance de pelo menos um estourar é de cerca de `1 - 0,99^20`, aproximadamente 18%. Ou seja, o p99 de cada peça vira quase o p82 da tela. Por isso serviços internos costumam ter metas mais apertadas que o produto final.

## Como fazer

### 1. Meça com histogramas, não com médias

Guarde a distribuição, não só a média. No Prometheus, use um histograma e calcule o percentil na consulta.

```text title="PromQL: p95 por serviço nos últimos 5 minutos"
histogram_quantile(
  0.95,
  sum by (le, service) (rate(http_request_duration_seconds_bucket[5m]))
)
```

Troque `0.95` por `0.99` para o p99.

### 2. Defina um SLO com percentil

Um bom SLO diz o percentil, o limite e a janela.

```text title="Exemplo de SLO"
99% das requisições de GET /pedidos respondem em até 300 ms,
medido em janela de 28 dias.
```

### 3. Alerte pelo percentil, com cuidado

```yaml title="Regra de alerta (Prometheus)"
groups:
  - name: latencia
    rules:
      - alert: LatenciaP99Alta
        expr: |
          histogram_quantile(0.99,
            sum by (le) (rate(http_request_duration_seconds_bucket[5m]))) > 1
        for: 10m          # exige persistência, evita alerta por pico isolado
        labels:
          severity: page
```

### 4. Investigue a cauda

Quando p99 sobe e p50 não, procure causas que afetam só parte das requisições:

- Pausas de *garbage collection*.
- Fila de espera em pool de conexões ou de threads.
- *Cache miss* indo ao banco.
- Consultas sem índice em certos dados.
- Dependência externa lenta, *retries* e *timeouts* mal configurados.

## Comandos úteis

| Ferramenta | Uso |
| ---------- | --- |
| `histogram_quantile()` (PromQL) | Calcula p50, p95 e p99 a partir de histogramas |
| Grafana | Painéis com p50, p95 e p99 no mesmo gráfico |
| `k6`, `wrk2` ou `JMeter` | Teste de carga que reporta percentis |
| Tracing (OpenTelemetry, Jaeger) | Mostra onde uma requisição lenta gastou tempo |

## Dicas e armadilhas

:::warning Nunca faça média de percentis
A média do p95 de várias instâncias **não** é o p95 do conjunto. Agregue os *buckets* do histograma (como na consulta acima) e só então calcule o percentil.
:::

- **Pouca amostra, percentil instável**: p99 com 50 requisições é praticamente o máximo. Precisa de volume.
- **Escolha o percentil pelo impacto**: p95 para metas gerais, p99 para fluxos críticos (pagamento), p99,9 para infraestrutura compartilhada.
- **Cuidado com a coordenação omitida** (*coordinated omission*): ferramentas de teste que esperam a resposta antes de enviar a próxima requisição subestimam a cauda. `wrk2` e `k6` com taxa fixa tratam isso.
- Olhe a **forma** da distribuição (histograma ou mapa de calor), não só um número.
- Meça no **cliente ou no balanceador**, não só dentro do serviço, para incluir filas e rede.
- Não persiga o p99 a qualquer custo: cada "nove" a mais costuma custar caro em complexidade e infraestrutura.

## Referências

- [The Tail at Scale, Dean e Barroso (Google)](https://research.google/pubs/the-tail-at-scale/)
- [Histogramas e sumários (Prometheus)](https://prometheus.io/docs/practices/histograms/)
- Livro *Site Reliability Engineering*, capítulo sobre SLOs
