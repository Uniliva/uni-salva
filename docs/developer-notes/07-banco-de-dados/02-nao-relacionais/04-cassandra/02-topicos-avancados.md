---
title: "Apache Cassandra: tópicos avançados"
description: "Cassandra além do básico: modelagem, LSM-tree e compaction, tombstones, repair, nodetool, consistência e replicação, cloud (Keyspaces, Azure MI, Astra DB, K8s) e anti-padrões de produção."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [cassandra, banco-de-dados, nosql, compaction, repair, nodetool, cloud, kubernetes, aws, azure]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Cassandra em produção é sobre **três disciplinas**: **modelar por query** (partições pequenas, bem distribuídas, sem `ALLOW FILTERING`), **entender o motor** (LSM-tree, compaction, tombstones) e **operar com rotina** (`repair` em dia, monitoramento, backup testado). Na cloud, você escolhe entre serviços compatíveis (Amazon Keyspaces, Azure Managed Instance for Apache Cassandra, DataStax Astra DB) e rodar você mesmo (VMs ou Kubernetes com operator). Esta nota assume que você já leu o [guia rápido](./01-guia-rapido.md).
:::

## Dicas avançadas

### Modelagem: comece pelas queries

No relacional você modela as **entidades** e depois pergunta o que quiser. No Cassandra você lista as **perguntas** e desenha uma tabela para cada uma. Regras que seguram 90% dos projetos:

1. **Partition key** responde "onde está": ela precisa ser conhecida em toda consulta e **distribuir bem** a carga.
2. **Clustering key** responde "em que ordem e qual faixa": define a ordenação física dentro da partição.
3. **Tamanho de partição**: mire em partições que não cresçam sem limite. A documentação e a comunidade citam referências na ordem de dezenas a poucas centenas de MB e uma quantidade de linhas na casa das dezenas de milhares ou pouco mais; **não tome isso como lei**, meça com `nodetool tablehistograms` na sua carga.
4. **Desnormalize sem culpa**: o mesmo dado em várias tabelas, uma por query, é o desenho normal.

Exemplo: pedidos consultados de duas formas (por cliente e por status do dia). Duas tabelas, mesmo dado.

```sql title="uma tabela por query (desnormalização)"
-- Query 1: "últimos pedidos de um cliente"
CREATE TABLE pedidos_por_cliente (
  cliente_id uuid,
  criado_em  timestamp,
  pedido_id  uuid,
  total      decimal,
  status     text,
  PRIMARY KEY ((cliente_id), criado_em, pedido_id)
) WITH CLUSTERING ORDER BY (criado_em DESC, pedido_id ASC);

-- Query 2: "pedidos de um status em um dia" (o dia entra na partição:
-- é o bucket que impede a partição de crescer para sempre)
CREATE TABLE pedidos_por_status_dia (
  status    text,
  dia       date,
  criado_em timestamp,
  pedido_id uuid,
  cliente_id uuid,
  total     decimal,
  PRIMARY KEY ((status, dia), criado_em, pedido_id)
);
```

A aplicação grava nas duas tabelas. Para manter as cópias coerentes de forma atômica (no sentido de "todas ou nenhuma eventualmente"), use um *batch* **logado** só para esse caso, com poucas linhas.

```sql title="batch logado para tabelas desnormalizadas"
-- LOGGED BATCH garante que todas as escritas serão aplicadas (atomicidade
-- eventual), NÃO que serão mais rápidas. Mantenha o batch pequeno.
BEGIN BATCH
  INSERT INTO pedidos_por_cliente (cliente_id, criado_em, pedido_id, total, status)
  VALUES (<uuid-cliente>, toTimestamp(now()), <uuid-pedido>, 99.90, 'PAGO');
  INSERT INTO pedidos_por_status_dia (status, dia, criado_em, pedido_id, cliente_id, total)
  VALUES ('PAGO', toDate(now()), toTimestamp(now()), <uuid-pedido>, <uuid-cliente>, 99.90);
APPLY BATCH;
```

:::warning Batch não é otimização
Em bancos relacionais, juntar `INSERT`s num lote acelera. No Cassandra, um batch com **várias partições** só aumenta a carga do coordenador. Use batch para **consistência entre tabelas desnormalizadas**, não para "mandar mais rápido". Para volume, use escritas assíncronas paralelas pelo driver.
:::

### Tipos úteis e TTL

- **`uuid` e `timeuuid`**: `timeuuid` é um UUID que embute o tempo (ordenável), ótimo como clustering key de eventos.
- **Coleções (`list`, `set`, `map`)**: servem para pouca coisa por linha; coleções grandes são lentas e geram tombstones ao serem sobrescritas inteiras.
- **UDT (*user defined type*)**: agrupa campos num tipo (um endereço, por exemplo). Prefira `frozen` quando possível.
- **`counter`**: contadores distribuídos, com restrições (tabela só de contadores, sem TTL). Úteis, porém delicados.
- **TTL**: faz o dado expirar sozinho, por linha ou como padrão da tabela.

```sql title="TTL padrão na tabela: dados expiram sozinhos"
-- default_time_to_live em segundos (aqui, 30 dias)
-- Combinado com TWCS (veja a seção de compaction), é o padrão ouro para séries temporais
CREATE TABLE leituras_por_sensor_dia (
  sensor_id text,
  dia       date,
  ts        timestamp,
  valor     double,
  PRIMARY KEY ((sensor_id, dia), ts)
) WITH CLUSTERING ORDER BY (ts DESC)
  AND default_time_to_live = 2592000
  AND compaction = {
    'class': 'TimeWindowCompactionStrategy',
    'compaction_window_unit': 'DAYS',
    'compaction_window_size': 1
  };
```

### Por dentro: o caminho de escrita e leitura (LSM-tree)

O Cassandra é uma **LSM-tree** (*log-structured merge-tree*). Ideia central: **nunca altere no lugar, sempre acrescente**.

```mermaid
flowchart LR
    W[Escrita] --> CL[(Commitlog<br/>durabilidade)]
    W --> MT[Memtable<br/>em memória]
    MT -->|flush| SS1[(SSTable 1)]
    MT -->|flush| SS2[(SSTable 2)]
    SS1 --> CP{Compaction}
    SS2 --> CP
    CP --> SS3[(SSTable maior)]
```

1. A escrita vai para o **commitlog** (disco, sequencial; garante que nada se perde num crash) e para a **memtable** (memória).
2. Quando a memtable enche, ela é descarregada (*flush*) como uma **SSTable**: um arquivo **imutável**, ordenado por chave.
3. Com o tempo existem muitas SSTables. A **compaction** em segundo plano as funde, descartando versões antigas e dados expirados.
4. A **leitura** consulta a memtable e as SSTables que podem ter a chave, usando **Bloom filter** (para descartar arquivos rapidamente), índices de partição e *cache*, e **mescla** os resultados pelo timestamp mais recente.

Consequência prática: escrita é barata e leitura paga a conta de ter muitas SSTables. Por isso a estratégia de compaction importa.

### Estratégias de compaction

| Estratégia | Boa para | Cuidado |
| ---------- | -------- | ------- |
| **STCS** (*SizeTiered*, a padrão) | carga de escrita pesada e uso geral | pode precisar de bastante espaço livre em disco durante a compactação; leituras tocam mais arquivos |
| **LCS** (*Leveled*) | cargas com **muita leitura** e atualizações, que querem poucas SSTables por leitura | mais I/O de compactação constante |
| **TWCS** (*TimeWindow*) | **séries temporais** com TTL, dados que não são atualizados depois | não misture escritas antigas e novas na mesma janela; evite deletes manuais e *repair* que reescreva janelas antigas |
| **UCS** (*Unified*) | estratégia nova e configurável (Cassandra 5.0), que pode se comportar como as anteriores | confira a documentação da sua versão antes de adotar em produção |

```sql title="trocando a estratégia de compaction de uma tabela"
-- Efeito: novas compactações seguem a nova estratégia; dados antigos
-- são reorganizados aos poucos. Teste em ambiente parecido antes.
ALTER TABLE leituras_por_sensor
  WITH compaction = {'class': 'TimeWindowCompactionStrategy',
                     'compaction_window_unit': 'DAYS',
                     'compaction_window_size': 1};
```

### Tombstones: o custo escondido do DELETE

Como as SSTables são imutáveis, **apagar é escrever uma lápide** (*tombstone*) dizendo "isto foi apagado em tal timestamp". Ela precisa viver pelo menos até o `gc_grace_seconds` (padrão de 10 dias, **confira na sua versão**) para garantir que todas as réplicas recebam a notícia, antes de a compaction poder descartá-la de vez.

O que gera tombstone: `DELETE`, `UPDATE` que seta `null`, `INSERT` com valor `null` explícito, TTL expirado e sobrescrita de coleções inteiras.

O problema aparece na **leitura**: uma consulta que atravessa milhares de tombstones precisa processá-los todos. O Cassandra tem limites configuráveis (`tombstone_warn_threshold` e `tombstone_failure_threshold`) que avisam e depois **abortam** a consulta.

```sql title="alternativas a deletar linha por linha"
-- Em vez de apagar milhões de linhas de uma partição,
-- modele para apagar uma partição inteira (um único tombstone de partição)
-- ou deixe o TTL e o TWCS descartarem janelas inteiras de arquivos.
DELETE FROM leituras_por_sensor_dia
WHERE sensor_id = 'sensor-01' AND dia = '2026-11-01';
```

:::danger Cuidado com o gc_grace_seconds
Reduzir `gc_grace_seconds` para "limpar mais rápido" sem garantir que o `repair` rode dentro desse prazo permite **ressuscitar dados apagados** (*zombie data*): uma réplica que perdeu o tombstone devolve o dado antigo. O `repair` precisa completar em menos tempo que o `gc_grace_seconds`.
:::

### Consistência, replicação e topologia

- **RF** define quantas cópias existem; a **consistência** define quantas precisam responder. São coisas diferentes.
- Com `NetworkTopologyStrategy`, você diz o RF por datacenter. É a estratégia de produção (a `SimpleStrategy` ignora topologia e serve para estudo).
- **`LOCAL_QUORUM`** é o campeão em multi-datacenter: maioria no datacenter local, sem esperar a rede entre regiões.
- Regra de leitura forte: `R + W > RF`. Com RF 3, `QUORUM` na escrita e na leitura garante ler a última escrita (para quem escreve e lê com esses níveis).
- O **snitch** informa ao Cassandra em que datacenter e rack cada nó está, para que as réplicas se espalhem por racks/zonas e sobrevivam à queda de um deles. Em cloud, use um snitch compatível com a topologia (confira o recomendado para a sua versão).

```sql title="keyspace de produção: dois datacenters, RF 3 em cada"
-- Os nomes dc1 e dc2 precisam bater com os datacenters que o snitch informa
CREATE KEYSPACE IF NOT EXISTS pedidos
  WITH replication = {
    'class': 'NetworkTopologyStrategy',
    'dc1': 3,
    'dc2': 3
  };
```

#### Como o dado se recupera sozinho

Além do `repair` (manual ou agendado), três mecanismos mantêm as réplicas coerentes:

| Mecanismo | O que faz |
| --------- | --------- |
| **Hinted handoff** | se uma réplica está fora, o coordenador guarda uma "dica" e a entrega quando ela volta (por tempo limitado) |
| **Read repair** | em certas leituras, divergências entre réplicas são detectadas e corrigidas |
| **Anti-entropy repair** (`nodetool repair`) | compara os dados entre réplicas (com árvores de Merkle) e sincroniza o que diverge |

Os dois primeiros ajudam, mas **não substituem o repair**.

### Gossip em duas linhas

Cada nó troca mensagens de estado com alguns outros nós a cada segundo, e a informação se espalha como boato pelo cluster. Daí vêm os estados `UN` (*Up/Normal*), `DN` (*Down/Normal*), `UJ` (*Joining*), `UL` (*Leaving*) que você vê no `nodetool status`. Os **seeds** são só pontos de entrada para um nó novo descobrir o anel (não são "mestres").

### nodetool: o canivete de operação

O `nodetool` fala com um nó via JMX. O básico para o dia a dia:

```shell title="nodetool: diagnóstico básico"
# Visão do anel: estado (UN/DN), carga, % do dado que cada nó possui, rack
nodetool status

# Informações do nó local: uptime, heap, cache, carga
nodetool info

# Fila de threads: tarefas pendentes ou bloqueadas indicam sobrecarga
nodetool tpstats

# Compactações em andamento e pendentes
nodetool compactionstats

# Estatísticas por tabela (tamanho, leituras, escritas, tombstones por leitura)
nodetool tablestats <keyspace>.<tabela>

# Distribuição de tamanho de partição e de latência por tabela
nodetool tablehistograms <keyspace> <tabela>
```

```shell title="nodetool: operações de manutenção"
# Descarrega as memtables em SSTables (use antes de snapshot/parada)
nodetool flush

# Snapshot: cópia leve (hard links) dos arquivos da tabela
nodetool snapshot -t <nome-do-snapshot> <keyspace>

# Esvazia o nó: para de aceitar escritas e faz flush (use antes de desligar)
nodetool drain

# Remove um nó que está saindo de forma ordenada (executado no próprio nó)
nodetool decommission
```

:::tip Docker: nodetool direto no container
No ambiente local, rode assim: `docker exec -it uni-cassandra nodetool status`. Se o nó ainda estiver subindo, o comando falha, e é só esperar.
:::

### Repair: a manutenção que você não pode pular

O `repair` sincroniza réplicas que divergiram (nó que ficou fora, dica perdida, etc.). É obrigatório rodar **dentro do `gc_grace_seconds`** para evitar dados ressuscitados.

```shell title="repair incremental e pelo intervalo primário"
# -pr: repara só os intervalos de token "primários" deste nó
# Rode em CADA nó do cluster, um por vez, para cobrir tudo sem repetir trabalho
nodetool repair -pr <keyspace>

# Em versões recentes o repair incremental é o padrão; confira as opções
# disponíveis na sua versão com:
nodetool help repair
```

Pontos de atenção:

- Faça **um nó por vez** e fora do pico; o repair consome I/O e CPU.
- Em vez de agendar na mão com cron, considere ferramentas de orquestração, como o **Cassandra Reaper**, que distribui e controla os reparos por segmentos.
- Desde a versão 5.0 há também o **Auto Repair** nativo, em evolução. Confira a documentação da versão que você usa antes de depender dele.
- **Repair em tabela TWCS** pede cuidado, porque pode misturar dados entre janelas.

### Segurança e acesso

```text
# cassandra.yaml (trecho): ligue autenticação e autorização
authenticator: PasswordAuthenticator
authorizer: CassandraAuthorizer

# Criptografia em trânsito: cliente-nó e nó-nó (configure os keystores)
client_encryption_options:
  enabled: true
  keystore: <caminho-do-keystore>
  keystore_password: <senha-do-keystore>
```

- Depois de ligar a autenticação, **troque a senha do superusuário padrão** e crie usuários/roles por aplicação com `GRANT` mínimo.
- O keyspace `system_auth` deve ter **RF maior que 1** (e igual ao do cluster, em geral), senão a perda de um nó pode impedir logins.
- Portas: **9042** (CQL, clientes), **7000/7001** (comunicação entre nós; 7001 é a com TLS), **7199** (JMX). Nunca exponha as de nó nem a JMX na internet.

### Backup

- **Snapshots** (`nodetool snapshot`) são rápidos e baratos, mas ficam **no mesmo disco**: copie-os para fora do nó (objeto/bucket).
- **Incremental backup** e **commitlog archiving** permitem restaurar até um ponto no tempo, com mais trabalho operacional.
- Ferramentas como **Medusa** (backup para armazenamento de objetos) facilitam a rotina.
- O restore é um **processo**: copiar SSTables de volta e usar `nodetool refresh` ou `sstableloader`. **Ensaie** antes do incidente.

## Usando na cloud

### O que cada serviço oferece

| Serviço | O que é | Observação |
| ------- | ------- | ---------- |
| **Amazon Keyspaces (for Apache Cassandra)** | serviço **serverless** da AWS que fala CQL e aceita os drivers Cassandra | **não é o Cassandra** por baixo: é uma implementação compatível, com diferenças e limites próprios |
| **Azure Managed Instance for Apache Cassandra** | **Cassandra de verdade**, com clusters provisionados e gerenciados pela Azure (patches, escala, monitoramento básico) | você ainda pensa em nós, SKUs, datacenters e `repair`, só que com apoio da plataforma |
| **DataStax Astra DB** | Cassandra como serviço (DBaaS) da DataStax, em várias nuvens, com modalidade serverless | oferece extras da DataStax (APIs, busca vetorial, entre outros); confira o que é exclusivo |
| **Self-hosted em VMs** | você instala e opera o Apache Cassandra | controle total, responsabilidade total |
| **Self-hosted no Kubernetes com operator** | **K8ssandra** e o **cass-operator** (e opções de outros fornecedores) automatizam o ciclo de vida no cluster | exige maturidade em Kubernetes, storage e rede |

Todos entendem **CQL**, mas a **compatibilidade não é total**: recursos, tipos de consistência aceitos, *batches*, TTL, LWT e limites de tamanho variam. **Leia a página de compatibilidade do serviço antes de migrar**.

### Gerenciado ou self-hosted?

| Critério | Gerenciado | Self-hosted (VM/Kubernetes) |
| -------- | ---------- | --------------------------- |
| Repair, patch, escala, failover | em maior ou menor grau, pela plataforma | você monta e opera |
| Controle fino (compaction, JVM, `cassandra.yaml`) | limitado ou inexistente (Keyspaces e Astra não expõem) | total |
| Previsibilidade de custo | varia: serverless cobra por uso, provisionado cobra por capacidade | custo de infra mais custo de gente |
| Custo em escala muito grande | pode pesar bastante | pode compensar, com time dedicado |
| Portabilidade | depende do serviço | máxima |

Regra prática: **se o time não tem quem opere Cassandra, vá de gerenciado**. Cassandra mal operado é pior do que Cassandra caro.

### Alta disponibilidade e multi-região

- **Self-hosted**: RF 3, espalhado em **3 zonas/racks** por datacenter, e `LOCAL_QUORUM` na aplicação. Para multi-região, um datacenter por região com `NetworkTopologyStrategy`.
- **Amazon Keyspaces**: a replicação dentro da região é gerenciada; para multi-região existe replicação entre regiões. Confira o modelo de consistência e os níveis suportados na documentação.
- **Azure Managed Instance**: pode estender o cluster com datacenters em outras regiões; **a rede e a replicação cruzada são responsabilidade do projeto**.
- **Astra DB**: oferece opções multi-região conforme o plano e a nuvem. Verifique no console e na documentação do plano.

### Custos: o que olhar

Não existe tabela de preço que dure; use sempre o **calculador oficial** de cada serviço com **o seu** padrão de uso.

- **Serverless (Keyspaces, Astra)**: costuma cobrar por **leitura, escrita e armazenamento**. Consultas que varrem partições grandes saem caro, e o desenho da chave afeta diretamente a conta. Há modos sob demanda e provisionado em alguns serviços; compare.
- **Provisionado (Azure MI, self-hosted)**: você paga por **nós ligados 24x7**, disco, rede entre zonas/regiões e backup. RF 3 triplica o armazenamento.
- **Tráfego entre regiões e zonas** pesa em multi-datacenter.
- **Ambientes de dev/teste esquecidos** ligados queimam dinheiro.

### Lock-in

- **Apache Cassandra puro** (self-hosted ou Azure MI) é o mais portátil: dados e drivers são os mesmos em qualquer lugar.
- **Keyspaces e Astra** falam CQL, mas têm APIs, limites e recursos próprios; migrar **para fora** exige validar que a sua modelagem e o seu uso de recursos continuam funcionando em um Cassandra "de verdade".
- Para manter a saída aberta: use **CQL padrão**, evite recursos exclusivos do provedor no código de negócio, mantenha **migrações de schema versionadas** e faça exportações periódicas (por exemplo, com ferramentas de *bulk load/unload*).

### Self-hosted com operator no Kubernetes

Operators resolvem a parte chata (criar nós, expandir, trocar volumes, rolling restart). O **K8ssandra** reúne cass-operator, Reaper (repair), Medusa (backup) e monitoramento; o **cass-operator** sozinho gerencia o ciclo de vida do datacenter. O recurso central é um **CassandraDatacenter**.

```yaml title="cassandra-datacenter.yaml (esqueleto conceitual)"
# Esboço ilustrativo com cass-operator. Os campos e versões mudam entre
# releases: copie o exemplo atualizado da documentação oficial, não deste trecho.
apiVersion: cassandra.datastax.com/v1beta1
kind: CassandraDatacenter
metadata:
  name: dc1
spec:
  clusterName: <nome-do-cluster>
  serverType: cassandra
  serverVersion: "<versao-fixa>"      # fixe a versão
  size: 3                              # número de nós (um por rack/zona, idealmente)
  storageConfig:
    cassandraDataVolumeClaimSpec:
      storageClassName: <storage-class-de-disco-rapido>
      accessModes: ["ReadWriteOnce"]
      resources:
        requests:
          storage: <tamanho-do-disco>
  config:
    jvm-server-options:
      initial_heap_size: "<heap>"
      max_heap_size: "<heap>"
```

Cuidados específicos em Kubernetes:

- **StorageClass com disco rápido** (de preferência SSD/NVMe local ou de alto IOPS). Disco lento mata Cassandra.
- **Anti-afinidade**: um pod do Cassandra por nó do Kubernetes e espalhados por zonas.
- **Requests e limits de memória** consistentes com o heap: se o limite do pod for apertado, o *OOM killer* derruba o nó.
- **Rolling update um nó por vez**, esperando o anterior ficar saudável (`nodetool status` em `UN`).

## Boas práticas

| Área | Checklist |
| ---- | --------- |
| Modelagem | uma tabela por query; partition key com boa distribuição; bucket de tempo para evitar partições enormes; sem `ALLOW FILTERING` |
| Escrita | consultas preparadas; escritas assíncronas em paralelo; batch só para consistência entre tabelas, pequeno e de uma partição quando possível |
| Consistência | `LOCAL_QUORUM` como padrão em multi-DC; saiba qual nível cada fluxo exige; `R + W > RF` onde precisa ler o que escreveu |
| Replicação | `NetworkTopologyStrategy` com RF 3 por datacenter; réplicas distribuídas em racks/zonas |
| Deletes | preferir TTL e expiração de partições inteiras; monitorar tombstones por leitura |
| Compaction | estratégia escolhida pelo padrão de acesso (TWCS para séries temporais com TTL); espaço livre de sobra no disco |
| Repair | rotina automatizada (Reaper ou equivalente), concluída dentro do `gc_grace_seconds` |
| Segurança | autenticação e autorização ligadas; TLS cliente-nó e nó-nó; JMX e portas de nó fechadas; roles por aplicação |
| Backup | snapshots copiados para fora do nó; restore ensaiado e cronometrado |
| Observabilidade | latência p99 por tabela, `tpstats` (tarefas pendentes), compactações pendentes, tombstones, uso de heap e GC, disco |
| Operação | versão fixa; upgrades em rolling, um nó por vez, ensaiados em ambiente parecido; NTP em todos os nós |
| Cloud | confirmar compatibilidade CQL do serviço; custo revisado todo mês; plano de saída documentado |

## Armadilhas clássicas em produção

- **`ALLOW FILTERING` "só para essa consulta"**: funciona no teste com 1000 linhas e derruba o cluster com 1 bilhão. Crie a tabela certa.
- **Partição gigante / partição quente**: chave com pouca variedade (`status`, `pais`) concentra tudo em poucos nós; chave sem bucket de tempo cresce sem fim. Sintomas: latência alta em poucas chaves, *warnings* de partição grande nos logs e GC pesado.
- **Deletes em excesso**: tratar tabela como fila (inserir, ler, apagar) enche de tombstones; as leituras ficam cada vez mais lentas até estourar o limite de falha.
- **Pular o `repair`**: dados divergentes entre réplicas e, depois do `gc_grace_seconds`, **dados apagados que reaparecem**.
- **`ALL` por todo lado**: um único nó fora e a operação falha. Use `QUORUM` ou `LOCAL_QUORUM` e aceite o trade-off.
- **`ONE` onde precisava ler o que acabou de escrever**: leitura devolve valor antigo. Confira `R + W > RF`.
- **Batch grande com várias partições**: sobrecarrega o coordenador e dispara avisos de tamanho do batch.
- **Índice secundário em coluna de alta cardinalidade** (ou numa tabela imensa): consulta vira varredura de nós. Prefira tabela dedicada.
- **Coleções enormes** ou sobrescritas inteiras de coleção a cada update: tombstones e leituras lentas.
- **Heap grande demais ou pequeno demais**: heap enorme causa pausas longas de GC; pequeno causa pressão e OOM. Ajuste com métricas, não por impulso.
- **Disco quase cheio**: compaction precisa de espaço livre (principalmente com STCS). Disco cheio pode travar o nó. Mantenha folga e alerta.
- **Subir ou remover vários nós ao mesmo tempo**: o *bootstrap* concorrente causa inconsistências. Um por vez.
- **Relógios dessincronizados**: o "último escritor vence" usa timestamp; relógio errado faz a escrita nova perder para a antiga.
- **Usar o Cassandra como banco relacional**: tentar replicar `JOIN` e transações na aplicação gera um sistema frágil. Se o domínio é relacional, use um relacional.
- **Migrar para o serviço gerenciado sem ler a página de compatibilidade**: recursos que você usa podem não existir lá.
- **Upgrade de versão major sem ensaio**: leia o *NEWS* e o guia de upgrade, atualize nó a nó e valide com tráfego real simulado.

## Referências

- [Documentação oficial do Apache Cassandra](https://cassandra.apache.org/doc/latest/)
- [Arquitetura: dinâmica de escrita, leitura e compaction](https://cassandra.apache.org/doc/latest/cassandra/architecture/index.html)
- [Estratégias de compaction](https://cassandra.apache.org/doc/latest/cassandra/managing/operating/compaction/index.html)
- [Repair](https://cassandra.apache.org/doc/latest/cassandra/managing/operating/repair.html)
- [nodetool](https://cassandra.apache.org/doc/latest/cassandra/managing/tools/nodetool/nodetool.html)
- [Amazon Keyspaces](https://docs.aws.amazon.com/keyspaces/)
- [Azure Managed Instance for Apache Cassandra](https://learn.microsoft.com/azure/managed-instance-apache-cassandra/)
- [DataStax Astra DB](https://docs.datastax.com/en/astra-db-serverless/index.html)
- [K8ssandra](https://k8ssandra.io/)
- [cass-operator](https://github.com/k8ssandra/cass-operator)
- [Cassandra Reaper](https://cassandra-reaper.io/)
- [Medusa (backup)](https://github.com/thelastpickle/cassandra-medusa)
- [ScyllaDB](https://www.scylladb.com/)
