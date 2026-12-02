---
title: "Docker Compose"
description: "Instalar o Docker Compose, escrever um docker-compose.yml (MySQL + WordPress) e usar os comandos up, down e ps."
sidebar_position: 14
tags: [docker, compose]
created: 2020-02-18
updated: 2026-12-02
---

:::info Resumo
O **Docker Compose** sobe vários containers, redes e volumes definidos em um único `docker-compose.yml`.
:::

## Instalação

:::note Versão
O texto original instalava o `docker-compose` 1.25 (v1, descontinuado). Hoje o Compose vem como plugin do Docker e o comando é `docker compose` (sem hífen). *Confirmar* na sua instalação.
:::

```shell title="plugin (recomendado)"
docker compose version
# se faltar: sudo apt-get install docker-compose-plugin
```

```shell title="binário standalone (v1, legado)"
sudo curl -L "https://github.com/docker/compose/releases/download/1.25.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose
```

Documentação: [instalação do Compose](https://docs.docker.com/compose/install/).

## Exemplo: MySQL + WordPress

```yaml title="docker-compose.yml"
version: '3.4'   # em versões novas do Compose este campo é opcional

services:
  db:
    image: mysql:5.7.22
    command: mysqld --default_authentication_plugin=mysql_native_password
    restart: always                 # política de reinício, veja a tabela abaixo
    environment:
      TZ: America/Sao_Paulo
      MYSQL_ROOT_PASSWORD: <senha-root>
      MYSQL_USER: <usuario>
      MYSQL_PASSWORD: <senha>
      MYSQL_DATABASE: wordpress
    ports:
      - "3308:3306"                 # <porta-host>:<porta-container>
    networks:
      - wordpress-network

  wordpress:
    image: wordpress:latest
    ports:
      - 80:80
    volumes:
      - ./config/php.conf.uploads.ini:/usr/local/etc/php/conf.d/uploads.ini
      - ./wp-app:/var/www/html
    restart: always
    environment:
      TZ: America/Sao_Paulo
      WORDPRESS_DB_HOST: db         # nome do serviço do banco
      WORDPRESS_DB_NAME: wordpress
      WORDPRESS_DB_USER: <usuario>
      WORDPRESS_DB_PASSWORD: <senha>
    depends_on:                     # sobe depois do db
      - db
    networks:
      - wordpress-network

networks:
  wordpress-network:                # nome livre
    driver: bridge
```

## Comandos

Rode na pasta do `docker-compose.yml`.

```shell title="subir, parar e ver o estado"
docker-compose up              # cria as imagens (só na 1ª vez) e sobe os containers
docker-compose up -d           # em segundo plano
docker-compose up --build      # força refazer as imagens
docker-compose down            # para e remove os containers e a rede
docker-compose ps              # estado dos containers do compose
```

Com o plugin novo, troque `docker-compose` por `docker compose`.

## Políticas de reinício (restart)

Um container que termina com sucesso devolve o código `0`; qualquer outro código indica erro. O `restart` define o que fazer:

| Valor            | Comportamento                                         |
| ---------------- | ----------------------------------------------------- |
| `"no"`           | Nunca reinicia (padrão)                               |
| `always`         | Sempre reinicia                                       |
| `on-failure`     | Reinicia se terminar com erro                         |
| `unless-stopped` | Sempre reinicia, a menos que você tenha parado        |

![Políticas de reinício do Docker (restart policies)](./_resources/dc226f64800e5131fa84996092188f20.png)

## Recapitulando

![Resumo dos comandos do Docker Compose](./_resources/f863d4392307f607a77b46fe297ef44d.png)
