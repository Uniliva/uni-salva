---
title: "Consumo de fila com Lambda"
sidebar_label: "📬 Fila + Lambda"
description: "Arquitetura para consumir mensagens do SQS com Lambda: batch, concorrência, falha parcial, DLQ e como ganhar vazão e baixa latência."
sidebar_position: 3
tags: [aws, sqs, lambda, fila, serverless]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
SQS guarda as mensagens e um *event source mapping* do Lambda busca lotes e invoca sua função. É o jeito mais simples de processar fila com escala automática. Para carga pesada, o ajuste fino de **batch, concorrência e erros** é o que decide o resultado.
:::

## Quando usar

- Tarefas curtas por mensagem (menos de 15 minutos, o limite do Lambda).
- Carga em picos, com ociosidade entre eles.
- Você quer **absorver rajadas** sem derrubar o banco ou a API de destino (*queue-based load leveling*).
- Não quer gerenciar workers.

## Desenho da arquitetura

![Diagrama: produtor envia ao SQS, o event source mapping busca lotes e invoca a Lambda, que grava no destino; mensagens que falham vão para a DLQ e disparam um alarme](./assets/consumo-fila-lambda.svg)

Fonte editável: [consumo-fila-lambda.drawio](./assets/consumo-fila-lambda.drawio).

1. O produtor publica no SQS e já recebe resposta (desacoplamento).
2. Pollers gerenciados leem a fila e formam lotes.
3. A função processa o lote e devolve a lista de itens que falharam (*partial batch response*).
4. Após o número configurado de tentativas, a mensagem vai para a DLQ, que tem alarme.

## Componentes e ajustes que importam

| Ajuste | Para que serve | Observação |
| ------ | -------------- | ---------- |
| `BatchSize` e *batching window* | Mais mensagens por invocação = menos custo, mais latência | O tamanho do lote também é limitado pelo payload (confirmar limites atuais) |
| `ReportBatchItemFailures` | Reprocessa só as mensagens que falharam | Evita repetir o lote inteiro e inflar a DLQ |
| *Maximum concurrency* | Teto de invocações simultâneas | Protege o banco/API de destino contra o excesso |
| Visibility timeout | Tempo que a mensagem fica invisível durante o processamento | A recomendação da AWS é bem maior que o timeout da função (confirmar o fator, historicamente 6x) |
| DLQ + `maxReceiveCount` | Isola mensagens que nunca processam | Crie alarme na profundidade da DLQ |
| *Provisioned mode* (event pollers) | Escala mais rápida e previsível para picos | Segundo a AWS, escala mais rápido e suporta concorrência maior que o modo padrão (confirmar valores e custo) |

```yaml title="template.yaml (SAM, trecho)"
# Consumidor de fila com falha parcial, concorrência limitada e DLQ
Resources:
  Consumidor:
    Type: AWS::Serverless::Function
    Properties:
      Timeout: 60
      Events:
        Fila:
          Type: SQS
          Properties:
            Queue: !GetAtt FilaPrincipal.Arn
            BatchSize: 10                    # ajuste com teste de carga
            FunctionResponseTypes:
              - ReportBatchItemFailures      # devolve só os itens com erro
            ScalingConfig:
              MaximumConcurrency: 50         # protege o destino
  FilaPrincipal:
    Type: AWS::SQS::Queue
    Properties:
      VisibilityTimeout: 360                 # bem acima do Timeout da função
      RedrivePolicy:
        deadLetterTargetArn: !GetAtt Dlq.Arn
        maxReceiveCount: 5                   # tentativas antes da DLQ
  Dlq:
    Type: AWS::SQS::Queue
```

## Trade-offs

| Critério | Avaliação |
| -------- | --------- |
| Latência | Boa, mas não é tempo real: depende de polling, tamanho do lote e *cold start*. Para latência bem baixa, reduza a janela de batch e considere o *provisioned mode*. |
| Escalabilidade | Muito alta e automática. O risco é escalar demais e esmagar o destino: use *maximum concurrency*. |
| Custo | Ótimo para carga irregular. Com fluxo constante e pesado, containers podem custar menos. |
| Complexidade | Baixa a média. Exige idempotência e tratamento de erro correto. |
| Operação | Mínima, mas monitore idade da mensagem mais antiga, DLQ e *throttles*. |

:::warning Atenção
SQS padrão entrega **pelo menos uma vez** e sem ordem garantida: a mesma mensagem pode chegar duas vezes. Se precisa de ordem, use FIFO (com o limite de vazão que isso traz, confirmar cotas).
:::

## Dicas e armadilhas

- Sem DLQ, mensagens defeituosas ficam voltando e superam as boas.
- Sem `ReportBatchItemFailures`, um item ruim faz o lote inteiro ser reprocessado.
- Alarme principal: `ApproximateAgeOfOldestMessage`, que mostra atraso real.
- Para processamento maior que 15 min ou com binários pesados, veja [workers em containers](./04-worker-container-fila.md).

## Referências

- [Lambda com SQS](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html)
- [Tratamento de erros em fontes SQS](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-errorhandling.html)
- [Compute Blog: como o Lambda escala com SQS](https://aws.amazon.com/blogs/compute/understanding-how-aws-lambda-scales-when-subscribed-to-amazon-sqs-queues)
- [Compute Blog: Lambda provisioned mode para SQS](https://aws.amazon.com/blogs/compute/low-latency-high-throughput-sqs-event-processing-with-aws-lambda-provisioned-mode/)
- [Partial batch responses (Prescriptive Guidance)](https://docs.aws.amazon.com/prescriptive-guidance/latest/lambda-event-filtering-partial-batch-responses-for-sqs/best-practices-partial-batch-responses.html)
- [Azure: Queue-Based Load Leveling](https://learn.microsoft.com/azure/architecture/patterns/queue-based-load-leveling)
