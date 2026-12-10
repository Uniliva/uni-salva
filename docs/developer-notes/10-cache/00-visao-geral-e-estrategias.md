---
title: "Visão geral e estratégias de cache"
description: "Panorama de cache: camadas, estratégias de leitura/escrita, expiração, eviction, problemas clássicos e como escolher entre Redis, Memcached, Valkey, Hazelcast, cache local e CDN."
sidebar_position: 0
tags: [cache, redis, memcached, cdn, performance, arquitetura]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
**Cache** é guardar o resultado de algo caro (uma consulta, um cálculo, uma chamada de API) num lugar mais rápido e mais perto de quem pede, para não refazer o trabalho toda vez. Ele derruba **latência**, alivia o **banco** e reduz **custo**. Em troca, você ganha um problema novo: o dado guardado pode ficar **velho**. Esta nota explica onde o cache mora, como ler e escrever através dele, como expirar, o que dá errado em produção e qual ferramenta da seção usar em cada caso.
:::

## O que é cache e por que importa

Cache é aquela **anotação no post-it** em vez de abrir o livro de novo. Se todo mundo pergunta "qual o preço do produto 42?", por que ir ao banco mil vezes por minuto se a resposta quase nunca muda?

Por que vale a pena:

- **Latência**: ler da memória (ou do navegador, ou de um ponto de CDN perto do usuário) é ordens de grandeza mais rápido que consultar disco ou outro serviço pela rede. A página abre mais rápido e a API responde melhor.
- **Carga no banco**: o banco costuma ser o gargalo mais difícil e caro de escalar. Cada leitura que o cache absorve é uma leitura a menos para ele.
- **Custo**: menos CPU, menos réplicas de leitura, menos tráfego de saída e menos chamadas pagas a APIs de terceiros.

A métrica central é a **taxa de acerto** (*hit ratio*): de todas as leituras, quantas foram atendidas pelo cache. Cache com acerto baixo só adiciona complexidade. Meça antes de comemorar (Redis, Memcached e afins expõem contadores de *hits* e *misses*; veja a nota de cada um).

:::warning O preço do cache
Todo cache introduz **duas cópias** da verdade. Sempre que o original mudar, a cópia pode ficar errada. Quase tudo neste documento é sobre administrar isso.
:::

## Onde o cache mora

Cache não é um lugar só: são **camadas**, da mais perto do usuário até o banco. Quanto mais perto do usuário, mais rápido e mais barato, mas também mais difícil de invalidar.

```mermaid
flowchart LR
    U[Usuário] --> N[Navegador<br/>cache HTTP local]
    N --> C[CDN<br/>borda perto do usuário]
    C --> G[Gateway / proxy reverso<br/>Nginx, Varnish, API Gateway]
    G --> A[Aplicação<br/>cache local em memória]
    A --> D[Cache distribuído<br/>Redis, Memcached, Hazelcast]
    D --> B[(Banco de dados)]
```

| Camada | O que guarda | Quem controla | Ferramenta típica |
| --- | --- | --- | --- |
| Navegador | Respostas HTTP, assets | Cabeçalhos `Cache-Control`, `ETag` | Cache do browser |
| CDN | Conteúdo estático e até respostas de API | Cabeçalhos + regras da CDN | CDN e cache HTTP |
| Gateway / proxy | Respostas completas de páginas e APIs | Configuração do proxy | Varnish, Nginx |
| Aplicação (local) | Objetos dentro do próprio processo | Seu código | Caffeine, `Map`, `lru_cache` |
| Cache distribuído | Dados compartilhados entre instâncias | Seu código + servidor de cache | Redis, Memcached, Hazelcast |
| Banco | Páginas e planos em memória | O próprio banco | *Buffer pool*, *query cache* |

A regra de bolso: **cache o mais perto do usuário que a consistência permitir**. Imagem de produto? CDN. Resultado de uma consulta pesada compartilhada por todas as instâncias? Cache distribuído. Configuração que raramente muda? Memória local.

:::tip Camadas se somam
Usar duas camadas é comum e saudável: um cache local minúsculo (L1) na frente de um Redis (L2). O local elimina até a ida à rede nos itens mais quentes; o Redis garante que as outras instâncias não vão todas ao banco ao mesmo tempo.
:::

## Estratégias de leitura e escrita

Quem fala com o cache e quem fala com o banco? Essa pergunta define a estratégia.

### Cache-aside (lazy loading)

A **aplicação** manda: tenta o cache, se não achar (*miss*) busca no banco e guarda no cache. É a estratégia mais comum, simples e tolerante a falhas (se o cache cair, o app ainda funciona, só mais lento).

```mermaid
sequenceDiagram
    participant App as Aplicação
    participant Cache as Cache
    participant DB as Banco

    App->>Cache: GET produto:42
    alt hit
        Cache-->>App: valor
    else miss
        Cache-->>App: vazio
        App->>DB: SELECT do produto 42
        DB-->>App: linha
        App->>Cache: SET produto:42 (com TTL)
    end
    App-->>App: responde ao cliente
```

Trecho mínimo do padrão, em pseudo-Python com um cliente de cache genérico.

```python title="cache-aside.py"
def buscar_produto(produto_id):
    chave = f"produto:{produto_id}"

    # 1) tenta o cache primeiro
    valor = cache.get(chave)
    if valor is not None:
        return valor  # hit: não encostou no banco

    # 2) miss: vai ao banco (a parte cara)
    valor = banco.consultar_produto(produto_id)

    # 3) guarda com TTL para não ficar velho para sempre
    if valor is not None:
        cache.set(chave, valor, ttl_segundos=300)
    return valor

def atualizar_produto(produto_id, dados):
    banco.atualizar_produto(produto_id, dados)
    # invalida: a próxima leitura repopula com o dado novo
    cache.delete(f"produto:{produto_id}")
```

### As outras quatro

| Estratégia | Como funciona | Bom para | Cuidado |
| --- | --- | --- | --- |
| **Read-through** | A aplicação só fala com o cache; ele mesmo busca no banco no *miss* (via um *loader*) | Código da app mais limpo; bibliotecas e grids como Hazelcast | O cache precisa saber carregar os dados |
| **Write-through** | Toda escrita vai ao cache **e** ao banco, de forma síncrona, na mesma operação | Leituras logo após escrita sempre consistentes | Escrita fica mais lenta (paga os dois) |
| **Write-behind** (*write-back*) | Escreve no cache e devolve; o cache grava no banco **depois**, em lote | Muita escrita, picos, agregação de updates | Se o cache cair antes de gravar, **perde dado** |
| **Refresh-ahead** | O cache renova itens quentes **antes** de expirarem | Itens muito lidos e caros de recalcular | Pode renovar o que ninguém mais vai ler |

```mermaid
sequenceDiagram
    participant App as Aplicação
    participant Cache as Cache
    participant DB as Banco

    Note over App,DB: Write-through (síncrono)
    App->>Cache: SET produto:42
    Cache->>DB: grava
    DB-->>Cache: ok
    Cache-->>App: ok

    Note over App,DB: Write-behind (assíncrono)
    App->>Cache: SET produto:42
    Cache-->>App: ok (já respondeu)
    Cache-)DB: grava depois, em lote
```

:::warning Write-behind é perigoso
Enquanto o dado só está no cache, ele **não está em lugar durável**. Use só se perder alguns segundos de escrita for aceitável, ou se o cache tiver persistência e replicação que você realmente confia.
:::

## Expiração e invalidação

> "There are only two hard things in Computer Science: cache invalidation and naming things." (Phil Karlton)

A frase é velha e continua verdadeira. Saber **guardar** é fácil; saber **quando jogar fora** é o que dói. Três ferramentas principais, quase sempre combinadas:

### TTL (tempo de vida)

Cada entrada nasce com prazo de validade. Passou o prazo, some e a próxima leitura repopula. É a rede de segurança: mesmo que você esqueça de invalidar, o erro tem teto de duração.

- TTL curto: dado mais fresco, menos acerto.
- TTL longo: mais acerto, mais risco de dado velho.
- Dica: **adicione uma variação aleatória** (*jitter*) ao TTL para evitar que muitas chaves expirem juntas (veja "avalanche" mais adiante).

### Invalidação por evento

Quando o dado muda, você **apaga ou atualiza** a chave na hora (como o `atualizar_produto` acima) ou reage a um evento (mensagem numa fila, CDC do banco, *webhook*). Dá consistência melhor que só TTL, mas exige disciplina: **todo** caminho que altera o dado precisa invalidar. Um esquecido e o cache mente até o TTL salvar.

### Versionamento de chave

Em vez de apagar, você **muda o nome** da chave: `produto:42:v7`. Quando o dado muda, a versão sobe e as chaves antigas simplesmente deixam de ser lidas (e morrem por TTL ou eviction). É ótimo para invalidar **grupos** (um número de versão por catálogo inteiro) e para assets estáticos (`app.3f9a1c.js`, o famoso *cache busting*).

```text
# Padrão de chave com versão do "namespace"
catalogo:v<versao-atual>:produto:42
# Para invalidar o catálogo todo: incrementa <versao-atual> e pronto
```

## Políticas de eviction

Memória é finita. Quando o cache enche, algo precisa **sair**. A política de *eviction* (despejo) decide o quê:

| Política | Remove | Brilha quando | Fraqueza |
| --- | --- | --- | --- |
| **LRU** (*Least Recently Used*) | O que foi usado há mais tempo | Acesso com localidade: o que foi lido agora tende a ser lido de novo | Uma varredura grande (*scan*) pode expulsar os itens quentes |
| **LFU** (*Least Frequently Used*) | O que foi menos usado no total | Há itens perenemente populares | Item antigo muito popular demora a sair mesmo sem uso atual |
| **FIFO** (*First In, First Out*) | O mais antigo a entrar | Simplicidade e previsibilidade | Ignora uso: pode expulsar o item mais quente |
| **TTL** | O que está mais perto de expirar (ou já expirou) | Dados com prazo natural | Não olha uso; sozinho pode não liberar espaço suficiente |

Cada ferramenta nomeia e implementa isso de um jeito (o Redis, por exemplo, tem políticas configuráveis como `allkeys-lru` e `volatile-ttl`; o Memcached usa LRU por padrão). Confira a nota da ferramenta e a documentação da **versão** que você usa.

:::tip Dimensione o cache
Cache pequeno demais vira uma roleta de eviction: itens saem antes de serem reaproveitados e a taxa de acerto despenca. Acompanhe o contador de evictions; se ele sobe muito, ou o cache é pequeno, ou você está guardando coisa que ninguém relê.
:::

## Problemas clássicos

### Cache stampede (thundering herd)

Uma chave quente **expira** e, no mesmo instante, centenas de requisições dão *miss* e correm juntas ao banco para recalcular a mesma coisa. O banco sente o tranco, às vezes cai.

Soluções:

- **Lock / *single-flight***: só uma requisição recalcula; as outras esperam ou recebem o valor antigo.
- **Refresh-ahead** ou renovação em segundo plano antes de expirar.
- **Servir o velho enquanto renova** (*stale-while-revalidate*).
- **Jitter** no TTL para espalhar expirações.

### Cache penetration

Requisições por chaves que **não existem** (um bot testando IDs aleatórios): nunca dão *hit*, sempre vão ao banco. O cache não protege nada.

Soluções:

- **Cachear o "não existe"** (*negative caching*) com TTL curto.
- **Filtro de Bloom** na frente, para descartar chaves impossíveis.
- Validar a entrada (ID fora do formato nem chega ao cache).

### Cache avalanche

Muitas chaves expiram **ao mesmo tempo** (carga em lote com o mesmo TTL) ou o cache inteiro cai. Todo o tráfego despenca no banco de uma vez.

Soluções:

- TTL com **variação aleatória**.
- Cache com **alta disponibilidade** (réplicas, cluster).
- *Rate limit* e **circuit breaker** para proteger o banco.
- Aquecimento (*warm-up*) do cache depois de um reinício.

### Dados obsoletos (stale)

O cache serve algo que já mudou no banco. Às vezes é aceitável (contador de curtidas), às vezes é bug grave (saldo, estoque, permissão).

Soluções:

- Defina **quanto de atraso o negócio tolera** e ajuste o TTL a isso.
- Invalidação por evento nos caminhos de escrita.
- Para dado crítico, **leia do banco** (veja "Cache NÃO é banco").

### Hot key

Uma única chave recebe tráfego desproporcional (o produto da promoção). Num cluster, o nó que a guarda vira gargalo mesmo com o resto ocioso.

Soluções:

- **Cache local (L1)** na frente do distribuído para essa chave.
- **Réplicas da chave** com sufixo (`produto:42#1`, `#2`...) lendo de uma aleatória.
- Detectar chaves quentes por monitoramento e tratá-las à parte.

## As opções do grupo, lado a lado

| Opção | Modelo | Quando brilha | Ponto fraco |
| --- | --- | --- | --- |
| **Redis** | Servidor em memória com estruturas ricas (strings, hashes, listas, conjuntos, *sorted sets*, streams), persistência opcional | Cache + contadores, filas leves, *rate limit*, sessões, ranking | Single-thread no caminho de comandos por instância; memória é o limite; licenciamento mudou ao longo dos anos (veja a nota) |
| **Memcached** | Servidor em memória, chave-valor simples, multi-thread | Cache puro, simples e muito rápido, escala horizontal no cliente | Sem estruturas, sem persistência, sem replicação nativa |
| **Valkey / KeyDB** | Forks compatíveis com o Redis (Valkey sob a Linux Foundation; KeyDB com foco em multi-thread) | Quem quer o modelo Redis com outra governança ou licença aberta | Ecossistema e recursos podem divergir do Redis; confira compatibilidade da sua versão |
| **Hazelcast** | Grid de dados em memória, distribuído, normalmente embarcado ou em cluster Java | Dados compartilhados entre JVMs, computação perto do dado, read/write-through | Mais pesado de operar; mais forte no mundo Java |
| **Cache na aplicação** | Estruturas dentro do próprio processo (Caffeine, `lru_cache`, etc.) | Latência mínima, zero rede, configuração e dados pequenos | Cada instância tem a sua cópia; invalidar entre instâncias é difícil; some no restart |
| **CDN / HTTP** | Cache em borda e no navegador guiado por cabeçalhos | Conteúdo estático e respostas públicas para muita gente | Conteúdo personalizado é difícil; invalidar globalmente leva tempo e às vezes custa |

Não existe "o melhor": são ferramentas de **camadas e problemas diferentes**. É normal um sistema usar CDN, cache local e Redis ao mesmo tempo.

## Tenho este problema, uso este cache

| Situação | Comece por | Por quê |
| --- | --- | --- |
| Site com muita imagem, CSS, JS e downloads | **CDN / cache HTTP** | Tira o tráfego pesado do seu servidor e aproxima do usuário |
| API pública com respostas iguais para todos | **CDN ou proxy (Varnish)** + `Cache-Control` | Resposta idêntica para muitos: ideal para a borda |
| Consulta cara ao banco, compartilhada por várias instâncias | **Redis** (ou Memcached) com cache-aside | Uma cópia comum, todas as instâncias aproveitam |
| Só preciso de cache simples, grande e barato, sem extras | **Memcached** | Menos recursos, menos coisas para dar errado |
| Sessões, contadores, *rate limit*, ranking, filas leves | **Redis** (ou Valkey/KeyDB) | Estruturas de dados e operações atômicas |
| Quero o modelo Redis mas com outra licença/governança | **Valkey** (ou KeyDB) | Compatível com o protocolo e os comandos |
| Aplicação Java com dados compartilhados e computação distribuída | **Hazelcast** | Grid embarcado, read/write-through e mapas distribuídos |
| Configuração, tabela de domínio, resultado barato e pequeno | **Cache na aplicação** | Sem rede, mais rápido que tudo |
| Item quente demais para o cluster aguentar | **Cache local (L1)** + distribuído (L2) | Alivia o nó gargalo |
| Dado crítico (saldo, estoque exato, permissão) | **Banco**, sem cache (ou cache com invalidação rigorosa) | Consistência vale mais que velocidade |

## Cache NÃO é banco

Cache é **descartável por definição**: ele pode ser esvaziado, reiniciado ou perder chaves por eviction a qualquer hora. O sistema precisa continuar correto (só mais lento) sem ele.

Não confie no cache quando:

- ele for a **única cópia** do dado (se sumir, perdeu para sempre);
- o dado exigir **consistência forte** ou transação (saldo, estoque, pagamento);
- você precisar de **consulta complexa**, junção ou relatório (isso é papel do banco);
- o requisito de **durabilidade** for rígido (mesmo com persistência opcional, não é o foco do cache);
- o *miss* em massa derrubaria o banco e você não tem proteção (stampede/avalanche).

:::danger Teste o "e se o cache sumir?"
Desligue o cache num ambiente de teste e veja o que acontece. Se a aplicação quebra em vez de só ficar lenta, o cache virou banco sem ninguém perceber. Isso é dívida técnica séria.
:::

Para escolher o **banco** de verdade (relacional, documento, chave-valor, colunar), veja a [visão geral e comparação de bancos de dados](../07-banco-de-dados/00-visao-geral-e-comparacao.md).

## Mapa da seção

- [Redis](./01-redis/01%20-%20Instalação%20Docker.md): o cache e "banco" em memória mais popular, com estruturas ricas.
- [Memcached](./02-memcached/01-guia-rapido.md): cache puro, simples e rápido.
- [Valkey e KeyDB](./03-valkey-e-keydb/01-guia-rapido.md): alternativas compatíveis com o Redis.
- [Hazelcast](./04-hazelcast/01-guia-rapido.md): grid de dados em memória, forte no mundo Java.
- [Cache em memória na aplicação](./05-cache-em-memoria-na-aplicacao/01-guia-rapido.md): cache dentro do próprio processo.
- [CDN e cache HTTP](./06-cdn-e-cache-http/01-guia-rapido.md): cache na borda e no navegador.
- [Bancos de dados: visão geral e comparação](../07-banco-de-dados/00-visao-geral-e-comparacao.md): para quando o dado precisa ser guardado de verdade.

## Referências

- [Caching Strategies and How to Choose the Right One (Redis)](https://redis.io/blog/why-your-caching-strategies-might-be-holding-you-back-and-how-to-fix-them/)
- [Caching Best Practices (AWS Well-Architected e Builders' Library)](https://aws.amazon.com/caching/best-practices/)
- [HTTP caching (MDN)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Caching)
- [RFC 9111: HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111)
- [Documentação do Redis](https://redis.io/docs/)
- [Documentação do Memcached](https://docs.memcached.org/)
- [Documentação do Valkey](https://valkey.io/documentation/)
- [Documentação do Hazelcast](https://docs.hazelcast.com/)
- [Caffeine (cache local para Java)](https://github.com/ben-manes/caffeine)
