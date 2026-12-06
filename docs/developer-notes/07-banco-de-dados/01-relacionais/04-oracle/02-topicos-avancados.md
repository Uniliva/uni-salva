---
title: "Oracle Database: tópicos avançados"
description: "Oracle além do básico: ler plano de execução, AWR e ASH sem medo, índices, bind variables, PL/SQL, partitioning, Data Pump, RMAN, Data Guard, cloud (OCI, AWS, Azure, GCP), licenciamento como armadilha de custo e migração para Postgres."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [oracle, sql, plsql, performance, rman, data-guard, cloud, licenciamento, banco-de-dados]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Depois do [guia rápido](./01-guia-rapido.md), este é o "o que ninguém te conta até a produção quebrar": como descobrir **por que** uma query está lenta (plano, AWR, ASH), índices e *bind variables* que fazem diferença real, PL/SQL que não mata a performance, backup com RMAN, Data Guard, e a parte mais perigosa do Oracle: **licença e edições**. No fim, como ele roda na cloud (OCI, AWS, Azure, GCP) e por que tanta gente está migrando para Postgres.
:::

## Dicas avançadas

### Performance: plano de execução, AWR e ASH em uma explicação simples

Pense em três ferramentas, cada uma responde uma pergunta:

| Ferramenta | Pergunta que responde | Analogia |
| --- | --- | --- |
| **Plano de execução** | "Como o Oracle vai (ou foi) buscar os dados desta query?" | O mapa da rota |
| **ASH** (*Active Session History*) | "O que as sessões estavam fazendo **agora/ há pouco**, segundo a segundo?" | A câmera de segurança |
| **AWR** (*Automatic Workload Repository*) | "Como o banco se comportou **entre 14h e 15h de ontem**?" | O relatório de fechamento da hora |

O fluxo de investigação quase sempre é: **AWR/ASH** dizem *qual SQL* está sofrendo e *esperando o quê*; o **plano** diz *por que* ele é lento.

:::warning AWR e ASH são recursos licenciados
AWR, ASH e ADDM fazem parte do **Diagnostics Pack**, uma opção paga da Enterprise Edition. Consultar `v$active_session_history` ou gerar relatório AWR sem licença é um clássico de auditoria. Na Standard Edition 2 a alternativa é o **Statspack**. Veja a seção de licenciamento mais abaixo.
:::

#### Lendo um plano de execução

Gera o plano estimado (sem executar a query) e mostra formatado.

```sql title="plano estimado"
EXPLAIN PLAN FOR
SELECT * FROM pedido WHERE cliente_id = :cli AND status = 'ABERTO';

-- Mostra o plano que acabou de ser gravado
SELECT * FROM TABLE(DBMS_XPLAN.DISPLAY);
```

O plano **estimado** pode mentir. O que vale é o **plano real**, com linhas de verdade, comparado com o que o otimizador achava que ia acontecer:

```sql title="plano real com estatísticas de execução"
-- O hint pede ao Oracle para coletar linhas reais por etapa
SELECT /*+ GATHER_PLAN_STATISTICS */ COUNT(*)
FROM pedido
WHERE cliente_id = 42;

-- Mostra o plano do último cursor executado na sessão
-- E-Rows = estimativa do otimizador; A-Rows = o que realmente aconteceu
SELECT * FROM TABLE(DBMS_XPLAN.DISPLAY_CURSOR(format => 'ALLSTATS LAST'));
```

O que procurar no plano, em ordem de "cheiro ruim":

- **`TABLE ACCESS FULL`** numa tabela grande, quando você esperava um índice (nem sempre é erro: para ler 30% da tabela, full scan é o certo).
- **`E-Rows` muito diferente de `A-Rows`** (estimou 10, veio 1 milhão): estatísticas velhas ou dados muito desbalanceados. O otimizador escolheu o plano com base numa mentira.
- **`NESTED LOOPS` sobre muitas linhas** quando um `HASH JOIN` seria melhor (e o contrário).
- Seção `Predicate Information`: mostra se o filtro virou *access* (usou índice) ou *filter* (leu e depois descartou).

#### Perguntando para o ASH

Quem está consumindo o banco nos últimos 15 minutos e esperando o quê (exige licença do Diagnostics Pack):

```sql title="top SQLs e eventos de espera recentes"
-- Cada linha em ASH é uma amostra de 1 segundo de uma sessão ativa
-- Muitas amostras do mesmo sql_id = esse SQL domina o tempo do banco
SELECT sql_id,
       NVL(event, 'ON CPU') AS evento,
       COUNT(*)              AS amostras
FROM   v$active_session_history
WHERE  sample_time > SYSTIMESTAMP - INTERVAL '15' MINUTE
GROUP  BY sql_id, NVL(event, 'ON CPU')
ORDER  BY amostras DESC
FETCH FIRST 10 ROWS ONLY;
```

Com o `sql_id` na mão, busque o texto e o plano:

```sql title="do sql_id para o plano"
SELECT sql_text FROM v$sql WHERE sql_id = '<sql-id>';
SELECT * FROM TABLE(DBMS_XPLAN.DISPLAY_CURSOR('<sql-id>', NULL, 'ALLSTATS LAST'));
```

Eventos de espera mais comuns e o que costumam significar:

| Evento | Em português claro |
| --- | --- |
| `ON CPU` | Está trabalhando de verdade (CPU); procure SQL pesado ou excesso de *parse* |
| `db file sequential read` | Leitura de bloco por índice; normal em OLTP, ruim se for avalanche |
| `db file scattered read` | Full scan sendo lido do disco |
| `enq: TX - row lock contention` | Gente esperando lock de linha; transação aberta bloqueando outras |
| `log file sync` | Esperando o `COMMIT` ser gravado no redo; commit demais ou disco de redo lento |
| `library cache: mutex X` | Parse excessivo, geralmente por falta de *bind variables* |

#### Gerando um relatório AWR

```sql title="relatório AWR interativo"
-- Pergunta formato, intervalo de snapshots e nome do arquivo
-- Dica: compare uma hora "ruim" com uma hora "boa" do mesmo dia da semana
@?/rdbms/admin/awrrpt.sql
```

No relatório, olhe primeiro **Top 10 Foreground Events** e **SQL ordered by Elapsed Time**. O resto é detalhe até você precisar dele.

:::tip Sem licença de Diagnostics Pack
Dá para aprender muito só com `v$sql` (campos `elapsed_time`, `executions`, `buffer_gets`), `v$session` e o plano real via `DBMS_XPLAN`, que não dependem do pack. E o `SQL Monitor` (relatório de execução em tempo real) pertence ao Tuning Pack, também pago. Confira o que você pode usar com `SHOW PARAMETER control_management_pack_access`.
:::

### Estatísticas: o combustível do otimizador

O plano só é bom se o otimizador souber o tamanho e a distribuição dos dados. Normalmente o job automático do Oracle cuida disso, mas depois de uma carga grande vale forçar:

```sql title="coletar estatísticas de uma tabela"
BEGIN
  DBMS_STATS.GATHER_TABLE_STATS(
    ownname => 'UNI',
    tabname => 'PEDIDO',
    cascade => TRUE      -- inclui os índices
  );
END;
/
```

Nunca troque estatísticas "no escuro" em produção: se um plano bom virou ruim, o caminho é investigar (e, se precisar, travar o plano com *SQL Plan Management*), não sair coletando tudo.

### Índices e modelagem

Regras que resolvem a maior parte dos casos:

- **Índice B-tree** é o padrão e serve para igualdade e faixa. Em colunas compostas, a ordem importa: coloque primeiro as colunas usadas com `=` e depois as de faixa.
- **Índice em chave estrangeira**: Oracle **não cria** automaticamente. FK sem índice causa *full scan* em deletes do pai e pode gerar lock na tabela filha.
- **Não "enrole" a coluna indexada em função**: `WHERE TRUNC(criado_em) = ...` ignora o índice em `criado_em`. Use faixa ou crie um índice baseado em função.
- **Conversão implícita**: comparar coluna `VARCHAR2` com número faz o Oracle converter a **coluna**, e o índice vai embora. Sempre compare tipo com tipo.
- **Bitmap**: bom em colunas de baixa cardinalidade em DW/relatórios; péssimo em tabelas com muita escrita concorrente (trava blocos inteiros).
- **Índice invisível**: permite testar a remoção de um índice sem dropar de verdade.

```sql title="índice baseado em função e índice invisível"
-- Consulta por e-mail ignorando maiúsculas/minúsculas
CREATE INDEX ix_aluno_email_upper ON aluno (UPPER(email));

-- Agora esta query consegue usar o índice
SELECT * FROM aluno WHERE UPPER(email) = UPPER(:email);

-- Quer saber se um índice faz falta? Deixe invisível, observe e depois decida
ALTER INDEX ix_aluno_email_upper INVISIBLE;
-- Voltando atrás: ALTER INDEX ix_aluno_email_upper VISIBLE;
```

Modelagem: use `NUMBER` com precisão quando fizer sentido, `TIMESTAMP` quando precisar de hora com fração (o `DATE` do Oracle já guarda hora, mas só até segundos), e **não** use `VARCHAR2` para guardar datas ou números. Lembre que string vazia é `NULL`.

### Bind variables: a regra de ouro

Cada SQL com texto diferente precisa ser analisado (*hard parse*): validar, escolher plano, guardar no *shared pool*. Se você monta o SQL concatenando valores, cada valor gera uma query "nova" e o banco passa o tempo todo fazendo *parse* em vez de trabalhar. Além de lento, é a porta de entrada para SQL injection.

```sql title="sem bind versus com bind"
-- Ruim: cada id gera um SQL diferente no shared pool
SELECT * FROM pedido WHERE id = 1001;
SELECT * FROM pedido WHERE id = 1002;

-- Bom: um SQL só, reaproveitado (soft parse)
SELECT * FROM pedido WHERE id = :id;
```

Na aplicação, isso é só usar parâmetros (`PreparedStatement` em Java, parâmetros nomeados em qualquer driver). Em PL/SQL, variáveis PL/SQL em SQL estático já viram *bind* sozinhas; em SQL dinâmico use `USING`:

```sql title="SQL dinâmico com bind"
DECLARE
  v_total NUMBER;
BEGIN
  -- O nome da tabela não pode ser bind (use DBMS_ASSERT se vier de fora); o valor sim
  EXECUTE IMMEDIATE 'SELECT COUNT(*) FROM pedido WHERE status = :s'
    INTO v_total
    USING 'ABERTO';
END;
/
```

:::tip Exceção que existe
Em colunas com distribuição muito desigual (99% `ATIVO`, 1% `CANCELADO`), o plano ideal depende do valor. O Oracle tem *bind peeking* e *adaptive cursor sharing* para lidar com isso. Se um plano some e reaparece conforme o primeiro valor usado, é esse tema que você vai estudar.
:::

### PL/SQL: boas práticas

- **Pense em conjunto, não em linha**: um laço que faz `SELECT` ou `INSERT` linha a linha causa uma troca de contexto entre o motor PL/SQL e o motor SQL a cada iteração. Prefira um SQL só ou operações em lote (`BULK COLLECT` e `FORALL`).
- **Organize em packages**: agrupa procedures e functions, permite esconder o que é privado e compila com dependências melhores.
- **Trate exceção com intenção**: `WHEN OTHERS THEN NULL` esconde bug para sempre. Capture o específico, registre e relance com `RAISE`.
- **Use `%TYPE` e `%ROWTYPE`**: se a coluna mudar de tamanho, o código acompanha.
- **Evite lógica pesada em trigger**: triggers escondem comportamento e são fonte de lentidão e mutating table.
- **Cuidado com `COMMIT` dentro de procedure**: quem chama perde o controle da transação.

```sql title="processamento em lote com BULK COLLECT e FORALL"
DECLARE
  TYPE t_ids IS TABLE OF pedido.id%TYPE;
  v_ids t_ids;
  CURSOR c IS SELECT id FROM pedido WHERE status = 'PENDENTE';
BEGIN
  OPEN c;
  LOOP
    -- Busca em blocos de 1000 para não estourar a memória (PGA)
    FETCH c BULK COLLECT INTO v_ids LIMIT 1000;
    EXIT WHEN v_ids.COUNT = 0;

    -- Um único envio ao motor SQL para o bloco inteiro
    FORALL i IN 1 .. v_ids.COUNT
      UPDATE pedido SET status = 'PROCESSADO' WHERE id = v_ids(i);

    COMMIT;  -- por bloco, para não segurar undo gigante
  END LOOP;
  CLOSE c;
END;
/
```

:::warning Commit por bloco tem preço
Commitar no meio do laço evita transação gigante, mas se o processo cair no meio, você fica com processamento parcial. Desenhe a rotina para ser **reexecutável** (o filtro `status = 'PENDENTE'` acima faz isso).
:::

### Partitioning

Particionar é dividir uma tabela grande em pedaços (partições) pelo valor de uma coluna. Ganhos: o otimizador **ignora partições** que a query não precisa (*partition pruning*) e manutenção vira operação barata (apagar um mês inteiro é `DROP PARTITION`, não um `DELETE` de milhões de linhas).

```sql title="partição por intervalo mensal"
-- INTERVAL cria as partições novas automaticamente conforme os dados chegam
CREATE TABLE lancamento (
  id        NUMBER GENERATED ALWAYS AS IDENTITY,
  data_mov  DATE NOT NULL,
  valor     NUMBER(15,2)
)
PARTITION BY RANGE (data_mov)
INTERVAL (NUMTOYMINTERVAL(1, 'MONTH'))
(PARTITION p_inicial VALUES LESS THAN (DATE '2026-01-01'));

-- Índice local: um pedaço de índice por partição, manutenção mais simples
CREATE INDEX ix_lanc_data ON lancamento (data_mov) LOCAL;

-- Apaga um mês antigo em segundos, sem DELETE
ALTER TABLE lancamento DROP PARTITION FOR (DATE '2026-02-15');
```

Tipos comuns: **range** (datas), **list** (região, status), **hash** (espalhar carga). Para a pruning funcionar, a query precisa filtrar pela **chave de partição**.

:::warning Partitioning é opção paga
Na Enterprise Edition, o **Partitioning** é uma opção licenciada à parte (verifique a situação atual na lista de preços e na documentação de licenciamento da sua versão). Não está na Standard Edition 2. Em serviços como o Autonomous Database, a opção já vem incluída.
:::

### Configuração

- **Memória**: o Oracle usa a **SGA** (memória compartilhada: cache de blocos, shared pool) e a **PGA** (memória por sessão: ordenações, hash joins). Em geral deixe o gerenciamento automático (`SGA_TARGET`/`PGA_AGGREGATE_TARGET`) e só ajuste com evidência de AWR.
- **Parâmetros**: prefira `ALTER SYSTEM SET ... SCOPE=BOTH` (vale agora e após reinício) e **anote** o que mudou e por quê.
- **Undo**: `UNDO_RETENTION` e tamanho do tablespace de undo definem até onde dá para voltar no tempo e quanto tempo uma query longa consegue ler dado consistente (`ORA-01555: snapshot too old` aparece quando falta).
- **Pool de conexões**: o Oracle prefere **poucas conexões bem aproveitadas**. Use pool no cliente (HikariCP, UCP) e dimensione pelo banco, não pela quantidade de threads da aplicação. Para muitas aplicações com picos curtos existe o **DRCP** (*Database Resident Connection Pooling*).

```sql title="inspecionar e ajustar parâmetros"
-- Ver valor atual
SHOW PARAMETER sga_target

-- Alterar (confirme se o parâmetro é dinâmico antes)
ALTER SYSTEM SET undo_retention = 1800 SCOPE=BOTH;  -- segundos
```

### Backup e restore

#### RMAN

O **RMAN** (*Recovery Manager*) é a ferramenta oficial de backup físico do Oracle. Pré-requisito número um: o banco precisa estar em **`ARCHIVELOG`**, senão você só recupera até o último backup (sem recuperação até um instante).

```sql title="verificar o modo de arquivamento"
SELECT log_mode FROM v$database;
-- Esperado em produção: ARCHIVELOG
```

```shell title="backup completo com RMAN"
# Conecta no banco local como sysdba (por autenticação do sistema operacional)
rman target /

# Dentro do RMAN:
#   backup do banco inteiro + redo arquivado; apaga archives já protegidos
#   BACKUP DATABASE PLUS ARCHIVELOG;
#   DELETE OBSOLETE;       -- aplica a política de retenção
#   LIST BACKUP SUMMARY;   -- confere o que existe
```

O backup que nunca foi restaurado é uma esperança, não um backup. Teste:

```shell title="validar sem restaurar de verdade"
# Lê os backups e confere se dá para restaurar (não escreve nada)
# RESTORE DATABASE VALIDATE;

# Simula a restauração e mostra os arquivos que seriam usados
# RESTORE DATABASE PREVIEW;
```

:::tip Flashback para "desfazer" erro humano
Apagou linhas sem querer? Antes de pensar em restore, tente o **Flashback Query**, que lê a tabela como ela estava no passado (limitado pelo undo disponível):

```sql
-- Como estava a tabela 15 minutos atrás
SELECT * FROM aluno AS OF TIMESTAMP (SYSTIMESTAMP - INTERVAL '15' MINUTE);
```
:::

#### Data Pump

O **Data Pump** (`expdp` e `impdp`) é o backup **lógico**: exporta objetos e dados em arquivos `.dmp`. Serve para mover schema entre bancos, copiar ambiente de homologação e migrar versão, **não** para substituir o RMAN.

```shell title="exportar e importar um schema"
# 1) No banco, crie um DIRECTORY apontando para uma pasta do servidor:
#    CREATE DIRECTORY dp_dir AS '<caminho-no-servidor>';
#    GRANT READ, WRITE ON DIRECTORY dp_dir TO uni;

# Exportar o schema UNI
expdp uni/<senha>@//<host>:1521/<service-name> \
  schemas=UNI directory=dp_dir dumpfile=uni_%U.dmp logfile=exp_uni.log

# Importar em outro banco, trocando o nome do schema de destino
impdp uni_novo/<senha>@//<host>:1521/<service-name> \
  directory=dp_dir dumpfile=uni_%U.dmp logfile=imp_uni.log \
  remap_schema=UNI:UNI_NOVO
```

O arquivo vive **no servidor** do banco (no diretório do `DIRECTORY`), não na sua máquina. Em serviços gerenciados isso muda: veja a seção de cloud.

### Alta disponibilidade e recuperação de desastre

| Recurso | O que faz | Observação |
| --- | --- | --- |
| **Data Guard** | Mantém uma réplica **standby** aplicando o redo do primário | Failover/switchover para desastre e manutenção. Incluído na Enterprise Edition |
| **Active Data Guard** | Standby aberto para **leitura** enquanto aplica redo | Opção paga; é como você "tem réplica de leitura" no Oracle |
| **RAC** | Várias instâncias no mesmo banco (escala e tolerância a falha de nó) | Só Enterprise (opção paga); desde a 19c não existe na Standard Edition 2 |
| **Multitenant** | Muitos PDBs em um CDB | Clonagem rápida; mais de um PDB por CDB é opção licenciada |

Data Guard em duas linhas de ideia: o primário envia o **redo** para o standby, que o aplica continuamente. Modos de proteção (máxima performance, disponibilidade, proteção) trocam latência de commit por risco de perda de dados. Gerencie pelo **broker**:

```shell title="consultar o estado do Data Guard"
# DGMGRL é o cliente do Data Guard Broker
dgmgrl sys@<tns-do-primario>

# Dentro dele:
#   SHOW CONFIGURATION;                   -- visão geral e saúde
#   VALIDATE DATABASE <nome-do-standby>;  -- pronto para switchover?
#   SWITCHOVER TO <nome-do-standby>;      -- troca planejada de papéis, sem perda
```

Diferença que importa: **switchover** é troca planejada (sem perda de dados); **failover** é o primário morreu e você promove o standby (pode perder transações, dependendo do modo).

### Monitoramento

Consultas "primeiros socorros" que cabem no bolso:

```sql title="quem está bloqueando quem"
-- Sessões esperando lock e quem as segura
SELECT s.sid, s.serial#, s.username, s.blocking_session, s.event, s.sql_id
FROM   v$session s
WHERE  s.blocking_session IS NOT NULL;
```

```sql title="uso de espaço por tablespace"
-- Quando o tablespace enche, o INSERT começa a falhar (ORA-01653 e parentes)
SELECT tablespace_name,
       ROUND(SUM(bytes) / 1024 / 1024) AS mb_alocados
FROM   dba_data_files
GROUP  BY tablespace_name;
```

Acompanhe sempre: espaço (tablespaces, FRA, disco de archive), sessões, tempo de commit, lag do standby, backups com sucesso e o **alert log** (o diário do banco, no diretório ADR). Quem tem licença usa o Oracle Enterprise Manager ou Cloud Control; quem não tem costuma ligar o `v$` em Prometheus (via *oracledb_exporter*) e alertar no Grafana.

### Segurança

- **Menor privilégio**: a aplicação conecta com usuário de schema próprio, nunca com `SYSTEM` ou `SYS`. Dê só `CREATE SESSION` e os `GRANT` de objetos necessários (use *roles*).
- **Perfis de senha** (`CREATE PROFILE`): expiração, tentativas de login e complexidade.
- **Criptografia**: o **TDE** (*Transparent Data Encryption*) cifra tablespaces em repouso; ele faz parte da opção **Advanced Security**, paga em on-premises. Na rede, ative criptografia (TLS ou *native network encryption*).
- **Auditoria**: use a **Unified Auditing** e audite o que importa (logins falhos, mudanças de privilégio, DDL em produção).
- **Segredos**: nada de senha em arquivo de código. Use cofre de segredos da cloud ou Oracle Wallet.
- **Patches**: a Oracle libera correções de segurança **trimestralmente** (*Release Updates*, ciclo de CPU). Banco sem patch por anos é incidente esperando para acontecer.

```sql title="usuário de aplicação com mínimo de privilégios"
-- Role com só o que a aplicação precisa
CREATE ROLE r_app_pedidos;
GRANT SELECT, INSERT, UPDATE ON uni.pedido TO r_app_pedidos;

CREATE USER app_pedidos IDENTIFIED BY "<senha-forte>" PROFILE DEFAULT;
GRANT CREATE SESSION TO app_pedidos;
GRANT r_app_pedidos TO app_pedidos;
```

## Edições e licenciamento: a armadilha de custo

O Oracle é o banco em que **o erro mais caro não é técnico, é contratual**. Resumão do cenário (valores e regras mudam, confirme sempre na lista de preços e nas "Licensing Information" da sua versão):

| Edição | Para quem | Pontos de atenção |
| --- | --- | --- |
| **Free** | Estudo, desenvolvimento, protótipo | Limites de CPU, memória e dados; leia os termos de uso |
| **Standard Edition 2 (SE2)** | Bancos pequenos e médios | Limite de sockets/threads por servidor; sem RAC (a partir da 19c); sem a maioria das opções |
| **Enterprise Edition (EE)** | Missão crítica | Todos os recursos de base; opções e packs são **comprados à parte** |

Onde o dinheiro vaza:

- **Packs e opções "ligados sem querer"**: na EE, muita coisa está **instalada e acessível**, mas usar sem licença é infração. Diagnostics Pack (AWR/ASH), Tuning Pack, Partitioning, Advanced Security, Active Data Guard, Advanced Compression... Um DBA entusiasmado consultando `dba_hist_*` já bastou para auditoria. Existe a visão `DBA_FEATURE_USAGE_STATISTICS` que registra o que foi usado, e o parâmetro `control_management_pack_access` para desligar os packs de gestão.
- **Contagem por núcleo**: a licença Processor é por **núcleo de CPU** (com fator de conversão por arquitetura). Mais núcleo no servidor, mais licença.
- **Virtualização**: em VMware e similares, a Oracle costuma exigir licenciar **todos os hosts** onde a VM *pode* rodar (política de *soft partitioning*). É o caso clássico de conta de seis ou sete dígitos. Confirme a política atual com a Oracle ou com um especialista em *license management* **antes** de virtualizar.
- **Cloud de terceiros**: AWS e Azure têm regra própria de contagem de vCPU para licenças BYOL (a política "Licensing Oracle Software in the Cloud Computing Environment" é o documento a ler). Não assuma que 1 vCPU é 1 núcleo licenciado.
- **Auditoria (LMS)**: a Oracle faz auditorias de licença e as regras de interpretação são complexas. Guarde evidências do que foi contratado e do que está instalado.
- **Suporte anual**: além da licença, paga-se **suporte** todo ano (um percentual do valor da licença, confirme no contrato), e ele costuma reajustar.

:::danger Licença é parte da arquitetura
Antes de decisões como "vamos ligar réplica de leitura", "vamos particionar" ou "vamos migrar para uma VM maior", pergunte: **isso exige opção paga?** Faça esse custo entrar no desenho, não na auditoria.
:::

Como se proteger: inventário atualizado de instâncias e opções, `control_management_pack_access` coerente com o contratado, revisão antes de qualquer mudança de hardware, e, para custo previsível, considerar serviço gerenciado com **licença incluída** (veja abaixo).

## Usando na cloud

### Panorama

| Cloud | Oracle gerenciado "de verdade" | Alternativas |
| --- | --- | --- |
| **OCI** (Oracle Cloud) | **Autonomous Database**, **Base Database Service**, **Exadata Database Service** (Cloud@Customer também) | É a casa do Oracle: tudo integrado, mais barato em licença |
| **AWS** | **Amazon RDS for Oracle**, **RDS Custom for Oracle**, **Oracle Database@AWS** | Oracle em EC2 (você administra tudo) |
| **Azure** | **Oracle Database@Azure** (serviços Oracle rodando em datacenter Azure) | Oracle em VM (imagens prontas no marketplace) |
| **GCP** | **Oracle Database@Google Cloud**, **Bare Metal Solution** | Oracle em Compute Engine |

:::warning Verifique regiões e catálogo
Os serviços *Database@* (Oracle Exadata/Autonomous dentro de datacenter de outra cloud) são relativamente novos e a disponibilidade varia por região. Confirme na página oficial de cada provedor antes de planejar.
:::

### OCI: Autonomous Database

É o Oracle que se administra sozinho: *patching*, backup, *tuning* e escala são automáticos. Você recebe um banco e usa. Tem variações por carga de trabalho (transacional, analítica, JSON, APEX) e opções de implantação (*serverless* ou em infraestrutura dedicada). Existe um nível **Always Free** com limites para estudo; confira os valores atuais na página de preços.

Para conectar, em geral usa-se uma **carteira (wallet)** com credenciais e TNS, ou TLS sem carteira se você configurar a lista de acesso:

```shell title="conectar no Autonomous com SQLcl e wallet"
# Baixe a wallet no console e descompacte; ela traz o tnsnames.ora
# O alias (ex.: <nome-do-banco>_high) vem de lá: _high, _medium e _low
# mudam a prioridade de recursos e o paralelismo
sql admin/<sua-senha>@<nome-do-banco>_high \
  -cloudconfig <caminho-da-wallet>.zip
```

Pontos de atenção:

- Você **não tem acesso SYSDBA nem ao sistema operacional**. O usuário `ADMIN` é o mais poderoso e algumas coisas são restritas.
- A carga de dados costuma ser via Data Pump com **Object Storage** (`impdp` com `credential` e URL do bucket) ou com `DBMS_CLOUD`.
- Cobrança por **ECPU/OCPU** consumido; o *auto scaling* é prático e também pode surpreender na fatura. Defina limites e alertas.

### OCI: Base Database e Exadata Cloud

- **Base Database Service**: Oracle em VM ou bare metal na OCI, com automação de backup e patch, mas você ainda administra o banco (tuning, usuários, tamanho). Dá controle quase total.
- **Exadata Database Service**: hardware **Exadata** (storage inteligente, RAC, rede dedicada) como serviço. É para carga pesada e consolidação. O preço é de quem precisa daquilo: faça a conta antes.
- Em ambos há a escolha do **modelo de licença** (veja abaixo).

### BYOL versus licença incluída

| Modelo | Como funciona | Quando compensa |
| --- | --- | --- |
| **BYOL** (*Bring Your Own License*) | Você usa licenças Oracle que já possui e paga só a infraestrutura | Empresa com licenças perpétuas e suporte em dia; migrando on-premises para a cloud |
| **Licença incluída** | A licença vem embutida no preço por hora do serviço | Quem não tem licença, tem carga variável ou precisa de previsibilidade; evita compra grande de entrada |

A comparação certa é **custo total em 3 a 5 anos**: BYOL pode ser bem mais barato se você já tem licença e suporte pagos, mas lembre que o suporte anual continua. Licença incluída parece cara por hora, só que acaba sendo mais barata quando a carga é pequena ou intermitente. Faça a conta com o simulador de preços do provedor (veja as referências) em vez de confiar em regra de bolso.

### AWS: RDS for Oracle

O RDS cuida de instalação, backup automático, patch, *Multi-AZ* e monitoramento. Em troca, você **não tem acesso ao sistema operacional nem `SYSDBA`**; operações administrativas passam pelo pacote `rdsadmin` e pelo console/API.

- **Edições**: Standard Edition 2 e Enterprise Edition. Os modelos de licença disponíveis (incluída ou BYOL) variam por edição e por versão: confirme na documentação atual do RDS.
- **Multi-AZ**: standby em outra zona de disponibilidade, com *failover* automático e sincronização gerenciada pela AWS.
- **Réplicas de leitura**: existem para Oracle, mas costumam exigir EE e as licenças correspondentes (Active Data Guard). Verifique requisitos antes.
- **RDS Custom for Oracle**: você ganha acesso ao SO e ao banco (para ERPs e customizações), em troca de mais responsabilidade.
- **Dados**: Data Pump funciona via `DATA_PUMP_DIR` e integração com S3; o `expdp` da sua máquina conecta pela rede, mas o arquivo fica no storage do RDS.

```shell title="criar uma instância RDS for Oracle (esqueleto)"
# O modelo de licença (license-included ou bring-your-own-license)
# e a edição (oracle-se2, oracle-ee) mudam o preço e as opções disponíveis
aws rds create-db-instance \
  --db-instance-identifier <nome-da-instancia> \
  --engine oracle-se2 \
  --license-model <license-included-ou-bring-your-own-license> \
  --db-instance-class <classe-da-instancia> \
  --allocated-storage <gb> \
  --master-username <usuario-admin> \
  --master-user-password "<senha>" \
  --backup-retention-period <dias> \
  --multi-az \
  --storage-encrypted \
  --no-publicly-accessible \
  --db-subnet-group-name <grupo-de-subnets> \
  --vpc-security-group-ids <id-do-security-group>
```

Em seguida, conecte pelo endpoint do RDS:

```shell title="conectar no RDS for Oracle"
# <endpoint-rds> aparece no console; o nome do banco padrão costuma ser ORCL,
# mas confirme no que você definiu na criação
sql <usuario-admin>/<senha>@//<endpoint-rds>:1521/<nome-do-servico>
```

Pegadinhas do RDS Oracle:

- **Limites de versão e fim de suporte**: versões antigas saem do suporte do RDS; planeje upgrades.
- **Storage** não encolhe: aumentar é fácil, reduzir exige migrar.
- **IOPS e tipo de disco** definem performance e custo; superdimensionar é comum.
- **Parâmetros** mudam por *parameter group*, não por `ALTER SYSTEM` livre.
- **Custo**: instância + armazenamento + backup + Multi-AZ (dobra a infraestrutura de computação) + licença. Use a calculadora oficial.

### Azure e GCP

Nenhuma das duas tem um "RDS for Oracle" próprio. Você tem dois caminhos:

1. **Oracle Database@Azure / Oracle Database@Google Cloud**: a Oracle opera Exadata (e Autonomous, em alguns casos) dentro do datacenter do provedor, conectado à sua rede virtual, com faturamento integrado ao marketplace. Latência baixa para a aplicação, gestão feita pela Oracle.
2. **Oracle em VM** (Azure VM, Compute Engine): você instala e administra tudo, inclusive backup, patch e HA. Funciona, mas é trabalho de DBA completo e **a regra de licença em nuvem de terceiros pesa na conta**.

No GCP há ainda o **Bare Metal Solution**, para quem precisa de hardware dedicado de Oracle perto dos serviços Google.

### Quando vale gerenciado versus self-hosted

| Situação | Tendência |
| --- | --- |
| Time sem DBA Oracle dedicado | **Gerenciado** (Autonomous ou RDS) |
| Carga pequena ou variável | **Gerenciado** com licença incluída |
| Já tem licença Enterprise com suporte pago | **BYOL** em serviço gerenciado ou Base Database |
| Precisa de `SYSDBA`, opções ou patches fora do padrão (ERP legado) | **RDS Custom**, Base Database ou VM |
| Carga gigante, RAC, Exadata | **Exadata Cloud** ou on-premises |
| Quer sair do Oracle no médio prazo | Gerenciado agora, plano de migração em paralelo |

### Alta disponibilidade, backup e lock-in na cloud

- **Alta disponibilidade**: Autonomous e Exadata Cloud têm HA embutida (e opção de **Autonomous Data Guard** para standby em outra região/AD); RDS usa Multi-AZ; em VM, você monta Data Guard na mão.
- **Backups automáticos** existem em todos os serviços gerenciados, com janela de retenção configurável. Teste a restauração (a de um ponto no tempo) pelo menos uma vez, para saber quanto demora de verdade.
- **Lock-in**: PL/SQL, packages, `DBMS_*`, `CONNECT BY` e tipos proprietários prendem você ao Oracle (não necessariamente à cloud). Já recursos específicos de serviços (como `DBMS_CLOUD` do Autonomous) prendem também à plataforma. Isolar a regra de negócio em camadas e usar SQL padrão onde der reduz o custo de sair um dia.

## Migração de Oracle para Postgres: a tendência

Muita empresa vem trocando Oracle por Postgres, principalmente por **custo de licença e suporte**, e por querer sair do *lock-in*. É um projeto sério, não um "export e import". O que costuma dar trabalho:

| Oracle | Postgres | Comentário |
| --- | --- | --- |
| PL/SQL, packages | PL/pgSQL, schemas e funções | Packages não existem; viram schema com funções. O volume de código é o maior custo |
| `''` é `NULL` | `''` e `NULL` são diferentes | Muda comportamento silenciosamente; revise validações e filtros |
| `VARCHAR2`, `NUMBER`, `DATE` | `varchar`, `numeric`, `timestamp` | O `DATE` do Oracle tem hora; mapeie para `timestamp` |
| `ROWNUM`, `(+)` outer join | `LIMIT`, `LEFT JOIN` | Reescrita de SQL |
| `CONNECT BY` | `WITH RECURSIVE` | Reescrita de consultas hierárquicas |
| Sequences e `NEXTVAL` | Sequences e `nextval()` | Parecido, sintaxe diferente |
| `DBMS_*`, `UTL_*` | Extensões ou código próprio | Cada pacote usado é um item de risco |
| `MERGE` | `INSERT ... ON CONFLICT` (e `MERGE` nas versões novas) | Verifique a versão do Postgres |
| Transações autônomas | Não há equivalente direto | Exigem redesenho |

Ferramentas que ajudam (nenhuma faz tudo sozinha):

- **Ora2Pg**: open source, avalia a complexidade da migração e converte schema e boa parte do PL/SQL.
- **AWS SCT e DMS**, **Azure Database Migration Service** e **Google Database Migration Service**: conversão de schema e replicação contínua para reduzir a janela de corte.
- **EDB Postgres Advanced Server** e produtos similares: oferecem compatibilidade maior com sintaxe Oracle, ao custo de sair do Postgres "puro".

Caminho sensato: **avaliar** (inventário de objetos e uso de `DBMS_*`), **converter e testar** em ambiente paralelo, **replicar dados** continuamente, **comparar resultados** (contagens, somas, plano de queries críticas) e só então **virar a chave** com plano de volta. Nem tudo precisa migrar: sistemas homologados só para Oracle (ERP de prateleira) normalmente ficam.

## Boas práticas

| Área | Checklist |
| --- | --- |
| **SQL** | Use bind variables; não aplique função na coluna indexada; compare tipos iguais; evite `SELECT *` em código de produção |
| **Índices** | Índice em toda FK usada em join; revise índices não usados; teste remoção com índice invisível |
| **Estatísticas** | Deixe o job automático ligado; recoletar depois de cargas grandes; plano ruim: investigue antes de mexer |
| **PL/SQL** | Operações em lote (`BULK COLLECT`/`FORALL`); packages; exceções tratadas com registro e `RAISE`; sem `WHEN OTHERS THEN NULL` |
| **Backup** | Banco em `ARCHIVELOG`; RMAN agendado; **teste de restore periódico**; cópia fora do servidor/região |
| **HA e DR** | Standby (Data Guard ou Multi-AZ); *switchover* treinado; monitorar o lag |
| **Segurança** | Usuário de aplicação sem privilégio de DBA; roles; TDE e TLS; auditoria ligada; patches trimestrais |
| **Monitoramento** | Alertas de espaço (tablespace, FRA), locks, sessões, lag do standby e falha de backup |
| **Licença** | Inventário de instâncias e opções; `DBA_FEATURE_USAGE_STATISTICS` revisada; consultor ou jurídico antes de virtualizar |
| **Cloud** | BYOL versus incluída calculado em 3 a 5 anos; limites e alertas de custo; rede privada e sem acesso público |

## Armadilhas clássicas em produção

- **Gerar AWR "só pra dar uma olhada" sem licença**: parece inofensivo e é um dos motivos mais comuns de problema em auditoria.
- **Concatenar valor em SQL**: derruba a performance (parse) e abre SQL injection. Sempre bind.
- **Índice ignorado por função ou conversão implícita**: `TRUNC(data)`, `UPPER(col)` sem índice funcional, comparar texto com número.
- **FK sem índice**: delete no pai trava ou varre a tabela filha inteira.
- **Transação aberta esquecida**: uma sessão com `UPDATE` sem `COMMIT` bloqueia todo mundo que quer a mesma linha (`enq: TX - row lock contention`).
- **Commit dentro de loop, linha a linha**: lentíssimo (`log file sync`) e, se cair no meio, deixa o dado pela metade.
- **`ORA-01555` em relatório longo**: undo pequeno ou `UNDO_RETENTION` baixo para o tamanho da query.
- **Disco de archive ou FRA cheio**: o banco **para** de aceitar escrita (`ORA-00257`). Monitore e deixe o RMAN apagar os archives já salvos.
- **Backup nunca testado**: descobrir na hora do desastre que ele não restaura.
- **Senha expirada de usuário de aplicação** (política padrão de perfil): a aplicação cai às 3h da manhã com `ORA-28001`. Ajuste o perfil do usuário técnico e monitore a expiração.
- **Estatísticas velhas depois de carga grande**: plano passa de bom a péssimo do dia para a noite.
- **Esquecer que `''` é `NULL`**: validações e `WHERE col = ''` nunca retornam nada.
- **Migração sem teste de volume**: a query que roda bem com 10 mil linhas faz *full scan* com 100 milhões; teste com dados parecidos com os de produção.
- **Ignorar o contrato na hora de escalar**: dobrar CPUs, ligar Active Data Guard, virtualizar. A conta de licença chega depois.

## Referências

- [Documentação do Oracle Database](https://docs.oracle.com/en/database/oracle/oracle-database/)
- [Database Licensing Information User Manual (o que é incluído em cada edição e opção)](https://docs.oracle.com/en/database/oracle/oracle-database/index.html)
- [Oracle Technology Price List (lista de preços)](https://www.oracle.com/corporate/pricing/)
- [Oracle Autonomous Database](https://www.oracle.com/autonomous-database/)
- [Oracle Cloud Infrastructure: documentação](https://docs.oracle.com/en-us/iaas/Content/home.htm)
- [Oracle Cloud Cost Estimator](https://www.oracle.com/cloud/costestimator.html)
- [Amazon RDS for Oracle](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_Oracle.html)
- [AWS Pricing Calculator](https://calculator.aws/)
- [Oracle Database@Azure](https://learn.microsoft.com/azure/oracle/oracle-db/database-overview)
- [Oracle Database@Google Cloud](https://cloud.google.com/oracle/database/docs)
- [Oracle Cloud Licensing Policy (política para clouds de terceiros)](https://www.oracle.com/corporate/pricing/)
- [Ora2Pg](https://ora2pg.darold.net/)
- [Oracle Live SQL](https://livesql.oracle.com)
