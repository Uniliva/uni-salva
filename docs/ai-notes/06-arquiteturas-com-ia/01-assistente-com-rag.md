---
title: "Assistente com RAG e ferramentas"
description: "Arquitetura base de um assistente corporativo: orquestrador, busca em documentos e chamada de ferramentas."
sidebar_label: "💬 Assistente com RAG"
sidebar_position: 1
tags: [ia, arquitetura, rag]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
O desenho mais comum de produto com IA: o usuário conversa com um **orquestrador** que, a cada pergunta, decide entre buscar em documentos ([RAG](../03-conhecimento-externo/01-rag.md)), chamar uma ferramenta (API, banco) ou responder direto.
:::

## Quando usar

- Chatbot de suporte, assistente interno, "pergunte à documentação".
- Quando a resposta depende de dados da empresa e de ações (consultar pedido, abrir chamado).

## Pré-requisitos

- [Ferramentas e agentes](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md)
- [Embeddings e busca](../03-conhecimento-externo/03-embeddings-e-busca.md)

## Conceitos-chave

- **Orquestrador**: serviço que monta o prompt, chama o modelo e executa as tools.
- **Camada de conhecimento**: índice vetorial e/ou busca textual com os documentos.
- **Camada de ações**: ferramentas que falam com sistemas internos, sempre com a permissão do usuário logado.
- **Guardrails** (*proteções*): validação de entrada e saída, antes e depois do modelo.

```mermaid
flowchart LR
    U[Usuário] --> API[API do chat]
    API --> O[Orquestrador]
    O --> M[LLM]
    O --> R[Busca RAG]
    O --> T[Ferramentas]
    R --> D[(Documentos)]
    T --> S[Sistemas internos]
    O --> L[(Logs e traces)]
```

## Como fazer

### 1. Separe as camadas

Mantenha a regra de negócio nos sistemas existentes; o modelo só decide **qual** ferramenta chamar. Quem executa e autoriza é o seu código.

### 2. Propague a identidade do usuário

```text title="regra de ouro"
Toda tool call roda com as permissões do usuário que perguntou,
nunca com uma conta de serviço onipotente.
```

### 3. Registre tudo

Guarde pergunta, trechos recuperados, tool calls e resposta. Sem isso não dá para depurar nem [avaliar](../08-qualidade-e-seguranca/02-avaliacao-e-observabilidade.md).

## Dicas e armadilhas

:::warning Atenção
Documento recuperado também é entrada não confiável: pode conter instruções maliciosas. Veja [Segurança de agentes](../08-qualidade-e-seguranca/01-seguranca-de-agentes.md).
:::

- Filtre a busca por permissão **antes** de enviar trechos ao modelo, senão ele pode vazar o que o usuário não podia ver.
- Comece com RAG simples; só adicione agentes quando a pergunta exigir vários passos.

## Referências

- [Building effective agents (Anthropic)](https://www.anthropic.com/engineering/building-effective-agents)
