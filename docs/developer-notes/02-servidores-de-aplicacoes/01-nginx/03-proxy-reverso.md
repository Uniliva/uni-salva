---
title: "Nginx: proxy reverso"
description: "Configurar o Nginx como proxy reverso repassando requisições para outro servidor."
sidebar_position: 3
tags: [nginx, proxy]
updated: 2026-12-02
---

:::info Resumo
O **proxy reverso** recebe a requisição no Nginx e repassa para um servidor de destino (`proxy_pass`).
:::

```mermaid
flowchart LR
    C[Cliente] -->|porta 80| N[Nginx<br/>proxy_pass]
    N --> S1[Servidor de destino]
```

O cliente só conversa com o Nginx; quem atende de verdade é o servidor de destino.

```shell title="1. desativar o site padrão"
sudo unlink /etc/nginx/sites-enabled/default
```

```nginx title="/etc/nginx/sites-available/reverse-proxy.conf"
server {
    listen 80;

    location / {
        # tudo que chega aqui vai para o destino
        proxy_pass http://<ip-ou-host-destino>;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

```shell title="2. ativar, validar e reiniciar"
sudo ln -s /etc/nginx/sites-available/reverse-proxy.conf /etc/nginx/sites-enabled/reverse-proxy.conf
sudo nginx -t        # substitui o antigo "service nginx configtest"
sudo systemctl restart nginx
```
