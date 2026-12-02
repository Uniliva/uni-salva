---
title: "Boas arquiteturas em cloud"
sidebar_label: "🏛️ Visão geral"
description: "Mapa das arquiteturas mais recomendadas em cloud (base AWS) para API, serverless, filas, workers, jobs, eventos, CDN e multi-região, com comparativo de trade-offs."
sidebar_position: 0
tags: [aws, arquitetura, cloud, well-architected]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Notas curtas de consulta sobre **qual arquitetura usar para cada tipo de carga**, com a AWS como base e equivalentes Azure/GCP quando ajudam. Cada nota traz quando usar, o desenho, os componentes e uma seção de **trade-offs**. Escrevi com minhas palavras a partir da documentação oficial (links no fim de cada nota).
:::

## Como escolher

Antes de olhar serviço, responda três perguntas: a resposta precisa voltar na hora (síncrono) ou pode ser feita depois (assíncrono)? A carga é constante ou em picos? Quanto da operação eu quero gerenciar?

```mermaid
flowchart TD
    A[Tem cliente esperando a resposta?] -->|Sim| B[API]
    A -->|Não| C[Trabalho em segundo plano]
    B --> B1[Carga constante e previsível: API em containers]
    B --> B2[Carga irregular ou time pequeno: API serverless]
    B --> B3[Conteúdo repetido: CDN e cache na frente]
    C --> C1[Um evento, vários interessados: fan-out]
    C --> C2[Ordem, replay ou volume enorme: streaming]
    C --> C3[Tarefa por mensagem: fila com Lambda ou workers]
    C --> C4[Hora marcada ou lote grande: jobs e batch]
```

## As notas desta seção

| Nota | Para quando |
| ---- | ----------- |
| [API de baixa latência (containers)](./01-api-baixa-latencia.md) | API com tráfego alto e constante, latência previsível |
| [API serverless](./02-api-serverless.md) | Tráfego irregular, pouca operação, pagar por uso |
| [Consumo de fila com Lambda](./03-consumo-fila-lambda.md) | Processar mensagens com escala automática e baixo esforço |
| [Workers em containers com fila](./04-worker-container-fila.md) | Processamento longo, pesado ou com dependências grandes |
| [Jobs agendados e batch](./05-jobs-e-batch.md) | Rotinas por horário e processamento em lote |
| [Eventos e streaming](./06-eventos-e-streaming.md) | Fan-out entre serviços e fluxos de alto volume |
| [Web com CDN e cache](./07-web-cdn-cache.md) | Reduzir latência e carga na origem |
| [Multi-região](./08-multi-regiao.md) | Disponibilidade além de uma região e recuperação de desastre |

## Resumo comparativo

Notas de 1 (pior) a 5 (melhor) são minha avaliação relativa, só para comparar. Não são medições; os detalhes estão em cada nota.

| Arquitetura | Latência | Escala em pico | Custo com carga constante | Custo com carga baixa | Esforço de operação |
| ----------- | :------: | :------------: | :-----------------------: | :-------------------: | :-----------------: |
| API em containers (ALB + Fargate) | 5 | 3 | 4 | 2 | 3 |
| API serverless (API Gateway + Lambda) | 3 a 4 | 5 | 2 | 5 | 5 |
| Fila + Lambda | n/a (assíncrono) | 5 | 3 | 5 | 5 |
| Fila + workers em containers | n/a (assíncrono) | 4 | 5 | 2 | 3 |
| Jobs agendados e batch | n/a | 4 | 4 | 5 | 4 |
| Eventos (SNS/SQS/EventBridge) | n/a | 5 | 4 | 5 | 4 |
| Streaming (Kinesis) | baixa (ms a s) | 4 | 3 | 2 | 3 |
| Web com CDN | 5 | 5 | 4 | 4 | 4 |
| Multi-região | depende | 5 | 1 | 1 | 1 |

:::tip Regra prática
Comece pela opção **mais simples que atende o requisito** (geralmente serverless ou containers gerenciados em uma região), meça, e só então adicione cache, streaming ou outra região. Cada camada a mais cobra em custo e em complexidade.
:::

## Princípios que valem para todas

Resumo dos pilares do *AWS Well-Architected Framework* aplicados às notas abaixo:

- **Confiabilidade:** múltiplas AZs, *retries* com *backoff*, fila de mensagens com falha (*DLQ*) e consumidores idempotentes.
- **Desempenho:** cache perto do usuário e perto do dado, conexões reaproveitadas, dimensionar pela métrica certa (não só CPU).
- **Custo:** pagar por uso quando a carga é irregular, capacidade reservada quando é constante.
- **Segurança:** menor privilégio, recursos em subnets privadas, WAF na borda, segredos fora do código.
- **Excelência operacional:** métricas, logs estruturados, alarmes e *tracing* desde o primeiro dia.

## Equivalentes entre nuvens

| Função | AWS | Azure | Google Cloud |
| ------ | --- | ----- | ------------ |
| Containers gerenciados | ECS/Fargate, EKS | Container Apps, AKS | Cloud Run, GKE |
| Funções | Lambda | Functions | Cloud Functions / Cloud Run functions |
| API gateway | API Gateway | API Management | API Gateway / Apigee |
| Fila | SQS | Service Bus, Storage Queues | Pub/Sub, Cloud Tasks |
| Pub/sub e eventos | SNS, EventBridge | Event Grid, Service Bus topics | Pub/Sub, Eventarc |
| Streaming | Kinesis, MSK | Event Hubs | Pub/Sub, Dataflow |
| CDN | CloudFront | Front Door | Cloud CDN |
| Orquestração | Step Functions | Durable Functions, Logic Apps | Workflows |

Os nomes mudam, mas o desenho é o mesmo (confirmar equivalência exata de recursos antes de migrar).

## Referências

- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)
- [Serverless Applications Lens](https://docs.aws.amazon.com/wellarchitected/latest/serverless-applications-lens/welcome.html)
- [Azure Architecture Center: estilos de arquitetura](https://learn.microsoft.com/azure/architecture/guide/architecture-styles/)
- [Google Cloud: event-driven architecture com Pub/Sub](https://docs.cloud.google.com/solutions/event-driven-architecture-pubsub)
