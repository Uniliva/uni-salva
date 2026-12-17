---
title: "MCP (Model Context Protocol)"
description: "Protocolo aberto para conectar modelos de IA a ferramentas e fontes de dados."
sidebar_label: "🔌 MCP"
sidebar_position: 2
tags: [ia, mcp]
created: 2026-12-02
updated: 2026-12-17
---

:::info Resumo
O **MCP** (*Model Context Protocol*) é um protocolo aberto, criado pela Anthropic e hoje mantido pela Agentic AI Foundation (Linux Foundation), que padroniza como aplicações de IA se conectam a ferramentas e dados externos. A ideia é "um conector padrão" em vez de uma integração sob medida para cada par app × serviço.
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
- **Transporte**: o servidor pode rodar local (via *stdio*) ou remoto (via *Streamable HTTP*). O transporte antigo HTTP+SSE está marcado como obsoleto.
- **Autorização**: servidores remotos usam OAuth; a revisão de 2026 acrescentou validação do parâmetro `iss` contra ataques de mistura de servidores de autorização.
- **Versões da especificação**: as revisões são datadas. A estável mais recente que encontrei é a **2026-07-28**, que tornou o núcleo *stateless* (versão, identidade do cliente e capacidades viajam em cada requisição, com `server/discover` para descobrir capacidades) e marcou Roots, Sampling e Logging como obsoletos. Há um calendário de revisões em março e setembro. **Confirmar** a versão atual no site oficial.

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

```shell title="adicionar um servidor MCP local"
# Registra um servidor chamado "meu-servidor" que roda via comando local (stdio)
claude mcp add meu-servidor -- <comando-do-servidor>
```

Para um servidor remoto, informe o transporte HTTP e a URL:

```shell title="adicionar um servidor MCP remoto"
# Registra um servidor remoto (Streamable HTTP); o login OAuth, se houver, é feito pelo cliente
claude mcp add --transport http <nome> <url-do-servidor>
```

:::tip Dica
A sintaxe exata do comando pode variar entre versões; use `claude mcp --help` para confirmar.
:::

## Dicas e armadilhas

- Cada tool descrita ocupa tokens no [contexto](../02-contexto-e-prompts/01-contexto.md). Muitos servidores ligados ao mesmo tempo pesam.
- Só conecte servidores de fontes confiáveis: uma tool pode executar ações reais e o conteúdo que ela devolve pode conter instruções maliciosas (*prompt injection*).
- Dê o mínimo de permissão necessária ao servidor.
- Se um servidor expõe dezenas de tools, prefira clientes que carregam as definições sob demanda (busca de tools) ou use só os servidores que a tarefa pede.
- Servidor MCP não é a única forma: para uma tarefa pontual, um script ou a CLI já instalada (como `gh`) pode ser mais simples e gastar menos contexto.
- Versões novas da especificação trazem mudanças incompatíveis; ao escrever um servidor, use o SDK oficial e atualize-o.

## Referências

- [Site oficial do MCP](https://modelcontextprotocol.io)
- [Changelog da revisão 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
