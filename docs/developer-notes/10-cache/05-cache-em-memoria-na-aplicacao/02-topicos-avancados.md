---
title: "Cache em memória na aplicação: tópicos avançados"
description: "Caffeine a fundo (Window TinyLFU, refresh, stats), Ehcache, coerência entre instâncias, cache em dois níveis L1 + Redis com pub/sub, e como tudo isso convive com autoscaling e pods efêmeros."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [cache, caffeine, spring-cache, redis, pub-sub, l1-l2, autoscaling, kubernetes, cloud, aws, azure, gcp]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Cache local é rápido porque é **privado**, e é problemático pelo mesmo motivo. Em produção a conversa gira em torno de três coisas: **configurar bem o Caffeine** (tamanho, expiração, refresh, métricas), **aceitar ou resolver a incoerência entre instâncias** (TTL curto, invalidação por mensagem, ou L1 + L2 com Redis) e **lidar com pods que nascem e morrem** (cache frio, aquecimento, memória do contêiner). Esta nota assume que você já leu o [guia rápido](./01-guia-rapido.md).
:::

## Dicas avançadas

### Caffeine por dentro: Window TinyLFU

O Caffeine decide **quem sai** quando o cache enche usando **Window TinyLFU**. Em vez de olhar só "o que foi usado há mais tempo" (LRU), ele:

- mantém uma pequena **janela** de entradas recém-chegadas (para dar chance a itens novos);
- usa um sketch compacto (*Count-Min Sketch*) para estimar a **frequência** de cada chave sem guardar um contador por item;
- só deixa um candidato entrar na área principal se ele for **mais frequente** que a vítima que seria despejada.

Na prática: uma varredura que lê 1 milhão de chaves uma vez só (*scan*) não expulsa os seus itens realmente quentes, coisa que um LRU puro faz. O desenho e os gráficos de eficiência estão na [wiki do Caffeine](https://github.com/ben-manes/caffeine/wiki/Efficiency).

### As quatro alavancas de política

```java title="CacheConfigAvancado.java"
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.LoadingCache;
import java.time.Duration;

public class CacheConfigAvancado {

    public LoadingCache<Long, Preco> criar(PrecoClient cliente) {
        return Caffeine.newBuilder()
                // Tamanho: por quantidade de entradas...
                .maximumSize(50_000)
                // ...ou por peso (use um OU outro, não os dois):
                // .maximumWeight(100_000_000).weigher((k, v) -> v.tamanhoEstimado())

                // Validade máxima: morre X depois da gravação (limita a idade do dado)
                .expireAfterWrite(Duration.ofMinutes(30))

                // Alternativa: morre se ninguém ler por X (mantém o quente vivo)
                // .expireAfterAccess(Duration.ofMinutes(10))

                // Recarrega em segundo plano se a entrada tiver mais de 5 min
                // e alguém pedi-la; enquanto recarrega, devolve o valor antigo
                .refreshAfterWrite(Duration.ofMinutes(5))

                // Liga as métricas (hit rate, tempo de carga, evictions)
                .recordStats()
                .build(cliente::buscarPreco); // função de carga: chave -> valor
    }
}
```

Como cada uma se comporta:

| Política | O que faz | Detalhe que pega gente |
| -------- | --------- | ---------------------- |
| `maximumSize` | limita o número de entradas | o despejo é **assíncrono**, o tamanho pode passar um pouco por instantes |
| `maximumWeight` + `weigher` | limita por "peso" (ex.: bytes estimados) | o peso é calculado na entrada; não pode ser negativo |
| `expireAfterWrite` | idade máxima desde a gravação | é o seu **teto de defasagem** do dado |
| `expireAfterAccess` | expira se ficar sem leitura | um item muito lido pode nunca expirar e ficar velho |
| `refreshAfterWrite` | recarrega **sem bloquear** quem lê | só funciona com `LoadingCache`/`AsyncLoadingCache`; dispara no **próximo acesso**, não por relógio |
| `expireAfter(Expiry)` | TTL **por entrada** (varia com o valor) | útil quando o dado carrega o próprio prazo, como um token |

:::tip refresh + expire: a dupla clássica
Use `refreshAfterWrite` **menor** que `expireAfterWrite` (ex.: refresh em 5 min, expiração em 30). O dado quente é renovado em segundo plano e quase ninguém paga a latência de recarga; se o backend cair, o valor antigo ainda serve até o teto de 30 min. É uma forma barata de resiliência (*stale-while-revalidate*).
:::

### Carga assíncrona e erros

`AsyncLoadingCache` devolve `CompletableFuture`, bom para carga não bloqueante (cliente HTTP reativo). Se a função de carga lançar exceção, **nada é guardado** e o erro chega para quem pediu. Se quiser tolerar falhas no `refresh`, a exceção no recarregamento é registrada e o valor antigo permanece.

```java title="cache assíncrono"
import com.github.benmanes.caffeine.cache.AsyncLoadingCache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.Duration;

AsyncLoadingCache<String, Perfil> cache = Caffeine.newBuilder()
        .maximumSize(10_000)
        .expireAfterWrite(Duration.ofMinutes(10))
        .buildAsync((chave, executor) -> clienteHttp.buscarPerfilAsync(chave));

// Devolve imediatamente um CompletableFuture; chamadas simultâneas
// para a mesma chave compartilham o mesmo future (sem stampede)
cache.get("<id-do-usuario>").thenAccept(p -> System.out.println(p));
```

### Métricas que importam

Ligue `recordStats()` e exporte para o seu monitoramento (Micrometer faz isso para caches do Spring). Olhe:

| Métrica | Leitura |
| ------- | ------- |
| *hit rate* | abaixo do esperado: chaves demais, TTL curto ou cache pequeno |
| *eviction count* subindo rápido | cache pequeno para o conjunto de trabalho (*working set*) |
| *load penalty* médio | custo de um miss; se é alto, vale o `refreshAfterWrite` |
| *load failure count* | o backend está falhando, e o cache pode estar mascarando ou repassando erro |

### Spring Cache: o que vale conhecer além do básico

```java title="ProdutoServiceAvancado.java"
import org.springframework.cache.annotation.CacheConfig;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.stereotype.Service;

@Service
@CacheConfig(cacheNames = "produtos") // nome padrão para todos os métodos da classe
public class ProdutoServiceAvancado {

    // condition: decide ANTES de executar se usa o cache
    // unless: decide DEPOIS, olhando o resultado (#result)
    @Cacheable(key = "#id", condition = "#id > 0", unless = "#result == null")
    public Produto buscar(Long id) { /* ... */ return null; }

    // sync = true: só uma thread carrega por chave (anti-stampede no nível do Spring)
    @Cacheable(key = "#sku", sync = true)
    public Produto buscarPorSku(String sku) { /* ... */ return null; }

    // allEntries: esvazia o cache inteiro (use com moderação)
    @CacheEvict(allEntries = true)
    public void recarregarCatalogo() { /* ... */ }

    // Agrupar várias operações num método só
    @Caching(evict = {
        @CacheEvict(key = "#p.id"),
        @CacheEvict(cacheNames = "produtosPorCategoria", key = "#p.categoria")
    })
    public void atualizar(Produto p) { /* ... */ }
}
```

Para ter **políticas diferentes por cache** (TTL de 1 min num, 1 hora em outro), registre cada um com seu próprio `Caffeine`:

```java title="CacheManager com políticas por cache"
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.Duration;
import java.util.List;
import org.springframework.cache.CacheManager;
import org.springframework.cache.caffeine.CaffeineCache;
import org.springframework.cache.support.SimpleCacheManager;
import org.springframework.context.annotation.Bean;

@Bean
public CacheManager cacheManager() {
    // Cada cache tem sua própria política de tamanho e validade
    CaffeineCache produtos = new CaffeineCache("produtos",
            Caffeine.newBuilder().maximumSize(10_000)
                    .expireAfterWrite(Duration.ofMinutes(30)).recordStats().build());

    CaffeineCache cotacoes = new CaffeineCache("cotacoes",
            Caffeine.newBuilder().maximumSize(500)
                    .expireAfterWrite(Duration.ofSeconds(30)).recordStats().build());

    SimpleCacheManager manager = new SimpleCacheManager();
    manager.setCaches(List.of(produtos, cotacoes));
    return manager;
}
```

Pelo `application.yml` dá para fazer o básico sem código; confira as chaves exatas na documentação da sua versão do Spring Boot (`spring.cache.type` e `spring.cache.caffeine.spec`).

```yaml title="application.yml (trecho)"
spring:
  cache:
    type: caffeine
    cache-names: produtos,clientes   # caches pré-declarados
    caffeine:
      # Mesma política para todos os caches declarados acima
      spec: maximumSize=10000,expireAfterWrite=10m
```

:::warning Limites do Spring Cache
- Proxy: chamada interna (`this.metodo()`) ignora o cache; método `private` ou `final` idem.
- A chave padrão usa os parâmetros; com vários parâmetros, declare a `key` explicitamente para não ter colisão ou chave gigante.
- Anotações não dão acesso a `refreshAfterWrite` por si só: ele só vale quando o cache é um `LoadingCache` (use `CaffeineCacheManager.setCacheLoader(...)`) ou quando você monta o cache na mão.
:::

### Guava Cache e Ehcache em poucas linhas

- **Guava Cache** (`CacheBuilder.newBuilder().maximumSize(...).expireAfterWrite(...)`): é a API que inspirou o Caffeine. A migração costuma ser trocar o pacote e o builder; o Caffeine ainda traz um adaptador (módulo `guava`) para migração gradual. Em projeto novo, não há motivo para escolher Guava Cache.
- **Ehcache 3**: configurado por XML ou código, implementa **JCache (JSR-107)**, e pode combinar camadas de armazenamento (heap, *off-heap* e disco). Faz sentido quando você precisa guardar mais do que cabe no heap sem GC pesado, ou já usa Hibernate com cache de segundo nível. Para o caso comum de "um mapa rápido no heap", o Caffeine é mais simples e, em geral, mais eficiente.

:::note Como escolher
Heap apenas, melhor taxa de acerto, API simples: **Caffeine**. Precisa de off-heap/disco ou de JCache padronizado: **Ehcache**. Cache compartilhado entre instâncias: nem um nem outro, veja a seção abaixo.
:::

## O problema de coerência entre instâncias

Com uma única instância tudo é simples. Com várias, cada uma tem o seu mapa:

```mermaid
sequenceDiagram
    participant U as Usuário
    participant A as Instância A
    participant B as Instância B
    participant DB as Banco

    U->>A: GET /produto/1
    A->>DB: busca
    A-->>A: guarda no cache local (preço 10)
    U->>B: GET /produto/1
    B->>DB: busca
    B-->>B: guarda no cache local (preço 10)
    U->>A: PUT /produto/1 (preço 12)
    A->>DB: grava (preço 12)
    A-->>A: invalida o cache local
    U->>B: GET /produto/1
    B-->>U: devolve preço 10 (velho!)
```

A instância B continua servindo o dado antigo até o TTL vencer. Cinco jeitos de lidar com isso, do mais simples ao mais robusto:

| Estratégia | Como funciona | Quando serve |
| ---------- | ------------- | ------------ |
| **Aceitar a defasagem com TTL curto** | `expireAfterWrite` de segundos ou poucos minutos | dado que tolera atraso (catálogo, config) |
| **Roteamento por chave / sticky** | o balanceador manda a mesma chave sempre à mesma instância | funciona até a instância cair ou o *scale* mudar; frágil |
| **Invalidação por mensagem** | quem altera publica "chave X mudou" e todas as instâncias removem do L1 | quando precisa de frescor melhor que o TTL |
| **Versão na chave** | a chave inclui um número de versão (`produto:1:v7`) lido de uma fonte rápida | quando dá para consultar a versão barato |
| **Sem cache local** | usa só cache distribuído (Redis) | quando coerência vale mais que latência |

:::warning Coerência forte não existe de graça
Mesmo com invalidação por mensagem há uma **janela** (milissegundos, normalmente) entre o `UPDATE` no banco e a invalidação chegar em todos. Se uma regra de negócio não tolera nem essa janela, o dado **não deve** ficar em cache local.
:::

## Cache em dois níveis: L1 local + L2 Redis

A ideia: o **L1** (Caffeine, no heap) responde em nanossegundos; se falhar, o **L2** (Redis, compartilhado) responde em milissegundos de rede; se falhar também, vai ao banco. O L2 garante que todas as instâncias vejam a mesma coisa; o L1 tira a carga de rede do Redis.

```mermaid
flowchart TD
    R[Requisição] --> L1{L1 Caffeine}
    L1 -->|acerto| OK[Resposta]
    L1 -->|miss| L2{L2 Redis}
    L2 -->|acerto| P1[Preenche L1] --> OK
    L2 -->|miss| DB[(Banco)]
    DB --> P2[Preenche L2 e L1] --> OK
```

### Invalidação com pub/sub

Ao alterar um dado: grava no banco, remove do L2 e **publica uma mensagem** num canal do Redis. Todas as instâncias assinam o canal e removem a chave do **seu** L1.

```mermaid
sequenceDiagram
    participant A as Instância A
    participant R as Redis
    participant B as Instância B
    participant C as Instância C

    A->>R: DEL produto:1 (L2)
    A->>R: PUBLISH cache-invalidacao produto:1
    R-->>A: mensagem
    R-->>B: mensagem
    R-->>C: mensagem
    A-->>A: remove do L1
    B-->>B: remove do L1
    C-->>C: remove do L1
```

Exemplo enxuto com Spring Data Redis. O publicador manda o nome do cache e a chave; o ouvinte, em cada instância, invalida o L1.

```java title="InvalidadorDeCache.java"
import com.github.benmanes.caffeine.cache.Cache;
import java.nio.charset.StandardCharsets;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

@Component
public class InvalidadorDeCache implements MessageListener {

    public static final String CANAL = "cache-invalidacao";

    private final StringRedisTemplate redis;
    private final Cache<String, Object> l1; // o Caffeine local
    // Identifica ESTA instância, para ignorar o eco da própria mensagem
    private final String idInstancia = java.util.UUID.randomUUID().toString();

    public InvalidadorDeCache(StringRedisTemplate redis, Cache<String, Object> l1) {
        this.redis = redis;
        this.l1 = l1;
    }

    // Chamado por quem alterou o dado, depois de gravar no banco
    public void invalidar(String chave) {
        redis.delete(chave);                           // L2
        l1.invalidate(chave);                          // L1 local
        redis.convertAndSend(CANAL, idInstancia + "|" + chave); // avisa as outras
    }

    // Chamado em TODAS as instâncias quando chega uma mensagem do canal
    @Override
    public void onMessage(Message mensagem, byte[] padrao) {
        String corpo = new String(mensagem.getBody(), StandardCharsets.UTF_8);
        String[] partes = corpo.split("\\|", 2);
        if (!partes[0].equals(idInstancia)) {  // ignora a própria mensagem
            l1.invalidate(partes[1]);
        }
    }
}
```

```java title="RedisPubSubConfig.java"
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;

@Configuration
public class RedisPubSubConfig {

    @Bean
    public RedisMessageListenerContainer container(RedisConnectionFactory fabrica,
                                                   InvalidadorDeCache invalidador) {
        // Registra o ouvinte no canal de invalidação
        RedisMessageListenerContainer c = new RedisMessageListenerContainer();
        c.setConnectionFactory(fabrica);
        c.addMessageListener(invalidador, new ChannelTopic(InvalidadorDeCache.CANAL));
        return c;
    }
}
```

:::warning Pub/sub do Redis é "no máximo uma vez"
O `PUBLISH` clássico **não guarda** a mensagem: quem estiver desconectado naquele instante (reconexão, pod subindo) **perde** a invalidação. Por isso:

1. **Sempre mantenha um TTL no L1** como rede de segurança (a defasagem fica limitada ao TTL, mesmo com mensagem perdida).
2. Considere limpar o L1 inteiro quando a conexão com o Redis for restabelecida.
3. Se precisar de entrega garantida, avalie Redis Streams, Kafka ou outro broker; é mais peça no sistema.
:::

### Bibliotecas prontas

Dá para não escrever isso do zero. Algumas opções (avalie manutenção e compatibilidade com a sua versão antes de adotar):

- **Redisson** oferece mapas com cache local (*local cache*) sincronizado por invalidação.
- **Spring Data Redis** com cliente **Lettuce** suporta *client-side caching* do próprio Redis (rastreamento de chaves pelo servidor, protocolo RESP3) em versões recentes; veja a documentação do cliente.
- **JetCache**, **Spring Cache com `CompositeCacheManager`** ou bibliotecas de cache multinível da comunidade.

A ideia do **client-side caching nativo do Redis** merece destaque: o servidor lembra quais chaves cada cliente leu e **avisa quando mudam**, sem você montar o canal de pub/sub. Verifique o suporte no Redis, no cliente e no serviço gerenciado que você usa.

### Cuidados com L1 + L2

- **Ordem na escrita**: grave no banco **primeiro**, depois invalide. Invalidar antes abre uma corrida em que um leitor recarrega o valor velho logo em seguida.
- **TTL do L1 menor que o do L2**: o L1 deve expirar primeiro, senão ele "ressuscita" valores do L2 já velhos.
- **Serialização**: o L2 guarda bytes; escolha um formato estável entre versões (JSON, Protobuf) e pense no que acontece num deploy com classe alterada.
- **Cache de dado diferente por tenant/usuário**: coloque o identificador na chave, para não vazar dado entre contas.
- **Falha do Redis**: o sistema deve **degradar** (cair no banco ou usar só L1 com TTL curto), e não parar.

## Usando na cloud

Cache local é código na sua aplicação: **não existe "serviço gerenciado de Caffeine"**. O que você gerencia na cloud é o ambiente em que a aplicação roda (e o L2, quando houver). Portanto o tema aqui é como o cache convive com **autoscaling e pods efêmeros**.

### Pods efêmeros: o cache nasce e morre com a instância

No Kubernetes, ECS, App Service, Cloud Run ou Lambda, instâncias são criadas e destruídas o tempo todo (deploy, *scale out/in*, falha, *spot*). Para o cache local isso significa:

| Evento | Efeito no L1 | O que fazer |
| ------ | ------------ | ----------- |
| Pod novo (scale out, deploy) | **cache frio**: todas as primeiras requisições vão ao backend | aquecimento (*warm-up*) e `readinessProbe` que só libera tráfego depois |
| Pod encerrado (scale in) | perde o cache, sem problema, desde que ele seja só cópia | não guarde nada que só exista no L1 |
| Deploy rolling com muitas réplicas | várias frias ao mesmo tempo, risco de **avalanche no banco** | subir em lotes pequenos, ou aquecer antes de entrar no balanceador |
| Scale out por pico | as novas instâncias sofrem exatamente quando a carga é maior | L2 compartilhado absorve; L1 com `refreshAfterWrite` |
| Função serverless (Lambda, Cloud Functions, Azure Functions) | cache vive só enquanto o ambiente de execução for reaproveitado | trate como bônus, nunca como garantia |

### Aquecimento (warm-up)

Antes de o pod ficar `Ready`, carregue o que é sabidamente quente.

```java title="aquecimento na subida"
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

@Component
public class AquecedorDeCache {

    private final ProdutoService produtos;

    public AquecedorDeCache(ProdutoService produtos) {
        this.produtos = produtos;
    }

    // Roda quando a aplicação terminou de subir
    @EventListener(ApplicationReadyEvent.class)
    public void aquecer() {
        // Carrega os itens mais acessados (a lista pode vir de uma consulta
        // de "top N" ou de um arquivo de configuração)
        produtos.listarIdsMaisAcessados(500).forEach(produtos::buscar);
    }
}
```

```yaml title="deployment.yaml (trecho): só recebe tráfego quando estiver pronto"
# A aplicação só fica "pronta" depois do aquecimento
readinessProbe:
  httpGet:
    path: /actuator/health/readiness
    port: 8080
  initialDelaySeconds: <segundos>
  periodSeconds: 5
```

:::tip Aquecimento com limite de tempo
Não deixe o aquecimento travar a subida: ponha um teto de tempo e um limite de itens. Um pod que nunca fica pronto por causa do aquecimento é pior que um pod com cache frio.
:::

### Memória do contêiner e do heap

O L1 vive no heap, e o heap vive dentro do limite de memória do contêiner. Duas consequências diretas:

- Dimensione `maximumSize`/`maximumWeight` para caber **com folga** no heap, considerando o resto da aplicação. Cache que cresce até o limite é um `OutOfMemoryError` ou um `OOMKilled` esperando para acontecer.
- A JVM em contêiner usa por padrão uma **fração** da memória do limite (configurável com `-XX:MaxRAMPercentage`). Confira o comportamento na documentação da sua versão do JDK, e meça com as métricas de heap.

```yaml title="deployment.yaml (trecho): memória explícita"
resources:
  requests:
    memory: "<memoria-pedida>"
  limits:
    memory: "<memoria-limite>"   # o heap precisa caber aqui, com folga
env:
  - name: JAVA_TOOL_OPTIONS
    value: "-XX:MaxRAMPercentage=<percentual>"   # quanto da RAM do contêiner o heap pode usar
```

### Autoscaling e a taxa de acerto

Escalar horizontalmente **dilui** o L1: com N instâncias, cada chave quente é carregada N vezes (uma por instância) e cada instância vê só uma fatia do tráfego, então a taxa de acerto do L1 tende a cair com mais réplicas. Consequências:

- **Dimensione o backend para o pior caso** (todas as instâncias frias), não para o caso médio.
- **Escalar pela métrica errada**: se você escala por CPU e o cache frio gera CPU alta de desserialização/carga, o autoscaler pode sobre-escalar e piorar o problema (mais pods frios).
- **Evite *thundering herd***: com `get(chave, funcao)` só uma thread por instância carrega, mas N instâncias ainda disparam N cargas. Um L2 na frente ou o `refreshAfterWrite` suaviza.
- Use **TTL com um pouco de variação aleatória** (jitter) quando possível, para as chaves não expirarem todas ao mesmo tempo em todas as instâncias.

### Serviços gerenciados relevantes (para o L2 e o ambiente)

| Nuvem | Para o L2 (cache distribuído) | Onde a aplicação roda |
| ----- | ----------------------------- | --------------------- |
| **AWS** | Amazon ElastiCache (Redis OSS ou Valkey, Memcached), MemoryDB | ECS/Fargate, EKS, Lambda, Elastic Beanstalk |
| **Azure** | Azure Cache for Redis (verifique a oferta atual, o portfólio está evoluindo) | AKS, App Service, Container Apps, Functions |
| **GCP** | Memorystore (Redis, Valkey, Memcached) | GKE, Cloud Run, App Engine, Cloud Functions |

O pub/sub de invalidação pode usar o próprio Redis do L2, ou um serviço de mensageria (SNS/SQS, Event Grid/Service Bus, Pub/Sub do GCP) se você quiser entrega mais forte. Cheque o suporte a pub/sub e a `CLIENT TRACKING` no nível de serviço que você contratar, porque variam por oferta e por versão.

### Gerenciado vs self-hosted (para o L2)

| Aspecto | Gerenciado | Self-hosted |
| ------- | ---------- | ----------- |
| Alta disponibilidade | réplicas e *failover* automáticos (confira SLA e topologia) | você monta (Sentinel, Cluster) e opera |
| Patches e versões | a cargo do provedor, com janelas | você controla, e você responde por eles |
| Rede e segurança | VPC/VNet privada, TLS, controle de acesso do provedor | você configura tudo |
| Custo | paga por nó/hora e tráfego; **verifique a calculadora do provedor** | paga infra + tempo da equipe |
| Controle fino | parâmetros limitados pelo serviço | total |

### Alta disponibilidade e custos

- **L1 ajuda na HA**: se o Redis ficar indisponível por alguns segundos, o L1 continua respondendo o que já tem. Mas só enquanto não expira: dimensione o TTL pensando nisso.
- **Cada instância paga memória duplicada**: cache local grande × muitas réplicas é custo de RAM multiplicado. Compare com um L2 único maior.
- **Tráfego entre zonas** de disponibilidade pode ser cobrado; um L1 que evita idas ao Redis também reduz esse custo. Verifique a tabela de preços do provedor em vez de assumir.
- **Aquecimento e cache frio custam banco**: um banco provisionado por IOPS ou por capacidade sente os deploys. Meça.

### Lock-in

O cache local em si **não tem lock-in**: Caffeine é uma biblioteca, funciona em qualquer lugar. O lock-in aparece em volta: protocolo e recursos do serviço de Redis gerenciado (módulos e comandos específicos), ferramentas de mensageria proprietárias para a invalidação e integração com o monitoramento do provedor. Manter-se no protocolo Redis padrão e atrás da abstração do Spring Cache (`CacheManager`) deixa a troca barata.

## Boas práticas

Checklist para colocar cache local em produção:

- [ ] Medi que a leitura é **lenta e repetida** antes de criar o cache (e tenho o número de antes/depois).
- [ ] Todo cache tem `maximumSize` ou `maximumWeight` **e** expiração.
- [ ] Sei o **teto de defasagem** que o negócio aceita e o TTL respeita isso.
- [ ] `recordStats()` ligado e as métricas (hit rate, evictions, load time) estão num painel com alerta.
- [ ] Os valores guardados são **imutáveis** (ou copiados ao devolver).
- [ ] Chaves têm `equals`/`hashCode` corretos e incluem tenant/usuário quando o dado é por contexto.
- [ ] Há estratégia de invalidação para escrita (`@CacheEvict`/`@CachePut` ou mensagem) **e** TTL como rede de segurança.
- [ ] Gravo no banco **antes** de invalidar o cache.
- [ ] Para várias instâncias: decidi entre TTL curto, invalidação por mensagem ou L1 + L2, e documentei.
- [ ] O limite de cache cabe no heap com folga dentro do limite de memória do contêiner.
- [ ] Aquecimento limitado em tempo e `readinessProbe` configurada.
- [ ] Testei a aplicação com **cache frio** e com o Redis fora do ar.
- [ ] Dado sensível não fica em cache sem necessidade.
- [ ] Testes de integração limpam os caches entre cenários.

## Armadilhas clássicas em produção

:::danger Cache de dado que não podia estar velho
Preço, saldo, permissão. O cache local deixou um usuário ver ou fazer algo que já não podia. Dados de autorização e valores financeiros pedem frescor garantido: ou sem cache local, ou com invalidação testada e TTL de segundos.
:::

- **Esquecer a expiração**: o cache cresce até o limite (ou sem limite!) e o dado nunca é atualizado.
- **Autoinvocação no Spring**: `@Cacheable` chamado de dentro da mesma classe não cacheia. Parece que funciona, só que o banco continua apanhando.
- **Cachear `null`/ausência sem querer**: um "não encontrado" fica preso até o TTL e o recurso recém-criado "não existe" por minutos. Use `unless = "#result == null"` ou um TTL curto para ausência.
- **Mutar o objeto retornado**: alguém altera o objeto vindo do cache e a alteração vira "verdade" para todo mundo, sem passar pelo banco.
- **Stampede no miss**: milhares de requisições para a mesma chave expirada derrubam o banco. Use `get(chave, funcao)`, `LoadingCache`, `sync = true` ou `refreshAfterWrite`.
- **Todas as chaves expirando juntas**: carga em lote com TTL idêntico gera uma "onda" de misses. Adicione jitter.
- **Chave que explode**: usar um objeto grande ou uma lista como chave aumenta uso de memória e custo de `hashCode`. Use ids.
- **Cache de resultado dependente de usuário sem o usuário na chave**: vazamento de dados entre contas, clássico e grave.
- **Invalidar antes de gravar**: a corrida recarrega o valor antigo e o cache fica errado por um TTL inteiro.
- **Pub/sub de invalidação sem TTL de reserva**: uma mensagem perdida deixa dado velho para sempre.
- **Dimensionar pelo heap de desenvolvimento**: em produção, com poucas réplicas e muito tráfego, o cache estoura o contêiner (`OOMKilled`).
- **Estatísticas desligadas**: sem `recordStats()` você descobre que o cache não serve para nada só na fatura do banco.
- **Testar só com cache quente**: o primeiro deploy sob carga real mostra a avalanche que ninguém previu.
- **`lru_cache` em Python em método de instância**: segura o objeto na memória (vazamento) e, em servidor com vários processos (gunicorn, uvicorn com workers), cada processo tem o seu cache, ou seja, a mesma questão de coerência, só que dentro de uma mesma máquina.

## Referências

- [Caffeine: wiki (design, eficiência, refresh, estatísticas)](https://github.com/ben-manes/caffeine/wiki)
- [Artigo do TinyLFU (arXiv)](https://arxiv.org/abs/1512.00727)
- [Spring Framework: abstração de cache](https://docs.spring.io/spring-framework/reference/integration/cache.html)
- [Spring Boot: suporte a cache e Caffeine](https://docs.spring.io/spring-boot/reference/io/caching.html)
- [Spring Data Redis: mensageria (pub/sub)](https://docs.spring.io/spring-data/redis/reference/redis/pubsub.html)
- [Redis: client-side caching](https://redis.io/docs/latest/develop/clients/client-side-caching/)
- [Redisson](https://github.com/redisson/redisson)
- [Ehcache 3](https://www.ehcache.org/documentation/)
- [Guava Cache (wiki)](https://github.com/google/guava/wiki/CachesExplained)
- [Amazon ElastiCache](https://aws.amazon.com/elasticache/)
- [Azure Cache for Redis](https://learn.microsoft.com/azure/azure-cache-for-redis/)
- [Google Cloud Memorystore](https://cloud.google.com/memorystore)
- [Kubernetes: probes de liveness, readiness e startup](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/)
- Nota relacionada: [Guia rápido de cache em memória na aplicação](./01-guia-rapido.md)
