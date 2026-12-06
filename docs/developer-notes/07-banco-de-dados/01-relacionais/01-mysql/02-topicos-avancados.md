---
title: "MySQL: tópicos avançados"
description: "MySQL além do básico: EXPLAIN, índices compostos, InnoDB, slow query log, replicação, backup, segurança e como rodar em RDS, Aurora, Azure e Cloud SQL sem tomar susto."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [mysql, banco-de-dados, innodb, performance, replicacao, cloud, aws, azure, gcp]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Depois do `docker run`, o MySQL de produção vive de quatro coisas: **índices certos** (provados com `EXPLAIN`), **InnoDB bem configurado**, **backup que você já testou restaurar** e **monitoramento** que avisa antes do usuário. Na cloud, quase sempre vale usar o serviço gerenciado (RDS, Aurora, Azure Database for MySQL ou Cloud SQL), mas com os olhos abertos para parâmetros, custos e lock-in. Esta nota assume que você já leu o [guia rápido](./01-guia-rapido.md).
:::

## Dicas avançadas

### Performance: leia o plano antes de chutar

Antes de mexer em qualquer configuração, descubra **o que o MySQL está fazendo** com a sua consulta. O `EXPLAIN` mostra o plano; o `EXPLAIN ANALYZE` (8.0.18 em diante) executa de verdade e mostra tempos reais.

```sql title="lendo o plano de execução"
-- Plano estimado (não executa a consulta)
EXPLAIN
SELECT * FROM pedidos WHERE cliente_id = 42 AND status = 'PAGO';

-- Plano com tempos reais (EXECUTA a consulta, cuidado com UPDATE/DELETE)
EXPLAIN ANALYZE
SELECT * FROM pedidos WHERE cliente_id = 42 AND status = 'PAGO';
```

O que olhar na saída:

| Coluna | Bom sinal | Sinal de alerta |
| ------ | --------- | --------------- |
| `type` | `const`, `eq_ref`, `ref`, `range` | `ALL` (varredura da tabela inteira) |
| `key` | nome do índice esperado | `NULL` (nenhum índice usado) |
| `rows` | poucas linhas estimadas | milhões para devolver 10 |
| `Extra` | `Using index` (índice cobre a consulta) | `Using filesort`, `Using temporary` |

:::tip Regra de ouro
Consulta lenta quase nunca se resolve mexendo no servidor. Resolve-se com **índice**, **menos colunas** (adeus `SELECT *`) e **menos linhas** (paginação por chave, não por `OFFSET` gigante).
:::

Paginação com `OFFSET` alto faz o MySQL ler e descartar tudo que vem antes. Paginar pela última chave vista é muito mais barato.

```sql title="paginação por chave (keyset)"
-- Ruim: lê 100000 linhas e joga fora
SELECT id, nome FROM clientes ORDER BY id LIMIT 20 OFFSET 100000;

-- Bom: continua de onde parou (o :ultimo_id vem da página anterior)
SELECT id, nome FROM clientes WHERE id > :ultimo_id ORDER BY id LIMIT 20;
```

### Índices e modelagem

**Índice composto** vale pela ordem das colunas (regra do *leftmost prefix*, "prefixo mais à esquerda"): um índice em `(cliente_id, status, criado_em)` serve para filtrar por `cliente_id`, ou `cliente_id + status`, mas **não** ajuda quem filtra só por `status`.

```sql title="índice composto: igualdade primeiro, intervalo/ordenação depois"
-- Consulta típica: pedidos de um cliente, por status, mais recentes primeiro
CREATE INDEX idx_pedidos_cliente_status_data
  ON pedidos (cliente_id, status, criado_em);

-- Esse índice atende bem:
SELECT id, total FROM pedidos
WHERE cliente_id = 42 AND status = 'PAGO'
ORDER BY criado_em DESC
LIMIT 20;
```

Dicas de ouro para montar índices:

- **Colunas de igualdade primeiro**, de intervalo (`>`, `BETWEEN`) e `ORDER BY` depois. Depois de um intervalo, as colunas seguintes do índice não filtram mais.
- **Índice de cobertura**: se o índice tem todas as colunas que a consulta pede, o MySQL nem toca na tabela (`Using index`).
- **Função na coluna mata o índice**: `WHERE DATE(criado_em) = '2026-12-05'` não usa índice em `criado_em`. Reescreva como intervalo.
- **Índice demais também dói**: cada índice custa espaço e deixa `INSERT`/`UPDATE` mais lentos. Remova os que ninguém usa.

```sql title="reescrevendo para usar o índice"
-- Ruim: a função em cima da coluna impede o índice
SELECT id FROM pedidos WHERE DATE(criado_em) = '2026-12-05';

-- Bom: intervalo aberto no fim
SELECT id FROM pedidos
WHERE criado_em >= '2026-12-05' AND criado_em < '2026-12-06';
```

No MySQL 8 existem dois recursos ótimos para mexer em índices com segurança:

```sql title="índice invisível: teste a remoção sem risco"
-- O otimizador passa a ignorar o índice, mas ele continua sendo mantido
ALTER TABLE pedidos ALTER INDEX idx_antigo INVISIBLE;

-- Se nada piorou depois de alguns dias, apague de vez.
-- Se piorou, é só voltar atrás (instantâneo):
ALTER TABLE pedidos ALTER INDEX idx_antigo VISIBLE;
```

```sql title="índice funcional (8.0.13+)"
-- Permite buscar por e-mail sem diferenciar maiúsculas de minúsculas
-- usando a expressão como chave do índice
CREATE INDEX idx_email_lower ON clientes ((LOWER(email)));
```

**Modelagem em InnoDB** tem uma particularidade: a tabela é **organizada pela chave primária** (índice clusterizado), e todo índice secundário carrega a PK junto. Consequências práticas:

- PK **curta e crescente** (`BIGINT AUTO_INCREMENT`) é o caminho feliz.
- `UUID` aleatório como PK causa inserções espalhadas, fragmentação e índices secundários inchados. Se precisar de UUID, use versões ordenáveis por tempo (UUIDv7) ou `UUID_TO_BIN(uuid, 1)` guardando em `BINARY(16)`.
- Use o menor tipo que cabe: `INT` em vez de `BIGINT` quando faz sentido, `DATETIME`/`TIMESTAMP` em vez de texto para datas, `DECIMAL` para dinheiro (nunca `FLOAT`).
- Sempre `utf8mb4` (o *collation* padrão do 8.x costuma ser `utf8mb4_0900_ai_ci`).

### Configuração: o pouco que realmente importa

O MySQL 8 já vem com bons padrões. Estes são os parâmetros que mais valem a atenção:

```ini title="my.cnf (trecho)"
[mysqld]
# Memória para dados e índices do InnoDB. Em servidor dedicado,
# o ponto de partida comum é algo entre 50% e 75% da RAM.
innodb_buffer_pool_size = <tamanho-em-gb>G

# Durabilidade: 1 = fsync a cada commit (seguro, padrão).
# Mudar para 2 ganha velocidade, mas pode perder ~1s de transações num crash do SO.
innodb_flush_log_at_trx_commit = 1

# Limite de conexões simultâneas. Não suba "só por garantia":
# cada conexão consome memória.
max_connections = <numero>

# Log de consultas lentas (veja a seção de monitoramento)
slow_query_log = ON
long_query_time = 1

# Charset padrão
character_set_server = utf8mb4
```

:::warning Não copie configuração de blog
Receita pronta de `my.cnf` da internet raramente serve para o seu hardware e carga. Mude **um parâmetro por vez**, meça antes e depois, e confira no manual da sua versão se o parâmetro ainda existe (o *query cache*, por exemplo, foi removido no 8.0).
:::

### Transações, bloqueios e *deadlocks*

- Transação **curta**: abrir transação, chamar API externa e só depois dar `COMMIT` segura lock à toa.
- O nível de isolamento padrão do InnoDB é `REPEATABLE READ`. Entenda que ele usa *gap locks* em alguns casos, o que pode gerar bloqueios que surpreendem.
- Acesse as linhas **sempre na mesma ordem** em todo o código para reduzir *deadlocks*. Eles vão acontecer de vez em quando; a aplicação deve **repetir a transação** quando receber o erro 1213.

```sql title="investigando bloqueios"
-- Último deadlock detectado (seção LATEST DETECTED DEADLOCK)
SHOW ENGINE INNODB STATUS\G

-- Quem está bloqueando quem (MySQL 8, via sys schema)
SELECT * FROM sys.innodb_lock_waits\G
```

### Backup e restore

Backup que nunca foi restaurado é **esperança**, não backup. Há três famílias:

| Tipo | Ferramenta | Quando usar |
| ---- | ---------- | ----------- |
| Lógico | `mysqldump`, MySQL Shell (`util.dumpInstance`) | bancos pequenos/médios, migrações entre versões |
| Físico | Percona XtraBackup, MySQL Enterprise Backup | bancos grandes, restore rápido |
| Snapshot | snapshot de disco/volume ou do serviço gerenciado | restore de instância inteira |

```shell title="dump lógico consistente de InnoDB"
# --single-transaction: snapshot consistente sem travar as tabelas
# --routines/--triggers/--events: leva procedures, triggers e eventos junto
# --set-gtid-purged=OFF: evita dor de cabeça ao restaurar em outro servidor
mysqldump -h <host> -u <usuario> -p \
  --single-transaction --routines --triggers --events \
  --set-gtid-purged=OFF \
  <banco> | gzip > backup-<banco>.sql.gz
```

```shell title="restaurar o dump"
# Cria o banco antes e restaura num ambiente de teste primeiro
gunzip -c backup-<banco>.sql.gz | mysql -h <host> -u <usuario> -p <banco>
```

Para **recuperação pontual** (*point-in-time recovery*, voltar para "ontem às 14h32"), você precisa do backup completo **mais** os *binary logs* (`binlog`). Restaura-se o completo e reaplica-se o binlog até o instante desejado com `mysqlbinlog`. Nos serviços gerenciados isso vem pronto, mas depende de a retenção de backup estar ligada.

:::danger Teste o restore
Agende um restore de teste periódico (mensal, por exemplo) num ambiente descartável e meça quanto tempo leva. É esse número que vale no dia do incidente, não o tamanho do arquivo de backup.
:::

### Monitoramento

O básico que todo MySQL em produção deveria ter ligado:

```sql title="slow query log em tempo de execução"
-- Liga sem reiniciar (persiste com SET PERSIST no 8.0+)
SET PERSIST slow_query_log = ON;
SET PERSIST long_query_time = 1;                 -- segundos
SET PERSIST log_queries_not_using_indexes = ON;  -- cuidado: pode gerar muito log
```

```shell title="resumir o slow log (Percona Toolkit)"
# Agrupa consultas parecidas e mostra as que mais custam no total
pt-query-digest /var/lib/mysql/<host>-slow.log | head -n 80
```

```sql title="top consultas pelo Performance Schema (via sys)"
-- As consultas que mais consomem tempo, já normalizadas
SELECT query, exec_count, total_latency, avg_latency
FROM sys.statement_analysis
ORDER BY total_latency DESC
LIMIT 10;
```

Métricas que valem alerta: uso de CPU e disco, **conexões ativas** versus `max_connections`, **atraso de replicação**, *buffer pool hit ratio*, `Threads_running` e espaço livre em disco (disco cheio derruba o MySQL e costuma corromper a sua noite).

### Replicação

A replicação do MySQL é **assíncrona** por padrão: o primário grava no *binary log* e as réplicas aplicam depois. Isso significa que a réplica pode estar **atrasada**.

```sql title="checando a saúde da réplica (8.0.22+)"
-- Procure Replica_IO_Running / Replica_SQL_Running = Yes
-- e Seconds_Behind_Source (atraso aproximado em segundos)
SHOW REPLICA STATUS\G
```

- Use **GTID** (`gtid_mode=ON`): facilita promover réplica e reconectar.
- **Leitura em réplica** serve para relatórios e consultas que toleram dado levemente velho. Se o usuário acabou de gravar e já vai ler, leia do primário (ou o dado "some" por alguns instantes).
- Existe replicação semissíncrona e o **Group Replication / InnoDB Cluster** para alta disponibilidade com mais garantias. Entenda o custo de latência antes de adotar.

### Alterando tabela grande sem derrubar o sistema

`ALTER TABLE` em tabela com milhões de linhas pode travar escritas. O MySQL 8 tem *online DDL* para muita coisa; peça explicitamente o algoritmo para falhar cedo se não for suportado.

```sql title="DDL online: falha em vez de travar silenciosamente"
-- ALGORITHM=INSTANT só mexe em metadados (ex.: adicionar coluna no fim, em muitos casos)
ALTER TABLE pedidos ADD COLUMN observacao VARCHAR(200), ALGORITHM=INSTANT;

-- Se não der INSTANT, tente INPLACE sem bloquear escritas
ALTER TABLE pedidos ADD INDEX idx_data (criado_em), ALGORITHM=INPLACE, LOCK=NONE;
```

Se a operação exigir recriar a tabela de forma incompatível com online DDL, ferramentas como **gh-ost** e **pt-online-schema-change** fazem a migração em segundo plano. Consulte a matriz de operações do manual da sua versão para saber o que é instantâneo.

### Segurança

```sql title="usuário de aplicação com o mínimo de privilégio"
-- Usuário que só conecta da rede da aplicação e exige TLS
CREATE USER 'app'@'<faixa-de-rede>' IDENTIFIED BY '<senha-forte>' REQUIRE SSL;

-- Só o que a aplicação precisa, só no banco dela
GRANT SELECT, INSERT, UPDATE, DELETE ON loja.* TO 'app'@'<faixa-de-rede>';

-- Migrações usam OUTRO usuário, com DDL
-- (CREATE, ALTER, INDEX, DROP) e rodam fora do horário de pico
```

- **Nunca** use `root` na aplicação; **nunca** `'%'` como host sem firewall por trás.
- Exija TLS (`require_secure_transport=ON`) e valide o certificado no cliente.
- Segredos (senhas) no gerenciador de segredos da cloud ou no cofre da sua empresa, nunca no repositório.
- Prevenção de *SQL injection*: **consultas parametrizadas** (`PreparedStatement`), sem concatenar string.
- Mantenha a versão atualizada: confira o ciclo de suporte da versão que você usa (8.0 tem fim de suporte comunitário previsto; veja as datas no site da Oracle).

## Usando na cloud

### O que cada nuvem oferece

| Nuvem | Serviço | Observação |
| ----- | ------- | ---------- |
| AWS | **Amazon RDS for MySQL** | MySQL "de verdade", gerenciado: backups, patches, Multi-AZ, réplicas |
| AWS | **Amazon Aurora MySQL** | compatível com MySQL, mas com **armazenamento distribuído próprio** e réplicas que compartilham o mesmo volume |
| Azure | **Azure Database for MySQL (Flexible Server)** | o modelo atual; confira no site se alguma modalidade antiga foi descontinuada |
| GCP | **Cloud SQL for MySQL** | MySQL gerenciado com HA regional e réplicas de leitura |

Todos falam o protocolo MySQL: sua aplicação conecta com o mesmo driver e a mesma string de conexão, só muda o host.

### Gerenciado ou self-hosted?

| Critério | Gerenciado | Self-hosted (VM/Kubernetes) |
| -------- | ---------- | --------------------------- |
| Backup, patch, failover | pronto, com configuração | você monta e opera |
| Controle fino (plugins, SO, parâmetros raros) | limitado | total |
| Acesso `SUPER`/ao SO | restrito | livre |
| Custo em escala pequena/média | geralmente compensa pelo tempo da equipe | mais barato só se houver quem opere bem |
| Custo em escala muito grande | pode pesar bastante | pode compensar, com time dedicado |

Regra prática: **se não tem DBA ou time de plataforma, vá de gerenciado**. Self-hosted vale quando você precisa de algo que o serviço não oferece ou o custo em grande escala justifica o time.

### RDS ou Aurora?

- **RDS for MySQL**: mais simples, mais próximo do MySQL "puro", bom ponto de partida e geralmente mais barato em carga pequena.
- **Aurora MySQL**: faz sentido quando você quer failover mais rápido, muitas réplicas de leitura e armazenamento que cresce sozinho. A cobrança tem componentes próprios (por exemplo, I/O, em algumas modalidades). Compare no calculador de preços da AWS com o **seu** padrão de uso antes de decidir.

### Como subir e conectar

Exemplo na AWS com a CLI. A ideia é igual nas outras nuvens: instância em **rede privada**, criptografia ligada, backup com retenção definida.

```shell title="criar um RDS for MySQL (AWS CLI)"
# --no-publicly-accessible: sem IP público (acesse por VPN, bastion ou a própria VPC)
# --storage-encrypted: criptografia em repouso
# --multi-az: standby em outra zona de disponibilidade para HA
# --backup-retention-period: dias de retenção de backup automático (habilita PITR)
aws rds create-db-instance \
  --db-instance-identifier <nome-da-instancia> \
  --engine mysql \
  --engine-version <versao-suportada> \
  --db-instance-class <classe-da-instancia> \
  --allocated-storage <gb> \
  --master-username <usuario-admin> \
  --manage-master-user-password \
  --db-subnet-group-name <subnet-group> \
  --vpc-security-group-ids <id-do-security-group> \
  --no-publicly-accessible \
  --storage-encrypted \
  --multi-az \
  --backup-retention-period <dias>
```

```shell title="conectar usando TLS"
# Baixe o bundle de certificados da sua nuvem (links na seção de referências)
mysql -h <endpoint-do-banco> -P 3306 -u <usuario> -p \
  --ssl-mode=VERIFY_IDENTITY --ssl-ca=<caminho-do-bundle-ca>.pem
```

Os equivalentes em outras nuvens seguem a mesma ideia (consulte a documentação do comando atual, pois flags mudam):

```shell title="Azure e GCP (esqueleto)"
# Azure: servidor flexível
az mysql flexible-server create \
  --resource-group <grupo> --name <nome-do-servidor> \
  --admin-user <usuario-admin> --admin-password <senha> \
  --high-availability <modo> --tier <tier> --sku-name <sku>

# GCP: instância Cloud SQL
gcloud sql instances create <nome-da-instancia> \
  --database-version=<versao> --tier=<tier> --region=<regiao> \
  --availability-type=REGIONAL
```

:::tip Conexão a partir de fora da rede
Em vez de abrir o banco para a internet, use **VPN**, *bastion host* com túnel SSH, ou os conectores gerenciados de cada nuvem (Cloud SQL Auth Proxy no GCP, por exemplo). Sempre com TLS.
:::

### Alta disponibilidade, réplicas e backups

- **Alta disponibilidade (HA)**: em todas as nuvens existe um modo com standby em outra zona e failover automático. É o que você liga para produção. Lembre que o failover **derruba as conexões por um tempo**: a aplicação precisa reconectar sozinha (e o pool precisa descartar conexões mortas).
- **Multi-AZ não é réplica de leitura**: o standby de HA normalmente não serve consultas. Para escalar leitura, crie **réplicas de leitura** e direcione relatórios a elas (lembrando do atraso de replicação).
- **Backup automático e PITR**: ligue, defina retenção e **teste restaurar para uma instância nova**. Restaurar nos serviços gerenciados costuma criar uma instância nova, não sobrescrever a antiga.
- **Backups entre regiões**: para recuperação de desastre, avalie réplica ou cópia de snapshot em outra região.
- **Atualizações de versão**: janelas de manutenção aplicam patches. Defina a janela fora do pico e acompanhe o fim de suporte da versão no site do provedor.

### Custos e pegadinhas

Não existe tabela de preços que dure; confira sempre o **calculador oficial** de cada nuvem. O que costuma pesar na conta:

- **Instância** ligada 24x7, e o dobro ao ativar HA (você paga o standby).
- **Armazenamento provisionado** e **IOPS** (em alguns tipos de disco, IOPS e vazão são cobrados à parte).
- **Réplicas de leitura**, cada uma é uma instância.
- **Retenção de backup** além do que a cota gratuita cobre, e snapshots manuais que ninguém apaga.
- **Tráfego de saída** (*egress*) e tráfego entre regiões.
- **Ambientes de dev/teste esquecidos** ligados. Desligue ou agende parada quando o serviço permitir.

Pegadinhas operacionais:

- **Grupo de parâmetros**: você não edita `my.cnf` direto; ajusta o *parameter group* (AWS), os parâmetros do servidor (Azure) ou as *flags* (GCP). Alguns exigem reinício.
- **Sem acesso `SUPER`**: algumas operações e *dumps* precisam de flags extras (`--set-gtid-purged=OFF` costuma resolver).
- **`max_connections` depende do tamanho da instância** (muitas vezes é calculado a partir da memória). Muitas conexões num banco pequeno derrubam tudo; use pool, e em AWS considere o **RDS Proxy**.
- **Armazenamento só cresce**: em vários serviços, reduzir o disco depois não é possível sem migrar. Provisione com cuidado, ou use *autoscaling* de storage quando existir.
- **Fuso horário e charset**: confira os padrões do serviço, não assuma que são iguais ao seu Docker local.
- **Failover muda o IP, não o endpoint**: sempre conecte pelo **nome DNS** (endpoint), nunca por IP, e respeite o TTL do DNS no cliente (cache de DNS agressivo na JVM, por exemplo, atrapalha).

### Lock-in

- **RDS, Azure e Cloud SQL**: MySQL padrão. Sair é relativamente fácil (dump/restore ou replicação para fora), e o lock-in é mais nas ferramentas ao redor (IAM, monitoramento, rede).
- **Aurora**: fala MySQL, mas o armazenamento, os recursos exclusivos (como certas funções de clone, *serverless* e *global database*) e a operação são da AWS. Migrar para fora é possível por dump ou replicação lógica, porém dá mais trabalho.
- Para manter a porta de saída aberta: use **SQL e tipos padrão**, evite extensões específicas do provedor no código, guarde o **esquema em migrações versionadas** (Flyway, Liquibase) e mantenha um dump lógico periódico fora da nuvem.

## Boas práticas

| Área | Checklist |
| ---- | --------- |
| Modelagem | PK curta e crescente; `utf8mb4`; `DECIMAL` para dinheiro; datas em UTC |
| Índices | criados a partir de consultas reais (`EXPLAIN`); igualdade antes de intervalo; sem índices sobrando |
| Consultas | sem `SELECT *` em código quente; paginação por chave; parâmetros em vez de concatenação |
| Conexões | pool com tamanho dimensionado (menos é mais); `max_connections` com folga; timeouts configurados |
| Transações | curtas; ordem consistente de acesso; *retry* em deadlock |
| Migrações | versionadas (Flyway/Liquibase); DDL online testado em cópia com volume parecido com o real |
| Backup | automático, com PITR; restore testado e cronometrado; cópia fora da conta/região |
| Segurança | usuário por aplicação, mínimo privilégio; TLS; sem exposição pública; segredos em cofre |
| Observabilidade | slow log ligado; alertas de conexão, atraso de réplica, CPU e disco |
| Cloud | HA ligada em produção; versão fixada e janela de manutenção definida; custos revisados todo mês |

## Armadilhas clássicas em produção

- **Pool de conexões gigante**: aplicação com 20 instâncias e pool de 50 cada soma mil conexões. O banco sofre mais com isso do que com a carga em si. Dimensione o pool pelo **total** de instâncias.
- **Esquecer o `COMMIT`** (ou deixar a transação aberta numa exceção): o lock fica e a fila de `UPDATE` cresce atrás dele. Use `try/finally` ou o gerenciador de transações do framework.
- **Coluna `VARCHAR` com `utf8` antigo**: emoji vira `?` ou o `INSERT` falha. Converta para `utf8mb4` (e reveja o tamanho dos índices).
- **Comparar tipos diferentes**: `WHERE telefone = 11999999999` com a coluna sendo `VARCHAR` obriga conversão e ignora o índice. Compare string com string.
- **`ORDER BY` + `LIMIT` sem índice adequado**: gera `Using filesort` em milhões de linhas.
- **`ALTER TABLE` direto em horário de pico**: pode travar escritas e encher a fila de conexões. Teste antes, prefira online DDL ou gh-ost.
- **`DELETE` gigante de uma vez**: gera uma transação enorme, trava e estoura o log. Apague em lotes (`DELETE ... LIMIT <n>` em loop) e dê pausas.
- **Réplica atrasada servindo leitura crítica**: o usuário grava e não vê o dado. Leia do primário logo após escrever.
- **Contar com `COUNT(*)` exato em tabela enorme a cada requisição**: guarde contadores ou use estimativas.
- **Disco enchendo por causa de binlog, slow log ou tabelas temporárias**: monitore espaço e defina retenção (`binlog_expire_logs_seconds`).
- **Backup nunca restaurado**: descobrir que o dump está corrompido no dia do incidente é clássico.
- **Failover sem a aplicação preparada**: conexões antigas ficam penduradas. Configure *timeouts*, validação de conexão no pool e *retry*.
- **Fuso horário misturado**: servidor em um fuso, aplicação em outro, `TIMESTAMP` convertendo sozinho. Padronize em UTC.
- **Atualizar versão major sem ensaio**: mudanças de autenticação, `sql_mode` e palavras reservadas quebram. Ensaie num clone com tráfego real simulado.

## Referências

- [MySQL 8.4 Reference Manual](https://dev.mysql.com/doc/refman/8.4/en/)
- [Otimização e EXPLAIN](https://dev.mysql.com/doc/refman/8.4/en/optimization.html)
- [Índices e otimização de índices](https://dev.mysql.com/doc/refman/8.4/en/optimization-indexes.html)
- [InnoDB: visão geral](https://dev.mysql.com/doc/refman/8.4/en/innodb-storage-engine.html)
- [Online DDL no InnoDB](https://dev.mysql.com/doc/refman/8.4/en/innodb-online-ddl.html)
- [Replicação no MySQL](https://dev.mysql.com/doc/refman/8.4/en/replication.html)
- [sys schema](https://dev.mysql.com/doc/refman/8.4/en/sys-schema.html)
- [Amazon RDS for MySQL](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_MySQL.html)
- [Amazon Aurora MySQL](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.AuroraMySQL.html)
- [Azure Database for MySQL](https://learn.microsoft.com/azure/mysql/)
- [Cloud SQL for MySQL](https://cloud.google.com/sql/docs/mysql)
- [Percona Toolkit](https://docs.percona.com/percona-toolkit/)
- [Percona XtraBackup](https://docs.percona.com/percona-xtrabackup/)
- [gh-ost](https://github.com/github/gh-ost)
