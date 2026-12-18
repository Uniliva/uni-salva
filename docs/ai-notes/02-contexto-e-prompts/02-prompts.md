---
title: "Prompts"
description: "Como escrever instruções claras para o modelo."
sidebar_label: "✍️ Prompts"
sidebar_position: 2
tags: [ia, prompt]
created: 2026-12-02
updated: 2026-12-17
---

:::info Resumo
O **prompt** é a instrução enviada ao modelo. Quanto mais claro o objetivo, o formato e os exemplos, melhor e mais previsível a resposta.
:::

## Quando usar

- Sempre: é a primeira alavanca para melhorar resultados, antes de pensar em RAG ou fine-tuning.

## Conceitos-chave

- **System prompt**: instruções fixas de papel e regras, definidas por quem constrói a aplicação.
- **Prompt do usuário**: a tarefa do momento.
- **Few-shot**: incluir poucos exemplos de entrada e saída esperada.
- **Zero-shot**: pedir sem exemplos.
- **Saída estruturada** (*structured outputs*): pedir um formato (por exemplo, JSON) para facilitar o uso por código. Várias APIs permitem passar um *schema* e garantem que a resposta o siga, o que é mais confiável que só pedir no texto.
- **Tags XML**: separar partes do prompt com tags (`<documento>`, `<instrucoes>`) ajuda o modelo a não misturar instruções e dados.
- **Esforço de raciocínio**: em modelos de raciocínio, em vez de pedir "pense passo a passo" no texto, use o parâmetro de raciocínio (*extended thinking* ou esforço) da API (**confirmar** o nome por modelo).

## Como fazer

```text title="estrutura de um bom prompt"
Papel: você é um revisor de documentação técnica.
Tarefa: revise o texto abaixo e liste problemas.
Regras: seja objetivo; no máximo 5 itens.
Formato: lista com marcadores.
Texto: <cole o texto aqui>
```

## Dicas e armadilhas

- Diga o que fazer, o formato e o público; evite pedidos vagos.
- Dê exemplos quando o formato importa.
- Para raciocínio mais longo, peça para pensar por etapas antes da resposta final (o ganho depende do modelo, **confirmar**).
- Peça para usar só o contexto fornecido quando quiser reduzir alucinação.
- Itere: teste, olhe o erro, ajuste o prompt.
- Modelos novos seguem instruções de forma mais literal: prompts antigos cheios de CAIXA ALTA e "NUNCA" podem exagerar. Explique o *porquê* da regra em vez de gritar.
- Guarde um conjunto de casos de teste (as entradas que já deram problema) e rode a cada mudança no prompt; veja [Boas práticas](../08-qualidade-e-seguranca/03-boas-praticas.md).
- Trate o prompt como código: versione e revise.

## Referências

- [Guia de prompt engineering da Anthropic](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview)
