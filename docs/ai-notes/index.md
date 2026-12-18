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

Cada grupo parte do anterior: primeiro **o que é** IA, depois como dar contexto, como ligar a dados e ferramentas, como criar agentes, como estruturar o trabalho, como desenhar sistemas, como usar no dia a dia e, por fim, como proteger e medir.

| # | Grupo | Nota | Em uma linha |
| - | ----- | ---- | ------------ |
| 1 | 🧱 Fundamentos | [O que é IA e LLM](./01-fundamentos/01-ia-e-llm.md) | O modelo que prevê o próximo token e onde ele erra |
| 1 | 🧱 Fundamentos | [Treinamento](./01-fundamentos/02-treinamento.md) | Pré-treino, ajuste fino e RLHF |
| 1 | 🧱 Fundamentos | [Modelos abertos e local](./01-fundamentos/03-modelos-abertos-e-local.md) | Rodar o próprio modelo |
| 2 | 🪟 Contexto e prompts | [Contexto](./02-contexto-e-prompts/01-contexto.md) | Janela de contexto, memória e cache |
| 2 | 🪟 Contexto e prompts | [Prompts](./02-contexto-e-prompts/02-prompts.md) | Como instruir o modelo |
| 2 | 🪟 Contexto e prompts | [Saída estruturada e multimodal](./02-contexto-e-prompts/03-saida-estruturada-e-multimodal.md) | JSON com schema, imagens e PDFs |
| 3 | 📚 Conhecimento externo | [RAG](./03-conhecimento-externo/01-rag.md) | Buscar trechos relevantes e colocar no prompt |
| 3 | 📚 Conhecimento externo | [Alternativas ao RAG](./03-conhecimento-externo/02-alternativas-ao-rag.md) | Contexto longo, cache, busca agêntica, GraphRAG, fine-tuning |
| 3 | 📚 Conhecimento externo | [Embeddings e busca](./03-conhecimento-externo/03-embeddings-e-busca.md) | Chunks, busca híbrida, reranker e recall |
| 4 | 🤖 Ferramentas, agentes e skills | [Ferramentas e agentes](./04-agentes-e-integracoes/01-ferramentas-e-agentes.md) | Do responder ao agir |
| 4 | 🤖 Ferramentas, agentes e skills | [MCP](./04-agentes-e-integracoes/02-mcp.md) | Protocolo padrão para ligar o modelo a ferramentas e dados |
| 4 | 🤖 Ferramentas, agentes e skills | [Skills](./04-agentes-e-integracoes/03-skills.md) | Instruções carregadas sob demanda |
| 4 | 🤖 Ferramentas, agentes e skills | [Criando agentes e skills](./04-agentes-e-integracoes/04-criando-agentes-e-skills.md) | Passo a passo do seu kit em Markdown |
| 4 | 🤖 Ferramentas, agentes e skills | [IA para programar](./04-agentes-e-integracoes/05-ia-para-programar.md) | Agentes de código, CLAUDE.md e hooks |
| 5 | 🧰 Harness e métodos | [Harness](./05-harness-e-metodos/01-harness.md) | Tudo ao redor do modelo que o torna um agente |
| 5 | 🧰 Harness e métodos | [Rules](./05-harness-e-metodos/02-rules.md) | AGENTS.md, CLAUDE.md e instruções fixas |
| 5 | 🧰 Harness e métodos | [Spec-driven development](./05-harness-e-metodos/03-spec-driven-development.md) | Spec, plano, tarefas e só então código |
| 6 | 🏗️ Arquiteturas com IA | [Assistente com RAG e ferramentas](./06-arquiteturas-com-ia/01-assistente-com-rag.md) | Orquestrador, busca e ações |
| 6 | 🏗️ Arquiteturas com IA | [Expondo seu produto com MCP](./06-arquiteturas-com-ia/02-expondo-seu-produto-com-mcp.md) | Servidor MCP para agentes dos clientes |
| 6 | 🏗️ Arquiteturas com IA | [Gateway de LLM](./06-arquiteturas-com-ia/03-gateway-de-llm.md) | Roteamento, custo e proteções centrais |
| 6 | 🏗️ Arquiteturas com IA | [Multiagentes](./06-arquiteturas-com-ia/04-multiagentes-e-orquestracao.md) | Orquestrador, subagentes e revisão |
| 6 | 🏗️ Arquiteturas com IA | [Pipeline assíncrono](./06-arquiteturas-com-ia/05-pipeline-assincrono-de-ia.md) | Fila, lote e revisão humana |
| 7 | 🧠 Agentes pessoais | [Hermes Agent](./07-agentes-pessoais/01-hermes.md) | Agente que aprende skills e memória com o uso |
| 7 | 🧠 Agentes pessoais | [OpenClaw](./07-agentes-pessoais/02-openclaw.md) | Assistente auto-hospedado nos seus apps de mensagem |
| 7 | 🧠 Agentes pessoais | [Second brain](./07-agentes-pessoais/03-second-brain.md) | Base pessoal de notas como memória do agente |
| 8 | 🛡️ Qualidade e segurança | [Segurança de agentes](./08-qualidade-e-seguranca/01-seguranca-de-agentes.md) | Prompt injection, permissões e sandbox |
| 8 | 🛡️ Qualidade e segurança | [Avaliação e observabilidade](./08-qualidade-e-seguranca/02-avaliacao-e-observabilidade.md) | Evals, modelo como juiz e traces |
| 8 | 🛡️ Qualidade e segurança | [Boas práticas](./08-qualidade-e-seguranca/03-boas-praticas.md) | Checklist, avaliação, segurança e custo |
| 9 | 📖 Consulta | [Glossário](./07-glossario.md) | Termos de A a Z com links |

```mermaid
flowchart LR
    A[Fundamentos] --> B[Contexto e prompts] --> C[Conhecimento externo] --> D[Ferramentas, agentes e skills] --> H[Harness e métodos] --> X[Arquiteturas] --> P[Agentes pessoais] --> Q[Qualidade e segurança]
```

## O que há de novo nesta revisão (dez/2026)

- Novas notas: harness, rules, spec-driven development, Hermes, OpenClaw, second brain, modelos abertos e local, saída estruturada e multimodal, embeddings e busca, IA para programar, segurança de agentes, avaliação e observabilidade e glossário.
- Modelos de raciocínio, multimodal e escolha de tamanho de modelo em [O que é IA e LLM](./01-fundamentos/01-ia-e-llm.md).
- Engenharia de contexto, compactação e cache em [Contexto](./02-contexto-e-prompts/01-contexto.md).
- Workflows x agentes, padrões, `AGENTS.md` e A2A em [Ferramentas e agentes](./04-agentes-e-integracoes/01-ferramentas-e-agentes.md).
- MCP na revisão 2026-07-28, transporte HTTP e governança aberta em [MCP](./04-agentes-e-integracoes/02-mcp.md).
- Skills como formato aberto em [Skills](./04-agentes-e-integracoes/03-skills.md).
- Avaliação, segurança e custo em [Boas práticas](./08-qualidade-e-seguranca/03-boas-praticas.md).

## Dicas e armadilhas

- Os conceitos se combinam: um agente usa um LLM, com MCP para agir, Skills para saber *como* fazer e RAG para saber *o quê*.
- Esta área muda rápido. Onde aparecer **confirmar**, vale checar a documentação oficial antes de depender do detalhe.
