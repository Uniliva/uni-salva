---
title: "MySQL"
description: "Guia rápido do MySQL: subir com Docker, acessar, primeiros comandos, prós, contras e quando (não) usar."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [mysql, banco-de-dados, docker, sql]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
O **MySQL** é um banco de dados **relacional** (tabelas, linhas, SQL) de código aberto, mantido pela Oracle. É o "canivete suíço" da web: simples de subir, rápido para leitura e presente em praticamente toda hospedagem do planeta.
:::

## Em uma frase

Pense no MySQL como uma **planilha superpoderosa e com regras**: cada tabela é uma aba, cada linha é um registro, e o banco garante que ninguém bagunce os dados (chaves, tipos, transações). Se o seu sistema tem "clientes fazem pedidos que têm itens", é nele (ou num primo dele) que você pensa primeiro.

```mermaid
flowchart LR
    A[Aplicação] -->|SQL| B[Servidor MySQL]
    B --> C[Engine InnoDB]
    C --> D[(Arquivos em disco)]
```

:::note Curiosidade
O nome vem de *My*, filha do cofundador Michael "Monty" Widenius. Depois que a Oracle ficou com o MySQL (via compra da Sun, em 2010), o Monty criou o **MariaDB**, um fork que segue muito compatível.
:::

## Subindo com Docker

### Com docker run

Sobe um MySQL já com um banco e um usuário criados, guardando os dados em um volume nomeado (sem ele, apagar o container apaga seus dados).

```shell title="subir o MySQL"
# --name: nome do container | -p: <porta-host>:<porta-container>
# -v: volume nomeado para os dados não sumirem com o container
docker run --name uni-mysql \
  -e MYSQL_ROOT_PASSWORD=<sua-senha> \
  -e MYSQL_DATABASE=loja \
  -e MYSQL_USER=app \
  -e MYSQL_PASSWORD=<senha-do-app> \
  -p 3306:3306 \
  -v uni-mysql-data:/var/lib/mysql \
  -d mysql:8.4.3
```

### Com docker-compose

Mesma coisa, mas versionável e fácil de subir de novo. O `healthcheck` evita que a aplicação tente conectar antes de o banco estar pronto.

```yaml title="docker-compose.yml"
services:
  mysql:
    image: mysql:8.4.3            # versão fixa, evita surpresa com "latest"
    container_name: uni-mysql
    restart: unless-stopped
    environment:
      MYSQL_ROOT_PASSWORD: <sua-senha>
      MYSQL_DATABASE: loja        # criado na primeira inicialização
      MYSQL_USER: app
      MYSQL_PASSWORD: <senha-do-app>
    ports:
      - "3306:3306"               # <porta-host>:<porta-container>
    volumes:
      - mysql-data:/var/lib/mysql # dados persistem aqui
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  mysql-data:
```

```shell title="subir e acompanhar"
docker compose up -d
docker compose logs -f mysql
```

:::warning Primeira subida demora
As variáveis `MYSQL_DATABASE`, `MYSQL_USER` e `MYSQL_PASSWORD` só valem quando o volume está **vazio**. Se você mudar depois e nada acontecer, é isso. Para recomeçar do zero: `docker compose down -v` (apaga os dados!).
:::

## Acessando

### CLI dentro do container

O jeito mais rápido, sem instalar nada na máquina.

```shell title="abrir o cliente mysql no container"
# Vai pedir a senha do root
docker exec -it uni-mysql mysql -u root -p
# para sair: exit
```

### Cliente local

Se você tem o cliente `mysql` instalado, conecte pela porta publicada. Use `-h 127.0.0.1` (com `localhost` o cliente tenta socket Unix e não acha o container).

```shell title="conectar do host"
mysql -h 127.0.0.1 -P 3306 -u app -p loja
```

### Ferramenta gráfica (DBeaver)

1. Nova conexão, escolha **MySQL**.
2. Host `localhost`, porta `3306`, banco `loja`, usuário `app` e a senha.
3. Se aparecer o erro `Public Key Retrieval is not allowed`, abra *Driver properties* e defina `allowPublicKeyRetrieval=true` (e `useSSL=false` apenas em ambiente local).

Alternativas: MySQL Workbench (oficial), DataGrip, TablePlus.

### String de conexão JDBC

```text
jdbc:mysql://localhost:3306/loja?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC
```

| Parte | Significado |
| ----- | ----------- |
| `jdbc:mysql://` | driver MySQL |
| `localhost:3306` | host e porta |
| `loja` | banco (*schema*) |
| `useSSL=false` | só para dev local; em produção use TLS |
| `allowPublicKeyRetrieval=true` | resolve o erro de autenticação em dev |

O driver (Connector/J) é `com.mysql.cj.jdbc.Driver`. Em produção, use sempre um usuário de aplicação (como o `app`), nunca o `root`.

## Primeiros comandos

```sql title="criar tabela, inserir e consultar"
-- Escolhe o banco
USE loja;

-- Cria a tabela (utf8mb4 aceita acento e emoji de verdade)
CREATE TABLE clientes (
  id    INT AUTO_INCREMENT PRIMARY KEY,
  nome  VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  criado_em DATETIME DEFAULT CURRENT_TIMESTAMP
) CHARACTER SET utf8mb4;

-- Insere dois registros
INSERT INTO clientes (nome, email)
VALUES ('Ana', 'ana@exemplo.com'), ('Bruno', 'bruno@exemplo.com');

-- Consulta
SELECT id, nome, email FROM clientes WHERE nome LIKE 'A%';
```

Saída esperada:

```text
+----+------+-----------------+
| id | nome | email           |
+----+------+-----------------+
|  1 | Ana  | ana@exemplo.com |
+----+------+-----------------+
```

| Comando | O que faz |
| ------- | --------- |
| `SHOW DATABASES;` | lista os bancos |
| `SHOW TABLES;` | lista as tabelas do banco atual |
| `DESCRIBE clientes;` | mostra as colunas |
| `EXPLAIN SELECT ...;` | mostra como o MySQL executa a consulta |

## Vantagens

- **Fácil de começar**: um comando no Docker e pronto; documentação e comunidade gigantes.
- **Maduro e testado em escala**: décadas de uso em produção.
- **Transações ACID** com o InnoDB (o motor padrão): confiável para dinheiro e pedidos.
- **Ecossistema enorme**: ORMs, drivers, ferramentas, hospedagem barata e serviços gerenciados (Amazon RDS e Aurora, Google Cloud SQL, Azure).
- **Replicação nativa**: réplicas de leitura para escalar consultas.
- **Bom em leitura**: ótimo para cargas típicas de aplicações web (muito `SELECT`, escrita moderada).

## Desvantagens

- **Escala de escrita horizontal é difícil**: um único primário; para particionar de verdade você precisa de algo como Vitess ou *sharding* manual.
- **Menos recursos SQL avançados que o PostgreSQL** em alguns pontos (tipos nativos, extensões, certos recursos analíticos). O MySQL 8 diminuiu bastante a diferença com CTEs e *window functions*.
- **Armadilhas históricas** de comportamento permissivo (modos SQL antigos aceitavam dados inválidos; hoje o padrão é mais rígido, mas legado ainda surpreende).
- **Não é banco analítico**: consultas pesadas sobre bilhões de linhas sofrem.
- **Licença dual** (GPL e comercial) e dono corporativo: algumas pessoas preferem MariaDB por isso.

## Onde e quando usar

| Cenário | Por que o MySQL serve |
| ------- | --------------------- |
| Aplicação web CRUD (e-commerce, blog, ERP, painel admin) | modelo relacional + transações + muita leitura |
| WordPress e outros CMS | é o banco padrão deles |
| Dados com relações claras e integridade importante | chaves estrangeiras, `UNIQUE`, transações |
| Backend de microsserviço pequeno ou médio | leve, simples de operar |
| Projeto de estudo ou protótipo | sobe em segundos e todo mundo conhece |

## Quando NÃO usar

- **Documentos sem esquema fixo e muito aninhados**: considere MongoDB (ou colunas `JSON`, se for pouco).
- **Cache, sessão, fila, ranking em tempo real**: use Redis.
- **Análise pesada (BI, data warehouse)**: prefira bancos colunares como ClickHouse, BigQuery ou Redshift.
- **Busca de texto sofisticada**: Elasticsearch ou OpenSearch.
- **Escrita massiva distribuída globalmente**: bancos distribuídos (CockroachDB, Cassandra) ou MySQL com Vitess, que já é outra complexidade.
- **Precisa de extensões avançadas** (geoespacial pesado, tipos customizados): PostgreSQL costuma ser mais forte.

## Quem usa e por quê

| Quem | Como usa |
| ---- | -------- |
| **Meta (Facebook)** | uma das maiores instalações de MySQL do mundo; chegou a criar o motor MyRocks para economizar espaço |
| **Uber** | em 2016 publicou a migração de Postgres para MySQL em parte da sua arquitetura, por motivos de replicação e escala |
| **YouTube** | criou o **Vitess** para escalar o MySQL horizontalmente; hoje é projeto da CNCF |
| **Shopify e GitHub** | usam MySQL em larga escala em suas plataformas |
| **WordPress** | exige MySQL ou MariaDB, o que explica boa parte da popularidade |
| **Wikipedia** | roda em MariaDB, o primo mais famoso do MySQL |

O padrão se repete: a combinação de simplicidade, desempenho de leitura e ecossistema fez dele a escolha "segura" para a web.

## Dicas e armadilhas

:::tip Use utf8mb4
O antigo `utf8` do MySQL é um subconjunto que guarda só 3 bytes por caractere (não pega emoji). Prefira sempre `utf8mb4`.
:::

:::warning Nunca exponha a 3306 na internet
Em servidor, não publique a porta para o mundo. Use rede privada, firewall ou túnel SSH. Em dev, `127.0.0.1:3306:3306` no mapeamento de portas já limita ao seu computador.
:::

- **Volume é sagrado**: sem `-v`/`volumes`, `docker rm` leva seus dados junto. Backup com `mysqldump` (ou `mysqldump --single-transaction` para InnoDB).
- **Autenticação**: o 8.4 usa `caching_sha2_password` por padrão (o antigo `mysql_native_password` vem desativado). Clientes e drivers muito velhos podem reclamar.
- **Índices**: se uma consulta está lenta, rode `EXPLAIN` antes de culpar o servidor. Quase sempre falta um índice.
- **Scripts de inicialização**: arquivos `.sql` ou `.sh` colocados em `/docker-entrypoint-initdb.d` rodam só na primeira subida (volume vazio).
- **Fixe a versão**: `mysql:8.4` (LTS) é uma boa escolha; evite `latest` para não ser surpreendido por uma troca de major.
- **Fuso horário**: configure `serverTimezone` no JDBC e guarde datas em UTC.

## Referências

- [Documentação oficial do MySQL 8.4](https://dev.mysql.com/doc/refman/8.4/en/)
- [Imagem oficial no Docker Hub](https://hub.docker.com/_/mysql)
- [MySQL Connector/J (JDBC)](https://dev.mysql.com/doc/connector-j/en/)
- [DBeaver](https://dbeaver.io/)
- [Vitess](https://vitess.io/)
- [MariaDB](https://mariadb.org/)
