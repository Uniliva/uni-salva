---
title: "Usando IA para programar"
description: "Agentes de código como o Claude Code: instruções do projeto, hooks, subagentes e um fluxo de trabalho seguro."
sidebar_label: "👨‍💻 IA para programar"
sidebar_position: 5
tags: [ia, agentes, codigo, claude-code]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Um **agente de código** (como o Claude Code) lê o repositório, edita arquivos e roda comandos para cumprir uma tarefa. Funciona melhor quando o projeto tem instruções claras, um jeito de verificar o resultado (testes) e permissões bem definidas.
:::

## Quando usar

- Implementar ou corrigir algo em um repositório existente, escrever testes, refatorar, investigar bugs.
- Tarefas repetitivas e mecânicas (migrar API, ajustar muitos arquivos, gerar documentação).
- Menos indicado: decisões de arquitetura sem contexto, ou código crítico que você não vai revisar.

## Pré-requisitos

- Entender [ferramentas e agentes](./01-ferramentas-e-agentes.md) e o [contexto](../02-contexto-e-prompts/01-contexto.md).
- Um repositório com git (para reverter) e, de preferência, testes.

## Conceitos-chave

- **Arquivo de instruções do projeto**: `CLAUDE.md` (Claude Code) ou `AGENTS.md` (padrão aberto, lido por vários agentes). Entra no contexto em toda sessão com comandos de build e teste, convenções e armadilhas do repositório.
- **Busca agêntica**: o agente usa grep, glob e leitura de arquivos em vez de um índice vetorial (ver [alternativas ao RAG](../03-conhecimento-externo/02-alternativas-ao-rag.md)).
- **Modo de planejamento**: o agente só lê e propõe um plano; você aprova antes de ele editar.
- **Permissões**: regras do que o agente pode fazer sem perguntar (ler, editar, rodar certos comandos).
- **Hooks**: comandos que rodam em momentos do ciclo do agente (antes ou depois de uma tool, ao terminar). Executados pelo programa, não pelo modelo, então são garantidos.
- **Subagentes**: agentes auxiliares com contexto próprio, bons para pesquisar no código sem encher o contexto principal.
- **Skills e MCP**: [Skills](./03-skills.md) ensinam procedimentos; [MCP](./02-mcp.md) liga o agente a GitHub, banco, navegador.

## Como fazer

### 1. Escrever um bom arquivo de instruções

Mantenha curto: só o que o agente não descobre sozinho lendo o código.

```markdown title="CLAUDE.md"
# Projeto

## Comandos
- Build: `npm run build` (deve passar sem links quebrados)
- Testes: `npm test`

## Convenções
- Documentação em português, seguindo `docs/_guia-de-documentacao.md`.
- Não commitar sem pedir.

## Armadilhas
- Arquivos que começam com `_` não aparecem no site.
```

### 2. Dar um jeito de verificar

Peça sempre que o agente rode build e testes antes de dizer que terminou. Agente que consegue checar o próprio trabalho erra bem menos.

### 3. Travar ações perigosas com um hook

O exemplo abaixo, em `.claude/settings.json`, roda um script antes de qualquer comando Bash; o script pode bloquear (saindo com código 2). O formato exato pode mudar entre versões (**confirmar** na documentação de hooks).

```json title=".claude/settings.json"
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/bloquear-perigosos.sh" }
        ]
      }
    ]
  }
}
```

### 4. Revisar como qualquer código

Leia o diff, rode os testes e abra um *pull request* para revisão humana. O agente acelera a escrita; a responsabilidade pelo código continua sendo sua.

## Comandos úteis

| Comando | O que faz |
| ------- | --------- |
| `claude` | Abre uma sessão interativa no diretório atual |
| `claude -p "<pergunta>"` | Executa uma vez e imprime o resultado (modo não interativo) |
| `claude mcp add ...` | Registra um servidor [MCP](./02-mcp.md) |
| `/init` (dentro da sessão) | Gera um `CLAUDE.md` inicial a partir do repositório |

## Dicas e armadilhas

:::warning Atenção
Evite liberar tudo sem perguntar (modos que pulam permissões) fora de um ambiente isolado, como um container sem segredos. Veja [Segurança de agentes](../08-qualidade-e-seguranca/01-seguranca-de-agentes.md).
:::

- Tarefas pequenas e bem descritas funcionam melhor que "refaça tudo". Divida e peça por etapas.
- Sessão muito longa degrada: comece outra (ou compacte) quando mudar de assunto. Veja [Contexto](../02-contexto-e-prompts/01-contexto.md).
- Dê o motivo das regras no `CLAUDE.md`; modelos seguem melhor o que entendem.
- Código gerado pode ter dependências inventadas (alucinação): confira se o pacote existe e é o certo antes de instalar.
- Não coloque segredos no arquivo de instruções nem em prompts.

## Referências

- [Documentação do Claude Code](https://code.claude.com/docs)
- [Guia de hooks](https://code.claude.com/docs/en/hooks-guide)
- [AGENTS.md](https://agents.md)
