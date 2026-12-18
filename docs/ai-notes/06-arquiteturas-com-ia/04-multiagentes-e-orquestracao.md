---
title: "Multiagentes e orquestração"
description: "Quando e como dividir o trabalho entre vários agentes: orquestrador e subagentes, pipelines e revisão."
sidebar_label: "🕸️ Multiagentes"
sidebar_position: 4
tags: [ia, arquitetura, multiagente]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
Em **multiagentes**, um agente orquestrador divide a tarefa e delega partes a agentes especializados, cada um com seu contexto e suas ferramentas. Ajuda em tarefas grandes ou paralelas, mas custa mais e é mais difícil de depurar.
:::

## Quando usar

- A tarefa tem partes independentes que podem rodar em paralelo (pesquisa em várias fontes).
- Uma parte enche demais o contexto e vale isolar.
- Você quer um agente que revise o trabalho de outro.

Se um único agente com boas tools resolve, fique com ele.

## Pré-requisitos

- [Ferramentas e agentes](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md)
- [Harness](../05-harness-e-metodos/01-harness.md)

## Conceitos-chave

- **Orquestrador e workers**: um planeja e junta; outros executam.
- **Pipeline**: agentes em sequência, cada um passa o resultado ao próximo.
- **Revisor** (*critic*): agente que avalia a saída de outro antes de entregar.
- **A2A**: protocolo para agentes de sistemas diferentes conversarem entre si. **Confirmar** o estado atual.

```mermaid
flowchart LR
    U[Tarefa] --> O[Orquestrador]
    O --> W1[Agente pesquisa]
    O --> W2[Agente código]
    O --> W3[Agente testes]
    W1 --> O
    W2 --> O
    W3 --> O
    O --> R[Resultado]
```

## Como fazer

### 1. Dê a cada agente um papel estreito

Poucas ferramentas e instruções curtas. Agente que faz tudo é difícil de acertar.

### 2. Passe resumos, não conversas inteiras

O worker devolve só a conclusão e as evidências. Isso poupa contexto do orquestrador.

### 3. Imponha limites

Máximo de passos, de tokens e de subagentes, e tempo limite. Sem isso, o custo escapa.

## Dicas e armadilhas

:::warning Atenção
Erros se propagam: uma premissa errada de um agente vira "fato" para o próximo. Verifique com testes ou checagem independente nos pontos críticos.
:::

- Cada agente a mais multiplica custo e latência.
- Registre o *trace* de cada agente para conseguir depurar.

## Referências

- [Building effective agents (Anthropic)](https://www.anthropic.com/engineering/building-effective-agents)
