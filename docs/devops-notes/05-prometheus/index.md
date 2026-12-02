---
title: "Prometheus"
description: "Conceitos, arquitetura, tipos de métrica e PromQL do Prometheus, com um laboratório em Docker Compose."
sidebar_position: 1
tags: [prometheus, observabilidade, monitoramento]
updated: 2026-12-02
---

:::info Resumo
**Prometheus** é um toolkit *open source* de **monitoramento** e **alerta** baseado em métricas. Ele coleta (*scrape*) métricas expostas por HTTP, guarda em um banco de séries temporais e permite consultar com PromQL, normalmente com dashboards no [Grafana](../04-grafana/index.md).
:::

## Quando usar

- Monitorar aplicações, bancos de dados e servidores com métricas numéricas.
- Disparar alertas quando uma métrica passa de um limite.

## Pré-requisitos

- Docker e Docker Compose para o laboratório desta nota.

## Conceitos-chave

- Criado pela **SoundCloud**; hoje faz parte da **Cloud Native Computer Foundation** (CNCF).
- Captura e armazena dados em formato dimensional (métrica + *labels*).
- Consultas poderosas com a **PromQL**.
- Usado em conjunto com o **Grafana** e tem diversas integrações.

### Pull x Push

![Como funciona o Prometheus: servidor busca métricas nos alvos](./assets/7c7f3c71c42ef4d7043f61bfd5b6c9767f308b8c.png)

Há duas formas de funcionamento:

- **Baseado em pull** (o que o Prometheus usa):
  - O Prometheus busca (*scrape*) as métricas na aplicação, via **HTTP**.
  - A aplicação deve expor um endpoint `/metrics` no formato do Prometheus.
  - Configuram-se **targets** (alvos) para coletar de tempos em tempos.
  - Consegue coletar métricas de aplicação, banco de dados e sistema operacional. Para isso existem bibliotecas cliente (SDKs) e **exporters**.
- **Baseado em push**:
  - A aplicação envia os dados para o serviço de monitoramento.
  - É o modelo mais comum na stack **ELK** (via Beats/Logstash).
  - No Prometheus, o *push* só existe para casos especiais, pelo **Pushgateway**.

:::note Correção
Na primeira versão desta nota eu tinha trocado os dois: o Prometheus é *pull*, não *push*.
:::

### Exporters

- Fornecem um endpoint de coleta de métricas para aplicações, sistemas operacionais e bancos de dados.
- Servem de intermediário para a coleta (o Prometheus não precisa entender o sistema de origem).

<img src="https://rtfm.co.ua/wp-content/uploads/2023/02/prom-exporter-2.png" alt="Fluxo de um exporter customizado em Python expondo métricas para o Prometheus" />

## Arquitetura do Prometheus

![Arquitetura do Prometheus](https://prometheus.io/assets/architecture.png)

- **Prometheus server**
  - **Retrieval**: componente que orquestra a coleta de métricas e o armazenamento na base de dados.
  - **TSDB**: base de dados de séries temporais (*time series database*).
  - **HTTP server**: servidor web onde ficam os endpoints para consultar as métricas salvas e as do próprio Prometheus.
- **Service discovery**
  - Em microsserviços há várias instâncias para monitorar; o *Retrieval* se conecta a mecanismos de *service discovery* para descobrir quais instâncias coletar.
- **Pushgateway**
  - Agrupa métricas de várias soluções em um só lugar para o Prometheus recuperar.
  - Usado em serviços de execução curta (*jobs*) que encerram logo: eles enviam as métricas ao Pushgateway, que as guarda temporariamente.
- **Prometheus targets**
  - Endpoints de métricas dos serviços que o Prometheus coleta de tempos em tempos.
- **Alertmanager**
  - Permite configurar limites (*thresholds*) e ações (alertas) para as métricas.
  - As regras de alerta são avaliadas pelo Prometheus, que envia os alertas ao Alertmanager.
  - Pode enviar e-mails ou acionar outros serviços de notificação.
- **PromQL**
  - Permite consultar as métricas pela Prometheus Web UI ou pelo Grafana, usando o HTTP server.
- **Grafana**
  - Monta dashboards com as métricas coletadas, consultando em PromQL o HTTP server do Prometheus.

```mermaid
flowchart LR
    T[Targets e exporters] -- scrape /metrics --> S[Prometheus server]
    J[Jobs curtos] -- push --> PG[Pushgateway] -- scrape --> S
    SD[Service discovery] --> S
    S --> DB[(TSDB)]
    S -- alertas --> AM[Alertmanager] --> N[E-mail e outros]
    G[Grafana] -- PromQL --> S
```

## Trabalhando com dados

- Armazenamento em **TSDB** (*time series database*): os dados mudam conforme o tempo.
- Usa **labels** para adicionar propriedades às métricas.
- É otimizado para esse caso, o que melhora a performance.
- Dados antigos passam por compactação para liberar armazenamento.

:::note Confirmar
Eu tinha anotado que dados antigos ficam "menos precisos" por causa da compressão. Pelo que sei, a compactação do TSDB do Prometheus não perde precisão e ele não faz *downsampling* sozinho (isso é feito por ferramentas como Thanos). Também há retenção por tempo/tamanho (padrão de 15 dias, *confirmar* na versão em uso).
:::

## Tipos de métricas

![Tipos de métricas do Prometheus](assets/metric-type-image.png)

- **Counter**: contador, só aumenta (e zera se o processo reinicia).
  - Ex.: quantidade de visitas, de erros, de cliques.
- **Gauge**: varia com o tempo; pode subir, descer ou estabilizar.
  - Ex.: uso de CPU e memória, usuários ativos.
- **Histogram**: distribuição de frequência em faixas (*buckets*), baseada em amostras.
  - A aplicação (cliente) conta as observações nos buckets; os percentis são calculados depois no Prometheus, com `histogram_quantile`.
- **Summary**: também distribuição de frequência, parecido com o histogram.
  - Os percentis (*quantiles*) são calculados no cliente e expostos prontos; não dá para agregá-los entre instâncias.

:::note Correção
Antes eu tinha anotado que, no *summary*, quem calcula a distribuição é o Prometheus. Pelo que entendo é o contrário (histogram calcula no servidor, summary no cliente); *confirmar* na [doc oficial](https://prometheus.io/docs/concepts/metric_types/).
:::

## PromQL

**PromQL** (*Prometheus Query Language*) é a "SQL do Prometheus", usada para consultar os dados.

```text title="exemplos de consultas"
# Alvos que estão no ar (1) ou fora (0)
up

# Requisições por segundo nos últimos 5 minutos, por job
sum by (job) (rate(http_requests_total[5m]))

# Percentil 95 a partir de um histogram
histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[5m])))
```

## Treinando

O laboratório está em `treinando/` (Prometheus + Grafana, com o Prometheus já cadastrado como datasource).

```shell title="subir o laboratório"
cd treinando

# A senha do admin do Grafana vem de uma variável (defina a sua)
export GRAFANA_ADMIN_PASSWORD=<senha-do-grafana>

# Sobe os containers
docker compose up -d

# Logs do Prometheus
docker compose logs -f prometheus
```

- Prometheus: `http://localhost:9090`
- Grafana: `http://localhost:3000` (usuário `admin`)

O **node-exporter** (métricas da máquina) está comentado no `docker-compose.yml` e o job `node` também no `prometheus.yml`. Para usá-lo, descomente os dois e rode:

```shell title="logs do node-exporter (depois de descomentar)"
docker compose logs -f node-exporter
```

```yaml title="prometheus/prometheus.yml"
global:
  scrape_interval: 1m

scrape_configs:
  - job_name: 'prometheus'
    scrape_interval: 1m
    static_configs:
      - targets: ['localhost:9090']

  # - job_name: 'node'
  #   static_configs:
  #     - targets: ['node-exporter:9100']
```

```yaml title="grafana/datasource.yml"
apiVersion: 1

datasources:
- name: Prometheus
  type: prometheus
  url: http://prometheus:9090
  isDefault: true
  access: proxy
  editable: true
```

## Dicas e armadilhas

- No Compose, o Grafana alcança o Prometheus pelo nome do serviço (`http://prometheus:9090`), não por `localhost`.
- O campo `version` do `docker-compose.yml` está obsoleto no Compose v2, por isso foi removido.
- Próximo passo: dashboards com Grafana (a fazer).

## Referências

- [Tipos de métricas](https://prometheus.io/docs/concepts/metric_types/)
- [Documentação do Prometheus](https://prometheus.io/docs/introduction/overview/)
