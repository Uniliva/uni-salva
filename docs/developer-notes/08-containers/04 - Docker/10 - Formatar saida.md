---
title: "Docker: formatar a saída"
description: "Usar --format e --filter para escolher as colunas do docker ps."
sidebar_position: 12
tags: [docker, shell]
created: 2019-08-26
updated: 2026-12-02
---

:::info Resumo
`--format` escolhe as colunas da saída e `--filter` limita as linhas.
:::

```shell title="ID, nome e status só dos containers em execução"
docker ps --all --format "table {{.ID}}\t{{.Names}}\t{{.Status}}" --filter=status=running
```

## Referências

- [docker ps (Docker Docs)](https://docs.docker.com/reference/cli/docker/container/ls/)
