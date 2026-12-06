---
title: "Cache em memória na aplicação"
description: "Guia rápido do cache local (in-process): Caffeine, Spring Cache, Guava, Ehcache e lru_cache. Como começar, primeiros usos, prós, contras e quando (não) usar."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [cache, caffeine, spring-cache, java, guava, ehcache, in-process, performance]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
**Cache em memória na aplicação** (local, *in-process*) é um mapa inteligente que vive **dentro do heap da sua própria aplicação**: sem rede, sem serialização, acesso em nanossegundos. Em Java, a escolha padrão hoje é o **Caffeine**, e o jeito mais confortável de usá-lo é pelo **Spring Cache** (`@Cacheable`). O preço: cada instância tem o *seu* cache, então ele pode ficar desatualizado em relação às outras. Isso é o assunto principal dos [tópicos avançados](./02-topicos-avancados.md).
:::

## Em uma frase

Pense num **post-it colado no seu monitor**: você não vai até o arquivo (banco/API) toda vez que precisa do ramal do Fulano, olha o post-it. É instantâneo, mas é **só seu**: se o ramal mudar e seu colega tiver outro post-it, cada um fica com uma versão.

```mermaid
flowchart LR
    A[Requisição] --> B{Está no cache local?}
    B -->|sim| C[Devolve do heap]
    B -->|não| D[Busca no banco ou API]
    D --> E[Guarda no cache]
    E --> C
```

:::note Quem é quem
- **Caffeine**: biblioteca Java de cache, sucessora do Guava Cache. É o que o Spring Boot usa por baixo quando você pede um cache local.
- **Guava Cache**: o antecessor (do Google Guava). Funciona, mas está em modo manutenção; em projeto novo, vá de Caffeine.
- **Ehcache**: cache maduro, com opção de guardar em disco e fora do heap; popular em apps Hibernate e Jakarta EE.
- **Redis, Memcached, Hazelcast**: caches **externos/distribuídos**, outro assunto (veja as outras notas desta pasta).
:::

## Como começar

Aqui não tem servidor para subir: o cache é uma **dependência** no seu projeto. Os exemplos abaixo usam Caffeine, direto e via Spring.

### Dependência (Gradle ou Maven)

Escolha o seu build. Troque `<versao>` pela mais recente compatível com o seu Java (Caffeine 3.x pede Java 11 ou mais; a linha 2.x serve para Java 8). Confira em [Maven Central](https://central.sonatype.com/artifact/com.github.ben-manes.caffeine/caffeine).

```groovy title="build.gradle (Caffeine puro)"
dependencies {
    // Biblioteca de cache local
    implementation 'com.github.ben-manes.caffeine:caffeine:<versao>'
}
```

```xml title="pom.xml (Caffeine puro)"
<dependency>
  <groupId>com.github.ben-manes.caffeine</groupId>
  <artifactId>caffeine</artifactId>
  <version><versao></version>
</dependency>
```

Com Spring Boot, você precisa do starter de cache mais o Caffeine (o Boot gerencia a versão do Caffeine para você).

```groovy title="build.gradle (Spring Boot)"
dependencies {
    // Abstração @Cacheable, @CacheEvict etc.
    implementation 'org.springframework.boot:spring-boot-starter-cache'
    // Implementação local que o Spring vai detectar sozinho
    implementation 'com.github.ben-manes.caffeine:caffeine'
}
```

### Caffeine direto no código

Um cache de produtos com tamanho máximo, validade e estatísticas. O `get(chave, funcao)` é o coração: se não tem, calcula, guarda e devolve, **e só uma thread calcula** para a mesma chave (as outras esperam).

```java title="CacheDeProdutos.java"
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.Duration;

public class CacheDeProdutos {

    // Cache com limite de tamanho e expiração; sem limite você tem vazamento de memória
    private final Cache<Long, Produto> cache = Caffeine.newBuilder()
            .maximumSize(10_000)                       // no máximo 10 mil entradas
            .expireAfterWrite(Duration.ofMinutes(10))  // some 10 min depois de gravada
            .recordStats()                             // liga hit rate, evictions etc.
            .build();

    private final ProdutoRepository repo;

    public CacheDeProdutos(ProdutoRepository repo) {
        this.repo = repo;
    }

    public Produto buscar(Long id) {
        // Se não estiver no cache, chama o banco UMA vez e guarda o resultado
        return cache.get(id, repo::buscarPorId);
    }

    public void atualizar(Produto p) {
        repo.salvar(p);
        cache.invalidate(p.getId()); // evita servir dado velho depois do update
    }
}
```

### Spring Cache em três passos

1. Ligue o cache com `@EnableCaching`.
2. Configure o Caffeine (por propriedade ou por `CacheManager`).
3. Anote os métodos.

```java title="CacheConfig.java"
import com.github.benmanes.caffeine.cache.Caffeine;
import java.time.Duration;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.caffeine.CaffeineCacheManager;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableCaching // liga o processamento de @Cacheable e cia
public class CacheConfig {

    @Bean
    public CacheManager cacheManager() {
        // Todos os caches criados por este manager seguem esta política
        CaffeineCacheManager manager = new CaffeineCacheManager("produtos", "clientes");
        manager.setCaffeine(Caffeine.newBuilder()
                .maximumSize(10_000)
                .expireAfterWrite(Duration.ofMinutes(10))
                .recordStats());
        return manager;
    }
}
```

```java title="ProdutoService.java"
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.CachePut;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

@Service
public class ProdutoService {

    private final ProdutoRepository repo;

    public ProdutoService(ProdutoRepository repo) {
        this.repo = repo;
    }

    // Na 1ª chamada executa o método e guarda; nas próximas devolve do cache
    @Cacheable(cacheNames = "produtos", key = "#id")
    public Produto buscar(Long id) {
        return repo.buscarPorId(id);
    }

    // Executa SEMPRE e atualiza o cache com o retorno (bom para update)
    @CachePut(cacheNames = "produtos", key = "#p.id")
    public Produto atualizar(Produto p) {
        return repo.salvar(p);
    }

    // Remove a entrada do cache depois de apagar
    @CacheEvict(cacheNames = "produtos", key = "#id")
    public void remover(Long id) {
        repo.apagar(id);
    }
}
```

:::warning A pegadinha número 1 do Spring Cache
`@Cacheable` funciona por **proxy**. Chamar o método anotado de **dentro da mesma classe** (`this.buscar(...)`) não passa pelo proxy e o cache é ignorado em silêncio. Chame de outro bean.
:::

### Em Python e Node (bem curto)

Python tem cache local de função na biblioteca padrão: `functools.lru_cache` (LRU com tamanho máximo) e `functools.cache` (sem limite).

```python title="cache_python.py"
from functools import lru_cache

# Guarda até 1000 resultados distintos; os menos usados saem primeiro
@lru_cache(maxsize=1000)
def buscar_cep(cep: str) -> dict:
    # Aqui iria a chamada lenta (HTTP, banco...)
    return {"cep": cep}

buscar_cep("<cep>")
print(buscar_cep.cache_info())   # hits, misses, tamanho atual
buscar_cep.cache_clear()          # limpa tudo (não existe remover uma chave só)
```

Em Node, o jeito comum é uma lib como `lru-cache` (ou um `Map` com cuidado). Exemplo com `lru-cache`, que aceita limite e TTL:

```javascript title="cache_node.js"
import { LRUCache } from "lru-cache";

// Até 500 itens, cada um vale 1 minuto (ttl em milissegundos)
const cache = new LRUCache({ max: 500, ttl: 60_000 });

async function buscarUsuario(id) {
  const guardado = cache.get(id);
  if (guardado) return guardado;          // acerto

  const usuario = await carregarDoBanco(id); // erro de cache: vai à fonte
  cache.set(id, usuario);
  return usuario;
}
```

:::note lru_cache e métodos
`lru_cache` em método de instância guarda uma referência ao `self`, e o objeto nunca é coletado enquanto estiver no cache. Prefira função de módulo ou um cache por instância.
:::

## Primeiros comandos

Em cache local não existe CLI; o equivalente são as **operações da API** e a **leitura de estatísticas**.

| Operação (Caffeine) | O que faz |
| ------------------- | --------- |
| `cache.getIfPresent(k)` | devolve o valor ou `null`, sem calcular |
| `cache.get(k, fn)` | devolve; se não tiver, calcula com `fn`, guarda e devolve |
| `cache.put(k, v)` | grava (sobrescreve) |
| `cache.invalidate(k)` | remove uma chave |
| `cache.invalidateAll()` | limpa tudo |
| `cache.asMap()` | visão do cache como `ConcurrentMap` |
| `cache.stats()` | estatísticas (precisa de `recordStats()`) |
| `cache.cleanUp()` | força a manutenção pendente (útil em teste) |

Olhando a saúde do cache:

```java title="lendo as estatísticas"
CacheStats s = cache.stats();
// hitRate: fração de acertos. Se for baixa, o cache está atrapalhando mais que ajudando
System.out.println("hit rate     = " + s.hitRate());
System.out.println("evictions    = " + s.evictionCount());
System.out.println("load médio ns = " + s.averageLoadPenalty());
```

No Spring Boot com Actuator e Micrometer, as mesmas estatísticas viram métricas (`cache.gets`, `cache.puts`, `cache.evictions`). Verifique os nomes exatos no endpoint `/actuator/metrics` da sua versão.

## Vantagens

- **Latência mínima**: é leitura de memória do próprio processo. Sem rede, sem serialização, sem conexão para gerenciar.
- **Zero infraestrutura**: é uma dependência, não um servidor. Nada para provisionar, monitorar ou pagar à parte.
- **Objetos vivos**: guarda o objeto Java como está, sem converter para bytes.
- **Algoritmo de despejo excelente**: o Caffeine usa **Window TinyLFU**, que combina recência e frequência e costuma ter taxa de acerto superior ao LRU simples.
- **Recursos de produção**: expiração por escrita ou acesso, tamanho máximo, `refreshAfterWrite` (recarrega em segundo plano), estatísticas e *loading* com proteção contra *stampede*.
- **Resiliência**: se o Redis cair, o cache local ainda segura a onda.

## Desvantagens

- **Coerência entre instâncias**: com 5 réplicas você tem 5 caches independentes, e um `invalidate` numa delas não chega nas outras.
- **Consome o heap da aplicação**: cache grande aumenta pressão no GC e pode causar `OutOfMemoryError`.
- **Cache frio a cada deploy ou restart**: pod novo nasce vazio; todos pedem ao banco ao mesmo tempo.
- **Duplicação**: o mesmo dado quente fica copiado em todas as instâncias.
- **Não compartilha nada**: dois serviços diferentes não enxergam o cache um do outro.
- **Dado velho é regra do jogo**: você troca frescor por velocidade e precisa decidir quanto atraso aceita.

## Onde e quando usar

| Cenário | Por que cache local serve |
| ------- | ------------------------- |
| Dados de referência que quase não mudam (países, categorias, feature flags, configs) | atraso de minutos não machuca |
| Resultado de função pura e cara (cálculo, parse, regex compilada, template) | mesma entrada, mesma saída, sem coerência a resolver |
| Chaves de verificação de token (JWKS), metadados de um serviço externo | evita chamada de rede em toda requisição |
| Leitura muito quente (alguns itens recebem a maioria dos acessos) | o heap resolve em nanossegundos |
| Camada L1 na frente de um Redis (L1 local + L2 distribuído) | tira carga de rede do Redis; veja [tópicos avançados](./02-topicos-avancados.md) |
| Aplicação de uma instância só (ou dados por usuário com *sticky session*) | o problema de coerência nem existe |

## Quando NÃO usar

- **Dado que precisa estar sempre fresco e consistente** (saldo, estoque final, preço no checkout): cache local de várias instâncias vai te dar um susto.
- **Estado compartilhado de verdade** (sessão, fila, contador global, lock distribuído, rate limit global): isso é trabalho para Redis ou similar. Cache local **não é fonte da verdade**.
- **Conjunto de dados enorme** que não cabe no heap com folga: use cache externo ou o próprio banco com bons índices.
- **Dados sensíveis** que você não quer espalhar pela memória de todo pod (e que podem aparecer num *heap dump*).
- **Quando o gargalo não é leitura repetida**: se cada chave é lida uma vez só (baixíssima reutilização), o cache só gasta memória.
- **Antes de medir**: se você não sabe que aquela consulta é lenta e repetida, cache é otimização prematura que ainda traz bug de invalidação.

## Quem usa e por quê

| Quem | Como usa |
| ---- | -------- |
| **Spring Framework / Spring Boot** | a abstração de cache escolhe o Caffeine como provedor local por padrão quando ele está no classpath |
| **Hibernate** | cache de segundo nível e de consultas via provedores JCache, como Ehcache ou Caffeine |
| **Guava** | o `CacheBuilder` foi por anos o cache local padrão da comunidade Java, e a API do Caffeine foi desenhada para ser um sucessor próximo dela |
| **Python (biblioteca padrão)** | `functools.lru_cache` é usado em inúmeros projetos para memoizar funções |
| **Cache em dois níveis** | muitos times combinam L1 local + Redis para aliviar rede e carga; é um padrão comum, não uma exclusividade de ninguém |

O motivo é sempre o mesmo: a forma mais barata de uma requisição ficar rápida é **não sair do processo**.

## Dicas e armadilhas

:::tip Sempre ponha limite e expiração
Cache sem `maximumSize` (ou peso máximo) e sem TTL é um vazamento de memória com nome bonito. Defina os dois desde o primeiro dia.
:::

:::warning Cache de `null` e de erro
Por padrão o Spring Cache aceita guardar `null` no cache, e o Caffeine puro não guarda `null` (o loader devolver `null` significa "não existe"). Decida conscientemente se "não achei" deve ser cacheado (cuidado: é como as pessoas descobrem o dado "novo" só depois do TTL). Exceções não são cacheadas.
:::

- **Meça antes e depois**: ligue `recordStats()` e olhe o *hit rate*. Cache com taxa de acerto baixa só atrapalha.
- **Chave boa**: precisa ter `equals`/`hashCode` corretos e ser imutável. Em Spring, evite objetos gigantes como chave; prefira o id.
- **Valor mutável**: se você devolve o mesmo objeto do cache e alguém o modifica, **todo mundo** vê a mudança. Guarde objetos imutáveis ou copie.
- **`expireAfterWrite` x `expireAfterAccess`**: o primeiro garante um limite máximo de idade do dado; o segundo mantém vivo o que é muito lido (mas pode nunca expirar um dado quente e velho).
- **Stampede**: use `get(chave, funcao)` ou `LoadingCache`, que fazem uma única thread carregar por chave, em vez de `getIfPresent` + `put` na mão.
- **Teste**: em teste de integração, limpe os caches entre cenários ou um teste vaza estado para o outro.
- **Ao escalar para várias instâncias**, leia os [tópicos avançados](./02-topicos-avancados.md) antes de ser surpreendido por dado velho.

## Referências

- [Caffeine (repositório e wiki)](https://github.com/ben-manes/caffeine)
- [Caffeine: eficiência (Window TinyLFU)](https://github.com/ben-manes/caffeine/wiki/Efficiency)
- [Spring Framework: abstração de cache](https://docs.spring.io/spring-framework/reference/integration/cache.html)
- [Guava Cache (wiki)](https://github.com/google/guava/wiki/CachesExplained)
- [Ehcache](https://www.ehcache.org/)
- [Python: functools.lru_cache](https://docs.python.org/3/library/functools.html#functools.lru_cache)
- [lru-cache para Node](https://github.com/isaacs/node-lru-cache)
