---
title: "Hermes Agent"
description: "Agente open source da Nous Research que cria skills e guarda memória a partir do uso."
sidebar_label: "🪽 Hermes Agent"
sidebar_position: 1
tags: [ia, agentes, hermes]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
**Hermes Agent** é um agente open source da Nous Research que se diz "auto-aprimorável": depois de tarefas complexas ele salva o que aprendeu como **skills** e **memória** em arquivos, e reutiliza isso nas próximas sessões. O modelo em si **não** é retreinado.
:::

## Quando usar

- Quer um agente pessoal que acumule procedimentos e preferências ao longo do tempo.
- Quer entender na prática o ciclo "executar, refletir, salvar como skill".

## Pré-requisitos

- [Skills](../04-agentes-e-integracoes/03-skills.md)
- [Contexto](../02-contexto-e-prompts/01-contexto.md) (memória e janela)

## Conceitos-chave

- **Skills criadas pelo agente**: após resolver algo complexo, ele escreve um `SKILL.md` e refina nas vezes seguintes. O formato segue o padrão aberto de skills.
- **Memória em Markdown**: preferências, perfil e fatos aprendidos entram no prompt de sistema no início da sessão.
- **Busca entre sessões**: histórico indexado para recuperar conversas antigas, com resumo feito por LLM.
- **Aprendizado no nível do agente**: melhora memória e procedimentos, não os pesos do modelo.

```mermaid
flowchart LR
    T[Tarefa] --> E[Executa]
    E --> R[Revisa o que aprendeu]
    R --> S[Salva skill ou memória]
    S --> T
```

## Como fazer

Instalação e comandos mudam rápido; siga o guia oficial. O fluxo geral:

1. Instale e configure o provedor de modelo.
2. Use no dia a dia e deixe ele propor skills e memórias.
3. Revise o que foi salvo, de preferência exigindo aprovação antes de gravar memória (**confirmar** a opção atual na documentação).

## Dicas e armadilhas

:::warning Atenção
Memória e skills geradas sozinhas podem guardar erro ou informação sensível. Revise periodicamente os arquivos.
:::

- Detalhes como "a cada N turnos ele revisa a conversa" vêm de guias de terceiros; **confirmar** no repositório oficial.
- Compare com o [OpenClaw](./02-openclaw.md): lá o foco é estar presente nos seus apps de mensagem.

## Referências

- [Documentação do Hermes Agent](https://hermes-agent.nousresearch.com/docs)
- [Hermes Agent no PyPI](https://pypi.org/project/hermes-agent)
