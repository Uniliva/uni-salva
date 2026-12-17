---
title: "Arch Notes"
description: "Porta de entrada das minhas notas de arquitetura: SOLID, clean code, arquitetura hexagonal, boas práticas, system design e multi-tenant."
sidebar_label: "🏛️ Arch Notes"
sidebar_position: 0
tags: [arquitetura, solid, clean-code, system-design, multi-tenant]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Trilha de estudo do menor para o maior: primeiro o código (SOLID, clean code, boas práticas), depois como organizar a aplicação (arquitetura hexagonal e multi-tenant), como desenhar sistemas inteiros (system design) e, por fim, como medir o desempenho (percentis p95 e p99).
:::

## Trilha de estudo

Siga os grupos na ordem: cada um usa conceitos do anterior.

| Grupo | Nota | Em uma linha |
| ----- | ---- | ------------ |
| 📐 Código e boas práticas | [SOLID](./01-codigo/01-solid.md) | Cinco princípios para classes fáceis de mudar |
| 📐 Código e boas práticas | [Clean code](./01-codigo/02-clean-code.md) | Código que outra pessoa (ou você daqui a 6 meses) entende |
| 📐 Código e boas práticas | [Boas práticas](./01-codigo/03-boas-praticas.md) | DRY, KISS, YAGNI, testes e revisão de código |
| 🧩 Arquitetura de software | [Arquitetura hexagonal](./02-arquitetura-de-software/01-arquitetura-hexagonal.md) | Domínio no centro, o resto plugado por portas e adaptadores |
| 🧩 Arquitetura de software | [Multi-tenant: conceitos](./02-arquitetura-de-software/02-multi-tenant-conceitos.md) | Um sistema atendendo vários clientes e os 3 modelos de isolamento |
| 🧩 Arquitetura de software | [Multi-tenant na prática](./02-arquitetura-de-software/03-multi-tenant-na-pratica.md) | Identificar o tenant, isolar dados e controlar vizinho barulhento |
| 🌐 System design | [Conceitos de system design](./03-system-design/01-conceitos.md) | Escalabilidade, latência, disponibilidade e CAP |
| 🌐 System design | [Blocos de construção](./03-system-design/02-blocos-de-construcao.md) | Load balancer, cache, fila, replicação e sharding |
| 🌐 System design | [Como resolver um desenho](./03-system-design/03-roteiro-de-entrevista.md) | Roteiro passo a passo, com exemplo de encurtador de URL |
| 📈 Performance e observabilidade | [Percentis p95 e p99](./04-performance-e-observabilidade/01-percentis-p95-p99.md) | Por que a média engana e como usar percentis em SLOs e alertas |

```mermaid
flowchart LR
    A[Código e boas práticas] --> B[Arquitetura de software] --> C[System design] --> D[Performance e observabilidade]
```

## Relacionado

- [Boas arquiteturas (Cloud Notes)](../cloud-notes/02-boas-arquiteturas/index.md)
- [Arquiteturas com Kafka](../developer-notes/05-mensageria/01-kafka/04-arquiteturas/01-eventos-entre-microsservicos.md)
