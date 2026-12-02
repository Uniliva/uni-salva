---
title: "Docker: logs"
description: "Níveis de log do daemon do Docker e como ver os logs de um container."
sidebar_position: 13
tags: [docker, logs]
created: 2020-02-18
updated: 2026-12-02
---

:::info Resumo
Há dois tipos de log: os do **daemon** (`dockerd`) e os de cada **container** (`docker logs`).
:::

## Logs do container

```shell title="seguir os logs"
# -f segue, -n limita às últimas linhas
docker logs -fn 300 <container>
```

## Logs do daemon

Níveis disponíveis: `debug`, `info`, `warn`, `error` e `fatal`.

![Níveis de log do daemon do Docker](./_resources/ed94e949a4bc78603a5f9ad7405ce066.png)

```shell title="subir o daemon em um nível (em segundo plano)"
sudo dockerd -l debug &

# para parar um daemon iniciado assim
sudo kill <pid-do-dockerd>
```

:::tip Com systemd
Quando o Docker roda como serviço, veja o log do daemon com `journalctl -u docker -f`.
:::
