---
title: "Harness"
description: "O que é o harness de um agente: tudo ao redor do modelo que o faz funcionar de verdade."
sidebar_label: "🧰 Harness"
sidebar_position: 1
tags: [ia, agentes, harness]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
**Harness** (*arnês*, em inglês) é tudo que envolve o modelo para ele virar um agente útil: o loop, as ferramentas, o contexto, as permissões, a memória e as regras. A fórmula que ajuda a lembrar: **agente = modelo + harness**.
:::

## Quando usar

- Para entender por que o mesmo modelo rende bem em uma ferramenta e mal em outra.
- Ao montar um repositório para que agentes (Claude Code, Codex, Cursor) trabalhem com menos erro.
- Ao decidir onde corrigir um problema: no prompt, em uma regra, em uma ferramenta ou no próprio modelo.

## Pré-requisitos

- [Ferramentas e agentes](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md)
- [Contexto](../02-contexto-e-prompts/01-contexto.md)

## Conceitos-chave

- **Modelo**: só prevê texto. Sozinho não lê arquivo, não roda comando nem lembra de ontem.
- **Harness**: o código e a configuração que dão ao modelo mãos, olhos e limites.
- **Guides** (*guias*): o que orienta o agente **antes** de agir, como regras, specs e skills.
- **Sensors** (*sensores*): o que verifica **depois** de agir, como testes, linters, build e revisão.

Peças típicas de um harness:

| Peça | Para que serve |
| ---- | -------------- |
| Loop do agente | Decide, chama ferramenta, lê resultado, repete |
| Ferramentas e [MCP](../04-agentes-e-integracoes/02-mcp.md) | Ler, editar, executar, consultar sistemas |
| Gestão de contexto | O que entra na janela, quando resumir ou limpar |
| [Rules](./02-rules.md) | Instruções fixas do projeto |
| [Skills](../04-agentes-e-integracoes/03-skills.md) | Procedimentos carregados sob demanda |
| Permissões e sandbox | O que o agente pode fazer sem perguntar |
| Hooks | Scripts que rodam em eventos (ex.: antes de salvar, rodar o formatador) |
| Subagentes | Delegar partes da tarefa com contexto próprio |
| Memória | Fatos que sobrevivem entre sessões |

```mermaid
flowchart LR
    G[Guides: rules, specs, skills] --> A[Agente = modelo + harness]
    A --> S[Sensors: testes, lint, build]
    S -->|falhou| A
    S -->|passou| R[Entrega]
```

## Como fazer

### 1. Dê um mapa curto do projeto

Um arquivo de instruções pequeno, que aponta para o resto, vale mais que um manual gigante. Veja [Rules](./02-rules.md).

### 2. Coloque verificações automáticas

O agente erra menos quando consegue descobrir sozinho que errou. Deixe comandos claros de teste, lint e build.

```shell title="verificação que o agente roda sozinho"
# Se algum passo falhar, o agente lê a saída e corrige antes de entregar
npm run lint && npm test && npm run build
```

### 3. Limite o que ele pode fazer

Comece com permissões estreitas (só leitura, comandos allowlist) e abra aos poucos. Veja [Boas práticas](../08-qualidade-e-seguranca/03-boas-praticas.md).

### 4. Ajuste o harness quando o agente errar

Errou duas vezes do mesmo jeito? Em vez de repetir o pedido, transforme a correção em regra, teste ou hook. Assim o erro não volta.

:::tip Dica
Pense assim: o erro é um sinal de que falta algo no harness, não só de que o modelo é ruim.
:::

## Dicas e armadilhas

- "Harmers" e "Harness" aparecem às vezes escritos errado; o termo correto é *harness* (*harness engineering* é a prática de projetar essa estrutura).
- Mais regras não é melhor: harness inchado gasta contexto e o agente passa a ignorar parte das instruções.
- Ferramentas diferentes têm harnesses diferentes. Por isso o mesmo modelo se comporta diferente no terminal, na IDE e em um app.

## Referências

- [Claude Code: documentação](https://code.claude.com/docs)
- [Guia de harness de repositórios (Adobe)](https://opensource.adobe.com/ai-repo-harness-guide/02-What-a-Harness-Is/)
