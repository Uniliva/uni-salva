---
title: "Visão geral e comparação de mercado"
description: "Guia rápido para escolher banco de dados: relacional vs NoSQL, tipos de NoSQL, comparação entre MySQL, PostgreSQL, Aurora, Oracle, MongoDB, DynamoDB, Firebase, Cassandra e Redis."
sidebar_position: 0
tags: [banco-de-dados, sql, nosql, comparacao]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Não existe "o melhor banco", existe o banco **certo para o seu problema**. Esta página é a porta de entrada da seção: mostra como escolher em poucos minutos, o que muda entre relacional e NoSQL, compara os nove bancos que a gente estuda aqui e explica por que o mercado acaba escolhendo cada um. Na dúvida, comece por um relacional (PostgreSQL ou MySQL) e só complique quando houver um motivo concreto.
:::

## Como escolher em 30 segundos

Responda as perguntas de cima para baixo e pare na primeira caixa verde. É um atalho, não uma lei: o resto da página explica o porquê de cada caminho.

![Fluxo de decisão: de "preciso guardar dados" até o banco indicado, passando por Redis, relacionais, Firestore, Cassandra, DynamoDB e MongoDB](./assets/fluxo-de-decisao.svg)

O desenho editável está em [fluxo-de-decisao.drawio](./assets/fluxo-de-decisao.drawio) (abre no [draw.io](https://app.diagrams.net)).

## Relacional vs NoSQL: o que muda de verdade

Antes dos detalhes, o mapa: cada banco desta seção no seu modelo de dados.

![Mapa dos bancos por modelo de dados: relacional, documento, chave-valor e colunar](./assets/mapa-por-modelo.svg)

Desenho editável: [mapa-por-modelo.drawio](./assets/mapa-por-modelo.drawio).

"NoSQL" não é um bicho único; é um guarda-chuva para tudo que não segue o modelo de tabelas com SQL. Mas as diferenças práticas aparecem em cinco pontos.

### Schema: contrato rígido ou livre

- **Relacional**: você define as tabelas e colunas antes (*schema*, o esquema). O banco recusa dado fora do formato. Chato no começo, ótimo para manter a casa em ordem.
- **NoSQL**: o formato é flexível ou até inexistente. Fácil de evoluir, mas a disciplina passa para o código da aplicação. Se ninguém cuidar, vira bagunça.

### Joins: juntar dados no banco ou na aplicação

- **Relacional**: o `JOIN` junta tabelas em uma consulta só. Você normaliza (cada dado em um lugar) e deixa o banco costurar.
- **NoSQL**: em geral **não há join** (ou ele é limitado). Você modela já pensando na consulta, duplicando dados quando preciso. Leitura fica rápida, mas atualizar o mesmo dado em vários lugares dá trabalho.

### Transações: ACID vs BASE

- **ACID** (*Atomicity, Consistency, Isolation, Durability*): a transação acontece inteira ou não acontece. Transferiu dinheiro? Ou debitou e creditou, ou nada mudou. É o padrão dos relacionais.
- **BASE** (*Basically Available, Soft state, Eventual consistency*): prioriza estar sempre no ar e aceita que as réplicas fiquem **consistentes só com o tempo** (*eventual consistency*). Uma curtida pode demorar uns instantes para aparecer em todo lugar, e tudo bem.

:::note Hoje não é preto no branco
Vários NoSQL já oferecem transações (MongoDB e DynamoDB têm), e vários relacionais escalam muito bem. A diferença é de **padrão e custo**: quanto mais garantia, mais coordenação, e coordenar custa desempenho.
:::

### Escala: vertical ou horizontal

- **Vertical** (*scale up*): comprar uma máquina maior. Simples, mas tem teto e fica caro.
- **Horizontal** (*scale out*): adicionar mais máquinas e dividir os dados entre elas (*sharding*, fatiamento). Tem quase 'teto nenhum', mas exige que o modelo de dados colabore.

Relacionais clássicos nasceram verticais (hoje fazem réplicas de leitura e, com mais esforço, particionamento). NoSQL como DynamoDB e MongoDB nasceram para escalar na horizontal.

### Teorema CAP em linguagem simples

Quando os dados vivem em várias máquinas e a rede entre elas falha (e ela falha, um dia), você precisa escolher entre duas coisas:

- **Consistência** (*Consistency*): todo mundo vê o dado mais recente, ou recebe erro.
- **Disponibilidade** (*Availability*): o sistema sempre responde, mesmo que com dado um pouco velho.

A terceira letra, **P** (*Partition tolerance*, tolerância a partição), não é opcional em sistema distribuído: a rede vai particionar. Então a escolha real é **C ou A durante a falha**. Uma analogia: duas filiais de banco perdem a ligação entre si. Ou elas param de operar até a linha voltar (consistente, indisponível), ou continuam atendendo e acertam as contas depois (disponível, consistente só no fim).

:::tip Dica
Bancos de uma máquina só (um MySQL ou PostgreSQL simples) nem entram nessa discussão: sem rede no meio, não há partição. O CAP só pesa quando você distribui.
:::

## Tipos de NoSQL

Cada família resolve um tipo de problema. Os exemplos abaixo são só para dar o gosto.

### Documento

Guarda documentos (parecidos com JSON) completos, cada um com seu formato. Bom para objetos "inteiros" que você lê e grava de uma vez. Exemplos desta seção: **MongoDB** e o **Firestore** (do Firebase), que acrescenta sincronização em tempo real e modo offline para apps.

```json title="um documento de pedido"
{
  "pedido": 1042,
  "cliente": { "nome": "Ana", "cidade": "Recife" },
  "itens": [
    { "produto": "Teclado", "qtd": 1 },
    { "produto": "Mouse", "qtd": 2 }
  ]
}
```

### Chave-valor

O mais simples: você dá uma chave e recebe um valor, como um dicionário gigante. Rapidíssimo. Exemplos: **Redis** (em memória) e **DynamoDB** (que também tem traços de documento).

```shell title="exemplo estilo Redis"
# Guarda a sessão do usuário por 30 minutos e depois lê de volta
SET sessao:abc123 "usuario=42" EX 1800
GET sessao:abc123
```

### Colunar (*wide-column*)

Organiza por famílias de colunas em vez de linhas, pensado para volumes enormes com escrita pesada, como séries temporais e logs. Exemplo desta seção: **Apache Cassandra**, que nasceu para escrita massiva espalhada em vários data centers (HBase é outro nome que vale conhecer). O DynamoDB às vezes aparece nessa categoria por causa da modelagem por chave de partição.

### Grafo

Guarda **nós e relações** e é imbatível para perguntas do tipo "amigos de amigos" ou "quem está conectado a quem". Exemplo de mercado: Neo4j. Recomendação de produtos, detecção de fraude e redes sociais são casos clássicos.

## Tabela comparativa geral

Visão de sobrevoo dos nove bancos desta seção. "Escala" é a tendência natural de cada um, não um limite absoluto.

| Banco | Modelo | Licença / custo | Escala | Onde brilha | Ponto fraco | Curva de aprendizado |
| --- | --- | --- | --- | --- | --- | --- |
| **MySQL** | Relacional | Código aberto (edição comunitária, mantida pela Oracle) e edições pagas | Vertical + réplicas de leitura | Aplicações web, CMS, leitura intensa, ecossistema enorme | Menos recursos avançados de SQL e tipos que o PostgreSQL | Baixa |
| **PostgreSQL** | Relacional (com muito JSON, geo e extensões) | Código aberto, licença permissiva | Vertical + réplicas, particionamento | Propósito geral, consultas complexas, extensibilidade | Ajuste fino e operação pedem mais cuidado; escrita muito massiva exige esforço | Média |
| **Aurora** | Relacional (compatível com MySQL e PostgreSQL) | Serviço pago da AWS, cobrança por uso | Armazenamento que cresce sozinho, várias réplicas de leitura | Quem já está na AWS e quer alta disponibilidade sem administrar | Preso à AWS; custo pode surpreender | Baixa a média (se você já conhece MySQL ou PostgreSQL) |
| **Oracle** | Relacional | Comercial, licenciamento caro e complexo | Vertical forte, clusters (RAC) | Bancos, ERPs, sistemas críticos e legados | Custo e complexidade de licença; dependência do fornecedor | Alta |
| **MongoDB** | Documento | Código aberto (SSPL) e serviço gerenciado (Atlas) | Horizontal por sharding | Dados flexíveis, objetos aninhados, protótipos rápidos | Sem joins robustos; modelagem ruim vira dor de cabeça | Baixa para começar, média para modelar bem |
| **DynamoDB** | Chave-valor / documento | Serviço da AWS, cobrança por capacidade ou uso | Horizontal, praticamente sem teto | Escala massiva com acesso previsível, latência estável | Consultas fora dos padrões planejados são difíceis; modelagem exige antecipar acessos | Média a alta (pela modelagem) |
| **Firebase (Firestore)** | Documento (com tempo real e offline) | Serviço do Google, cobrança por leitura, escrita e armazenamento | Horizontal, gerenciada | Apps web e mobile com sincronização em tempo real, protótipo rápido | Custo por operação pode surpreender; consultas limitadas (sem joins); preso ao Google | Baixa para começar, média para modelar e proteger com regras |
| **Cassandra** | Colunar (wide-column) | Código aberto (Apache 2.0); serviços gerenciados de terceiros e da nuvem | Horizontal, sem mestre, multi-datacenter | Escrita massiva, séries temporais, alta disponibilidade geográfica | Modelagem rígida por consulta; operação complexa; consistência exige cuidado | Alta |
| **Redis** | Chave-valor em memória | Código aberto (confira a licença da versão que usar) e serviços gerenciados | Vertical + cluster | Cache, sessão, filas, ranking, contadores | Dados vivem em memória (caro) e não é feito para ser o banco principal | Baixa |

:::warning Licenças mudam
Redis e MongoDB já mudaram de licença ao longo dos anos, e o ecossistema reagiu com forks e alternativas. Antes de adotar em produto comercial, **leia a licença da versão que você vai usar**.
:::

## Por que o mercado escolhe um ou outro

Rankings como o [DB-Engines](https://db-engines.com/en/ranking) e pesquisas como o [Stack Overflow Developer Survey](https://survey.stackoverflow.co/) mostram, de forma consistente, os mesmos nomes no topo e a tendência de cada um. Aqui vão as razões por trás, sem decorar número nenhum.

### Por que tanta gente vai de PostgreSQL hoje

- Faz de tudo razoavelmente bem: SQL completo, JSON, busca textual, geografia, séries temporais por extensão.
- Licença permissiva e sem dono comercial único, então não há medo de mudança de regras.
- Está disponível em praticamente toda nuvem, e vários serviços (inclusive o Aurora) falam o dialeto dele.
- Resultado: é o "padrão seguro" para projeto novo. Você raramente se arrepende.

### Por que o MySQL segue forte na web

- Chegou cedo, é simples de instalar e operar, e quase toda hospedagem o oferece.
- Moveu boa parte da web clássica (CMS, e-commerce, aplicações em PHP). Muito sistema em produção, muito profissional que o conhece.
- Para leitura intensa e modelos simples, é rápido e previsível. Não há motivo para migrar o que funciona.

### Por que Aurora quando já está na AWS

- É MySQL ou PostgreSQL "turbinado" e gerenciado: replicação, backup e failover prontos, com armazenamento que cresce sozinho.
- Você mantém o código e as ferramentas que já conhece e troca trabalho de operação por conta de nuvem.
- O preço é o acoplamento à AWS e o custo. Se você não está lá, raramente compensa.

### Por que Oracle persiste em bancos, ERPs e legado

- Décadas de sistemas críticos construídos em cima dele, com PL/SQL, rotinas e integrações profundas.
- Recursos de alta disponibilidade, auditoria e suporte que grandes empresas pagam para ter.
- Migrar é arriscado, caro e demorado; muitas vezes custa mais que continuar. Por isso ele fica, mesmo com projetos novos indo para outros bancos.

### Por que DynamoDB para escala massiva com acesso previsível

- Latência estável em qualquer volume, sem servidor para administrar e sem se preocupar com sharding.
- Funciona muito bem quando você **já sabe como vai consultar** (por chave), como carrinho, sessão, histórico de eventos.
- O custo é a modelagem: pensar nos acessos antes e aceitar menos flexibilidade para consultas novas.

### Por que MongoDB para dados flexíveis

- O documento já parece o objeto da sua aplicação: menos tradução entre código e banco.
- Evoluir o formato é fácil, ótimo para produto em descoberta ou dados que variam de item para item (catálogos, conteúdo).
- Cuidado: flexibilidade sem planejamento vira dados inconsistentes e consultas lentas.

### Por que Firebase (Firestore) para apps com tempo real

- A tela atualiza sozinha quando o dado muda (*listeners*), e o app continua funcionando offline e sincroniza depois. Para chat, colaboração e painéis ao vivo, isso economiza meses.
- Autenticação, regras de segurança e SDKs de web e mobile vêm no mesmo pacote, então um time pequeno entrega rápido.
- Em troca: cobrança por leitura e escrita (uma tela mal desenhada vira conta alta), consultas limitadas e dependência do Google.

### Por que Cassandra para escrita massiva e vários data centers

- Não tem nó mestre: qualquer nó aceita escrita, e dá para espalhar réplicas por regiões. Boa escolha quando "não pode parar" e o volume de escrita é enorme.
- Brilha em séries temporais, telemetria e históricos, com consultas conhecidas de antemão.
- Em troca: modelagem pensada por consulta, sem joins, e operação trabalhosa. Muita gente prefere um serviço gerenciado compatível.

### Redis como cache e não como banco principal

- Vive em memória, então responde em fração de milissegundo. Perfeito para cache, sessão, fila, ranking e limite de requisições.
- Memória é cara e, dependendo da configuração, dados podem se perder numa queda. Por isso ele costuma ficar **na frente** de um banco durável, não no lugar dele.

## Persistência poliglota

*Polyglot persistence* é a ideia de usar **vários bancos no mesmo sistema**, cada um no que faz melhor, em vez de forçar um só a fazer tudo. É comum em sistemas de médio e grande porte.

Exemplo de loja virtual: o relacional cuida do que não pode errar (pedidos e pagamento), o documento guarda o catálogo flexível, o Redis acelera o que é lido toda hora, o DynamoDB guarda carrinho e eventos, o Firestore sincroniza o app em tempo real e o Cassandra recebe telemetria e histórico em volume alto.

![Arquitetura de uma loja virtual com Firestore, Redis, PostgreSQL, MongoDB, DynamoDB e Cassandra atrás da API](./assets/arquitetura-poliglota.svg)

Desenho editável: [arquitetura-poliglota.drawio](./assets/arquitetura-poliglota.drawio).

:::warning Mais bancos, mais problemas
Cada banco novo é mais um para monitorar, fazer backup, atualizar e ensinar ao time. Só adicione quando o ganho for claro. Um bom relacional resolve muito mais do que parece.
:::

## Erros comuns de escolha

- **Escolher NoSQL "porque escala"** sem ter o volume. A maioria dos sistemas cabe folgada em um PostgreSQL ou MySQL bem ajustado.
- **Usar MongoDB sem modelar** e acabar reimplementando joins na aplicação, na mão e com bug.
- **Tratar Redis como banco principal** e perder dados na primeira queda ou reinício mal configurado.
- **Escolher pela moda** (o que está no hype) em vez de pelo padrão de acesso aos dados.
- **Ignorar o time**: o melhor banco na teoria perde para o que sua equipe sabe operar às três da manhã.
- **Esquecer o custo na nuvem**: serviço gerenciado poupa operação, mas cobra por leitura, escrita, armazenamento e tráfego. Estime antes.
- **Ignorar o custo por operação do Firestore**: listeners e telas que leem coleções inteiras viram conta alta. Meça leituras por tela.
- **Usar Cassandra como se fosse relacional**: sem desenhar a tabela para cada consulta, ela vira lenta ou impossível de consultar (e `ALLOW FILTERING` não é solução).
- **Modelar DynamoDB como se fosse relacional**: sem pensar nos acessos primeiro, as consultas ficam caras ou impossíveis.
- **Misturar banco demais cedo demais**, criando complexidade sem necessidade.

## Cola rápida: tenho este problema, uso este banco

| Tenho este problema | Uso este banco | Por quê |
| --- | --- | --- |
| Sistema novo, dúvida sobre o que escolher | PostgreSQL | Padrão seguro, faz de tudo bem |
| Site ou blog em PHP, hospedagem comum | MySQL | Simples, suportado em todo lugar |
| Já estou na AWS e quero relacional sem dor operacional | Aurora | Gerenciado, compatível com MySQL ou PostgreSQL |
| Empresa grande com ERP ou sistema legado em Oracle | Oracle | Migrar custa mais do que manter |
| Dados em formato variável, aninhados, que mudam sempre | MongoDB | Documento flexível |
| App web ou mobile com dados ao vivo e modo offline | Firebase (Firestore) | Sincronização em tempo real e SDKs prontos |
| Escrita massiva, séries temporais, vários data centers | Cassandra | Sem mestre, escala horizontal na escrita |
| Milhões de acessos por chave, latência previsível, sem servidor | DynamoDB | Escala horizontal gerenciada |
| Página lenta porque repete a mesma consulta | Redis (como cache) | Memória, resposta quase instantânea |
| Sessão de login, limite de requisições, ranking | Redis | Estruturas prontas e rápidas |
| Transferência de dinheiro, estoque, tudo que exige consistência | PostgreSQL, MySQL ou Oracle | Transações ACID |
| Consultas geográficas ou análises complexas | PostgreSQL | Extensões e SQL avançado |
| Relações do tipo "amigo de amigo" | Banco de grafo (ex.: Neo4j) | Fora desta seção, mas é a ferramenta certa |

## Mapa da seção

Cada nota abaixo aprofunda um banco desta página. Para decidir com a equipe, comece pelos guias [Como escolher um banco relacional](./01-relacionais/00-como-escolher.md) e [Como escolher um banco não relacional](./02-nao-relacionais/00-como-escolher.md).

- **Relacionais**
  - [MySQL](./01-relacionais/01-mysql/01-guia-rapido.md)
  - [PostgreSQL](./01-relacionais/02-postgresql/01-guia-rapido.md)
  - [Aurora](./01-relacionais/03-aurora/01-guia-rapido.md)
  - [Oracle](./01-relacionais/04-oracle/01-guia-rapido.md)
- **Não relacionais**
  - [MongoDB](./02-nao-relacionais/01-mongodb/01-guia-rapido.md)
  - [DynamoDB](./02-nao-relacionais/02-dynamodb/01-guia-rapido.md)
  - [Firebase (Firestore)](./02-nao-relacionais/03-firebase/01-guia-rapido.md)
  - [Cassandra](./02-nao-relacionais/04-cassandra/01-guia-rapido.md)
  - [Redis](../10-cache/01-redis/01%20-%20Instalação%20Docker.md) (agora no grupo Cache)

## Referências

- [DB-Engines Ranking](https://db-engines.com/en/ranking): ranking de popularidade de bancos, com filtros por modelo.
- [Stack Overflow Developer Survey](https://survey.stackoverflow.co/): pesquisa anual com a seção de bancos mais usados e mais queridos.
- [Teorema CAP (Wikipédia)](https://pt.wikipedia.org/wiki/Teorema_CAP): visão formal do que foi explicado de forma informal acima.
