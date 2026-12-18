---
title: "Boas práticas"
description: "Checklist para usar IA com segurança e qualidade."
sidebar_label: "✅ Boas práticas"
sidebar_position: 7
tags: [ia, boas-praticas]
created: 2026-12-02
updated: 2026-12-17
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

## Avaliação (*evals*)

Detalhes em [Avaliação e observabilidade](./06-avaliacao-e-observabilidade.md).

- Monte um conjunto pequeno de casos reais (entrada e resposta esperada ou critério) e rode a cada mudança de prompt, modelo ou ferramenta. Sem isso, "melhorou" é só impressão.
- Prefira checagens automáticas quando der (teste passa, JSON válido, fonte citada). Para respostas abertas, use um modelo como juiz (*LLM-as-judge*) com critérios claros e confira por amostragem humana.
- Reavalie ao trocar de versão do modelo: o comportamento muda mesmo com o mesmo prompt.

## Segurança

Detalhes em [Segurança de agentes](./04-agentes-e-integracoes/05-seguranca-de-agentes.md).

- **Prompt injection**: texto em páginas, e-mails, arquivos e resultados de tools pode trazer instruções maliciosas. Trate tudo que o agente lê como dado, nunca como ordem.
- Combinação perigosa: acesso a dados privados, leitura de conteúdo não confiável e capacidade de enviar dados para fora. Evite juntar as três no mesmo agente sem confirmação humana.
- Rode agentes em ambiente isolado (container, conta com poucos privilégios) e peça aprovação para ações irreversíveis (apagar, pagar, enviar, publicar).
- Registre o que o agente fez (logs) para poder auditar.

## Custo e latência

- Use o menor modelo que atende, cache de prompt para prefixos repetidos e processamento em lote (*batch*) para trabalho que não precisa de resposta imediata (**confirmar** descontos por provedor).
- Raciocínio e agentes gastam muitos tokens; defina limites de passos e de orçamento.
