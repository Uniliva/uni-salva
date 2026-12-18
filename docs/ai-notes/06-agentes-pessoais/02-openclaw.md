---
title: "OpenClaw"
description: "Assistente pessoal open source que roda na sua máquina e conversa pelos seus apps de mensagem."
sidebar_label: "🦞 OpenClaw"
sidebar_position: 2
tags: [ia, agentes, openclaw]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
**OpenClaw** é um assistente pessoal open source (licença MIT) que roda no seu hardware. Um processo central, o **Gateway**, liga seus apps de mensagem (WhatsApp, Telegram, Slack, Discord e outros) a um agente sempre disponível, com skills instaláveis.
:::

## Quando usar

- Quer falar com seu agente pelo mesmo app que já usa no dia a dia.
- Quer controlar onde os dados ficam (auto-hospedado).

## Pré-requisitos

- [Ferramentas e agentes](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md)
- [Skills](../04-agentes-e-integracoes/03-skills.md)

## Conceitos-chave

- **Gateway**: plano de controle que recebe mensagens dos canais e aciona o agente.
- **Canais**: integrações com apps de mensagem.
- **Skills e ClawHub**: skills instaláveis por linha de comando, com registro público da comunidade.
- **Workspace**: pasta com arquivos de contexto e memória do assistente.

```mermaid
flowchart LR
    C[WhatsApp / Telegram / Slack] --> G[Gateway]
    G --> A[Agente + skills]
    A --> F[Ferramentas e arquivos locais]
```

## Como fazer

Use o assistente de onboarding do projeto, que guia gateway, workspace, canais e skills. Comandos exatos mudam; **confirmar** na documentação oficial.

## Dicas e armadilhas

:::danger Segurança
Um agente com acesso a mensagens, arquivos e comandos é alvo valioso. Skills de registro público podem ser maliciosas: leia antes de instalar, rode com permissões mínimas e não exponha o Gateway à internet sem autenticação.
:::

- Números de popularidade (estrelas, quantidade de skills) vêm de fontes de terceiros e envelhecem rápido.
- Projeto jovem (lançado em 2026): espere mudanças de nome e de interface.

## Referências

- [Repositório oficial](https://github.com/openclaw/openclaw)
- [Documentação](https://docs.openclaw.ai)
