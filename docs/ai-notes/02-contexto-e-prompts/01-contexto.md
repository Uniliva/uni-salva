---
title: "Contexto"
description: "Janela de contexto, prompt, memória e cache em aplicações com LLM."
sidebar_label: "🪟 Contexto"
sidebar_position: 1
tags: [ia, contexto, prompt]
created: 2026-12-02
updated: 2026-12-17
---

:::info Resumo
**Contexto** é tudo o que o modelo enxerga em uma chamada: instruções, histórico, documentos e resultados de ferramentas. O modelo não lembra de nada fora dele, então gerenciar o contexto é gerenciar o que ele "sabe".
:::

## Quando usar

- Conversas longas que começam a perder qualidade ou estourar o limite.
- Projetar um agente: decidir o que entra no prompt, o que vira memória e o que é buscado sob demanda.
- Reduzir custo e latência com cache.

## Conceitos-chave

- **Janela de contexto** (*context window*): limite máximo de tokens por chamada, somando entrada e saída. O tamanho varia por modelo (**confirmar** na documentação do modelo).
- **System prompt**: instruções fixas que definem papel e regras.
- **Prompt do usuário**: a pergunta ou tarefa atual.
- **Histórico**: mensagens anteriores, reenviadas a cada chamada.
- **Memória**: informação guardada fora da janela (arquivos, banco) e trazida de volta quando útil.
- **Cache de prompt** (*prompt caching*): reaproveita o processamento de um prefixo repetido do prompt, reduzindo custo e latência em alguns provedores. Na API da Anthropic o padrão dura 5 minutos e há opção de 1 hora (custa mais para escrever; a leitura do cache é bem mais barata que a entrada normal). **Confirmar** valores na documentação.
- **Engenharia de contexto** (*context engineering*): a prática de decidir, a cada passo, o menor conjunto de tokens de alto sinal que o modelo precisa. A Anthropic trata o contexto como recurso finito, com retorno decrescente: mais tokens não é sempre melhor.
- **Compactação** (*compaction*): ao se aproximar do limite, resumir a conversa e recomeçar a partir do resumo. Há implementações prontas, como compactação no servidor.
- **Limpeza de resultados de ferramentas** (*context editing*): remover resultados antigos e volumosos de tools que já foram usados.
- **Ferramenta de memória** (*memory tool*): o agente grava e lê arquivos de memória fora da janela, para continuar o trabalho entre sessões.

```mermaid
flowchart TB
    subgraph Janela de contexto
        S[System prompt]
        M[Memória recuperada]
        H[Histórico]
        T[Resultados de ferramentas e RAG]
        U[Pergunta atual]
    end
    Janela --> L[LLM]
    L --> R[Resposta]
    R -.entra no histórico.-> H
```

## Como funciona

- A cada chamada, o cliente monta todo o contexto e envia; o modelo é *stateless* (sem estado).
- Quando a janela enche, é preciso cortar, **resumir** o histórico (compactação) ou mover informação para memória externa.
- Para o cache funcionar, a parte estável (system prompt, documentos) deve ficar no início e o que muda, no fim. Regras e prazos de expiração do cache variam por provedor (**confirmar**).

## Dicas e armadilhas

- Janela maior não significa usar melhor: contexto cheio de ruído piora a resposta. Coloque só o relevante.
- Informação importante tende a se perder no meio de contextos muito longos (**confirmar** o efeito no modelo que usa).
- Memória persistente deve ser revisada: informação velha ou errada contamina respostas.
- Técnicas de engenharia de contexto para agentes longos: manter notas externas (um arquivo de anotações que o agente atualiza), delegar buscas a [subagentes](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md) que devolvem só um resumo, e carregar informação sob demanda (como nas [Skills](../04-agentes-e-integracoes/03-skills.md)) em vez de colocar tudo de início.
- Arquivos de instrução do projeto (`CLAUDE.md`, `AGENTS.md`) entram no contexto toda sessão; mantenha-os curtos.
- Cada tool de [MCP](../04-agentes-e-integracoes/02-mcp.md) e cada trecho de [RAG](../03-conhecimento-externo/01-rag.md) consome tokens da mesma janela.

## Referências

- [Anthropic: engenharia de contexto efetiva para agentes](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- [Documentação de prompt caching da Anthropic](https://docs.anthropic.com/en/docs/build-with-claude/prompt-caching)
