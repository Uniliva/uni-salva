---
title: "Docker: publicar no Docker Hub"
description: "Criar tag, fazer login e dar push de uma imagem para o Docker Hub, e baixá-la em outra máquina."
sidebar_position: 11
tags: [docker, dockerhub]
created: 2020-01-29
updated: 2026-12-02
---

:::info Resumo
Publica uma imagem no **Docker Hub** para usá-la em outras máquinas. Antes, crie um repositório para a imagem no Docker Hub.
:::

```shell title="tag, login e push"
docker tag <imagem-local>:<tag> <usuario>/<repositorio>:<tag>
docker login
docker push <usuario>/<repositorio>:<tag>

# exemplo
docker tag uni-helo-world:0.1 uniliva/uni-hello-world:1.0
docker push uniliva/uni-hello-world:1.0
```

```shell title="baixar e executar em outro host"
docker pull uniliva/uni-hello-world:1.0
docker run uniliva/uni-hello-world:1.0
```

:::warning Informe a versão
Sem a tag, o `push` e o `pull` usam `latest`. Informe a versão sempre.
:::
