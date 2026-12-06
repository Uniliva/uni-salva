---
title: "Redis como cache na aplicação"
description: "Cache-aside com Redis em Java/Spring Boot (@Cacheable, RedisCacheManager, TTL, JSON) e em Python, com prefixo de chaves, proteção contra stampede e invalidação."
sidebar_position: 9
tags: [redis, cache, spring-boot, java, python]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Como usar o Redis como cache de verdade dentro de uma aplicação: o padrão **cache-aside**, um exemplo completo em **Java/Spring Boot** (`@Cacheable` com `RedisCacheManager`, TTL por cache e serialização JSON) e um curto em **Python**, além de prefixo de chaves, proteção contra *cache stampede* e estratégias de **invalidação**. O padrão em si já foi apresentado em [tópicos avançados](./06%20-%20Topicos%20avancados.md); aqui o foco é o código de aplicação.
:::

## Cache-aside na prática

A aplicação manda no cache: o Redis não sabe nada do banco.

1. Lê do Redis. Achou (*hit*)? Devolve.
2. Não achou (*miss*)? Consulta o banco.
3. Grava o resultado no Redis **com TTL** e devolve.
4. Quando o dado muda, **apaga** a chave (não reescreve).

```mermaid
sequenceDiagram
    participant A as Aplicação
    participant R as Redis
    participant B as Banco
    A->>R: GET produto::10
    alt hit
        R-->>A: valor
    else miss
        R-->>A: nil
        A->>B: SELECT produto 10
        B-->>A: produto
        A->>R: SET produto::10 com TTL
    end
```

Lembre: o cache é um **acelerador**, nunca a fonte da verdade. Se o Redis cair, a aplicação deve continuar funcionando (mais lenta).

## Java com Spring Boot

### Dependências e conexão

Precisa do starter de cache e do starter do Redis.

```xml title="pom.xml (trecho)"
<dependencies>
  <dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-cache</artifactId>
  </dependency>
  <dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-data-redis</artifactId>
  </dependency>
  <dependency>
    <groupId>com.fasterxml.jackson.datatype</groupId>
    <artifactId>jackson-datatype-jsr310</artifactId>
  </dependency>
</dependencies>
```

```yaml title="application.yml"
spring:
  data:
    redis:
      host: localhost
      port: 6379
      password: ${REDIS_PASSWORD}    # vem de variável de ambiente, nunca no repositório
      timeout: 500ms                 # não deixe a requisição esperar o Redis para sempre
  cache:
    type: redis
```

:::note Nome da propriedade
Em versões antigas do Spring Boot o prefixo era `spring.redis.*`; nas atuais é `spring.data.redis.*`. Confira a versão do seu projeto.
:::

### Configurando o RedisCacheManager

Define o TTL padrão, TTLs específicos por cache, o **prefixo das chaves** e a serialização em **JSON** (legível no `redis-cli`, ao contrário da serialização binária do Java).

```java title="CacheConfig.java"
import java.time.Duration;
import java.util.Map;

import org.springframework.cache.annotation.EnableCaching;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.serializer.GenericJackson2JsonRedisSerializer;
import org.springframework.data.redis.serializer.RedisSerializationContext.SerializationPair;
import org.springframework.data.redis.serializer.StringRedisSerializer;

@Configuration
@EnableCaching // liga o processamento de @Cacheable, @CacheEvict e @CachePut
public class CacheConfig {

    @Bean
    public RedisCacheManager cacheManager(RedisConnectionFactory conexao) {
        // configuração base: TTL padrão, prefixo e serialização
        RedisCacheConfiguration base = RedisCacheConfiguration.defaultCacheConfig()
                .entryTtl(Duration.ofMinutes(10))              // TTL padrão: todo cache expira
                .prefixCacheNameWith("minha-app:v1:")           // prefixo por app/ambiente/versão
                .disableCachingNullValues()                     // não cacheia null por engano
                .serializeKeysWith(SerializationPair.fromSerializer(new StringRedisSerializer()))
                .serializeValuesWith(SerializationPair.fromSerializer(
                        new GenericJackson2JsonRedisSerializer())); // valores em JSON

        // TTLs diferentes por cache: dado que muda pouco vive mais
        Map<String, RedisCacheConfiguration> porCache = Map.of(
                "produtos", base.entryTtl(Duration.ofHours(1)),
                "sessoes", base.entryTtl(Duration.ofMinutes(30)));

        return RedisCacheManager.builder(conexao)
                .cacheDefaults(base)
                .withInitialCacheConfigurations(porCache)
                .build();
    }
}
```

Com isso, a chave do cache `produtos` com id 10 fica como `minha-app:v1:produtos::10`. O prefixo com **versão** (`v1`) é um truque útil: ao mudar o formato do objeto cacheado, suba para `v2` e o cache velho simplesmente deixa de ser lido (e expira sozinho).

### Usando as anotações

```java title="ProdutoService.java"
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.CachePut;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

@Service
public class ProdutoService {

    private final ProdutoRepository repositorio;

    public ProdutoService(ProdutoRepository repositorio) {
        this.repositorio = repositorio;
    }

    // miss: executa o método e guarda o retorno; hit: nem entra no método
    // sync = true: em um miss, só UMA thread carrega; as outras esperam (anti-stampede local)
    @Cacheable(cacheNames = "produtos", key = "#id", sync = true)
    public ProdutoDto buscar(Long id) {
        return repositorio.findById(id)
                .map(ProdutoDto::de)
                .orElseThrow(() -> new ProdutoNaoEncontrado(id));
    }

    // atualiza o banco e regrava o cache com o novo valor
    @CachePut(cacheNames = "produtos", key = "#dto.id()")
    public ProdutoDto atualizar(ProdutoDto dto) {
        return ProdutoDto.de(repositorio.save(dto.paraEntidade()));
    }

    // remove a chave: a próxima leitura recarrega do banco
    @CacheEvict(cacheNames = "produtos", key = "#id")
    public void remover(Long id) {
        repositorio.deleteById(id);
    }
}
```

Pontos de atenção:

- O DTO cacheado precisa ser serializável em JSON. Um `record` simples funciona bem; evite cachear entidades JPA com relacionamentos *lazy*.
- `sync = true` protege **dentro de uma instância da aplicação**. Com várias instâncias, cada uma pode recarregar uma vez; para proteção global veja a seção de stampede abaixo.
- `@Cacheable` só funciona quando o método é chamado **de fora** do bean (o Spring usa proxy). Chamar `this.buscar(...)` dentro da mesma classe ignora o cache.
- O Redis ser mais lento ou cair não deve derrubar a requisição: configure um `CacheErrorHandler` que apenas registre o erro e deixe o método ir ao banco.

```java title="CacheErrorHandler que ignora falhas do Redis"
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cache.Cache;
import org.springframework.cache.annotation.CachingConfigurer;
import org.springframework.cache.interceptor.CacheErrorHandler;
import org.springframework.context.annotation.Configuration;

@Configuration
public class CacheErrosConfig implements CachingConfigurer {

    private static final Logger log = LoggerFactory.getLogger(CacheErrosConfig.class);

    @Override
    public CacheErrorHandler errorHandler() {
        return new CacheErrorHandler() {
            @Override
            public void handleCacheGetError(RuntimeException e, Cache cache, Object key) {
                log.warn("Falha ao ler o cache {} chave {}: {}", cache.getName(), key, e.getMessage());
            }
            @Override
            public void handleCachePutError(RuntimeException e, Cache cache, Object key, Object value) {
                log.warn("Falha ao gravar no cache {}: {}", cache.getName(), e.getMessage());
            }
            @Override
            public void handleCacheEvictError(RuntimeException e, Cache cache, Object key) {
                log.warn("Falha ao invalidar o cache {}: {}", cache.getName(), e.getMessage());
            }
            @Override
            public void handleCacheClearError(RuntimeException e, Cache cache) {
                log.warn("Falha ao limpar o cache {}: {}", cache.getName(), e.getMessage());
            }
        };
    }
}
```

:::warning Falha silenciosa na invalidação
Ignorar erro em `@CacheEvict` deixa dado velho no cache até o TTL vencer. Por isso o **TTL é sua rede de segurança**: nunca dependa só da invalidação explícita.
:::

### Conferindo no redis-cli

```text title="ver o que o Spring gravou"
SCAN 0 MATCH "minha-app:v1:produtos*" COUNT 100
GET "minha-app:v1:produtos::10"
TTL "minha-app:v1:produtos::10"
```

Saída esperada (o JSON varia conforme o seu DTO; o TTL decresce):

```text
1) "0"
2) 1) "minha-app:v1:produtos::10"
"{\"@class\":\"com.exemplo.ProdutoDto\",\"id\":10,\"nome\":\"Teclado\"}"
(integer) 3587
```

O `@class` aparece porque o `GenericJackson2JsonRedisSerializer` guarda o tipo no JSON. Isso é cômodo, mas amarra o cache ao nome da classe: renomear ou mover o DTO invalida leituras (mais um motivo para versionar o prefixo, e confira as opções de serializador tipado na documentação do Spring Data Redis).

## Python

O mesmo padrão, manual, com `redis-py`, JSON, prefixo e TTL com jitter.

```python title="cache_aside.py"
import json
import random
import redis

r = redis.Redis(host="localhost", port=6379, password="<sua-senha>", decode_responses=True)

PREFIXO = "minha-app:v1:"      # app, versão do formato e (se quiser) ambiente

def chave(*partes):
    return PREFIXO + ":".join(str(p) for p in partes)

def buscar_produto(id_produto, db):
    k = chave("produto", id_produto)
    try:
        em_cache = r.get(k)
        if em_cache is not None:
            return json.loads(em_cache)             # hit
    except redis.RedisError:
        pass                                         # Redis fora do ar: segue para o banco

    produto = db.buscar_produto(id_produto)          # miss: consulta o banco
    if produto is not None:
        ttl = 3600 + random.randint(0, 300)          # jitter evita expirar tudo junto
        try:
            r.set(k, json.dumps(produto), ex=ttl)
        except redis.RedisError:
            pass
    return produto

def atualizar_produto(id_produto, dados, db):
    db.atualizar_produto(id_produto, dados)          # 1) grava no banco
    r.delete(chave("produto", id_produto))           # 2) invalida (apagar, não reescrever)
```

## Serialização JSON

| Opção | Vantagem | Cuidado |
| --- | --- | --- |
| JSON | Legível no `redis-cli`, funciona entre linguagens | Mais bytes que binário; datas e decimais exigem atenção |
| Serialização nativa Java | Zero configuração | Ilegível, amarrada à classe e ao Java; evite |
| Formatos binários (MessagePack, Protobuf) | Compacto e rápido | Exige schema/biblioteca nos dois lados; mais difícil de depurar |

Regras práticas:

- Guarde **DTOs enxutos**, não entidades inteiras com tudo pendurado.
- Datas em ISO-8601 e dinheiro como inteiro de centavos ou string decimal, para não perder precisão no JSON.
- Pense na **evolução do formato**: campo novo deve ser opcional, ou você sobe a versão do prefixo.
- Compactar (gzip) só vale para valores grandes; meça antes.

## Prefixo e desenho das chaves

Padrão sugerido, em linha com [Padrão de chaves](./03%20-%20Padrao%20de%20chaves.md):

```text
<app>:<ambiente>:<versao>:<tipo>:<id>
```

- **app e ambiente**: vários sistemas e ambientes podem dividir o mesmo Redis sem se pisar.
- **versão**: troca de formato sem precisar limpar nada.
- Chave **determinística**: tudo que muda o resultado entra na chave (idioma, tenant, filtros). Cache de lista paginada, por exemplo, precisa de página e filtro na chave.
- Cuidado com chave sem limite (um id ou texto de busca livre por usuário): enche a memória com chaves que ninguém reutiliza.
- Nada sensível (CPF, e-mail, token) **dentro do nome da chave**: aparece em logs e métricas.

## Proteção contra stampede

*Stampede* acontece quando uma chave quente expira e centenas de requisições vão ao banco ao mesmo tempo. Combine as defesas:

1. **TTL com jitter**: evita que muitas chaves expirem no mesmo instante (exemplo no código Python acima).
2. **Lock de recarga**: só uma requisição recarrega; as outras esperam um instante ou servem o valor antigo.
3. **`sync = true`** no Spring: resolve o caso dentro da mesma instância.
4. **Renovação antecipada**: recarregar um pouco antes de vencer, em background.

Lock de recarga distribuído usando `SET NX EX` (veja [Strings, hashes e TTL](./07%20-%20Strings,%20hashes%20e%20TTL.md)):

```python title="recarga com lock curto"
import time

def buscar_com_lock(id_produto, db):
    k = chave("produto", id_produto)
    for _ in range(5):                                   # tenta algumas vezes
        em_cache = r.get(k)
        if em_cache is not None:
            return json.loads(em_cache)

        # só quem criar o lock recarrega; o TTL de 10s evita lock eterno
        if r.set(chave("lock", "produto", id_produto), "1", nx=True, ex=10):
            try:
                produto = db.buscar_produto(id_produto)
                if produto is not None:
                    r.set(k, json.dumps(produto), ex=3600 + random.randint(0, 300))
                return produto
            finally:
                r.delete(chave("lock", "produto", id_produto))
        time.sleep(0.05)                                 # espera quem está recarregando

    return db.buscar_produto(id_produto)                 # desiste do cache e vai ao banco
```

Esse lock é uma otimização, não uma garantia de exclusão: se ele falhar, o pior caso é duas requisições recarregando, que é aceitável. (Para exclusão rígida veja os avisos de lock em [tópicos avançados](./06%20-%20Topicos%20avancados.md).)

:::tip Cache de "não existe"
Consultas repetidas a ids que não existem (ataque ou bug) passam direto pelo cache e martelam o banco. Se for um problema real, grave um valor marcador com TTL curto (30 a 60 segundos). No Spring o `disableCachingNullValues` impede isso por padrão, então decida conscientemente.
:::

## Invalidação

A frase famosa diz que invalidar cache é um dos problemas difíceis da computação. Em termos práticos, escolha por dado:

| Estratégia | Como | Quando |
| --- | --- | --- |
| **Só TTL** | Deixa expirar | Dado que tolera ficar velho por alguns minutos |
| **Apagar na escrita** | `@CacheEvict` / `DELETE` após gravar | Padrão para dado que o usuário espera ver atualizado |
| **Regravar na escrita** | `@CachePut` | Leitura imediata após escrita, com valor simples |
| **Por evento** | Evento (Pub/Sub, Stream, fila) avisa que mudou | Várias aplicações cacheando o mesmo dado |
| **Por versão** | Troca o prefixo/versão na chave | Mudança de formato ou invalidação em massa |

Boas regras:

- **Primeiro grava no banco, depois apaga o cache.** Na ordem inversa, uma leitura no meio recarrega o dado velho e ele fica no cache.
- Prefira **apagar** a reescrever: com escritas concorrentes, a reescrita pode gravar o valor mais antigo por último.
- Invalidar um conjunto (todas as páginas de uma lista): evite `KEYS`. Use `SCAN` com padrão e `UNLINK`, ou guarde as chaves de um grupo em um set para apagar depois, ou use versão no prefixo.
- Para invalidar entre instâncias com cache local (ex.: Caffeine na frente do Redis), publique a invalidação por Pub/Sub ([Pub-Sub e Streams](./08%20-%20Pub-Sub%20e%20Streams.md)).
- **Sempre** deixe um TTL, mesmo com invalidação por evento: eventos se perdem.

```shell title="invalidar em massa com SCAN e UNLINK (script de manutenção)"
# apaga as chaves de um padrão sem bloquear o servidor
redis-cli -a <sua-senha> --scan --pattern "minha-app:v1:produtos*" | xargs -r -L 100 redis-cli -a <sua-senha> UNLINK
```

## Dicas e armadilhas

:::tip Dicas
- Meça a **taxa de acerto** (`keyspace_hits` e `keyspace_misses` no `INFO stats`). Cache com taxa baixa só adiciona latência e complexidade.
- Defina `timeout` curto de conexão e leitura; cache lento é pior que sem cache.
- Teste a aplicação com o Redis desligado.
:::

:::warning Armadilhas
- Cachear dado por usuário ou permissão na mesma chave de dado público: vazamento entre usuários.
- Cachear resposta com `null` ou erro por um TTL longo.
- Chamar método `@Cacheable` de dentro da própria classe (o proxy não intercepta).
- Esquecer o TTL em algum cache: com `maxmemory` e `noeviction`, o Redis enche e passa a recusar escritas.
- Mudar o formato do DTO sem trocar a versão do prefixo: erros de desserialização em produção.
:::

## Referências

- [Spring Boot: caching](https://docs.spring.io/spring-boot/reference/io/caching.html)
- [Spring Framework: cache abstraction](https://docs.spring.io/spring-framework/reference/integration/cache.html)
- [Spring Data Redis](https://docs.spring.io/spring-data/redis/reference/)
- [redis-py](https://redis.readthedocs.io/en/stable/)
- [Padrões de cache e client-side caching (Redis)](https://redis.io/docs/latest/develop/clients/client-side-caching/)
