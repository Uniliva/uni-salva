---
title: "systemd: serviços e logs"
description: "Controlar serviços com systemctl, ler logs com journalctl e criar um serviço próprio com um unit file."
sidebar_position: 6
tags: [linux, systemd]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
O **systemd** inicia e supervisiona os serviços na maioria das distros atuais (Ubuntu, Arch). Você usa `systemctl` para controlar e `journalctl` para ler logs.
:::

## Comandos úteis

| Comando | O que faz |
| ------- | --------- |
| `systemctl status <servico>` | Estado atual e últimas linhas de log |
| `sudo systemctl start <servico>` | Inicia agora |
| `sudo systemctl stop <servico>` | Para agora |
| `sudo systemctl restart <servico>` | Reinicia |
| `sudo systemctl enable --now <servico>` | Inicia no boot e já inicia agora |
| `sudo systemctl disable <servico>` | Não inicia mais no boot |
| `systemctl list-units --type=service --state=failed` | Serviços que falharam |
| `sudo systemctl daemon-reload` | Relê os unit files depois de editar |

## Logs com journalctl

```shell title="logs de um serviço"
# -u filtra o serviço, -f acompanha em tempo real, -n limita as linhas
journalctl -u <servico> -f -n 100

# logs do boot atual e erros apenas
journalctl -b -p err
```

## Criando um serviço próprio

Um *unit file* em `/etc/systemd/system` descreve como subir seu programa.

```ini title="/etc/systemd/system/minha-app.service"
[Unit]
Description=Minha app
After=network.target

[Service]
# <usuario> e o caminho do jar são placeholders
User=<usuario>
ExecStart=/usr/bin/java -jar /opt/minha-app/app.jar
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```shell title="ativar o serviço"
sudo systemctl daemon-reload
sudo systemctl enable --now minha-app
systemctl status minha-app
```

:::tip Dica
Se o serviço não sobe, `journalctl -u minha-app -e` leva direto ao fim do log com o erro.
:::

## Referências

- [Manual do systemctl](https://www.freedesktop.org/software/systemd/man/latest/systemctl.html)
- [Manual do journalctl](https://www.freedesktop.org/software/systemd/man/latest/journalctl.html)
