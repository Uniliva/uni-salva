---
title: "Gateway de LLM"
description: "Camada central entre aplicações e provedores de modelo: roteamento, limites, cache, custo e proteções."
sidebar_label: "🚪 Gateway de LLM"
sidebar_position: 3
tags: [ia, arquitetura, gateway]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
Um **gateway de LLM** é um proxy entre suas aplicações e os provedores de modelo. Ele concentra chaves, roteamento, *fallback*, cache, limites, controle de custo e logs, para que cada time não reinvente isso.
:::

## Quando usar

- Vários times ou produtos usam modelos e você precisa controlar custo e segurança.
- Quer trocar de modelo ou provedor sem mexer em cada aplicação.

## Pré-requisitos

- [Contexto](../02-contexto-e-prompts/01-contexto.md) (cache de prompt)
- [Avaliação e observabilidade](../08-qualidade-e-seguranca/02-avaliacao-e-observabilidade.md)

## Conceitos-chave

- **Roteamento**: escolher modelo por tarefa (pequeno e barato para classificar, grande para raciocinar).
- **Fallback**: se o provedor falha ou limita, tenta outro.
- **Cache**: de respostas idênticas e de prefixos de prompt.
- **Guardrails centrais**: remover dados pessoais, bloquear conteúdo e aplicar políticas.

```mermaid
flowchart LR
    A1[App A] --> G[Gateway]
    A2[App B] --> G
    G --> P1[Provedor 1]
    G --> P2[Provedor 2]
    G --> P3[Modelo local]
    G --> L[(Custo e traces)]
```

## Como fazer

### 1. Padronize a interface

Exponha uma API única (muitos gateways imitam o formato de chat mais comum) e traduza para cada provedor.

### 2. Defina política por aplicação

```yaml title="politica-gateway.yaml"
apps:
  suporte:
    modelo_padrao: <modelo-medio>
    fallback: [<modelo-alternativo>]
    limite_tokens_dia: 2000000   # corta antes de estourar o orçamento
    mascarar_pii: true
```

### 3. Meça

Custo por app, latência e taxa de erro. Sem medir, não dá para otimizar.

## Dicas e armadilhas

- O gateway vira ponto único de falha: rode redundante e com *timeouts*.
- Fallback entre modelos muda o comportamento; teste a qualidade com [evals](../08-qualidade-e-seguranca/02-avaliacao-e-observabilidade.md).
- Não registre prompts com dados sensíveis sem política de retenção.

## Referências

- [LiteLLM](https://github.com/BerriAI/litellm), exemplo de gateway open source
