---
title: "Pipeline assíncrono de IA"
description: "Processar documentos e eventos com LLM em fila: lotes, retentativas, idempotência e revisão humana."
sidebar_label: "⚙️ Pipeline assíncrono"
sidebar_position: 5
tags: [ia, arquitetura, mensageria]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
Nem toda IA é chat. Para classificar, extrair e resumir em volume (faturas, tickets, contratos), use um **pipeline assíncrono**: eventos entram numa fila, workers chamam o modelo com [saída estruturada](../02-contexto-e-prompts/03-saida-estruturada-e-multimodal.md) e o resultado segue para o sistema, com revisão humana quando a confiança é baixa.
:::

## Quando usar

- Alto volume e sem necessidade de resposta imediata.
- Tarefas de extração e classificação com saída em JSON.
- Quer usar APIs em lote (*batch*), geralmente mais baratas.

## Pré-requisitos

- [Saída estruturada](../02-contexto-e-prompts/03-saida-estruturada-e-multimodal.md)
- Noções de fila e mensageria (veja a seção de mensageria em Developer Notes).

## Conceitos-chave

- **Idempotência**: processar a mesma mensagem duas vezes não pode duplicar o efeito.
- **Dead-letter queue** (*fila de mortos*): destino das mensagens que falharam várias vezes.
- **Human in the loop**: pessoa revisa os casos de baixa confiança.
- **Validação de schema**: rejeitar saída fora do formato antes de gravar.

```mermaid
flowchart LR
    E[Evento ou arquivo] --> Q[Fila]
    Q --> W[Worker]
    W --> M[LLM com schema]
    M --> V{Válido e confiante?}
    V -->|sim| S[(Sistema destino)]
    V -->|não| H[Revisão humana]
    W -->|falhou N vezes| D[Dead-letter]
```

## Como fazer

### 1. Torne o worker idempotente

```text title="chave de idempotência"
chave = hash(id-do-documento + versao-do-prompt)
Se a chave já foi processada, ignore a mensagem.
```

### 2. Valide antes de gravar

Se o JSON não bate com o schema, tente de novo uma vez com o erro no prompt; persistindo, mande para revisão.

### 3. Controle o ritmo

Respeite limites do provedor com retentativa e *backoff* exponencial, e use lote para volumes grandes.

## Dicas e armadilhas

- Guarde a versão do prompt e do modelo junto do resultado, para reprocessar quando mudar.
- Meça a taxa de acerto em amostra revisada; veja [Avaliação](../08-qualidade-e-seguranca/02-avaliacao-e-observabilidade.md).
- Dados pessoais nos documentos: defina retenção e mascaramento.

## Referências

- [Message Batches API (Anthropic)](https://docs.anthropic.com/en/docs/build-with-claude/batch-processing)
