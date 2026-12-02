---
title: "MCP (Model Context Protocol)"
description: "Protocolo aberto para conectar modelos de IA a ferramentas e fontes de dados."
sidebar_label: "🔌 MCP"
sidebar_position: 2
tags: [ia, mcp]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
O **MCP** (*Model Context Protocol*) é um protocolo aberto, criado pela Anthropic, que padroniza como aplicações de IA se conectam a ferramentas e dados externos. A ideia é "um conector padrão" em vez de uma integração sob medida para cada par app × serviço.
:::

## Quando usar

- Dar ao agente acesso a sistemas reais: arquivos, banco de dados, GitHub, Slack, navegador.
- Reaproveitar o mesmo servidor em vários clientes de IA compatíveis.
- Se a necessidade é só "como fazer uma tarefa", uma [Skill](./03-skills.md) costuma bastar.

## Conceitos-chave

- **Host/Cliente**: o app de IA (por exemplo, Claude Code ou Claude Desktop) que fala MCP.
- **Servidor MCP**: programa que expõe capacidades de um sistema.
- **Tools** (ferramentas): ações que o modelo pode chamar.
- **Resources**: dados que podem ser lidos como contexto.
- **Prompts**: modelos de prompt reutilizáveis oferecidos pelo servidor.
- **Transporte**: o servidor pode rodar local (via *stdio*) ou remoto (via HTTP). Detalhes de transporte mudam entre versões da especificação (**confirmar**).

```mermaid
flowchart LR
    U[Usuário] --> H[App de IA / cliente MCP]
    H <--> L[LLM]
    H <-->|MCP| S1[Servidor GitHub]
    H <-->|MCP| S2[Servidor banco de dados]
    H <-->|MCP| S3[Servidor arquivos]
```

## Como funciona

1. O cliente se conecta ao servidor e descobre as tools disponíveis.
2. As descrições das tools entram no contexto do modelo.
3. O modelo decide chamar uma tool; o cliente executa no servidor e devolve o resultado ao modelo.

## Como fazer

Exemplo com o Claude Code: registrar um servidor MCP local.

```shell title="adicionar um servidor MCP"
# Registra um servidor chamado "meu-servidor" que roda via comando local
claude mcp add meu-servidor -- <comando-do-servidor>
```

:::tip Dica
A sintaxe exata do comando pode variar entre versões; use `claude mcp --help` para confirmar.
:::

## Dicas e armadilhas

- Cada tool descrita ocupa tokens no [contexto](../02-contexto-e-prompts/01-contexto.md). Muitos servidores ligados ao mesmo tempo pesam.
- Só conecte servidores de fontes confiáveis: uma tool pode executar ações reais e o conteúdo que ela devolve pode conter instruções maliciosas (*prompt injection*).
- Dê o mínimo de permissão necessária ao servidor.

## Referências

- [Site oficial do MCP](https://modelcontextprotocol.io)
