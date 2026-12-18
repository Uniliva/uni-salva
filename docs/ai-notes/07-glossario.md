---
title: "Glossário"
description: "Termos de IA usados nas notas, em ordem alfabética, com link para onde cada um é explicado."
sidebar_label: "📖 Glossário"
sidebar_position: 9
tags: [ia, glossario]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Consulta rápida dos termos que aparecem nas AI Notes, em ordem alfabética, com link para a nota que explica melhor.
:::

## Termos

| Termo | Significado curto | Onde ver |
| ----- | ----------------- | -------- |
| **A2A** (*Agent2Agent*) | Protocolo para agentes de fornecedores diferentes conversarem e delegarem tarefas | [Agentes](./04-agentes-e-integracoes/01-ferramentas-e-agentes.md) |
| **AGENTS.md** | Arquivo com instruções do projeto para agentes de código | [IA para programar](./04-agentes-e-integracoes/05-ia-para-programar.md) |
| **Agente** | Programa que repete: decidir, chamar tool, ler resultado, decidir de novo | [Agentes](./04-agentes-e-integracoes/01-ferramentas-e-agentes.md) |
| **Alucinação** | Resposta inventada dita com confiança | [O que é IA e LLM](./01-fundamentos/01-ia-e-llm.md) |
| **BM25** | Busca por palavras-chave | [Embeddings e busca](./03-conhecimento-externo/03-embeddings-e-busca.md) |
| **Cache de prompt** | Reaproveitar o processamento de um prefixo repetido | [Contexto](./02-contexto-e-prompts/01-contexto.md) |
| **Chunk** | Pedaço de documento indexado separadamente | [RAG](./03-conhecimento-externo/01-rag.md) |
| **CLAUDE.md** | Arquivo de instruções do projeto lido pelo Claude Code | [IA para programar](./04-agentes-e-integracoes/05-ia-para-programar.md) |
| **Compactação** | Resumir a conversa ao se aproximar do limite de contexto | [Contexto](./02-contexto-e-prompts/01-contexto.md) |
| **Contexto / janela de contexto** | Tudo que o modelo enxerga numa chamada; limite em tokens | [Contexto](./02-contexto-e-prompts/01-contexto.md) |
| **Embedding** | Vetor que representa o significado de um texto | [RAG](./03-conhecimento-externo/01-rag.md) |
| **Eval** | Teste repetível de qualidade de uma aplicação com LLM | [Avaliação](./08-qualidade-e-seguranca/02-avaliacao-e-observabilidade.md) |
| **Few-shot / zero-shot** | Pedir com poucos exemplos / sem exemplos | [Prompts](./02-contexto-e-prompts/02-prompts.md) |
| **Fine-tuning** | Treino adicional para tarefa ou estilo | [Treinamento](./01-fundamentos/02-treinamento.md) |
| **GGUF** | Formato de arquivo de modelos para rodar local | [Modelos abertos e local](./01-fundamentos/03-modelos-abertos-e-local.md) |
| **GraphRAG** | RAG que usa um grafo de conhecimento | [Alternativas ao RAG](./03-conhecimento-externo/02-alternativas-ao-rag.md) |
| **Hook** | Comando executado em um momento do ciclo do agente | [IA para programar](./04-agentes-e-integracoes/05-ia-para-programar.md) |
| **Inferência** | Usar o modelo treinado para gerar respostas | [O que é IA e LLM](./01-fundamentos/01-ia-e-llm.md) |
| **LLM** | Modelo de linguagem grande | [O que é IA e LLM](./01-fundamentos/01-ia-e-llm.md) |
| **LLM-as-judge** | Usar um modelo para avaliar respostas | [Avaliação](./08-qualidade-e-seguranca/02-avaliacao-e-observabilidade.md) |
| **MCP** | Protocolo aberto para ligar IA a ferramentas e dados | [MCP](./04-agentes-e-integracoes/02-mcp.md) |
| **Modelo de raciocínio** | Modelo que "pensa" antes de responder | [O que é IA e LLM](./01-fundamentos/01-ia-e-llm.md) |
| **Multimodal** | Aceita imagens, PDFs ou áudio além de texto | [Saída estruturada e multimodal](./02-contexto-e-prompts/03-saida-estruturada-e-multimodal.md) |
| **Pesos abertos** | Parâmetros do modelo disponíveis para download | [Modelos abertos e local](./01-fundamentos/03-modelos-abertos-e-local.md) |
| **Prompt** | Instrução enviada ao modelo | [Prompts](./02-contexto-e-prompts/02-prompts.md) |
| **Prompt injection** | Instrução maliciosa escondida em conteúdo que o modelo lê | [Segurança de agentes](./08-qualidade-e-seguranca/01-seguranca-de-agentes.md) |
| **Quantização** | Reduzir a precisão do modelo para ocupar menos memória | [Modelos abertos e local](./01-fundamentos/03-modelos-abertos-e-local.md) |
| **RAG** | Buscar trechos relevantes e colocá-los no prompt | [RAG](./03-conhecimento-externo/01-rag.md) |
| **Reranker** | Modelo que reordena os candidatos da busca | [Embeddings e busca](./03-conhecimento-externo/03-embeddings-e-busca.md) |
| **RLHF** | Alinhar o modelo com preferências humanas | [Treinamento](./01-fundamentos/02-treinamento.md) |
| **Saída estruturada** | Resposta que segue um schema (JSON) | [Saída estruturada e multimodal](./02-contexto-e-prompts/03-saida-estruturada-e-multimodal.md) |
| **Skill** | Pasta de instruções carregada sob demanda | [Skills](./04-agentes-e-integracoes/03-skills.md) |
| **Subagente** | Agente auxiliar com contexto próprio | [Agentes](./04-agentes-e-integracoes/01-ferramentas-e-agentes.md) |
| **System prompt** | Instruções fixas de papel e regras | [Contexto](./02-contexto-e-prompts/01-contexto.md) |
| **Temperatura** | Controle de aleatoriedade da geração | [O que é IA e LLM](./01-fundamentos/01-ia-e-llm.md) |
| **Token** | Pedaço de texto que o modelo lê e gera | [O que é IA e LLM](./01-fundamentos/01-ia-e-llm.md) |
| **Tool use** | O modelo pede a execução de funções | [Agentes](./04-agentes-e-integracoes/01-ferramentas-e-agentes.md) |
| **Trace** | Registro completo de uma execução | [Avaliação](./08-qualidade-e-seguranca/02-avaliacao-e-observabilidade.md) |

## Dicas e armadilhas

- Esta área muda rápido; onde uma nota diz **confirmar**, consulte a documentação oficial.
