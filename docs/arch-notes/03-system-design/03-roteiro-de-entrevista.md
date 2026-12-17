---
title: "Como resolver um desenho de sistema"
description: "Roteiro em passos para projetar um sistema do zero, com exemplo de encurtador de URL."
sidebar_position: 3
tags: [system-design, roteiro, exemplo]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Um roteiro de 6 passos para qualquer desenho de sistema: requisitos, estimativas, API, modelo de dados, arquitetura e gargalos. Aqui aplicado a um **encurtador de URL**.
:::

## Pré-requisitos

- [Conceitos de system design](./01-conceitos.md)
- [Blocos de construção](./02-blocos-de-construcao.md)

## Como fazer

### 1. Requisitos

Pergunte antes de desenhar. Separe o que o sistema faz do quão bem ele precisa fazer.

- **Funcionais**: encurtar uma URL, redirecionar ao acessar o link curto.
- **Não funcionais**: redirecionar em menos de 100 ms, disponibilidade 99,9%, links não adivinháveis.

### 2. Estimativas

Faça contas simples para saber o tamanho do problema.

```text
100 milhões de links novos por mês     ~ 40 escritas/s
Leitura 100x maior que escrita        ~ 4.000 leituras/s
Cada registro ~ 500 bytes, 5 anos     ~ 3 TB de dados
```

Conclusão: sistema **muito mais lido que escrito**, então cache e réplicas de leitura valem a pena.

### 3. API

```text
POST /links      { "url": "<url-original>" }  ->  { "curta": "<dominio>/aB3x9Q" }
GET  /<codigo>   ->  302 Redirect para a url original
```

### 4. Modelo de dados

Acesso por chave simples, sem *joins*: um banco chave-valor ou relacional simples atende.

```sql title="Tabela de links"
CREATE TABLE link (
  codigo     VARCHAR(8) PRIMARY KEY,   -- código curto
  url        TEXT NOT NULL,
  criado_em  TIMESTAMP NOT NULL
);
```

Para gerar o código: base62 de um contador único (sem colisão) ou hash truncado com checagem de colisão.

### 5. Arquitetura

```mermaid
flowchart LR
    U[Usuário] --> LB[Load balancer] --> API[Serviço stateless]
    API --> C[(Cache Redis)]
    API --> DB[(Banco de links)]
    DB --> R[(Réplicas de leitura)]
```

Leitura passa pelo cache (a maioria dos acessos é de poucos links populares); escrita vai ao banco primário.

### 6. Gargalos e evolução

- Cache lotado ou frio: TTL e política LRU.
- Contador único é ponto único: faixas de IDs por instância.
- Abuso: *rate limit* por IP.
- Análise de cliques: evento assíncrono em fila, sem atrasar o redirecionamento.

## Dicas e armadilhas

:::tip Pense em voz alta
O processo importa mais que a resposta "certa". Explique cada decisão e o *trade-off* que você aceitou.
:::

- Comece simples (um app e um banco) e só escale onde a estimativa mostrar necessidade.
- Cite o que ficou de fora e como evoluiria.
- Outros exercícios para praticar: feed de notícias, chat, limitador de requisições, sistema de notificações.

## Referências

- [System Design Primer](https://github.com/donnemartin/system-design-primer)
- Livro *System Design Interview*, Alex Xu
