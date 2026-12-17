---
title: "O que é IA e LLM"
description: "O que é um LLM, como ele gera texto e quais são seus limites."
sidebar_label: "🧠 O que é IA e LLM"
sidebar_position: 1
tags: [ia, llm]
created: 2026-12-02
updated: 2026-12-17
---

:::info Resumo
Um *Large Language Model* (**LLM**, modelo de linguagem grande) é uma rede neural treinada em muito texto para prever o próximo *token*. Dessa tarefa simples sai a capacidade de conversar, resumir, traduzir e escrever código.
:::

## Quando usar

- Gerar, resumir, traduzir ou reescrever texto e código.
- Extrair informação de texto livre (classificar, estruturar).
- Não use sozinho quando a resposta precisa ser exata e verificável (cálculos, fatos recentes, dados privados): combine com [ferramentas](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md) ou [RAG](../03-conhecimento-externo/01-rag.md).

## Conceitos-chave

- **IA** (*inteligência artificial*): campo amplo. Machine learning é um subconjunto, e os LLMs são um tipo de modelo de deep learning.
- **Token**: pedaço de texto (palavra, parte de palavra ou símbolo) que o modelo lê e gera. Limites e custos são medidos em tokens.
- **Parâmetros**: os números (pesos) aprendidos no treino. Mais parâmetros costuma dar mais capacidade, mas também mais custo.
- **Inferência**: usar o modelo já treinado para gerar respostas.
- **Temperatura**: controla a aleatoriedade. Baixa dá respostas mais previsíveis, alta dá mais variação. Alguns modelos de raciocínio recentes fixam ou ignoram esse parâmetro (**confirmar** na documentação do modelo).
- **Modelo de raciocínio** (*reasoning model*): gera uma cadeia de pensamento interna (tokens de "pensamento") antes da resposta final. Em geral acerta mais em matemática, código e problemas de vários passos, ao custo de mais tokens e latência. Muitos modelos deixam você ajustar o esforço de raciocínio.
- **Multimodal**: o modelo aceita (e às vezes gera) mais que texto, como imagens, PDFs e áudio.
- **Famílias de modelos**: os provedores vendem tamanhos diferentes da mesma família (por exemplo, um modelo grande e caro para tarefas difíceis, um médio equilibrado e um pequeno e barato para volume). Escolher o tamanho certo é decisão de custo, velocidade e qualidade.

## Como funciona

1. O texto do prompt é quebrado em tokens.
2. O modelo calcula a probabilidade de cada próximo token possível.
3. Um token é escolhido (influenciado pela temperatura) e o processo se repete até terminar.

```mermaid
flowchart LR
    P[Prompt] --> T[Tokens]
    T --> M[Modelo]
    M --> N[Próximo token]
    N -->|repete| M
    N --> R[Resposta]
```

O modelo não consulta a internet nem guarda memória entre chamadas por conta própria: ele só enxerga o que está no [contexto](../02-contexto-e-prompts/01-contexto.md).

## Limites

- **Alucinação**: o modelo pode inventar fatos, citações ou APIs com tom confiante, porque otimiza texto plausível, não verdade.
- **Corte de conhecimento** (*knowledge cutoff*): não sabe o que aconteceu depois dos dados de treino.
- **Janela de contexto finita**: só lê até um limite de tokens por vez.
- **Não determinístico**: a mesma pergunta pode gerar respostas diferentes.

:::warning Atenção
Sempre valide o que o modelo afirma quando houver consequência: rode o código, confira a fonte, revise números.
:::

## Dicas e armadilhas

- Tamanho do modelo e preço variam por fornecedor e mudam com frequência (**confirmar** na página do provedor).
- Em dez/2026, a família Claude 5.5 (Opus, Sonnet e Haiku) é a mais recente da Anthropic; Opus e Sonnet 5.5 documentam janela de 1 milhão de tokens e até 128 mil tokens de saída. Anote o nome do modelo no código como configuração, porque ele muda a cada poucos meses.
- Comece pelo modelo menor que resolve a tarefa e suba só se a qualidade não bastar.

## Referências

- [Documentação da Anthropic](https://docs.anthropic.com)
- [Visão geral dos modelos Claude](https://platform.claude.com/docs/en/models/overview)
- [Artigo "Attention Is All You Need"](https://arxiv.org/abs/1706.03762) (origem da arquitetura Transformer)
