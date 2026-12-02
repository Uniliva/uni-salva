---
title: "Docker: registry privado"
description: "Subir um Docker Registry privado com TLS, enviar e baixar imagens e configurar os clientes."
sidebar_position: 10
tags: [docker, registry, openssl]
created: 2020-02-15
updated: 2026-12-02
---

:::info Resumo
Sobe um **registry** privado em container (porta `5000`) com certificado TLS autoassinado, envia uma imagem para ele e configura outras máquinas para usá-lo.
:::

## Pré-requisitos

- Docker e OpenSSL instalados.

## No servidor do registry

```shell title="1. pastas de certificado e imagens"
mkdir -p /docker_data/certs/ /docker_data/images/
```

```shell title="2. certificado autoassinado"
openssl req \
  -newkey rsa:4096 -nodes -sha256 -keyout /docker_data/certs/domain.key \
  -x509 -days 365 -out /docker_data/certs/domain.crt
```

No prompt, o único campo obrigatório é o **Common Name**: o FQDN do servidor (`<maquina>.<dominio>`, ex.: `registry.exemplo.com.br`).

:::tip Certificado moderno
Clientes Go recentes exigem o nome no campo SAN. Se der erro de certificado, acrescente `-addext "subjectAltName=DNS:<fqdn>"` ao comando acima. *Confirmar* na sua versão do Docker.
:::

```shell title="3. subir o registry"
# pesquisar a imagem: docker search registry
docker run -d -p 5000:5000 \
  -v /docker_data/images:/var/lib/registry \
  -v /docker_data/certs:/certs \
  -e REGISTRY_HTTP_TLS_CERTIFICATE=/certs/domain.crt \
  -e REGISTRY_HTTP_TLS_KEY=/certs/domain.key \
  --restart on-failure \
  --name uniregistry \
  registry
```

![Resultado do docker search registry](./_resources/e3305eba495616fccb87d02995940c7c.png)

## Enviar uma imagem (no próprio servidor)

```shell title="tag e push para localhost:5000"
docker pull nginx
docker tag nginx localhost:5000/nginx
docker push localhost:5000/nginx

# conferir que foi gravada
ls -lia /docker_data/images/docker/registry/v2/repositories
```

## Configurar os clientes

O cliente precisa do `domain.crt` para confiar no registry.

```shell title="instalar o certificado no cliente"
sudo mkdir -p /etc/docker/certs.d/<fqdn>:5000/
sudo cp <caminho>/domain.crt /etc/docker/certs.d/<fqdn>:5000/
```

Se não houver DNS interno, aponte o nome no `/etc/hosts`:

```shell title="hosts local"
echo "<ip-do-servidor> <fqdn>" | sudo tee -a /etc/hosts
```

```shell title="enviar e baixar do registry privado"
docker tag <id-imagem> <fqdn>:5000/<nome>:<versao>
docker push <fqdn>:5000/<nome>:<versao>
docker pull <fqdn>:5000/<nome>:<versao>
```
