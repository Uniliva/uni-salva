---
title: "Firebase (Firestore)"
description: "Guia rápido do Firebase com foco no Cloud Firestore: subir o emulador local, acessar, primeiros comandos em JavaScript, prós, contras e quando (não) usar."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [firebase, firestore, banco-de-dados, nosql, tempo-real, emulator, javascript]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
O **Cloud Firestore** é o banco de **documentos** gerenciado do Firebase (Google Cloud): você guarda JSON em coleções, consulta com filtros simples e **assina mudanças em tempo real**, com suporte offline nos SDKs de cliente. Não existe servidor para subir em produção; para desenvolver, você roda o **Firebase Emulator Suite** na sua máquina. O preço é por **operação** (leitura, escrita, exclusão), e é isso que mais morde. O primo mais velho, o **Realtime Database**, é uma única árvore JSON gigante e vale uma comparação mais abaixo.
:::

## Em uma frase

Pense no Firestore como um **fichário em nuvem que avisa todo mundo quando uma ficha muda**: cada ficha (documento) mora numa gaveta (coleção), e o app de celular ou o site recebe a alteração na hora, sem você escrever WebSocket.

```mermaid
flowchart LR
    A[App web ou mobile] -->|SDK cliente + Security Rules| B[(Cloud Firestore)]
    C[Backend com Admin SDK] -->|ignora as Rules| B
    B -->|snapshot em tempo real| A
    A <-->|cache local| D[(Cache offline)]
```

Modelo mental rápido:

| Conceito | O que é | Exemplo de caminho |
| -------- | ------- | ------------------ |
| Coleção | lista de documentos | `usuarios` |
| Documento | objeto com campos (tipos próprios: texto, número, data, referência, mapa, lista) | `usuarios/ana` |
| Subcoleção | coleção dentro de um documento | `usuarios/ana/pedidos` |
| Referência | ponteiro para outro documento (não é join) | `usuarios/ana` |

:::note Duas edições, duas APIs
O Firestore tem a edição clássica (a "Standard", com a API nativa mostrada aqui) e, mais recentemente, uma edição com compatibilidade com a API do MongoDB. Os recursos, limites e preços diferem por edição, então confira qual você está criando na [documentação oficial](https://firebase.google.com/docs/firestore).
:::

## Subindo localmente

Diferente de MySQL ou Mongo, **não existe imagem oficial do Firestore para rodar em produção**. Para desenvolver, o caminho é o **Firebase Emulator Suite**, que simula Firestore, Realtime Database, Auth, Storage, Functions e outros na sua máquina, sem tocar em dado real e sem cobrança.

### Com firebase-tools

Pré-requisitos: Node.js e **Java** (o emulador do Firestore roda numa JVM; veja a versão mínima exigida na documentação).

```shell title="instalar e inicializar"
# CLI oficial do Firebase
npm install -g firebase-tools

# Login no navegador (só necessário para falar com projetos reais)
firebase login

# Na pasta do seu projeto: escolha "Emulators" e marque os que quiser
firebase init emulators
```

O `init` gera o `firebase.json` com as portas. Os padrões costumam ser estes (confira o seu arquivo gerado):

| Emulador | Porta padrão |
| -------- | ------------ |
| Emulator UI (painel web) | `4000` |
| Firestore | `8080` |
| Realtime Database | `9000` |
| Authentication | `9099` |
| Cloud Functions | `5001` |
| Cloud Storage | `9199` |
| Hosting | `5000` |

```json title="firebase.json"
{
  "emulators": {
    "auth": { "port": 9099 },
    "firestore": { "port": 8080 },
    "database": { "port": 9000 },
    "ui": { "enabled": true, "port": 4000 },
    "singleProjectMode": true
  },
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  }
}
```

```shell title="subir os emuladores"
# --project com ID fictício usa só o emulador, sem criar nada na nuvem
# --import / --export-on-exit guardam os dados entre execuções
firebase emulators:start --project <id-do-projeto-demo> \
  --import ./emulator-data --export-on-exit
```

:::tip Projeto demo
Se o ID do projeto começar com `demo-`, o emulador garante que nenhuma chamada vai para a nuvem de verdade. Ótimo para testes e CI.
:::

### Com Docker (opcional)

Não há imagem oficial mantida pelo Firebase; o que se faz é empacotar você mesmo o `firebase-tools` com Node e Java. Só vale a pena se você precisa do emulador em CI ou num ambiente padronizado.

```dockerfile title="Dockerfile"
# Node + JRE (o emulador do Firestore precisa de Java)
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends default-jre-headless \
    && rm -rf /var/lib/apt/lists/*
# Fixe a versão do CLI para o ambiente ser reprodutível
RUN npm install -g firebase-tools@<versao-fixa>
WORKDIR /app
COPY firebase.json firestore.rules firestore.indexes.json ./
# Os emuladores precisam escutar em 0.0.0.0 para serem acessíveis de fora (veja o firebase.json)
CMD ["firebase", "emulators:start", "--project", "demo-local"]
```

```yaml title="docker-compose.yml"
services:
  firebase-emulators:
    build: .
    ports:
      - "4000:4000"   # painel (Emulator UI)
      - "8080:8080"   # Firestore
      - "9099:9099"   # Auth
    volumes:
      - ./emulator-data:/app/emulator-data
```

:::warning Host dentro do container
Por padrão os emuladores escutam em `127.0.0.1`. Dentro de um container isso impede o acesso de fora. Defina `"host": "0.0.0.0"` em cada emulador no `firebase.json` (e use só em ambiente local).
:::

## Acessando

### Emulator UI

Com tudo no ar, abra `http://localhost:4000`. Lá você navega nas coleções, edita documentos, vê os usuários do Auth e limpa tudo com um clique.

### SDK web (modular) apontando para o emulador

O SDK de cliente é o que roda no navegador e no mobile e **obedece às Security Rules**. Uma linha liga o emulador.

```javascript title="conexao.js"
import { initializeApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";

// Em desenvolvimento, só o projectId basta para o emulador
const app = initializeApp({ projectId: "<id-do-projeto-demo>" });
const db = getFirestore(app);

// Aponta o SDK para o emulador local em vez da nuvem
if (location.hostname === "localhost") {
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
}

export { db };
```

### Admin SDK (backend)

No servidor você usa o **Admin SDK**, com privilégio total (as Security Rules são ignoradas). Para falar com o emulador, basta uma variável de ambiente.

```shell title="apontar o Admin SDK para o emulador"
export FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"
node servidor.js
```

```javascript title="admin.js"
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

// Em produção as credenciais vêm da conta de serviço do ambiente (nunca no código)
initializeApp({ projectId: "<id-do-projeto-demo>" });
export const db = getFirestore();
```

### Em mobile

Os SDKs de Android, iOS e Flutter têm o mesmo modelo: inicializar, `useFirestoreEmulator` (ou equivalente) e usar. Em Android no emulador do celular, o host da sua máquina é `10.0.2.2`, não `localhost`.

## Primeiros comandos

Criar, ler, consultar e assinar mudanças com o SDK web.

```javascript title="crud-basico.js"
import {
  collection, doc, addDoc, setDoc, getDoc, getDocs,
  query, where, orderBy, limit, updateDoc, deleteDoc,
  onSnapshot, serverTimestamp, increment,
} from "firebase/firestore";
import { db } from "./conexao.js";

// Cria um documento com ID gerado pelo Firestore
const ref = await addDoc(collection(db, "usuarios"), {
  nome: "Ana",
  plano: "gratis",
  pontos: 0,
  criadoEm: serverTimestamp(), // horário do servidor, não do relógio do cliente
});

// Cria ou sobrescreve com ID escolhido por você
await setDoc(doc(db, "usuarios", "bruno"), { nome: "Bruno", plano: "pro", pontos: 10 });

// Lê um documento (conta 1 leitura)
const snap = await getDoc(doc(db, "usuarios", "bruno"));
if (snap.exists()) console.log(snap.data());

// Consulta com filtro, ordenação e limite
const q = query(
  collection(db, "usuarios"),
  where("plano", "==", "pro"),
  orderBy("pontos", "desc"),
  limit(10),
);
const resultado = await getDocs(q);
resultado.forEach((d) => console.log(d.id, d.data()));

// Atualiza só um campo, de forma atômica (sem ler antes)
await updateDoc(doc(db, "usuarios", "bruno"), { pontos: increment(5) });

// Remove um documento
await deleteDoc(doc(db, "usuarios", "bruno"));

// Tempo real: o callback dispara na hora e a cada mudança
const parar = onSnapshot(q, (colecao) => {
  colecao.docChanges().forEach((c) => console.log(c.type, c.doc.id));
});
// Quando sair da tela, cancele a assinatura para não pagar nem vazar memória
// parar();
```

Os tipos de mudança que o listener entrega:

| `type` | Significado |
| ------ | ----------- |
| `added` | documento entrou no resultado da consulta |
| `modified` | documento mudou |
| `removed` | documento saiu do resultado (apagado ou deixou de casar com o filtro) |

### Security Rules em 10 linhas

No cliente, quem protege os dados são as **Security Rules**. Elas ficam em `firestore.rules` e o emulador já as aplica.

```text title="firestore.rules"
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Cada pessoa lê e escreve só no próprio documento
    match /usuarios/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
    // Todo o resto fica fechado por padrão
  }
}
```

## Firestore ou Realtime Database?

O Firebase tem **dois bancos**, e o nome confunde. Para projeto novo, a recomendação geral da documentação é o Firestore, mas o Realtime ainda tem seu lugar.

| Ponto | Cloud Firestore | Realtime Database |
| ----- | --------------- | ----------------- |
| Modelo | coleções e documentos | uma árvore JSON única |
| Consultas | filtros e ordenação compostos (com índices) | ordenar e filtrar por **um** critério por consulta |
| Escala | pensado para grande escala, sem sharding manual | escala vertical num banco; acima de certo ponto, divide-se em vários bancos |
| Cobrança | por operação (leitura, escrita, exclusão) e armazenamento | principalmente por banda e armazenamento |
| Latência | boa, multi-região disponível | muito baixa para pequenas mutações frequentes |
| Offline | Android, iOS e web | Android e iOS (e web em modo limitado, confira) |

Resumo prático: **Realtime** para presença, cursor compartilhado, placar ao vivo e outras mutações minúsculas e muito frequentes; **Firestore** para quase todo o resto.

## Vantagens

- **Zero servidor para operar**: sem patch, sem réplica, sem disco. Cria o projeto e usa.
- **Tempo real de graça no modelo mental**: `onSnapshot` e a UI se atualiza sozinha.
- **Offline de verdade** nos SDKs de cliente: lê do cache, enfileira escritas e sincroniza ao reconectar.
- **Integração nativa com Firebase Auth e Security Rules**: o app fala direto com o banco, sem API no meio, e a regra decide quem pode o quê.
- **Escala automática**: sem pensar em *sharding* nem em capacidade provisionada.
- **Emulator Suite**: dev e testes locais sem custo e sem risco.
- **SDKs para tudo**: web, Android, iOS, Flutter, Unity, e Admin SDK em Node, Java, Python, Go e outros.

## Desvantagens

- **Sem joins**: relacionar coleções significa várias leituras ou **desnormalizar** (duplicar dados).
- **Consultas limitadas**: nada de `LIKE` ou busca em texto livre; filtros compostos exigem **índice composto** criado antes.
- **Custo por operação**: ler 10 mil documentos custa 10 mil leituras, mesmo que você só mostre 10 na tela.
- **Limites de modelagem**: documento com tamanho máximo e taxa de escrita sustentada limitada por documento (confira os números atuais na página de quotas).
- **Lock-in forte**: SDK, Rules e Auth são proprietários do Google Cloud; sair dá trabalho.
- **Analytics fraco**: agregações pesadas não são o forte (exporte para BigQuery).
- **Transações limitadas**: existem, mas com restrições de contenção e tamanho de lote.

## Onde e quando usar

| Cenário | Por que o Firestore serve |
| ------- | ------------------------- |
| App mobile com sincronização e uso offline | cache e fila de escrita prontos no SDK |
| Chat, feed, colaboração em tempo real | listeners entregam as mudanças sem infra de WebSocket |
| MVP e protótipo com time pequeno | sem backend para escrever e operar |
| Perfil de usuário, preferências, configurações | documentos pequenos, acesso por chave |
| Catálogo e conteúdo com leitura intensa e filtros simples | consultas por índice, escala sozinha |
| Apps que já vivem no ecossistema Google/Firebase | Auth, Functions, Storage e Hosting conversam entre si |

## Quando NÃO usar

- **Relatórios e analytics**: use BigQuery (dá para exportar) ou um banco colunar.
- **Dados muito relacionais, com transações multi-entidade complexas** (financeiro, estoque): um relacional como PostgreSQL ou MySQL é mais honesto.
- **Busca textual**: Algolia, Elasticsearch ou OpenSearch ao lado.
- **Cargas de leitura enorme e repetitiva sem cache**: a conta por leitura explode; prefira um banco com cobrança por capacidade.
- **Precisa rodar on-premises ou em outra nuvem**: o Firestore só existe no Google Cloud.
- **Escrita muito concentrada em um único documento** (contador global quente): bate no limite por documento.

## Quem usa e por quê

| Quem | Como usa |
| ---- | -------- |
| **Startups e times de app mobile** | o caso clássico: backend inteiro a custo de operação quase zero no começo |
| **Apps de chat e colaboração** | o tempo real pronto para a UI |
| **Apps de jogos casuais** | placar, perfil e sincronização de progresso |
| **Produtos no ecossistema Google** | quem já usa Auth, Functions e Hosting costuma ficar no Firestore |

Evito citar empresas e números específicos aqui porque mudam e eu não quero te passar nada de cabeça. Para estudos de caso atuais, veja a página de *customers* e os posts do blog do Firebase.

## Dicas e armadilhas

:::warning Regras abertas são a falha número 1
Deixar `allow read, write: if true;` (o "modo de teste") em produção expõe o banco inteiro. O modo de teste expira, e o que vale é o que está no `firestore.rules`. Teste as regras no emulador, com o *Rules Unit Testing*.
:::

:::tip Pense em quanto você vai LER
No Firestore você modela **pela tela, não pelo dado**. Pergunte "que consulta cada tela faz?" e guarde o dado já no formato dessa consulta, mesmo duplicando.
:::

- **`onSnapshot` sem cancelar**: listener esquecido vaza memória e, pior, gera leituras. Sempre guarde a função devolvida e chame ao sair da tela.
- **Consulta composta sem índice** falha com um erro que traz o link para criar o índice. Em produção, versione os índices em `firestore.indexes.json`.
- **Não use IDs sequenciais ou monotônicos em volume alto** (por exemplo timestamp como ID): concentra escrita. Deixe o Firestore gerar o ID.
- **`serverTimestamp()`** em vez de `new Date()`: relógio do cliente mente.
- **Emulador não é produção**: ele não reproduz custos, latência nem todos os limites. Teste de carga se faz no projeto real, num ambiente separado.
- **Um projeto por ambiente** (dev, staging, prod), para erro de regra ou script não afetar o real.
- Detalhes de índices, custo, backup, multi-região e Auth ficam nos [tópicos avançados](./02-topicos-avancados.md). Para comparar com outros NoSQL: [MongoDB](../01-mongodb/01-guia-rapido.md) e [DynamoDB](../02-dynamodb/01-guia-rapido.md).

## Referências

- [Documentação do Cloud Firestore](https://firebase.google.com/docs/firestore)
- [Firebase Local Emulator Suite](https://firebase.google.com/docs/emulator-suite)
- [Security Rules do Firestore](https://firebase.google.com/docs/firestore/security/get-started)
- [Escolher entre Firestore e Realtime Database](https://firebase.google.com/docs/database/rtdb-vs-firestore)
- [Preços do Firestore](https://firebase.google.com/docs/firestore/pricing)
- [Quotas e limites](https://firebase.google.com/docs/firestore/quotas)
- [Firebase Admin SDK](https://firebase.google.com/docs/admin/setup)
