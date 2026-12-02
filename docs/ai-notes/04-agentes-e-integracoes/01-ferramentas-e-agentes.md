---
title: "Ferramentas e agentes"
description: "Tool use e agentes: como o modelo passa de responder a agir."
sidebar_label: "🛠️ Ferramentas e agentes"
sidebar_position: 1
tags: [ia, agentes, tools]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
**Tool use** (chamada de ferramentas) deixa o modelo pedir a execução de funções (buscar, calcular, ler arquivo). Um **agente** é um programa que repete esse ciclo: decide, chama ferramenta, lê o resultado e decide de novo, até concluir a tarefa.
:::

## Quando usar

- A resposta depende de dados atuais ou de ações reais (consultar API, rodar código, editar arquivo).
- Tarefas de vários passos em que o próximo passo depende do resultado do anterior.

## Conceitos-chave

- **Tool**: função descrita ao modelo (nome, descrição, parâmetros).
- **Tool call**: o modelo devolve o pedido de chamada; **quem executa é a aplicação**, não o modelo.
- **Loop do agente**: modelo, ferramenta, resultado, modelo, até terminar.
- **Subagente**: agente auxiliar que cuida de uma parte da tarefa com seu próprio contexto.

```mermaid
flowchart LR
    U[Tarefa] --> M[Modelo]
    M -->|pede tool| A[Aplicação executa]
    A -->|resultado| M
    M -->|pronto| R[Resposta final]
```

## Como funciona

1. A aplicação envia a pergunta e a lista de tools ao modelo.
2. O modelo responde com uma chamada de tool e os argumentos.
3. A aplicação executa, devolve o resultado, e o modelo continua.

Para padronizar como ferramentas são expostas, veja o [MCP](./02-mcp.md).

## Dicas e armadilhas

- Tools e resultados ocupam o [contexto](../02-contexto-e-prompts/01-contexto.md).
- Dê ao agente só as permissões necessárias e peça confirmação em ações irreversíveis.
- Resultados de ferramentas podem trazer texto malicioso (*prompt injection*); trate como dado, não como ordem.
- Limite o número de passos para evitar loops longos e caros.

## Referências

- [Documentação de tool use da Anthropic](https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/overview)
