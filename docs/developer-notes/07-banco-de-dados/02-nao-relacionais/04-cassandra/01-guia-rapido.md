---
title: "Apache Cassandra"
description: "Guia rápido do Apache Cassandra: subir com Docker, acessar com cqlsh, modelar por query, consistência ajustável, prós, contras e quando (não) usar."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [cassandra, banco-de-dados, nosql, wide-column, docker, cql, series-temporais]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
O **Apache Cassandra** é um banco **NoSQL do tipo *wide-column*** (colunas largas), distribuído e **sem mestre**: todos os nós são iguais e formam um anel. Ele foi feito para **escrever muito, escalar horizontalmente e não parar nunca**, inclusive entre datacenters. Em troca, você abre mão de `JOIN`, de consulta ad hoc e de transações no estilo relacional, e precisa **modelar os dados a partir das queries**.
:::

## Em uma frase

Pense no Cassandra como **um monte de máquinas combinando entre si quem guarda o quê**, usando a *partition key* (chave de partição) como "CEP" do dado. Você pergunta sempre pelo CEP, e o cluster vai direto na casa certa. Se você perguntar por algo que não é CEP, ele tem que bater em todas as portas, e aí a graça acaba.

```mermaid
flowchart TB
    C[Cliente / driver] -->|qualquer nó serve de coordenador| N1((Nó 1))
    N1 --- N2((Nó 2))
    N2 --- N3((Nó 3))
    N3 --- N4((Nó 4))
    N4 --- N1
    N1 -. replica .-> N2
    N1 -. replica .-> N3
```

### Os conceitos que sustentam tudo

| Conceito | O que é |
| -------- | ------- |
| **Sem mestre (*masterless*)** | qualquer nó atende leitura e escrita; não existe primário nem failover manual |
| **Anel e *tokens*** | a *partition key* passa por um hash e cai num token; cada nó é dono de faixas do anel |
| **Partition key** | decide **em quais nós** a linha mora; é o que torna a consulta barata |
| **Clustering key** | decide **a ordem das linhas dentro da partição** (ordenadas em disco) |
| **RF (*replication factor*)** | em quantos nós cada dado é copiado (ex.: RF 3 = três cópias) |
| **Consistência ajustável** | por operação você escolhe quantas réplicas precisam responder (`ONE`, `QUORUM`, `ALL`...) |
| **Gossip** | os nós conversam entre si em segundo plano para saber quem está vivo; sem coordenador central |
| **LSM-tree** | escrita vira append (*commitlog* + *memtable*), depois descarrega em arquivos imutáveis (*SSTables*) |
| **Tombstone** | `DELETE` não apaga na hora: grava uma "lápide" que some só depois da compactação |

:::note Curiosidade
Nasceu no Facebook (busca da caixa de entrada), misturando a ideia de armazenamento do **Bigtable** (Google) com a de distribuição do **Dynamo** (Amazon). Foi aberto em 2008 e virou projeto da Apache Software Foundation.
:::

## Subindo localmente

### Com docker run

Sobe um nó único para estudo, com volume nomeado para os dados e heap limitado para não devorar sua máquina.

```shell title="subir o Cassandra"
# --name: nome do container | -p 9042: porta do protocolo CQL (drivers e cqlsh)
# MAX_HEAP_SIZE / HEAP_NEWSIZE: limitam a memória da JVM (ajuste ao seu computador)
# -v: volume nomeado para os dados não sumirem com o container
docker run --name uni-cassandra \
  -p 9042:9042 \
  -e MAX_HEAP_SIZE=1G \
  -e HEAP_NEWSIZE=256M \
  -e CASSANDRA_CLUSTER_NAME=uni-dev \
  -v uni-cassandra-data:/var/lib/cassandra \
  -d cassandra:5.0.4
```

:::warning Memória e tempo de subida
O Cassandra é uma aplicação Java e **gosta de RAM**. Sem limite explícito, a JVM escolhe o heap com base na memória da máquina, e num notebook isso pode ser bastante coisa. Reserve pelo menos uns 2 a 4 GB livres para o container e use `MAX_HEAP_SIZE` como acima.

Além disso, **a primeira subida é lenta**: espere algo como 30 segundos a alguns minutos até o nó aceitar conexões (depende da máquina). Se o `cqlsh` der *Connection refused* logo depois do `docker run`, não é bug, é só esperar. Acompanhe com `docker logs -f uni-cassandra` e aguarde a linha dizendo que o nó está ouvindo clientes CQL (algo como `Starting listening for CQL clients`).
:::

Confira no [Docker Hub](https://hub.docker.com/_/cassandra) quais tags existem; a `5.0.4` é só um exemplo de versão fixa, escolha a que fizer sentido para você e **não use `latest`**.

### Com docker-compose

Mesma ideia, versionável. O `healthcheck` faz o Compose saber quando o nó de fato está pronto (com `start_period` generoso, porque a subida é demorada).

```yaml title="docker-compose.yml"
services:
  cassandra:
    image: cassandra:5.0.4            # versão fixa, evita surpresa com "latest"
    container_name: uni-cassandra
    restart: unless-stopped
    ports:
      - "9042:9042"                   # <porta-host>:<porta-container> (CQL)
    environment:
      CASSANDRA_CLUSTER_NAME: uni-dev
      MAX_HEAP_SIZE: 1G               # limite do heap da JVM
      HEAP_NEWSIZE: 256M              # geração jovem do heap
    volumes:
      - cassandra-data:/var/lib/cassandra   # dados persistem aqui
    healthcheck:
      test: ["CMD-SHELL", "cqlsh -e 'DESCRIBE KEYSPACES' || exit 1"]
      interval: 15s
      timeout: 10s
      retries: 10
      start_period: 60s               # dá tempo para a JVM subir

volumes:
  cassandra-data:
```

```shell title="subir e acompanhar"
docker compose up -d
docker compose logs -f cassandra
# Em outro terminal, veja quando o healthcheck vira "healthy"
docker compose ps
```

:::tip Cluster de verdade, só para brincar
Para sentir o anel, dá para subir 3 serviços no Compose com `CASSANDRA_SEEDS` apontando para o primeiro. Cada nó adicional consome mais RAM e demora para entrar no cluster (os nós entram **um de cada vez**), então só faça se a sua máquina aguentar. Para estudar CQL, um nó basta.
:::

## Acessando

### cqlsh dentro do container

O `cqlsh` é o cliente de linha de comando do Cassandra (um *shell* para CQL) e já vem na imagem.

```shell title="abrir o cqlsh no container"
# Se der "Connection refused", o nó ainda está subindo: espere e tente de novo
docker exec -it uni-cassandra cqlsh
# para sair: exit
```

### Do host

Se você tem o `cqlsh` instalado localmente (vem junto com o Cassandra, ou via `pip install cqlsh`), conecte pela porta publicada.

```shell title="conectar do host"
cqlsh 127.0.0.1 9042
```

:::note Sem senha por padrão
A imagem sobe com autenticação desativada (`AllowAllAuthenticator`), o que é ótimo para estudo e péssimo para qualquer outra coisa. Em ambiente real, ligue autenticação e TLS (veja os [tópicos avançados](./02-topicos-avancados.md)).
:::

Ferramentas gráficas: DBeaver (com driver JDBC de terceiros), DataStax Studio e extensões de IDE (como as da JetBrains) funcionam, mas o `cqlsh` resolve 90% do dia a dia.

## Primeiros comandos

### Keyspace, tabela e dados

O *keyspace* é o equivalente ao "banco/schema" e é nele que se define a **replicação**. A tabela abaixo guarda leituras de sensores: a partição é o sensor e dentro dela as linhas ficam ordenadas por tempo, da mais nova para a mais antiga.

```sql title="criar keyspace, tabela, inserir e consultar"
-- Keyspace de estudo: RF 1 porque temos um único nó
-- Em produção seria NetworkTopologyStrategy com RF 3 por datacenter
CREATE KEYSPACE IF NOT EXISTS loja
  WITH replication = {'class': 'SimpleStrategy', 'replication_factor': 1};

USE loja;

-- PRIMARY KEY ((particao), clustering...)
-- sensor_id  -> partition key (decide em qual nó a linha mora)
-- ts         -> clustering key (ordem dentro da partição)
CREATE TABLE IF NOT EXISTS leituras_por_sensor (
  sensor_id  text,
  ts         timestamp,
  temperatura double,
  PRIMARY KEY ((sensor_id), ts)
) WITH CLUSTERING ORDER BY (ts DESC);

-- INSERT no Cassandra é um "upsert": se a chave já existe, sobrescreve
INSERT INTO leituras_por_sensor (sensor_id, ts, temperatura)
VALUES ('sensor-01', '2026-12-05 10:00:00+0000', 23.5);
INSERT INTO leituras_por_sensor (sensor_id, ts, temperatura)
VALUES ('sensor-01', '2026-12-05 10:01:00+0000', 23.7);

-- Consulta sempre pela partition key (e, se quiser, faixa na clustering key)
SELECT * FROM leituras_por_sensor
WHERE sensor_id = 'sensor-01'
  AND ts >= '2026-12-05 10:00:00+0000'
LIMIT 10;
```

Saída esperada:

```text
 sensor_id | ts                              | temperatura
-----------+---------------------------------+-------------
 sensor-01 | 2026-12-05 10:01:00.000000+0000 |        23.7
 sensor-01 | 2026-12-05 10:00:00.000000+0000 |        23.5

(2 rows)
```

### Consistência no cqlsh

A consistência é escolhida por sessão (no `cqlsh`) ou por requisição (no driver). Com RF 1 não há diferença, mas o comando é o mesmo que você usará num cluster de verdade.

```sql title="ajustando o nível de consistência"
-- Mostra o nível atual
CONSISTENCY;

-- Escrita e leitura precisam de maioria das réplicas (com RF 3, são 2 de 3)
CONSISTENCY QUORUM;

-- TRACING ON mostra por quais nós a consulta passou e quanto custou cada etapa
TRACING ON;
SELECT * FROM leituras_por_sensor WHERE sensor_id = 'sensor-01';
TRACING OFF;
```

| Nível | Quem precisa responder | Quando usar |
| ----- | ---------------------- | ----------- |
| `ONE` | 1 réplica | máxima velocidade e disponibilidade; aceita dado levemente defasado |
| `QUORUM` | maioria (RF/2 + 1) das réplicas | meio-termo mais comum; com `QUORUM` na escrita **e** na leitura, você lê o que escreveu |
| `ALL` | todas as réplicas | máxima consistência, mas **um nó fora derruba a operação** |
| `LOCAL_QUORUM` | maioria no datacenter local | padrão de quem tem vários datacenters (evita latência entre regiões) |

A regra de ouro: se `R + W > RF` (réplicas lidas mais réplicas escritas maior que o fator de replicação), a leitura enxerga a última escrita. Com RF 3, `QUORUM` + `QUORUM` dá 2 + 2 = 4, maior que 3.

### Comandos do dia a dia no cqlsh

| Comando | O que faz |
| ------- | --------- |
| `DESCRIBE KEYSPACES;` | lista os keyspaces |
| `DESCRIBE TABLES;` | lista as tabelas do keyspace atual |
| `DESCRIBE TABLE leituras_por_sensor;` | mostra o DDL completo da tabela |
| `TRACING ON;` | detalha o caminho de cada consulta |
| `EXPAND ON;` | exibe o resultado em formato vertical (bom para linhas largas) |
| `SOURCE '<arquivo>.cql';` | executa um script CQL |

### Um exemplo curto com driver (Python)

O driver oficial (`cassandra-driver`) conhece o anel inteiro e roteia a consulta direto para um nó que tem o dado. Use **consultas preparadas** (`prepare`), que são mais rápidas e seguras.

```python title="exemplo.py"
# pip install cassandra-driver
from datetime import datetime, timezone

from cassandra import ConsistencyLevel
from cassandra.cluster import Cluster

# Contact points: basta informar alguns nós; o driver descobre o resto do anel
cluster = Cluster(["127.0.0.1"], port=9042)
session = cluster.connect("loja")

# Prepara uma vez, executa muitas (o "?" é um parâmetro)
inserir = session.prepare(
    "INSERT INTO leituras_por_sensor (sensor_id, ts, temperatura) VALUES (?, ?, ?)"
)
# Consistência definida por requisição
inserir.consistency_level = ConsistencyLevel.LOCAL_QUORUM

session.execute(inserir, ("sensor-02", datetime.now(timezone.utc), 21.9))

# Leitura pela partition key
linhas = session.execute(
    "SELECT ts, temperatura FROM leituras_por_sensor WHERE sensor_id = %s LIMIT 5",
    ("sensor-02",),
)
for linha in linhas:
    print(linha.ts, linha.temperatura)

# Fecha conexões ao terminar
cluster.shutdown()
```

Em Java, o equivalente é o **Java Driver 4.x** (`CqlSession.builder()`), com a mesma ideia de `PreparedStatement`. Verifique a versão atual do driver na documentação da DataStax/Apache.

## Vantagens

- **Escrita muito rápida e escalável**: o caminho de escrita é só *append* em memória e em log, sem leitura prévia nem *lock*.
- **Escala horizontal quase linear**: precisa de mais capacidade? Adicione nós ao anel.
- **Sem ponto único de falha**: sem mestre, perder um nó (ou vários, conforme o RF e a consistência) não derruba o serviço.
- **Multi-datacenter nativo**: replicação entre regiões é recurso de primeira classe, não um remendo.
- **Consistência ajustável por operação**: você troca latência e disponibilidade por consistência onde faz sentido.
- **Leitura previsível por chave**: se a query é "por partição", a latência é estável mesmo com volume enorme.
- **TTL nativo**: dado que expira sozinho (ótimo para séries temporais e sessões).
- **Maduro e aberto**: licença Apache 2.0, grande comunidade e vários serviços gerenciados compatíveis.

## Desvantagens

- **Modelagem é por query**: você desenha a tabela a partir da pergunta; perguntas novas costumam exigir tabelas novas (e dados duplicados).
- **Sem `JOIN`, sem agregações pesadas, sem consulta livre**: `ALLOW FILTERING`, `COUNT(*)` global e afins são armadilhas (veja abaixo).
- **Transações limitadas**: não há transação multi-linha estilo ACID. Existem *lightweight transactions* (`IF NOT EXISTS`, baseadas em Paxos, e melhoradas nas versões recentes), mas são mais lentas e para casos pontuais.
- **Consistência eventual por padrão**: é preciso entender o que `ONE`, `QUORUM` e `ALL` significam, senão você lê dado velho sem perceber.
- **Deletes e atualizações têm custo escondido**: viram *tombstones*, e muitos deles degradam a leitura.
- **Operação não é trivial**: *repair*, compactação, ajuste de JVM e capacidade pedem conhecimento e disciplina.
- **Curva de aprendizado de quem vem do SQL**: o CQL parece SQL, mas **não funciona como SQL**, e essa semelhança engana.
- **Consome bastante memória e disco** (mais cópias por causa do RF, mais espaço para compactação).

## Onde e quando usar

| Cenário | Por que o Cassandra serve |
| ------- | ------------------------- |
| **Escrita massiva** (logs, eventos, telemetria, cliques) | caminho de escrita barato e escala adicionando nós |
| **Séries temporais** (IoT, métricas, histórico de preços, auditoria) | partição por entidade (e janela de tempo) + clustering por timestamp + TTL |
| **Multi-datacenter / multi-região ativo-ativo** | replicação entre datacenters nativa, com `LOCAL_QUORUM` |
| **Alta disponibilidade crítica** (nunca pode ficar fora do ar) | sem mestre, tolera falhas de nós e até de datacenter |
| **Perfis, sessões, carrinho, feed, mensagens** | acesso previsível por chave do usuário |
| **Acesso sempre por chave conhecida e volume que cresce sem parar** | leitura estável independente do tamanho do dataset |

## Quando NÃO usar

- **Você ainda não sabe quais consultas vai fazer**: Cassandra pune o "depois a gente vê". Prefira PostgreSQL ou MySQL.
- **Dados relacionais com muitos `JOIN`** e integridade referencial: um relacional resolve melhor.
- **Transações ACID entre várias linhas/tabelas** (financeiro tradicional, estoque com reserva): use relacional (ou um banco distribuído com transações, como CockroachDB, conforme o caso).
- **Análise ad hoc e BI**: bancos colunares/analíticos (ClickHouse, BigQuery, Redshift) ou um data warehouse.
- **Volume pequeno**: se tudo cabe confortavelmente em uma máquina, o Cassandra é canhão para matar mosquito (e custa mais para operar).
- **Muitos deletes e atualizações do mesmo dado**: o padrão "fila" é um anti-padrão clássico por causa dos *tombstones*.
- **Busca textual e consultas por muitos atributos diferentes**: use Elasticsearch/OpenSearch (ou um índice secundário externo).
- **Time pequeno sem apetite para operar cluster**: se for usar, vá de serviço gerenciado.

:::note ScyllaDB em uma menção
O **ScyllaDB** é um banco **compatível com o Cassandra** (mesmo CQL e modelo de dados), reescrito em C++ com foco em baixa latência e uso eficiente de CPU. Vale incluir numa comparação se a sua carga for muito pesada, mas valide compatibilidade e licenciamento na documentação deles, pois mudam com o tempo.
:::

## Quem usa e por quê

| Quem | Como usa |
| ---- | -------- |
| **Apple** | divulgou publicamente grandes instalações de Cassandra para serviços internos |
| **Netflix** | usa Cassandra para dados de alta disponibilidade e multi-região; publicou bastante sobre isso |
| **Discord** | usou Cassandra para o armazenamento de mensagens, e contou em artigo técnico a migração posterior para ScyllaDB |
| **Uber, Instagram, Spotify** | já relataram uso para dados de alto volume de escrita e acesso por chave |
| **Facebook** | criou o Cassandra para a busca da caixa de entrada |

Os números mudam e nem sempre são públicos, então confira os blogs de engenharia de cada empresa em vez de confiar em cifras soltas. O padrão que se repete: **muita escrita, acesso por chave, necessidade de ficar no ar sempre**.

## Dicas e armadilhas

:::tip Pense na query primeiro
Antes de criar a tabela, escreva a pergunta: "dado um `sensor_id` e um intervalo de tempo, quero as leituras". A *partition key* é o que vai no `WHERE` com igualdade; a *clustering key* é a ordenação e a faixa. Uma tabela por query é normal, e **duplicar dados é o jeito certo** de fazer aqui.
:::

:::warning ALLOW FILTERING
Se o Cassandra recusar sua consulta e sugerir `ALLOW FILTERING`, **não adicione**. Ele só está avisando que a consulta varre partições demais. Funciona em tabela pequena e vira desastre em produção. A solução é **outra tabela** modelada para essa pergunta.
:::

- **Partição gigante**: partição que cresce sem limite (ex.: `PRIMARY KEY (sensor_id, ts)` por anos) fica enorme e lenta. Use **bucket de tempo** na partition key (ex.: `(sensor_id, dia)`).
- **Deletes em excesso geram tombstones**: prefira **TTL** e partições que expiram inteiras a deletar linha por linha.
- **`INSERT` é upsert**: não existe erro de "chave duplicada"; sobrescreve em silêncio. Use `IF NOT EXISTS` só quando precisar mesmo (é mais caro).
- **Não use índice secundário como atalho** em coluna de alta cardinalidade ou em tabela grande; avalie *materialized views* ou outra tabela.
- **`COUNT(*)` e `SELECT *` sem partition key** varrem o cluster. Evite.
- **RF 1 só em estudo**: em produção, o padrão é RF 3 por datacenter.
- **Relógio importa**: o Cassandra resolve conflitos por *timestamp* (o último a escrever vence). Mantenha NTP/chrony em dia nos nós.
- **Fixe a versão** e leia o *NEWS* antes de atualizar de major: o comportamento e a configuração mudam entre 3.x, 4.x e 5.x.
- **Um nó por vez** ao subir um cluster novo; subir todos de uma vez causa erros de bootstrap.

## Referências

- [Site oficial do Apache Cassandra](https://cassandra.apache.org/)
- [Documentação oficial](https://cassandra.apache.org/doc/latest/)
- [Imagem oficial no Docker Hub](https://hub.docker.com/_/cassandra)
- [Guia de modelagem de dados (documentação oficial)](https://cassandra.apache.org/doc/latest/cassandra/developing/data-modeling/index.html)
- [Referência de CQL](https://cassandra.apache.org/doc/latest/cassandra/developing/cql/index.html)
- [Driver Python (DataStax)](https://docs.datastax.com/en/developer/python-driver/)
- [Java Driver (Apache Cassandra)](https://github.com/apache/cassandra-java-driver)
- [ScyllaDB](https://www.scylladb.com/)
- [Tópicos avançados desta pasta](./02-topicos-avancados.md)
