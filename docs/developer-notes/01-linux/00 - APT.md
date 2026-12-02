---
title: "APT"
description: "Comandos do APT para instalar, atualizar, travar versões e resolver problemas de pacotes no Debian/Ubuntu."
sidebar_position: 1
tags: [linux, apt, ubuntu]
updated: 2026-12-02
---

:::info Resumo
**APT** é o gerenciador de pacotes do Debian/Ubuntu. Use `apt` no terminal e `apt-get` em scripts (saída e opções estáveis). `dpkg` é a camada baixa: instala `.deb` local, mas não resolve dependências.
:::

## Comandos do dia a dia

```shell title="atualizar, instalar, remover"
# Sempre atualize as listas antes de instalar
sudo apt update
sudo apt upgrade          # atualiza pacotes instalados
sudo apt full-upgrade     # pode remover pacotes para resolver dependências

sudo apt install <pacote>
sudo apt remove <pacote>  # mantém arquivos de configuração
sudo apt purge <pacote>   # remove também as configurações
sudo apt autoremove       # remove dependências órfãs
```

```shell title="pesquisar"
apt search <termo>
apt show <pacote>
apt policy <pacote>           # versões disponíveis e prioridades
apt-cache depends <pacote>    # do que ele depende
apt-cache rdepends <pacote>   # quem depende dele
```

```shell title="limpar cache"
sudo apt autoclean   # remove só .deb antigos
sudo apt clean       # remove todo o cache de pacotes
```

## Onde ficam os arquivos

| Caminho                                           | O que é                        |
| ------------------------------------------------- | ------------------------------ |
| `/etc/apt/sources.list` e `/etc/apt/sources.list.d/` | Repositórios configurados   |
| `/var/lib/apt/lists/`                             | Listas de pacotes baixadas     |
| `/var/cache/apt/archives/`                        | Cache dos `.deb`               |

## Em scripts

Evita perguntas interativas.

```shell title="instalação sem prompt"
sudo DEBIAN_FRONTEND=noninteractive apt-get -yq install <pacote>
```

## Adicionar repositório com chave

`apt-key` está obsoleto. Guarde a chave em `/usr/share/keyrings/` e referencie com `signed-by`.

```shell title="repositório de terceiros"
curl -fsSL https://<repo>/key.gpg | sudo gpg --dearmor -o /usr/share/keyrings/<nome>.gpg
echo "deb [signed-by=/usr/share/keyrings/<nome>.gpg] https://<repo>/ubuntu stable main" | sudo tee /etc/apt/sources.list.d/<nome>.list
sudo apt update
```

## Travar versão (hold e pinning)

```shell title="segurar um pacote"
sudo apt-mark hold <pacote>     # não atualiza mais
sudo apt-mark unhold <pacote>
```

```text title="/etc/apt/preferences.d/<pacote>"
Package: <pacote>
Pin: version 1.2.3-1
Pin-Priority: 1001
```

## Resolvendo problemas

```shell title="pacote quebrado ou dependência faltando"
sudo apt --fix-broken install
sudo dpkg --configure -a
```

Erro de *lock* (`Could not get lock`): primeiro veja se há outro apt/dpkg rodando.

```shell title="quem está segurando o lock"
ps aux | grep -E "apt|dpkg"
sudo lsof /var/lib/dpkg/lock-frontend /var/lib/apt/lists/lock /var/cache/apt/archives/lock
```

Se for a atualização automática, espere ou pare os serviços:

```shell title="parar atualização automática"
sudo systemctl stop apt-daily.service apt-daily.timer apt-daily-upgrade.service apt-daily-upgrade.timer
```

:::warning Remover lock à força
Só como último caso, com certeza de que nenhum processo usa os locks. Fazer isso com o apt ativo pode corromper a base do dpkg.

```shell
sudo rm /var/lib/dpkg/lock-frontend /var/lib/apt/lists/lock /var/cache/apt/archives/lock
sudo dpkg --configure -a
```
:::

## Atualizações de segurança automáticas

```shell title="unattended-upgrades"
sudo apt install unattended-upgrades apt-listchanges
sudo dpkg-reconfigure --priority=low unattended-upgrades
```

## Referências

- [Debian Wiki: Apt](https://wiki.debian.org/Apt)
- `man apt`, `man apt-get`, `man sources.list`
