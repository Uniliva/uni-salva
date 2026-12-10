---
title: "Oracle Database"
description: "Guia rápido do Oracle Database: subir com Docker (Oracle Database Free), acessar, primeiros comandos, vantagens, desvantagens e quando vale a pena."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [oracle, sql, plsql, docker, banco-de-dados]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
O **Oracle Database** é o banco relacional "peso pesado" do mundo corporativo: robusto, cheio de recursos (PL/SQL, multitenant, RAC, particionamento) e famoso pela licença cara. Aqui você sobe uma instância gratuita (*Oracle Database Free*) com Docker, conecta e roda os primeiros comandos.
:::

## Em uma frase

Oracle é o banco que você não escolheria para o projeto de fim de semana, mas que roda o core de muito banco, ERP e órgão público porque **aguenta carga enorme, quase nunca cai e tem suporte com contrato**.

## Subindo com Docker

Para estudar, use a edição **Oracle Database Free** (gratuita, com limites de CPU, memória e dados; confira os valores atuais na página da imagem). Duas opções comuns:

| Imagem | Quem mantém | Observação |
| --- | --- | --- |
| `gvenzl/oracle-free` | Gerald Venzl (da Oracle, mas comunitária) | A mais prática: sobe rápido, tem variantes `slim`, não exige login |
| `container-registry.oracle.com/database/free` | Oracle (registry oficial) | A "oficial"; confira na página do registry se pede login ou aceite de termos |

:::warning Termos e nomes de imagem
As imagens oficiais da Oracle (principalmente Enterprise e Standard) exigem **login no registry e aceite dos termos** antes do `docker pull`. Nomes e tags mudam entre versões. Antes de copiar, confira a página da imagem em [container-registry.oracle.com](https://container-registry.oracle.com) ou no [Docker Hub (gvenzl/oracle-free)](https://hub.docker.com/r/gvenzl/oracle-free) e use uma tag fixa em vez de `latest`.
:::

### Com docker run

Sobe o banco em segundo plano, expondo a porta do listener e guardando os dados em um volume (sem volume, você perde tudo ao apagar o container).

```shell title="subir o Oracle Free"
# ORACLE_PASSWORD define a senha dos usuários SYS, SYSTEM e PDBADMIN
# Na primeira subida a criação do banco leva alguns minutos
docker run -d --name uni-oracle \
  -p 1521:1521 \
  -e ORACLE_PASSWORD=<sua-senha> \
  -v oracle-data:/opt/oracle/oradata \
  gvenzl/oracle-free:<tag>
```

Acompanhe os logs até aparecer a mensagem de que o banco está pronto (`DATABASE IS READY TO USE!`):

```shell title="acompanhar a inicialização"
docker logs -f uni-oracle
```

### Com docker-compose

A mesma coisa em arquivo, já com um *healthcheck* (o script `healthcheck.sh` vem dentro da imagem `gvenzl`).

```yaml title="docker-compose.yml"
services:
  oracle:
    image: gvenzl/oracle-free:<tag>   # use uma tag fixa; veja as disponíveis no Docker Hub
    container_name: uni-oracle
    ports:
      - "1521:1521"                   # <porta-host>:<porta-container> (listener do Oracle)
    environment:
      ORACLE_PASSWORD: <sua-senha>    # senha de SYS/SYSTEM/PDBADMIN
      APP_USER: uni                   # opcional: já cria um usuário de aplicação no FREEPDB1
      APP_USER_PASSWORD: <senha-do-app>
    volumes:
      - oracle-data:/opt/oracle/oradata   # dados persistem aqui
    healthcheck:
      test: ["CMD", "healthcheck.sh"]
      interval: 30s
      timeout: 10s
      retries: 10

volumes:
  oracle-data:
```

:::note Imagem oficial da Oracle
Se preferir a imagem do registry oficial, o volume continua sendo `/opt/oracle/oradata`, mas a variável da senha é `ORACLE_PWD` (e não `ORACLE_PASSWORD`). Confira a documentação da imagem para o restante.
:::

### Portas e o FREEPDB1

- **1521**: porta do *listener*, a "recepção" do Oracle. É por ela que sqlplus, DBeaver e sua aplicação conectam.
- **FREEPDB1**: nome do *pluggable database* (PDB) criado por padrão na edição Free. É o **service name** que você usa na conexão.
- **FREE**: é o *container database* (CDB) que hospeda o FREEPDB1. Você raramente conecta nele; trabalha dentro do PDB.

Sobre CDB/PDB: desde o Oracle 12c existe a arquitetura **multitenant**. Um CDB é a instância "mãe" (processos, memória, dicionário comum) e abriga vários PDBs, que parecem bancos independentes (cada um com seus usuários e tabelas) e podem ser clonados, plugados e desplugados. Na prática: **crie seus usuários e tabelas no PDB, não no CDB**.

## Acessando

### sqlplus dentro do container

O cliente clássico de linha de comando já vem na imagem.

```shell title="entrar no PDB como administrador"
# Conecta como SYSTEM direto no service FREEPDB1
docker exec -it uni-oracle sqlplus system/<sua-senha>@//localhost:1521/FREEPDB1
```

Saída esperada (resumida):

```text
Connected to:
Oracle Database 23ai Free Release 23.0.0.0.0 - Develop, Learn, and Run for Free
SQL>
```

### SQLcl

O **SQLcl** é o sucessor moderno do sqlplus: tem histórico, autocomplete e saída formatada. Instalado na sua máquina (Java necessário), conecta assim:

```shell title="conectar com SQLcl"
sql system/<sua-senha>@//localhost:1521/FREEPDB1
```

### DBeaver e SQL Developer

Ferramentas gráficas. No **DBeaver** (ou no **Oracle SQL Developer**), crie uma conexão Oracle com:

- **Host**: `localhost`
- **Porta**: `1521`
- **Tipo de conexão**: *Service name* (não use SID)
- **Service name**: `FREEPDB1`
- **Usuário/senha**: o usuário criado por você (ou `system` para começar)

### String JDBC

Em aplicações Java, use o formato com `//` e o service name:

```text
jdbc:oracle:thin:@//localhost:1521/FREEPDB1
```

:::tip SID versus service name
O formato antigo `jdbc:oracle:thin:@localhost:1521:ORCL` usa **SID**. Em PDBs, só funciona o **service name** (com `//` e `/` no final). Se der `ORA-12514`, quase sempre é isso.
:::

## Primeiros comandos

Conectado ao `FREEPDB1` como `system`, crie um usuário de estudo. Em Oracle, **usuário e schema são praticamente a mesma coisa**: cada usuário é dono do seu conjunto de objetos.

```sql title="criar usuário"
-- Cria o usuário (que também é um schema)
CREATE USER uni IDENTIFIED BY "<senha-do-app>";

-- Permissões mínimas para logar e criar tabelas
GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE TO uni;

-- Sem quota o usuário não consegue gravar dados na tablespace
ALTER USER uni QUOTA UNLIMITED ON USERS;
```

Agora conecte como o novo usuário e crie uma tabela:

```sql title="criar tabela e inserir"
CREATE TABLE aluno (
  id    NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,  -- auto incremento (12c ou mais novo)
  nome  VARCHAR2(100) NOT NULL,
  email VARCHAR2(150),
  criado_em DATE DEFAULT SYSDATE
);

INSERT INTO aluno (nome, email) VALUES ('Ana', 'ana@exemplo.com');
INSERT INTO aluno (nome, email) VALUES ('Bruno', 'bruno@exemplo.com');

-- Oracle não faz commit sozinho no sqlplus: confirme a transação
COMMIT;
```

```sql title="consultar"
SELECT * FROM aluno;

-- Limitar linhas: nada de LIMIT
SELECT * FROM aluno ORDER BY id FETCH FIRST 1 ROWS ONLY;
```

### Diferenças de sintaxe que pegam todo mundo

| Assunto | Oracle | Em outros bancos (ex.: Postgres/MySQL) |
| --- | --- | --- |
| Texto | `VARCHAR2(n)` (e `NUMBER`, `DATE` com hora) | `VARCHAR(n)`, `INTEGER`, `TIMESTAMP` |
| `SELECT` sem tabela | `SELECT 1 FROM dual` (`dual` é uma tabela fictícia) | `SELECT 1` |
| Limitar linhas | `FETCH FIRST n ROWS ONLY` (12c+) ou `ROWNUM` | `LIMIT n` |
| Auto incremento | `GENERATED ... AS IDENTITY` ou *sequence* | `SERIAL` / `AUTO_INCREMENT` |
| String vazia | `''` é tratada como `NULL` | `''` e `NULL` são diferentes |
| Concatenar | `'a' \|\| 'b'` | idem (Postgres), `CONCAT` (MySQL) |
| Commit | Transação aberta até `COMMIT` (DDL faz commit implícito) | Muitos clientes usam autocommit |

Exemplo com sequence, o jeito clássico (e ainda muito visto em sistemas legados):

```sql title="sequence"
CREATE SEQUENCE seq_pedido START WITH 1 INCREMENT BY 1;

-- Pega o próximo valor
SELECT seq_pedido.NEXTVAL FROM dual;
```

### PL/SQL em 30 segundos

**PL/SQL** (*Procedural Language/SQL*) é a linguagem procedural do Oracle: variáveis, `IF`, laços, tratamento de exceção, procedures, functions, packages e triggers rodando **dentro do banco**. É a razão de muito sistema legado ter regra de negócio inteira no banco.

```sql title="bloco PL/SQL anônimo"
SET SERVEROUTPUT ON

DECLARE
  v_total NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_total FROM aluno;
  DBMS_OUTPUT.PUT_LINE('Total de alunos: ' || v_total);
END;
/
```

A barra `/` na última linha manda o sqlplus executar o bloco.

## Vantagens

- **Maturidade e estabilidade**: décadas de uso em sistemas críticos.
- **Escala e disponibilidade**: recursos como **RAC** (*Real Application Clusters*, várias instâncias acessando o mesmo banco para dar escala e tolerância a falhas) e **Data Guard** (réplica *standby* para recuperação de desastre).
- **PL/SQL poderoso**: packages, tipos, cursores, tudo integrado ao motor SQL.
- **Particionamento, otimizador e ferramentas de tuning** muito avançados (AWR, planos de execução, *hints*).
- **Segurança e auditoria** fortes: criptografia, *Virtual Private Database*, auditoria fina (alguns itens são opções pagas).
- **Multitenant (CDB/PDB)**: consolidar e clonar bancos de forma rápida.
- **Suporte e ecossistema corporativo**: contrato, certificações e integração com ERPs e ferramentas de BI.

## Desvantagens

- **Licenciamento caro e complexo**: licença por núcleo de CPU, opções pagas separadas (particionamento, RAC, segurança avançada, etc.). Uma configuração errada pode virar problema em auditoria da Oracle.
- **Curva de aprendizado**: administrar (DBA) exige bastante conhecimento; o ecossistema é grande e cheio de particularidades.
- **Vendor lock-in**: PL/SQL e recursos proprietários dificultam migrar para outro banco.
- **Sintaxe e tipos próprios**: `''` igual a `NULL`, `dual`, `ROWNUM`... atrapalham quem vem de outros bancos.
- **Peso**: consome mais memória e disco que alternativas; a imagem Docker é grande e a primeira subida demora.
- **Edição Free limitada**: serve para estudo e protótipo, não para produção grande.

## Onde e quando usar

- Sistemas financeiros e transacionais críticos (OLTP) com alta carga e requisitos fortes de disponibilidade.
- Ambientes que **já são Oracle**: ERPs e softwares de prateleira que só suportam Oracle.
- Quando a regra de negócio já vive em PL/SQL e reescrever custaria mais que manter.
- Empresas que valorizam **suporte contratual** e ferramentas de DBA maduras.
- Estudo, se o seu emprego ou vaga-alvo usa Oracle (a edição Free resolve).

## Quando NÃO usar

- Projeto pequeno, startup ou MVP: Postgres ou MySQL resolvem com custo zero de licença.
- Orçamento apertado ou sem DBA com experiência em Oracle.
- Quando o objetivo é portabilidade entre nuvens e bancos (o *lock-in* atrapalha).
- Dados não relacionais, como documentos, grafos ou chave-valor: use um banco apropriado (veja o [Redis](../../../10-cache/01-redis/01%20-%20Instalação%20Docker.md), por exemplo).
- Quando você só precisa de um banco embutido ou local simples.

## Quem usa e por quê

Sem inventar número: o perfil típico de uso do Oracle é **grandes bancos e instituições financeiras, seguradoras, telecomunicações, governo e empresas que rodam ERPs** (como Oracle E-Business Suite e outros softwares corporativos). Os motivos se repetem:

- **Legado e inércia**: sistemas escritos há décadas, com milhões de linhas de PL/SQL, que funcionam. Migrar é caro, arriscado e raramente traz retorno de negócio imediato.
- **Confiabilidade comprovada** em transações críticas, em que uma queda custa muito.
- **Exigências de compliance, auditoria e suporte** que contratos corporativos cobrem.
- **Software de terceiros** que só é homologado para Oracle.
- Muita gente de TI e DBAs já formados nesse ecossistema.

## Oracle vs Postgres

| Critério | Oracle | PostgreSQL |
| --- | --- | --- |
| Licença | Comercial (edição Free limitada para estudo) | Open source, gratuito |
| Linguagem procedural | PL/SQL | PL/pgSQL (e outras) |
| Cluster com escala ativa-ativa | RAC (pago) | Não nativo; soluções de terceiros |
| Multitenant | CDB/PDB nativo | Vários bancos/schemas por instância |
| Suporte | Contrato com a Oracle | Comunidade ou fornecedores (opcional) |
| Curva de aprendizado | Alta | Média |
| Melhor para | Legado e grandes corporações | Projetos novos, startups, uso geral |

## Dicas e armadilhas

:::warning Licenciamento
Imagens e instaladores do Oracle **não significam licença liberada**. A edição **Free** pode ser usada para desenvolvimento e aprendizado dentro dos termos dela, mas Enterprise/Standard em produção exigem licença. Leia os termos antes de levar para um ambiente de trabalho.
:::

- **Primeira subida demora**: espere a mensagem de banco pronto nos logs antes de tentar conectar. Erros como `ORA-12541` ou `ORA-12514` logo após o `docker run` costumam ser só o banco ainda iniciando.
- **Conectou no lugar errado**: criar usuário no CDB (`FREE`) em vez do PDB (`FREEPDB1`) gera o erro de nome de usuário comum (`C##`). Conecte pelo service name `FREEPDB1`.
- **Sem volume, sem dados**: se apagar o container sem o volume `/opt/oracle/oradata`, o banco some.
- **Esqueceu o `COMMIT`**: dados inseridos em outra sessão não aparecem até confirmar a transação.
- **String vazia vira `NULL`**: cuidado em validações e comparações.
- **Aspas em identificadores**: nomes com aspas duplas viram *case-sensitive*; prefira nomes sem aspas.
- **Fixe a tag da imagem**: evita surpresa de versão e de variáveis de ambiente diferentes.

:::tip Dica
Quer só testar sintaxe sem subir nada? Existe o **Oracle Live SQL** no navegador (veja as referências).
:::

## Referências

- [Oracle Database Free (página oficial)](https://www.oracle.com/database/free/)
- [Oracle Container Registry](https://container-registry.oracle.com)
- [gvenzl/oracle-free no Docker Hub](https://hub.docker.com/r/gvenzl/oracle-free)
- [Documentação do Oracle Database](https://docs.oracle.com/en/database/oracle/oracle-database/)
- [Oracle SQLcl](https://www.oracle.com/database/sqldeveloper/technologies/sqlcl/)
- [Oracle Live SQL](https://livesql.oracle.com)
