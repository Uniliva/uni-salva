---
title: "Web com CDN e cache"
sidebar_label: "🌐 CDN e cache"
description: "Como usar CloudFront, Origin Shield e cache na origem para reduzir latência e carga em sites e APIs."
sidebar_position: 7
tags: [aws, cloudfront, cdn, cache, latencia]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Colocar um CDN na frente é a forma mais barata de ganhar latência e proteger a origem. O CloudFront serve estáticos do cache, protege com WAF e, para conteúdo dinâmico, cacheia por pouco tempo o que for repetido. O ganho vem de acertar **chave de cache e TTL**.
:::

## Quando usar

- Usuários espalhados por regiões ou muito distantes da origem.
- Conteúdo estático (JS, CSS, imagens, vídeos) ou respostas de API repetidas.
- Proteção contra picos e ataques na borda (WAF, limitação de taxa).
- Origem cara de escalar (banco ou serviço legado).

## Desenho da arquitetura

![Diagrama: usuários acessam o CloudFront com WAF, que serve os caminhos estáticos do S3 e envia os de API ao Origin Shield, depois ao ALB e à aplicação](./assets/web-cdn.svg)

Fonte editável: [web-cdn.drawio](./assets/web-cdn.drawio).

1. Comportamentos (*behaviors*) por caminho: `/static/*` com TTL longo, `/api/*` com TTL curto ou sem cache.
2. Estáticos ficam em S3, acessíveis só pelo CloudFront (OAC).
3. O **Origin Shield** é uma camada extra de cache que concentra as buscas à origem; a AWS recomenda escolher a região mais próxima dela.
4. Em *cache miss*, o pedido segue ao ALB e à aplicação.

## Componentes

| Componente | Papel | Equivalente Azure / GCP |
| ---------- | ----- | ----------------------- |
| CloudFront | CDN e borda | Front Door / Azure CDN / Cloud CDN |
| WAF | Filtros e limite de taxa | WAF no Front Door / Cloud Armor |
| S3 + OAC | Origem de estáticos privada | Blob Storage / Cloud Storage |
| Origin Shield | Cache central e colapso de requisições | Camada de cache da origem do CDN |
| ElastiCache | Cache dentro da origem | Azure Cache for Redis / Memorystore |

### Alavancas do *cache hit ratio*

- TTL o maior possível, definido por `Cache-Control` na origem.
- Chave de cache **enxuta**: só inclua cabeçalhos, cookies e query strings que mudam a resposta.
- Normalizar parâmetros e compressão para não fragmentar o cache.
- Nomes de arquivo com hash (`app.4f3a.js`) permitem TTL de um ano sem invalidação.
- `stale-while-revalidate` e `stale-if-error`, quando fizer sentido.

## Trade-offs

| Critério | Avaliação |
| -------- | --------- |
| Latência | Melhor possível para o que está em cache; *miss* ainda paga o caminho completo. |
| Escalabilidade | Excelente: a borda absorve picos e alivia a origem. |
| Custo | Reduz egress e carga da origem; cobra por requisição e transferência na borda. |
| Complexidade | Média: chave de cache, invalidação e comportamento por caminho. Cache errado serve conteúdo desatualizado ou de outro usuário. |
| Operação | Acompanhar *cache hit rate* por classe de conteúdo (um bom total pode esconder uma classe ruim). |

:::warning Atenção
Nunca cacheie resposta personalizada sem incluir o identificador do usuário na chave de cache. Vazar dados de um usuário para outro é o erro mais grave aqui.
:::

## Dicas e armadilhas

- Prefira nomes versionados a invalidar tudo (invalidação em massa é lenta e custa).
- Cookie ou cabeçalho desnecessário na chave derruba o hit ratio.
- Meça `CacheHitRate` e latência de origem no CloudWatch antes e depois de mudar TTL.
- Para API dinâmica, até 1 a 5 segundos de cache já protege a origem em picos (testar o impacto no negócio).

## Referências

- [CloudFront: aumentar o cache hit ratio](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cache-hit-ratio.html)
- [CloudFront Origin Shield](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/origin-shield.html)
- [Aumentando o offload da origem (AWS)](https://aws.amazon.com/developer/application-security-performance/articles/increase-origin-offload)
