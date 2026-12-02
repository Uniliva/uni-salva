---
title: "Docker: parâmetros do run"
description: "Principais opções do docker run: nome, variáveis, portas, modo detach, volumes e link."
sidebar_position: 5
tags: [docker, shell]
updated: 2026-12-02
---

:::info Resumo
Opções do `docker run` que mais uso. Todas vêm **antes** do nome da imagem.
:::

## Nome e modo detach

```shell title="nome e segundo plano"
# --name define o nome; -d roda em segundo plano e libera o terminal
docker run -d --name uniserver localhost/webserver
```

## Variáveis de ambiente

```shell title="-e, --env e --env-file"
docker run -e MYVAR1=123 --env MYVAR2=foo --env-file ./env.list ubuntu bash
```

## Portas

Formatos de `-p`:

- `-p <porta-host>:<porta-container>`
- `-p <porta-host>:<porta-container>/<protocolo>`
- `-p <ip-host>:<porta-host>:<porta-container>/<protocolo>`

```shell title="mapear portas"
docker run -d -p 6000:80 --name uniserver localhost/webserver
docker run -d -p 7500:80/udp --name uniserver localhost/webserver
docker run -d -p 192.168.0.1:7500:80/udp --name uniserver localhost/webserver
```

Com `-P` o Docker publica as portas expostas pela imagem em portas aleatórias do host:

```shell title="portas aleatórias"
docker run -d -P --name uniserver localhost/webserver
docker port uniserver     # mostra as portas geradas
```

![Saída do docker port mostrando as portas geradas](./_resources/1b04ab418d48ebe013e05e26b2c7f4c2.png)

## Volumes

| Opção                                  | Para quê                                        |
| -------------------------------------- | ----------------------------------------------- |
| `-v <caminho-no-container>`            | Cria um volume para o container                 |
| `-v <caminho-no-host>:<caminho-no-container>` | Monta uma pasta do host no container     |
| `--volumes-from=<container>`           | Compartilha os volumes de outro container       |

```shell title="exemplos de volume"
docker run -d --name uniserver -v /opt/web/unisite ubuntu:18.04
docker run -d --name uniserver -v /opt/web/site/uni:/opt/web/unisite ubuntu:18.04
docker run -d --name uniserver2 --volumes-from=uniserver ubuntu:18.04

# detalhes da montagem: procure por "Mounts"
docker inspect <container>
```

## Conectar containers (legado)

`--link <container>:<alias>` liga dois containers: o Docker cria variáveis de ambiente com os dados do container ligado e adiciona o alias na tabela de hosts. Dá para linkar a vários.

```shell title="--link (antes do nome da imagem)"
docker run -d -p 80:80 --name uniserver --link container_2:servidor_web localhost/webserver
```

:::warning Legado
`--link` está depreciado. Use [redes customizadas](./07%20-%20Rede%20no%20docker.md).
:::
