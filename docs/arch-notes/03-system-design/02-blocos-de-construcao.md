---
title: "Blocos de construção"
description: "Load balancer, cache, fila, replicação, sharding e CDN: o que cada peça resolve."
sidebar_position: 2
tags: [system-design, cache, load-balancer, sharding, filas]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Quase todo sistema grande é feito das mesmas peças. Saber o problema que cada uma resolve (e o custo que ela traz) é o que permite montar um desenho.
:::

## Conceitos-chave

| Bloco | Resolve | Custo |
| ----- | ------- | ----- |
| **Load balancer** | Distribui carga e tira instâncias com falha | Ponto único se não for redundante |
| **Cache** | Reduz latência e carga no banco | Dado velho, invalidação difícil |
| **CDN** | Entrega estáticos perto do usuário | Custo e invalidação |
| **Fila / mensageria** | Desacopla e absorve picos | Consistência eventual, mais complexidade |
| **Replicação** | Leitura escalável e tolerância a falhas | Atraso de replicação (*lag*) |
| **Sharding** | Escala escrita e volume de dados | Consultas entre shards e rebalanceamento |
| **Rate limiting** | Protege contra abuso e sobrecarga | Precisa de contador compartilhado |

```mermaid
flowchart LR
    U[Usuário] --> CDN[CDN]
    U --> LB[Load balancer]
    LB --> A1[App 1]
    LB --> A2[App 2]
    A1 --> C[(Cache)]
    A2 --> C
    A1 --> DB[(Banco primário)]
    DB --> R[(Réplica de leitura)]
    A1 --> Q[[Fila]] --> W[Worker]
```

## Como fazer

### 1. Cache: padrão cache-aside

A aplicação consulta o cache primeiro e, se falhar, busca no banco e guarda o resultado com validade.

```java title="Cache-aside"
Produto buscar(String id) {
    Produto p = cache.get(id);
    if (p != null) return p;                // acerto (cache hit)

    p = repository.buscar(id);              // falha (cache miss)
    cache.put(id, p, Duration.ofMinutes(10)); // TTL evita dado velho eterno
    return p;
}
```

Veja a implementação com Redis nas notas de [cache](../../developer-notes/10-cache/00-visao-geral-e-estrategias.md).

### 2. Fila para trabalho assíncrono

O que não precisa responder ao usuário agora (e-mail, relatório) vai para uma fila, e *workers* consomem no ritmo deles. Use chave de idempotência, porque a mensagem pode chegar duas vezes.

### 3. Sharding: escolha da chave

A chave define a distribuição. Boa chave espalha igualmente e evita *hot spots*.

```text
shard = hash(usuarioId) % <numero-de-shards>
```

:::warning Cuidado
Mudar o número de shards remapeia quase tudo. Prefira *consistent hashing* ou um serviço de diretório.
:::

## Dicas e armadilhas

- Primeiro tente índice, consulta melhor e cache; só depois shard.
- Cache: pense na invalidação antes de adicionar.
- Replicação assíncrona significa que ler da réplica logo após escrever pode retornar dado antigo.
- Mensageria: mais detalhes em [Kafka](../../developer-notes/05-mensageria/01-kafka/04-arquiteturas/01-eventos-entre-microsservicos.md).

## Referências

- [System Design Primer](https://github.com/donnemartin/system-design-primer)
- Livro *Designing Data-Intensive Applications*, Martin Kleppmann
