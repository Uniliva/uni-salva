---
title: "CDN e cache HTTP: tópicos avançados"
description: "Cache HTTP além do básico: stale-while-revalidate, Vary, cache keys, grace no Varnish, invalidação, assets com hash, origin shield e CDNs gerenciadas (CloudFront, Cloudflare, Azure, Cloud CDN)."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [cdn, cache, http, varnish, cloudfront, cloudflare, azure-front-door, cloud-cdn, aws, azure, gcp]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Em produção, cache HTTP é um jogo de três decisões: **o que entra na chave do cache** (URL, `Vary`, cookies, query string), **quanto tempo vale** (TTL, `stale-while-revalidate`) e **como você tira do ar quando erra** (invalidação, ou melhor, URL com hash). CDNs gerenciadas entregam a infraestrutura; a estratégia continua sendo sua. Esta nota assume que você já leu o [guia rápido](./01-guia-rapido.md).
:::

## Dicas avançadas

### Cache-Control em camadas

Navegador e CDN podem ter regras diferentes. A origem diz ao navegador uma coisa e à CDN outra com `max-age` e `s-maxage`.

```text title="exemplos de Cache-Control por tipo de recurso"
# Asset com hash no nome: um ano, nunca revalida
Cache-Control: public, max-age=31536000, immutable

# HTML: navegador sempre revalida, CDN guarda 5 min e serve velho enquanto atualiza
Cache-Control: public, max-age=0, s-maxage=300, stale-while-revalidate=60

# API pública de leitura: curta no navegador, um pouco maior na CDN
Cache-Control: public, max-age=10, s-maxage=60

# Resposta de usuário logado: nada de cache compartilhado
Cache-Control: private, max-age=0

# Dado sensível: não guarde em lugar nenhum
Cache-Control: no-store
```

Pontos que pegam gente:

- `s-maxage` **só vale para cache compartilhado** e tem prioridade sobre `max-age` ali. Navegadores o ignoram.
- `stale-while-revalidate` e `stale-if-error` (RFC 5861) dependem de suporte do cache. Verifique na documentação da sua CDN se ela honra os dois.
- `immutable` só ajuda onde há revalidação por reload; por isso combina com URLs que realmente nunca mudam.
- Sem nenhum cabeçalho de frescor, caches usam heurística (por exemplo, uma fração do tempo desde o `Last-Modified`). **Não deixe ao acaso**: sempre declare.

### Validação: ETag forte, fraco e custo real

`ETag: "abc"` é forte (byte a byte); `W/"abc"` é fraco (equivalente semântico). A revalidação economiza **banda**, mas ainda custa uma ida e volta à origem. Para recursos que mudam pouco, um TTL decente evita até essa viagem.

```shell title="testando revalidação condicional"
# 1) pega o ETag e o Last-Modified
curl -s -D - -o /dev/null <url> | grep -iE 'etag|last-modified'

# 2) pergunta "mudou?"; 304 significa que não
curl -s -D - -o /dev/null <url> -H 'If-None-Match: "<etag>"'
curl -s -D - -o /dev/null <url> -H 'If-Modified-Since: <data-last-modified>'
```

:::warning ETag atrás de balanceador
Se cada servidor da origem gera um `ETag` diferente para o mesmo arquivo (por exemplo, baseado em inode), a revalidação falha em metade das vezes. Gere o ETag a partir do conteúdo.
:::

### Vary e cache key

A **cache key** é o que identifica uma cópia: normalmente método + host + caminho + query string. O `Vary` adiciona cabeçalhos da requisição à chave.

- `Vary: Accept-Encoding` é saudável: poucas variações (gzip, br, nenhuma). CDNs costumam normalizar isso sozinhas.
- `Vary: User-Agent` explode em milhares de variações. Evite; classifique por tipo de dispositivo no edge se precisar.
- `Vary: Cookie` praticamente desliga o cache.
- **Query strings**: `?utm_source=...` cria cópia nova para cada valor. Ignore parâmetros de rastreamento na chave (todas as CDNs gerenciadas permitem escolher quais entram).
- **Cookies e cabeçalhos extras** só devem entrar na chave quando a resposta realmente muda por causa deles.

A regra é a mesma em todo lugar: **chave pequena = mais HIT; chave grande = mais corretude e menos HIT**. Escolha conscientemente.

### Varnish: grace, keep e normalização

No Varnish, **grace** é o tempo extra em que ele pode entregar um objeto vencido enquanto busca um novo (o `stale-while-revalidate` do mundo VCL), e também a rede de segurança se a origem cair.

```text title="default.vcl: grace, normalização e cookie"
vcl 4.1;

backend default {
    .host = "<origem>";
    .port = "<porta>";
    # sonda de saúde: tira a origem de rotação se falhar
    .probe = {
        .url = "/saude";
        .interval = 5s;
        .timeout = 2s;
        .window = 5;
        .threshold = 3;
    }
}

sub vcl_recv {
    # normaliza o Accept-Encoding para evitar variações demais
    if (req.http.Accept-Encoding) {
        if (req.http.Accept-Encoding ~ "br") {
            set req.http.Accept-Encoding = "br";
        } elsif (req.http.Accept-Encoding ~ "gzip") {
            set req.http.Accept-Encoding = "gzip";
        } else {
            unset req.http.Accept-Encoding;
        }
    }

    # estáticos não precisam de cookie: remove para poder cachear
    if (req.url ~ "^/assets/") {
        unset req.http.Cookie;
    }
}

sub vcl_backend_response {
    # guarda o objeto vencido por mais 1h para servir em caso de origem lenta ou fora
    set beresp.grace = 1h;
}

sub vcl_deliver {
    set resp.http.X-Cache = (obj.hits > 0) ? "HIT" : "MISS";
}
```

Detalhes importantes:

- Para ver o que está acontecendo em tempo real, use `varnishlog -g request` e `varnishstat`.
- O Varnish faz **coalescência de requisições**: se 1000 pedidos chegam para o mesmo objeto não cacheado, só um vai à origem e os outros esperam. Ótimo contra avalanche, mas uma origem lenta segura todo mundo.
- **Invalidação**: `PURGE` remove um objeto; `ban` remove por expressão (por exemplo, por URL ou cabeçalho). Proteja o acesso com uma ACL, senão qualquer um limpa seu cache.

```text title="PURGE protegido por ACL no VCL"
acl purgers {
    "127.0.0.1";
    "<ip-ou-rede-interna>";
}

sub vcl_recv {
    if (req.method == "PURGE") {
        if (client.ip !~ purgers) {
            return (synth(405, "Sem permissão"));
        }
        return (purge);
    }
}
```

### Nginx proxy_cache: o que vale conhecer

Além do exemplo do guia rápido:

- `proxy_cache_lock on;` faz o mesmo papel da coalescência: só uma requisição vai à origem por objeto.
- `proxy_cache_background_update on;` com `proxy_cache_use_stale updating;` entrega o velho enquanto atualiza em segundo plano.
- `proxy_cache_key` define a chave; o padrão já inclui esquema, host e URI.
- `proxy_ignore_headers` permite ignorar `Set-Cookie`/`Cache-Control` da origem, mas é uma faca de dois gumes.
- Purga seletiva por URL é recurso do Nginx Plus ou de módulos de terceiros; no open source você costuma remover os arquivos da pasta de cache ou depender de TTL.

### Assets com hash e o fluxo de deploy

O fluxo mais robusto, usado por praticamente todos os empacotadores:

```mermaid
flowchart LR
    A[Build] --> B[app.3f9a1c.js<br/>max-age 1 ano, immutable]
    A --> C[index.html<br/>TTL curto ou no-cache]
    C -->|referencia| B
```

1. O build gera arquivos com hash do conteúdo no nome.
2. O HTML aponta para o hash novo e tem TTL curto.
3. Os arquivos antigos continuam disponíveis por um tempo (usuários com a aba aberta ainda os pedem). **Não apague o deploy anterior na hora.**
4. Você quase nunca precisa de invalidação; só do HTML, e ele já é curto.

## Usando na cloud

### Visão geral das CDNs gerenciadas

| Serviço | Onde mora | Pontos fortes |
| ------- | --------- | ------------- |
| **Amazon CloudFront** | AWS | integra com S3, ALB, API Gateway, Lambda@Edge/CloudFront Functions, WAF |
| **Cloudflare** | independente | CDN, DNS, WAF e DDoS no mesmo painel; fácil de começar; Workers para lógica no edge |
| **Azure Front Door** | Azure | CDN + balanceamento global + WAF; o serviço recomendado hoje no Azure para entrega de conteúdo |
| **Azure CDN** (clássico) | Azure | verifique o status de descontinuação das SKUs antes de começar um projeto novo |
| **Google Cloud CDN** | GCP | liga ao balanceador HTTP(S) externo; cache modes e *signed URLs* |

:::note Confira antes de decidir
Planos, limites e preços mudam. Para números de **TTL padrão, quantidade de invalidações gratuitas, tamanho máximo de objeto e preço de saída de dados**, consulte a página de documentação e de preços do provedor no momento da decisão.
:::

### CloudFront

- **Cache policy**: define TTLs mínimo, padrão e máximo e **o que entra na cache key** (cabeçalhos, cookies, query strings).
- **Origin request policy**: define o que é **encaminhado à origem** sem entrar na chave. Separar os dois é o truque: você manda `Authorization` ou um cookie à origem sem fragmentar o cache.
- **Invalidação**: por caminho (`/index.html`, `/img/*`). Existe cota gratuita mensal e depois cobrança por caminho; confirme na página de preços. Prefira versionar URLs a invalidar.
- **Origin Shield**: camada de cache extra, em uma região escolhida por você, entre os edges e a origem. Concentra os *misses* de várias regiões em um ponto só, aumentando o *hit ratio* e poupando a origem. Tem custo adicional; vale para origens fracas ou caras.
- **Cabeçalhos úteis**: a resposta traz `X-Cache` (por exemplo, `Hit from cloudfront`) e `Age`.
- **Lock-in**: policies, funções de edge e comportamentos são específicos da AWS; só a estratégia de cabeçalhos é portável.

```shell title="invalidando e checando com a AWS CLI"
# Invalida caminhos específicos (use o ID da sua distribuição)
aws cloudfront create-invalidation \
  --distribution-id <id-da-distribuicao> \
  --paths "/index.html" "/api/catalogo*"

# Acompanha o status da invalidação
aws cloudfront get-invalidation \
  --distribution-id <id-da-distribuicao> --id <id-da-invalidacao>
```

### Cloudflare

- Por padrão, só cacheia **extensões estáticas** conhecidas; HTML e JSON não entram sem uma regra. Use **Cache Rules** para dizer "cache tudo neste caminho" e para definir *Edge TTL* e *Browser TTL* separadamente.
- **Purge**: por URL, por prefixo, por tag de cache ou total. A disponibilidade de purge por tag/prefixo depende do plano; verifique.
- **Tiered Cache**: o equivalente do Origin Shield; edges menores consultam um "upper tier" antes da origem.
- **Cabeçalho `CF-Cache-Status`**: `HIT`, `MISS`, `EXPIRED`, `BYPASS`, `DYNAMIC` etc. É o seu `X-Cache`.
- Atenção a **Cache Everything** com cookies: pode servir conteúdo de sessão para outro usuário.

```shell title="vendo o status do cache no Cloudflare"
curl -s -D - -o /dev/null https://<seu-dominio>/<caminho> | grep -iE 'cf-cache-status|age|cache-control'
```

### Azure Front Door e Azure CDN

- Cache configurado por **rota**, com opções para ordem de query strings (ignorar, usar, ignorar específicas) e compressão.
- **Rules engine** para sobrescrever TTL e cabeçalhos, ou redirecionar.
- **Purge** por caminho (aceita curinga). Há latência de propagação; confira a documentação.
- Se você ainda vê "Azure CDN" nos projetos legados, **cheque o ciclo de vida do SKU** antes de migrar ou criar: a direção da Microsoft é consolidar em Front Door.

### Google Cloud CDN

- Cache ligado em um *backend service* ou *backend bucket* atrás do balanceador externo.
- **Cache modes**: `CACHE_ALL_STATIC` (padrão para conteúdo estático), `USE_ORIGIN_HEADERS` (obedece `Cache-Control` da origem) e `FORCE_CACHE_ALL` (ignora o que a origem diz; **perigoso com conteúdo privado**).
- **Cache key** configurável (protocolo, host, query string incluída/excluída, cabeçalhos e cookies nomeados).
- **Invalidação** por caminho; também existem *signed URLs* e *signed cookies* para conteúdo protegido.
- Respostas de erro podem ser cacheadas com *negative caching*, com TTL próprio.

### Gerenciado ou self-hosted

| Critério | CDN gerenciada | Varnish/Nginx próprio |
| -------- | -------------- | --------------------- |
| **Alcance global** | centenas de PoPs prontos | você teria de montar regiões |
| **Operação** | quase zero | patching, escala, monitoramento |
| **Controle fino** | limitado ao que o produto expõe | VCL e Nginx fazem quase tudo |
| **Custo** | por requisição e por GB de saída | máquinas e gente (e saída de dados do provedor) |
| **Lock-in** | médio (regras e funções de edge) | baixo |
| **HA** | embutida | você monta (várias instâncias + balanceador) |

O arranjo mais comum: **CDN gerenciada na frente + Varnish ou Nginx perto da origem** quando há lógica de cache complexa (ESI, normalização, purge por tag) que a CDN não entrega.

### Alta disponibilidade e custos

- **Várias origens e failover**: CloudFront (origin groups), Front Door (origin groups com sondas de saúde) e Cloud CDN (backends do balanceador) permitem cair para uma origem secundária.
- **Servir velho em caso de erro** (`stale-if-error`, *serve stale*) é a forma mais barata de HA para conteúdo público.
- **Custos que costumam surpreender**: saída de dados (egress) da CDN, requisições, invalidações além da cota, Origin Shield/Tiered Cache, funções de edge e WAF. Estime com a calculadora de preços do provedor e acompanhe o **cache hit ratio**: HIT baixo significa pagar CDN **e** origem.
- **Lock-in**: mantenha a lógica de cache em cabeçalhos HTTP padrão na origem (`Cache-Control`, `ETag`, `Vary`). Quem faz isso troca de CDN sem reescrever a aplicação.

## Boas práticas

- [ ] Todo recurso declara `Cache-Control` explicitamente (sem depender de heurística).
- [ ] Assets estáticos têm **hash no nome** e `max-age=31536000, immutable`.
- [ ] HTML e respostas dinâmicas têm TTL curto, `no-cache` ou `s-maxage` moderado com `stale-while-revalidate`.
- [ ] Respostas de usuário ou sensíveis: `private` ou `no-store`.
- [ ] `Vary` mínimo (de preferência só `Accept-Encoding`).
- [ ] Query strings irrelevantes (`utm_*`) fora da cache key.
- [ ] `ETag` consistente entre as instâncias da origem.
- [ ] Origin Shield/Tiered Cache avaliado para origens sensíveis a carga.
- [ ] Servir velho em caso de erro habilitado onde a consistência permite.
- [ ] Invalidação restrita e protegida (ACL no Varnish, permissões de IAM na CDN).
- [ ] Monitorar **hit ratio**, latência da origem, taxa de `5xx` e custo de egress.
- [ ] Testar com `curl` (`Age`, `X-Cache`, `CF-Cache-Status`) em cada deploy de regra de cache.
- [ ] TLS entre CDN e origem; origem aceita tráfego só da CDN (cabeçalho secreto, lista de IPs ou conexão privada).

## Armadilhas clássicas em produção

:::danger Cache de conteúdo personalizado
O pior incidente da área: uma página com dados de uma pessoa foi cacheada em cache compartilhado e entregue a outra. Causas típicas: faltou `private`, `FORCE_CACHE_ALL`/*Cache Everything* sem olhar cookie, ou `Set-Cookie` ignorado. Em dúvida, `private`.
:::

- **"Invalidei e continua velho"**: o navegador também guarda cópia. Invalidar a CDN não limpa o cache de quem já baixou. Assets com hash resolvem.
- **Esperar propagação**: purge em CDN global leva um tempo; não faça deploy dependente de invalidação instantânea.
- **Avalanche (*thundering herd*)**: muitos objetos expirando juntos derrubam a origem. Use coalescência (Varnish, `proxy_cache_lock`), jitter nos TTLs e `stale-while-revalidate`.
- **Cachear erros sem querer**: um `500` ou `404` guardado por muito tempo. Configure TTL de erro curto (negative caching) e cheque as regras padrão.
- **`Vary` explosivo**: `Vary: User-Agent`, `Cookie` ou `Accept-Language` sem normalização derrubam o hit ratio.
- **Hash que não muda**: arquivos sem hash com `immutable`; o usuário fica preso numa versão velha por um ano.
- **Deploy que apaga o build anterior**: o HTML em cache aponta para um arquivo que já não existe e a página quebra. Mantenha os antigos por um tempo.
- **Cache por IP errado**: atrás de CDN, o IP que a aplicação vê é o da CDN. Leia `X-Forwarded-For` (ou o cabeçalho próprio da CDN) e confie só em origens conhecidas.
- **Compressão duplicada ou ausente**: a origem comprime, a CDN também, ou nenhuma comprime. Defina quem comprime e confira `Content-Encoding`.
- **Misturar `HEAD`, `Range` e cache**: vídeos e downloads parciais têm comportamentos específicos em cada CDN; leia a documentação antes.
- **Testar só pelo navegador**: extensões, Service Workers e cache de DNS atrapalham. `curl` diz a verdade.

## Referências

- [RFC 9111: HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111)
- [RFC 5861: stale-while-revalidate e stale-if-error](https://www.rfc-editor.org/rfc/rfc5861)
- [web.dev: Prevent unnecessary network requests with the HTTP Cache](https://web.dev/articles/http-cache)
- [Varnish: documentação (VCL, grace, purge)](https://varnish-cache.org/docs/)
- [Nginx: módulo proxy](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)
- [Amazon CloudFront: documentação](https://docs.aws.amazon.com/cloudfront/)
- [Cloudflare Cache: documentação](https://developers.cloudflare.com/cache/)
- [Azure Front Door: documentação](https://learn.microsoft.com/azure/frontdoor/)
- [Google Cloud CDN: documentação](https://cloud.google.com/cdn/docs)
