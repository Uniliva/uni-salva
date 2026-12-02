---
title: "Grafana"
description: "Anotações iniciais sobre o Grafana para montar dashboards com as métricas do Prometheus."
sidebar_position: 1
tags: [grafana, observabilidade]
updated: 2026-12-02
---

:::info Resumo
Grafana é a ferramenta de dashboards que uso por cima do Prometheus. Esta nota ainda é um rascunho: por enquanto guarda o curso que estou seguindo e o básico para subir uma instância local.
:::

:::tip
Curso: [Grafana (YouTube)](https://www.youtube.com/watch?v=GPptIhzPBro)
:::

## Pré-requisitos

- Docker e Docker Compose, ou um cluster Kubernetes.
- Uma fonte de dados, normalmente o [Prometheus](../05-prometheus/index.md).

## Como fazer

O laboratório da nota do Prometheus já sobe o Grafana junto, com o Prometheus cadastrado como *datasource* (fonte de dados) por provisionamento. Veja [Treinando](../05-prometheus/index.md#treinando).

```mermaid
flowchart LR
    P[Prometheus] -- PromQL --> G[Grafana] --> D[Dashboard]
```

Para subir só o Grafana (a porta padrão é `3000`):

```shell title="Grafana solto no Docker"
docker run -d --name grafana -p 3000:3000 grafana/grafana
# Acesse http://localhost:3000
# Login inicial: admin / admin (o Grafana pede para trocar no primeiro acesso)
```

## Dicas e armadilhas

- Troque a senha do `admin` no primeiro acesso e nunca guarde a senha no repositório.
- Para importar um dashboard pronto, use *Dashboards > New > Import* e informe o ID do catálogo (confirmar o caminho do menu na versão que estiver usando).

## Referências

- [Documentação do Grafana](https://grafana.com/docs/grafana/latest/)
- [Dashboards prontos](https://grafana.com/grafana/dashboards/)
