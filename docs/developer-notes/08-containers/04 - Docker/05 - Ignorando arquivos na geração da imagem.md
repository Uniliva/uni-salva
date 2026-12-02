---
title: "Docker: .dockerignore"
description: "Ignorar arquivos e pastas no build da imagem com .dockerignore."
sidebar_position: 8
tags: [docker, dockerfile]
created: 2020-04-13
updated: 2026-12-02
---

:::info Resumo
O `.dockerignore` lista arquivos e pastas que o `docker build` não envia no contexto, como `node_modules` que são gerados de novo dentro da imagem.
:::

```text title=".dockerignore (na pasta do Dockerfile)"
node_modules
.git
*.log
```
