---
title: "PostgreSQL: tópicos avançados"
description: "Tópicos avançados de PostgreSQL: EXPLAIN ANALYZE, índices GIN e parciais, autovacuum, pg_stat_statements, particionamento, PgBouncer, replicação lógica, backup e uso na nuvem (RDS, Aurora, Cloud SQL, AlloyDB, Azure)."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [postgresql, banco-de-dados, performance, cloud, rds, aurora, cloud-sql, alloydb, pgbouncer]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Depois do [guia rápido](./01-guia-rapido.md), o próximo passo é fazer o Postgres **render, aguentar produção e não te acordar de madrugada**. Aqui ficam: ler plano de consulta, índices certos, autovacuum, pool de conexões, particionamento, backup, monitoramento, segurança e como escolher (e não se arrepender de) um Postgres gerenciado na AWS, Azure e GCP.
:::

## Dicas avançadas

### Performance: aprenda a ler o EXPLAIN

O `EXPLAIN ANALYZE` **executa** a consulta de verdade e mostra o plano real, com tempo e linhas por etapa. Use `BUFFERS` para ver quanto veio do cache e quanto foi ao disco.

```sql title="plano real da consulta"
-- cuidado: ANALYZE executa a query (num INSERT/UPDATE/DELETE, rode dentro de BEGIN ... ROLLBACK)
EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM pedidos
WHERE cliente_id = 42
  AND status = 'pago'
ORDER BY criado_em DESC
LIMIT 20;
```

O que olhar no resultado:

- **Seq Scan numa tabela grande** com filtro seletivo: provável falta de índice.
- **`rows` estimado muito diferente do real**: estatísticas velhas. Rode `ANALYZE nome_da_tabela;`.
- **`Sort Method: external merge`**: o sort estourou o `work_mem` e foi para o disco.
- **`Buffers: read` alto**: muita leitura de disco, pouco cache.
- **Nested Loop com milhares de repetições** (`loops=`): confira se falta índice no lado de dentro do join.

:::tip Pergunta de ouro
Antes de criar índice, pergunte: "essa consulta roda com que frequência?". Otimizar uma query que roda uma vez por dia é diversão; otimizar a que roda mil vezes por segundo é trabalho.
:::

### Performance: ache as queries vilãs com pg_stat_statements

A extensão `pg_stat_statements` agrega estatísticas por consulta normalizada (sem os valores literais). É a primeira coisa a ligar em qualquer banco sério.

```sql title="top consultas por tempo total"
-- precisa de shared_preload_libraries = 'pg_stat_statements' e reinício
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

SELECT
    calls,
    round(total_exec_time::numeric, 1) AS total_ms,
    round(mean_exec_time::numeric, 2)  AS media_ms,
    rows,
    left(query, 80)                    AS consulta
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 10;
```

Ordenar por `total_exec_time` (e não só pela média) acha a consulta "barata mas chamada um milhão de vezes", que costuma ser o verdadeiro vilão.

### Índices e modelagem

O tipo de índice padrão é o **B-tree**, bom para igualdade e faixa. Para o resto, o Postgres tem opções:

| Tipo | Serve para | Exemplo de uso |
|---|---|---|
| B-tree | `=`, `<`, `>`, `BETWEEN`, `ORDER BY` | Quase tudo |
| GIN | Valores compostos: `JSONB`, arrays, `tsvector`, `pg_trgm` | Busca em JSON, busca de texto |
| GiST | Geometria, intervalos, vizinhança | PostGIS, `tstzrange` |
| BRIN | Tabelas enormes com dado naturalmente ordenado | Logs e séries por data |
| Hash | Só igualdade | Raro; o B-tree costuma bastar |

**Índice parcial**: indexa só as linhas que interessam. Fica menor, mais rápido de manter e mais provável de caber em memória.

```sql title="índice parcial e índice único condicional"
-- só pedidos pendentes são consultados o tempo todo; o resto é histórico
CREATE INDEX idx_pedidos_pendentes
    ON pedidos (criado_em)
    WHERE status = 'pendente';

-- unicidade só entre registros ativos (permite "recriar" depois de excluir)
CREATE UNIQUE INDEX uq_usuarios_email_ativo
    ON usuarios (lower(email))
    WHERE excluido_em IS NULL;
```

A consulta precisa ter um filtro compatível com o `WHERE` do índice para o planner usá-lo.

**Índice de expressão e cobrindo (`INCLUDE`)**:

```sql title="expressão e index-only scan"
-- busca case-insensitive usando o índice (a query precisa usar a mesma expressão)
CREATE INDEX idx_usuarios_email_lower ON usuarios (lower(email));

-- INCLUDE carrega colunas extras só para evitar ir à tabela (index-only scan)
CREATE INDEX idx_pedidos_cliente
    ON pedidos (cliente_id, criado_em DESC)
    INCLUDE (total);
```

**GIN para JSONB e busca de texto**:

```sql title="GIN com jsonb_path_ops e trigramas"
-- jsonb_path_ops: menor e mais rápido, mas só atende @> (contém)
CREATE INDEX idx_eventos_payload
    ON eventos USING GIN (payload jsonb_path_ops);

-- pg_trgm: LIKE '%texto%' e busca por similaridade com índice
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX idx_produtos_nome_trgm
    ON produtos USING GIN (nome gin_trgm_ops);
```

**Criar índice em produção sem travar escrita**: use `CONCURRENTLY`. Demora mais, mas não bloqueia `INSERT`/`UPDATE`.

```sql title="índice sem bloquear a tabela"
-- não pode rodar dentro de transação; se falhar, deixa um índice INVALID para dropar
CREATE INDEX CONCURRENTLY idx_pedidos_status ON pedidos (status);
```

**Particionamento declarativo**: divide uma tabela grande em pedaços (por data, por exemplo). Ajuda a manutenção (apagar um mês inteiro é um `DROP`) e permite o planner ignorar partições irrelevantes (*partition pruning*).

```sql title="tabela particionada por mês"
CREATE TABLE logs (
    id        BIGINT GENERATED ALWAYS AS IDENTITY,
    criado_em TIMESTAMPTZ NOT NULL,
    mensagem  TEXT,
    -- a chave de partição precisa fazer parte da chave primária
    PRIMARY KEY (id, criado_em)
) PARTITION BY RANGE (criado_em);

CREATE TABLE logs_2026_12 PARTITION OF logs
    FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');

-- retenção: tirar um mês velho é instantâneo, sem DELETE gigante
ALTER TABLE logs DETACH PARTITION logs_2026_12;
DROP TABLE logs_2026_12;
```

:::warning Particionar não é remédio universal
Só vale a pena quando a tabela é realmente grande ou você precisa de retenção por período. Particionar tabela pequena só adiciona complexidade. E consultas sem o filtro da chave de partição varrem todas as partições.
:::

### Configuração

O padrão do Postgres é feito para rodar até num notebook velho. Em produção, ajuste ao menos estes parâmetros:

| Parâmetro | O que faz | Ponto de partida comum |
|---|---|---|
| `shared_buffers` | Cache próprio do Postgres | Cerca de 25% da RAM (regra popular, valide com sua carga) |
| `effective_cache_size` | Dica ao planner sobre o cache total (SO + Postgres) | Algo como 50% a 75% da RAM |
| `work_mem` | Memória **por operação** de sort/hash | Comece baixo: multiplica por conexão e por nó do plano |
| `maintenance_work_mem` | Memória do `VACUUM` e `CREATE INDEX` | Maior que o `work_mem` |
| `max_connections` | Teto de conexões | Mantenha baixo e use pooler |
| `random_page_cost` | Custo estimado de leitura aleatória | Em SSD, valores menores que o padrão costumam ajudar |

Esses são pontos de partida, não verdades. Ferramentas como o PGTune dão uma base e o ajuste fino vem de medir.

```sql title="ver e mudar configuração"
-- onde cada valor vem (default, arquivo, sessão) e se exige reinício
SELECT name, setting, unit, source, pending_restart
FROM pg_settings
WHERE name IN ('shared_buffers', 'work_mem', 'max_connections');

-- ALTER SYSTEM grava em postgresql.auto.conf (sobrepõe o postgresql.conf)
ALTER SYSTEM SET work_mem = '16MB';
SELECT pg_reload_conf();   -- recarrega o que não exige reinício
```

**Autovacuum**: não desligue; **afine**. Em tabelas muito quentes, deixe-o mais agressivo só nelas.

```sql title="autovacuum mais ansioso numa tabela quente"
-- o padrão espera 20% de linhas mortas; em tabela grande isso é muita coisa
ALTER TABLE pedidos SET (
    autovacuum_vacuum_scale_factor = 0.02,
    autovacuum_analyze_scale_factor = 0.01
);
```

**Pool de conexões**: cada conexão é um processo pesado. O **PgBouncer** fica na frente do banco e reaproveita poucas conexões reais para muitos clientes.

```ini title="pgbouncer.ini (trecho)"
[databases]
; o cliente conecta em "appdb" no PgBouncer, que repassa ao Postgres
appdb = host=<host-do-postgres> port=5432 dbname=appdb

[pgbouncer]
listen_port = 6432
auth_type = scram-sha-256
; transaction: devolve a conexão ao pool no fim de cada transação (o mais usado)
pool_mode = transaction
max_client_conn = <total-de-clientes>
default_pool_size = <conexoes-reais-por-banco>
```

:::warning Pool em modo transaction tem restrições
No modo `transaction`, recursos que dependem de sessão (`SET` de sessão, `LISTEN/NOTIFY`, advisory locks de sessão, alguns usos de *prepared statements*) podem quebrar ou se comportar de forma estranha. Leia a página de features do PgBouncer e a documentação do seu driver antes de ligar.
:::

### Backup e restore

Existem dois mundos, e você provavelmente quer os dois:

- **Lógico** (`pg_dump`): exporta SQL ou formato próprio. Portátil entre versões, bom para um banco ou tabela. Lento em bancos enormes.
- **Físico** (`pg_basebackup`, pgBackRest, Barman) **mais arquivamento de WAL**: cópia dos arquivos de dados. Rápido e permite **PITR** (*Point-In-Time Recovery*, voltar ao segundo exato antes do desastre).

```shell title="dump lógico e restore"
# -Fc: formato custom (compactado, permite restore seletivo e paralelo)
pg_dump -h <host> -U <usuario> -d <banco> -Fc -f backup.dump

# restore em banco novo; -j usa vários processos em paralelo
createdb -h <host> -U <usuario> <banco-novo>
pg_restore -h <host> -U <usuario> -d <banco-novo> -j 4 --no-owner backup.dump
```

```shell title="backup físico base"
# -Ft -z: tar compactado; -X stream: já inclui o WAL necessário
pg_basebackup -h <host> -U <usuario-replicacao> -D <pasta-destino> -Ft -z -X stream -P
```

:::danger Backup que nunca foi restaurado não é backup
Agende um teste de restore periódico (num ambiente separado) e meça quanto tempo leva. É o seu RTO real. Descobrir que o dump está corrompido durante o incidente é a pior hora.
:::

### Replicação

- **Física (streaming)**: réplica byte a byte do servidor inteiro. Serve para alta disponibilidade e réplicas de leitura. A réplica é só leitura e precisa da mesma versão maior.
- **Lógica**: replica tabelas específicas via publicação e assinatura. Funciona entre versões diferentes, serve para migração com pouco downtime e para alimentar outros sistemas.

```sql title="replicação lógica: publicação e assinatura"
-- no servidor de origem (precisa de wal_level = logical)
CREATE PUBLICATION pub_pedidos FOR TABLE pedidos, itens_pedido;

-- no servidor de destino (a estrutura das tabelas precisa existir antes)
CREATE SUBSCRIPTION sub_pedidos
    CONNECTION 'host=<host-origem> port=5432 dbname=<banco> user=<usuario-replicacao> password=<senha>'
    PUBLICATION pub_pedidos;
```

A replicação lógica **não replica** DDL (mudança de esquema) nem sequences automaticamente: você cuida disso na migração.

### Monitoramento

Quatro lugares para olhar quando algo parece estranho:

```sql title="quem está fazendo o quê agora"
-- consultas ativas e há quanto tempo rodam
SELECT pid, state, wait_event_type, wait_event,
       now() - query_start AS duracao,
       left(query, 80)     AS consulta
FROM pg_stat_activity
WHERE state <> 'idle'
ORDER BY duracao DESC;

-- quem está bloqueando quem
SELECT pid, pg_blocking_pids(pid) AS bloqueado_por, left(query, 60) AS consulta
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;
```

```sql title="saúde das tabelas e uso de índices"
-- linhas mortas e último autovacuum
SELECT relname, n_live_tup, n_dead_tup, last_autovacuum
FROM pg_stat_user_tables
ORDER BY n_dead_tup DESC
LIMIT 10;

-- índices que nunca foram usados desde o último reset das estatísticas
SELECT relname, indexrelname, idx_scan
FROM pg_stat_user_indexes
WHERE idx_scan = 0;
```

Cuidado ao apagar índice "sem uso": ele pode garantir uma constraint `UNIQUE`, ou só ser usado no fechamento do mês. Confira o período das estatísticas antes.

Para ter histórico e alerta, use o **postgres_exporter** com Prometheus e Grafana, ou o monitor do seu provedor de nuvem. Alertas que valem a pena: conexões perto do limite, atraso de replicação, disco enchendo, transação aberta há muito tempo e idade de transaction ID.

Ative também o log de consultas lentas:

```sql title="logar consultas lentas"
-- registra qualquer consulta acima de 500 ms
ALTER SYSTEM SET log_min_duration_statement = '500ms';
SELECT pg_reload_conf();
```

### Segurança

- **Autenticação**: prefira `scram-sha-256` (`password_encryption`). Evite `trust` e `md5`.
- **`pg_hba.conf`**: regra mais restritiva possível (rede e usuário). Ordem importa: vale a primeira que casar.
- **TLS** em toda conexão que cruza rede.
- **Menor privilégio**: um papel para a aplicação, outro para migração, outro só leitura. Nada de a app rodar como superusuário.

```sql title="papéis com privilégio mínimo"
-- papel de leitura reutilizável
CREATE ROLE somente_leitura NOLOGIN;
GRANT USAGE ON SCHEMA public TO somente_leitura;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO somente_leitura;
-- vale também para tabelas criadas no futuro
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO somente_leitura;

-- usuário de relatório herda o papel
CREATE ROLE relatorio LOGIN PASSWORD '<senha-forte>' IN ROLE somente_leitura;
```

**Row-Level Security (RLS)**: o banco filtra linhas por usuário/tenant, útil em sistemas multi-tenant.

```sql title="RLS por tenant"
ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;

-- cada sessão informa o tenant e só enxerga as próprias linhas
CREATE POLICY isolamento_tenant ON pedidos
    USING (tenant_id = current_setting('app.tenant_id')::bigint);
```

Donos da tabela e superusuários ignoram a RLS por padrão; teste com o papel real da aplicação.

## Usando na cloud

### O cardápio

Todos os grandes têm Postgres gerenciado. Os nomes mudam, a ideia é a mesma: você não cuida de SO, patch, backup e failover; em troca, perde acesso ao servidor e a algumas extensões.

| Nuvem | Serviço | Em uma linha |
|---|---|---|
| AWS | **RDS for PostgreSQL** | Postgres "puro" gerenciado, a opção mais direta |
| AWS | **Aurora PostgreSQL** | Compatível com Postgres, mas com armazenamento distribuído próprio da AWS |
| GCP | **Cloud SQL for PostgreSQL** | O equivalente do RDS no Google |
| GCP | **AlloyDB for PostgreSQL** | Compatível com Postgres, com engine e armazenamento próprios, foco em desempenho e análise |
| Azure | **Azure Database for PostgreSQL, Flexible Server** | Postgres gerenciado do Azure (o antigo *Single Server* foi descontinuado) |
| Terceiros | **Supabase** e **Neon** | Postgres como plataforma: Supabase com auth, API e storage; Neon com compute separado do storage, *branching* e escala até zero |

:::note Aurora e AlloyDB não são "Postgres puro"
São compatíveis com o protocolo e a maior parte do comportamento, mas a camada de armazenamento é proprietária. Isso traz recursos (failover rápido, réplicas baratas), mas também diferenças de comportamento e **lock-in**. RDS, Cloud SQL e Flexible Server ficam mais perto do Postgres community.
:::

### Gerenciado ou self-hosted?

| Situação | Tendência |
|---|---|
| Time pequeno, sem DBA | **Gerenciado**: backup, patch e failover resolvidos |
| Precisa de extensão exótica, controle de kernel ou disco | **Self-hosted** (ou um provedor que a ofereça) |
| Custo previsível em carga estável e alta | Self-hosted pode sair mais barato, mas o custo de gente conta |
| Requisito de compliance e disponibilidade | Gerenciado costuma facilitar a auditoria |
| Quer evitar lock-in ao máximo | Postgres puro (RDS, Cloud SQL, Flexible) ou self-hosted |

Gerenciado não significa "sem trabalho": você ainda modela, indexa, afina queries e planeja capacidade.

### Subindo e conectando

O caminho de criação varia, mas o formato é parecido. Exemplo na AWS com a CLI (os valores entre `< >` são seus; confira os parâmetros na documentação da versão atual da CLI):

```shell title="criar uma instância RDS PostgreSQL"
# senha: prefira --manage-master-user-password (guarda no Secrets Manager)
aws rds create-db-instance \
  --db-instance-identifier <nome-da-instancia> \
  --engine postgres \
  --db-instance-class <classe-da-instancia> \
  --allocated-storage <gb-de-disco> \
  --master-username <usuario-admin> \
  --manage-master-user-password \
  --multi-az \
  --storage-encrypted \
  --no-publicly-accessible \
  --vpc-security-group-ids <id-do-security-group>
```

A conexão é o `psql` de sempre, só que contra o endpoint do serviço e com TLS exigido:

```shell title="conectar com TLS"
# sslmode=verify-full valida certificado e nome do host (baixe o CA bundle do provedor)
psql "host=<endpoint-do-banco> port=5432 dbname=<banco> user=<usuario> sslmode=verify-full sslrootcert=<caminho-do-ca-bundle>"
```

Padrões que valem em qualquer nuvem:

- **Rede privada**: deixe o banco numa subnet privada (VPC/VNet), sem IP público, acessível só pela aplicação via security group/firewall. Para acesso de humanos, use bastion, VPN ou o proxy do provedor (Cloud SQL Auth Proxy, por exemplo).
- **Autenticação**: senha no gerenciador de segredos do provedor, ou autenticação por identidade (IAM) quando disponível, que evita senha de longa duração.
- **Infra como código**: Terraform, CloudFormation, Bicep. Banco criado no clique é banco que ninguém sabe recriar.

### Alta disponibilidade, réplicas e backups

- **Alta disponibilidade (HA)**: todos oferecem uma réplica **standby** em outra zona de disponibilidade com failover automático (no RDS é o *Multi-AZ*, no Cloud SQL é a opção *High availability*, no Flexible Server é *zone-redundant HA*). A standby de HA **não serve para leitura** na maioria dos casos e dobra o custo de compute. Verifique as exceções na documentação do serviço (algumas variantes de Multi-AZ no RDS expõem a standby para leitura).
- **Réplicas de leitura**: separadas do HA, escalam consulta de leitura e podem ficar em outra região. A replicação é assíncrona, então há **atraso**: leitura logo após escrever pode devolver dado velho. Se isso importa, leia do primário nesses fluxos.
- **Backups automáticos e PITR**: ligados por padrão na maioria, com janela de retenção configurável (confira o padrão e o máximo do seu serviço). Restaurar costuma **criar uma instância nova** em vez de reverter a existente.
- **Snapshots manuais**: viram a sua rede de segurança antes de uma migração arriscada. Considere copiá-los para outra região ou conta.
- **Janela de manutenção**: patches menores aplicados automaticamente; defina a janela num horário calmo. Upgrade de versão maior é decisão sua e precisa de teste.

### Custos e pegadinhas

Não vou cravar preços (mudam, variam por região e por modelo), mas estes são os itens que costumam pesar na fatura. Confira cada um na calculadora oficial do provedor:

- **Compute**: classe da instância, mais o dobro se tiver HA.
- **Armazenamento**: disco provisionado (em alguns serviços você paga pelo provisionado, não pelo usado) e IOPS adicionais, conforme o tipo de volume.
- **Backups e snapshots** que ultrapassam o espaço incluído, e snapshots manuais esquecidos.
- **Tráfego de saída** (*egress*) para a internet e entre regiões. Banco numa região e aplicação em outra é fatura e latência.
- **Réplicas** cobram como instâncias completas.
- **Proxy gerenciado** (RDS Proxy e similares) cobra à parte.

Pegadinhas operacionais:

- **Sem superusuário de verdade**: o admin do serviço é um papel poderoso, mas não é `SUPERUSER`. Algumas extensões e configurações ficam restritas.
- **Extensões limitadas**: só as da lista do provedor, em versões escolhidas por ele. Antes de se comprometer, confira a lista de extensões suportadas (`pgvector`, `PostGIS`, `pg_cron`, etc.) para a **sua** versão de Postgres.
- **Parâmetros via parameter group/flags**: você não edita o `postgresql.conf`; muda pelo mecanismo do serviço, e alguns exigem reinício.
- **Disco que cresce e não encolhe**: aumentar é fácil, reduzir geralmente exige migrar para uma instância nova.
- **Limite de conexões depende da classe** da instância: conexão é recurso, e a conta é por memória. Use pooler.
- **Failover reconecta**: o DNS do endpoint muda de alvo; a aplicação precisa reconectar com retry. Pool com conexões "mortas" é causa clássica de erro após failover.
- **Versão em fim de vida**: o provedor força o upgrade quando a versão sai de suporte. Acompanhe o calendário.

### Lock-in

O Postgres puro é portátil; o que prende é o **entorno**. Para manter a porta de saída aberta:

- Prefira recursos padrão do Postgres a extensões e APIs proprietárias do provedor.
- Cuidado com recursos exclusivos de Aurora, AlloyDB, Supabase (auth e API acoplados ao banco) ou Neon (branching).
- Mantenha migrações de esquema em código (Flyway, Liquibase, Prisma Migrate, Alembic).
- Teste a saída: exporte com `pg_dump` ou use replicação lógica para um Postgres fora do provedor de vez em quando.

### Neon e Supabase em uma linha cada

- **Neon**: Postgres serverless com compute separado do storage, escala até zero e *branches* de banco (ótimo para ambiente de preview). Atenção ao *cold start* quando o compute dorme e ao pooler embutido.
- **Supabase**: Postgres com autenticação, API automática, storage e realtime em volta. Ótimo para começar rápido; fica atento ao quanto da sua lógica passa a depender dessas peças (e ao uso pesado de RLS).

## Boas práticas

| Área | Faça | Evite |
|---|---|---|
| Consultas | `EXPLAIN (ANALYZE, BUFFERS)` antes de otimizar; `pg_stat_statements` ligado | Adivinhar gargalo |
| Índices | Parciais e de expressão quando couber; `CONCURRENTLY` em produção | Indexar toda coluna "por garantia" |
| Chaves estrangeiras | Indexar a coluna referenciadora | Deixar `JOIN` e `ON DELETE CASCADE` na unha |
| Conexões | Pooler (PgBouncer ou o do provedor) e `max_connections` modesto | Uma conexão por requisição sem pool |
| Vacuum | Autovacuum ligado e afinado nas tabelas quentes | Desligar para "ganhar velocidade" |
| Transações | Curtas, sem esperar usuário ou chamada externa dentro | `idle in transaction` por minutos |
| Migrações | Versionadas; `ADD COLUMN` sem default pesado; índice `CONCURRENTLY` | `ALTER TABLE` pesado em horário de pico sem teste |
| Backup | PITR ligado e restore testado periodicamente | Confiar só em "o provedor faz backup" |
| Segurança | `scram-sha-256`, TLS, papéis de privilégio mínimo, rede privada | App como superusuário, porta aberta para o mundo |
| Cloud | HA em produção, IaC, alertas, versão em suporte | Banco criado no clique e sem alarme de disco |
| Versão | Acompanhar o fim de suporte da versão maior | Ficar anos na mesma versão e fazer upgrade em pânico |

## Armadilhas clássicas em produção

- **Transação esquecida aberta** (`idle in transaction`): segura o `VACUUM`, acumula bloat e pode travar migrações. Configure `idle_in_transaction_session_timeout`.
- **Migração que trava a tabela**: `ALTER TABLE` pega lock forte, e uma consulta longa na frente faz **todo mundo** esperar na fila atrás dela. Use `SET lock_timeout` nas migrações e tente de novo se falhar.
- **Falta de `lock_timeout` + `CREATE INDEX` sem `CONCURRENTLY`**: bloqueia escritas durante a criação. Em tabela grande, vira incidente.
- **Bloat e autovacuum atrasado**: tabela com muito `UPDATE` incha, consultas ficam lentas e o disco enche. Monitore `n_dead_tup` e afine por tabela. `VACUUM FULL` trava a tabela inteira; prefira o `pg_repack` quando precisar compactar online.
- **Transaction ID wraparound**: se o autovacuum não consegue congelar linhas antigas, o banco chega a se proteger parando escritas. Alerte sobre a idade (`age(datfrozenxid)`) muito antes de virar emergência.
- **Estouro de conexões**: aplicação escalou para 50 pods, cada um com pool de 20. Faça a conta (pods vezes pool) contra o `max_connections`, ou ponha um PgBouncer no meio.
- **Slot de replicação abandonado**: um slot sem consumidor segura o WAL para sempre e **enche o disco**. Monitore `pg_replication_slots` e apague slots mortos.
- **`OFFSET` grande na paginação**: `OFFSET 100000` lê e descarta 100 mil linhas. Pagine por chave (*keyset pagination*: `WHERE id > <ultimo-id> ORDER BY id LIMIT 50`).
- **`NOT IN` com subconsulta e `NULL`**: um `NULL` no resultado faz o `NOT IN` não casar com nada. Prefira `NOT EXISTS`.
- **N+1 no ORM**: uma query por item de uma lista. O `pg_stat_statements` mostra isso como uma consulta com `calls` altíssimo.
- **`work_mem` generoso demais**: lembre que é por operação e por conexão. Valor alto com muitas conexões esgota a RAM e o *OOM killer* derruba o Postgres.
- **Estatísticas velhas depois de carga grande**: rode `ANALYZE` após importar muitos dados, senão o planner escolhe planos ruins.
- **Sequence e restore**: ao restaurar dados parcialmente ou replicar logicamente, as sequences podem ficar para trás e gerar erro de chave duplicada. Ajuste com `setval`.
- **Upgrade de versão maior sem ensaio**: teste `pg_upgrade` (ou dump/restore, ou replicação lógica) numa cópia, com extensões e carga reais.
- **Backup só no mesmo lugar do banco**: se o disco, a conta ou a região some, some junto. Guarde cópia em outro local e com credenciais separadas.

## Referências

- [Documentação oficial do PostgreSQL](https://www.postgresql.org/docs/current/)
- [Usando EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)
- [Tipos de índice](https://www.postgresql.org/docs/current/indexes-types.html)
- [Índices parciais](https://www.postgresql.org/docs/current/indexes-partial.html)
- [Rotina de VACUUM e autovacuum](https://www.postgresql.org/docs/current/routine-vacuuming.html)
- [pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html)
- [Particionamento de tabelas](https://www.postgresql.org/docs/current/ddl-partitioning.html)
- [Replicação lógica](https://www.postgresql.org/docs/current/logical-replication.html)
- [Backup e restore (pg_dump, PITR)](https://www.postgresql.org/docs/current/backup.html)
- [Row security policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [PgBouncer](https://www.pgbouncer.org/)
- [pgBackRest](https://pgbackrest.org/)
- [pgvector](https://github.com/pgvector/pgvector) e [PostGIS](https://postgis.net/)
- [Amazon RDS for PostgreSQL](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_PostgreSQL.html)
- [Amazon Aurora PostgreSQL](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.AuroraPostgreSQL.html)
- [Cloud SQL for PostgreSQL](https://cloud.google.com/sql/docs/postgres)
- [AlloyDB for PostgreSQL](https://cloud.google.com/alloydb/docs)
- [Azure Database for PostgreSQL, Flexible Server](https://learn.microsoft.com/azure/postgresql/flexible-server/)
- [Supabase](https://supabase.com/docs) e [Neon](https://neon.com/docs)
