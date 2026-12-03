---
title: "Workers em containers com fila"
sidebar_label: "🏭 Workers + fila"
description: "Arquitetura web-queue-worker na AWS: SQS com workers em ECS Fargate, escalando pelo backlog da fila."
sidebar_position: 4
tags: [aws, sqs, ecs, fargate, worker, autoscaling]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
O padrão *web-queue-worker*: a API enfileira, workers em containers consomem e o número de workers acompanha o **backlog por task**, não a CPU. É a escolha para processamento longo, pesado ou com dependências que não cabem numa Lambda.
:::

## Quando usar

- Tarefa longa (mais de 15 minutos) ou que usa muita memória, GPU ou bibliotecas nativas.
- Vazão alta e constante, onde container sempre ligado sai mais barato.
- Código que já existe como serviço (por exemplo, consumidor Spring ou Python) e precisa de conexões persistentes.
- Você quer controle total do runtime e do *polling*.

## Desenho da arquitetura

![Diagrama: produtor envia ao SQS, workers em ECS Fargate consomem e gravam no destino; o backlog por task no CloudWatch alimenta o Application Auto Scaling, que ajusta o número de tasks; falhas vão para a DLQ](./assets/worker-container-fila.svg)

Fonte editável: [worker-container-fila.drawio](./assets/worker-container-fila.drawio).

1. Produtor enfileira e responde rápido.
2. Cada worker faz *long polling*, processa e só então apaga a mensagem.
3. O CloudWatch expõe a fila; o *Application Auto Scaling* usa **backlog por task** como métrica.
4. Mensagens que excedem as tentativas vão para a DLQ.

### Dimensionando pelo backlog

A ideia da documentação da AWS é derivar o alvo a partir da latência aceitável: se cada mensagem leva 0,1 s e o atraso tolerado é 10 s, o alvo é cerca de 100 mensagens por task. Você pode calcular a métrica com *metric math*, sem código próprio.

```text title="métrica de escala (ideia)"
backlog por task = ApproximateNumberOfMessagesVisible / RunningTaskCount
alvo = (latência aceitável em segundos) / (tempo médio por mensagem em segundos)
```

:::warning Atenção
Target tracking com divisão pelo número de tasks não funciona bem com **zero tasks**. Se quiser escalar até zero, use também uma política de *step scaling* para o primeiro start (confirmar o comportamento atual na documentação).
:::

## Componentes

| Componente | Papel | Equivalente Azure / GCP |
| ---------- | ----- | ----------------------- |
| SQS (+ DLQ) | Buffer e tolerância a picos | Service Bus / Pub/Sub |
| ECS Fargate (ou EC2/EKS) | Execução dos workers | Container Apps (KEDA) / Cloud Run worker pools |
| Application Auto Scaling | Ajusta o nº de tasks pelo backlog | KEDA / autoscaler por backlog |
| CloudWatch | Métricas e alarmes | Azure Monitor / Cloud Monitoring |

No Azure, o estilo é descrito como *Web-Queue-Worker* (App Service e Functions como exemplos). No Google Cloud, os *worker pools* do Cloud Run são o equivalente para consumo por pull.

## Trade-offs

| Critério | Avaliação |
| -------- | --------- |
| Latência | Previsível e baixa depois de escalado; no início de um pico existe atraso até subir tasks. |
| Escalabilidade | Alta, mas em minutos; a fila segura a rajada enquanto isso. |
| Custo | Bom com fluxo constante. Com ociosidade, o mínimo de tasks custa. Spot reduz custo se a tarefa tolerar interrupção. |
| Complexidade | Média: imagem, tarefa, política de escala, tratamento de SIGTERM. |
| Operação | Você cuida de imagem, versão e capacidade; ganha liberdade de runtime. |

## Dicas e armadilhas

- Trate **SIGTERM** no worker: termine a mensagem atual antes de sair, para não perder trabalho no scale-in.
- Ajuste o *visibility timeout* acima do tempo máximo de processamento (ou estenda-o durante o trabalho).
- Cooldown de scale-out curto e de scale-in longo evita oscilação.
- Torne o processamento **idempotente**: entrega é "pelo menos uma vez".
- Para tarefas curtas e picos raros, [Lambda](./03-consumo-fila-lambda.md) sai mais simples.

## Referências

- [ECS: escalando serviço por fila SQS](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-autoscaling-queue.html)
- [Azure: Web-Queue-Worker](https://learn.microsoft.com/azure/architecture/guide/architecture-styles/web-queue-worker)
- [Azure: Competing Consumers](https://learn.microsoft.com/azure/architecture/patterns/competing-consumers)
- [Google Cloud: event-driven com Pub/Sub e Cloud Run](https://docs.cloud.google.com/solutions/event-driven-architecture-pubsub)
