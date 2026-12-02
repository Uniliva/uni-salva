---
title: "Docker: rede (docker0)"
description: "Inspecionar a interface docker0, ver portas e trocar o range de IPs do Docker com bip."
sidebar_position: 9
tags: [docker, rede]
created: 2020-02-16
updated: 2026-12-02
---

:::info Resumo
O daemon cria a interface `docker0` (bridge padrão). Dá para inspecioná-la, ver as portas dos containers e trocar o range de IPs.
:::

```mermaid
flowchart LR
    H[Host] --- B((docker0<br/>bridge))
    B --- A[Container A<br/>172.17.0.2]
    B --- C[Container B<br/>172.17.0.3]
```

Cada container ganha um IP do range da `docker0` (o range acima é o padrão; confirmar na sua máquina com `docker network inspect bridge`).

## Ver a interface

```shell title="listar interfaces"
ip a
```

![Interface docker0 na saída de ip a](./_resources/436c478ba8bcbae088e594a995b320bf.png)

```shell title="mais detalhes"
# bridge-utils: sudo apt-get install bridge-utils (Debian) | sudo yum install bridge-utils (Fedora/CentOS)
brctl show docker0
docker network inspect bridge
```

## Ver portas de um container

```shell title="docker port"
docker port <container>
```

![Saída do docker port: porta do container para porta do host](./_resources/76afd32fae3717d17f3988c61fa73464.png)

O formato é `<porta-container> -> <host>:<porta-host>`.

## Trocar o range de IPs do docker0

```shell title="parar o Docker e remover a docker0 atual"
sudo service docker stop
sudo ip link del docker0
```

```json title="/etc/docker/daemon.json"
{
    "bip": "150.150.0.1/24"
}
```

`bip` é o IP da bridge (*bridge ip*). O arquivo não existe por padrão: crie-o e inicie o Docker de novo (`sudo service docker start`).

## Referências

- [Customizar a docker0 (Docker Docs)](https://docs.docker.com/engine/network/drivers/bridge/)
