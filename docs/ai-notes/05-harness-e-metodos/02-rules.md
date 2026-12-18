---
title: "Rules"
description: "Arquivos de instruções fixas do projeto (AGENTS.md, CLAUDE.md, rules) e como escrevê-los bem."
sidebar_label: "📏 Rules"
sidebar_position: 2
tags: [ia, rules, agents-md]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
**Rules** (*regras*) são instruções fixas que o agente lê no início de toda sessão: como rodar o projeto, convenções de código e o que nunca fazer. Ficam em arquivos como `AGENTS.md` e `CLAUDE.md` versionados junto do código.
:::

## Quando usar

- Quando você repete a mesma instrução em toda conversa ("use pnpm", "responda em português").
- Para padronizar o comportamento do agente para o time inteiro.
- Para registrar comandos de build e teste que o agente precisa conhecer.

## Pré-requisitos

- [Harness](./01-harness.md)
- [Contexto](../02-contexto-e-prompts/01-contexto.md): rules ocupam a janela de contexto o tempo todo.

## Conceitos-chave

- **`AGENTS.md`**: formato aberto e tool-agnóstico, lido por vários agentes (Codex, Cursor e outros).
- **`CLAUDE.md`**: equivalente do Claude Code. Dá para fazer ele apenas importar o `AGENTS.md`.
- **Escopo**: há regras do usuário (globais), do projeto e de subpastas; as mais específicas valem para aquele trecho do código.
- **Rule vs skill**: rule vale **sempre**; skill é carregada **só quando a tarefa pede**. Veja [Skills](../04-agentes-e-integracoes/03-skills.md).

## Como fazer

### 1. Crie o arquivo na raiz

Escreva o mínimo que o agente não consegue descobrir sozinho lendo o código.

```markdown title="AGENTS.md"
# Projeto

Site de documentação em Docusaurus, em português.

## Comandos
- Instalar: `npm install`
- Rodar local: `npm start`
- Validar antes de commitar: `npm run build`

## Convenções
- Notas novas seguem `docs/_template.md`.
- Links entre notas são relativos (`./outra-nota.md`).

## Nunca
- Não editar a pasta `build/`.
```

### 2. Faça o CLAUDE.md apontar para o mesmo arquivo

Evita manter duas cópias que divergem.

```markdown title="CLAUDE.md"
@AGENTS.md
```

### 3. Revise quando o agente errar

Se ele ignorou uma convenção, ou a regra está ausente, ou está enterrada. Ajuste e teste de novo.

## Dicas e armadilhas

:::warning Atenção
Arquivo grande demais é ignorado em parte. Mantenha curto (algumas dezenas de linhas) e aponte para docs detalhadas em vez de copiá-las.
:::

- Regra objetiva ganha de regra vaga: "rode `npm test` antes de entregar" funciona; "escreva código bom" não.
- Não coloque segredos nem senhas em regras: o arquivo é versionado.
- Não repita o que o linter já garante; deixe a máquina cobrar o que é mecânico.
- Confirmar nomes e locais exatos de arquivos na documentação de cada ferramenta, pois variam.

## Referências

- [AGENTS.md](https://agents.md)
- [Claude Code: memória e CLAUDE.md](https://code.claude.com/docs/en/memory)
