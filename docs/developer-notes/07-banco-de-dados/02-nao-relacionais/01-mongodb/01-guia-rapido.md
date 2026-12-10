---
title: "MongoDB"
description: "Guia rápido do MongoDB, banco de documentos: subir com Docker, acessar, primeiros comandos, modelagem, índices e quando usar (ou não)."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [mongodb, nosql, docker, banco-de-dados]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
**MongoDB** é um banco **NoSQL orientado a documentos**: em vez de linhas e tabelas, você guarda objetos parecidos com JSON (na verdade BSON) em *collections*. Ótimo para dados com formato variável e para evoluir o modelo rápido, sem migrations a cada mudança.
:::

## Em uma frase

Se no relacional você "espalha" um pedido em várias tabelas e depois junta com `JOIN`, no MongoDB você guarda o pedido inteiro (com os itens dentro) em **um único documento**.

```json title="um documento de exemplo"
{
  "_id": { "$oid": "665f1c2e8b3a4c0012ab34cd" },
  "nome": "Ana",
  "email": "ana@exemplo.com",
  "tags": ["admin", "beta"],
  "endereco": { "cidade": "Recife", "uf": "PE" },
  "criadoEm": { "$date": "2026-12-05T10:00:00Z" }
}
```

## Conceitos rápidos

- **Documento**: um registro, parecido com um objeto JSON. Pode ter campos aninhados e listas.
- **Collection**: um grupo de documentos (o "equivalente" de uma tabela, mas sem esquema fixo).
- **Database**: um conjunto de collections.
- **BSON** (*Binary JSON*): formato binário que o MongoDB usa por baixo. É um JSON com mais tipos (`ObjectId`, `Date`, `Decimal128`, dados binários) e que é mais rápido de ler e percorrer. Cada documento tem limite de **16 MB**.
- **`_id`**: chave primária obrigatória e única na collection. Se você não informar, o MongoDB gera um `ObjectId` sozinho.
- **Schema flexível**: documentos da mesma collection podem ter campos diferentes. Liberdade boa, mas vira bagunça sem disciplina. Dá para impor regras com *schema validation* (`$jsonSchema`) quando quiser.

### Embutir vs referenciar

A decisão de modelagem mais importante no MongoDB:

- **Embutir** (*embedding*): colocar os dados relacionados dentro do mesmo documento (ex.: itens dentro do pedido). Uma leitura traz tudo, e a escrita é atômica por documento. Use quando os dados são lidos juntos e o "filho" não faz sentido sozinho.
- **Referenciar** (*referencing*): guardar só o `_id` do outro documento (ex.: `clienteId` no pedido). Use quando o dado é compartilhado, cresce sem limite (risco de estourar os 16 MB) ou muda com frequência em vários lugares.

Regra de bolso: **modele pensando em como a aplicação lê os dados**, não em normalizar tudo como no relacional.

## Subindo com Docker

Forma mais rápida, só para testar (os dados somem se você apagar o container, pois não há volume):

```shell title="subir o MongoDB (teste rápido)"
# Sobe o Mongo na porta padrão 27017, com usuário root e senha definidos por variável
docker run -d --name uni-mongo \
  -p 27017:27017 \
  -e MONGO_INITDB_ROOT_USERNAME=<usuario> \
  -e MONGO_INITDB_ROOT_PASSWORD=<senha> \
  mongo:8.0
```

Para uso de verdade, prefira o Compose com volume, para os dados sobreviverem a recriações do container:

```yaml title="docker-compose.yml"
services:
  mongo:
    image: mongo:8.0                 # versão fixa, evita surpresa com "latest"
    container_name: uni-mongo
    restart: unless-stopped
    environment:
      MONGO_INITDB_ROOT_USERNAME: <usuario>
      MONGO_INITDB_ROOT_PASSWORD: <senha>
    ports:
      - "27017:27017"                # <porta-host>:<porta-container>
    volumes:
      - mongo-data:/data/db          # pasta onde o Mongo guarda os dados

  # Opcional: interface web simples para espiar os dados
  mongo-express:
    image: mongo-express:1.0.2
    container_name: uni-mongo-express
    restart: unless-stopped
    depends_on:
      - mongo
    environment:
      ME_CONFIG_MONGODB_SERVER: mongo   # nome do serviço acima
      ME_CONFIG_MONGODB_ADMINUSERNAME: <usuario>
      ME_CONFIG_MONGODB_ADMINPASSWORD: <senha>
      ME_CONFIG_BASICAUTH_USERNAME: <usuario-web>
      ME_CONFIG_BASICAUTH_PASSWORD: <senha-web>
    ports:
      - "8081:8081"

volumes:
  mongo-data:
```

```shell title="subir e acompanhar"
docker compose up -d
docker compose logs -f mongo
```

:::warning Usuário root só vale na primeira vez
As variáveis `MONGO_INITDB_ROOT_*` só são lidas quando o volume está **vazio**. Se você mudar a senha depois no Compose, nada acontece, porque o usuário já foi criado. Para recomeçar do zero, apague o volume (`docker compose down -v`), o que **apaga todos os dados**.
:::

## Acessando

### mongosh no container

O `mongosh` é o shell oficial (já vem na imagem). Ele fala JavaScript, então dá para usar variáveis e funções.

```shell title="abrir o mongosh dentro do container"
docker exec -it uni-mongo mongosh -u <usuario> -p <senha> --authenticationDatabase admin
# para sair: exit
```

### MongoDB Compass

O **Compass** é o cliente gráfico oficial e gratuito. Abra, clique em *New connection* e cole a string de conexão:

```text
mongodb://<usuario>:<senha>@localhost:27017/?authSource=admin
```

### String de conexão

É o endereço que o seu código usa para falar com o banco. Formato geral:

```text
mongodb://<usuario>:<senha>@<host>:<porta>/<banco>?authSource=admin
```

- `authSource=admin`: onde o usuário foi criado (o root do Docker vive no banco `admin`).
- Senha com caracteres especiais (`@`, `:`, `/`) precisa ser codificada em URL (*percent-encoding*).
- Em cluster/Atlas aparece também o formato `mongodb+srv://`, que descobre os servidores via DNS.

## Primeiros comandos

No `mongosh`, o banco é criado "no primeiro uso": não precisa de `CREATE DATABASE`.

```javascript title="escolher banco e inserir"
// Troca para o banco "loja" (cria quando você gravar o primeiro dado)
use loja

// Insere um documento; a collection "clientes" nasce junto
db.clientes.insertOne({
  nome: "Ana",
  email: "ana@exemplo.com",
  idade: 28,
  tags: ["admin", "beta"]
})

// Vários de uma vez
db.clientes.insertMany([
  { nome: "Bruno", email: "bruno@exemplo.com", idade: 35 },
  { nome: "Carla", email: "carla@exemplo.com", idade: 22 }
])
```

```javascript title="consultar"
// Todos os documentos
db.clientes.find()

// Filtro + projeção (só nome e email; 0 esconde o _id)
db.clientes.find({ idade: { $gte: 25 } }, { nome: 1, email: 1, _id: 0 })

// Um só, ordenado e limitado
db.clientes.find().sort({ idade: -1 }).limit(1)
```

```javascript title="atualizar e apagar"
// $set altera só os campos citados (sem ele, você troca o documento inteiro)
db.clientes.updateOne(
  { email: "ana@exemplo.com" },
  { $set: { idade: 29 }, $push: { tags: "vip" } }
)

// Apaga um documento
db.clientes.deleteOne({ email: "carla@exemplo.com" })
```

```javascript title="índice"
// Índice único no e-mail: acelera a busca e impede duplicados
db.clientes.createIndex({ email: 1 }, { unique: true })

// Confere se a consulta está usando o índice (procure IXSCAN no resultado)
db.clientes.find({ email: "ana@exemplo.com" }).explain("executionStats")
```

```javascript title="aggregate simples"
// Pipeline: filtra, agrupa e ordena (parecido com WHERE + GROUP BY + ORDER BY)
db.pedidos.aggregate([
  { $match: { status: "pago" } },
  { $group: { _id: "$clienteId", total: { $sum: "$valor" }, qtd: { $sum: 1 } } },
  { $sort: { total: -1 } },
  { $limit: 5 }
])
```

:::tip Dica
Precisa "juntar" collections? Existe o estágio `$lookup` no `aggregate`, que faz algo parecido com um `LEFT JOIN`. Funciona, mas se você usa muito, talvez valha embutir os dados.
:::

## Vantagens

- **Modelo natural para o código**: o documento vira objeto na sua linguagem, sem ORM pesado.
- **Schema flexível**: adicionar campo novo não exige migration nem `ALTER TABLE`.
- **Leitura rápida de dados "completos"**: embutir evita `JOIN`s e traz tudo numa leitura só.
- **Escala horizontal nativa**: *replica set* para alta disponibilidade e *sharding* para distribuir dados.
- **Consultas ricas**: filtros, índices compostos, texto, geoespacial, TTL (expira dados sozinho) e o pipeline de `aggregate`.
- **Ecossistema**: drivers oficiais para as principais linguagens, Compass e o serviço gerenciado Atlas.

## Desvantagens

- **Relacionamentos são mais trabalhosos**: muitos "vários para vários" pedem `$lookup` ou duplicação de dados.
- **Duplicação e consistência**: dados embutidos repetidos precisam ser atualizados em vários lugares.
- **Flexibilidade cobra juros**: sem validação e convenções, a collection vira um cemitério de formatos diferentes.
- **Limite de 16 MB por documento**: listas que crescem sem parar são um risco.
- **Transações têm custo**: existem, mas exigem replica set e são mais pesadas que um update de documento único.
- **Uso de memória e disco**: costuma consumir mais que um relacional equivalente, pois guarda os nomes dos campos em cada documento.

## Conceitos de produção

### Replica set

Grupo de servidores `mongod` que mantêm cópias dos mesmos dados: um **primário** (recebe as escritas) e **secundários** (replicam). Se o primário cair, os outros elegem um novo sozinhos (*failover* automático). É o mínimo para produção.

### Sharding

Divide uma collection grande entre vários servidores (*shards*), usando uma **shard key**. Serve para quando um servidor só não aguenta volume ou escrita. Escolher a shard key errada é difícil de desfazer, então só entre nisso se precisar mesmo.

### Transações

Operações em **um único documento** já são atômicas. Para vários documentos, existem transações multi-documento (desde a 4.0 em replica set e a 4.2 em sharding). Precisam de replica set, mesmo que de um nó só.

:::note Transação em desenvolvimento local
O container simples do exemplo é um servidor *standalone*, sem replica set, então transações multi-documento não funcionam nele. Para testá-las, suba o `mongod` com `--replSet` e rode `rs.initiate()` uma vez.
:::

### Índices

Sem índice, o MongoDB lê a collection inteira (*COLLSCAN*). Com índice, vai direto ao ponto (*IXSCAN*). Tipos comuns: simples, composto, único, TTL, texto e geoespacial. Mais sobre eles em "Dicas e armadilhas".

## Onde e quando usar

- **Catálogos e conteúdo**: produtos com atributos diferentes por categoria, artigos, CMS.
- **Perfis e preferências de usuário**: dados com forma variável.
- **Eventos, logs e dados de IoT**: muita escrita, estrutura que muda (inclusive com collections de séries temporais).
- **Prototipação e MVPs**: o modelo muda toda semana e você não quer migrar tabelas.
- **Dados hierárquicos**: tudo que já é "uma árvore" de objetos.
- **Backend de apps** que leem "o objeto inteiro" na maioria das requisições.

## Quando NÃO usar

- **Dados muito relacionais**: finanças, estoque e ERPs com muitas relações e integridade forte entre tabelas. Um relacional (PostgreSQL, MySQL) serve melhor.
- **Transações complexas em todo lugar**: se quase toda operação mexe em vários registros ao mesmo tempo.
- **Relatórios com muitos `JOIN`s ad hoc**: SQL é mais confortável e otimizado para isso.
- **Cache ou chave-valor simples**: para isso existe o Redis, bem mais leve.
- **Equipe sem tempo de modelar**: "sem schema" não significa "sem modelagem".

## MongoDB vs relacional

| Aspecto            | MongoDB                                  | Relacional (ex.: PostgreSQL)              |
| ------------------ | ---------------------------------------- | ----------------------------------------- |
| Unidade de dado    | Documento (BSON) em collection           | Linha em tabela                           |
| Esquema            | Flexível (validação opcional)            | Rígido, definido antecipadamente          |
| Relacionamentos    | Embutir ou referenciar (`$lookup`)       | Chaves estrangeiras e `JOIN`              |
| Consulta           | API de consultas e `aggregate` (JSON)    | SQL                                       |
| Transações         | Atômico por documento; multi-doc com replica set | ACID completo e maduro            |
| Escala             | Sharding nativo                          | Vertical; horizontal exige mais esforço   |
| Melhor para        | Dados variáveis, leitura do objeto inteiro | Dados estruturados e muito relacionados |

## Quem usa e por quê

A MongoDB Inc. divulga muitos casos de uso em [mongodb.com/customers](https://www.mongodb.com/solutions/customer-case-studies). Padrões que aparecem nos relatos públicos, sem entrar em números:

- **Empresas de varejo e catálogo** usam pela flexibilidade de atributos de produto.
- **Fintechs e telecom** aparecem em estudos de caso, principalmente para dados de clientes e eventos.
- **Times de produto** escolhem pela velocidade de iteração: o schema acompanha o código.

Confira os estudos de caso oficiais para saber quem usa hoje e em qual cenário, porque essa lista muda com o tempo.

## Dicas e armadilhas

:::warning Licença (SSPL)
O MongoDB Community usa a **SSPL** (*Server Side Public License*), que não é considerada open source pela OSI. Para usar internamente ou em seu app, sem vender o MongoDB como serviço, normalmente não há problema; se for oferecer o banco como serviço a terceiros, leia a licença.
:::

**Modelagem**

- Modele pelas **consultas** que sua aplicação faz, não pelas entidades.
- Embuta o que é lido junto; referencie o que é compartilhado ou cresce sem limite.
- Evite arrays que crescem para sempre dentro do documento (limite de 16 MB e queda de desempenho).
- Defina validação (`$jsonSchema`) nas collections importantes para não perder o controle do formato.

**Índices**

- Crie índice nos campos que você filtra e ordena com frequência; use `explain()` para confirmar.
- Em índice composto, **a ordem dos campos importa**: `{ a: 1, b: 1 }` ajuda buscas por `a` e por `a` + `b`, mas não só por `b`.
- Índice demais deixa a escrita mais lenta e gasta memória. Crie só o necessário.
- Para dados com validade (sessões, tokens), use índice TTL em vez de rodar script de limpeza.

**Operação**

- **Nunca** exponha a porta `27017` à internet sem autenticação e firewall.
- Use `docker compose down` sem `-v` para não apagar o volume por acidente.
- Faça backup (`mongodump`/`mongorestore` ou snapshots do volume) e **teste a restauração**.
- `updateOne` exige operadores como `$set`; para trocar o documento inteiro use `replaceOne` de propósito, porque ele apaga os campos que você não enviar.

## Referências

- [Documentação oficial do MongoDB](https://www.mongodb.com/docs/manual/)
- [Modelagem de dados (data modeling)](https://www.mongodb.com/docs/manual/data-modeling/)
- [Imagem oficial `mongo` no Docker Hub](https://hub.docker.com/_/mongo)
- [MongoDB Compass](https://www.mongodb.com/docs/compass/current/)
- [Replica sets](https://www.mongodb.com/docs/manual/replication/) e [Sharding](https://www.mongodb.com/docs/manual/sharding/)
- [Transações](https://www.mongodb.com/docs/manual/core/transactions/)
