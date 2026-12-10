---
title: "Hazelcast"
description: "Guia rápido do Hazelcast: subir com Docker, acessar com Java, primeiros comandos (IMap), prós, contras e quando (não) usar, inclusive contra o Redis."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [hazelcast, cache, in-memory, data-grid, java, docker, spring-boot]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
O **Hazelcast** é um *in-memory data grid* (grade de dados em memória) feito em Java: vários nós formam um cluster, **dividem os dados entre si** (particionamento) e guardam cópias (backup). Ele serve como cache distribuído, armazenamento de estado e até processamento de streams. O diferencial: pode rodar **embutido dentro da sua própria aplicação Java**, sem servidor separado.
:::

## Em uma frase

Pense no Hazelcast como um **`HashMap` gigante que vive em vários computadores ao mesmo tempo**: você chama `map.put(chave, valor)` como sempre, mas o dado é espalhado pelo cluster, copiado em outro nó para o caso de um cair, e qualquer nó consegue lê-lo. Se o Redis é "um servidor de estruturas de dados que você acessa por rede", o Hazelcast é "a estrutura de dados do Java, só que distribuída".

```mermaid
flowchart LR
    subgraph Cluster["Cluster Hazelcast"]
        N1[Nó 1<br/>partições 1..90]
        N2[Nó 2<br/>partições 91..180]
        N3[Nó 3<br/>partições 181..271]
        N1 <--> N2
        N2 <--> N3
        N1 <--> N3
    end
    A[App Java<br/>cliente] --> N1
    B[App Java<br/>cliente] --> N3
```

:::note Curiosidade
Por padrão o Hazelcast divide os dados em **271 partições** (é um número primo, de propósito, para distribuir melhor). Cada chave cai em uma partição pelo hash dela, e cada partição tem um dono (*owner*) e réplicas de backup em outros nós. O valor pode ser ajustado, mas o padrão serve para a grande maioria dos casos.
:::

## Subindo com Docker

Existem dois jeitos de usar o Hazelcast, e a escolha muda tudo:

| Modelo | Como funciona | Quando |
| ------ | ------------- | ------ |
| **Embutido** (*embedded*) | a sua app Java **é** um membro do cluster | cache local rápido, poucas apps, sem servidor extra |
| **Cliente-servidor** | os membros rodam sozinhos; as apps se conectam como clientes | várias apps/linguagens, ciclo de vida independente, cluster dimensionado à parte |

O Docker serve para o modelo cliente-servidor (ou para brincar). O embutido é só uma dependência no `pom.xml`, veja mais abaixo.

### Com docker run

Sobe um nó único, bom para desenvolvimento. A porta `5701` é a porta padrão de clientes e de comunicação entre membros.

```shell title="subir um membro Hazelcast"
# --name: nome do container | -p: <porta-host>:<porta-container>
# HZ_CLUSTERNAME: nome do cluster (cliente e membros precisam concordar)
docker run --name uni-hazelcast \
  -e HZ_CLUSTERNAME=dev \
  -p 5701:5701 \
  -d hazelcast/hazelcast:5.5.0
```

Para ver o que está acontecendo, suba também o **Management Center** (a interface web de administração):

```shell title="subir o Management Center"
# Acesse depois em http://localhost:8080
docker run --name uni-hz-mc \
  -p 8080:8080 \
  -d hazelcast/management-center:5.5.0
```

### Com docker-compose

Dois membros mais o Management Center. No Docker o *multicast* (descoberta automática por broadcast) normalmente não funciona entre containers, então a configuração usa **TCP/IP** com os nomes dos serviços.

```yaml title="docker-compose.yml"
services:
  hz1:
    image: hazelcast/hazelcast:5.5.0     # versão fixa, evita surpresa com "latest"
    container_name: uni-hz1
    restart: unless-stopped
    environment:
      # Aponta para o arquivo de configuração montado abaixo
      JAVA_OPTS: "-Dhazelcast.config=/opt/hazelcast/config_ext/hazelcast.yaml"
    ports:
      - "5701:5701"                      # <porta-host>:<porta-container>
    volumes:
      - ./hazelcast.yaml:/opt/hazelcast/config_ext/hazelcast.yaml:ro

  hz2:
    image: hazelcast/hazelcast:5.5.0
    container_name: uni-hz2
    restart: unless-stopped
    environment:
      JAVA_OPTS: "-Dhazelcast.config=/opt/hazelcast/config_ext/hazelcast.yaml"
    ports:
      - "5702:5701"                      # porta diferente no host, mesma dentro
    volumes:
      - ./hazelcast.yaml:/opt/hazelcast/config_ext/hazelcast.yaml:ro

  mc:
    image: hazelcast/management-center:5.5.0
    container_name: uni-hz-mc
    restart: unless-stopped
    ports:
      - "8080:8080"                      # interface web
```

O arquivo de configuração compartilhado pelos dois membros:

```yaml title="hazelcast.yaml"
hazelcast:
  cluster-name: dev                      # nome do cluster
  network:
    port:
      port: 5701
    join:
      multicast:
        enabled: false                   # multicast não funciona bem em Docker
      tcp-ip:
        enabled: true
        member-list:                     # nomes dos serviços do compose
          - hz1
          - hz2
  map:
    produtos:                            # configuração do IMap "produtos"
      backup-count: 1                    # 1 cópia de backup em outro nó
      time-to-live-seconds: 600          # expira em 10 minutos
```

```shell title="subir e acompanhar"
docker compose up -d
docker compose logs -f hz1
```

Procure no log o bloco `Members {size:2, ver:2}`. Se aparecer, os dois nós se encontraram e formaram um cluster.

:::warning Cliente fora do Docker pode não conectar
Por padrão o cliente é "inteligente" (*smart*): ele descobre os membros e tenta falar **direto com cada um**, pelo endereço que o membro anuncia, que dentro do Docker é um IP interno. Se o seu app roda fora da rede do Docker e dá timeout, configure `public-address` no membro ou use o modo de cliente *unisocket* (um só nó como porta de entrada). Detalhes na nota de [tópicos avançados](./02-topicos-avancados.md).
:::

## Acessando

### Embutido na aplicação (sem servidor)

O jeito mais curto de ver o Hazelcast funcionando: uma dependência e três linhas.

```xml title="pom.xml (trecho)"
<dependency>
    <groupId>com.hazelcast</groupId>
    <artifactId>hazelcast</artifactId>
    <version>5.5.0</version>
</dependency>
```

```java title="Embutido.java"
import com.hazelcast.core.Hazelcast;
import com.hazelcast.core.HazelcastInstance;
import java.util.Map;

public class Embutido {
    public static void main(String[] args) {
        // Cria (ou entra em) um cluster. Rode duas vezes e os dois processos se encontram.
        HazelcastInstance hz = Hazelcast.newHazelcastInstance();

        // IMap: um Map distribuído. Usa como qualquer java.util.Map
        Map<String, String> mapa = hz.getMap("apelidos");
        mapa.put("ana", "Aninha");
        System.out.println(mapa.get("ana"));   // Aninha

        // Encerra o nó (importante para sair do cluster de forma limpa)
        hz.shutdown();
    }
}
```

### Cliente conectando num cluster existente

Para o cluster do Docker, use o **cliente**. Note a dependência: a mesma `hazelcast`, que já inclui o cliente.

```java title="ComoCliente.java"
import com.hazelcast.client.HazelcastClient;
import com.hazelcast.client.config.ClientConfig;
import com.hazelcast.core.HazelcastInstance;
import com.hazelcast.map.IMap;

public class ComoCliente {
    public static void main(String[] args) {
        ClientConfig config = new ClientConfig();
        // Tem que ser o mesmo nome definido em HZ_CLUSTERNAME / cluster-name
        config.setClusterName("dev");
        // Endereço(s) de entrada do cluster
        config.getNetworkConfig().addAddress("127.0.0.1:5701");

        HazelcastInstance cliente = HazelcastClient.newHazelcastClient(config);

        IMap<String, Integer> visitas = cliente.getMap("visitas");
        // Incremento "na mão": veja os cuidados de concorrência nos tópicos avançados
        visitas.merge("home", 1, Integer::sum);
        System.out.println("visitas: " + visitas.get("home"));

        // Libera as conexões do cliente
        cliente.shutdown();
    }
}
```

### Linha de comando e interface web

- **Management Center**: em `http://localhost:8080`, adicione uma conexão ao cluster (nome `dev`, endereço do membro) e veja membros, mapas, partições e métricas.
- **CLI do Hazelcast**: dentro da imagem existe o `hz-cli` (e o `hz` na distribuição baixada) para consultas SQL e submissão de *jobs*. Os subcomandos mudam entre versões, então rode `hz-cli --help` na sua versão para ver o que está disponível.

```shell title="explorar a CLI dentro do container"
# Lista os comandos disponíveis na versão que você subiu
docker exec -it uni-hazelcast hz-cli --help
```

## Primeiros comandos

O Hazelcast não tem uma linguagem de comandos como o Redis; você conversa com ele pela **API Java** (e clientes em outras linguagens: Python, Node.js, Go, C++, .NET). As operações do dia a dia, no `IMap`:

```java title="operações básicas do IMap"
IMap<String, String> produtos = hz.getMap("produtos");

// Grava (sobrescreve se já existir)
produtos.put("p1", "Teclado");

// Grava só se a chave ainda NÃO existe (devolve o valor antigo, se havia)
produtos.putIfAbsent("p1", "Mouse");

// Grava com tempo de vida: some sozinho em 60 segundos
produtos.put("p2", "Monitor", 60, TimeUnit.SECONDS);

// Lê
String nome = produtos.get("p1");            // "Teclado"

// Remove
produtos.remove("p2");

// Substitui só se o valor atual for o esperado (compare-and-set)
boolean trocou = produtos.replace("p1", "Teclado", "Teclado mecânico");

// Quantidade de entradas no cluster inteiro
int total = produtos.size();
```

Consulta por **predicado** (filtra no cluster, sem baixar tudo):

```java title="consultando por valor"
import com.hazelcast.query.Predicates;

// Todos os pedidos pagos acima de 100. Funciona sobre campos do objeto armazenado
Collection<Pedido> caros = pedidos.values(
    Predicates.and(
        Predicates.equal("status", "PAGO"),
        Predicates.greaterThan("total", 100)
    )
);
```

Ou com **SQL**, que está disponível nas versões atuais:

```java title="consulta SQL sobre um IMap"
// O mapa precisa existir (e ter um mapping, ou usar o mapping automático da sua versão)
try (SqlResult resultado = hz.getSql().execute(
        "SELECT __key, this FROM produtos WHERE __key LIKE ?", "p%")) {
    for (SqlRow linha : resultado) {
        System.out.println(linha.getObject("__key") + " = " + linha.getObject("this"));
    }
}
```

| Estrutura | O que é |
| --------- | ------- |
| `IMap` | mapa chave/valor distribuído (a estrela da casa) |
| `IQueue` | fila distribuída |
| `ITopic` | publicar/assinar (*pub/sub*) |
| `ISet` / `IList` | conjunto e lista distribuídos |
| `FlakeIdGenerator` | gerador de IDs únicos sem coordenação |
| `AtomicLong` e `FencedLock` | contador e lock distribuídos (via subsistema CP, veja os avançados) |
| `ReplicatedMap` | mapa totalmente replicado em todos os nós, bom para dados pequenos e de leitura |

## Vantagens

- **Embutido ou cliente-servidor**: sem servidor extra para operar em casos simples; dá para crescer depois sem trocar a API.
- **API de coleções Java**: `IMap` implementa o `ConcurrentMap`; a curva de aprendizado para quem é Java é quase nula.
- **Cluster elástico**: nós entram e saem, as partições se redistribuem sozinhas.
- **Backup síncrono ou assíncrono** por mapa, configurável (`backup-count`).
- **Computação perto do dado**: *entry processors* rodam a lógica dentro do nó dono da chave, sem trafegar o valor pela rede.
- **Near cache**: cópia local no cliente para leituras repetidas ultrarrápidas.
- **Consultas e SQL** sobre os dados em memória, índices e agregações distribuídas.
- **Integração com Spring Boot** e **Spring Cache** quase sem código.
- **Descoberta em nuvem** pronta (Kubernetes, AWS, Azure, GCP).
- **Além do cache**: processamento de streams e *jobs* (Jet, hoje integrado) e estruturas de coordenação com garantias fortes (subsistema CP).

## Desvantagens

- **Muito focado em JVM**: clientes de outras linguagens existem, mas a experiência plena (e o modo embutido) é Java/Kotlin.
- **Menos estruturas de dados que o Redis**: não há streams, geoespacial, HyperLogLog, sorted sets nativos como lá.
- **Menor ecossistema e comunidade** que o Redis; menos material, menos exemplos no Stack Overflow, menos serviços gerenciados.
- **Operar cluster dá trabalho**: particionamento, *split-brain*, descoberta, tamanho de heap e GC são problemas seus, principalmente no modo embutido.
- **Memória é a JVM**: o dado vive no *heap* (ou na memória nativa, em recursos pagos); GC mal ajustado causa pausas e quedas de membro.
- **Serialização exige atenção**: a escolha (Java padrão, `Serializable`, Compact, Portable) afeta desempenho, compatibilidade entre versões e acesso por outras linguagens.
- **Licenciamento**: a edição *community* e a *enterprise* (Platform, com recursos pagos) se diferenciam; confira o que você precisa antes de contar com ele.
- **Dados em memória por natureza**: se o cluster inteiro cair sem persistência configurada, o dado vai embora.

## Onde e quando usar

| Cenário | Por que o Hazelcast serve |
| ------- | ------------------------- |
| Cache distribuído de uma aplicação Java com várias instâncias | todos os nós enxergam o mesmo cache; invalida em um, vale para todos |
| Sessão HTTP compartilhada entre instâncias | sessão replicada sem *sticky session* |
| Cache de segundo nível do Hibernate | integra como provedor de cache L2 |
| Microsserviços Java que precisam compartilhar estado | cluster embutido evita infraestrutura extra |
| Dados de referência lidos o tempo todo (cadastros, regras, feature flags) | `ReplicatedMap` ou near cache dão leitura local |
| Processar dado onde ele mora (agregações, regras sobre milhões de entradas) | entry processors e consultas distribuídas |
| Lock distribuído, contador atômico, geração de IDs | estruturas do subsistema CP |
| Processamento de stream com estado e baixa latência | Jet para *pipelines* sobre os dados do grid |

## Quando NÃO usar

- **Você já tem Redis e o time domina**: trocar por Hazelcast sem motivo concreto só adiciona uma tecnologia ao portfólio.
- **A maioria das apps não é Java**: um servidor de cache independente de linguagem (Redis, Valkey) é bem mais natural.
- **Precisa de estruturas ricas** (streams, sorted sets, geoespacial, bitmaps): Redis ou Valkey.
- **Persistência é requisito central**: banco de dados de verdade (PostgreSQL, MySQL). O Hazelcast é cache/grid, não substitui o banco, mesmo havendo opções de persistência.
- **Cache simples de uma única instância**: um cache local em memória (Caffeine) resolve sem rede e sem cluster.
- **Time sem experiência em ajustar JVM e cluster**: um serviço gerenciado de Redis é mais tranquilo de operar.
- **Latência previsível em sub-milissegundo com heap enorme**: GC pode atrapalhar; avalie memória nativa (recurso enterprise) ou outra solução.

## Quem usa e por quê

Não vou citar números de cliente que eu não possa confirmar. O padrão de uso que a própria Hazelcast divulga em seu site e em estudos de caso é consistente:

| Setor (exemplos que a empresa divulga) | Como costuma usar |
| -------------------------------------- | ----------------- |
| Bancos e serviços financeiros | cache de dados de referência, detecção de fraude em tempo real, processamento de pagamentos com baixa latência |
| Varejo e e-commerce | sessão, carrinho, catálogo e preços em cache distribuído |
| Telecom | processamento de eventos e consulta rápida a perfis |
| Ecossistema Java em geral | provedor de cache do Spring, Hibernate e sessões em aplicações corporativas |

Para ver **quem** usa de fato, a página de casos de sucesso no site oficial lista as empresas e os detalhes (confira na seção de referências). A lógica por trás é a mesma: aplicações Java corporativas que precisam de **latência baixa, dados compartilhados e um cluster que se vira sozinho**.

## Dicas e armadilhas

:::tip Comece embutido, só pare de embutir quando doer
Para poucas instâncias e cache simples, o modo embutido tira um servidor da sua arquitetura. Quando a equipe de plataforma quiser escalar e atualizar o cache separadamente, migre para cliente-servidor: o código com `IMap` quase não muda.
:::

:::warning Versões e nome do cluster
Membros só se juntam se tiverem o **mesmo nome de cluster** e versões compatíveis. Um membro 5.3 e outro 5.5 rodando juntos pode funcionar em atualização contínua (*rolling upgrade*), mas só dentro das regras documentadas. Se "os nós não se enxergam", comece conferindo `cluster-name`, porta, rede e a lista de membros.
:::

- **Fixe a versão** da imagem (`5.5.0` aqui é um exemplo; veja a versão atual no Docker Hub) e a mesma versão no `pom.xml`.
- **Chaves e valores precisam ser serializáveis**: a classe que vai para o `IMap` deve ser `Serializable` (ou usar o formato Compact). Cuidado ao mudar a classe depois.
- **Não mude o objeto lido e espere que o cluster saiba**: o `get` devolve uma cópia desserializada. Mudou? Chame `put` de novo (ou use um entry processor).
- **`size()` e `values()` em mapa gigante são caros**: iteram no cluster todo.
- **Docker + multicast = dor de cabeça**: use TCP/IP, como no exemplo, ou a descoberta do seu orquestrador.
- **Aprenda a limpar**: defina `time-to-live-seconds`, `max-idle-seconds` e política de remoção, ou o mapa cresce até estourar a memória.
- **`hazelcast.shutdown()`**: encerrar sem avisar força uma recuperação mais lenta; faça o *shutdown* limpo.
- **Segurança**: não exponha a porta 5701 para a internet; ela não é um endpoint "público".

## Referências

- [Documentação oficial do Hazelcast](https://docs.hazelcast.com/hazelcast/latest/)
- [Imagem oficial no Docker Hub](https://hub.docker.com/r/hazelcast/hazelcast)
- [Management Center](https://docs.hazelcast.com/management-center/latest/)
- [Guia de Docker do Hazelcast](https://docs.hazelcast.com/hazelcast/latest/getting-started/get-started-docker)
- [Repositório no GitHub](https://github.com/hazelcast/hazelcast)
- [Casos de sucesso](https://hazelcast.com/customers/)
- [Tópicos avançados desta série](./02-topicos-avancados.md)
