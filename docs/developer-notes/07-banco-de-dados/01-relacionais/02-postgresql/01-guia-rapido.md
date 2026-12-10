---
title: "PostgreSQL"
description: "Guia rápido do PostgreSQL: subir com Docker, acessar com psql e DBeaver, comandos básicos, extensões (JSONB, PostGIS, pgvector) e quando vale a pena usar."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [postgresql, banco-de-dados, docker, sql]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
O **PostgreSQL** (o povo chama de "Postgres") é um banco de dados relacional open source, maduro e absurdamente extensível. Faz o básico muito bem (SQL, transações, integridade) e ainda topa JSON, busca de texto, geolocalização e vetores de IA via extensões.
:::

## Em uma frase

É o banco relacional "canivete suíço": começa como um SQL sério e confiável e cresce junto com o seu projeto sem você precisar trocar de tecnologia na primeira curva.

## Subindo com Docker

Duas formas: o `docker run` (rápido, bom para testar) e o `docker-compose.yml` (melhor para projeto, porque fica versionado).

### Com docker run

Sobe um Postgres com versão fixa, senha por variável de ambiente e um volume nomeado para os dados não sumirem quando o container for recriado.

```shell title="subir o PostgreSQL"
# --name: nome do container
# POSTGRES_PASSWORD: obrigatória, defina a sua no lugar do placeholder
# -v: volume nomeado, é aqui que os dados ficam guardados
# -p: <porta-host>:<porta-container>
docker run --name uni-postgres \
  -e POSTGRES_PASSWORD=<sua-senha> \
  -e POSTGRES_USER=uni \
  -e POSTGRES_DB=appdb \
  -p 5432:5432 \
  -v uni-pgdata:/var/lib/postgresql/data \
  -d postgres:17.5
```

### Com docker compose

O mesmo setup em arquivo. Vale mais a pena porque você sobe tudo com um comando e o `healthcheck` avisa quando o banco está pronto de verdade.

```yaml title="docker-compose.yml"
services:
  postgres:
    image: postgres:17.5            # versão fixa, evita surpresa com "latest"
    container_name: uni-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: uni
      POSTGRES_PASSWORD: <sua-senha>   # use um arquivo .env em projeto real
      POSTGRES_DB: appdb
    ports:
      - "5432:5432"                 # <porta-host>:<porta-container>
    volumes:
      - pgdata:/var/lib/postgresql/data   # persiste os dados
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U uni -d appdb"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  pgdata:
```

```shell title="subir e acompanhar"
docker compose up -d
docker compose logs -f postgres
```

:::warning Volume é o que salva seus dados
Sem o `-v` (ou o bloco `volumes`), os dados vivem dentro do container e **somem** quando ele é removido. Outra pegadinha: as variáveis `POSTGRES_*` só valem na **primeira** inicialização, com o diretório de dados vazio. Mudou a senha no compose e nada aconteceu? Foi isso.
:::

:::note Versão 18 em diante
A partir do Postgres 18, a imagem oficial mudou o caminho recomendado do volume (para `/var/lib/postgresql`). Se subir uma versão nova, confira a página da imagem no Docker Hub antes de copiar o mapeamento acima.
:::

## Acessando

### psql dentro do container

O `psql` é o cliente de linha de comando oficial e já vem na imagem.

```shell title="abrir o psql"
docker exec -it uni-postgres psql -U uni -d appdb
# para sair: \q
```

### Cliente local

Se você tem o `psql` instalado na máquina, conecta pela porta publicada.

```shell title="psql na máquina"
psql -h localhost -p 5432 -U uni -d appdb
```

### DBeaver ou pgAdmin

Interfaces gráficas ajudam a explorar tabelas e rodar consultas.

- **DBeaver**: nova conexão, escolha PostgreSQL, host `localhost`, porta `5432`, banco `appdb`, usuário `uni` e a sua senha.
- **pgAdmin**: botão direito em *Servers*, *Register*, e os mesmos dados. Pode rodar em container também, mas para quem já usa DBeaver costuma ser desnecessário.

### String de conexão

Para aplicações Java (Spring, por exemplo), a URL JDBC é esta:

```text
jdbc:postgresql://localhost:5432/appdb
```

Em outras linguagens o formato de URI é parecido:

```text
postgresql://uni:<sua-senha>@localhost:5432/appdb
```

:::tip Container falando com container
Se a aplicação também roda no compose, troque `localhost` pelo nome do serviço (`postgres`). Dentro da rede do Docker, `localhost` é o próprio container da aplicação, não o banco.
:::

## Primeiros comandos

Os **meta-comandos** do `psql` começam com barra invertida e não são SQL: são atalhos do cliente.

```text
\l              lista os bancos
\c appdb        conecta em outro banco
\dt             lista as tabelas do schema atual
\d usuarios     descreve a tabela (colunas, índices, constraints)
\du             lista usuários e papéis (roles)
\x              alterna a saída expandida (ótima para linhas largas)
\timing         mostra o tempo de cada consulta
\q              sai do psql
```

Agora um mini fluxo de SQL de verdade: criar tabela, inserir e consultar.

```sql title="criar, inserir e consultar"
-- identity é a forma moderna de auto incremento (em vez de serial)
CREATE TABLE usuarios (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome       TEXT NOT NULL,
    email      TEXT NOT NULL UNIQUE,
    criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO usuarios (nome, email)
VALUES ('Uni', 'uni@exemplo.com'),
       ('Ana', 'ana@exemplo.com');

SELECT id, nome, criado_em
FROM usuarios
ORDER BY id;
```

Saída esperada:

```text
 id | nome |           criado_em
----+------+-------------------------------
  1 | Uni  | 2026-12-05 14:03:11.123456+00
  2 | Ana  | 2026-12-05 14:03:11.123456+00
```

### Curiosidade rápida: JSONB

O Postgres guarda JSON de forma binária e indexável com o tipo `JSONB`. Dá para ter o melhor dos dois mundos: colunas rígidas onde importa e um campo flexível onde o dado varia.

```sql title="JSONB na prática"
ALTER TABLE usuarios ADD COLUMN preferencias JSONB DEFAULT '{}';

UPDATE usuarios
SET preferencias = '{"tema": "escuro", "idioma": "pt-BR"}'
WHERE id = 1;

-- ->> extrai o valor como texto
SELECT nome, preferencias->>'tema' AS tema
FROM usuarios
WHERE preferencias @> '{"idioma": "pt-BR"}';   -- @> = "contém"

-- índice GIN deixa o @> rápido em tabelas grandes
CREATE INDEX idx_usuarios_pref ON usuarios USING GIN (preferencias);
```

## Vantagens

- **Conformidade com SQL e ACID**: transações sérias, integridade referencial, constraints de verdade.
- **MVCC** (*Multi-Version Concurrency Control*): cada transação enxerga um "retrato" consistente dos dados. Na prática, leitores não bloqueiam escritores e vice-versa. O custo é que linhas antigas ficam como lixo até o `VACUUM` limpar (veja as armadilhas).
- **Extensível de verdade**: tipos, índices, funções e linguagens próprias. As extensões mais famosas:
  - **PostGIS**: dados geoespaciais (distância, áreas, "o que está a 5 km daqui").
  - **pgvector**: guarda embeddings e faz busca por similaridade, ótimo para RAG e IA sem subir um banco vetorial separado.
  - **pg_trgm**: busca por similaridade de texto e `LIKE` rápido com índice.
  - **TimescaleDB**: séries temporais em cima do Postgres.
- **Tipos ricos**: `JSONB`, arrays, `UUID`, intervalos (`tstzrange`), `ENUM`, tipos geométricos, `INET` e mais.
- **SQL avançado**: CTEs, *window functions*, `LATERAL`, `RETURNING`, `INSERT ... ON CONFLICT` (upsert), índices parciais e de expressão.
- **Busca de texto nativa** (`tsvector`), suficiente para muita aplicação antes de pensar em Elasticsearch.
- **Open source com licença permissiva** (a licença PostgreSQL, parecida com MIT/BSD), sem dono comercial que possa mudar as regras.
- **Ecossistema enorme**: suporte em praticamente toda linguagem, ORM e nuvem (RDS, Cloud SQL, Azure, Supabase, Neon).

## Desvantagens

- **Configuração padrão é conservadora**: o `shared_buffers` e a memória vêm baixos, então em produção você precisa ajustar.
- **Conexões são caras**: cada conexão é um processo no sistema operacional. Muitas conexões simultâneas pedem um *pooler* (PgBouncer, por exemplo).
- **Escala de escrita horizontal não é nativa**: réplicas de leitura são tranquilas, mas dividir escritas entre vários servidores (*sharding*) exige ferramentas extras ou esforço de arquitetura.
- **MVCC cobra um preço**: tabelas com muito `UPDATE`/`DELETE` acumulam linhas mortas (*bloat*) e precisam de `VACUUM` bem cuidado.
- **Atualização de versão maior** (por exemplo, 16 para 17) não é só trocar a imagem: exige `pg_upgrade` ou dump e restore.
- **Para o caso muito simples** (um app pequeno, um arquivo só), o SQLite é bem menos cerimônia.

## Onde e quando usar

- Aplicações web e APIs com dados relacionados (usuários, pedidos, pagamentos) e consistência importante.
- Quando você quer **um banco só** para dados relacionais, um pouco de JSON e busca simples, em vez de três tecnologias.
- Dados geoespaciais, com o PostGIS.
- Busca semântica e RAG em escala moderada, com o pgvector.
- Relatórios e análises médias, graças ao SQL avançado.
- Sistemas financeiros e de cadastro, onde ACID não é negociável.
- Projeto novo em que você ainda não sabe como os dados vão evoluir: o Postgres aguenta a mudança.

## Quando NÃO usar

- **Cache e dados efêmeros de altíssima velocidade**: use Redis (veja as notas da [pasta do Redis](../../../10-cache/01-redis/01%20-%20Instala%C3%A7%C3%A3o%20Docker.md)).
- **Escrita massiva distribuída em vários datacenters** com baixa latência garantida: bancos como Cassandra ou ScyllaDB foram feitos para isso.
- **Análise pesada em terabytes** (*data warehouse*): colunares como ClickHouse, BigQuery ou Snowflake são mais indicados.
- **Documentos totalmente sem esquema e com acesso só por chave**, em volume gigantesco: um banco de documentos pode ser mais simples.
- **App minúsculo embarcado ou local**: SQLite resolve sem servidor nenhum.
- **Grafos profundos** (relacionamentos de muitos saltos): Neo4j e afins se saem melhor.

## Quem usa e por quê

Sem números inventados, só o que é público e conhecido:

- **Instagram**: já contou publicamente que usa PostgreSQL como principal banco de dados, junto com Django.
- **Notion**: documentou a migração e o *sharding* do seu Postgres para dar conta do crescimento do produto.
- **Reddit**: usa PostgreSQL como um dos seus bancos centrais.
- **OpenAI**: relatou em artigo técnico o uso de PostgreSQL por trás do ChatGPT, com réplicas de leitura.
- **Supabase e Neon**: construíram plataformas inteiras de banco como serviço em cima do Postgres.
- **Provedores de nuvem**: AWS (RDS e Aurora), Google Cloud (Cloud SQL, AlloyDB) e Azure oferecem Postgres gerenciado, sinal claro de demanda do mercado.

O motivo se repete: confiabilidade, SQL completo, extensibilidade e a tranquilidade de não depender de um fornecedor.

## Dicas e armadilhas

:::tip Dica
Use `EXPLAIN ANALYZE` antes de sair criando índice no escuro. Ele mostra o plano real da consulta e o tempo gasto em cada etapa.
:::

- **Prefira `TIMESTAMPTZ` a `TIMESTAMP`**: o primeiro guarda o instante absoluto e evita bagunça de fuso horário.
- **Prefira `TEXT` a `VARCHAR(n)`** quando o limite não é regra de negócio. No Postgres não há ganho de desempenho em limitar.
- **Cuidado com `SELECT *`** em tabelas com colunas grandes (`JSONB`, `TEXT` longo): traz mais do que você precisa.
- **Crie índices nas chaves estrangeiras**: o Postgres não cria automaticamente, e `JOIN` e `DELETE` em cascata sofrem sem eles.
- **Não desligue o autovacuum** para "ganhar performance". Ele evita bloat e protege contra o problema de *transaction ID wraparound*.
- **Faça backup de verdade**: `pg_dump` para dumps lógicos e `pg_basebackup` (ou ferramentas como pgBackRest) para físicos. Um volume Docker não é backup.
- **Não exponha a porta 5432 para a internet** com senha fraca. Em produção, restrinja por rede e use papéis com o mínimo de permissão.
- **Extensões precisam ser habilitadas por banco** com `CREATE EXTENSION nome;`, e a imagem precisa ter os binários. Para PostGIS e pgvector, use imagens prontas como `postgis/postgis` e `pgvector/pgvector`, em vez de instalar na mão.

```sql title="habilitar uma extensão"
-- só funciona se a imagem do container incluir a extensão
CREATE EXTENSION IF NOT EXISTS vector;
```

## Referências

- [Documentação oficial do PostgreSQL](https://www.postgresql.org/docs/)
- [Imagem oficial no Docker Hub](https://hub.docker.com/_/postgres)
- [Documentação do psql](https://www.postgresql.org/docs/current/app-psql.html)
- [Tipos JSON e JSONB](https://www.postgresql.org/docs/current/datatype-json.html)
- [MVCC explicado na documentação](https://www.postgresql.org/docs/current/mvcc-intro.html)
- [PostGIS](https://postgis.net/)
- [pgvector](https://github.com/pgvector/pgvector)
- [Driver JDBC do PostgreSQL](https://jdbc.postgresql.org/documentation/)
- [DBeaver](https://dbeaver.io/) e [pgAdmin](https://www.pgadmin.org/)
