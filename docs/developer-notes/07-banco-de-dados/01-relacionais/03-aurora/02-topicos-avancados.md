---
title: "Amazon Aurora: tópicos avançados"
description: "Aurora além do básico: Serverless v2, RDS Proxy, Blue/Green, clone e backtrack, parameter groups, I/O-Optimized, IAM auth, KMS, failover, custos e migração, com exemplos em CLI e Terraform."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [aurora, aws, mysql, postgresql, banco-de-dados, serverless, rds-proxy, terraform]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Depois do [guia rápido](./01-guia-rapido.md), aqui entra o que faz diferença em produção: dimensionar o **Serverless v2**, segurar conexões com o **RDS Proxy**, atualizar sem susto com **Blue/Green**, usar **clone** (e **backtrack**, no MySQL) para testar e desfazer erros, mexer nos **parameter groups**, escolher entre **Standard e I/O-Optimized**, autenticar com **IAM** e **Secrets Manager**, e manter a conta sob controle. Aurora já É cloud, então a seção "Usando na cloud" fala de operar na AWS e compara rapidamente com as alternativas de Azure e GCP.
:::

## Dicas avançadas

### Performance: o gargalo quase nunca é o que você pensa

Aurora não faz milagre com query ruim. Ele tira o peso de disco e replicação, mas SQL mal escrito continua sendo SQL mal escrito. Antes de subir a classe da instância, olhe o que está de fato esperando.

- **Performance Insights**: mostra *DB load* (sessões ativas médias) quebrado por *wait event*, SQL, host e usuário. Se a carga está em `CPU`, o problema é query ou falta de índice; se está em espera de I/O ou de lock, a história é outra. A AWS vem migrando esse recurso para o **CloudWatch Database Insights**; confira no console qual dos dois sua versão e região oferecem e quanto tempo de retenção é grátis.
- **Reader endpoint com consciência**: leitura de relatório vai para uma réplica (ou um *custom endpoint* dedicado), nunca para o writer.
- **Instância de relatório separada**: crie um custom endpoint só com réplicas maiores para analytics, assim uma query pesada não compete com o tráfego da aplicação.
- **Pool de conexões**: Aurora aguenta muita coisa, mas cada conexão custa memória. Pool no app, e RDS Proxy quando o número de clientes explode (veja abaixo).

```sql title="Postgres: top queries por tempo total (requer pg_stat_statements)"
-- Habilite a extensão uma vez por banco: CREATE EXTENSION pg_stat_statements;
SELECT calls,
       round(total_exec_time::numeric, 1) AS total_ms,
       round(mean_exec_time::numeric, 2)  AS media_ms,
       left(query, 80)                    AS query
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 10;
```

```sql title="MySQL: o que está rodando agora e há quanto tempo"
-- Útil quando a CPU dispara e você precisa achar o culpado rápido
SELECT id, user, time AS segundos, state, left(info, 80) AS query
FROM information_schema.processlist
WHERE command <> 'Sleep'
ORDER BY time DESC
LIMIT 10;
```

### Índices e modelagem

- **Índice composto** na ordem certa: igualdade primeiro, faixa depois. `WHERE cliente_id = ? AND criado_em > ?` pede `(cliente_id, criado_em)`.
- **Índice parcial** (Postgres) e **cobrindo** (`INCLUDE` no Postgres; no MySQL, inclua as colunas no índice) evitam ida à tabela.
- **Chave primária sequencial**: UUID aleatório como PK fragmenta o índice em InnoDB. Prefira UUID ordenável (v7) ou bigint.
- **Particionamento** ajuda a descartar dados velhos (`DROP PARTITION` é muito mais barato que `DELETE` gigante), mas só vale com tabela realmente grande.
- No Aurora MySQL, confira o plano com `EXPLAIN ANALYZE`; no Postgres, `EXPLAIN (ANALYZE, BUFFERS)`.

```sql title="Postgres: índice parcial para a fila de pendentes"
-- Só indexa o que importa: a tabela tem milhões de pedidos pagos, poucos pendentes
CREATE INDEX CONCURRENTLY idx_pedidos_pendentes
  ON pedidos (criado_em)
  WHERE status = 'PENDENTE';
```

### Configuração: parameter groups

Aurora tem **dois níveis** de parâmetros, e confundir os dois é erro clássico:

| Tipo | Vale para | Exemplos |
| --- | --- | --- |
| *Cluster parameter group* | O cluster inteiro | `binlog_format` (MySQL), `rds.force_ssl` (Postgres), `character_set_server`, `time_zone` |
| *DB parameter group* | Cada instância | `max_connections`, `work_mem`, `innodb_*` por instância |

- Os grupos **default** não podem ser editados: crie um grupo próprio e associe ao cluster ou à instância.
- Parâmetros **dinâmicos** aplicam na hora; os **estáticos** só depois de reiniciar a instância (o console mostra `pending-reboot`).
- Mude **uma coisa por vez** em homologação e meça. Valor "famoso" de blog não é regra.
- `max_connections` padrão depende da memória da classe; confira a fórmula na documentação da sua engine em vez de chutar.

```shell title="criar um cluster parameter group e ajustar um parâmetro"
# Cria o grupo (a família precisa bater com a engine e a versão major)
aws rds create-db-cluster-parameter-group \
  --db-cluster-parameter-group-name <meu-grupo-cluster> \
  --db-parameter-group-family <aurora-postgresql16> \
  --description "Parametros do meu cluster"

# Força SSL no lado do servidor. É estático em alguns casos: reinicie se pedir
aws rds modify-db-cluster-parameter-group \
  --db-cluster-parameter-group-name <meu-grupo-cluster> \
  --parameters "ParameterName=rds.force_ssl,ParameterValue=1,ApplyMethod=pending-reboot"
```

### Serverless v2: dimensionando as ACUs

- Uma **ACU** equivale a uma quantidade fixa de memória (a AWS documenta o valor atual) mais CPU e rede proporcionais.
- **Mínimo**: define a base sempre cobrada (enquanto ligada) e também o tamanho do *buffer cache* de partida. Mínimo baixo demais deixa a instância "fria" e lenta a cada pico.
- **Máximo**: é o seu teto de custo **e** de capacidade. Defina com folga, mas não infinito.
- O `max_connections` é derivado da capacidade **máxima**, não da atual.
- Mistura boa: **writer provisionado** estável + **réplicas Serverless v2** para picos de leitura, ou tudo Serverless em dev/homologação.
- Para ambiente de dev que dorme à noite, veja se sua versão suporta capacidade mínima 0 com pausa automática; ao retomar, a primeira conexão espera o *resume*.

Monitore a métrica `ServerlessDatabaseCapacity` e o `ACUUtilization` no CloudWatch: se vive colado no máximo, suba o teto; se nunca passa do mínimo, reduza.

### RDS Proxy

Um *proxy* gerenciado que mantém um pool de conexões com o banco e multiplexa as da aplicação.

- Resolve **tempestade de conexões** (Lambda, muitos pods, picos de autoscaling).
- Reduz o tempo de reconexão após **failover**, porque o proxy segura as conexões do cliente enquanto troca de writer.
- Integra com **Secrets Manager** (as credenciais ficam no proxy) e com **IAM** para autenticar o cliente no proxy.
- Cuidado com *pinning*: certas operações (variáveis de sessão, prepared statements em alguns drivers, `SET`) "grudam" a conexão do cliente numa conexão do banco e anulam a multiplexação. A métrica `DatabaseConnectionsCurrentlySessionPinned` mostra se isso está acontecendo.
- Tem custo próprio (cobrado pela capacidade do banco por hora, segundo a AWS). Confira a [página de preços](https://aws.amazon.com/rds/proxy/pricing/).

```shell title="apontar a aplicação para o proxy em vez do cluster"
# O endpoint do proxy substitui o endpoint do cluster na connection string
aws rds describe-db-proxies \
  --db-proxy-name <meu-proxy> \
  --query "DBProxies[0].Endpoint" --output text
```

### Backup, restore, clone e backtrack

- **Backup automático**: contínuo e incremental, com retenção que você define. Não impacta a performance e permite **PITR** até quase o último segundo dentro da janela.
- **Snapshot manual**: não expira; é o que você guarda antes de mudanças grandes. Pode ser copiado entre regiões e contas (snapshot criptografado precisa compartilhar também a chave KMS).
- **Restore cria um cluster novo**: restaurar nunca "volta" o cluster existente. Prepare-se para trocar o endpoint (ou o DNS) depois.
- **Clone rápido**: cria um cluster novo que **compartilha as páginas** do original via *copy-on-write*, então sobe em minutos independentemente do tamanho, e só paga storage do que diverge. Perfeito para homologação com dados reais, testar migração e rodar relatório pesado sem encostar na produção. Clone fica na mesma região e conta (ou compartilhada via RAM).
- **Backtrack** (somente **Aurora MySQL**): "rebobina" o cluster para um instante passado **sem restaurar**, útil para desfazer um `DELETE` ou `DROP` acidental. Precisa ser habilitado na criação do cluster, tem janela configurável, gera custo pelos change records e tem restrições (por exemplo, confira a compatibilidade com Global Database na documentação). Não existe no Aurora PostgreSQL; lá a saída é PITR ou clone.

```shell title="clonar o cluster para testar uma migração"
# Cria o cluster clone (só storage). Depois crie uma instância nele, como no guia rápido
aws rds restore-db-cluster-to-point-in-time \
  --source-db-cluster-identifier <cluster-origem> \
  --db-cluster-identifier <cluster-clone> \
  --restore-type copy-on-write \
  --use-latest-restorable-time
```

```shell title="backtrack: voltar o cluster 10 minutos (Aurora MySQL)"
# --use-earliest-time-on-point-in-time-unavailable evita erro se a janela for menor
aws rds backtrack-db-cluster \
  --db-cluster-identifier <meu-cluster> \
  --backtrack-to "<2026-12-05T10:00:00Z>"
```

:::warning Clone não é backup
O clone compartilha storage com a origem e depende da mesma conta e região. Backup de verdade é snapshot (de preferência copiado para outra região) e PITR.
:::

### Atualizações sem susto: Blue/Green

O **Blue/Green Deployment** cria um ambiente "verde" idêntico ao de produção ("azul"), mantido sincronizado por replicação. Você faz a mudança no verde (upgrade de major, troca de parameter group, alteração de schema compatível), testa e então faz o **switchover**, que costuma levar poucos segundos de indisponibilidade segundo a AWS.

- Serve para upgrades de versão major, mudança de parâmetros estáticos e mexidas de storage.
- Os endpoints do azul passam a apontar para o verde no switchover, então a aplicação nem precisa mudar a string de conexão.
- O verde custa o mesmo que o azul enquanto existir: apague depois.
- Verifique as limitações da sua engine (por exemplo, restrições com Global Database ou replicação lógica) na documentação.

```shell title="criar o ambiente verde com uma versão nova"
# Cria o verde já na versão alvo. Teste antes de fazer o switchover
aws rds create-blue-green-deployment \
  --blue-green-deployment-name <upgrade-major> \
  --source <arn-do-cluster-azul> \
  --target-engine-version <versao-alvo>

# Quando estiver validado: troca azul por verde
aws rds switchover-blue-green-deployment \
  --blue-green-deployment-identifier <id-do-deployment> \
  --switchover-timeout 300
```

### Monitoramento

- **CloudWatch**: `CPUUtilization`, `FreeableMemory`, `DatabaseConnections`, `AuroraReplicaLag`, `Deadlocks`, `VolumeReadIOPs` e `VolumeWriteIOPs` (estas duas são as que viram dinheiro no modo Standard).
- **Enhanced Monitoring**: métricas do sistema operacional com granularidade fina.
- **Logs**: exporte `error`, `slowquery` (MySQL) ou `postgresql` para o CloudWatch Logs e ative o slow log com limite sensato.
- **Eventos do RDS** (via SNS ou EventBridge): failover, reinício, manutenção. Alerte neles.
- **Alarmes mínimos**: CPU alta sustentada, memória baixa, replica lag, conexões perto do limite, e `ACUUtilization` perto de 100% no Serverless.

### Segurança

- **IAM authentication**: o cliente pede um token de curta duração e o usa como senha. Zero senha na aplicação, e o acesso passa a ser controlado por política IAM. Limite de novas conexões por segundo existe; para volume alto, prefira um pool ou o RDS Proxy.
- **Secrets Manager**: com `--manage-master-user-password`, o Aurora cria e **rotaciona** a senha master sozinho, guardando-a num segredo criptografado. Sua aplicação lê do segredo, nunca de variável de ambiente fixa.
- **KMS**: a criptografia em repouso é definida **na criação** do cluster e vale para storage, backups, snapshots e réplicas. Dá para migrar um cluster não criptografado via snapshot copiado com chave. Prefira uma **chave gerenciada pelo cliente** se precisa de controle e auditoria da chave, sabendo que perder acesso à chave significa perder o banco.
- **Rede**: cluster em **subnets privadas**, security group aceitando apenas a origem necessária, sem acesso público.
- **TLS**: exija SSL no servidor (`rds.force_ssl` no Postgres; `require_secure_transport` no MySQL) e valide o certificado no cliente.
- **Menor privilégio no banco**: usuário da aplicação sem `SUPERUSER`/`rds_superuser`. Crie usuários separados para app, migração e leitura.

```shell title="gerar token IAM e conectar no Postgres"
# O token vale por poucos minutos; use-o como senha
TOKEN=$(aws rds generate-db-auth-token \
  --hostname <endpoint-do-cluster-ou-proxy> \
  --port 5432 \
  --username <usuario-iam> \
  --region <regiao>)

# sslmode obrigatório com IAM
PGPASSWORD="$TOKEN" psql \
  "host=<endpoint> port=5432 dbname=<banco> user=<usuario-iam> sslmode=verify-full sslrootcert=<caminho-do-bundle-rds>"
```

```sql title="liberar o usuário para autenticar por IAM"
-- Postgres: concede o papel especial do RDS
CREATE USER <usuario_iam> WITH LOGIN;
GRANT rds_iam TO <usuario_iam>;

-- MySQL (rode no lugar do bloco acima)
-- CREATE USER '<usuario_iam>'@'%' IDENTIFIED WITH AWSAuthenticationPlugin AS 'RDS';
```

### Migração de MySQL e PostgreSQL

Caminhos comuns, do mais simples ao mais flexível:

1. **Snapshot do RDS para Aurora**: se você já está em RDS MySQL/Postgres, restaure o snapshot como cluster Aurora (ou crie uma réplica Aurora do RDS e promova).
2. **Dump e restore** (`mysqldump`/`pg_dump`): simples, mas exige janela de parada proporcional ao volume.
3. **Percona XtraBackup para S3** (Aurora MySQL): restaura um backup físico do MySQL direto do S3, bom para bancos grandes.
4. **AWS DMS** (*Database Migration Service*): carga inicial mais replicação contínua (CDC), com corte curto. Valide tipos, sequences e objetos que o DMS não migra.
5. **Replicação nativa**: Aurora MySQL pode ser réplica de um MySQL externo (binlog); Aurora PostgreSQL aceita replicação lógica.

Antes de migrar:

- Rode a **Schema Conversion Tool / DMS Schema Conversion** se a origem for outra engine (Oracle, SQL Server).
- Compare **versões e extensões** suportadas na documentação do Aurora.
- Faça **ensaio em clone** e meça tempo de carga e de corte.
- Planeje o **rollback**: mantenha a origem viva e, se possível, replicando de volta, até validar.

### Infra como código

Um cluster com Serverless v2, Secrets Manager e instância writer + réplica em Terraform. Trecho enxuto: falta VPC, subnet group e security group.

```hcl title="main.tf (trecho)"
resource "aws_rds_cluster" "app" {
  cluster_identifier          = "<nome-do-cluster>"
  engine                      = "aurora-postgresql"
  engine_version              = "<versao>"
  database_name               = "<banco>"
  master_username             = "<usuario-admin>"
  manage_master_user_password = true            # senha no Secrets Manager
  storage_encrypted           = true            # KMS (usa a chave padrão se omitir kms_key_id)
  db_subnet_group_name        = "<subnet-group>"
  vpc_security_group_ids      = ["<sg-xxxxxxxx>"]
  backup_retention_period     = 7               # dias de PITR
  deletion_protection         = true            # proteção contra apagar sem querer
  # storage_type = "aurora-iopt1"               # descomente para I/O-Optimized

  serverlessv2_scaling_configuration {
    min_capacity = 0.5                          # ACUs
    max_capacity = 8
  }
}

resource "aws_rds_cluster_instance" "app" {
  count              = 2                        # writer + 1 réplica em outra AZ
  identifier         = "<nome-do-cluster>-${count.index}"
  cluster_identifier = aws_rds_cluster.app.id
  instance_class     = "db.serverless"
  engine             = aws_rds_cluster.app.engine
  engine_version     = aws_rds_cluster.app.engine_version
}
```

No CloudFormation, o equivalente é `AWS::RDS::DBCluster` mais `AWS::RDS::DBInstance` com `DBInstanceClass: db.serverless` e `ServerlessV2ScalingConfiguration`. Os nomes exatos das propriedades mudam com a versão do provider; confira na documentação antes de aplicar.

## Usando na cloud

### Aurora já é cloud: o que você opera

Aurora só existe na AWS, então "usar na cloud" aqui significa operar bem o serviço. O que a AWS cuida: patch do sistema, storage replicado, backup contínuo, detecção de falha e failover. O que sobra para você: **dimensionamento, parâmetros, índices, custo, segurança de rede e teste de recuperação**.

### Alta disponibilidade e failover

- **Multi-AZ no Aurora = ter réplica em outra AZ.** O storage já está em 3 AZs, mas a **computação** só está onde você criou instâncias. Sem réplica, um failover recria a instância e demora bem mais.
- Defina **prioridades de promoção** (*failover priority*, de tier 0 a 15) para escolher qual réplica assume. Coloque réplicas do mesmo tamanho do writer nas primeiras prioridades, ou a promovida pode não aguentar a carga.
- Teste de verdade: `aws rds failover-db-cluster` em homologação mostra quanto tempo a **sua** aplicação leva para se recuperar (cache de DNS, pool, retry).
- Aplicação precisa de **retry com backoff** em erro de conexão e de *read-only* (após failover, uma conexão velha pode apontar para o antigo writer, agora réplica).
- **Global Database**: região secundária com leitura local e recuperação de desastre. Falhas planejadas usam *switchover* (sem perda); em desastre usa-se *failover* manual, e o RPO depende do lag naquele momento. O RTO real, medido no seu ambiente, vale mais que qualquer promessa de documentação.

```shell title="simular failover em homologação"
# Promove outra instância a writer. Meça o tempo até a aplicação voltar
aws rds failover-db-cluster \
  --db-cluster-identifier <cluster-de-homologacao> \
  --target-db-instance-identifier <instancia-que-vira-writer>
```

### Réplicas e escala

- Até 15 réplicas Aurora no mesmo cluster; **Auto Scaling de réplicas** (Application Auto Scaling) adiciona e remove réplicas por CPU ou conexões.
- Réplica Aurora **não escala escrita**: o writer continua único. Se a escrita é o gargalo, olhe índices, batch, filas ou outra arquitetura.
- Réplicas entre regiões via Global Database são mais robustas que réplicas "cross-region" tradicionais, porque a replicação acontece na camada de storage.
- Aurora também oferece **write forwarding** em réplicas secundárias (Global Database) para o app escrever no endpoint local; confira a consistência escolhida e a disponibilidade para a sua engine.

### Controle de custos

O que costuma entrar na fatura do Aurora, para você conferir no [AWS Pricing Calculator](https://calculator.aws/) com seus números:

| Item | Como é cobrado | Como controlar |
| --- | --- | --- |
| Instância | Por hora, pela classe (ou ACU-hora no Serverless v2) | Dimensionar certo; Reserved Instances ou Savings Plans para carga estável |
| Storage | Por GB usado no volume | Apagar dados e snapshots velhos; atenção ao storage que não encolhe sozinho |
| I/O (Standard) | Por requisição de I/O | Índices, cache, evitar *full scan*; considerar I/O-Optimized |
| Backup | Retenção acima do que o storage já cobre | Reduzir retenção, apagar snapshots manuais antigos |
| Transferência | Entre regiões e para a internet | Manter app e banco na mesma região/AZ |
| RDS Proxy, Backtrack, Performance Insights estendido | Cobrança própria | Ligar só onde precisa |
| Global Database | Instâncias e replicação na região extra | Só se há requisito real |

**Standard vs I/O-Optimized**: no Standard você paga instância mais storage mais I/O por requisição; no I/O-Optimized não há cobrança de I/O, mas instância e storage ficam mais caros. A AWS costuma indicar o I/O-Optimized quando o I/O passa de cerca de um quarto da fatura; **confirme esse critério na documentação atual** e calcule com seus dados reais.

```shell title="trocar para I/O-Optimized (e voltar)"
# Dá para alternar, mas há limite de frequência entre trocas: confira a doc
aws rds modify-db-cluster \
  --db-cluster-identifier <meu-cluster> \
  --storage-type aurora-iopt1 \
  --apply-immediately
# Para voltar ao Standard use --storage-type aurora
```

Truques para segurar a conta:

- **Tags de custo** em todo cluster e **AWS Budgets** com alerta.
- **Serverless v2** em dev/homologação com mínimo baixo, ou pausa automática quando suportada.
- **Compute Savings Plans / Reserved Instances** para o writer estável.
- **Graviton** (classes `r6g`, `r7g`, `t4g` e similares) costuma dar melhor custo-benefício; confirme suporte para sua versão de engine.
- **Clone no lugar de cluster permanente** de homologação: crie quando precisar, apague depois.
- Veja `VolumeReadIOPs`/`VolumeWriteIOPs` no CloudWatch e o **Cost Explorer** filtrando por uso de I/O antes de otimizar às cegas.

### Quando vale Aurora vs RDS vs self-hosted

- **Aurora**: produção séria na AWS, leitura pesada, necessidade de failover rápido, Global Database ou Serverless.
- **RDS comum**: carga previsível e orçamento menor; Multi-AZ clássico resolve boa parte dos casos.
- **Self-hosted em EC2**: só quando você precisa de uma extensão, versão ou controle que o serviço gerenciado não dá. Em troca, assume backup, HA, patch e plantão.

### Alternativas em outras clouds

Nenhuma é "o Aurora da Azure ou do GCP" de forma idêntica. A comparação é de ideia, não de equivalência recurso a recurso:

| Cloud | Serviço | Parecido com Aurora em quê | Diferença principal |
| --- | --- | --- | --- |
| Azure | Azure Database for PostgreSQL e MySQL (Flexible Server) | Gerenciado, HA entre zonas, réplicas de leitura, backup e PITR | Storage por servidor, mais próximo do RDS comum do que do Aurora |
| Azure | Azure SQL Database Hyperscale (outra engine) | Storage desacoplado e escala de leitura | Não é MySQL/Postgres |
| GCP | Cloud SQL (MySQL e PostgreSQL) | Gerenciado, HA regional, réplicas, backup e PITR | Equivalente ao RDS, não ao Aurora |
| GCP | AlloyDB for PostgreSQL | Compatível com Postgres, storage separado da computação, foco em performance e réplicas de leitura | Só Postgres; é a alternativa mais próxima da ideia do Aurora |
| GCP | Cloud Spanner | Escala horizontal e multi-região | Outro modelo e outra API; migração exige trabalho |

Na prática: se seu app roda em MySQL ou Postgres e você precisa sair da AWS, o caminho de menor atrito é migrar para um Postgres/MySQL gerenciado "normal" (RDS-like) ou para AlloyDB. Recursos exclusivos do Aurora (backtrack, Global Database, endpoints de cluster, clone) precisarão de substituto.

### Lock-in e plano de saída

- O **protocolo e o SQL** são portáteis; os recursos de **plataforma** não são (Serverless v2, Global Database, backtrack, clone, I/O-Optimized, endpoints).
- Evite dependências escondidas: funções `aws_s3` ou `aws_lambda` dentro do banco, importação de S3 por comando proprietário e *stored procedures* que chamam serviços da AWS.
- Faça um **exercício de saída**: um `pg_dump`/`mysqldump` ou DMS para um banco "puro" em homologação, a cada trimestre, prova que você consegue sair.
- Mantenha infraestrutura em Terraform e parâmetros versionados: reconstruir em outro lugar fica muito mais rápido.

## Boas práticas

| Área | O que fazer |
| --- | --- |
| Disponibilidade | Pelo menos 1 réplica em outra AZ; teste de failover em homologação; retry no cliente |
| Conexões | Pool no app; RDS Proxy para Lambda e picos; TTL de DNS baixo |
| Capacidade | Serverless v2 com mínimo e máximo calculados; alarme em `ACUUtilization` |
| Custo | Compare Standard vs I/O-Optimized; tags e Budgets; apague cluster e snapshot esquecidos |
| Segurança | Subnet privada; TLS obrigatório; IAM auth ou Secrets Manager; KMS na criação; menor privilégio |
| Backup | Retenção adequada, snapshot manual antes de mudanças, cópia em outra região, teste de restore |
| Mudança | Blue/Green para upgrades; parameter group próprio; uma alteração por vez |
| Observabilidade | Performance Insights/Database Insights, slow log, alarmes de lag e conexões |
| Portabilidade | Evitar funções exclusivas no SQL; exercício de saída periódico |
| Proteção | `deletion_protection` ligada em produção; sem `--skip-final-snapshot` |

## Armadilhas clássicas em produção

- **Achar que Aurora sem réplica é HA**: sem instância em outra AZ, o failover vira "recriar instância".
- **Conta de I/O no Standard**: um `SELECT` sem índice em tabela grande vira milhões de leituras cobradas.
- **Serverless v2 com mínimo alto e esquecido**: roda 24h cobrando a capacidade mínima. E com mínimo baixo demais, o banco "esfria" e sofre a cada pico.
- **`max_connections` do Serverless** derivado do máximo de ACU: reduzir o teto pode cortar conexões.
- **Lambda sem proxy**: cada invocação abre conexão e o banco cai por excesso delas.
- **DNS em cache**: pós-failover o app continua falando com o IP antigo por minutos.
- **Ler logo após escrever na réplica**: lag pequeno, mas existe. Leitura "minha escrita" vai ao writer.
- **Reader endpoint balanceia por conexão**: com pool longo, uma réplica pode ficar sobrecarregada e outra ociosa.
- **Restore não troca o endpoint**: o cluster restaurado é novo, com endpoint novo; planeje a troca.
- **Snapshot criptografado com chave KMS perdida ou sem compartilhamento**: não restaura em outra conta.
- **Parâmetro estático esperando reinício**: a mudança parece "não ter pegado" até alguém reiniciar a instância.
- **Upgrade de major sem ensaio**: use Blue/Green ou clone antes; extensões e planos de execução podem mudar.
- **Storage que só cresce**: apagar dados nem sempre reduz o volume cobrado imediatamente; confira como sua versão libera espaço antes de contar com isso.
- **Cluster esquecido**: clone de teste, verde do Blue/Green e snapshots manuais antigos geram cobrança silenciosa.
- **Backtrack ou PITR confundidos com backup**: nenhum protege contra apagar a conta, a região ou a chave KMS.

## Referências

- [Guia do usuário do Amazon Aurora](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/CHAP_AuroraOverview.html)
- [Aurora Serverless v2](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2.html)
- [Aurora Global Database](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html)
- [RDS Proxy com Aurora](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/rds-proxy.html)
- [Blue/Green Deployments](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/blue-green-deployments.html)
- [Clonagem de volumes do Aurora](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Aurora.Managing.Clone.html)
- [Backtrack no Aurora MySQL](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraMySQL.Managing.Backtrack.html)
- [Parameter groups do Aurora](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/USER_WorkingWithParamGroups.html)
- [Autenticação IAM de banco de dados](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/UsingWithRDS.IAMDBAuth.html)
- [Preços do Aurora](https://aws.amazon.com/rds/aurora/pricing/)
- [AWS Database Migration Service](https://docs.aws.amazon.com/dms/latest/userguide/Welcome.html)
- [Provider Terraform: aws_rds_cluster](https://registry.terraform.io/providers/hashicorp/aws/latest/docs/resources/rds_cluster)
- [AlloyDB for PostgreSQL (GCP)](https://cloud.google.com/alloydb/docs)
- [Azure Database for PostgreSQL](https://learn.microsoft.com/azure/postgresql/)
