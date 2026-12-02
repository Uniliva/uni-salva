---
title: "Podman"
description: "O que é o Podman (daemonless, rootless, compatível com Docker) e como usar: instalação, comandos, rootless, pods, volumes, podman-compose e systemd."
sidebar_position: 1
tags: [podman, containers, systemd]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
**Podman** é uma ferramenta de containers que não precisa de *daemon* (processo em segundo plano) nem de root, e usa quase os mesmos comandos do Docker. Imagens e `Dockerfile` continuam valendo.
:::

## Quando usar

- Rodar containers sem `sudo` e sem um daemon rodando como root.
- Trocar o Docker mantendo os mesmos comandos e imagens.
- Agrupar containers em *pods* (como no Kubernetes) ou rodá-los como serviço do systemd.

## Pré-requisitos

- Linux (no macOS e Windows o Podman usa uma VM: `podman machine`).
- Noções de Docker: [Comandos do Docker](../04 - Docker/00 - Comandos.md).

## Conceitos-chave

- **Daemonless**: cada `podman run` é um processo filho seu; não existe um `dockerd` central.
- **Rootless**: containers rodam com seu usuário comum, mapeado por *user namespaces*. Root dentro do container não é root no host.
- **Pod**: grupo de containers que compartilham rede e portas, como um pod do Kubernetes.
- **Compatível com Docker**: mesma CLI, mesmas imagens OCI e mesmo `Dockerfile` (ou `Containerfile`).

```mermaid
flowchart LR
    A[podman CLI] --> B[runtime OCI: crun ou runc]
    B --> C[container]
```

## Como fazer

### 1. Instalar

```shell title="instalação"
# Debian/Ubuntu
sudo apt install podman

# Fedora/RHEL
sudo dnf install podman

# Arch
sudo pacman -S podman

podman --version
```

### 2. Usar como no Docker

Os comandos são os mesmos, só troca `docker` por `podman`.

```shell title="equivalências"
podman run -d --name web -p 8080:80 nginx   # sobe um container
podman ps                                   # lista em execução (-a: todos)
podman logs -f web                          # acompanha logs
podman exec -it web sh                      # entra no container
podman stop web && podman rm web            # para e remove
podman images                               # lista imagens
podman build -t minha-app:1.0 .             # build com Dockerfile
```

:::tip Dica
Para migrar de vez, crie o alias `alias docker=podman` (ou instale o pacote `podman-docker`, se a sua distro tiver).
:::

:::warning Atenção
Podman exige o registry no nome da imagem em alguns casos (ex.: `docker.io/library/nginx`). Sem ele, pode perguntar de qual registry baixar, conforme `registries.conf`.
:::

### 3. Rootless

Basta rodar como usuário comum, sem `sudo`.

```shell title="rootless"
podman run --rm alpine id
```

- Portas abaixo de 1024 podem ser bloqueadas para usuário comum. Use porta alta (`-p 8080:80`) ou ajuste `net.ipv4.ip_unprivileged_port_start`.
- Rootless precisa de faixas `subuid`/`subgid` para o seu usuário em `/etc/subuid` e `/etc/subgid` (a instalação normalmente já cria).
- Imagens e containers rootless ficam em `~/.local/share/containers`, separados dos do root.

### 4. Volumes

```shell title="volumes"
podman volume create dados                          # cria volume nomeado
podman run -d -v dados:/var/lib/data minha-app      # monta volume nomeado
podman run -d -v ./pasta:/app:Z minha-app           # bind mount com label SELinux
podman volume ls
```

:::tip Dica
Em distros com SELinux (Fedora, RHEL), use `:Z` (ou `:z`) no bind mount; sem isso o container costuma levar "permission denied".
:::

### 5. Pods

```shell title="pods"
# Cria o pod e publica a porta nele (a porta é do pod, não de cada container)
podman pod create --name meu-pod -p 8080:80

# Adiciona containers ao pod; eles se enxergam por localhost
podman run -d --pod meu-pod --name web nginx
podman run -d --pod meu-pod --name cache redis

podman pod ps
podman pod stop meu-pod
podman pod rm -f meu-pod
```

Também dá para exportar para Kubernetes e subir de um YAML:

```shell title="kube"
podman generate kube meu-pod > meu-pod.yaml   # gera YAML k8s (confirmar: pode estar deprecated, veja "podman kube generate")
podman kube play meu-pod.yaml                 # sobe a partir do YAML
```

### 6. Compose

Duas opções (confirmar qual está disponível na sua versão):

```shell title="compose"
# 1) podman-compose (projeto separado, em Python)
pip install podman-compose
podman-compose up -d

# 2) "podman compose" delega para docker-compose ou podman-compose instalado
podman compose up -d
```

O mesmo `docker-compose.yml` serve. Veja [Docker Compose](../04 - Docker/12 - Docker compose.md).

### 7. Rodar como serviço (systemd)

Geralmente o caminho moderno é o **Quadlet**: um arquivo `.container` que o systemd transforma em serviço.

```ini title="~/.config/containers/systemd/web.container"
[Container]
Image=docker.io/library/nginx
PublishPort=8080:80

[Install]
WantedBy=default.target
```

```shell title="ativar (rootless)"
systemctl --user daemon-reload
systemctl --user start web.service
```

Alternativa antiga: gerar a unit a partir de um container existente.

```shell title="generate systemd"
podman generate systemd --name web --files --new   # gera container-web.service (confirmar: deprecated em versões novas)
mkdir -p ~/.config/systemd/user && mv container-web.service ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now container-web.service
```

:::tip Dica
Para o serviço rootless subir sem login, rode `loginctl enable-linger <usuario>`.
:::

## Comandos úteis

| Comando                          | O que faz                                      |
| -------------------------------- | ---------------------------------------------- |
| `podman info`                    | Mostra configuração, storage e modo rootless   |
| `podman system prune -a`         | Remove containers, imagens e redes não usados  |
| `podman machine init` / `start`  | Cria e inicia a VM (macOS e Windows)           |
| `podman unshare`                 | Abre shell no user namespace (ajuda com permissões de volumes) |
| `podman generate kube <nome>`    | Exporta container ou pod para YAML Kubernetes  |

## Dicas e armadilhas

- Rede rootless é mais limitada (sem IP de container acessível do host); publique portas com `-p`.
- "Permission denied" em volume: veja `:Z` (SELinux) e `podman unshare chown`.
- Containers não sobem sozinhos após reboot, a menos que use systemd/Quadlet.

## Referências

- [Site oficial do Podman](https://podman.io)
- [Documentação do Podman](https://docs.podman.io)
