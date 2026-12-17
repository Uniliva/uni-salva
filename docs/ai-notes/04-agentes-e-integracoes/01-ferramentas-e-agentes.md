---
title: "Ferramentas e agentes"
description: "Tool use e agentes: como o modelo passa de responder a agir."
sidebar_label: "🛠️ Ferramentas e agentes"
sidebar_position: 1
tags: [ia, agentes, tools]
created: 2026-12-02
updated: 2026-12-17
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
- **Subagente**: agente auxiliar que cuida de uma parte da tarefa com seu próprio contexto e devolve só um resumo, o que preserva o contexto do agente principal.
- **Workflow x agente**: num *workflow* o código define o caminho (encadear prompts, rotear, paralelizar); num *agente* o próprio modelo decide os passos. Workflows são mais previsíveis e baratos; agentes servem quando o caminho não é conhecido de antemão.
- **Agent SDK**: bibliotecas (como o Claude Agent SDK) que trazem o loop do agente, ferramentas e gestão de contexto prontos, para você não reescrever do zero.
- **Hooks e permissões**: gatilhos que rodam código antes ou depois de uma tool (validar, bloquear, registrar) e regras do que o agente pode fazer sem perguntar.
- **Arquivos de instrução do projeto**: `AGENTS.md` (padrão aberto, hoje sob a Agentic AI Foundation) e `CLAUDE.md` dizem ao agente de código como construir, testar e seguir as convenções do repositório.
- **A2A** (*Agent2Agent*): protocolo para agentes de fornecedores diferentes se descobrirem e delegarem tarefas entre si. Complementa o [MCP](./02-mcp.md): MCP liga agente a ferramentas, A2A liga agente a agente. É mais novo e menos testado em produção (**confirmar** o estado atual).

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

## Padrões comuns

| Padrão | Ideia | Quando usar |
| ------ | ----- | ----------- |
| Encadeamento | Saída de um prompt vira entrada do próximo | Tarefa dividida em etapas fixas |
| Roteamento | Classifica a entrada e escolhe o fluxo | Tipos de pedido bem diferentes |
| Paralelização | Várias chamadas ao mesmo tempo, depois junta | Etapas independentes ou votação |
| Orquestrador e subagentes | Um agente delega partes a outros | Pesquisa ampla, tarefas grandes |
| Avaliador e otimizador | Um gera, outro critica, repete | Qualidade verificável, como código com testes |

:::tip Dica
Comece pelo mais simples (uma chamada, depois um workflow) e só use um agente completo se o problema exigir. A Anthropic recomenda esse caminho em *Building effective agents*.
:::

## Dicas e armadilhas

- Tools e resultados ocupam o [contexto](../02-contexto-e-prompts/01-contexto.md).
- Dê ao agente só as permissões necessárias e peça confirmação em ações irreversíveis.
- Resultados de ferramentas podem trazer texto malicioso (*prompt injection*); trate como dado, não como ordem.
- Limite o número de passos para evitar loops longos e caros.
- Dê ao agente um jeito de verificar o próprio trabalho (rodar testes, conferir a saída); agentes com verificação erram bem menos.
- Em sistemas com vários agentes, o custo em tokens multiplica; use quando a tarefa realmente se divide.

## Referências

- [Anthropic: Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)
- [Documentação de tool use da Anthropic](https://docs.anthropic.com/en/docs/agents-and-tools/tool-use/overview)
