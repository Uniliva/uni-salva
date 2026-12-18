---
title: "AI Notes"
description: "Porta de entrada das minhas notas de IA: LLMs, MCP, Skills, RAG e contexto."
sidebar_label: "🤖 AI Notes"
sidebar_position: 0
tags: [ia, llm]
created: 2026-12-02
updated: 2026-12-17
---

:::info Resumo
Trilha de estudo em ordem, do básico ao avançado: o que é um LLM, como é treinado, contexto e prompts, ferramentas e agentes, RAG, MCP, Skills, harness, rules, spec-driven development, agentes pessoais, second brain e boas práticas.
:::

## Trilha de estudo

Siga os grupos na ordem: cada um usa conceitos do anterior.

| Grupo | Nota | Em uma linha |
| ----- | ---- | ------------ |
| 🧱 Fundamentos | [O que é IA e LLM](./01-fundamentos/01-ia-e-llm.md) | O modelo que prevê o próximo token e onde ele erra |
| 🧱 Fundamentos | [Treinamento](./01-fundamentos/02-treinamento.md) | Pré-treino, ajuste fino e RLHF |
| 🧱 Fundamentos | [Modelos abertos e local](./01-fundamentos/03-modelos-abertos-e-local.md) | Ollama, quantização e quando rodar na sua máquina |
| 🪟 Contexto e prompts | [Contexto](./02-contexto-e-prompts/01-contexto.md) | Janela de contexto, memória e cache |
| 🪟 Contexto e prompts | [Prompts](./02-contexto-e-prompts/02-prompts.md) | Como instruir o modelo |
| 🪟 Contexto e prompts | [Saída estruturada e multimodal](./02-contexto-e-prompts/03-saida-estruturada-e-multimodal.md) | JSON com schema, imagens e PDFs |
| 📚 Conhecimento externo | [RAG](./03-conhecimento-externo/01-rag.md) | Buscar trechos relevantes e colocar no prompt |
| 📚 Conhecimento externo | [Alternativas ao RAG](./03-conhecimento-externo/02-alternativas-ao-rag.md) | Contexto longo, cache, busca agêntica, GraphRAG, fine-tuning |
| 📚 Conhecimento externo | [Embeddings e busca](./03-conhecimento-externo/03-embeddings-e-busca.md) | Chunks, busca híbrida, reranker e recall |
| 🤖 Agentes e integrações | [Ferramentas e agentes](./04-agentes-e-integracoes/01-ferramentas-e-agentes.md) | Do responder ao agir |
| 🤖 Agentes e integrações | [MCP](./04-agentes-e-integracoes/02-mcp.md) | Protocolo padrão para ligar o modelo a ferramentas e dados |
| 🤖 Agentes e integrações | [Skills](./04-agentes-e-integracoes/03-skills.md) | Instruções carregadas sob demanda |
| 🤖 Agentes e integrações | [IA para programar](./04-agentes-e-integracoes/04-ia-para-programar.md) | Agentes de código, CLAUDE.md e hooks |
| 🤖 Agentes e integrações | [Segurança de agentes](./04-agentes-e-integracoes/05-seguranca-de-agentes.md) | Prompt injection, permissões e sandbox |
| 🧰 Harness e métodos | [Harness](./05-harness-e-metodos/01-harness.md) | Tudo ao redor do modelo que o torna um agente |
| 🧰 Harness e métodos | [Rules](./05-harness-e-metodos/02-rules.md) | AGENTS.md, CLAUDE.md e instruções fixas |
| 🧰 Harness e métodos | [Spec-driven development](./05-harness-e-metodos/03-spec-driven-development.md) | Spec, plano, tarefas e só então código |
| 🧠 Agentes pessoais | [Hermes Agent](./06-agentes-pessoais/01-hermes.md) | Agente que aprende skills e memória com o uso |
| 🧠 Agentes pessoais | [OpenClaw](./06-agentes-pessoais/02-openclaw.md) | Assistente auto-hospedado nos seus apps de mensagem |
| 🧠 Agentes pessoais | [Second brain](./06-agentes-pessoais/03-second-brain.md) | Base pessoal de notas como memória do agente |
| 🏗️ Arquiteturas com IA | [Assistente com RAG e ferramentas](./07-arquiteturas-com-ia/01-assistente-com-rag.md) | Orquestrador, busca e ações |
| 🏗️ Arquiteturas com IA | [Expondo seu produto com MCP](./07-arquiteturas-com-ia/02-expondo-seu-produto-com-mcp.md) | Servidor MCP para agentes dos clientes |
| 🏗️ Arquiteturas com IA | [Gateway de LLM](./07-arquiteturas-com-ia/03-gateway-de-llm.md) | Roteamento, custo e proteções centrais |
| 🏗️ Arquiteturas com IA | [Multiagentes](./07-arquiteturas-com-ia/04-multiagentes-e-orquestracao.md) | Orquestrador, subagentes e revisão |
| 🏗️ Arquiteturas com IA | [Pipeline assíncrono](./07-arquiteturas-com-ia/05-pipeline-assincrono-de-ia.md) | Fila, lote e revisão humana |
| ✅ Fechamento | [Boas práticas](./05-boas-praticas.md) | Checklist, avaliação, segurança e custo |
| ✅ Fechamento | [Avaliação e observabilidade](./06-avaliacao-e-observabilidade.md) | Evals, modelo como juiz e traces |
| ✅ Fechamento | [Glossário](./07-glossario.md) | Termos de A a Z com links |

```mermaid
flowchart LR
    A[Fundamentos] --> B[Contexto e prompts] --> C[Conhecimento externo] --> D[Agentes e integrações] --> H[Harness e métodos] --> P[Agentes pessoais] --> X[Arquiteturas com IA] --> E[Boas práticas]
```

## O que há de novo nesta revisão (dez/2026)

- Novas notas: harness, rules, spec-driven development, Hermes, OpenClaw, second brain, modelos abertos e local, saída estruturada e multimodal, embeddings e busca, IA para programar, segurança de agentes, avaliação e observabilidade e glossário.
- Modelos de raciocínio, multimodal e escolha de tamanho de modelo em [O que é IA e LLM](./01-fundamentos/01-ia-e-llm.md).
- Engenharia de contexto, compactação e cache em [Contexto](./02-contexto-e-prompts/01-contexto.md).
- Workflows x agentes, padrões, `AGENTS.md` e A2A em [Ferramentas e agentes](./04-agentes-e-integracoes/01-ferramentas-e-agentes.md).
- MCP na revisão 2026-07-28, transporte HTTP e governança aberta em [MCP](./04-agentes-e-integracoes/02-mcp.md).
- Skills como formato aberto em [Skills](./04-agentes-e-integracoes/03-skills.md).
- Avaliação, segurança e custo em [Boas práticas](./05-boas-praticas.md).

## Dicas e armadilhas

- Os conceitos se combinam: um agente usa um LLM, com MCP para agir, Skills para saber *como* fazer e RAG para saber *o quê*.
- Esta área muda rápido. Onde aparecer **confirmar**, vale checar a documentação oficial antes de depender do detalhe.
