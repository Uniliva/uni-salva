---
title: "Second brain"
description: "Segundo cérebro: base de conhecimento pessoal em Markdown que você e um agente consultam."
sidebar_label: "🧠 Second brain"
sidebar_position: 3
tags: [ia, second-brain, memoria]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
**Second brain** (*segundo cérebro*) é uma base pessoal de notas onde você guarda o que aprende e decide, para não depender da memória. Com IA, ela vira também a **memória de longo prazo do agente**: ele lê suas notas para ter contexto e ajuda a organizá-las.
:::

## Quando usar

- Você estuda muita coisa e quer reencontrar depois (como este próprio site de notas).
- Quer que o agente conheça suas preferências, projetos e decisões sem você repetir tudo.

## Pré-requisitos

- [RAG](../03-conhecimento-externo/01-rag.md) e [Alternativas ao RAG](../03-conhecimento-externo/02-alternativas-ao-rag.md)
- [Rules](../05-harness-e-metodos/02-rules.md)

## Conceitos-chave

- **Captura**: anotar rápido, sem organizar na hora.
- **Organização**: pastas e links entre notas; um método comum é o **PARA** (Projetos, Áreas, Recursos, Arquivo).
- **Arquivos simples**: Markdown em pasta versionada com git. Qualquer agente lê, sem formato proprietário.
- **Acesso do agente**: ele abre os arquivos direto (busca agêntica) ou usa RAG quando a base cresce.

```mermaid
flowchart LR
    C[Captura] --> O[Organização]
    O --> B[(Notas em Markdown)]
    B --> A[Agente consulta]
    A -->|propõe notas e links| B
```

## Como fazer

### 1. Monte a estrutura mínima

```text title="estrutura"
cerebro/
  AGENTS.md        # explica ao agente como a base é organizada
  inbox/           # captura rápida
  projetos/
  areas/
  recursos/
  arquivo/
```

### 2. Explique a base ao agente

```markdown title="AGENTS.md"
# Meu segundo cérebro
- `inbox/` é bruto: sugira onde cada nota deve morar.
- Ao criar nota, adicione links para notas relacionadas.
- Nunca apague nota; mova para `arquivo/`.
```

### 3. Rotina de revisão

Peça ao agente, por exemplo semanalmente, para organizar o `inbox/`, achar notas duplicadas e sugerir links. Você aprova.

## Dicas e armadilhas

:::warning Atenção
Não deixe segredos, senhas ou dados de terceiros na base se o agente ou o repositório puderem sair da sua máquina.
:::

- Base sem revisão apodrece; notas velhas confundem o agente. Registre a data de atualização.
- Comece simples: pasta de Markdown e um `AGENTS.md` já resolvem a maior parte.
- Agentes como [Hermes](./01-hermes.md) automatizam parte da memória, mas você segue como curador.

## Referências

- [Building a Second Brain (Tiago Forte)](https://www.buildingasecondbrain.com)
