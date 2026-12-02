---
title: "AI Notes"
description: "Porta de entrada das minhas notas de IA: LLMs, MCP, Skills, RAG e contexto."
sidebar_label: "🤖 AI Notes"
sidebar_position: 0
tags: [ia, llm]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Trilha de estudo em ordem, do básico ao avançado: o que é um LLM, como é treinado, contexto e prompts, ferramentas e agentes, RAG, MCP, Skills e boas práticas.
:::

## Trilha de estudo

Siga os grupos na ordem: cada um usa conceitos do anterior.

| Grupo | Nota | Em uma linha |
| ----- | ---- | ------------ |
| 🧱 Fundamentos | [O que é IA e LLM](./01-fundamentos/01-ia-e-llm.md) | O modelo que prevê o próximo token e onde ele erra |
| 🧱 Fundamentos | [Treinamento](./01-fundamentos/02-treinamento.md) | Pré-treino, ajuste fino e RLHF |
| 🪟 Contexto e prompts | [Contexto](./02-contexto-e-prompts/01-contexto.md) | Janela de contexto, memória e cache |
| 🪟 Contexto e prompts | [Prompts](./02-contexto-e-prompts/02-prompts.md) | Como instruir o modelo |
| 📚 Conhecimento externo | [RAG](./03-conhecimento-externo/01-rag.md) | Buscar trechos relevantes e colocar no prompt |
| 📚 Conhecimento externo | [Alternativas ao RAG](./03-conhecimento-externo/02-alternativas-ao-rag.md) | Contexto longo, cache, busca agêntica, GraphRAG, fine-tuning |
| 🤖 Agentes e integrações | [Ferramentas e agentes](./04-agentes-e-integracoes/01-ferramentas-e-agentes.md) | Do responder ao agir |
| 🤖 Agentes e integrações | [MCP](./04-agentes-e-integracoes/02-mcp.md) | Protocolo padrão para ligar o modelo a ferramentas e dados |
| 🤖 Agentes e integrações | [Skills](./04-agentes-e-integracoes/03-skills.md) | Instruções carregadas sob demanda |
| ✅ Fechamento | [Boas práticas](./05-boas-praticas.md) | Checklist e escolha de técnica |

```mermaid
flowchart LR
    A[Fundamentos] --> B[Contexto e prompts] --> C[Conhecimento externo] --> D[Agentes e integrações] --> E[Boas práticas]
```

## Dicas e armadilhas

- Os conceitos se combinam: um agente usa um LLM, com MCP para agir, Skills para saber *como* fazer e RAG para saber *o quê*.
- Esta área muda rápido. Onde aparecer **confirmar**, vale checar a documentação oficial antes de depender do detalhe.
