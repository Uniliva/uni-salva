---
title: "Docker: comandos essenciais"
description: "Colinha de comandos Docker para containers, imagens, logs, limpeza e inspeção."
sidebar_position: 2
tags: [docker, shell]
updated: 2026-12-02
---

:::info Resumo
Comandos do dia a dia do **Docker** agrupados por assunto.
:::

## Daemon e ajuda

```shell title="ajuda e status"
docker --help
sudo systemctl status docker   # status do serviço (systemd)
docker info                    # informações do daemon
```

## Containers

```shell title="criar e executar"
# -it terminal interativo, -p mapeia <porta-host>:<porta-container>
docker run -it --name <nome> -p <porta-host>:<porta-container> <imagem>:<tag>

# exemplo
docker run -it --name rabbitmq -p 8080:15672 -p 5672:5672 rabbitmq:3-management
```

:::tip --link
`--link` é legado; prefira redes customizadas (veja [Rede no Docker](./07%20-%20Rede%20no%20docker.md)).
:::

```shell title="ciclo de vida"
docker start <container>
docker stop <container>
docker restart <container>
docker rm <container>            # só container parado; -f força
```

```shell title="listar"
docker container ls              # em execução
docker container ls -a           # todos
docker ps --all --format "table {{.ID}}\t{{.Names}}\t{{.Status}}" --filter=status=running
docker port <container>          # portas mapeadas
```

```shell title="entrar no container"
docker exec -it <container> /bin/bash    # ou sh, se não tiver bash
docker attach <container>                # anexa ao processo principal (nem sempre dá shell)
```

Para sair sem parar o container, use `Ctrl+P` e depois `Ctrl+Q`.

```shell title="logs, recursos e inspeção"
docker logs -f --tail 500 <container>    # -f segue, --tail limita as linhas iniciais
docker inspect <container>               # configuração detalhada
docker stats <container>                 # consumo em tempo real
docker diff <container>                  # o que mudou no filesystem
```

## Imagens

```shell title="gerenciar imagens"
docker images
docker search <nome>
docker pull <imagem>:<tag>        # sem tag baixa a "latest"
docker rmi <imagem>               # remove (-f força)
docker commit -a "<autor>" -m "<mensagem>" <container-id> <nome>:<tag>   # imagem a partir de um container
```

As imagens ficam em `/var/lib/docker/<driver>` (ex.: `/var/lib/docker/overlay2`).

## Limpeza

:::danger Remove recursos
Estes comandos apagam recursos e podem causar perda de dados não persistidos.
:::

```shell title="limpar o que não está em uso"
docker container prune     # containers parados
docker network prune       # redes sem uso
docker image prune         # imagens sem referência
docker volume prune        # volumes sem referência
docker system prune        # tudo isso junto
docker system prune -a     # inclui imagens não usadas por nenhum container

# remover todos os containers / imagens (cuidado)
docker rm -f $(docker ps -a -q)
docker rmi -f $(docker images -a -q)
```
