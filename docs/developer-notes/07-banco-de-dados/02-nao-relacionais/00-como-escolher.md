---
title: "Como escolher um banco não relacional"
description: "Guia de decisão entre MongoDB, DynamoDB, Firebase/Firestore e Cassandra: perguntas, critérios e pesos, matriz comparativa, árvore de decisão, cenários resolvidos e como registrar a decisão."
sidebar_position: 0
tags: [banco-de-dados, nosql, comparacao, mongodb, dynamodb, firebase, cassandra, arquitetura]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Escolher banco NoSQL não é escolher "o mais rápido" nem "o mais famoso": é escolher **o modelo de dados e o modelo operacional que combinam com os seus padrões de acesso**. A regra de ouro: **liste as consultas que o produto precisa fazer (e com que frequência) antes de olhar qualquer tecnologia**. Em bancos não relacionais, o desenho dos dados nasce das consultas, não das entidades. Esta página conduz a decisão entre **MongoDB** (documentos), **DynamoDB** (chave-valor/documento serverless), **Firebase/Firestore** (documentos com tempo real e offline) e **Cassandra** (wide-column para escrita massiva e multi-datacenter). Na dúvida entre "preciso mesmo de NoSQL?" e "um PostgreSQL resolve", volte à [visão geral](../00-visao-geral-e-comparacao.md): o relacional ainda é o padrão seguro.
:::

:::warning A decisão central: modelar por padrão de acesso
Em SQL você modela as **entidades** e depois descobre as consultas (o `JOIN` e o otimizador te salvam). Nos quatro bancos desta página é o contrário: você descobre as **consultas primeiro** e modela os dados para respondê-las. Errar isso custa caro e tarde: no DynamoDB e no Cassandra, um padrão de acesso esquecido pode significar reescrever a tabela; no MongoDB, vira `$lookup` em todo lugar; no Firestore, vira dezenas de leituras (e de reais) por tela. Se a equipe ainda não sabe quais consultas virão, isso é um **sinal para adiar a escolha** ou ficar num relacional.
:::

## O cenário

Para a página não ficar abstrata, vamos acompanhar uma equipe fictícia: a **Trilha**, uma startup de entregas por bicicleta, com 9 pessoas de engenharia (2 com experiência em DevOps) e o seguinte produto:

- **App do entregador** (mobile): recebe corridas, mostra o mapa, precisa funcionar em túnel e em área sem sinal e sincronizar quando voltar a rede.
- **App do cliente**: acompanha o pedido em tempo real.
- **Backend**: recebe a posição GPS dos entregadores continuamente (escrita pesada, só cresce), guarda pedidos, catálogo dos restaurantes parceiros (cada um com cardápio de formato diferente) e histórico.
- **Restrições**: orçamento curto no começo, tráfego com picos no almoço e no jantar, expansão prevista para outros países em 18 meses, o time já usa AWS, e o financeiro quer relatórios semanais.

Cada parte do produto aponta para um banco diferente. Esse é justamente o ponto: a pergunta certa quase nunca é "qual banco para a empresa?", e sim **"qual banco para este dado, com este acesso?"**. Vamos usar a Trilha nos exemplos ao longo da página.

## Antes de olhar tecnologia: as perguntas que a equipe precisa responder

Sente com produto e engenharia, responda as perguntas abaixo por **tipo de dado** (posição GPS, pedido, cardápio, sessão), não pelo sistema inteiro, e só depois abra a matriz.

### 1. Quais são os padrões de acesso, e quanto é leitura vs escrita?

- **Por que importa**: é a pergunta que decide tudo. "Buscar pedido por id" e "listar pedidos do cliente por data" são fáceis em qualquer um. "Filtrar pedidos por 5 campos combinados, escolhidos pelo usuário" já não é.
- **Como muda a escolha**: acessos **conhecidos e estáveis** favorecem DynamoDB e Cassandra. Acessos **variados e que mudam** favorecem MongoDB. Telas que **reagem a mudanças** favorecem Firestore. Escrita muito maior que leitura puxa para Cassandra ou DynamoDB.
- **Exemplo na Trilha**: posição GPS é 95% escrita e a leitura é sempre "últimas posições deste entregador"; já o cardápio é leitura pesada e consultas variadas.

### 2. Qual o formato dos dados e quanto ele varia?

- **Por que importa**: dado homogêneo e tabular combina com tabelas largas; dado hierárquico e heterogêneo combina com documentos.
- **Como muda a escolha**: formato variável (cardápios, catálogos, conteúdo) puxa para MongoDB ou Firestore. Formato fixo e previsível aceita Cassandra e DynamoDB sem sofrer. Lembre: "sem schema" não é "sem modelagem", a disciplina só muda de lugar.

### 3. Que nível de consistência e que transações vocês precisam?

- **Por que importa**: consistência forte custa latência e disponibilidade; consistência eventual custa complexidade na aplicação (leitura velha, conflito de escrita).
- **Como muda a escolha**: MongoDB e Firestore dão transações multi-documento; DynamoDB tem transações limitadas e leituras fortemente consistentes opcionais; Cassandra oferece **consistência ajustável por consulta** (você escolhe quantas réplicas precisam responder), mas transações no sentido relacional praticamente não existem. Se o núcleo do seu negócio é um **ledger** (saldo, estoque exato), considere seriamente um relacional.
- **Exemplo na Trilha**: a posição do entregador tolera ler um dado de 2 segundos atrás; o pagamento do entregador, não.

### 4. Qual o volume hoje e a previsão de crescimento?

- **Por que importa**: a maioria dos sistemas cabe em um único PostgreSQL bem ajustado por muito mais tempo do que o time imagina. Escala horizontal tem custo de complexidade.
- **Como muda a escolha**: volume moderado e crescimento incerto não justifica Cassandra. Volume muito alto de escrita e crescimento contínuo (telemetria, eventos) justifica. **Meça o volume real e projete**; não escolha por medo de um sucesso hipotético.

### 5. Que latência o usuário percebe?

- **Por que importa**: latência média engana; o que dói é a cauda (os piores casos).
- **Como muda a escolha**: DynamoDB e Cassandra são conhecidos por latência estável quando o acesso é por chave. MongoDB depende dos índices e do tamanho do *working set* na memória. Firestore depende da rede do dispositivo, mas o cache local mascara isso.

### 6. Disponibilidade e multi-região: o que acontece quando um datacenter cai?

- **Por que importa**: "multi-região" pode significar leitura local rápida, recuperação de desastre ou escrita ativa em vários lugares, que são três problemas diferentes com custos diferentes.
- **Como muda a escolha**: Cassandra nasceu para múltiplos datacenters com escrita em todos (*masterless*). DynamoDB tem *global tables* (multi-região gerenciada, com regras de resolução de conflito). MongoDB faz réplicas e sharding por zona, com mais configuração. Firestore tem configurações multi-região gerenciadas pelo Google. **Confira sempre na documentação atual** o que cada oferta garante.

### 7. Haverá consulta ad hoc e analytics?

- **Por que importa**: o time de dados vai querer "perguntar qualquer coisa" aos dados.
- **Como muda a escolha**: MongoDB (com *aggregation pipeline*) é o mais confortável dos quatro para perguntas novas. DynamoDB, Cassandra e Firestore respondem mal ao que não foi planejado; a saída padrão é **exportar para um data warehouse ou data lake** e analisar lá. Isso deve estar no plano desde o dia um, não depois.

### 8. Qual o orçamento, e o custo é por uso ou infraestrutura fixa?

- **Por que importa**: modelos de cobrança diferentes premiam perfis diferentes. Cobrança **por uso** é ótima com tráfego baixo ou espiguento e perigosa com tráfego alto e constante; **infra fixa** é o inverso.
- **Como muda a escolha**: DynamoDB (on-demand ou provisionado) e Firestore (por operação de leitura, escrita e exclusão, mais armazenamento) cobram por uso. MongoDB self-hosted e Cassandra self-hosted são máquinas que você paga ligadas, com pessoas para cuidar delas. MongoDB Atlas e serviços gerenciados de Cassandra ficam no meio. **Não use números de blog**: faça a conta com a calculadora oficial e o seu padrão de acesso real.

### 9. Quem vai operar isso às três da manhã?

- **Por que importa**: o melhor banco no papel perde para o que o time sabe consertar.
- **Como muda a escolha**: Firestore e DynamoDB praticamente não têm operação. MongoDB gerenciado (Atlas) tem pouca. MongoDB self-hosted exige cuidar de replica set, backup e atualização. **Cassandra self-hosted é o mais exigente**: *repair*, *compaction*, ajuste de JVM, planejamento de capacidade. Se ninguém na equipe quer isso, escolha um gerenciado ou outra tecnologia.

### 10. Quanto de lock-in a empresa tolera?

- **Por que importa**: sair de um banco proprietário significa reescrever o acesso a dados.
- **Como muda a escolha**: DynamoDB e Firestore são serviços proprietários (AWS e Google, respectivamente): o modelo e a API só existem lá. MongoDB e Cassandra têm distribuições abertas e vários provedores, mas **atenção às licenças** e a alternativas "compatíveis" que nem sempre são 100% iguais. Lock-in não é pecado: é um preço que você aceita conscientemente em troca de operação zero.

### 11. Compliance e residência de dados

- **Por que importa**: LGPD, GDPR e regras setoriais podem exigir que o dado fique em certa região, que seja apagável por titular, ou criptografado com chaves próprias.
- **Como muda a escolha**: verifique, para o serviço e a região que vocês pretendem usar, onde o dado fica, como se apaga de verdade (inclusive de backups) e quais certificações existem. Em Cassandra, apagar exige entender *tombstones*. No Firestore e no DynamoDB, confira as regiões disponíveis antes de se comprometer.

### 12. Precisa de tempo real e de funcionamento offline?

- **Por que importa**: construir sincronização offline e *push* de mudanças do zero é um projeto inteiro, com conflitos, filas e reconexão.
- **Como muda a escolha**: se o app precisa abrir sem rede e sincronizar depois, ou se telas precisam atualizar sozinhas quando o dado muda, o **Firestore** entrega isso nativamente no SDK. Nos outros, dá para montar (change streams no MongoDB, DynamoDB Streams, etc.), mas o esforço é seu.

## Critérios e pesos

Esta é a tabela que a equipe **preenche junta** (de preferência numa reunião de uma hora, com produto presente). Os pesos abaixo são só um exemplo: o da Trilha para o dado de pedidos e cardápio. Mude os pesos para o seu caso; o importante é **escrever e discutir** antes de ver a pontuação.

| Critério | O que avalia | Peso de exemplo (Trilha) |
| --- | --- | --- |
| Modelo de dados e flexibilidade de schema | Quão bem o formato dos dados cabe, e quão fácil é evoluí-lo | Alto |
| Padrão de acesso e consultas ad hoc | Consultas conhecidas vs perguntas novas e relatórios | Alto |
| Escala e distribuição | Volume, crescimento, sharding, multi-datacenter | Médio |
| Consistência | Forte, eventual ou ajustável; transações | Alto |
| Custo (por uso vs infra fixa) | Previsibilidade e total para o seu padrão de uso | Alto |
| Operação | Quanto trabalho humano o banco exige | Alto |
| Tempo real e offline | Sincronização e atualização reativa | Baixo (só no app do entregador) |
| Lock-in | Facilidade de sair depois | Médio |
| Curva de aprendizado | Tempo até o time modelar e operar bem | Médio |

Como usar: dê a cada critério um peso (Alto, Médio, Baixo ou "eliminatório"), marque quais são **eliminatórios** (por exemplo, "precisa funcionar offline" ou "dados só podem ficar na região X") e só então avalie as opções. Um critério eliminatório que uma opção não cumpre tira essa opção da disputa, sem conta nenhuma.

## Matriz de decisão

Notas qualitativas, para a **versão geral** de cada tecnologia. Servem de ponto de partida; a nota final de vocês depende do caso. Quando a nota depende de configuração ou de provedor, aparece explicado.

| Critério | MongoDB | DynamoDB | Firebase / Firestore | Cassandra |
| --- | --- | --- | --- | --- |
| Modelo de dados e flexibilidade de schema | Forte: documentos aninhados, validação opcional | Médio: itens flexíveis, mas a chave dita tudo | Forte: documentos e subcoleções | Médio: tabelas definidas por consulta, schema explícito |
| Consultas ad hoc | Forte: filtros ricos, agregação, índices | Fraco: só por chave e índices planejados | Médio: consultas simples; combinações exigem índice composto | Fraco: só pela chave de partição (e clustering) |
| Escala horizontal | Forte, com sharding (escolher a shard key é crítico) | Forte, automática e gerenciada | Forte dentro dos limites do serviço (confira cotas) | Forte, linear e sem ponto único de falha |
| Multi-região / multi-datacenter | Médio: possível, exige desenho e configuração | Forte: global tables gerenciadas | Médio a forte: depende da configuração multi-região escolhida | Forte: foi feito para isso |
| Consistência e transações | Forte: multi-documento em replica set, concern ajustável | Médio: transações limitadas, leitura forte opcional | Forte para o escopo do app: transações e atomicidade por documento | Ajustável por consulta, quase sem transações (há leve exceção para condicionais) |
| Custo: perfil por uso | Médio: Atlas serverless e faixas existem, confira | Forte com tráfego baixo ou irregular; atenção a `Scan` | Forte para apps pequenos; pode escalar mal em leitura intensa | Fraco: não tem modelo "paga por uso" nativo (há serviços gerenciados que oferecem) |
| Custo: perfil infra fixa | Forte: previsível e eficiente em volume constante | Médio: provisionado com reserva ajuda | Fraco: sem opção de máquina própria | Forte em volume muito alto, se o time operar bem |
| Operação | Média (gerenciado: baixa; self-hosted: média a alta) | Muito baixa | Muito baixa | Alta (gerenciado reduz bastante) |
| Tempo real e offline | Médio: change streams no servidor, offline no app via serviço próprio | Médio: Streams, sem offline nativo | Forte: listeners em tempo real e cache offline nos SDKs | Fraco: não é o foco |
| Lock-in | Médio: alternativas compatíveis, mas não idênticas | Alto: serviço proprietário da AWS | Alto: serviço proprietário do Google | Baixo a médio: código aberto, vários provedores |
| Curva de aprendizado | Baixa para começar, média para modelar bem | Média a alta (modelagem por acesso) | Baixa para começar, média para controlar custo e regras de segurança | Alta (modelagem, operação e consistência) |

:::tip Como ler a matriz
Não some linhas como se todas pesassem igual. Uma opção com "Fraco" em um critério eliminatório sai; uma com "Forte" em tudo que é Alto para vocês provavelmente vence, mesmo com "Médio" em coisas secundárias. A matriz serve para **organizar a conversa**, não para decidir sozinha.
:::

### O que cada um é, em uma frase

- **MongoDB**: o documento flexível com as consultas mais livres do grupo. Veja o [guia rápido](./01-mongodb/01-guia-rapido.md).
- **DynamoDB**: escala e latência previsíveis sem servidor, em troca de modelar rigorosamente por acesso. Veja o [guia rápido](./02-dynamodb/01-guia-rapido.md).
- **Firebase/Firestore**: banco de documentos pensado para apps, com tempo real, offline e autenticação integrada. Veja o [guia rápido](./03-firebase/01-guia-rapido.md).
- **Cassandra**: escrita massiva e distribuição entre datacenters, para quem tem volume e time para operar. Veja o [guia rápido](./04-cassandra/01-guia-rapido.md).

## Árvore de decisão

Um atalho para a primeira triagem. Responda de cima para baixo e trate o resultado como **hipótese a validar com prova de conceito**, não como veredito.

```mermaid
flowchart TD
    A[Os acessos são conhecidos<br/>e o modelo é estável?] -->|Não, ainda descobrindo| B{Precisa mesmo de NoSQL?}
    B -->|Não| REL[Relacional<br/>PostgreSQL ou MySQL]
    B -->|Sim, dados variáveis| MO[MongoDB]
    A -->|Sim| C{App com tempo real<br/>e uso offline?}
    C -->|Sim| FS[Firebase / Firestore]
    C -->|Não| D{Escrita massiva<br/>e multi-datacenter ativo?}
    D -->|Sim| E{Time quer operar<br/>ou paga gerenciado?}
    E -->|Operar ou gerenciado ok| CA[Cassandra]
    E -->|Zero operação, já na AWS| DY[DynamoDB<br/>com global tables]
    D -->|Não| F{Já está na AWS e quer<br/>zero operação?}
    F -->|Sim| DY2[DynamoDB]
    F -->|Não| G{Dados em documentos<br/>com consultas variadas?}
    G -->|Sim| MO2[MongoDB]
    G -->|Não| REL2[Reavalie: relacional<br/>costuma servir]

    style REL fill:#c8e6c9
    style REL2 fill:#c8e6c9
    style MO fill:#c8e6c9
    style MO2 fill:#c8e6c9
    style FS fill:#c8e6c9
    style CA fill:#c8e6c9
    style DY fill:#c8e6c9
    style DY2 fill:#c8e6c9
```

## Cenários típicos resolvidos

Cada caso traz a escolha recomendada, a alternativa e o porquê. São opiniões justificadas, não regras.

### E-commerce (catálogo, carrinho e pedidos)

- **Recomendação**: **MongoDB** para o catálogo (produtos de categorias diferentes têm atributos diferentes, e a busca por filtros combinados é central); **DynamoDB** ou Redis para carrinho e sessão (acesso por chave, picos de tráfego); **relacional** para pagamento e estoque exato.
- **Alternativa**: tudo em PostgreSQL com colunas `jsonb` para os atributos variáveis, que serve muito bem até volumes grandes.
- **Por quê**: cada parte tem um padrão de acesso diferente. O erro clássico é colocar o pedido (que precisa de consistência) no mesmo banco "porque já está lá".

### Fintech e ledger

- **Recomendação**: **relacional (PostgreSQL)**. Sim, numa página sobre NoSQL a resposta é "não use nenhum desses para o núcleo".
- **Alternativa**: DynamoDB com transações e condition expressions para partes específicas (ex.: idempotência de requisições, eventos), nunca como livro-razão principal sem muito cuidado.
- **Por quê**: saldo e conciliação pedem transações fortes, constraints e consulta ad hoc para auditoria. Dá para fazer em NoSQL, mas você reimplementa na aplicação o que o relacional entrega pronto.

### Rede social e feed

- **Recomendação**: **Cassandra** (ou DynamoDB, se já está na AWS e quer zero operação) para linha do tempo, mensagens e curtidas, onde o volume de escrita é enorme e o acesso é "últimos N itens deste usuário"; **MongoDB** para perfis e conteúdo variável.
- **Alternativa**: para o grafo de amizades, considere um banco de grafo (veja "Quando nenhum desses").
- **Por quê**: o acesso é previsível e a escala é horizontal; consistência eventual é aceitável (a curtida aparecer um instante depois não é problema).

### IoT e séries temporais

- **Recomendação**: **Cassandra** quando há múltiplos datacenters e escrita contínua muito alta; **DynamoDB** com chave de partição por dispositivo e sort key por tempo, se o volume cabe e a operação deve ser nula.
- **Alternativa**: um banco de séries temporais dedicado (veja a seção final), que costuma ser melhor para agregações por janela de tempo.
- **Por quê**: escrita append-only por dispositivo é o cenário que Cassandra e DynamoDB fazem bem. Já consultas do tipo "média por hora de todos os sensores" são fracas em ambos.
- **Exemplo na Trilha**: posições GPS dos entregadores entram aqui.

### App mobile com sincronização

- **Recomendação**: **Firebase/Firestore**, principalmente em MVP e apps com chat, colaboração ou listas compartilhadas.
- **Alternativa**: MongoDB (com um serviço de sincronização para dispositivos) ou backend próprio com banco relacional e *websockets*, se o custo de leitura do Firestore preocupar ou o lock-in for inaceitável.
- **Por quê**: tempo real e offline prontos poupam meses. O que você paga é o lock-in no Google, o modelo de custo por operação (uma tela mal desenhada vira muitas leituras) e consultas limitadas.
- **Exemplo na Trilha**: o app do entregador, que precisa funcionar em túnel.

### Catálogo e CMS

- **Recomendação**: **MongoDB**.
- **Alternativa**: PostgreSQL com `jsonb`; para busca textual rica, adicione um motor de busca.
- **Por quê**: conteúdo e catálogo variam de item para item, são lidos como objeto inteiro e pedem consultas flexíveis (filtros combinados, agregações).
- **Exemplo na Trilha**: cardápios dos restaurantes parceiros.

## Como conduzir a decisão em equipe

Escolher banco é uma decisão cara de reverter. Trate como engenharia, não como gosto.

### 1. Escreva o registro da decisão (ADR)

Um *Architecture Decision Record* curto. Obriga a equipe a explicitar contexto e alternativas, e ajuda quem entrar no time daqui a dois anos. Copie o modelo:

```markdown title="adr-0007-banco-para-pedidos.md"
# ADR 0007: Banco para o catálogo de restaurantes

- Status: proposta | aceita | substituída
- Data: <aaaa-mm-dd>
- Responsáveis: <nomes>

## Contexto
O que estamos construindo, volume atual e previsto, restrições (prazo, orçamento, time, compliance).

## Padrões de acesso
Lista das consultas principais, com frequência e latência esperadas
(ex.: "buscar restaurante por id: alta; filtrar por culinária e região: média").

## Opções consideradas
1. <opção A>: prós, contras
2. <opção B>: prós, contras
3. <opção C>: prós, contras (inclua "ficar no relacional")

## Decisão
Escolhemos <opção> porque <razões ligadas aos critérios eliminatórios e de peso alto>.

## Consequências
O que fica mais fácil, o que fica mais difícil, que dívida estamos aceitando.

## Plano de saída
Como migraríamos para outra opção, e o que dispararia essa migração.

## Revisão
Reavaliar em <data> ou quando <gatilho: volume, custo, mudança de requisito>.
```

### 2. Faça uma prova de conceito com critérios de sucesso

Antes de decidir, prove. Uma POC sem critério de sucesso é só entretenimento. Defina por escrito **antes de começar**:

- **Modelo**: os 5 a 10 padrões de acesso mais importantes funcionam com o modelo proposto, sem gambiarra.
- **Latência**: o p95 (95% das requisições) das consultas críticas fica abaixo do limite que o produto aceita.
- **Custo**: projeção mensal do custo, usando a calculadora oficial e o volume real estimado, dentro do orçamento.
- **Operação**: alguém do time conseguiu fazer backup, restaurar, atualizar e simular uma falha sem ajuda externa.
- **Evolução**: adicionar um padrão de acesso novo (que não estava no plano) é viável e de custo conhecido. Esse teste revela muito.

### 3. Teste de carga com dados realistas

- Gere volume e **distribuição** realistas das chaves. Dado uniforme esconde *hot partitions* (partição quente), que só aparecem com a distribuição real (poucos clientes gigantes e muitos pequenos).
- Teste o **pico** (o almoço da Trilha), não a média.
- Simule falhas: derrube um nó ou bloqueie a rede e observe o comportamento e o tempo de recuperação.
- Meça o custo durante o teste. Em banco por uso, o teste de carga é também o teste de orçamento.

### 4. Tenha um plano de saída

- Defina como os dados sairiam: exportação, formato, tempo estimado.
- Isole o acesso a dados atrás de uma camada na aplicação (repositório ou serviço), para que trocar o banco não signifique reescrever o sistema todo.
- Para serviços proprietários, avalie o custo de saída **agora**, quando ele é pequeno.

## Erros comuns de escolha

- **Escolher NoSQL "porque escala"** quando o volume cabe num relacional. Escala que você não usa é só complexidade.
- **Começar a modelar pelas entidades** (como em SQL) e só depois pensar nas consultas. É o erro mais caro desta família.
- **Usar MongoDB como se fosse relacional**: normalizar tudo e fazer `$lookup` o tempo todo. Ou o inverso: embutir listas que crescem sem parar.
- **Ignorar o custo por operação no Firestore e no DynamoDB**: `Scan` em tabela grande e telas que leem centenas de documentos podem virar a maior linha da fatura.
- **Escolher Cassandra sem time para operar** e sem volume que a justifique. É uma ferramenta excelente para um problema específico.
- **Esperar consulta ad hoc de bancos feitos para acesso por chave**, sem plano de exportação para análise.
- **Tratar consistência eventual como detalhe**: se a regra de negócio exige "ler o que acabei de escrever", escolha e configure para isso, ou o bug aparece em produção.
- **Escolher pela moda** ou pelo currículo do time, em vez de pelo padrão de acesso.
- **Subestimar o lock-in** até a primeira conversa de migração, e **superestimar** o lock-in a ponto de abrir mão de operação zero que o projeto precisa de verdade.
- **Um banco só para tudo**, ou **um banco por microsserviço sem motivo**: os dois extremos custam caro.

## Checklist final

- [ ] Listamos os padrões de acesso (consultas, frequência, latência) **por tipo de dado**.
- [ ] Sabemos a proporção leitura vs escrita e o volume atual e projetado, com números medidos.
- [ ] Definimos o nível de consistência necessário e onde ele é inegociável.
- [ ] Marcamos os critérios eliminatórios (offline, residência de dados, multi-região, orçamento).
- [ ] Avaliamos "ficar no relacional" como opção real, não como formalidade.
- [ ] Preenchemos a tabela de critérios e pesos em grupo, **antes** de ver a pontuação.
- [ ] Estimamos o custo com a calculadora oficial do provedor e o nosso padrão de acesso.
- [ ] Definimos quem opera, faz backup, restaura e é acionado de madrugada.
- [ ] Planejamos como a análise e os relatórios vão acontecer (exportação, warehouse).
- [ ] Fizemos POC com critérios de sucesso escritos e teste de carga com dados realistas.
- [ ] Escrevemos o ADR, com plano de saída e data de revisão.
- [ ] Isolamos o acesso a dados na aplicação para não amarrar o código ao banco.

## Quando nenhum desses

Nem tudo precisa ser um dos quatro. Antes de forçar um encaixe, olhe para a ferramenta feita para o problema.

- **Redis**: não é banco principal. Vive em memória, ótimo para cache, sessão, fila, ranking e limite de requisições, e costuma ficar **na frente** de um banco durável. Veja [Redis](../../10-cache/01-redis/01%20-%20Instalação%20Docker.md) no grupo Cache.
- **Banco de grafo** (ex.: Neo4j): quando a pergunta central é sobre **relações** ("amigos de amigos", detecção de fraude em rede de contas, recomendação). Em qualquer um dos quatro desta página, esse tipo de travessia é dolorosa.
- **Séries temporais** (ex.: InfluxDB, TimescaleDB, que é extensão do PostgreSQL): quando o centro é "métrica ao longo do tempo" com agregação por janela, retenção e *downsampling*. Telemetria simples cabe em DynamoDB ou Cassandra; análise de séries pede ferramenta própria.
- **Motor de busca** (ex.: OpenSearch, Elasticsearch): busca textual, relevância e filtros facetados. Normalmente **complementa** o banco principal, alimentado por ele (via change streams ou DynamoDB Streams).
- **Relacional** (PostgreSQL, MySQL): quando há muitas relações, transações e consulta livre. Ainda é a resposta certa para uma enorme parte dos sistemas. Veja a [visão geral](../00-visao-geral-e-comparacao.md).

## Mapa de links

Guias rápidos (subir localmente, primeiros comandos, quando usar):

- [MongoDB: guia rápido](./01-mongodb/01-guia-rapido.md)
- [DynamoDB: guia rápido](./02-dynamodb/01-guia-rapido.md)
- [Firebase/Firestore: guia rápido](./03-firebase/01-guia-rapido.md)
- [Cassandra: guia rápido](./04-cassandra/01-guia-rapido.md)

Tópicos avançados (modelagem, produção, cloud, custos, armadilhas):

- [MongoDB: tópicos avançados](./01-mongodb/02-topicos-avancados.md)
- [DynamoDB: tópicos avançados](./02-dynamodb/02-topicos-avancados.md)
- [Firebase/Firestore: tópicos avançados](./03-firebase/02-topicos-avancados.md)
- [Cassandra: tópicos avançados](./04-cassandra/02-topicos-avancados.md)

Comparação geral e porta de entrada da seção:

- [Visão geral e comparação de mercado](../00-visao-geral-e-comparacao.md)

## Referências

- [DB-Engines Ranking](https://db-engines.com/en/ranking): popularidade e tendência por modelo de dados.
- [Documentação do MongoDB](https://www.mongodb.com/docs/): modelagem, agregação, sharding e Atlas.
- [Documentação do Amazon DynamoDB](https://docs.aws.amazon.com/amazondynamodb/): modelagem por acesso, capacidade e preços.
- [Documentação do Cloud Firestore](https://firebase.google.com/docs/firestore): modelo de dados, regras de segurança, cotas e preços.
- [Documentação do Apache Cassandra](https://cassandra.apache.org/doc/latest/): modelagem, consistência ajustável e operação.
- [Teorema CAP (Wikipédia)](https://pt.wikipedia.org/wiki/Teorema_CAP): base teórica para a discussão de consistência.
- Calculadoras oficiais de preço de cada provedor: use sempre as da versão atual antes de decidir por custo.
