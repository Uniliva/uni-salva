---
title: "Multi-tenant na prática"
description: "Identificar o tenant, propagar o contexto, isolar dados com filtro e Row Level Security e controlar o vizinho barulhento."
sidebar_position: 2
tags: [multi-tenant, java, postgresql, rls, saas]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Passo a passo para implementar o modelo de `tenant_id`: descobrir o tenant na requisição, guardá-lo em um contexto, aplicar o filtro automaticamente e blindar o banco com *Row Level Security*.
:::

## Pré-requisitos

- [Multi-tenant: conceitos e modelos](./02-multi-tenant-conceitos.md)
- Os exemplos usam Java e PostgreSQL, mas a ideia vale para qualquer stack.

## Como fazer

### 1. Identifique o tenant na entrada

Formas comuns: subdomínio (`cliente-a.app.com`), claim no token JWT ou cabeçalho. **Prefira a claim do token**, assinada pelo servidor, a um cabeçalho que o cliente controla.

```java title="Filtro que extrai o tenant do JWT"
@Component
class TenantFilter extends OncePerRequestFilter {
    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res,
                                    FilterChain chain) throws IOException, ServletException {
        String tenantId = jwtService.extrairTenant(req); // claim "tenant_id" do token
        TenantContext.set(tenantId);
        try {
            chain.doFilter(req, res);
        } finally {
            TenantContext.clear(); // evita vazar tenant entre requisições na mesma thread
        }
    }
}
```

### 2. Guarde o tenant em um contexto

```java title="TenantContext.java"
public final class TenantContext {
    private static final ThreadLocal<String> ATUAL = new ThreadLocal<>();

    public static void set(String tenantId) { ATUAL.set(tenantId); }
    public static String get() { return ATUAL.get(); }
    public static void clear() { ATUAL.remove(); }
}
```

:::warning Threads assíncronas
`ThreadLocal` não passa para outras threads. Em tarefas assíncronas, filas e jobs, propague o tenant explicitamente (por exemplo, na mensagem).
:::

### 3. Aplique o filtro automaticamente

Em vez de lembrar do `WHERE tenant_id = ?` em toda consulta, centralize. Com Hibernate, por exemplo, um filtro habilitado por sessão:

```java title="Entidade com filtro de tenant (Hibernate)"
@Entity
@FilterDef(name = "tenantFilter", parameters = @ParamDef(name = "tenantId", type = String.class))
@Filter(name = "tenantFilter", condition = "tenant_id = :tenantId")
class Pedido {
    @Id Long id;
    String tenantId;
    // ...
}
```

Confirme a sintaxe na versão do Hibernate que você usa.

### 4. Blinde o banco com Row Level Security

No PostgreSQL, o *Row Level Security* (RLS) faz o próprio banco recusar linhas de outro tenant, mesmo que o código esqueça o filtro.

```sql title="RLS no PostgreSQL"
ALTER TABLE pedido ENABLE ROW LEVEL SECURITY;

-- só enxerga linhas cujo tenant_id seja o da sessão atual
CREATE POLICY isolamento_tenant ON pedido
  USING (tenant_id = current_setting('app.tenant_id'));
```

A aplicação define o tenant no começo de cada transação:

```sql title="Definindo o tenant na sessão"
SET LOCAL app.tenant_id = '<id-do-tenant>';
```

### 5. Controle o vizinho barulhento

- **Rate limit por tenant**: limite de requisições por minuto, por plano.
- **Cotas**: armazenamento, usuários e chamadas de API por tenant.
- **Filas e pools separados** para tenants grandes.
- **Métricas e logs com `tenant_id`** para achar quem está pesando.

### 6. Teste o isolamento

```java title="Teste de isolamento"
@Test
void tenantNaoVeDadosDeOutro() {
    TenantContext.set("A");
    repository.salvar(new Pedido("pedido-do-A"));

    TenantContext.set("B");
    assertTrue(repository.listar().isEmpty()); // B não pode ver o pedido de A
}
```

## Dicas e armadilhas

:::tip Defesa em camadas
Use mais de uma barreira: filtro na aplicação **e** RLS no banco. Se uma falhar, a outra segura.
:::

- Chaves únicas devem incluir o `tenant_id` (ex.: `UNIQUE (tenant_id, email)`), senão dois tenants não podem ter o mesmo e-mail.
- Índices começam pelo `tenant_id`, porque quase toda consulta filtra por ele.
- Rotinas administrativas e relatórios globais precisam de um caminho explícito e auditado para ignorar o filtro.
- Migrações em schema ou banco por tenant precisam de automação (rodar em todos e acompanhar falhas).
- Planeje o ciclo de vida: criar (*onboarding*), exportar e apagar um tenant.

## Referências

- [Documentação do PostgreSQL: Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [Multi-tenant (Microsoft Azure)](https://learn.microsoft.com/azure/architecture/guide/multitenant/overview)
