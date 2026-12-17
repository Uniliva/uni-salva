---
title: "Multi-tenant: conceitos e modelos"
description: "O que é arquitetura multi-tenant, como ela funciona e os três modelos de isolamento de dados."
sidebar_position: 1
tags: [multi-tenant, saas, arquitetura, banco-de-dados]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Em uma arquitetura **multi-tenant** (multi-inquilino) uma única instalação do software atende **vários clientes** (os *tenants*), cada um enxergando só os próprios dados, como se tivesse um sistema exclusivo. É a base da maioria dos produtos SaaS.
:::

## Quando usar

- Ao construir um SaaS com muitos clientes (empresas, escolas, lojas).
- Quando manter uma instalação por cliente fica caro e difícil de atualizar.

Se há poucos clientes grandes com exigência forte de isolamento (ex.: regulação), uma instalação por cliente pode ser melhor.

## Conceitos-chave

- **Tenant**: o cliente, normalmente uma organização com vários usuários. Não é o mesmo que "usuário".
- **Isolamento**: garantia de que um tenant nunca lê nem altera dado de outro.
- **Tenant ID**: identificador que acompanha cada requisição e cada linha de dado.
- **Vizinho barulhento** (*noisy neighbor*): um tenant que consome recursos demais e piora o desempenho dos outros.
- **Single-tenant**: o oposto, uma instalação dedicada para cada cliente.

### Como funciona, em linhas gerais

1. A requisição chega e o sistema descobre **qual é o tenant** (subdomínio, token, cabeçalho).
2. O tenant fica guardado no contexto da requisição.
3. Toda consulta é **filtrada ou roteada** pelo tenant.
4. A resposta contém apenas dados daquele tenant.

```mermaid
flowchart LR
    A[Cliente A] --> G[Aplicação única]
    B[Cliente B] --> G
    G --> T{Identifica o tenant}
    T --> D[(Dados isolados por tenant)]
```

## Os três modelos de dados

### 1. Banco compartilhado, esquema compartilhado

Todos os tenants na mesma tabela, separados por uma coluna `tenant_id`.

```sql title="Tabela compartilhada"
CREATE TABLE pedido (
  id         BIGINT PRIMARY KEY,
  tenant_id  VARCHAR(36) NOT NULL,  -- quem é o dono da linha
  total      NUMERIC(12,2)
);
CREATE INDEX idx_pedido_tenant ON pedido (tenant_id);
```

### 2. Banco compartilhado, um esquema por tenant

Mesmo servidor de banco, mas cada tenant tem o seu *schema* (`tenant_a.pedido`, `tenant_b.pedido`).

### 3. Um banco por tenant

Cada tenant tem um banco (ou servidor) próprio. Máximo isolamento, máximo custo.

### Comparação

| Critério | Coluna `tenant_id` | Schema por tenant | Banco por tenant |
| -------- | ------------------ | ----------------- | ---------------- |
| Isolamento | Baixo (depende do código) | Médio | Alto |
| Custo por tenant | Muito baixo | Baixo a médio | Alto |
| Escala em número de tenants | Milhares ou mais | Centenas | Dezenas a centenas |
| Migração de schema | Uma vez só | Uma por tenant | Uma por tenant |
| Backup e restauração por tenant | Difícil | Médio | Simples |
| Risco de vazamento | Alto (esquecer o filtro) | Médio | Baixo |

:::tip Modelo híbrido
É comum começar com `tenant_id` para todos e oferecer banco dedicado só para clientes grandes ou regulados (*tier* premium).
:::

## Dicas e armadilhas

:::warning Vazamento entre tenants
O pior bug do multi-tenant é esquecer o filtro de tenant em uma consulta e expor dados de outro cliente. Não confie na disciplina do time: use mecanismos automáticos, veja [Multi-tenant na prática](./03-multi-tenant-na-pratica.md).
:::

- Decida o modelo cedo: migrar depois é caro.
- Considere requisitos como LGPD (onde o dado pode ficar) e exclusão por tenant.
- Cache, filas, arquivos e logs também precisam do tenant (chave de cache `tenant:id:chave`).

## Referências

- [Multi-tenant data architecture (Microsoft Azure)](https://learn.microsoft.com/azure/architecture/guide/multitenant/overview)
- Veja também: [Conceitos de system design](../03-system-design/01-conceitos.md)
