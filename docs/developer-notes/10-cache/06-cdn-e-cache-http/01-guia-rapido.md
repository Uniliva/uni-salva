---
title: "CDN e cache HTTP"
description: "Guia rápido de cache HTTP e CDN: Cache-Control, ETag, Vary, Varnish em Docker com backend nginx, testes com curl, prós, contras e quando (não) usar."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [cdn, cache, http, cache-control, varnish, nginx, docker, curl]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
**Cache HTTP** é o conjunto de regras (cabeçalhos como `Cache-Control`, `ETag` e `Vary`) que diz **quem pode guardar uma resposta, por quanto tempo e quando precisa perguntar de novo**. Uma **CDN** é um cache HTTP compartilhado, espalhado pelo mundo, na frente da sua origem. Aprendendo os cabeçalhos você ganha o navegador, o Varnish, o Nginx, o CloudFront e o Cloudflare de uma vez só, porque todo mundo fala o mesmo idioma.
:::

## Em uma frase

Cache HTTP é **a resposta já pronta guardada mais perto de quem pediu**: no navegador, num proxy (Varnish, Nginx) ou numa CDN. A origem só trabalha quando ninguém no caminho tem uma cópia válida.

```mermaid
flowchart LR
    U[Navegador<br/>cache privado] --> C[CDN ou proxy<br/>cache compartilhado]
    C --> O[Origem<br/>sua aplicação]
```

Existem dois tipos de cache nesse caminho, e a diferença importa:

| Tipo | Exemplo | Quem usa a cópia |
| ---- | ------- | ---------------- |
| **Privado** | cache do navegador | só aquele usuário |
| **Compartilhado** | CDN, Varnish, Nginx, proxy corporativo | todo mundo que passar por ele |

### Os cabeçalhos que mandam

| Cabeçalho | Para que serve |
| --------- | -------------- |
| `Cache-Control: max-age=N` | a resposta é "fresca" por N segundos (vale para qualquer cache) |
| `Cache-Control: s-maxage=N` | igual, mas **só para cache compartilhado** (CDN/proxy); ganha do `max-age` ali |
| `public` / `private` | `private` proíbe cache compartilhado (dados de um usuário); `public` libera |
| `no-cache` | pode guardar, mas **tem que revalidar** com a origem antes de usar |
| `no-store` | **não guarde** em lugar nenhum (dados sensíveis) |
| `immutable` | o conteúdo nunca muda nessa URL; nem revalide num F5 |
| `stale-while-revalidate=N` | passou do prazo? entrega a cópia velha por até N segundos e atualiza em segundo plano |
| `ETag` / `If-None-Match` | "impressão digital" da resposta; o cliente pergunta "mudou?" e a origem responde `304 Not Modified` sem corpo |
| `Last-Modified` / `If-Modified-Since` | a mesma ideia, usando data em vez de hash |
| `Vary: Accept-Encoding` | a resposta muda conforme esse cabeçalho da requisição; o cache guarda uma cópia por variação |
| `Age` | quantos segundos a cópia está no cache (quem devolve é o cache, não a origem) |

:::warning no-cache não é "não cacheie"
O nome engana. `no-cache` significa "guarde, mas pergunte antes de usar". Quem proíbe guardar é o `no-store`. Esse é o erro de interpretação mais comum da área.
:::

## Como começar

Aqui o "servidor" é o **Varnish** (um cache HTTP reverso muito usado) na frente de um **nginx** que faz o papel da origem. Dá para ver, com `curl`, o cache esquentando em tempo real.

Estrutura de pastas:

```text
cdn-lab/
├── docker-compose.yml
├── default.vcl
├── nginx.conf
└── site/
    └── index.html
```

### Origem: nginx com Cache-Control

Um nginx mínimo que serve arquivos estáticos e manda o cabeçalho que o cache vai obedecer. Sem ele o Varnish cairia no TTL padrão dele.

```nginx title="nginx.conf"
server {
    listen 80;
    root /usr/share/nginx/html;

    location / {
        # a origem diz: pode guardar por 60s em qualquer cache
        add_header Cache-Control "public, max-age=60" always;
    }
}
```

```html title="site/index.html"
<h1>Olá da origem</h1>
```

### Varnish: o VCL básico

O VCL é a linguagem de configuração do Varnish. Este arquivo aponta para a origem e acrescenta o cabeçalho `X-Cache`, que mostra se a resposta veio do cache.

```text title="default.vcl"
vcl 4.1;

# Origem: o nome "origem" é o serviço do compose
backend default {
    .host = "origem";
    .port = "80";
}

sub vcl_deliver {
    # obj.hits conta quantas vezes esse objeto já foi entregue do cache
    if (obj.hits > 0) {
        set resp.http.X-Cache = "HIT";
    } else {
        set resp.http.X-Cache = "MISS";
    }
}
```

### Com docker-compose

Sobe os dois serviços. Fixe a versão da imagem do Varnish em uma tag que exista (confira em `https://hub.docker.com/_/varnish`); o `7.6` abaixo é um exemplo.

```yaml title="docker-compose.yml"
services:
  origem:
    image: nginx:1.27-alpine          # versão fixa, nada de latest
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
      - ./site:/usr/share/nginx/html:ro

  varnish:
    image: varnish:7.6                # confira a tag no Docker Hub
    depends_on:
      - origem
    ports:
      - "8080:80"                     # <porta-host>:<porta-container>
    volumes:
      - ./default.vcl:/etc/varnish/default.vcl:ro
    environment:
      VARNISH_SIZE: 128m              # memória do cache (storage malloc)
```

```shell title="subir"
docker compose up -d
docker compose logs -f varnish
```

### Com docker run

Equivalente sem compose: uma rede própria para os containers se acharem pelo nome.

```shell title="subir na mão"
# rede para o Varnish resolver o nome "origem"
docker network create cdn-lab

docker run -d --name origem --network cdn-lab \
  -v "$PWD/nginx.conf:/etc/nginx/conf.d/default.conf:ro" \
  -v "$PWD/site:/usr/share/nginx/html:ro" \
  nginx:1.27-alpine

docker run -d --name varnish --network cdn-lab \
  -p 8080:80 \
  -e VARNISH_SIZE=128m \
  -v "$PWD/default.vcl:/etc/varnish/default.vcl:ro" \
  varnish:7.6
```

## Acessando

O cliente aqui é o `curl`. Use `-I` para ver só os cabeçalhos (ele faz um `HEAD`; para mandar um `GET` e ainda assim ocultar o corpo, use `curl -s -D - -o /dev/null <url>`).

```shell title="primeira e segunda requisição"
# 1ª: o cache está frio
curl -s -D - -o /dev/null http://localhost:8080/

# 2ª: já deve vir do cache
curl -s -D - -o /dev/null http://localhost:8080/
```

Saída esperada (resumida) da primeira:

```text
HTTP/1.1 200 OK
Cache-Control: public, max-age=60
Age: 0
X-Cache: MISS
```

E da segunda, alguns segundos depois:

```text
HTTP/1.1 200 OK
Cache-Control: public, max-age=60
Age: 7
X-Cache: HIT
```

O `Age` subindo e o `X-Cache: HIT` são a prova de que a origem nem foi incomodada. Passados 60 segundos o objeto expira e a próxima requisição volta a ser `MISS`.

:::tip HEAD pode se comportar diferente
Se algo estranho aparecer com `curl -I`, confirme com um `GET` de verdade (`-D - -o /dev/null`). Alguns caches e origens tratam `HEAD` de forma diferente.
:::

### Direto no navegador

Abra as ferramentas de desenvolvedor, aba **Network**, e olhe a coluna **Size**: `(disk cache)` ou `(memory cache)` indica cache do navegador. Marque "Disable cache" para testar sem ele.

## Primeiros comandos

### Revalidação com ETag

Cabeçalho de validação em ação: o cliente guarda o `ETag` e pergunta "mudou?". Se não mudou, a origem responde `304`, sem corpo.

```shell title="pegando o ETag e revalidando"
# O nginx estático manda ETag sozinho; o Varnish repassa
curl -s -D - -o /dev/null http://localhost:8080/ | grep -i etag

# Pergunte "mudou?" com o valor que você viu
curl -s -D - -o /dev/null http://localhost:8080/ \
  -H 'If-None-Match: "<valor-do-etag>"'
```

Saída esperada: `HTTP/1.1 304 Not Modified`.

### Variando por cabeçalho

O `Vary` aparece quando a resposta depende de algo da requisição. Compressão é o caso clássico.

```shell title="pedindo versão comprimida"
curl -s -D - -o /dev/null -H 'Accept-Encoding: gzip' http://localhost:8080/
```

### Cache no Nginx, em poucas linhas

Se você já tem Nginx e não quer Varnish, o `proxy_cache` resolve o básico.

```nginx title="nginx como cache reverso"
# Define a zona de cache: pasta, estrutura, memória das chaves e tamanho máximo
proxy_cache_path /var/cache/nginx levels=1:2 keys_zone=meucache:10m max_size=1g inactive=60m;

server {
    listen 80;

    location / {
        proxy_pass http://<origem>:<porta>;
        proxy_cache meucache;
        # tempo padrão para respostas 200 sem cabeçalho de cache da origem
        proxy_cache_valid 200 10m;
        # entrega cópia velha se a origem cair ou estiver renovando
        proxy_cache_use_stale error timeout updating;
        # mostra HIT/MISS/EXPIRED/STALE no cabeçalho
        add_header X-Cache $upstream_cache_status;
    }
}
```

### Comandos de sobrevivência

| Comando | O que faz |
| ------- | --------- |
| `curl -s -D - -o /dev/null <url>` | mostra só os cabeçalhos de um `GET` |
| `curl -I <url>` | `HEAD`, cabeçalhos rápidos |
| `curl -H 'Cache-Control: no-cache' <url>` | pede revalidação (alguns caches ignoram) |
| `docker compose exec varnish varnishstat -1` | contadores do Varnish (hits, misses) |
| `docker compose exec varnish varnishlog` | log detalhado de cada requisição |
| `docker compose exec varnish varnishadm ban 'req.url ~ .'` | invalida tudo (ban) |

## Vantagens

- **Velocidade**: a resposta sai da memória, perto do usuário, em vez de passar pela origem e pelo banco.
- **Menos carga na origem**: milhares de requisições viram uma só por expiração.
- **Resiliência**: com `stale-while-revalidate`/`stale-if-error`, o site aguenta a origem fora do ar por um tempo.
- **Menos banda e menos custo** de saída de dados na origem (confirme o modelo de cobrança do seu provedor).
- **Padrão aberto**: o que você aprende de cabeçalhos vale para qualquer cache ou CDN.
- **Proteção extra**: CDNs absorvem picos e boa parte de ataques volumétricos.

## Desvantagens

- **Invalidação é difícil**: "só existem duas coisas difíceis em computação: invalidar cache e dar nome às coisas".
- **Conteúdo velho**: usuário vê versão antiga até o TTL vencer ou você limpar.
- **Risco de vazamento**: cachear resposta personalizada num cache compartilhado pode mostrar dados de uma pessoa a outra.
- **Depuração mais chata**: o problema pode estar no navegador, na CDN, no Varnish ou na origem.
- **Mais uma peça** para operar, monitorar e pagar.

## Onde e quando usar

| Cenário | Por que serve |
| ------- | ------------- |
| Arquivos estáticos (JS, CSS, imagens, fontes) | mudam pouco; com hash no nome, cache de um ano |
| Páginas públicas (blog, documentação, catálogo) | todos veem o mesmo conteúdo |
| Respostas de API de leitura e idênticas para todos | `s-maxage` curto já alivia muito |
| Downloads grandes e vídeos | banda barata perto do usuário |
| Picos previsíveis (campanha, evento) | a CDN absorve a rajada |

## Quando NÃO usar

- **Dados privados ou sensíveis**: use `private` ou `no-store`, e nunca deixe a CDN guardar.
- **Respostas que dependem de sessão/cookie** sem uma chave de cache bem pensada.
- **Escritas** (`POST`, `PUT`, `DELETE`): não são cacheadas em geral, e não deveriam ser.
- **Conteúdo que precisa estar sempre exato** (saldo, estoque em tempo real) sem uma estratégia de invalidação.
- **Tráfego pequeno e local**: o ganho não paga a complexidade.

## Quem usa e por quê

| Quem | Como usa |
| ---- | -------- |
| **Wikimedia** | opera uma camada própria de cache HTTP (historicamente Varnish, hoje também Apache Traffic Server) na frente da Wikipedia, para servir leitura em massa |
| **Fastly** | construída sobre o Varnish; vende CDN programável via VCL |
| **Praticamente todo site grande** | CDN (CloudFront, Cloudflare, Akamai, Fastly, Azure, Google) na frente de estáticos e páginas públicas |
| **Frameworks front-end modernos** | geram arquivos com hash no nome justamente para cache de longa duração |

O motivo é sempre o mesmo: servir o que é igual para todo mundo uma vez só.

## Dicas e armadilhas

:::tip A receita de ouro para estáticos
Arquivos com hash no nome (`app.3f9a1c.js`) levam `Cache-Control: public, max-age=31536000, immutable`. O HTML que os referencia leva TTL curto ou `no-cache`. Mudou o código? O hash muda, a URL muda, e não existe nada para invalidar.
:::

:::warning Cookie derruba o cache
Por padrão o Varnish **não** cacheia requisições com `Cookie` ou `Authorization`, nem respostas com `Set-Cookie`. Muitas CDNs também têm regras assim. Se o seu "estático" está sem cache, olhe os cookies primeiro.
:::

- **Fixe a versão** da imagem (`varnish:<tag>`, `nginx:<tag>`), nada de `latest`.
- **`Vary: *` ou `Vary: Cookie`** estragam o aproveitamento: quase cada requisição vira uma variação.
- **Teste com `Age` e `X-Cache`**: se o `Age` é sempre `0`, você não está batendo no cache.
- **Redirecionamentos** também podem ser cacheados (`301` sobretudo): cuidado ao testar.
- **Não confie só no navegador**: o F5 e o Ctrl+F5 se comportam diferente do clique em um link. Teste com `curl`.

## Referências

- [RFC 9111: HTTP Caching](https://www.rfc-editor.org/rfc/rfc9111)
- [MDN: Cache-Control](https://developer.mozilla.org/pt-BR/docs/Web/HTTP/Headers/Cache-Control)
- [MDN: HTTP caching](https://developer.mozilla.org/pt-BR/docs/Web/HTTP/Caching)
- [Documentação do Varnish](https://varnish-cache.org/docs/)
- [Imagem oficial do Varnish no Docker Hub](https://hub.docker.com/_/varnish)
- [Nginx: ngx_http_proxy_module (proxy_cache)](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_cache)
