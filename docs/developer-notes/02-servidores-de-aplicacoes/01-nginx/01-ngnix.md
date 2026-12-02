---
title: "Nginx: comandos"
description: "Comandos para controlar o Nginx e links de referência."
sidebar_position: 1
tags: [nginx, linux]
updated: 2026-12-02
---

:::info Resumo
Comandos básicos para controlar o **Nginx**. Para publicar um site veja [Instalando novo site](./02-configurando-site.md); para proxy veja [Proxy reverso](./03-proxy-reverso.md).
:::

## Controlar o serviço

```shell title="nginx e systemd"
# sinais do próprio nginx
sudo nginx -s stop      # para na hora
sudo nginx -s quit      # para terminando as conexões atuais
sudo nginx -s reopen    # reabre os arquivos de log
sudo nginx -s reload    # recarrega a configuração sem derrubar

# via systemd
sudo systemctl restart nginx
sudo systemctl reload nginx
sudo systemctl status nginx
```

## Testar a configuração

```shell title="validar antes de recarregar"
sudo nginx -t
```

## Publicar arquivos estáticos

```shell title="copiar o site para a pasta padrão"
sudo cp -r <pasta-do-site>/* /usr/share/nginx/html
```

## Referências

- [Configurando o NGINX como servidor web (Red Hat)](https://access.redhat.com/documentation/pt-br/red_hat_enterprise_linux/8/html/deploying_different_types_of_servers/configuring-nginx-as-a-web-server-that-provides-different-content-for-different-domains_setting-up-and-configuring-nginx)
- [Deploying NGINX Plus as an API gateway](https://www.nginx.com/blog/deploying-nginx-plus-as-an-api-gateway-part-1/)
- [Winginx (Nginx no Windows)](https://winginx.com/en/)
- [Nginx como serviço no Windows (Stack Overflow)](https://stackoverflow.com/questions/40846356/run-nginx-as-windows-service)
