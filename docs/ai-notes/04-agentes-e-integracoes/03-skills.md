---
title: "Skills"
description: "Pacotes de instruções que o agente carrega sob demanda para tarefas específicas."
sidebar_label: "🎯 Skills"
sidebar_position: 3
tags: [ia, skills]
created: 2026-12-02
updated: 2026-12-17
---

:::info Resumo
Uma **Skill** (formato aberto, documentado em [agentskills.io](https://agentskills.io/specification)) é uma pasta com instruções (e, opcionalmente, scripts e arquivos de apoio) que ensina o agente a executar um tipo de tarefa. O agente só carrega o conteúdo completo quando a tarefa pede, poupando contexto.
:::

## Quando usar

- Tarefas repetidas com um jeito certo de fazer (revisar PR, gerar relatório, seguir um padrão de documentação).
- Quando você quer conhecimento de procedimento, não acesso a um sistema (para isso, veja [MCP](./02-mcp.md)).

## Conceitos-chave

- **SKILL.md**: arquivo principal, com um frontmatter (nome e descrição) e as instruções em Markdown.
- **Descrição**: é o que o agente lê primeiro para decidir se a skill se aplica. Escreva dizendo *quando* usar.
- **Campos do frontmatter**: `name` (minúsculas, números e hífens) e `description` são obrigatórios no padrão aberto; `license`, `compatibility`, `metadata` e `allowed-tools` são opcionais. Produtos como o Claude Code aceitam campos extras (**confirmar** a lista na documentação do produto).
- **Divulgação progressiva** (*progressive disclosure*): só o nome e a descrição ficam sempre visíveis; o corpo e os arquivos extras são lidos quando necessário.

```mermaid
flowchart LR
    A[Agente inicia] --> N[Lê nome e descrição das skills]
    N --> T{Tarefa combina?}
    T -- sim --> C[Carrega SKILL.md e arquivos]
    T -- não --> X[Ignora]
    C --> E[Executa seguindo as instruções]
```

## Como fazer

```text title="estrutura mínima"
minha-skill/
├── SKILL.md        # instruções + frontmatter
└── scripts/        # opcional: scripts de apoio
```

```markdown title="SKILL.md"
---
name: revisar-nota
description: Revisa notas de documentação seguindo o guia do projeto. Use ao criar ou editar notas em docs/.
---

# Passos
1. Confira o frontmatter.
2. Valide as seções na ordem do guia.
```

:::tip Dica
O local de instalação e os campos aceitos no frontmatter dependem do produto (Claude Code, Claude.ai, API). **Confirmar** na documentação do produto que você usa.
:::

## Dicas e armadilhas

- Skill vs MCP: skill é "como fazer", MCP é "com o que fazer".
- Uma descrição vaga faz a skill nunca ser acionada; uma ampla demais faz ser acionada à toa.
- Skill é diferente de instrução fixa (`CLAUDE.md`/`AGENTS.md`): o arquivo fixo entra sempre no contexto, a skill só quando a descrição combina com a tarefa.
- Por ser um formato aberto, a mesma skill pode funcionar em mais de um agente, mas teste em cada um.
- Se um script da skill roda código, revise-o como qualquer código antes de confiar.

## Referências

- [Documentação de Agent Skills](https://docs.anthropic.com/en/docs/agents-and-tools/agent-skills/overview) (**confirmar** o link, a documentação é reorganizada com frequência)
