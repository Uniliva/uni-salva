---
title: "Memcached: tópicos avançados"
description: "Memcached além do básico: slab allocator, evicção, estatísticas, sharding no cliente, protocolo meta, segurança, stampede e como rodar em ElastiCache e Memorystore sem tomar susto."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [memcached, cache, slab-allocator, sharding, cloud, aws, azure, gcp, elasticache, memorystore]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Em produção, o Memcached vive de três coisas: **entender como ele usa a memória** (slabs e LRU), **monitorar `stats`** (hits, misses, evictions) e **desenhar o cliente** (sharding consistente, pool de conexões, proteção contra *stampede*). Na cloud, o caminho comum é o serviço gerenciado (ElastiCache for Memcached na AWS e Memorystore for Memcached no GCP). No Azure, não há um serviço gerenciado de Memcached equivalente; veja a seção de cloud. Esta nota assume que você já leu o [guia rápido](./01-guia-rapido.md).
:::

## Dicas avançadas

### Como a memória funciona: slab allocator

Se o Memcached usasse `malloc`/`free` para cada item, a memória fragmentaria rapidamente. Em vez disso, ele pré-divide a memória em **páginas** (de 1 MB, por padrão) e cada página é fatiada em pedaços de **um tamanho fixo**, formando uma **classe de slab**. Cada item vai para a menor classe em que cabe.

```mermaid
flowchart TB
    M[Memória total -m] --> P1[Páginas de 1 MB]
    P1 --> C1[Classe 1: chunks de ~96 bytes]
    P1 --> C2[Classe 2: chunks maiores]
    P1 --> C3[Classe N: chunks ainda maiores]
    C1 --> I1[Item pequeno]
    C3 --> I3[Item grande]
```

Os tamanhos das classes crescem por um **fator** (`-f`, padrão `1.25`). Isso tem um preço: um item de 100 bytes que cai num chunk de 120 bytes desperdiça 20. Esse desperdício interno é a troca por zero fragmentação.

```shell title="ajustando o crescimento das classes"
# -f 1.10 -> classes mais próximas entre si (menos desperdício por item,
#            porém mais classes). Teste com o SEU perfil de tamanho de valor.
# -n 48   -> tamanho mínimo de espaço para chave+valor+flags em cada chunk
memcached -m 1024 -f 1.10 -n 48
```

Cada item também carrega um cabeçalho com metadados (ponteiros do LRU, TTL, tamanho etc.), então o espaço útil é menor que o `-m` sugere. Para achar a sobrecarga real da sua versão, meça com seus próprios dados em vez de confiar em números de blog.

:::warning Calcificação de slabs
Quando o perfil de tamanhos muda com o tempo (por exemplo, valores que eram de 200 bytes agora têm 2 KB), as páginas já estão presas às classes antigas. Você pode ter muita memória "parada" em uma classe e evicção forçada em outra. As versões 1.5 e 1.6 têm um *slab automover* que realoca páginas em segundo plano, mas vale monitorar `stats slabs` e `stats items`.
:::

### Evicção e LRU

Quando a memória acaba, o Memcached descarta itens menos usados **dentro da classe de slab** do item novo. Isso significa que o "mais antigo do cache inteiro" não é necessariamente o despejado: é o mais antigo daquela classe.

As versões modernas usam um **LRU segmentado** (áreas *hot*, *warm* e *cold*) com uma thread de manutenção, para reduzir contenção de locks e melhorar a taxa de acerto. Você normalmente não precisa mexer, mas vale saber que `evictions` altos significam: falta memória, TTL longo demais ou valores grandes demais.

### Lendo o `stats`

```shell title="estatísticas gerais"
printf 'stats\r\nquit\r\n' | nc localhost 11211
```

Os contadores que mais importam:

| Estatística | O que mostra | Sinal de alerta |
| ----------- | ------------ | --------------- |
| `get_hits` / `get_misses` | acertos e erros de leitura | taxa de acerto baixa e caindo |
| `evictions` | itens descartados por falta de memória | crescendo continuamente |
| `curr_items` / `bytes` | quantos itens e quanto espaço usam | `bytes` perto de `limit_maxbytes` |
| `curr_connections` | conexões abertas agora | perto do limite `-c` |
| `listen_disabled_num` | vezes em que o limite de conexões foi atingido | qualquer valor acima de 0 merece investigação |
| `cmd_get` / `cmd_set` | volume de leituras e escritas | mudança brusca de proporção |
| `threads` | número de threads de trabalho | diferente do esperado |

Para ir mais fundo:

```text title="subcomandos de stats"
stats settings   -> configuração em uso (confirma -m, -t, -c, -I...)
stats slabs      -> uso por classe de slab
stats items      -> itens, idade e evicções por classe
stats sizes      -> distribuição de tamanhos de itens (pode ser pesado; leia a doc antes de usar em produção)
```

A taxa de acerto é `get_hits / (get_hits + get_misses)`. Exporte esses contadores para o Prometheus (por exemplo, com o `memcached_exporter`) ou para o monitoramento da sua cloud.

### Sharding no cliente e *consistent hashing*

O servidor não sabe de outros servidores. A distribuição é inteiramente do cliente:

- **Hash simples (módulo)**: `servidor = hash(chave) % N`. Fácil, mas ao adicionar ou remover um nó, **quase todas as chaves mudam de lugar**, e o cache vira uma peneira.
- **Consistent hashing** (por exemplo, o algoritmo **ketama**): os nós ocupam posições num anel, e adicionar/remover um nó move só uma fração das chaves (algo na ordem de `1/N`).

```python title="sharding no cliente com pymemcache"
from pymemcache.client.hash import HashClient

# Lista de nós do cluster; o cliente decide onde cada chave mora.
servidores = [
    ("<host-1>", 11211),
    ("<host-2>", 11211),
    ("<host-3>", 11211),
]

cache = HashClient(
    servidores,
    use_pooling=True,          # reaproveita conexões
    ignore_exc=True,           # se um nó cair, trata como miss em vez de estourar exceção
    # hasher=...               # confira na doc da versão como ativar consistent hashing
)

cache.set("usuario:42", "dados", expire=300)
print(cache.get("usuario:42"))
```

:::warning Todos os clientes precisam concordar
Todos os serviços que leem e escrevem as mesmas chaves devem usar **a mesma lista de servidores, na mesma ordem, com o mesmo algoritmo de hash**. Se um serviço em Java e outro em Python usarem hashes diferentes, cada um "enxerga" um cache diferente e a taxa de acerto despenca sem nenhum erro aparente.
:::

Alternativas ao sharding embutido na biblioteca: colocar um **proxy** na frente (**mcrouter**, **twemproxy**). Eles centralizam roteamento, e o mcrouter também oferece replicação e *failover* entre pools. Nas versões recentes, o próprio Memcached inclui um proxy interno, ainda em evolução; verifique o estado na documentação da sua versão.

### Protocolo: texto, meta e binário

- **Protocolo de texto clássico**: `get`, `set`, `cas` etc., como no guia rápido. Simples e depurável com `nc`.
- **Comandos meta (1.6+)**: `mg` (meta get), `ms` (meta set), `md` (meta delete), `ma` (meta arithmetic), `mn` (meta no-op). Usam *flags* para pedir só o que você quer (valor, TTL restante, tamanho etc.) e permitem recursos úteis contra *stampede* (veja abaixo).
- **Protocolo binário**: legado e em desuso; prefira o meta.

```text title="exemplo de meta get e meta set"
ms usuario:42 5 T300
dados
HD
mg usuario:42 v t
VA 5 t298
dados
```

Aqui, `ms ... 5 T300` grava 5 bytes com TTL 300; `mg ... v t` pede o valor (`v`) e o TTL restante (`t`). A sintaxe e as respostas exatas variam um pouco entre versões, então confirme no `protocol.txt` da versão que você usa.

### Evitando *cache stampede* (a "manada")

Quando uma chave popular expira, centenas de requisições dão *miss* ao mesmo tempo e **todas** vão ao banco recalcular. Defesas:

- **Lock com `add`**: só quem conseguir `add` da chave `lock:<chave>` recalcula; os outros esperam um pouco e tentam o cache de novo.
- **TTL com *jitter***: some um valor aleatório ao TTL para que chaves criadas juntas não expirem juntas.
- **Renovação antecipada**: renove em segundo plano antes de expirar.
- **Comandos meta**: com *flags* de *recache* e de itens obsoletos (*stale*), um cliente pode ser escolhido para recalcular enquanto os demais recebem o valor antigo por mais um instante. Veja o `protocol.txt`.

```python title="trava simples com add"
import random, time

def buscar_com_trava(cache, chave, calcular, ttl=300):
    valor = cache.get(chave)
    if valor is not None:
        return valor

    # add só funciona se a chave de trava NÃO existir: vence quem chegar primeiro
    ganhei = cache.add(f"lock:{chave}", b"1", expire=10, noreply=False)
    if ganhei:
        valor = calcular()
        # jitter: espalha as expirações para não expirar tudo junto
        cache.set(chave, valor, expire=ttl + random.randint(0, 30))
        cache.delete(f"lock:{chave}")
        return valor

    # Perdi a corrida: espera um instante e tenta o cache de novo
    time.sleep(0.05)
    return cache.get(chave) or calcular()
```

### Invalidação por versão de namespace

Memcached não apaga "por prefixo". O truque: guardar um número de versão por grupo e colocá-lo na chave. Para invalidar o grupo, incremente a versão; as chaves antigas somem sozinhas pelo TTL/LRU.

```python title="invalidação por namespace"
def chave_produto(cache, produto_id):
    # Versão atual do grupo "produtos" (cria com 1 se não existir)
    cache.add("ns:produtos", b"1", expire=0)
    versao = cache.get("ns:produtos").decode()
    return f"produtos:v{versao}:{produto_id}"

def invalidar_produtos(cache):
    # Incrementa a versão: todas as chaves "produtos:v<antiga>:*" ficam órfãs
    cache.incr("ns:produtos", 1)
```

### Segurança

Por padrão, não há autenticação nem criptografia. O que fazer:

- **Escute só onde precisa**: `-l 127.0.0.1` ou a interface privada. Nunca `0.0.0.0` exposto na internet.
- **Desligue UDP** se não usa: `-U 0` (versões recentes já desligam por padrão). Servidores abertos com UDP foram usados em ataques de amplificação.
- **Firewall / security group** liberando só os clientes legítimos.
- **SASL** (`-S`) exige autenticação, mas depende de compilação com suporte e usa o protocolo binário; verifique se sua versão e imagem suportam.
- **TLS** existe nas versões modernas se compilado com suporte (`--enable-tls` no build; confira a flag exata na documentação); na cloud, geralmente é só um checkbox.
- **Dados sensíveis**: não guarde em texto puro o que você não colocaria num log. Cache é lugar de dado derivado.

### Memória estendida (extstore)

Em versões novas, o **extstore** permite guardar valores maiores em **SSD/flash**, mantendo chaves e metadados na RAM. É uma forma de ter um cache muito maior com custo menor, sem virar persistência: continua sendo cache. É recurso para quem já domina o básico; leia a página específica na documentação oficial antes de ativar.

## Usando na cloud

### Panorama dos serviços

| Cloud | Serviço | Observação |
| ----- | ------- | ---------- |
| **AWS** | **Amazon ElastiCache** com engine Memcached | cluster de nós, *Auto Discovery*, dentro da VPC; há também ElastiCache Serverless (confira se sua região e versão oferecem Memcached) |
| **GCP** | **Memorystore for Memcached** | instâncias com vários nós, rede privada, descoberta de nós por endpoint |
| **Azure** | **sem serviço gerenciado de Memcached** | o serviço de cache gerenciado do Azure é baseado em Redis (Azure Cache for Redis / Azure Managed Redis); para Memcached, rode você mesmo em VM, AKS ou use uma oferta de terceiros |

:::warning Confirme antes de planejar
Produtos de cloud mudam rápido: versões suportadas, limites de nós, regiões e até a existência do serviço. Antes de decidir, confira a página oficial de cada um (links nas referências) e a calculadora de preços do provedor.
:::

### O que os serviços gerenciados entregam

- **Provisionamento e patches**: você escolhe tamanho e quantidade de nós; o provedor cuida do SO e do software.
- **Rede privada**: ficam dentro da sua VPC, sem IP público. O acesso é por *security group* ou regras de firewall.
- **Descoberta de nós** (*Auto Discovery*): em vez de uma lista fixa de IPs, você conecta no **endpoint de configuração** e o cliente descobre os nós atuais. No ElastiCache, isso costuma exigir um cliente compatível (como o *ElastiCache Cluster Client* para algumas linguagens) ou bibliotecas que suportem a descoberta.
- **Métricas** no monitoramento da própria cloud (CloudWatch no ElastiCache, Cloud Monitoring no Memorystore): hit rate, evictions, conexões, CPU, memória.
- **Parâmetros ajustáveis** por *parameter group* (ElastiCache) ou parâmetros da instância (Memorystore): fator de crescimento, tamanho máximo de item, entre outros. Confira a lista no serviço.

### Gerenciado vs self-hosted

| Critério | Gerenciado (ElastiCache / Memorystore) | Self-hosted (VM, Kubernetes) |
| -------- | --------------------------------------- | ---------------------------- |
| Operação | quase zero | você cuida de SO, patch, monitoramento |
| Controle de versão e flags | limitado ao que o serviço expõe | total (`-f`, `-I`, extstore, proxy etc.) |
| Alta disponibilidade | nós em várias zonas, mas **sem replicação de dados** no Memcached | você monta (mcrouter, múltiplos pools) |
| Custo | paga pelo nó provisionado, mesmo ocioso | paga pela VM; esforço humano à parte |
| Lock-in | baixo: o protocolo é aberto, mas a descoberta de nós é específica | nenhum |
| Segurança | rede privada e opções de TLS do serviço | tudo por sua conta |

### Alta disponibilidade: o que esperar de verdade

Memcached **não replica dados**. Os serviços gerenciados distribuem os nós entre zonas de disponibilidade para limitar o estrago, mas se um nó cair, **as chaves dele somem** e o nó volta vazio. O desenho correto é aceitar isso:

- Use **vários nós menores** em vez de um grande: perder um nó perde uma fração do cache.
- A aplicação precisa **suportar cache frio** e proteger o banco (limites, filas, trava contra *stampede*).
- Se você realmente precisa de replicação e *failover* automático, esse é um argumento a favor de Redis/Valkey gerenciado.

### Custos

- Você paga **por nó e por hora**, e o tamanho do nó define a memória disponível. Consulte a página de preços e use a calculadora oficial; não dá para estimar de cabeça.
- Fique atento a **tráfego entre zonas/regiões**: um cliente em outra zona do mesmo provedor pode gerar transferência cobrada.
- Dimensionar certo significa olhar `evictions` e `bytes` reais, e não "chutar um tamanho grande por garantia".
- Reserva de capacidade (*reserved nodes*, descontos por compromisso) existe em alguns provedores; avalie só depois de estabilizar o uso.

### Lock-in

O protocolo do Memcached é aberto e simples, então **trocar de provedor é fácil**: o código quase não muda. O lock-in real está em: *Auto Discovery* específico do provedor, nomes de parâmetros, rede/IAM/monitoramento e Terraform/CloudFormation que você escreveu. Mantenha uma camada fina de acesso ao cache na aplicação e configure os endpoints por variável de ambiente.

## Boas práticas

Checklist para colocar em produção:

- [ ] A aplicação funciona (mais lenta, mas funciona) com o cache **vazio**.
- [ ] Toda chave tem **TTL**, com *jitter* nas mais quentes.
- [ ] Chaves têm **prefixo** e **versão** (`app:v2:usuario:42`) para evoluir o formato sem limpar tudo.
- [ ] Todos os clientes usam **a mesma lista de nós e o mesmo algoritmo de hash**, de preferência *consistent hashing*.
- [ ] **Pool de conexões** e *timeouts* curtos configurados (o cache nunca pode travar a aplicação).
- [ ] Falha do cache vira *miss*, não erro 500.
- [ ] **Compressão** ou serialização compacta para valores grandes; nada próximo do limite de 1 MB.
- [ ] Proteção contra ***stampede*** nas chaves caras.
- [ ] Monitoramento de **hit rate**, `evictions`, `curr_connections` e memória, com alerta.
- [ ] Porta **nunca exposta** à internet; UDP desligado; acesso restrito por rede.
- [ ] Versão **fixa** e testada; atualização planejada.
- [ ] Teste de carga com o seu perfil real de chaves e tamanhos antes de dimensionar.
- [ ] Mais de um nó e capacidade de perder um sem derrubar o banco.

## Armadilhas clássicas em produção

:::danger Cache tratado como banco
Guardar dado que só existe no Memcached (carrinho, rascunho, estado de pagamento) é perda certa. Reinício, evicção ou troca de nó apagam. O cache é uma **cópia**, nunca a origem.
:::

- **Hash diferente entre clientes**: dois serviços, duas bibliotecas, dois "universos" de cache. Hit rate fica ruim sem um erro sequer.
- **Hash por módulo**: adicionar um nó invalida quase tudo e o banco leva uma avalanche. Use *consistent hashing*.
- **Chaves com espaço, quebra de linha ou mais de 250 bytes**: dão erro ou comportamento estranho. Normalize e use hash quando necessário.
- **TTL acima de 30 dias**: valores maiores que 2592000 segundos viram *timestamp* Unix, e o item pode expirar imediatamente.
- **Valores grandes demais**: acima do limite do item (1 MB por padrão) o `set` falha; mesmo abaixo disso, itens grandes pioram evicção e latência.
- **Calcificação de slabs** depois de mudar o perfil de dados: muita evicção com memória livre em outra classe.
- **`flush_all` em produção**: apaga o cache inteiro e manda toda a carga ao banco de uma vez.
- **Cache stampede**: chave quente expira e a manada derruba o banco.
- **Timeout alto no cliente**: um nó lento faz todas as threads da aplicação esperarem. Use timeouts curtos e *circuit breaker*.
- **Falta de pool**: abrir conexão a cada requisição esgota `-c` e sobrecarrega a rede.
- **Porta exposta e sem autenticação**: qualquer um lê, escreve e apaga. Já houve incidentes de amplificação por UDP.
- **Deploys que reiniciam todos os nós ao mesmo tempo**: cache 100% frio de uma vez. Faça rolling restart, um nó por vez.
- **Confiar em `stats sizes` e em listagens de chaves em produção**: algumas operações de inspeção são pesadas; leia a documentação antes.
- **Medir só média de latência**: olhe p95/p99 e a taxa de acerto, que contam a história real.

## Referências

- [Documentação oficial do Memcached](https://docs.memcached.org/)
- [protocol.txt (protocolo de texto e meta)](https://github.com/memcached/memcached/blob/master/doc/protocol.txt)
- [Wiki do Memcached no GitHub](https://github.com/memcached/memcached/wiki)
- [Amazon ElastiCache for Memcached](https://docs.aws.amazon.com/AmazonElastiCache/latest/mem-ug/WhatIs.html)
- [Memorystore for Memcached (Google Cloud)](https://cloud.google.com/memorystore/docs/memcached)
- [Azure Cache for Redis (referência do que o Azure oferece)](https://learn.microsoft.com/azure/azure-cache-for-redis/)
- [mcrouter](https://github.com/facebook/mcrouter)
- [twemproxy](https://github.com/twitter/twemproxy)
- [Scaling Memcache at Facebook (NSDI 2013)](https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala)
- [pymemcache](https://pymemcache.readthedocs.io/)
