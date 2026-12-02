---
title: "Docker: nsenter e exec"
description: "Entrar em um container com nsenter ou docker exec."
sidebar_position: 3
tags: [docker, shell]
created: 2020-01-27
updated: 2026-12-02
---

:::info Resumo
Para rodar comandos Linux que a imagem reduzida não tem, entre no namespace do container com `nsenter` ou use `docker exec`. Sair com `exit` não encerra o container.
:::

```shell title="nsenter (usa o PID do processo do container)"
PID=$(docker inspect -f '{{.State.Pid}}' <container>)
sudo nsenter -m -u -n -i -t $PID /bin/bash
```

```shell title="alternativa: docker exec"
docker exec -it <container> /bin/bash
```
