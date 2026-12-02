---
title: "DevOps Notes"
description: "Porta de entrada das minhas notas de DevOps: Kubernetes, Istio, ArgoCD, Prometheus e Grafana."
sidebar_position: 0
tags: [devops]
updated: 2026-12-02
---

:::info Resumo
Bem-vindo à minha página de anotações sobre DevOps! 🚀 Aqui, com minhas "unilises" (🐞 erros de português), registro minhas observações, aprendizados e descobertas sobre este vasto mundo de automação, infraestrutura e boas práticas.
:::

## O que tem aqui

| Seção | O que você encontra |
| ----- | ------------------- |
| [Kubernetes](./01-kubernetes/conteudo.md) | Conceitos, recursos (Pod, Service, Deployment, volumes, HPA), probes e Helm |
| [Kind](./01-kubernetes/kind.md) | Cluster Kubernetes local dentro do Docker |
| [Istio](./02-istio-service-mash/index.md) | Service mesh sobre o Kubernetes |
| [ArgoCD](./03-argoCD/index.md) | Entrega contínua (GitOps) no cluster |
| [Grafana](./04-grafana/index.md) | Dashboards |
| [Prometheus](./05-prometheus/index.md) | Métricas e alertas |

```mermaid
flowchart LR
    G[Git] --> A[ArgoCD]
    A --> K[Kubernetes]
    K --> I[Istio]
    K --> P[Prometheus]
    P --> F[Grafana]
```

## Dicas e armadilhas

- Os exemplos usam `ucontas-app` como namespace de exemplo; troque pelo seu.
- Nada aqui tem senha real. Onde aparecer `<senha-...>`, defina a sua.
