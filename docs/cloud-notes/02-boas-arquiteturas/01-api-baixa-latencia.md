---
title: "API de baixa latência com containers"
sidebar_label: "🚀 API em containers"
description: "Arquitetura recomendada para API com tráfego alto e constante: CDN, ALB, ECS Fargate, cache e banco com proxy de conexões."
sidebar_position: 1
tags: [aws, api, ecs, fargate, cache, latencia]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Para uma API com carga alta e **constante** que precisa de latência previsível, o desenho clássico é CloudFront e WAF na frente, um ALB em várias AZs, serviço em ECS Fargate com *auto scaling*, cache (Redis) ao lado e um banco relacional com *proxy* de conexões.
:::

## Quando usar

- Tráfego alto e relativamente estável (o custo por hora de container compensa).
- Latência baixa e previsível, sem *cold start*.
- Aplicação já existente (Spring, Node, .NET...) que roda bem em container e mantém conexões abertas.
- Requisitos como WebSocket, respostas longas ou runtime que não cabe nos limites de uma função.

## Desenho da arquitetura

![Diagrama: clientes passam por CloudFront e WAF, ALB, serviço ECS Fargate que consulta o cache ElastiCache e o Aurora via RDS Proxy](./assets/api-baixa-latencia.svg)

Fonte editável: [api-baixa-latencia.drawio](./assets/api-baixa-latencia.drawio).

1. O cliente chega à borda (CloudFront + WAF), que filtra tráfego ruim e cacheia o que for cacheável.
2. O ALB distribui entre as tasks em pelo menos duas AZs, usando *health checks*.
3. A task consulta primeiro o cache (padrão *cache-aside*) e só vai ao banco se não achar.
4. O RDS Proxy reaproveita conexões, protegendo o banco quando o número de tasks sobe.
5. Leituras pesadas vão para réplicas; escritas para o *writer*.

## Componentes

| Componente | Papel | Equivalente Azure / GCP |
| ---------- | ----- | ----------------------- |
| CloudFront + WAF | Borda, cache e proteção | Front Door + WAF / Cloud CDN + Cloud Armor |
| ALB | Balanceamento HTTP entre AZs | Application Gateway / Cloud Load Balancing |
| ECS Fargate (ou EKS) | Containers sem gerenciar servidor | Container Apps / Cloud Run |
| ElastiCache (Redis) | Cache de leituras e sessões | Azure Cache for Redis / Memorystore |
| Aurora + RDS Proxy | Banco relacional e pool de conexões | Azure SQL / Cloud SQL (e proxy) |

```yaml title="política de auto scaling (ideia)"
# Escala por CPU média do serviço; ajuste o alvo conforme o teste de carga
TargetTrackingScalingPolicy:
  PredefinedMetricType: ECSServiceAverageCPUUtilization
  TargetValue: 60        # % de CPU alvo (confirmar com teste de carga)
  ScaleOutCooldown: 60   # segundos; sobe rápido
  ScaleInCooldown: 300   # segundos; desce devagar
```

## Trade-offs

| Critério | Avaliação |
| -------- | --------- |
| Latência | Muito boa e estável: sem *cold start*, e o cache derruba a latência de leitura. |
| Escalabilidade | Boa, mas escala em minutos (subir task leva tempo). Picos súbitos exigem folga ou *scaling* preditivo/agendado. |
| Custo | Eficiente com carga constante. Com pouco tráfego você paga tasks ociosas (mínimo de 2 por causa das AZs). |
| Complexidade | Média: imagem, ALB, rede/VPC, *auto scaling*, estratégia de cache e invalidação. |
| Operação | Você cuida de imagens, patch de dependências, tamanho de task e conexões com o banco. |

:::warning Atenção
Cache traz o problema clássico de **invalidação**: defina TTL curto ou invalide na escrita. E não deixe a API depender do cache para sobreviver, ou uma queda do Redis derruba o banco (*cache stampede*).
:::

## Dicas e armadilhas

- Use sempre 2 ou mais AZs e sobrescreva o *health check* padrão por um endpoint leve (`/health`).
- Dimensione o *pool* de conexões pensando no número máximo de tasks, não numa task só; o RDS Proxy ajuda.
- Meça percentis (p95, p99), não só a média; é o p99 que o usuário sente.
- Para picos conhecidos (campanha, horário comercial), use *scheduled scaling*.
- Se a carga é baixa e irregular, veja a alternativa [API serverless](./02-api-serverless.md).

## Referências

- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)
- [Amazon CloudFront: aumentar o cache hit ratio](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cache-hit-ratio.html)
- [Azure Architecture Center: estilos de arquitetura](https://learn.microsoft.com/azure/architecture/guide/architecture-styles/)
