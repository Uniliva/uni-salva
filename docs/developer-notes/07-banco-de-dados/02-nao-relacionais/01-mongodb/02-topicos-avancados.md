---
title: "MongoDB: tópicos avançados"
description: "MongoDB além do básico: padrões de modelagem, índices compostos e regra ESR, explain, aggregation, change streams, transações, read/write concern, sharding, TTL, validação, backup, e como rodar na cloud (Atlas, DocumentDB, Cosmos DB)."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [mongodb, nosql, atlas, documentdb, cosmos-db, performance, cloud, banco-de-dados]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Depois do [guia rápido](./01-guia-rapido.md), este é o "nível 2": como modelar com padrões que funcionam, montar índices compostos do jeito certo (regra **ESR**), ler um `explain` sem medo, usar *change streams*, transações e *read/write concern* com consciência, escolher uma *shard key* sem se arrepender, e **rodar na nuvem** (MongoDB Atlas, Amazon DocumentDB, Azure Cosmos DB) sabendo onde a compatibilidade termina. No fim tem checklist e a lista de pegadinhas que mais derrubam produção.
:::

## Dicas avançadas

### Modelagem: padrões que valem decorar

O guia rápido falou de embutir vs referenciar. Na prática, quase todo problema real cai em um destes padrões:

| Padrão | Problema que resolve | Ideia |
| --- | --- | --- |
| **Subset** | Documento enorme, mas a tela só usa uma fração | Embuta só os N itens mais usados (ex.: 10 últimas avaliações) e deixe o resto em outra collection |
| **Extended reference** | `$lookup` em toda leitura | Referencie, mas copie junto os poucos campos que você sempre exibe (ex.: `cliente.nome`) |
| **Bucket** | Série de eventos/medições, milhões de documentos pequenos | Agrupe por janela de tempo (ex.: 1 documento por sensor por hora, com array de leituras). Para séries temporais, avalie as *time series collections* nativas |
| **Computed** | Cálculo caro repetido em toda leitura | Guarde o resultado pronto (total do pedido, contadores) e atualize na escrita |
| **Outlier** | 1% dos documentos é gigante (o "influencer" com milhões de seguidores) | Marque o documento fora da curva e trate-o à parte, em vez de deformar o modelo todo |
| **Schema versioning** | Evoluir o formato sem migrar tudo de uma vez | Campo `schemaVersion` no documento; o código lê as versões antigas e migra aos poucos |

```javascript title="extended reference: pedido com cópia dos campos que a tela usa"
// O pedido guarda a referência (clienteId) E uma cópia do nome.
// Leitura da lista de pedidos não precisa de $lookup.
db.pedidos.insertOne({
  clienteId: ObjectId("<id-do-cliente>"),
  cliente: { nome: "Ana" },   // cópia: atualize se o nome mudar (raro)
  itens: [{ sku: "<sku>", qtd: 2, preco: Decimal128("19.90") }],
  schemaVersion: 2,
  criadoEm: new Date()
})
```

:::tip Dinheiro não é `double`
Use `Decimal128` (ou inteiros em centavos) para valores monetários. `double` acumula erro de arredondamento.
:::

### Índices compostos e a regra ESR

Em índice composto, a ordem dos campos decide tudo. A regra de bolso é **ESR**: primeiro os campos de **E**quality (igualdade), depois **S**ort (ordenação), por último **R**ange (intervalos como `$gt`, `$lt`, `$in` grande).

```javascript title="consulta e o índice ESR dela"
// Consulta: status igual a "pago", ordenado por criadoEm, valor maior que 100
db.pedidos.find({ status: "pago", valor: { $gt: 100 } }).sort({ criadoEm: -1 })

// Índice ESR: Equality (status), Sort (criadoEm), Range (valor)
db.pedidos.createIndex({ status: 1, criadoEm: -1, valor: 1 })
```

Se você inverter e colocar o range antes do sort, o MongoDB não consegue devolver já ordenado e precisa ordenar em memória (estágio `SORT`, com limite de memória).

Outros tipos de índice que salvam:

```javascript title="índices especiais"
// Parcial: indexa só o que importa (menor, mais rápido de manter)
db.pedidos.createIndex(
  { criadoEm: -1 },
  { partialFilterExpression: { status: "aberto" } }
)

// Covered query: se o índice tem todos os campos filtrados E projetados,
// o Mongo nem lê o documento (procure totalDocsExamined: 0 no explain)
db.clientes.createIndex({ email: 1, nome: 1 })
db.clientes.find({ email: "ana@exemplo.com" }, { _id: 0, email: 1, nome: 1 })

// Hidden: "desliga" o índice para testar o impacto sem apagá-lo
db.pedidos.hideIndex("status_1_criadoEm_-1_valor_1")
```

Para achar índice que ninguém usa: `db.pedidos.aggregate([{ $indexStats: {} }])` mostra quantas vezes cada um foi usado desde a última reinicialização.

### Lendo o explain

```javascript title="explain com métricas reais de execução"
db.pedidos.find({ status: "pago" }).sort({ criadoEm: -1 }).explain("executionStats")
```

O que olhar, nesta ordem:

1. **`winningPlan.stage`**: `IXSCAN` (usou índice) é bom; `COLLSCAN` (leu a collection toda) é suspeito em collection grande.
2. **`totalDocsExamined` vs `nReturned`**: se examina 1 milhão para devolver 10, falta índice (ou ele está na ordem errada).
3. **`totalKeysExamined`**: chaves de índice percorridas; também deve ficar perto de `nReturned`.
4. **Estágio `SORT`** no plano: ordenação em memória. Em geral dá para eliminar com índice ESR.
5. **`executionTimeMillis`**: o tempo real.

### Aggregation pipeline sem dor

O pipeline passa os documentos por estágios, na ordem. Regras que mudam a performance:

- **`$match` e `$sort` o mais cedo possível**: só ali eles aproveitam índice.
- **`$project`/`$unset` cedo** para carregar menos dados nos estágios seguintes.
- **`$lookup` custa**: faça em poucos documentos (depois do `$match` e do `$limit`) e com o campo da collection de destino indexado.
- Estágios como `$group` e `$sort` sem índice estouram o limite de memória (100 MB por estágio); `allowDiskUse: true` permite usar disco, ao custo de lentidão.

```javascript title="top 5 clientes do mês, com $lookup no final (poucos documentos)"
db.pedidos.aggregate([
  // 1. filtra primeiro, para poder usar índice em status + criadoEm
  { $match: { status: "pago", criadoEm: { $gte: ISODate("2026-12-01") } } },
  // 2. agrupa e soma
  { $group: { _id: "$clienteId", total: { $sum: "$valor" } } },
  // 3. só os 5 maiores
  { $sort: { total: -1 } },
  { $limit: 5 },
  // 4. agora sim junta com clientes (só 5 lookups)
  { $lookup: { from: "clientes", localField: "_id", foreignField: "_id", as: "cliente" } }
], { allowDiskUse: true })
```

:::tip Paginação
`skip(100000)` ainda percorre 100 mil documentos. Prefira paginação por intervalo: guarde o último `_id` (ou `criadoEm`) da página anterior e filtre com `{ _id: { $gt: <ultimo-id> } }`.
:::

### Change streams

Permitem "escutar" mudanças (insert, update, delete) em uma collection, um banco ou o cluster inteiro, sem ficar fazendo polling. Exigem **replica set** (ou cluster sharded), porque se apoiam no *oplog*.

```javascript title="escutar pedidos pagos (mongosh)"
// O pipeline filtra no servidor: só entra no stream o que interessa
const stream = db.pedidos.watch(
  [{ $match: { operationType: "update", "updateDescription.updatedFields.status": "pago" } }],
  { fullDocument: "updateLookup" }   // traz o documento completo junto
)

while (!stream.isClosed()) {
  const evento = stream.tryNext()
  if (evento) {
    printjson(evento.fullDocument)
    // Guarde evento._id (resume token): se o consumidor cair,
    // retome com { resumeAfter: <token> } sem perder eventos
  }
}
```

Pontos de atenção:

- Guarde o **resume token** de forma durável. Se o consumidor ficar fora por mais tempo do que a janela do oplog cobre, o resume falha.
- Cada stream aberto consome recursos do servidor; não crie um por usuário final.
- Para integrar com filas (Kafka etc.), use um conector oficial em vez de reinventar.

### Transações, replica set, read e write concern

Atualização de **um** documento já é atômica, e embutir bem o modelo evita a maioria das transações. Quando precisar de várias operações juntas:

```javascript title="transação multi-documento (mongosh, exige replica set)"
const sessao = db.getMongo().startSession()
const pedidos = sessao.getDatabase("loja").pedidos
const estoque = sessao.getDatabase("loja").estoque

sessao.startTransaction({
  readConcern: { level: "snapshot" },
  writeConcern: { w: "majority" }
})
try {
  pedidos.insertOne({ sku: "<sku>", qtd: 1 })
  estoque.updateOne({ sku: "<sku>" }, { $inc: { qtd: -1 } })
  sessao.commitTransaction()
} catch (e) {
  sessao.abortTransaction()   // desfaz tudo
  throw e
} finally {
  sessao.endSession()
}
```

Mantenha transações **curtas** (por padrão o limite é de 60 segundos, configurável no servidor; confira o valor da sua versão) e com poucos documentos. Nos drivers, prefira a API de callback (`withTransaction`), que já refaz a transação em erros transitórios.

Os níveis de garantia, em linguagem humana:

| Conceito | O que controla | Opções comuns |
| --- | --- | --- |
| **Write concern** (`w`) | Quantos nós precisam confirmar a escrita antes de o cliente receber "ok" | `w: 1` (só o primário), `w: "majority"` (maioria, sobrevive a failover) |
| **Journal** (`j`) | Se a confirmação espera o dado ir para o *journal* em disco | `j: true` |
| **Read concern** | Que "versão" do dado você enxerga | `local`, `majority` (só dado já confirmado pela maioria), `snapshot` (em transações) |
| **Read preference** | De qual nó a leitura sai | `primary` (padrão), `secondaryPreferred`, `nearest` |

:::warning Ler de secundário pode devolver dado velho
Réplicas têm atraso (*replication lag*). Usar `secondaryPreferred` para aliviar o primário é válido, mas só para telas que toleram dado levemente desatualizado. Para "ler o que acabei de escrever", fique no primário ou use sessões causalmente consistentes.
:::

Os padrões de versões recentes do servidor mudaram em alguns pontos (por exemplo, o write concern padrão passou a ser `majority` na maioria dos cenários desde a 5.0). Confira a página de *write concern* da sua versão antes de depender do padrão.

### Sharding e shard key

Faça sharding só quando um replica set (com índices bons e hardware dimensionado) realmente não aguenta. A shard key é a decisão mais cara do banco inteiro.

Uma boa shard key tem:

- **Alta cardinalidade**: muitos valores distintos (nada de `status` ou `pais`).
- **Baixa frequência**: nenhum valor domina a collection.
- **Sem crescimento monotônico**: `_id` do tipo `ObjectId` ou `criadoEm` como chave simples joga todas as escritas no mesmo shard (o "hot shard").
- **Presença nas consultas mais comuns**: sem a shard key no filtro, a consulta vira *scatter-gather* (vai em todos os shards).

```javascript title="habilitar sharding com chave hasheada"
// Hasheada distribui escritas uniformemente, mas faz range queries virarem scatter-gather
sh.shardCollection("loja.eventos", { usuarioId: "hashed" })

// Composta: boa para multi-tenant (consultas por tenant caem em poucos shards)
sh.shardCollection("loja.pedidos", { tenantId: 1, criadoEm: 1 })
```

Desde versões recentes (5.0 em diante) é possível **reshard** uma collection e (4.4+) refinar a chave adicionando sufixos, mas são operações pesadas. Confira a documentação da sua versão e teste em ambiente de homologação antes.

### TTL: dados que se apagam sozinhos

```javascript title="sessões expiram 1 hora depois de criadoEm"
// O campo precisa ser do tipo Date, senão o documento nunca expira
db.sessoes.createIndex({ criadoEm: 1 }, { expireAfterSeconds: 3600 })

// Variante: expira em um horário exato guardado no próprio documento
db.tokens.createIndex({ expiraEm: 1 }, { expireAfterSeconds: 0 })
```

O processo que apaga roda periodicamente (aproximadamente a cada minuto), então a remoção **não é instantânea**. Em collections muito grandes, apagar muita coisa de uma vez gera carga; planeje.

### Schema validation

Liberdade com guarda-corpo: o banco recusa documento fora do formato.

```javascript title="exigir campos e tipos em clientes"
db.runCommand({
  collMod: "clientes",
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["nome", "email"],
      properties: {
        nome:  { bsonType: "string", minLength: 1 },
        email: { bsonType: "string", pattern: "^.+@.+$" },
        idade: { bsonType: "int", minimum: 0 }
      }
    }
  },
  validationLevel: "moderate",   // só valida inserts e updates em docs já válidos
  validationAction: "error"      // "warn" só registra no log (bom para ensaiar)
})
```

Dica de migração: comece com `validationAction: "warn"`, corrija os dados que aparecerem no log e só então troque para `"error"`.

### Backup e restore

Para bancos pequenos e médios, `mongodump`/`mongorestore` resolvem. Para volumes grandes, prefira snapshots de disco (EBS, disco gerenciado) ou o backup do serviço gerenciado, porque dump lógico é lento de restaurar.

```shell title="dump compactado em um único arquivo"
# --oplog dá um ponto no tempo consistente em replica set (não vale com --db/--collection)
mongodump --uri="mongodb://<usuario>:<senha>@<host>:27017/?authSource=admin" \
  --oplog --gzip --archive=/backups/mongo-<data>.gz
```

```shell title="restaurar do arquivo"
# --drop apaga a collection antes de restaurar; --oplogReplay aplica o oplog do dump
mongorestore --uri="mongodb://<usuario>:<senha>@<host>:27017/?authSource=admin" \
  --gzip --archive=/backups/mongo-<data>.gz --oplogReplay
```

:::danger Backup que nunca foi restaurado não é backup
Agende um teste de restore (num ambiente descartável) e meça quanto tempo leva. Esse tempo é o seu RTO real. Se precisar de recuperação em um ponto específico no tempo (*point-in-time recovery*), você precisa de snapshots mais oplog, ou de um serviço que ofereça isso (o Atlas oferece, confira o plano).
:::

### Monitoramento

O básico que já resolve muita dor de cabeça:

```javascript title="o que está rodando agora e o que está lento"
// Operações em andamento há mais de 5 segundos
db.currentOp({ active: true, secs_running: { $gt: 5 } })

// Profiler: registra operações mais lentas que 100 ms (use com parcimônia em produção)
db.setProfilingLevel(1, { slowms: 100 })
db.system.profile.find().sort({ ts: -1 }).limit(5)
```

```shell title="ferramentas de linha de comando"
# Painel ao vivo: inserts/queries/updates por segundo, conexões, etc.
mongostat --uri="mongodb://<usuario>:<senha>@<host>:27017/?authSource=admin"
# Tempo gasto lendo/escrevendo por collection
mongotop --uri="mongodb://<usuario>:<senha>@<host>:27017/?authSource=admin"
```

Métricas para observar sempre: conexões abertas, *replication lag*, tamanho do oplog (janela em horas), uso de cache do WiredTiger, operações lentas, `queued` de leitores/escritores e espaço em disco. No Atlas, tudo isso já vem em gráficos; em self-hosted, use o `mongodb_exporter` com Prometheus e Grafana.

### Segurança

- **Autenticação ligada** (`security.authorization: enabled`) e usuários com **privilégio mínimo** (um role por serviço, nunca `root` na aplicação).
- **TLS** em toda conexão, inclusive entre os nós do replica set.
- **Rede fechada**: `bindIp` restrito, firewall/security group só com os IPs da aplicação.
- **Cifrar dados**: criptografia em repouso (no disco) e, para campos sensíveis, *Client-Side Field Level Encryption* ou *Queryable Encryption* (confira a disponibilidade por edição e versão).
- **Injeção de operador**: se você repassa JSON da requisição direto para o filtro, alguém pode mandar `{ "senha": { "$ne": null } }` e entrar sem senha. Valide os tipos (string é string) e nunca use `$where` com entrada do usuário.

```javascript title="criar um usuário só com leitura em um banco"
use loja
db.createUser({
  user: "<usuario-leitura>",
  pwd: passwordPrompt(),   // pede a senha no terminal, sem deixar no histórico
  roles: [{ role: "read", db: "loja" }]
})
```

## Usando na cloud

### Quem oferece o quê

| Opção | O que é de verdade | Onde roda |
| --- | --- | --- |
| **MongoDB Atlas** | O MongoDB "de verdade", operado pela própria MongoDB Inc. | AWS, Azure e GCP (inclusive cluster multi-cloud) |
| **Amazon DocumentDB** | Serviço da AWS que **emula a API** do MongoDB sobre um motor próprio (não é o MongoDB) | AWS |
| **Azure Cosmos DB for MongoDB** | Serviço da Azure com API compatível, em dois modelos (RU e vCore, veja abaixo) | Azure |
| **Self-hosted** | Você instala e opera o `mongod` em VMs ou Kubernetes | Qualquer lugar |

No GCP não existe um serviço próprio do Google que seja o MongoDB: o caminho tradicional é o **Atlas na região GCP** (também contratável pelo Google Cloud Marketplace). O Google tem o Firestore, que passou a oferecer modo compatível com a API do MongoDB; como isso é recente e evolui rápido, confira o estado atual na documentação do Firestore antes de apostar nele.

### MongoDB Atlas (AWS, Azure, GCP)

É a opção "oficial" e a mais completa: mesma API do MongoDB de verdade, versões novas primeiro, e extras como busca de texto (*Atlas Search*), busca vetorial (*Vector Search*), *Online Archive* e gatilhos.

Como subir:

1. Crie conta, organização e projeto no Atlas.
2. Crie o cluster escolhendo **provedor** (AWS/Azure/GCP), **região** (perto da aplicação) e **tier** (M0 gratuito para estudo, M10 ou maior para produção; confira o que cada tier inclui, porque limites e recursos mudam).
3. Libere a rede (*IP access list*) ou, melhor, configure acesso privado.
4. Crie um usuário de banco (separado do usuário da conta Atlas).
5. Copie a string `mongodb+srv://` em *Connect*.

```text
mongodb+srv://<usuario>:<senha>@<cluster>.<id>.mongodb.net/<banco>?retryWrites=true&w=majority
```

```shell title="conectar pelo mongosh"
mongosh "mongodb+srv://<cluster>.<id>.mongodb.net/<banco>" --username <usuario>
```

Alta disponibilidade e réplicas:

- Todo cluster Atlas pago já é um **replica set de 3 nós** espalhados em zonas de disponibilidade da região.
- Dá para adicionar nós **somente leitura** e **analíticos** (para relatórios sem concorrer com a aplicação), e distribuir em várias regiões.
- Se precisar escalar escrita, o Atlas faz **sharding** gerenciado nos tiers maiores.

Conexão privada (recomendado em produção): o Atlas suporta **AWS PrivateLink**, **Azure Private Link** e **GCP Private Service Connect**, além de *VPC/VNet peering*. Assim o tráfego não passa pela internet pública.

Backup: *Cloud Backup* com snapshots e opção de restauração em ponto no tempo (*continuous cloud backup*), de acordo com o tier. Confira retenção, custo de armazenamento dos snapshots e se o seu plano inclui PITR.

Custos e pegadinhas:

- Você paga pelo **tier do cluster** (CPU/RAM/disco), pelo **armazenamento de backup**, e pela **transferência de dados** entre regiões ou para a internet. Cluster multi-região e *cross-cloud* encarecem e geram tráfego.
- O IP access list aberto para `0.0.0.0/0` "para funcionar" é a causa número um de cluster exposto. Evite.
- Auto-scaling é útil, mas defina um teto, senão um pico (ou um loop de bug) vira conta alta.
- O Atlas tem modalidade *serverless*, mas a MongoDB anunciou mudanças nessa linha de produto; confira o status atual antes de adotar.
- Preços: use a calculadora e a página de preços do Atlas, que variam por provedor e região. Não confie em números de blog (nem os daqui, que não existem de propósito).

Lock-in: baixo para o **banco** (o MongoDB da Atlas é o mesmo da Community/Enterprise, e dá para sair com `mongodump` ou *live migration*). Cresce se você depender de Atlas Search, Vector Search, Triggers e App Services, que não têm equivalente self-hosted idêntico.

### Amazon DocumentDB

Serviço da AWS **compatível com a API do MongoDB**, mas com motor próprio: armazenamento separado da computação (dados replicados em 6 cópias em 3 zonas de disponibilidade), até 15 réplicas de leitura, e integração nativa com IAM, VPC, KMS e CloudWatch.

O ponto central é: **compatível não é igual**. Ele implementa a API de uma versão do MongoDB (confira quais versões de compatibilidade estão disponíveis hoje) e não todos os recursos.

Diferenças que mais aparecem, para você validar na [lista de APIs e operadores suportados](https://docs.aws.amazon.com/documentdb/latest/developerguide/mongo-apis.html):

- **Operadores e estágios de aggregation** ausentes ou com comportamento diferente, principalmente nos mais novos.
- **Change streams** existem, mas precisam ser **habilitados por collection** e têm retenção própria.
- **Transações e read/write concern** têm suporte parcial; as semânticas não são idênticas.
- **Índices**: alguns tipos e opções não existem ou diferem (texto, por exemplo, e opções avançadas de índice).
- **Drivers e parâmetros de conexão**: o serviço exige TLS por padrão, e versões antigas exigiam `retryWrites=false`; confira o que a sua versão aceita.
- **Sharding**: a variante *Elastic Clusters* oferece sharding, com limitações próprias.
- Os **planos de execução** são diferentes (o `explain` não é igual ao do MongoDB).
- **Licença e roadmap**: a AWS decide o que implementa e quando, e o MongoDB novo nem sempre chega.

```shell title="conectar ao DocumentDB (mongosh)"
# Baixe o bundle de CA da AWS e aponte para ele; o cluster só aceita TLS
mongosh "mongodb://<usuario>:<senha>@<endpoint-do-cluster>:27017/<banco>?tls=true&tlsCAFile=<caminho-do-global-bundle.pem>&replicaSet=rs0&readPreference=secondaryPreferred"
```

Acesso: o cluster fica dentro de uma **VPC** (sem endpoint público por padrão). A aplicação precisa estar na mesma VPC ou conectada a ela (peering, VPN, bastion).

Quando vale: você já é 100% AWS, quer integração com o ecossistema (IAM, KMS, backups automáticos) e sua aplicação usa um subconjunto simples da API. **Rode a suíte de testes da sua aplicação contra o DocumentDB** antes de decidir, em vez de assumir.

Custos e pegadinhas: cobrança por instância (hora), armazenamento, I/O (confira a modalidade *I/O-Optimized* vs padrão), backup acima do incluído e transferência de dados. Use a calculadora da AWS.

Lock-in: médio. O dado sai com `mongodump`, mas o código pode ter se adaptado às limitações, e a recíproca (migrar do DocumentDB para MongoDB) também exige teste.

### Azure Cosmos DB for MongoDB

Serviço multi-modelo da Azure que expõe uma API compatível com o MongoDB. Há **dois modelos** bem diferentes, e vale escolher conscientemente:

| Modelo | Como funciona | Para quem |
| --- | --- | --- |
| **RU** (*Request Units*) | Você provisiona ou consome "unidades de requisição" por segundo; distribuição global, particionamento por *partition key* | Cargas que já usam Cosmos, necessidade de multi-região de escrita e SLA próprio da Azure |
| **vCore** | Cluster com vCPU, memória e disco, mais parecido com o MongoDB tradicional | Migrar apps MongoDB com menos atrito e previsibilidade de custo |

Pegadinhas:

- No modelo **RU**, toda operação "custa" RUs; passou da cota você recebe erro **429** (*throttling*) e precisa tratar com retry. Consultas sem índice e sem partition key gastam muito.
- A **partition key** (equivalente à shard key) precisa ser escolhida cedo e com cuidado, como no sharding.
- Compatibilidade também é parcial e varia por modelo e versão. Valide operadores e estágios de `aggregate` e o comportamento de transações e change streams na documentação da versão que você vai usar.
- Preço: depende do modelo (RU/s provisionado, autoscale, serverless ou vCore), da região e do armazenamento. Use a calculadora de preços da Azure.

Lock-in: médio no modelo RU (modelo de custo e de particionamento próprios), menor no vCore. Em ambos, teste a saída (dump e restore) antes de ficar dependente.

### Gerenciado vs self-hosted

| Critério | Gerenciado (Atlas etc.) | Self-hosted |
| --- | --- | --- |
| Operação (patches, failover, backup) | Do provedor | Sua (precisa de gente e de runbook) |
| Custo "de prateleira" | Maior por recurso | Menor, **sem contar** o tempo da equipe |
| Controle fino (versão, parâmetros, rede) | Limitado ao que o serviço expõe | Total |
| Compliance e dados dentro de casa | Depende de região e contrato | Você decide onde fica |
| Tempo para o primeiro cluster | Minutos | Horas a dias (para fazer direito) |

Regra de bolso: se o time é pequeno e o MongoDB não é o seu negócio, vá de gerenciado e **prefira Atlas se quer o MongoDB de verdade**. Self-hosted faz sentido com requisitos de soberania de dados, custo em escala muito grande com equipe de plantão preparada, ou ambiente isolado.

### Exemplo de provisionamento

Exemplo de IaC com o provider oficial do Atlas para Terraform, só para ilustrar o formato (confira nomes de atributos e versões na documentação do provider):

```hcl title="main.tf (trecho, ilustrativo)"
resource "mongodbatlas_advanced_cluster" "app" {
  project_id   = "<id-do-projeto>"
  name         = "<nome-do-cluster>"
  cluster_type = "REPLICASET"

  replication_specs {
    region_configs {
      provider_name = "AWS"            # ou AZURE / GCP
      region_name   = "<regiao>"       # use o nome no formato do Atlas
      priority      = 7
      electable_specs {
        instance_size = "<tier>"       # ex.: um tier M10 ou maior para produção
        node_count    = 3
      }
    }
  }
}
```

## Boas práticas

Checklist para revisar antes de ir para produção:

- [ ] Replica set com **no mínimo 3 nós** (nunca standalone em produção) e `w: "majority"` nas escritas importantes.
- [ ] Autenticação e TLS ligados; usuário da aplicação com privilégio mínimo; rede fechada.
- [ ] Toda consulta frequente com índice conferido por `explain` (sem `COLLSCAN` em collection grande).
- [ ] Índices compostos seguindo **ESR**; índices sem uso removidos (`$indexStats`).
- [ ] Modelo pensado pelas consultas; nada de array que cresce sem limite.
- [ ] Validação (`$jsonSchema`) nas collections críticas e campo `schemaVersion` onde o formato evolui.
- [ ] TTL em dados temporários (sessões, tokens, logs).
- [ ] Backup automático **e restore testado**, com RTO medido.
- [ ] Alertas: *replication lag*, disco, conexões, operações lentas, janela do oplog.
- [ ] Pool de conexões configurado no driver (um `MongoClient` por processo, reaproveitado).
- [ ] Retry com *backoff* para erros transitórios (failover, 429 no Cosmos).
- [ ] Versão do servidor e do driver fixadas e com plano de atualização.
- [ ] Em cloud: acesso privado, teto de auto-scaling e alerta de custo configurados.

## Armadilhas clássicas em produção

- **Porta aberta para a internet**: o clássico dos sequestros de banco com pedido de resgate. Autenticação desligada + `bindIp` aberto é convite.
- **Documento que cresce sem parar**: array de comentários, logs ou eventos dentro de um único documento, até bater nos 16 MB ou deixar tudo lento. Use *bucket* ou outra collection.
- **Shard key monotônica**: `_id`/`ObjectId` ou data como chave de sharding concentra escrita num único shard.
- **Índice na ordem errada**: ignorar ESR e ter `SORT` em memória em collection grande.
- **`skip` gigante** para paginar.
- **Leitura de secundário** para dado que precisa estar fresco.
- **Transação longa** segurando recursos e causando conflitos (`WriteConflict`).
- **Muitos índices**: cada escrita atualiza todos; a memória do cache do WiredTiger vai embora com eles.
- **`$lookup` em tudo**: se toda tela junta cinco collections, o modelo está pedindo para ser embutido (ou o banco errado).
- **Oplog pequeno demais**: um secundário parado por algum tempo não consegue mais sincronizar e precisa de *resync* completo; um change stream não consegue retomar.
- **Assumir que "compatível com MongoDB" é MongoDB**: descobrir só em produção que um operador não existe no DocumentDB ou no Cosmos. Teste a aplicação contra o serviço antes.
- **Restaurar com `--drop` no ambiente errado**: confira a URI antes de dar `Enter`.
- **Regras de validação novas** com `validationAction: "error"` sem ensaiar, derrubando escritas legítimas.
- **Conta surpresa na cloud**: cluster multi-região, backup retido para sempre e tráfego entre regiões sem alerta de custo.

## Referências

- [Documentação do MongoDB (manual)](https://www.mongodb.com/docs/manual/)
- [Data modeling e padrões de design](https://www.mongodb.com/docs/manual/data-modeling/) e a série [Building with Patterns](https://www.mongodb.com/blog/post/building-with-patterns-a-summary)
- [Regra ESR (Equality, Sort, Range)](https://www.mongodb.com/docs/manual/tutorial/equality-sort-range-guideline/)
- [Interpretar resultados do explain](https://www.mongodb.com/docs/manual/reference/explain-results/)
- [Aggregation pipeline](https://www.mongodb.com/docs/manual/core/aggregation-pipeline/)
- [Change streams](https://www.mongodb.com/docs/manual/changeStreams/)
- [Transações](https://www.mongodb.com/docs/manual/core/transactions/), [Read concern](https://www.mongodb.com/docs/manual/reference/read-concern/) e [Write concern](https://www.mongodb.com/docs/manual/reference/write-concern/)
- [Sharding e escolha da shard key](https://www.mongodb.com/docs/manual/core/sharding-shard-key/)
- [Índices TTL](https://www.mongodb.com/docs/manual/core/index-ttl/) e [Schema validation](https://www.mongodb.com/docs/manual/core/schema-validation/)
- [Backup com mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) e [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/)
- [Checklist de segurança](https://www.mongodb.com/docs/manual/administration/security-checklist/)
- [MongoDB Atlas (documentação)](https://www.mongodb.com/docs/atlas/)
- [Amazon DocumentDB: APIs e operadores suportados](https://docs.aws.amazon.com/documentdb/latest/developerguide/mongo-apis.html) e [Funcionalidades do DocumentDB](https://docs.aws.amazon.com/documentdb/latest/developerguide/what-is.html)
- [Azure Cosmos DB for MongoDB](https://learn.microsoft.com/azure/cosmos-db/mongodb/introduction)
