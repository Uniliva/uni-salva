---
title: "Jobs agendados e batch"
sidebar_label: "⏰ Jobs e batch"
description: "Arquiteturas para jobs por horário e processamento em lote: EventBridge Scheduler, Step Functions, Lambda e AWS Batch."
sidebar_position: 5
tags: [aws, batch, jobs, step-functions, eventbridge]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Para rotinas por horário, use o **EventBridge Scheduler** para disparar. Para fluxos de várias etapas, **Step Functions** orquestra. Para computação pesada em lote, **AWS Batch** gerencia fila e capacidade. Misture conforme o tamanho do trabalho.
:::

## Quando usar

- Rotinas por cron ou intervalo (relatório diário, limpeza, conciliação).
- Pipelines com etapas, retries e ramificações (validar, processar, notificar).
- Lotes grandes que precisam de muita CPU/memória por algumas horas.

## Desenho da arquitetura

![Diagrama: EventBridge Scheduler dispara Step Functions, que chama uma Lambda para validar e particionar e o AWS Batch para jobs pesados; ambos gravam no S3, e falhas notificam via SNS](./assets/jobs-batch.svg)

Fonte editável: [jobs-batch.drawio](./assets/jobs-batch.drawio).

### Escolhendo a peça

| Situação | Opção |
| -------- | ----- |
| Um job simples, em horário fixo | EventBridge Scheduler direto no alvo (Lambda, ECS task, Batch) |
| Várias etapas, retries, paralelismo, aprovação | Step Functions disparado pelo Scheduler |
| Muito cálculo, filas de jobs, prioridades, dependências | AWS Batch (em Fargate ou EC2, com Spot) |
| Lote que cabe em minutos e memória pequena | Lambda |

O Scheduler trata fuso horário, o que o recurso antigo de regras do EventBridge não faz (segundo guia da AWS, confirmar).

## Componentes

| Componente | Papel | Equivalente Azure / GCP |
| ---------- | ----- | ----------------------- |
| EventBridge Scheduler | Disparo por cron/rate/uma vez | Logic Apps timer / Cloud Scheduler |
| Step Functions | Orquestra etapas, retries, paralelismo | Durable Functions / Workflows |
| AWS Batch | Fila de jobs e gestão de capacidade | Azure Batch / Cloud Batch |
| S3 | Entrada e saída dos lotes | Blob Storage / Cloud Storage |
| SNS | Alerta de falha | Event Grid / Pub/Sub |

```yaml title="disparo agendado (ideia)"
# Todo dia às 02:00 no fuso de São Paulo
ScheduleExpression: "cron(0 2 * * ? *)"
ScheduleExpressionTimezone: "America/Sao_Paulo"
FlexibleTimeWindow:
  Mode: "OFF"
Target:
  Arn: "<arn-da-state-machine>"
  RoleArn: "<arn-da-role>"
```

## Trade-offs

| Critério | Avaliação |
| -------- | --------- |
| Latência | Não se aplica: o foco é terminar dentro da janela, não responder rápido. |
| Escalabilidade | Batch escala bastante e usa Spot; Step Functions limita-se por cotas de execução. |
| Custo | Paga só enquanto roda. Spot reduz muito, mas aceita interrupção. Step Functions cobra por transição de estado. |
| Complexidade | Baixa (Scheduler), média (Step Functions), maior (Batch: ambientes de computação, filas, definições). |
| Operação | Precisa de alarmes de falha e controle de **jobs duplicados ou atrasados**. |

## Dicas e armadilhas

- Torne o job **idempotente**: uma reexecução não pode duplicar efeito.
- Use `Standard workflows` quando o histórico de execução importa e `Express` para alto volume e curta duração (confirmar limites).
- Defina timeout em todo job; job travado custa e bloqueia a janela.
- Alarme para "o job **não** rodou", não só para "o job falhou".
- Para lote que chega aos poucos, prefira [fila](./03-consumo-fila-lambda.md) a um job de hora em hora.

## Referências

- [AWS Batch: recursos](https://aws.amazon.com/batch/features/)
- [EventBridge ou Step Functions: comparativo](https://aws.amazon.com/compare/eventbridge-and-step-functions/)
- [HPC Blog: agendando AWS Batch com EventBridge](https://aws.amazon.com/blogs/hpc/automate-scheduling-of-jobs-on-aws-batch-and-aws-fargate-with-amazon-eventbridge)
- [Tutorial: Scheduler com Step Functions](https://aws.amazon.com/tutorials/scheduling-a-serverless-workflow-step-functions-amazon-eventbridge-scheduler)
