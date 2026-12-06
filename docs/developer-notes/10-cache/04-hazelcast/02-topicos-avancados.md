---
title: "Hazelcast: tópicos avançados"
description: "Hazelcast além do básico: particionamento e backup, near cache, listeners, entry processors, serialização, split-brain, Spring Boot e Spring Cache, descoberta no Kubernetes, Hazelcast Platform/Cloud e Hazelcast vs Redis."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [hazelcast, cache, in-memory, data-grid, spring-boot, spring-cache, kubernetes, near-cache, cloud, redis]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Em produção, o Hazelcast vive de cinco decisões: **modelo** (embutido ou cliente-servidor), **particionamento e backup** bem entendidos, **serialização** escolhida com cuidado, **descoberta** que funcione no seu ambiente (Kubernetes, nuvem) e **tratamento de falhas** (*split-brain*, GC, reconexão). Esta nota cobre isso, a integração com Spring, o que existe de gerenciado e quando o Redis é a escolha melhor. Ela assume que você já leu o [guia rápido](./01-guia-rapido.md).
:::

## Dicas avançadas

### Particionamento e backup: como o dado é espalhado

Cada chave vai para uma **partição** (por padrão, 271 no total), calculada pelo hash da chave serializada. Cada partição tem **um dono** e **zero ou mais réplicas de backup** em outros membros.

```mermaid
flowchart TB
    K["chave 'pedido:42'"] --> H[hash da chave]
    H --> P["partição 137"]
    P --> O["Membro A<br/>dono (primário)"]
    P -.backup.-> B["Membro B<br/>cópia de segurança"]
```

O que isso significa na prática:

- Se o membro **A** cai, o **B** vira dono daquelas partições na hora e o cluster cria novos backups nos outros nós. Sem perda, **se** havia backup e se não caíram dois membros "ao mesmo tempo" com `backup-count: 1`.
- `backup-count` é quantas cópias além do original. Mais cópias = mais tolerância e mais memória (cada backup ocupa o mesmo espaço do original).
- **Backup síncrono** (`backup-count`) espera a confirmação da réplica antes de responder o `put`: mais seguro, um pouco mais lento. **Backup assíncrono** (`async-backup-count`) responde logo e replica depois: mais rápido, com pequena janela de perda.
- Para ler de backups (alivia o dono, aceita dado levemente velho), existe `read-backup-data`.

```yaml title="hazelcast.yaml (trecho: política de backup por mapa)"
hazelcast:
  map:
    pedidos:
      backup-count: 1          # 1 cópia síncrona em outro membro
      async-backup-count: 0    # sem cópia assíncrona extra
      read-backup-data: false  # leituras sempre no dono (consistente)
      time-to-live-seconds: 0  # 0 = não expira sozinho
      max-idle-seconds: 0      # 0 = não expira por inatividade
      eviction:
        eviction-policy: LRU           # remove o menos usado recentemente
        max-size-policy: PER_NODE      # limite por membro
        size: 100000                   # entradas por membro (ajuste ao seu caso)
```

:::tip Partition-aware: dados que andam juntos, ficam juntos
Se dois tipos de dado são sempre usados juntos (um pedido e seus itens), use um **partition key** comum (`PartitionAware`) para eles caírem na mesma partição. Operações e entry processors em ambos deixam de cruzar a rede.
:::

### Near cache: leitura local no cliente

Cada `get` num cliente é uma ida à rede. O **near cache** guarda uma cópia local (no processo do cliente) das entradas lidas com frequência. A leitura repetida vira acesso a memória local, e o cluster **invalida** as cópias quando o dado muda.

```yaml title="hazelcast-client.yaml (near cache no cliente)"
hazelcast-client:
  cluster-name: <nome-do-cluster>
  near-cache:
    produtos:                          # mesmo nome do IMap
      in-memory-format: OBJECT         # guarda o objeto já desserializado: leitura mais rápida
      invalidate-on-change: true       # o cluster avisa quando o dado muda
      time-to-live-seconds: 0
      max-idle-seconds: 0
      eviction:
        eviction-policy: LRU
        max-size-policy: ENTRY_COUNT
        size: 10000                    # limite de entradas locais
```

Quando vale e quando não vale:

| Vale | Não vale |
| ---- | -------- |
| mapa lido muito mais do que escrito | mapa com escrita pesada (invalidar o tempo todo anula o ganho) |
| mesmos poucos itens lidos repetidamente | acesso uniformemente aleatório em milhões de chaves |
| aceita ler dado "milissegundos velho" | exige leitura estritamente atual |

Observações:

- A invalidação é **eventualmente consistente**: existe uma janelinha entre a mudança e o aviso chegar. O Hazelcast tem mecanismos para reduzir isso, mas não é transação.
- O near cache também existe em **membros embutidos** (mapa com near cache configurado no membro), mas é no **cliente** que traz o ganho mais óbvio.
- Com `in-memory-format: OBJECT`, o objeto fica no heap do cliente: dimensione memória e `size`.

### Listeners: reagindo a mudanças

Você pode ser avisado quando entradas são adicionadas, atualizadas, removidas ou expiram. Útil para invalidar caches derivados, auditoria leve e notificações.

```java title="registrando um listener de entradas"
import com.hazelcast.map.IMap;
import com.hazelcast.map.listener.EntryAddedListener;
import com.hazelcast.map.listener.EntryRemovedListener;
import com.hazelcast.map.listener.EntryUpdatedListener;

IMap<String, String> mapa = hz.getMap("produtos");

// 'true' = incluir o valor no evento (custa mais rede/memória; use só se precisar dele)
UUID registro = mapa.addEntryListener(
    new MeuListener(), true);

// MeuListener implementa as interfaces dos eventos que interessam
class MeuListener implements
        EntryAddedListener<String, String>,
        EntryUpdatedListener<String, String>,
        EntryRemovedListener<String, String> {

    @Override
    public void entryAdded(EntryEvent<String, String> e) {
        System.out.println("novo: " + e.getKey() + " = " + e.getValue());
    }

    @Override
    public void entryUpdated(EntryEvent<String, String> e) {
        System.out.println("alterado: " + e.getKey() + " de " + e.getOldValue() + " para " + e.getValue());
    }

    @Override
    public void entryRemoved(EntryEvent<String, String> e) {
        System.out.println("removido: " + e.getKey());
    }
}

// Quando não precisar mais, remova (senão vaza memória e continua recebendo eventos)
mapa.removeEntryListener(registro);
```

Pontos de atenção:

- **Listeners são assíncronos e rodam em threads de evento**: nada de operação demorada ou bloqueante dentro deles.
- **Podem se perder** se o cliente se desconecta; ao reconectar, não há reentrega automática de tudo que passou. Para fluxo confiável de eventos, olhe o *event journal* ou um sistema de mensageria.
- Dá para filtrar por predicado (`addEntryListener(listener, predicado, true)`), para só receber o que interessa.

### Entry processors: levar o código até o dado

O jeito "ingênuo" de atualizar um valor é `get`, alterar, `put`: duas idas à rede e **condição de corrida** entre clientes. O **entry processor** executa a função **dentro do membro dono da chave**, de forma atômica para aquela entrada, sem trafegar o valor.

```java title="IncrementarContador.java"
import com.hazelcast.map.EntryProcessor;
import java.io.Serializable;
import java.util.Map;

// Roda no membro que é dono da chave. Atômico por entrada, sem lock explícito.
public class IncrementarContador implements EntryProcessor<String, Integer, Integer>, Serializable {

    private final int passo;

    public IncrementarContador(int passo) {
        this.passo = passo;
    }

    @Override
    public Integer process(Map.Entry<String, Integer> entrada) {
        // Valor atual (ou 0 se a chave não existia)
        int atual = entrada.getValue() == null ? 0 : entrada.getValue();
        int novo = atual + passo;
        // setValue grava no mapa, no próprio membro
        entrada.setValue(novo);
        return novo;
    }
}
```

```java title="usando o entry processor"
IMap<String, Integer> contadores = hz.getMap("contadores");

// Executa em UMA chave
Integer novo = contadores.executeOnKey("home", new IncrementarContador(1));

// Executa em TODAS as entradas (cada membro processa as suas, em paralelo)
Map<String, Integer> todos = contadores.executeOnEntries(new IncrementarContador(10));
```

:::warning No modo cliente-servidor, a classe precisa existir nos membros
O entry processor é serializado e enviado ao cluster, e **os membros precisam ter a classe** no *classpath* (ou usar o recurso de *user code deployment*, que tem seus próprios cuidados de segurança). Erro `ClassNotFoundException` no membro é o sintoma clássico. Para lógica simples de leitura, considere SQL ou predicados, que não exigem classes suas no servidor.
:::

Cuidados: o processador deve ser **rápido** (bloqueia a *thread* da partição), **determinístico** (pode ser reexecutado em caso de falha/migração) e **sem efeitos colaterais externos** (não chame APIs nem banco de dentro dele).

### Serialização: a decisão que mais pesa em produção

Tudo que vai para o grid precisa virar bytes. A escolha afeta velocidade, tamanho, compatibilidade entre versões e acesso por outras linguagens.

| Formato | Resumo | Quando |
| ------- | ------ | ------ |
| `java.io.Serializable` | o padrão do Java: simples, mas lento e volumoso | protótipos |
| `Externalizable` / `DataSerializable` | você escreve a leitura e a escrita à mão | desempenho, em código legado |
| **Compact** | formato moderno do Hazelcast: compacto, sem classe exata no servidor, evolução de esquema | **primeira escolha para código novo** (confirme a disponibilidade na sua versão) |
| `Portable` | multilíngue e com versionamento próprio | mais antigo; ainda existe |
| JSON (`HazelcastJsonValue`) | guarda JSON e permite consultas por campo | dados já em JSON |
| Serializador customizado (por exemplo Protobuf, Kryo) | você registra um | quando já usa esse formato |

Dicas práticas:

- **Mudar a classe** serializada com o cluster no ar quebra compatibilidade se o formato não suporta evolução. Planeje versionamento (`serialVersionUID` no Java padrão, ou o suporte a evolução do Compact).
- Chaves devem ser **pequenas, imutáveis e estáveis**: o hash é feito sobre a forma serializada.
- Evite guardar **objetos gigantes** num valor só: ocupa a *thread* da partição e dificulta a rede.

### Consultas, índices e SQL

```java title="índice para acelerar predicados e SQL"
import com.hazelcast.config.IndexConfig;
import com.hazelcast.config.IndexType;

// Índice ordenado: serve para igualdade e intervalo (>, <, BETWEEN)
mapa.addIndex(new IndexConfig(IndexType.SORTED, "total"));

// Índice hash: só igualdade, um pouco mais barato
mapa.addIndex(new IndexConfig(IndexType.HASH, "status"));
```

Sem índice, uma consulta por predicado **varre o mapa inteiro** (em paralelo, nos membros). Crie índices nos campos que você realmente filtra e meça, como em qualquer banco.

### Persistência com MapStore (cache como camada na frente do banco)

Dá para o `IMap` carregar do banco quando falta (*read-through*) e gravar no banco quando muda (*write-through* ou *write-behind*), implementando `MapLoader` e `MapStore`.

```java title="esqueleto de um MapStore"
import com.hazelcast.map.MapStore;

public class ProdutoMapStore implements MapStore<Long, Produto> {

    // Chamado quando a chave NÃO está no mapa (read-through)
    @Override
    public Produto load(Long id) {
        return repositorio.buscarPorId(id);   // vai ao banco
    }

    // Chamado quando uma entrada é gravada no mapa
    @Override
    public void store(Long id, Produto produto) {
        repositorio.salvar(produto);          // grava no banco
    }

    // ... delete, loadAll, storeAll, loadAllKeys
}
```

```yaml title="hazelcast.yaml (trecho: ligando o MapStore)"
hazelcast:
  map:
    produtos:
      map-store:
        enabled: true
        class-name: <pacote>.ProdutoMapStore
        write-delay-seconds: 0     # 0 = write-through; maior que 0 = write-behind (em lote, assíncrono)
        initial-mode: LAZY         # carrega sob demanda
```

:::warning Write-behind é conveniente e perigoso
Com `write-delay-seconds` maior que zero, o `put` volta antes de o banco ser atualizado. Se o cluster cair nesse intervalo, **a escrita se perde**. Use só quando a perda é tolerável ou quando existe fila/retentativa bem pensada.
:::

### Estruturas fortemente consistentes: o subsistema CP

O `IMap` e as estruturas "normais" são **AP** (priorizam disponibilidade, com consistência eventual em partições de rede). Para **locks distribuídos, contadores atômicos e semáforos** com garantia forte, o Hazelcast tem o **CP Subsystem**, baseado no algoritmo Raft.

- Exige um número mínimo de membros no grupo CP (a documentação indica o mínimo recomendado; verifique na sua versão) e é desligado por padrão.
- Locks e contadores CP (`FencedLock`, `IAtomicLong`) são corretos mesmo com falhas, ao custo de latência maior e de precisar de maioria de membros vivos.
- Não use o CP para volume de dados: é para **coordenação**, não para armazenamento.

### Split-brain e falhas de rede

Em uma partição de rede, o cluster pode se dividir em dois sub-clusters que acham que são o cluster inteiro. Quando a rede volta, o Hazelcast faz a **fusão** (*merge*) usando uma política configurável por mapa.

```yaml title="hazelcast.yaml (trecho: política de fusão)"
hazelcast:
  map:
    pedidos:
      merge-policy:
        batch-size: 100
        class-name: PutIfAbsentMergePolicy   # mantém o que já existe; outras políticas: LatestUpdateMergePolicy, DiscardMergePolicy...
```

Escolha a política **pensando no seu dado**: para cache puro, descartar um dos lados costuma bastar; para dado que você não pode perder, a política errada sobrescreve escrita válida. Em recursos enterprise há também proteção de quórum (*split-brain protection*), que bloqueia operações quando o cluster está sem maioria.

### Spring Boot e Spring Cache

O Spring Boot **configura o Hazelcast sozinho** quando encontra a biblioteca e um arquivo de configuração.

```xml title="pom.xml (trecho)"
<!-- Versão gerenciada pelo Spring Boot; confira a versão do Hazelcast que sua versão do Boot traz -->
<dependency>
    <groupId>com.hazelcast</groupId>
    <artifactId>hazelcast</artifactId>
</dependency>
<!-- Integração com o Spring Cache (HazelcastCacheManager) -->
<dependency>
    <groupId>com.hazelcast</groupId>
    <artifactId>hazelcast-spring</artifactId>
</dependency>
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-cache</artifactId>
</dependency>
```

**Como o Boot escolhe**: se existe `hazelcast.yaml` (ou `hazelcast.xml`) no *classpath*, ele cria um **membro embutido**; se existe `hazelcast-client.yaml` (ou `hazelcast-client.xml`), cria um **cliente**. Também dá para apontar o arquivo na propriedade.

```yaml title="application.yml"
spring:
  hazelcast:
    # Aponta para o arquivo de configuração (membro ou cliente)
    config: classpath:hazelcast.yaml
  cache:
    type: hazelcast        # explícito; o Boot também detecta sozinho
```

Com isso, cada cache do Spring vira um `IMap` com o mesmo nome:

```java title="ProdutoService.java"
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

@Service
public class ProdutoService {

    // Guarda o resultado no IMap "produtos", usando o id como chave.
    // Na segunda chamada com o mesmo id o método NÃO executa.
    @Cacheable(cacheNames = "produtos", key = "#id")
    public Produto buscar(Long id) {
        return repositorio.buscarPorId(id);   // acesso caro (banco)
    }

    // Remove a entrada do cache quando o produto muda
    @CacheEvict(cacheNames = "produtos", key = "#produto.id")
    public void atualizar(Produto produto) {
        repositorio.salvar(produto);
    }
}
```

```java title="Aplicacao.java"
@SpringBootApplication
@EnableCaching          // liga o suporte a @Cacheable e cia.
public class Aplicacao {
    public static void main(String[] args) {
        SpringApplication.run(Aplicacao.class, args);
    }
}
```

:::tip O TTL fica na configuração do Hazelcast, não na anotação
`@Cacheable` não tem tempo de expiração. Defina o mapa com o mesmo nome no `hazelcast.yaml` (`time-to-live-seconds`, política de remoção, near cache). Se não definir, o mapa **não expira nem tem limite**.
:::

Detalhes que aparecem em projeto real:

- O **tipo guardado** (retorno do método) precisa ser serializável pelo formato escolhido.
- **Cache de `null`**: por padrão o Spring Cache pode guardar `null`; avalie `unless = "#result == null"`.
- Para **sessões HTTP** compartilhadas, existe o Spring Session com suporte a Hazelcast.
- Para **testes**, use `Hazelcast.newHazelcastInstance()` em memória ou Testcontainers com a imagem oficial; não dependa de um cluster externo.

### Kubernetes: descoberta e topologia

No Kubernetes, você não sabe os IPs dos pods de antemão. O Hazelcast resolve isso com o **plugin de descoberta do Kubernetes**, que acha os membros via a API do cluster ou via **DNS de um serviço *headless***.

```yaml title="hazelcast.yaml (descoberta por DNS, não precisa de acesso à API)"
hazelcast:
  cluster-name: <nome-do-cluster>
  network:
    join:
      multicast:
        enabled: false
      kubernetes:
        enabled: true
        namespace: <namespace>
        service-dns: <servico-headless>.<namespace>.svc.cluster.local
```

```yaml title="servico-headless.yaml"
# Service "headless" (clusterIP: None): o DNS devolve o IP de cada pod
apiVersion: v1
kind: Service
metadata:
  name: <servico-headless>
  namespace: <namespace>
spec:
  clusterIP: None
  selector:
    app: <rotulo-do-hazelcast>
  ports:
    - name: hazelcast
      port: 5701
```

Duas formas de rodar:

| Forma | Como | Observação |
| ----- | ---- | ---------- |
| **Embutido na sua app** | cada pod da aplicação é um membro | simples, mas o ciclo de vida da app e do cache ficam amarrados (deploy da app mexe no cluster) |
| **Cluster separado** | `StatefulSet` ou Helm chart/Operator oficial do Hazelcast; apps usam o cliente | atualiza e escala o cache à parte; recomendado para cargas maiores |

Cuidados específicos:

- Se usar a descoberta pela **API do Kubernetes** (em vez de `service-dns`), o pod precisa de uma `ServiceAccount` com permissão de leitura de endpoints/pods (RBAC). É um erro comum de "os membros não se acham".
- **Deploys em sequência** (*rolling update*) mexem em membros. Para não perder dados, retire um membro por vez, espere o cluster **estabilizar** (migração de partições concluída) e só então siga. Os recursos *graceful shutdown* e `readinessProbe` baseados no estado do cluster existem para isso; confira na documentação da sua versão.
- **Limites de memória**: o *heap* da JVM tem que caber nos `limits` do pod com folga para o resto (metaspace, buffers). Pod morto por OOMKilled derruba um membro sem aviso.
- Use *anti-affinity* para não deixar o dono de uma partição e o seu backup no mesmo nó físico; o Hazelcast tem **partition groups** (`ZONE_AWARE`, por exemplo) para distribuir backups entre zonas.

```yaml title="hazelcast.yaml (trecho: backups em zonas diferentes)"
hazelcast:
  partition-group:
    enabled: true
    group-type: ZONE_AWARE     # backup vai para outra zona de disponibilidade, quando o plugin da nuvem informa a zona
```

### Hazelcast vs Redis: como decidir

| Critério | Hazelcast | Redis |
| -------- | --------- | ----- |
| Modelo | grade de dados distribuída; pode ser **embutida** na JVM | servidor separado (sempre cliente-servidor) |
| Linguagens | melhor em Java/JVM; clientes para outras | ótimo suporte em praticamente todas |
| Estruturas | `IMap`, filas, tópicos, listas, CP, Jet | strings, hashes, listas, sets, sorted sets, streams, geo, HyperLogLog, bitmaps |
| Distribuição | particionamento e backup nativos e automáticos | réplica + Redis Cluster (*sharding* por slots) |
| Computação no dado | entry processors, jobs distribuídos | scripts Lua, funções, módulos |
| Consistência forte | CP Subsystem | só via padrões e cuidados (por exemplo, locks são discutíveis) |
| Ecossistema e comunidade | menor | enorme (e forks como Valkey) |
| Serviços gerenciados | Hazelcast Cloud/Platform | ElastiCache, Memorystore, Azure Cache, Redis Cloud etc. |
| Operação | cluster JVM: heap, GC, descoberta | servidor leve; cluster tem seus próprios cuidados |

Regra de bolso:

- **Escolha Hazelcast** quando: o ecossistema é Java, você quer o cache **dentro** da aplicação ou perto dela, precisa de computação distribuída sobre os dados (entry processors, Jet), ou precisa do subsistema CP.
- **Escolha Redis (ou Valkey)** quando: há várias linguagens, você quer um servidor simples e universal, precisa das estruturas especiais (sorted sets, streams, geo), ou prefere um serviço gerenciado barato e amplamente disponível.
- Em dúvida e sem requisito específico de Java/computação distribuída, o caminho de menor resistência costuma ser **Redis**. Não é favoritismo: é o ecossistema.

Para ver o lado do Redis, veja as notas da pasta [Redis](../01-redis/06%20-%20Topicos%20avancados.md).

## Usando na cloud

### O que existe de gerenciado

Ao contrário do Redis, **AWS, Azure e GCP não oferecem um serviço Hazelcast próprio**. As opções são:

| Opção | O que é | Observação |
| ----- | ------- | ---------- |
| **Hazelcast Cloud** (a oferta gerenciada da própria Hazelcast, antes conhecida como **Viridian**) | cluster gerenciado pela empresa, rodando sobre AWS, Azure e GCP | os nomes e planos mudaram ao longo do tempo; confira no site oficial como o produto se chama hoje e quais regiões e modalidades existem |
| **Hazelcast Platform** (edição *enterprise*, autogerenciada) | recursos adicionais (segurança avançada, persistência, WAN replication, memória nativa, entre outros) rodando na **sua** infraestrutura | exige licença; confira a lista de recursos por edição na documentação |
| **Hazelcast Community** (código aberto) | o núcleo, grátis, na sua infraestrutura | você opera tudo |
| **Self-hosted na nuvem** | VMs, EKS, AKS ou GKE com Helm chart/Operator | máximo controle, máximo trabalho |
| **Alternativa: Redis/Valkey gerenciado** | ElastiCache (AWS), Memorystore (GCP), Azure Cache for Redis (ou sucessores) | se o requisito não é "Hazelcast", é frequentemente a opção operacionalmente mais simples |

:::note Verifique nomes e planos
Produtos de nuvem são renomeados e reorganizados com frequência. Antes de decidir, confira **no site e na documentação oficiais** o nome atual, as edições, as regiões e a política de preço de cada opção.
:::

### Gerenciado ou self-hosted?

| Critério | Gerenciado (Hazelcast Cloud) | Self-hosted (Community ou Platform) |
| -------- | ---------------------------- | ----------------------------------- |
| Operação do cluster, patches, backup | com o provedor | com você |
| Controle fino de configuração | restrito ao que o painel expõe | total |
| Conexão com sua rede | precisa de rede privada/peering; confira as opções | você já está lá |
| Custo | cobrança do serviço (recursos, regiões, plano) | infraestrutura + o tempo do time + licença, se for Platform |
| Latência | depende de região e de a conexão ser privada | a menor possível, pode rodar embutido |
| Lock-in | moderado: a API Hazelcast é a mesma, o painel e o *billing* são do provedor | baixo |

Regra prática: **time pequeno e cache como mero detalhe, gerenciado**; **time de plataforma forte e Kubernetes maduro, self-hosted ou embutido**.

### Alta disponibilidade e custos

- **HA** se faz com **vários membros em zonas diferentes** (`ZONE_AWARE`) e `backup-count` de pelo menos 1. Para sobreviver à perda de uma zona inteira, planeje capacidade para suportar o cluster **sem** essa zona (a memória dos backups migra para os nós restantes).
- **Disaster recovery entre regiões**: **WAN Replication** (recurso da edição *enterprise*) replica mapas entre clusters distantes. Confira em que edição está e como cobra.
- **Custos**: o que pesa é **memória** (tudo vive em RAM, e cada backup duplica), número de nós, tráfego entre zonas/regiões (*egress*) e a licença, se usar Platform. Use o **calculador oficial** de cada nuvem e dimensione com os dados reais: tamanho médio da entrada vezes número de entradas vezes `(1 + backup-count)`, mais folga de GC.
- **Dimensionamento**: como regra geral, não deixe o *heap* chegar perto de cheio: o desempenho cai e o GC piora. Monte um teste de carga com volume parecido com o real antes de decidir tamanhos.

### Lock-in

- **API**: a do Hazelcast (`IMap` e cia.) é própria. Trocar para Redis significa reescrever o acesso a dados, ainda que, atrás do **Spring Cache** ou do **JCache (JSR-107)**, a troca seja pequena.
- **Para manter a porta de saída aberta**: acesse o cache por uma interface sua (ou pelo Spring Cache) e evite espalhar `IMap`, entry processors e predicados pelo código de negócio.
- **Recursos enterprise** (WAN, persistência, segurança avançada) aumentam a dependência; use conscientemente.

## Boas práticas

| Área | Checklist |
| ---- | --------- |
| Modelo | decidir embutido ou cliente-servidor de propósito; para cargas maiores, cluster separado e apps como clientes |
| Versão | membros e clientes na mesma versão minor; atualizar com *rolling upgrade* seguindo a documentação |
| Configuração | `cluster-name` explícito por ambiente; arquivo de configuração versionado; nada de multicast em nuvem/containers |
| Mapas | todo mapa com `time-to-live-seconds`/`max-idle-seconds` e política de remoção definidos; `backup-count` conscientemente escolhido |
| Serialização | formato escolhido cedo (preferir Compact em código novo); classes versionadas; chaves pequenas e imutáveis |
| Leitura | near cache só para mapas lidos muito mais do que escritos; medir o ganho |
| Escrita | entry processors em vez de `get`+`put` para atualizações concorrentes; processadores rápidos e sem efeitos externos |
| Listeners | leves, sem bloqueio; removidos quando não usados |
| Consistência | CP Subsystem só para coordenação; política de *merge* definida pensando no dado |
| Memória | heap dimensionado com folga; GC monitorado; limites do pod/VM maiores que o heap |
| Rede | porta 5701 só na rede interna; TLS e autenticação (recursos de segurança conforme a edição); sem exposição pública |
| Kubernetes | serviço headless, RBAC (se usar a API), `readinessProbe`, uma réplica por vez nos deploys, *partition groups* por zona |
| Observabilidade | Management Center e/ou métricas via JMX/Prometheus; alertas para tamanho do cluster, uso de heap, pausas de GC e migrações de partição |
| Testes | testes com membro embutido ou Testcontainers; teste de falha: derrube um nó e veja o que acontece |
| Plano B | o sistema funciona (mais devagar) se o cache sumir; o banco aguenta a carga sem o cache? |

## Armadilhas clássicas em produção

- **Cache sem expiração nem limite**: o `IMap` nasce sem TTL e sem política de remoção; cresce até estourar o *heap* e derrubar os membros. Defina sempre.
- **Pausa longa de GC parece nó morto**: o cluster considera o membro falho, expulsa-o e reorganiza partições; ele volta e causa nova migração. Ajuste GC e heap, e revise os parâmetros de *heartbeat* com cuidado (aumentar só mascara).
- **Subir o `backup-count` "por garantia"** e esquecer que cada cópia ocupa memória igual ao original.
- **Cliente fora da rede dos membros** que dá timeout: o cliente *smart* tenta falar com **cada membro** pelo endereço anunciado. Configure `public-address` ou use cliente *unisocket*/conexão por balanceador conforme o caso.
- **Multicast em nuvem**: não funciona na maioria das redes virtuais. Use o plugin de descoberta da plataforma (Kubernetes, AWS, Azure, GCP) ou TCP/IP.
- **Membros que não se juntam**: `cluster-name` diferente, versão incompatível, porta bloqueada, RBAC faltando no Kubernetes, ou serviço não *headless*.
- **Mudar a classe serializada** com o cluster no ar: `ClassNotFound`, `HazelcastSerializationException` ou dados ilegíveis. Planeje evolução de esquema.
- **Entry processor lento ou com I/O** bloqueando a *thread* da partição e travando o mapa inteiro.
- **`get` + modificar + `put` em concorrência**: perde atualizações. Use entry processor, `replace(k, v, novo)` em laço, ou lock CP.
- **Tratar o Hazelcast como banco**: sem persistência configurada e sem outra fonte da verdade, uma queda total do cluster é perda total. Cache é descartável por definição.
- **Write-behind sem saber o que faz**: a escrita some se o cluster cair antes de gravar no banco.
- **Rolling update agressivo**: derrubar dois membros antes de a migração terminar apaga partições que só tinham um backup.
- **Split-brain com política de *merge* errada**: dados novos sobrescritos por dados velhos depois da fusão.
- **Near cache em mapa de escrita pesada**: invalidações constantes, sem ganho e com custo extra de memória.
- **Contar com `size()`, `keySet()` e `values()` como se fossem baratos** em mapas gigantes.
- **Exposição da porta 5701** na internet, sem TLS nem autenticação: qualquer um entra no cluster ou fala com ele.
- **Misturar versões de cliente e membro** fora da compatibilidade documentada.
- **Esquecer o `shutdown()`** no encerramento da app embutida: o membro some "abruptamente" e o cluster tem de se recuperar.

## Referências

- [Hazelcast Platform: documentação](https://docs.hazelcast.com/hazelcast/latest/)
- [Particionamento de dados](https://docs.hazelcast.com/hazelcast/latest/consistency-and-replication/replication-algorithm)
- [IMap e near cache](https://docs.hazelcast.com/hazelcast/latest/data-structures/map)
- [Serialização e formato Compact](https://docs.hazelcast.com/hazelcast/latest/serialization/serialization)
- [Entry processors](https://docs.hazelcast.com/hazelcast/latest/computing/entry-processor)
- [CP Subsystem](https://docs.hazelcast.com/hazelcast/latest/cp-subsystem/cp-subsystem)
- [Descoberta no Kubernetes](https://docs.hazelcast.com/hazelcast/latest/kubernetes/kubernetes-auto-discovery)
- [Hazelcast no Kubernetes (Helm e Operator)](https://docs.hazelcast.com/operator/latest/)
- [Integração com Spring](https://docs.hazelcast.com/hazelcast/latest/integrate/integrate-with-spring)
- [Spring Boot: suporte a Hazelcast](https://docs.spring.io/spring-boot/reference/io/hazelcast.html)
- [Spring Framework: abstração de cache](https://docs.spring.io/spring-framework/reference/integration/cache.html)
- [Hazelcast Cloud](https://hazelcast.com/products/viridian/)
- [Management Center](https://docs.hazelcast.com/management-center/latest/)
- [Guia rápido desta série](./01-guia-rapido.md)
