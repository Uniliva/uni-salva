---
title: "Firebase (Firestore): tópicos avançados"
description: "Firestore além do básico: modelagem sem joins, índices, listeners e offline, Security Rules, custo por operação, Auth, backup, multi-região, comparação com MongoDB e DynamoDB, e lock-in no Google Cloud."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [firebase, firestore, nosql, security-rules, indices, custos, backup, multi-regiao, gcp, lock-in]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Em produção, o Firestore se resume a quatro disciplinas: **modelar pela consulta** (sem joins, com duplicação consciente), **índices versionados**, **Security Rules testadas** e **vigiar a conta por operação**. O banco escala sozinho; o que não escala sozinho é a sua fatura se uma tela lê 5 mil documentos para mostrar 20. Esta nota assume que você leu o [guia rápido](./01-guia-rapido.md). Números exatos de preço e limites mudam: sempre confira nas páginas de [preços](https://firebase.google.com/docs/firestore/pricing) e de [quotas](https://firebase.google.com/docs/firestore/quotas).
:::

## Dicas avançadas

### Modelagem: sem joins, então desnormalize

Não existe `JOIN`. Você tem três estratégias, e todas custam algo:

| Estratégia | Como | Custo |
| ---------- | ---- | ----- |
| **Embutir** | guardar o dado dentro do documento (mapa ou lista) | documento cresce; vale só para dado pequeno e que cresce pouco |
| **Subcoleção** | `usuarios/ana/pedidos/{id}` | consulta pega os pedidos de uma pessoa, não de todas (a menos que use *collection group*) |
| **Duplicar** | copiar campos (ex.: nome do autor) em cada post | escrita multiplicada e risco de ficar desatualizado |

```javascript title="desnormalização: o post já carrega o que a tela precisa"
// O feed precisa de título e autor. Em vez de buscar o usuário a cada post,
// guardamos uma cópia mínima dele no próprio documento.
await setDoc(doc(db, "posts", "<id-do-post>"), {
  titulo: "Meu primeiro post",
  autor: { uid: "<uid>", nome: "Ana", foto: "<url-da-foto>" }, // cópia, não referência
  curtidas: 0,
  criadoEm: serverTimestamp(),
});
// Quando a Ana mudar de nome, uma Cloud Function (ou job) atualiza as cópias.
```

Regras de bolso:

- **Limite do documento**: há um tamanho máximo por documento (na casa de 1 MiB; confirme). Listas que crescem sem parar (comentários, eventos) vão para **subcoleção**, nunca para um array.
- **Limite de escrita por documento**: a taxa sustentada num único documento é baixa (cerca de uma escrita por segundo como diretriz; confirme). Contador global muito disputado precisa de **contador fragmentado** (vários documentos somados na leitura).
- **Profundidade**: subcoleções aninham, mas caminhos muito fundos só complicam. Raramente passe de 2 níveis.
- **Collection group query**: consulta todas as subcoleções com o mesmo nome (por exemplo, todos os `pedidos` de todos os usuários) e exige um índice próprio.
- **IDs**: deixe o Firestore gerar. IDs previsíveis e crescentes (timestamp) concentram escrita.
- **Consistência de duplicatas**: use **transações** ou **batch** (`writeBatch`) para atualizar documento e cópia juntos, ou aceite consistência eventual com função em segundo plano.

### Consultas e índices

O Firestore só executa consultas que consegue responder **lendo um intervalo de um índice**. Consequência: o custo da consulta depende do **tamanho do resultado**, não do tamanho da coleção. É a parte boa. A parte ruim é a lista de restrições.

- **Índice de campo único**: criado automaticamente para cada campo (dá para excluir campos do indexamento para economizar espaço e escrita).
- **Índice composto**: necessário quando você combina filtros em campos diferentes com ordenação, ou ordena por um campo e filtra por outro. **Você mesmo cria** (o erro no console traz um link pronto).
- Há regras sobre desigualdades (`<`, `>`, `!=`, `not-in`) e `OR`; elas evoluíram com as versões, então leia a página de *query limitations* atual antes de desenhar.
- Sem `LIKE` e sem busca em texto livre. Para prefixo, o truque é `where("nome", ">=", "ab")` com `<` o próximo prefixo. Para busca de verdade, use um serviço de busca ao lado.

```json title="firestore.indexes.json"
{
  "indexes": [
    {
      "collectionGroup": "pedidos",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "criadoEm", "order": "DESCENDING" }
      ]
    }
  ],
  "fieldOverrides": []
}
```

```shell title="publicar índices e regras"
# Versione os dois arquivos no Git e publique pelo CLI (ou no CI)
firebase deploy --only firestore:indexes,firestore:rules --project <id-do-projeto>
```

Paginação se faz com **cursores**, não com `offset` (o `offset` ainda cobra leitura dos documentos pulados).

```javascript title="paginação por cursor"
import { query, collection, orderBy, limit, startAfter, getDocs } from "firebase/firestore";

const pagina1 = await getDocs(query(collection(db, "posts"), orderBy("criadoEm", "desc"), limit(20)));
// Pega o último documento da página para continuar dele
const ultimo = pagina1.docs[pagina1.docs.length - 1];
const pagina2 = await getDocs(
  query(collection(db, "posts"), orderBy("criadoEm", "desc"), startAfter(ultimo), limit(20)),
);
```

**Agregações** (`count()`, `sum()`, `average()`) rodam no servidor sem baixar os documentos e são cobradas de forma diferenciada (muitas entradas de índice por leitura cobrada). É a forma certa de contar, em vez de ler tudo e usar `.length`. Confira a regra atual no preço.

### Tempo real e offline

- **Listener (`onSnapshot`)** mantém uma conexão e entrega só o que mudou. Você paga a leitura inicial do resultado e depois **uma leitura por documento que mudou ou entrou no resultado**.
- **Cache local**: no mobile é ligado por padrão; na web, configure a persistência (`persistentLocalCache`). Leituras vêm do cache quando offline, e escritas ficam numa fila.
- **Latência compensada**: a UI recebe a escrita local na hora (`hasPendingWrites` no metadata), e o servidor confirma depois. Se as Rules rejeitarem, a escrita local é revertida: trate esse caso na tela.
- **Offline não é conflito resolvido**: vale a última escrita que chegar ao servidor, por campo. Para somar, use `increment()` ou transações (transações **não** funcionam offline).

```javascript title="cache persistente na web"
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";

// Habilita cache em disco (IndexedDB) compartilhado entre abas
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});
```

### Security Rules: o seu "backend"

No SDK de cliente, as Rules **são** a camada de autorização. Elas não filtram resultados: uma consulta só passa se as Rules garantem que **qualquer** resultado possível seria permitido (por isso `where("dono", "==", uid)` na consulta precisa casar com a regra).

```text title="firestore.rules"
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function logado() { return request.auth != null; }
    function ehDono(uid) { return logado() && request.auth.uid == uid; }

    match /posts/{postId} {
      // Qualquer um lê; só usuário logado cria, e só como ele mesmo
      allow read: if true;
      allow create: if logado()
                    && request.resource.data.autor.uid == request.auth.uid
                    && request.resource.data.titulo is string
                    && request.resource.data.titulo.size() <= 120;
      // Edita ou apaga só o dono, e não pode trocar o autor
      allow update: if ehDono(resource.data.autor.uid)
                    && request.resource.data.autor.uid == resource.data.autor.uid;
      allow delete: if ehDono(resource.data.autor.uid);
    }
  }
}
```

Pontos que pegam muita gente:

- **Regras não são filtros**: negar não "esconde" documentos, derruba a consulta inteira.
- **Cada `get()`/`exists()` dentro da regra pode contar como leitura cobrada** e há limite de chamadas por avaliação. Prefira colocar o papel do usuário em *custom claims* do token.
- **Valide dados** (tipos, tamanhos, campos permitidos) na regra; é a única barreira contra um cliente malicioso.
- **Teste com o emulador** e a biblioteca `@firebase/rules-unit-testing`, e rode no CI.

### Firebase Auth e Firestore juntos

O **Firebase Authentication** emite um token (JWT) que o SDK anexa a cada requisição, e as Rules enxergam em `request.auth` (`uid`, `token.email`, *custom claims*). Não há integração a configurar: logou, está protegido.

```javascript title="login e uso do uid como chave"
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged } from "firebase/auth";

const auth = getAuth(app);
// (em dev) connectAuthEmulator(auth, "http://127.0.0.1:9099");

await signInWithEmailAndPassword(auth, "<email>", "<senha>");

// O uid é a chave natural do documento de perfil: usuarios/{uid}
onAuthStateChanged(auth, (user) => {
  if (user) console.log("logado como", user.uid);
});
```

No backend, o **Admin SDK** valida o token (`verifyIdToken`) e define *custom claims* (por exemplo `{ papel: "admin" }`), que viram `request.auth.token.papel` nas Rules. Claims vão no token, então mudanças só valem após renovar o token.

### SDK web, mobile e admin: quem usa o quê

| SDK | Roda onde | Respeita Rules? | Para quê |
| --- | --------- | --------------- | -------- |
| Web (modular) | navegador | sim | apps web; use o modular (importa só o que usa) |
| Android, iOS, Flutter, Unity | celular | sim | apps nativos, com cache offline padrão |
| **Admin** (Node, Java, Python, Go, etc.) | servidor confiável | **não** (privilégio total) | jobs, APIs, migrações, funções |

:::warning Nunca coloque o Admin SDK ou a conta de serviço em app de cliente
Quem tem a credencial de serviço ignora todas as Rules. Ela vive só em servidor, em gerenciador de segredos.
:::

### Custo: por leitura, escrita e exclusão

A cobrança é por **documento** lido, escrito ou apagado, mais armazenamento (dados e índices) e tráfego de saída. Há uma cota gratuita diária, cujo valor você confere na página de preços. Onde ela morde:

| Situação | Por que custa caro | Como evitar |
| -------- | ------------------ | ----------- |
| Listener em coleção grande sem `limit` | leitura inicial de **todos** os documentos | sempre `limit` e filtros |
| Listener em documento muito atualizado | cada mudança vira leitura em cada cliente conectado | agrupe atualizações, use Realtime Database para dado quente |
| Tela que recarrega tudo a cada abertura | leituras repetidas dos mesmos documentos | cache local, paginação, `getDocFromCache` |
| `offset` ou `.length` para contar | lê o que pulou ou tudo | cursores e `count()` |
| Consulta que retorna zero resultados | normalmente ainda cobra um mínimo de leitura | confira a regra atual |
| Apagar uma coleção inteira | **uma exclusão por documento**, e o Firestore não apaga subcoleções sozinho | TTL, `recursiveDelete`, ou desenhar para expirar |
| Índices em tudo | cada campo indexado multiplica custo de escrita e armazenamento | exclua campos que você nunca filtra (`fieldOverrides`) |
| Regras com muitos `get()` | cada leitura na regra pode ser cobrada | *custom claims* |
| Loop de Cloud Function que escreve no mesmo documento que a dispara | ciclo infinito de escritas e fatura gigante | condicione o gatilho a mudanças reais |

:::danger Loop de gatilho é o clássico susto de fatura
Uma função disparada por escrita em `x` que escreve em `x` sem condição de parada pode rodar milhões de vezes antes de você perceber. Configure **alerta de orçamento** no Google Cloud e teste gatilhos no emulador.
:::

Para saber o que cada tela custa: some documentos lidos por abertura × aberturas por dia e compare com o preço atual. O painel **Usage** do console e o Cloud Monitoring mostram leituras, escritas e exclusões reais.

### Firestore vs MongoDB vs DynamoDB

| Ponto | Firestore | [MongoDB](../01-mongodb/01-guia-rapido.md) | [DynamoDB](../02-dynamodb/01-guia-rapido.md) |
| ----- | --------- | ------- | -------- |
| Modelo | documentos em coleções | documentos em coleções | itens em tabelas (chave de partição e ordenação) |
| Consulta | filtros por índice, sem joins | rica (pipeline de agregação, `$lookup`) | por chave e índices secundários |
| Tempo real e offline | nativo no SDK de cliente | *change streams* (no servidor); sync mobile é à parte | *streams* no servidor; sem offline de cliente |
| Acesso direto do app | sim, com Rules | não, via API | não, via API (ou serviços intermediários) |
| Cobrança | por operação | por infraestrutura (self-hosted) ou por uso/cluster (Atlas) | por requisição ou por capacidade provisionada |
| Rodar onde quiser | não, só Google Cloud | sim | não, só AWS (existe emulação local para dev) |
| Pontos fortes | tempo real, mobile, zero ops | flexibilidade de consulta e portabilidade | latência previsível em escala enorme |
| Pontos fracos | consulta limitada, lock-in, custo por leitura | você opera (ou paga Atlas) | modelagem rígida pelo padrão de acesso |

Em uma linha: **Firestore** para app cliente com sync; **MongoDB** quando você quer consulta rica e portabilidade; **DynamoDB** para escala massiva com padrões de acesso conhecidos na AWS.

## Usando na cloud

O Firestore **é** o serviço gerenciado: não existe versão self-hosted. Isso muda a conversa de "gerenciado vs self-hosted" para "Firebase vs Google Cloud vs outra coisa".

### Firebase e Google Cloud: o mesmo banco

Todo projeto Firebase é um projeto Google Cloud. O Firestore que você usa no console do Firebase é o mesmo serviço do Google Cloud, com acesso também por `gcloud`, IAM, Cloud Monitoring, BigQuery e VPC Service Controls. Planos: o **Spark** (gratuito, com cotas) e o **Blaze** (pago por uso, necessário para recursos como Cloud Functions em produção). Confira o que cada plano inclui hoje.

### Disponibilidade e multi-região

Você escolhe a **localização no momento da criação do banco, e ela não muda depois**. Pense bem antes.

| Tipo | O que é | Quando escolher |
| ---- | ------- | --------------- |
| **Regional** | dados numa região (ex.: `southamerica-east1`) | menor latência para o público local, menor custo, residência de dados |
| **Multi-região** (ex.: `nam5`, `eur3`) | dados replicados em várias regiões | maior disponibilidade e durabilidade; costuma custar mais |

Confira na documentação de [locations](https://firebase.google.com/docs/firestore/locations) as regiões e as garantias (SLA) de cada tipo. Para público no Brasil, uma região na América do Sul reduz latência, e vale checar requisitos de LGPD e residência de dados.

### Backup, export e restauração

Três camadas, da mais simples à mais robusta (confira disponibilidade e custo de cada uma no seu plano):

```shell title="export manual para um bucket do Cloud Storage"
# Gera uma cópia completa (ou de coleções específicas) no bucket
gcloud firestore export gs://<seu-bucket>/backups/<data> \
  --collection-ids=usuarios,posts \
  --project=<id-do-projeto>

# Restaura (importa) a partir do que foi exportado
gcloud firestore import gs://<seu-bucket>/backups/<data>/<arquivo-de-metadados> \
  --project=<id-do-projeto>
```

- **Backups agendados** (diários ou semanais, com retenção configurável) criados pelo console ou `gcloud`, restauráveis para um novo banco.
- **Recuperação pontual (PITR)**: restaura o banco a um instante dentro de uma janela curta de retenção.
- **Exportar para BigQuery** (por extensão ou por import do export) para analisar, já que o Firestore não é bom nisso.
- Os exports são carregáveis no **emulador** (`--import`), ótimo para reproduzir bug com dado real anonimizado.

:::warning Backup só vale se restaurou
Teste restaurar em um banco separado. Um export que nunca foi importado é uma esperança, não um backup.
:::

### Lock-in no Google Cloud

| O que prende | Quão difícil sair |
| ------------ | ----------------- |
| SDKs de cliente e *snapshot listeners* | alto: a lógica de tempo real/offline está no SDK; trocar exige reescrever a camada de dados |
| **Security Rules** | alto: não existe equivalente em outro banco; viram uma API com autorização própria |
| **Firebase Auth** | médio: dá para exportar usuários, mas hashes e fluxos precisam de migração cuidadosa |
| Modelo de dados desnormalizado | médio: portável como JSON, mas o desenho foi feito para o Firestore |
| Dados em si | baixo: export em bucket e leitura via Admin SDK |

Estratégias para manter a porta aberta: isole o acesso a dados atrás de um **repositório/serviço** (em vez de espalhar `getDoc` pela UI), mantenha o **export agendado**, escreva regras e testes em arquivos versionados e documente o **plano de saída** num registro de decisão. Alternativas parcialmente compatíveis: a edição do Firestore com API de MongoDB, ou projetos como Supabase (PostgreSQL) e Appwrite quando o requisito é "Firebase, mas aberto".

## Boas práticas

Checklist antes de ir a produção:

- [ ] **Um projeto por ambiente** (dev, staging, prod) e credenciais separadas.
- [ ] **Rules fechadas por padrão**, com validação de dados e testes automatizados rodando no emulador em CI.
- [ ] **Índices e Rules versionados** no Git (`firestore.indexes.json`, `firestore.rules`) e publicados por pipeline.
- [ ] **Modelo desenhado pelas telas**: cada consulta importante tem seu índice e sua estimativa de leituras.
- [ ] **`limit` em todo listener e toda consulta de lista**; paginação por cursor.
- [ ] **Listeners cancelados** ao sair da tela.
- [ ] **Sem arrays que crescem**: o que cresce vira subcoleção.
- [ ] **Sem IDs monotônicos** nem documento "quente" com escrita contínua; contadores fragmentados quando preciso.
- [ ] **Alertas de orçamento** no Google Cloud e dashboard de leituras/escritas/exclusões.
- [ ] **TTL** (política de expiração) para dado temporário, em vez de apagar à mão.
- [ ] **Backup agendado e PITR** avaliados, com **restauração testada**.
- [ ] **Localização do banco** escolhida com cuidado (não muda depois), levando em conta latência e LGPD.
- [ ] **Admin SDK só em servidor**, segredo fora do repositório.
- [ ] **App Check** habilitado para barrar clientes que não são o seu app.
- [ ] **Camada de acesso a dados isolada**, facilitando testes e um eventual plano de saída.

## Armadilhas clássicas em produção

1. **Modo de teste esquecido**: Rules abertas que expiram (e derrubam o app) ou, pior, que nunca foram fechadas.
2. **Fatura que dispara**: listener em coleção grande, tela que recarrega tudo, ou função em loop. Alerta de orçamento é obrigatório.
3. **Consulta nova sem índice** quebrando em produção (funciona no emulador, que é mais permissivo com índices, e falha na nuvem). Rode as consultas reais num projeto de staging.
4. **Documento que estourou o limite** por causa de array que cresce.
5. **Contador global** num documento só, travando em contenção de escrita.
6. **Apagar "coleção" achando que apaga tudo**: subcoleções ficam órfãs e continuam sendo cobradas. Use `firebase firestore:delete --recursive` ou `recursiveDelete` do Admin SDK, ciente do custo por documento.
7. **Dados duplicados que divergem**: o nome mudou aqui e não mudou ali. Defina quem atualiza as cópias (função, job) e o que fazer se falhar.
8. **Regra que depende de `get()` em cascata**: lenta, cara e com limite de avaliações.
9. **Região errada** escolhida na criação, sem volta, e descoberta só quando a latência ou a LGPD aparecem. A saída é criar um novo banco e migrar por export/import.
10. **Confiar no cliente**: validação só na UI. Tudo que importa é validado nas Rules ou numa função no servidor.
11. **Transação esperada offline**: transações exigem conexão; use batches e `increment()` para cenários offline.
12. **Chave de conta de serviço vazada** em repositório público. Rotacione na hora e use identidade do ambiente em vez de arquivo de chave.

## Referências

- [Modelo de dados do Firestore](https://firebase.google.com/docs/firestore/data-model)
- [Índices do Firestore](https://firebase.google.com/docs/firestore/query-data/indexing)
- [Limitações de consulta](https://firebase.google.com/docs/firestore/query-data/queries)
- [Entender a cobrança do Firestore](https://firebase.google.com/docs/firestore/pricing)
- [Quotas e limites](https://firebase.google.com/docs/firestore/quotas)
- [Security Rules: conceitos e testes](https://firebase.google.com/docs/firestore/security/get-started)
- [Firebase Authentication](https://firebase.google.com/docs/auth)
- [Dados offline](https://firebase.google.com/docs/firestore/manage-data/enable-offline)
- [Exportar e importar dados](https://firebase.google.com/docs/firestore/manage-data/export-import)
- [Backups e recuperação pontual](https://firebase.google.com/docs/firestore/backups)
- [Localizações do Firestore](https://firebase.google.com/docs/firestore/locations)
- [Firebase Emulator Suite](https://firebase.google.com/docs/emulator-suite)
- [Guia rápido do MongoDB](../01-mongodb/01-guia-rapido.md) e [Guia rápido do DynamoDB](../02-dynamodb/01-guia-rapido.md)
