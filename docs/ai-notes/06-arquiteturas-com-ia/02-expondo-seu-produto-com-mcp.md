---
title: "Expondo seu produto com MCP"
description: "Como oferecer ferramentas do seu sistema a agentes dos clientes usando servidor MCP, ao lado da API."
sidebar_label: "🔌 Expondo com MCP"
sidebar_position: 2
tags: [ia, arquitetura, mcp]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
Em vez de (ou além de) construir seu próprio chat, você publica um **servidor [MCP](../04-agentes-e-integracoes/02-mcp.md)** com as capacidades do produto. Os clientes conectam o agente que já usam (Claude, ChatGPT, IDEs, agentes próprios) e ele passa a operar o seu sistema.
:::

## Quando usar

- Seus clientes já têm assistentes e querem integrar com o seu produto.
- Você tem uma API boa e quer torná-la utilizável por agentes sem criar um app novo.

## Pré-requisitos

- [MCP](../04-agentes-e-integracoes/02-mcp.md)
- [Segurança de agentes](../08-qualidade-e-seguranca/01-seguranca-de-agentes.md)

## Conceitos-chave

- **Servidor MCP remoto**: serviço HTTP seu que expõe *tools*, *resources* e *prompts*.
- **Cliente MCP**: o agente do cliente, que descobre e chama as tools.
- **OAuth**: o cliente autoriza o agente a agir em nome dele; o servidor recebe um token com escopo.
- **Tool desenhada para agente**: poucas, com nomes claros e resposta enxuta, em vez de espelhar cada endpoint da API.

```mermaid
flowchart LR
    C[Agente do cliente] -->|MCP sobre HTTP| G[Gateway de autenticação]
    G --> M[Servidor MCP]
    M --> A[API interna]
    A --> B[(Dados)]
    M --> L[(Auditoria)]
```

## Como fazer

### 1. Desenhe tools por intenção, não por endpoint

Prefira `buscar_pedidos(cliente, periodo)` a expor 40 endpoints CRUD. Menos tools e descrições claras ajudam o modelo a escolher certo.

```json title="exemplo de definição de tool"
{
  "name": "buscar_pedidos",
  "description": "Lista pedidos do cliente por período. Retorna no máximo 20 itens.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "periodo_dias": { "type": "integer", "description": "Últimos N dias" }
    },
    "required": ["periodo_dias"]
  }
}
```

### 2. Autentique com OAuth e aplique escopos

Cada token só alcança o que o usuário pode. Separe tools de leitura das de escrita, e peça confirmação humana nas destrutivas.

### 3. Limite e audite

Aplique *rate limit* por cliente, limite o tamanho das respostas e registre quem chamou o quê.

### 4. Mantenha a API como fonte da verdade

O servidor MCP é uma casca fina sobre a API existente: a regra de negócio continua num lugar só.

## Dicas e armadilhas

:::warning Atenção
Toda tool de escrita exposta a um agente pode ser acionada por prompt injection vindo de outros dados que o agente leu. Use escopos mínimos e confirmação para ações irreversíveis.
:::

- Resposta enorme estoura o contexto do agente do cliente: pagine e resuma.
- Versione as tools; mudar nome ou parâmetro quebra agentes de clientes.
- Detalhes de autorização e transporte evoluem; **confirmar** na especificação atual do MCP.

## Referências

- [Model Context Protocol](https://modelcontextprotocol.io)
