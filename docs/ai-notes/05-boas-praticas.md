---
title: "Boas práticas"
description: "Checklist para usar IA com segurança e qualidade."
sidebar_label: "✅ Boas práticas"
sidebar_position: 5
tags: [ia, boas-praticas]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Checklist rápido que junta o que as outras notas ensinam: qual técnica escolher, como reduzir erros e como evitar riscos.
:::

## Qual técnica escolher

| Necessidade | Use |
| ----------- | --- |
| Resposta melhor ou no formato certo | [Prompt](./02-contexto-e-prompts/02-prompts.md) |
| Conhecimento privado ou atual | [RAG](./03-conhecimento-externo/01-rag.md) ou uma das [alternativas](./03-conhecimento-externo/02-alternativas-ao-rag.md) |
| Agir em sistemas externos | [Ferramentas](./04-agentes-e-integracoes/01-ferramentas-e-agentes.md) via [MCP](./04-agentes-e-integracoes/02-mcp.md) |
| Procedimento repetível | [Skill](./04-agentes-e-integracoes/03-skills.md) |
| Mudar estilo ou comportamento | Ajuste fino (ver [treinamento](./01-fundamentos/02-treinamento.md)) |

```mermaid
flowchart TD
    A[Começar] --> B[Melhorar o prompt]
    B --> C{Falta conhecimento?}
    C -- sim --> D[RAG ou ferramentas]
    C -- não --> E{Tarefa repetida?}
    E -- sim --> F[Skill]
    E -- não --> G[Ok]
    D --> E
```

## Dicas e armadilhas

- Valide a saída antes de usar: alucinação existe.
- Não coloque segredos (senhas, tokens, dados pessoais) em prompts sem saber para onde vão (**confirmar** a política do provedor).
- Mantenha o contexto enxuto: só o relevante.
- Comece simples (prompt) e só adicione RAG, ferramentas e agentes se precisar.
- Dê o mínimo de permissão a ferramentas e servidores MCP; confirme ações destrutivas.
- Meça com exemplos reais antes de confiar em uma configuração.
