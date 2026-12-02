---
title: "API serverless"
sidebar_label: "⚡ API serverless"
description: "Arquitetura serverless para API: API Gateway, Lambda e DynamoDB, com autenticação, trabalho assíncrono e como tratar cold start."
sidebar_position: 2
tags: [aws, serverless, api, lambda, dynamodb]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
API Gateway recebe a requisição, uma função Lambda executa a lógica e o DynamoDB guarda os dados. Você não gerencia servidor, escala quase sozinho e paga por requisição. O que pesa é o **cold start**, os limites de tempo e o modelo de dados.
:::

## Quando usar

- Tráfego irregular, com picos e vales (ou muito baixo na maior parte do tempo).
- Time pequeno que quer reduzir operação.
- Lógica de requisição curta (segundos, não minutos).
- Backend de apps, webhooks, integrações e APIs internas.

## Desenho da arquitetura

![Diagrama: clientes chamam o API Gateway, que valida o JWT do Cognito e invoca a Lambda, que grava no DynamoDB e envia trabalho assíncrono para SQS e uma Lambda worker](./assets/api-serverless.svg)

Fonte editável: [api-serverless.drawio](./assets/api-serverless.drawio).

1. O API Gateway autentica (Cognito ou *Lambda authorizer*), aplica *throttling* e roteia.
2. A Lambda trata a requisição de forma curta e **sem estado**.
3. O que for demorado vai para uma fila e é processado por outra função (veja [consumo de fila com Lambda](./03-consumo-fila-lambda.md)).
4. O DynamoDB responde em milissegundos de um dígito, desde que as chaves sejam bem desenhadas.

## Componentes

| Componente | Papel | Equivalente Azure / GCP |
| ---------- | ----- | ----------------------- |
| API Gateway (REST ou HTTP API) | Entrada, auth, *throttling*, cache opcional | API Management / API Gateway |
| Lambda | Lógica da requisição | Azure Functions / Cloud Functions |
| DynamoDB | Banco chave-valor/documento sem servidor | Cosmos DB / Firestore, Bigtable |
| Cognito | Identidade e JWT | Entra ID B2C / Identity Platform |
| SQS | Trabalho assíncrono | Service Bus / Pub/Sub |

### Reduzindo cold start

- **SnapStart** (disponível para Java, Python e .NET, segundo a documentação): reduz o tempo de início sem mudar muito o código.
- **Provisioned Concurrency**: mantém ambientes aquecidos para latência mais baixa, mas você paga pelo tempo ligado. Segundo a AWS, não se combina com o SnapStart na mesma versão.
- Funções pequenas, menos dependências e inicializar clientes (SDK, conexões) **fora** do *handler*.

```text title="regra prática"
1. Meça se o cold start aparece para o usuário (p99).
2. Se aparece, tente SnapStart (se o runtime suportar).
3. Só então Provisioned Concurrency, nas funções críticas.
```

## Trade-offs

| Critério | Avaliação |
| -------- | --------- |
| Latência | Boa na maioria das chamadas; *cold start* afeta a cauda (p99) se não tratado. API Gateway adiciona um salto. |
| Escalabilidade | Excelente e rápida, limitada por cotas de concorrência e *throttling* (confirmar limites da conta). |
| Custo | Ótimo com carga baixa ou irregular. Com carga alta e constante tende a ficar mais caro que containers. |
| Complexidade | Código simples, mas o desenho distribuído (permissões IAM, eventos, modelagem DynamoDB) exige prática. |
| Operação | Mínima de infraestrutura; em troca, depuração e observabilidade distribuídas pedem *tracing* (X-Ray). |

:::warning Atenção
O API Gateway tem tempo máximo de integração por requisição (histórico: 29 segundos, confirmar o limite atual). Trabalho longo deve virar assíncrono: responda `202 Accepted` e processe em segundo plano.
:::

## Dicas e armadilhas

- Escreva funções **idempotentes**; retries acontecem.
- Evite conectar Lambda direto a um banco relacional sem *proxy*; muitas instâncias esgotam conexões.
- Defina concorrência reservada para proteger dependências frágeis.
- HTTP API costuma ser mais barata e rápida que REST API, mas tem menos recursos (confirmar a comparação atual).
- DynamoDB: desenhe pelas consultas (chave de partição e ordenação) antes de criar a tabela.

## Referências

- [Serverless Applications Lens (Well-Architected)](https://docs.aws.amazon.com/wellarchitected/latest/serverless-applications-lens/welcome.html)
- [Lambda SnapStart](https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html)
- [Compute Blog: entendendo cold starts no Lambda](https://aws.amazon.com/blogs/compute/understanding-and-remediating-cold-starts-an-aws-lambda-perspective/)
