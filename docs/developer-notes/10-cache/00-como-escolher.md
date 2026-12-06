---
title: "Como escolher a solução de cache"
description: "Guia de decisão para escolher a camada e a ferramenta de cache: Redis, Memcached, Valkey/KeyDB, Hazelcast, Caffeine (cache local) e CDN/HTTP. Perguntas, critérios, matriz, árvore de decisão, cenários resolvidos e desenho em camadas."
sidebar_position: 0.5
sidebar_label: "Como escolher"
tags: [cache, redis, memcached, valkey, hazelcast, caffeine, cdn, arquitetura, decisao]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
**Regra de ouro: cache primeiro o mais perto do usuário que a tolerância a dado velho permitir, e só desça de camada quando precisar.** Conteúdo igual para todo mundo vai para a **CDN/HTTP**. Dado pequeno, barato de duplicar e que aguenta ficar um pouco velho vai para o **cache local** (Caffeine). O que precisa ser **compartilhado entre instâncias** vai para um cache distribuído: **Redis ou Valkey** quando você precisa de estruturas de dados, atomicidade, TTL por chave e talvez persistência; **Memcached** quando é só chave-valor simples e você quer o mínimo de operação; **Hazelcast** quando o mundo é Java e você quer um grid de dados com computação perto do dado. E sempre: cache é **descartável**, a verdade mora no banco. Para a teoria (estratégias, eviction, stampede), veja a [visão geral e estratégias](./00-visao-geral-e-estrategias.md); aqui o foco é **decidir**.
:::

A nota de visão geral explica **como** o cache funciona. Esta aqui responde a pergunta que vem antes de qualquer `docker run`: **o que** vamos cachear, **onde** e **com qual ferramenta**. Vou conduzir como se estivesse sentado com a sua equipe, sem esconder os trade-offs.

## O cenário

A equipe do **Mercado Aurora**, um marketplace de eletrônicos e acessórios, está sofrendo. O produto cresceu, a campanha de fim de ano vem aí e o banco principal já mostra sinais de cansaço.

O que a equipe tem hoje:

- uma **API de catálogo** (listagem, busca e página de produto) em Java com Spring Boot, atrás de um balanceador, com várias instâncias que sobem e descem com o autoscaling;
- um **site** com muita imagem, CSS e JS, com usuários em várias regiões do país e alguns em outros países;
- **login com sessão** (hoje guardada no banco, o que dói);
- um **ranking** de "mais vendidos da semana" e uma página de promoções que recebe pico quando sai e-mail marketing;
- uma **API pública para parceiros** que precisa de *rate limiting*;
- alguns **microserviços** que consultam as mesmas tabelas de domínio (categorias, marcas, regras de frete) o tempo todo;
- um time pequeno de 6 pessoas, sem DBA dedicado, nuvem pública já em uso e orçamento apertado.

O desejo de alguém na reunião: "bota um Redis na frente de tudo". Parece razoável. Só que **"Redis para tudo" é o jeito mais comum de gastar dinheiro resolvendo o problema errado**. Vamos decidir com método.

## Antes de olhar tecnologia: as perguntas

Cada pergunta abaixo vem com **por que importa** e **como isso muda a escolha**. A equipe do Aurora responde todas, por cache candidato, antes de abrir qualquer documentação de produto.

### 1. O que exatamente vamos cachear?

**Por que importa:** "cachear" não é uma coisa só. Leitura cara de banco, resultado de cálculo, resposta de API, sessão de usuário e asset estático têm perfis totalmente diferentes de tamanho, volume, tolerância a erro e quem consome.

**Como muda a escolha:**

| O que cachear | Perfil | Tende a ir para |
| --- | --- | --- |
| Imagens, CSS, JS, downloads (assets estáticos) | Grande, igual para todos, muda raramente (e com versão no nome) | **CDN / cache HTTP** |
| Resposta de API pública, igual para todos | Média, muito lida, tolera alguns segundos de atraso | **CDN ou Varnish**, com `Cache-Control` |
| Leitura cara de banco compartilhada por instâncias | Média, quente, precisa ser comum às instâncias | **Redis, Valkey ou Memcached** (L2) |
| Tabela de domínio, configuração, resultado barato e pequeno | Pequeno, quase estático | **Cache local** (Caffeine) |
| Sessão de login | Pequena, por usuário, precisa sobreviver a troca de instância | **Redis ou Valkey** (com TTL) |
| Contador, ranking, janela de rate limit | Precisa de operação atômica e estrutura | **Redis ou Valkey** |

### 2. Quanto de dado velho o negócio tolera?

**Por que importa:** é a pergunta mais importante de todas. A tolerância a *stale* define o TTL, a estratégia de invalidação e até **se** dá para cachear.

**Como muda a escolha:**

- Tolera **minutos ou horas** (descrição de produto, banner): qualquer camada serve, inclusive CDN e navegador.
- Tolera **segundos** (preço em listagem, contagem de estoque aproximada): L1 com TTL curto e/ou L2, com invalidação por evento quando possível.
- **Zero tolerância** (saldo, estoque exato no checkout, permissão): não cacheie, ou cacheie só com invalidação rigorosa e leitura de confirmação no banco.

Conversa de ouro: pergunte ao dono do produto **"qual o pior dia em que isso ficou velho por 30 segundos?"**. A resposta quase sempre é "ninguém notaria".

### 3. Qual taxa de acerto esperamos?

**Por que importa:** cache com acerto baixo é só mais um componente para quebrar. A taxa de acerto depende de **repetição** (muita gente pedindo o mesmo) e de **cabimento** (o conjunto quente cabe no cache).

**Como muda a escolha:** se a distribuição de acesso é concentrada (poucos itens recebem a maioria dos pedidos), até um cache pequeno e local rende muito. Se é uniforme e enorme (cada usuário pede uma coisa diferente), cache de leitura rende pouco e você deve atacar o banco de outro jeito (índice, réplica, modelagem). Não sabe? **Meça antes**: logue as chaves que você cachearia por alguns dias e conte as repetições.

### 4. Qual o tamanho do working set?

**Por que importa:** o *working set* é o pedaço dos dados que realmente é lido num intervalo de tempo. Se ele cabe na memória que você está disposto a pagar, ótimo. Se não cabe, o cache vira uma roleta de eviction.

**Como muda a escolha:**

- Cabe folgado no heap de cada instância: **cache local** resolve, sem rede.
- Cabe em alguns GB: **um nó** Redis, Valkey ou Memcached.
- Maior que um nó: **cluster** (Redis/Valkey Cluster, Memcached com *sharding* no cliente, Hazelcast particionado). Aí entra custo e operação.
- Enorme e frio: provavelmente não é problema de cache. Pense em armazenamento em disco/SSD, réplica de leitura ou CDN com origem em objeto.

### 5. Precisa compartilhar entre instâncias?

**Por que importa:** o cache local é **por processo**. Se você tem dez instâncias, tem dez cópias, cada uma com seu tempo de vida. Isso é perfeito para dado estável e péssimo para dado que precisa ser **igual para todo mundo ao mesmo tempo**.

**Como muda a escolha:** sessão, contador, lock, rate limit e qualquer coisa "global" exigem um **cache distribuído**. Já tabela de domínio e configuração costumam ficar bem no local, com TTL curto ou invalidação por mensagem. Se o mundo é Java e você quer mapas distribuídos com semântica forte, o Hazelcast entra na conversa.

### 6. Que estruturas de dados precisamos?

**Por que importa:** chave-valor com texto serve para cache de objeto serializado. Mas ranking, fila leve, contador atômico, conjunto de membros, geolocalização e *streams* pedem estruturas.

**Como muda a escolha:**

- Só `GET`/`SET` de blobs: **Memcached** basta (e é a opção mais enxuta).
- Contador atômico, hash, lista, *sorted set*, expiração por campo, scripts, pub/sub, streams: **Redis ou Valkey**.
- Mapas, filas e locks distribuídos com API Java e computação no dado: **Hazelcast**.
- Pergunta de ouro: "estamos usando o Redis só como Memcached?". Se sim, é uma escolha legítima, mas faça-a de olhos abertos.

### 7. Persistência e durabilidade

**Por que importa:** o cache pode perder tudo e a app continua correta? Se sim, ótimo, é o uso clássico. Se o dado **só existe** no cache (sessão sem outro lugar, fila, contador de negócio), então você precisa pensar em persistência e replicação.

**Como muda a escolha:**

- Cache puro e descartável: Memcached, ou Redis/Valkey sem persistência.
- Sessão ou estado que dói perder: Redis/Valkey com persistência e réplica (veja os [tópicos avançados do Redis](./01-redis/06%20-%20Topicos%20avancados.md)) ou um serviço gerenciado com durabilidade.
- Dado de negócio que não pode sumir: **isso é banco**, não cache. Releia "Cache NÃO é banco" na [visão geral](./00-visao-geral-e-estrategias.md).

### 8. Latência que precisamos entregar

**Por que importa:** cada camada tem um custo de acesso diferente. Memória do próprio processo não tem rede. Cache distribuído tem pelo menos uma ida e volta de rede. CDN pode estar a poucos milissegundos do usuário, mas é inútil para chamadas internas entre serviços.

**Como muda a escolha:** se o orçamento de latência é apertadíssimo e o dado é pequeno, o **cache local** é imbatível. Se a latência que dói é a do **usuário final** (assets, página pública), a resposta é CDN e cache HTTP, não um Redis no seu data center. Não invente números: **meça** com a sua carga e a sua rede (veja o item de teste de carga adiante).

### 9. Custo de memória

**Por que importa:** memória é a parte cara. O cache local usa o **heap da aplicação** (e multiplica por instância). O distribuído usa memória de servidores dedicados ou de um serviço gerenciado, cobrada por tamanho de nó. CDN cobra por tráfego e requisições, mas economiza muita banda de saída da origem.

**Como muda a escolha:** compare **duplicar** (local em cada pod) vs **centralizar** (um cluster). Para dado pequeno, duplicar é barato. Para dado grande, centralizar ou deixar na CDN. Confira a tabela de preços da sua nuvem; não confie em número de blog.

### 10. Licença e governança

**Por que importa:** o Redis mudou de licença nos últimos anos, o que levou ao fork aberto Valkey. Se a empresa tem política de open source, o jurídico precisa opinar **na versão exata** que você vai usar.

**Como muda a escolha:** se licença permissiva e governança aberta pesam, olhe **Valkey** (ou Memcached, Caffeine, Hazelcast Community, conforme o caso). Se precisa de módulos e recursos comerciais do Redis, avalie a licença e o contrato. Detalhes e como conferir estão no [guia rápido do Valkey e KeyDB](./03-valkey-e-keydb/01-guia-rapido.md).

### 11. Operação: gerenciado ou self-hosted?

**Por que importa:** quem acorda de madrugada quando o cache cair? Um time pequeno sem especialista em Redis raramente deveria operar cluster na unha.

**Como muda a escolha:** na nuvem pública existem serviços gerenciados de Redis, Valkey e Memcached, e CDNs são quase sempre gerenciadas. Gerenciado troca dinheiro por tranquilidade (e por algum *lock-in* de configuração e rede). Cache local e HTTP não têm servidor para operar, o que é uma vantagem enorme.

### 12. Como vamos invalidar?

**Por que importa:** invalidar é onde os caches morrem. Cada camada tem um jeito diferente de limpar, com custo e velocidade diferentes.

**Como muda a escolha:**

| Camada | Como invalida | Dificuldade |
| --- | --- | --- |
| Navegador | Só por TTL e **versionamento do nome** do arquivo | Alta: você não alcança o navegador do usuário |
| CDN | *Purge* por URL ou tag, ou versão no nome; costuma levar algum tempo para propagar | Média, e pode ter custo ou limite (confira o seu provedor) |
| Cache local | TTL, ou mensagem pub/sub para todas as instâncias | Média: precisa de mecanismo para falar com todas |
| Distribuído (Redis etc.) | `DEL`/atualização no caminho de escrita, evento, TTL, versão de chave | Baixa a média, em um único lugar |

Se você não consegue responder "quem apaga isso quando mudar?", **não cacheie ainda**.

## Critérios e pesos

Agora transforme as respostas em critérios. A tabela abaixo é o que a equipe preenche, **por caso de uso** (o cache da API de catálogo tem pesos diferentes do cache de sessão). Os pesos de exemplo são os do **catálogo do Aurora**; ajuste aos seus.

| Critério | Peso de exemplo (catálogo) | Pergunta que ele responde |
| --- | --- | --- |
| Tolerância a dado velho | Alto | Dá para servir cópia por um tempo? |
| Compartilhamento entre instâncias | Médio | Todas as instâncias precisam ver o mesmo valor? |
| Estruturas de dados | Baixo | Preciso de algo além de chave-valor? |
| Persistência/durabilidade | Baixo | Perder o cache dói ou só atrasa? |
| Latência | Alto | Quanto custa cada acesso? |
| Tamanho do working set | Médio | Cabe em memória local, em um nó ou só em cluster? |
| Custo de memória | Médio | Quanto custa guardar e duplicar? |
| Licença e governança | Médio | O jurídico aprova esta versão? |
| Operação e skills do time | Alto | Alguém sabe operar e acordar às 3h? |
| Facilidade de invalidar | Alto | Consigo limpar com rapidez e segurança? |
| Lock-in | Baixo a médio | Quão caro é trocar depois? |

Use os pesos para **desempatar**, não para fingir precisão. Se duas opções empatam, escolha a mais simples de operar.

## Matriz de decisão

Notas qualitativas (Forte, Médio, Fraco) para o **papel de cache**. "Forte" é bom para o critério, "Fraco" é ruim. Valores são tendências gerais; confirme na documentação da versão que você usar.

| Critério | Redis | Memcached | Valkey / KeyDB | Hazelcast | Cache local (Caffeine) | CDN / HTTP (Varnish, CloudFront) |
| --- | --- | --- | --- | --- | --- | --- |
| Estruturas de dados | Forte | Fraco | Forte | Forte (API Java) | Médio (mapa em memória) | Fraco |
| Compartilhar entre instâncias | Forte | Forte | Forte | Forte | Fraco (por processo) | Forte (para HTTP público) |
| Latência de acesso | Médio (rede) | Médio (rede) | Médio (rede) | Médio a Forte (pode ser embarcado) | Forte (sem rede) | Forte para o usuário final |
| Persistência | Médio (RDB/AOF opcionais) | Fraco | Médio | Médio | Fraco (some no restart) | Fraco a Médio (depende da CDN) |
| Tolerar dado velho | Forte (TTL por chave) | Forte (TTL) | Forte | Forte | Forte (TTL, expire-after) | Forte (`Cache-Control`) |
| Invalidação | Forte (central) | Forte (central) | Forte (central) | Forte (central) | Fraco (entre instâncias) | Médio (purge e versionamento) |
| Custo de memória | Médio | Forte (eficiente para chave-valor simples) | Médio | Médio a Fraco (mais pesado) | Médio (duplica por instância) | Forte (paga por tráfego, não por RAM sua) |
| Operação (self-hosted) | Médio | Forte (simples) | Médio | Fraco a Médio | Forte (sem servidor) | Forte (gerenciada) ou Médio (Varnish) |
| Oferta gerenciada | Forte | Forte | Forte (Valkey) | Médio | Não se aplica | Forte |
| Licença/governança | Atenção: verificar a versão | Forte (aberta) | Forte (Valkey) | Atenção: Community vs Enterprise | Forte (aberta) | Varia: Varnish aberto, CloudFront é serviço |
| Lock-in | Médio | Baixo | Baixo | Médio a Alto (API própria) | Baixo | Médio (regras e cabeçalhos próprios da CDN) |

Como ler: ninguém ganha em tudo. O **cache local** vence em latência e simplicidade, mas perde em coerência. A **CDN** vence para conteúdo público. **Redis/Valkey** é o canivete suíço do meio da pilha. **Memcached** é o martelo simples e honesto. **Hazelcast** é a escolha de nicho forte quando o contexto é Java e a necessidade passa de "cache".

:::warning Cuidado com "Fraco" que você não precisa
Persistência "Fraca" no Memcached só é problema se você precisa de persistência. Não penalize uma opção por algo que seu caso de uso não pede. É por isso que os pesos existem.
:::

## Árvore de decisão

Percorra para **cada caso de uso**, não uma vez para o sistema todo.

```mermaid
flowchart TD
    A[O que vou cachear?] --> B{Resposta igual<br/>para todo usuário<br/>e pública?}
    B -- Sim --> C{Asset estático<br/>ou resposta de API?}
    C -- Asset estático --> D[CDN + Cache-Control<br/>com nome versionado]
    C -- Resposta de API --> E[CDN ou Varnish<br/>com TTL curto]
    B -- Não --> F{Tolera dado velho<br/>por algum tempo?}
    F -- Não --> G[Não cachear, ou invalidação<br/>rigorosa e leitura no banco]
    F -- Sim --> H{Precisa ser igual<br/>em todas as instâncias?}
    H -- Não --> I{Dado pequeno e<br/>cabe no heap?}
    I -- Sim --> J[Cache local Caffeine<br/>com TTL e métricas]
    I -- Não --> K[Cache distribuído L2]
    H -- Sim --> K
    K --> L{Precisa de estruturas<br/>contadores, ranking,<br/>sessão, pub/sub?}
    L -- Sim --> M{Licença e governança<br/>pesam muito?}
    M -- Sim --> N[Valkey ou KeyDB]
    M -- Não --> O[Redis ou Valkey<br/>gerenciado]
    L -- Não --> P{Mundo Java com grid<br/>e computação no dado?}
    P -- Sim --> Q[Hazelcast]
    P -- Não --> R[Memcached<br/>ou Redis simples]
```

Dois lembretes sobre a árvore. Primeiro, **muitas folhas se combinam**: o catálogo do Aurora vai acabar com CDN, L1 e L2 ao mesmo tempo. Segundo, "Redis ou Valkey gerenciado" é o **padrão razoável** quando você não tem razão forte para outra coisa: todo mundo conhece, há muita oferta gerenciada e muito material.

## O desenho em camadas

A resposta madura quase nunca é "uma ferramenta". É **uma cadeia de camadas**, cada uma resolvendo o que as outras não resolvem bem.

```mermaid
flowchart LR
    U[Usuário] --> N[Navegador<br/>cache HTTP local]
    N --> C[CDN<br/>CloudFront, borda]
    C --> V[Proxy reverso<br/>Varnish, opcional]
    V --> A[Aplicação<br/>L1 Caffeine]
    A --> R[Cache distribuído L2<br/>Redis ou Valkey]
    R --> B[(Banco de dados)]
```

O que cada camada faz, e o que **não** deve fazer:

| Camada | Responsabilidade | Não faça |
| --- | --- | --- |
| **Navegador** | Evitar até a requisição para assets versionados (`Cache-Control` longo com *immutable*) | Cachear HTML dinâmico sem pensar |
| **CDN** | Absorver o tráfego público: assets, páginas e APIs iguais para todos; proteger a origem em pico | Cachear resposta personalizada sem `Vary` ou chave de cache corretos |
| **Proxy (Varnish)** | Cache de respostas HTTP na frente da app, com regras finas (útil se você quer controle fora da CDN) | Duplicar o que a CDN já faz sem necessidade |
| **L1 local (Caffeine)** | Itens pequenos e quentes, sem rede; amortece *hot keys* | Guardar dado que precisa estar idêntico em todas as instâncias sem mecanismo de invalidação |
| **L2 distribuído** | Uma cópia comum e coerente entre instâncias; sessões, contadores, rate limit, ranking | Virar a fonte única da verdade |
| **Banco** | A verdade, com consistência e transação | Ser consultado mil vezes por segundo pela mesma pergunta |

:::tip Comece pela camada de fora
Quando alguém pede "cache para a API", pergunte primeiro **se a CDN já resolve**. A requisição mais barata é a que nem chega ao seu servidor. Só depois desça: L1, L2 e, por último, otimizar o banco.
:::

Sobre a combinação **L1 + L2** (com invalidação por pub/sub entre instâncias), o detalhamento está nos [tópicos avançados do cache em memória na aplicação](./05-cache-em-memoria-na-aplicacao/02-topicos-avancados.md).

## Cenários típicos resolvidos

Todos do Aurora. Cada caso traz a **escolha recomendada**, a **alternativa** e o **porquê**.

### 1. API de catálogo com picos

**Contexto:** listagem e página de produto, com picos quando sai e-mail marketing. A maioria dos usuários vê o mesmo conteúdo público; o preço pode atrasar alguns segundos sem drama; o banco sofre nos picos.

**Escolha recomendada:** **CDN na frente** (respostas públicas com `Cache-Control` e TTL curto, mais *stale-while-revalidate* se a CDN suportar), **L1 Caffeine** para itens muito quentes e **L2 Redis/Valkey** com cache-aside para o resto.

**Alternativa:** Memcached como L2 se a equipe só usa chave-valor e quer a operação mais simples possível.

**Por quê:** a CDN absorve o pico antes que ele chegue à app. O L1 protege contra *hot key* (o produto da promoção). O L2 evita que cada instância refaça a mesma consulta quando o L1 dá *miss* e protege o banco contra *stampede* (combine com lock ou *single-flight*, veja a [visão geral](./00-visao-geral-e-estrategias.md)). A invalidação do preço sai por evento de atualização do produto, com TTL como rede de segurança.

### 2. Sessão de login

**Contexto:** hoje a sessão mora no banco e pesa. Com autoscaling, o usuário pode cair em qualquer instância.

**Escolha recomendada:** **Redis ou Valkey gerenciado**, com TTL deslizante (renova a cada uso), **persistência e réplica** ligadas se perder sessão for ruim.

**Alternativa:** token assinado (JWT) sem estado no servidor, quando o modelo de revogação permite; ou Memcached se perder sessão em falha for aceitável (usuário só loga de novo).

**Por quê:** sessão precisa ser **compartilhada entre instâncias** e expirar sozinha, o que é o forte do Redis/Valkey. Cache local sozinho **não serve**, porque a próxima requisição pode cair noutra instância. Atenção a segurança: ative autenticação e TLS e **nunca** guarde segredo em claro na sessão. Nesse caso o dado é "meio estado, meio cache": defina o que acontece se ele sumir.

### 3. Ranking e leaderboard

**Contexto:** "mais vendidos da semana" e ranking de vendedores, atualizados em tempo quase real.

**Escolha recomendada:** **Redis ou Valkey** com *sorted sets*.

**Alternativa:** Hazelcast, se o resto do sistema já está em um grid Java; calcular em batch no banco e cachear o resultado se tempo real não for exigido.

**Por quê:** é o caso de livro para *sorted set*: incremento atômico de pontuação, consulta de top N e posição de um membro, tudo com custo baixo. Memcached **não tem** essa estrutura; você teria que reimplementar na aplicação com risco de corrida. Se o ranking só precisa atualizar a cada alguns minutos, calcule no banco e sirva do cache como qualquer outro objeto. Veja [sets e sorted sets no Redis](./01-redis/05%20-%20Sets%20e%20sorted%20sets.md).

### 4. Rate limiting da API de parceiros

**Contexto:** limitar requisições por parceiro, com a mesma regra valendo em todas as instâncias.

**Escolha recomendada:** **Redis ou Valkey** com contador atômico e expiração (janela fixa ou deslizante, ou um script para *token bucket*).

**Alternativa:** limite no **API Gateway ou CDN/WAF** (se o provedor oferece), ou limite local por instância quando uma aproximação basta.

**Por quê:** o limite só faz sentido se **todas as instâncias enxergam o mesmo contador**; precisa de operação atômica (`INCR` com expiração) e de baixa latência. O limite no gateway é ainda melhor quando existe, porque barra antes de chegar à app. Cuide do comportamento **quando o cache cair**: falhar aberto (libera tudo) ou fechado (bloqueia tudo)? Decida de propósito e registre no ADR.

### 5. Site com assets estáticos globais

**Contexto:** imagens de produto, CSS, JS, fontes, para usuários em várias regiões.

**Escolha recomendada:** **CDN** (CloudFront ou equivalente) com origem em armazenamento de objetos, `Cache-Control` longo e **nome de arquivo versionado por hash** (`app.3f9a1c.js`).

**Alternativa:** Varnish ou Nginx na sua infra, se você precisa de controle fino e já opera a camada; faz sentido para um único data center, não para presença global.

**Por quê:** o conteúdo é idêntico para todos e muda de forma controlada. Com versão no nome, você nem precisa de *purge*: arquivo novo, URL nova. Aqui **Redis é irrelevante**: seria pagar RAM para servir o que a borda serve melhor e mais barato. Confira a política de invalidação e de custo do seu provedor antes de depender de *purge* em massa. Veja [CDN e cache HTTP](./06-cdn-e-cache-http/01-guia-rapido.md).

### 6. Microserviços com consulta repetida

**Contexto:** dez microserviços Java consultam, o tempo todo, categorias, marcas e regras de frete, que mudam raramente.

**Escolha recomendada:** **cache local Caffeine** em cada serviço, com TTL curto e `refreshAfterWrite` (ou equivalente) para renovar em segundo plano, e, se a mudança precisa chegar rápido, **invalidação por mensagem** (pub/sub ou barramento de eventos).

**Alternativa:** L2 Redis/Valkey compartilhado entre os serviços; Hazelcast se a empresa quer um grid Java e computação perto do dado.

**Por quê:** é dado **pequeno, quente e pouco mutável**. Cada ida à rede é desperdício, e duplicar poucos MB por instância custa pouco. O risco é incoerência temporária entre instâncias: aceitável quando o TTL é curto e o negócio tolera. Se o serviço dono desses dados puder **publicar eventos de mudança**, melhor ainda. Antes de colocar um L2 para isso, pergunte se ele realmente traz algo que o L1 não traz.

## Como conduzir a decisão em equipe

### ADR curto

Registre a decisão num **ADR** (*Architecture Decision Record*). Meia página, no repositório, ao lado do código. Template:

```markdown title="adr-0007-cache-do-catalogo.md"
# ADR 0007: Cache da API de catálogo

- **Status:** proposto | aceito | substituído por ADR-<numero>
- **Data:** <aaaa-mm-dd>
- **Decisores:** <nomes ou papéis>

## Contexto
<Qual dor? Qual endpoint? Qual a carga e o pico? Quanto dado velho o negócio tolera?>

## Opções consideradas
1. CDN + L1 Caffeine + L2 Redis/Valkey gerenciado
2. CDN + L2 Memcached gerenciado
3. Sem cache, só réplica de leitura

## Decisão
<Opção escolhida e a razão em duas ou três frases.>

## Consequências
- Positivas: <o que melhora>
- Negativas: <novos riscos, custo, operação>
- Estratégia de invalidação: <TTL, evento, versionamento>
- O que acontece se o cache sumir: <degradação esperada>

## Plano de saída
<Como trocar de ferramenta ou desligar o cache sem reescrever tudo>

## Métricas de sucesso
<Taxa de acerto alvo, latência alvo, carga no banco alvo e como medir>
```

### Prova de conceito com critérios de sucesso

Uma PoC sem critério vira "demo bonita". Defina **antes** de começar:

- **Taxa de acerto** mínima aceitável, medida com tráfego real ou replay de logs.
- **Latência** nos percentis que importam (p95/p99), não só a média.
- **Carga no banco** com e sem cache, no mesmo cenário.
- **Comportamento sob falha**: derrube o cache e veja se a app degrada (fica lenta) ou quebra.
- **Esforço de operação**: quanto tempo para subir, monitorar, atualizar e restaurar?

### Teste de carga

Teste com **o formato real do tráfego**: distribuição de chaves concentrada (poucas chaves quentes), picos, e o cenário de **cache frio** (depois de um deploy ou reinício). Inclua expiração em massa e uma chave muito quente para ver *stampede* e *hot key* acontecendo de propósito, não em produção.

### Plano de saída

Esconda o cache atrás de uma **interface da sua aplicação** (um repositório ou serviço com cache, em vez de chamadas ao cliente do Redis espalhadas pelo código). Isso permite trocar Redis por Valkey, ou Memcached por Redis, mudando uma classe e não duzentas. Anote no ADR o que mudaria numa migração (formato de serialização, prefixos de chave, TTLs).

## Erros comuns de escolha

- **"Redis para tudo".** Imagem estática no Redis, tabela de domínio no Redis, sessão no Redis, contador no Redis. Parte disso tem casa melhor (CDN, cache local).
- **Cachear antes de medir.** Sem saber a taxa de repetição, você pode adicionar complexidade sem ganho.
- **Ignorar a tolerância a dado velho.** Escolher TTL no chute, sem conversar com o negócio.
- **Cache como fonte da verdade.** A aplicação quebra se o cache sumir. Isso é banco disfarçado.
- **Cache local para dado que precisa ser igual em todos os pods.** O usuário vê preço diferente a cada refresh.
- **Esquecer a invalidação.** "Depois a gente vê" vira bug de dado velho em produção.
- **Cache dentro de cache sem dono.** Navegador, CDN, proxy e app cacheando a mesma coisa, ninguém sabe qual está servindo o dado velho.
- **Cachear resposta personalizada na CDN.** Vazar dado de um usuário para outro é o pior bug possível aqui. Revise `Vary`, cookies e chave de cache.
- **Subestimar o custo de memória duplicada.** Cache local multiplicado por dezenas de pods e réplicas.
- **Escolher pela moda.** Hazelcast porque "é enterprise", Redis Cluster porque "é escalável", sem necessidade real.
- **Ignorar licença.** Descobrir só no jurídico, depois de subir, que a versão não pode ser usada como se pensava.
- **Não monitorar.** Sem taxa de acerto, evictions e latência, você não sabe se o cache funciona.

## Checklist final

- [ ] Sei **o que** cacheio e por quê (leitura cara, dado quente, resposta pública, sessão, estático).
- [ ] Conversei com o negócio sobre a **tolerância a dado velho** e defini o TTL em cima disso.
- [ ] Estimei (ou medi) a **taxa de acerto** e o **working set**.
- [ ] Decidi se o dado precisa ser **compartilhado entre instâncias**.
- [ ] Sei quais **estruturas de dados** preciso, e não estou pagando por recursos que não uso.
- [ ] Defini o que acontece **se o cache sumir** (e testei).
- [ ] Defini **como e quem invalida** em cada camada.
- [ ] Checei **licença** da versão exata e a política da empresa.
- [ ] Decidi **gerenciado vs self-hosted** considerando quem opera.
- [ ] Comparei **custo** de memória e tráfego com preços atuais do provedor (não de memória de alguém).
- [ ] Planejei proteção contra **stampede, penetration, avalanche e hot key**.
- [ ] Configurei **métricas e alertas**: acerto, miss, evictions, latência, memória.
- [ ] Escrevi o **ADR** e o **plano de saída**.
- [ ] Rodei **PoC e teste de carga** com cache frio e picos.

## Mapa de links

Escolheu? Vá direto ao guia da opção (e depois aos tópicos avançados).

| Opção | Guia rápido | Tópicos avançados |
| --- | --- | --- |
| Visão geral e estratégias | [Visão geral e estratégias](./00-visao-geral-e-estrategias.md) | Não se aplica |
| Redis | [Guia rápido do Redis](./01-redis/00%20-%20Guia%20rapido.md) | [Tópicos avançados do Redis](./01-redis/06%20-%20Topicos%20avancados.md) |
| Memcached | [Guia rápido do Memcached](./02-memcached/01-guia-rapido.md) | [Tópicos avançados do Memcached](./02-memcached/02-topicos-avancados.md) |
| Valkey e KeyDB | [Guia rápido do Valkey e KeyDB](./03-valkey-e-keydb/01-guia-rapido.md) | [Tópicos avançados do Valkey e KeyDB](./03-valkey-e-keydb/02-topicos-avancados.md) |
| Hazelcast | [Guia rápido do Hazelcast](./04-hazelcast/01-guia-rapido.md) | [Tópicos avançados do Hazelcast](./04-hazelcast/02-topicos-avancados.md) |
| Cache na aplicação (Caffeine) | [Guia rápido do cache em memória](./05-cache-em-memoria-na-aplicacao/01-guia-rapido.md) | [Tópicos avançados do cache em memória](./05-cache-em-memoria-na-aplicacao/02-topicos-avancados.md) |
| CDN e cache HTTP | [Guia rápido de CDN e cache HTTP](./06-cdn-e-cache-http/01-guia-rapido.md) | [Tópicos avançados de CDN e cache HTTP](./06-cdn-e-cache-http/02-topicos-avancados.md) |

Quando a conversa for sobre onde guardar o dado de verdade, vá para a [visão geral e comparação de bancos de dados](../07-banco-de-dados/00-visao-geral-e-comparacao.md).

## Referências

- [Visão geral e estratégias de cache (esta seção)](./00-visao-geral-e-estrategias.md)
- [Caching Best Practices (AWS)](https://aws.amazon.com/caching/best-practices/)
- [HTTP caching (MDN)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching)
- [RFC 9111: HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111)
- [Documentação do Redis](https://redis.io/docs/)
- [Documentação do Valkey](https://valkey.io/documentation/)
- [Documentação do Memcached](https://docs.memcached.org/)
- [Documentação do Hazelcast](https://docs.hazelcast.com/)
- [Caffeine (cache local para Java)](https://github.com/ben-manes/caffeine)
- [Documentação do Varnish](https://varnish-cache.org/docs/)
- [Documentação do Amazon CloudFront](https://docs.aws.amazon.com/cloudfront/)
- [Architecture Decision Records (adr.github.io)](https://adr.github.io/)
