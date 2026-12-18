---
title: "Spec-driven development"
description: "Desenvolver com agentes começando pela especificação, não pelo código."
sidebar_label: "📝 Spec-driven development"
sidebar_position: 3
tags: [ia, sdd, spec]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
**Spec-driven development** (SDD, *desenvolvimento guiado por especificação*) inverte o "vibe coding": primeiro você escreve e revisa a **spec** (o que e por quê), depois o plano e as tarefas, e só então o agente implementa. A spec é a fonte da verdade; o código é consequência.
:::

## Quando usar

- Funcionalidade média ou grande, em que pedir tudo em um prompt dá resultado imprevisível.
- Quando mais de uma pessoa (ou mais de uma sessão de agente) precisa do mesmo entendimento.
- Quando você quer revisar a *intenção* antes de revisar centenas de linhas de código.

Para mudança pequena (renomear, ajustar texto), é exagero.

## Pré-requisitos

- [Prompts](../02-contexto-e-prompts/02-prompts.md)
- [Harness](./01-harness.md) e [Rules](./02-rules.md)

## Conceitos-chave

- **Spec**: documento do comportamento esperado, com critérios de aceite verificáveis.
- **Plano**: decisões técnicas (stack, estrutura, contratos) para cumprir a spec.
- **Tarefas**: passos pequenos e ordenados, cada um testável.
- **Constitution** (*constituição*): princípios do projeto que valem em toda spec, como padrões de teste e arquitetura.

```mermaid
flowchart LR
    P[Princípios] --> S[Spec]
    S --> PL[Plano]
    PL --> T[Tarefas]
    T --> I[Implementação]
    I -->|divergiu| S
```

## Como fazer

### 1. Escreva a spec sem falar de tecnologia

Descreva o comportamento e os critérios de aceite. Quanto mais verificável, melhor.

```markdown title="specs/exportar-pdf.md"
# Exportar documentação em PDF

## Objetivo
Usuário baixa a nota atual em PDF para ler offline.

## Critérios de aceite
- Botão "Exportar" aparece em toda nota.
- O PDF mantém títulos, tabelas e blocos de código.
- Se a exportação falhar, mostra mensagem clara.

## Fora do escopo
- Exportar várias notas de uma vez.
```

### 2. Peça o plano e revise antes de codar

Aqui você corrige rumo barato: é texto, não código.

### 3. Quebre em tarefas e implemente uma a uma

Cada tarefa termina com teste ou verificação rodando. Se a implementação revelar que a spec estava errada, **atualize a spec**, não só o código.

## Ferramentas

- **Spec Kit** (GitHub): CLI que cria o fluxo constitution, specify, plan, tasks, implement para vários agentes.
- **Kiro** (AWS): IDE com fluxo requisitos, design, tarefas.
- Funciona também só com Markdown e disciplina; as ferramentas organizam, não são obrigatórias.

## Dicas e armadilhas

:::warning Atenção
Spec que ninguém revisa é só burocracia. O ganho vem de você ler e corrigir a spec antes da implementação.
:::

- Spec grande demais vira peso. Prefira várias specs curtas.
- Spec desatualizada é pior que nenhuma: mantenha junto do código e atualize no mesmo PR.
- SDD não substitui testes; os critérios de aceite devem virar testes.

## Referências

- [GitHub Spec Kit](https://github.com/github/spec-kit)
- [Kiro](https://kiro.dev)
