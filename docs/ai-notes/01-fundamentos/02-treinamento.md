---
title: "Como o modelo é treinado"
description: "Pré-treino, ajuste fino e RLHF: as etapas que dão forma a um LLM."
sidebar_label: "🏋️ Treinamento"
sidebar_position: 2
tags: [ia, llm, treinamento]
created: 2026-12-02
updated: 2026-12-17
---

:::info Resumo
Um LLM passa por etapas: **pré-treino** (aprende a língua e muito conhecimento), **ajuste fino** (aprende a seguir instruções) e **RLHF** (alinha o comportamento ao que pessoas preferem).
:::

## Quando usar

- Entender por que o modelo sabe certas coisas e não outras (corte de conhecimento).
- Decidir entre treinar/ajustar um modelo, usar [RAG](../03-conhecimento-externo/01-rag.md) ou só melhorar o [prompt](../02-contexto-e-prompts/02-prompts.md).

## Conceitos-chave

- **Pré-treino** (*pre-training*): o modelo aprende a prever o próximo token em enormes volumes de texto. É a etapa mais cara e gera o "modelo base".
- **Ajuste fino** (*fine-tuning*): treino adicional, em dados menores e específicos, para uma tarefa ou estilo (por exemplo, seguir instruções).
- **RLHF** (*Reinforcement Learning from Human Feedback*): pessoas comparam respostas e o modelo é ajustado para preferir as melhores. Alinha o comportamento (útil, seguro).
- **RLAIF e IA constitucional** (*Constitutional AI*): parte do feedback vem de outro modelo guiado por princípios escritos, em vez de só de pessoas.
- **Aprendizado por reforço com recompensa verificável** (*RLVR*): o modelo é treinado em tarefas em que dá para checar a resposta automaticamente (testes de código, contas), o que ajudou a criar os modelos de raciocínio (**confirmar** os detalhes por provedor, pois muitos não são públicos).
- **Destilação** (*distillation*): treinar um modelo menor para imitar um maior, ganhando velocidade e custo.

```mermaid
flowchart LR
    D[Texto em larga escala] --> P[Pré-treino]
    P --> F[Ajuste fino]
    F --> R[RLHF]
    R --> M[Modelo final]
    M --> I[Inferência]
```

## Dicas e armadilhas

- O conhecimento vem do treino: o que não estava nos dados (ou veio depois) o modelo não sabe. Para isso, use [RAG](../03-conhecimento-externo/01-rag.md) ou [ferramentas](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md).
- Fine-tuning muda *comportamento e estilo*; para injetar *conhecimento* atualizável, RAG costuma ser mais simples.
- Alinhamento reduz, mas não elimina, respostas erradas ou inadequadas.
- Detalhes das etapas variam por fornecedor e muitos não são públicos (**confirmar**).

## Referências

- [Artigo InstructGPT (RLHF)](https://arxiv.org/abs/2203.02155)
