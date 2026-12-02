---
title: "Nginx: publicar um site (virtual host)"
description: "Criar um virtual host no Nginx para servir um site estático, com logs próprios."
sidebar_position: 2
tags: [nginx, linux]
updated: 2026-12-02
---

:::info Resumo
Passo a passo para servir um site estático em `<nome-site>` com **virtual host** (`sites-available` e `sites-enabled`, estilo Debian/Ubuntu).
:::

```shell title="1. diretórios do site e dos logs"
sudo mkdir -p /var/www/<nome-site>/public_html
sudo mkdir -p /var/log/nginx/<nome-site>
```

```shell title="2. permissão e cópia dos arquivos"
sudo chown -R www-data:www-data /var/www/<nome-site>/public_html
sudo chmod 755 /var/www          # todos precisam conseguir ler
sudo cp -r <pasta-do-site>/* /var/www/<nome-site>/public_html
```

```shell title="3. criar o virtual host a partir do default"
sudo cp /etc/nginx/sites-available/default /etc/nginx/sites-available/<nome-site>
sudo nano /etc/nginx/sites-available/<nome-site>
```

```nginx title="/etc/nginx/sites-available/<nome-site>"
server {
    listen 80;
    # listen [::]:80;   # IPv6

    root /var/www/<nome-site>/public_html;
    index index.html index.htm;

    access_log /var/log/nginx/<nome-site>/access.log;
    error_log  /var/log/nginx/<nome-site>/error.log;

    server_name <nome-site>;
}
```

```shell title="4. ativar o site, validar e reiniciar"
sudo ln -s /etc/nginx/sites-available/<nome-site> /etc/nginx/sites-enabled/<nome-site>
sudo unlink /etc/nginx/sites-enabled/default      # desativa o site padrão
sudo nginx -t
sudo systemctl restart nginx
```

```text title="/etc/hosts (para testar localmente)"
127.0.0.1    <nome-site>
```

```shell title="ver logs"
tail -f /var/log/nginx/<nome-site>/access.log
tail -f /var/log/nginx/<nome-site>/error.log
# logs padrão: /var/log/nginx/access.log e error.log
```

:::tip Erro 403/404
Quase sempre é permissão (`chown`/`chmod` acima) ou `root` apontando para a pasta errada.
:::
