---
title: "Docker: instalação"
description: "Instalar o Docker no Linux, conferir a versão e liberar o uso sem sudo."
sidebar_position: 1
tags: [docker, linux]
created: 2019-12-09
updated: 2026-12-02
---

:::info Resumo
Instala o Docker no Linux pelo script oficial ou pelo gerenciador de pacotes, e libera o uso para o seu usuário.
:::

## Pré-requisitos

- Processador 64 bits.
- Kernel 3.8 ou superior (`uname -r`).

## Instalar

```shell title="script oficial (qualquer distro)"
curl -fsSL https://get.docker.com | sudo sh
```

```shell title="pelo gerenciador de pacotes"
# Debian/Ubuntu
sudo apt-get install docker.io

# CentOS (o pacote oficial é o docker-ce; veja a documentação do Docker)
sudo yum install -y docker
```

```shell title="conferir"
docker version
docker info
```

## Usar sem sudo

```shell title="adicionar o usuário ao grupo docker"
sudo usermod -aG docker $USER
```

É preciso fazer *logout* e login de novo para valer.

## Referências

- [Instalação (Docker Docs)](https://docs.docker.com/engine/install/)
