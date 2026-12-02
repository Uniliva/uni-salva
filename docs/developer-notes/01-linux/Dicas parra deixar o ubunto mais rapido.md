---
title: "Dicas para deixar o Ubuntu mais rápido"
description: "Checklist de limpeza, serviços, swap, TRIM e logs para melhorar boot e responsividade no Ubuntu."
sidebar_position: 5
tags: [linux, ubuntu, performance]
updated: 2026-12-02
---

:::info Resumo
Checklist de comandos para acelerar o boot e a responsividade do Ubuntu/Debian. Faça backup e teste antes de aplicar em produção.
:::

## Checklist rápido

```shell title="tudo de uma vez"
sudo apt update && sudo apt upgrade -y
sudo apt autoremove --purge -y && sudo apt autoclean
sudo systemctl enable --now fstrim.timer         # só em SSD
sudo sysctl vm.swappiness=10
sudo journalctl --vacuum-time=2weeks
```

## Detalhes

### Boot e serviços

```shell title="o que atrasa o boot"
systemd-analyze blame
systemd-analyze critical-chain
systemctl list-unit-files --state=enabled
sudo systemctl disable --now <servico>.service   # ex.: bluetooth, se não usar
```

### Swap e memória

`swappiness` baixo faz o kernel usar a RAM por mais tempo antes de trocar para o disco. `zram` cria swap comprimido em RAM (bom para pouca memória).

```shell title="swappiness persistente"
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swappiness.conf
sudo sysctl --system
```

```shell title="zram"
sudo apt install zram-tools -y
```

### SSD (TRIM)

```shell title="TRIM"
sudo systemctl enable --now fstrim.timer
sudo fstrim -v /      # executa agora
```

### Logs do journal

```shell title="limitar logs antigos"
sudo journalctl --vacuum-size=200M
sudo journalctl --vacuum-time=2weeks
```

### Preload

```shell title="preload"
sudo apt install preload -y
```

O ganho nem sempre é perceptível; teste no seu uso.

### Desktop GNOME

```shell title="desligar animações"
gsettings set org.gnome.desktop.interface enable-animations false
```

Apps de inicialização: `gnome-session-properties` ou arquivos em `~/.config/autostart/`.

### Notebook (energia)

```shell title="tlp e powertop"
sudo apt install tlp powertop -y
sudo systemctl enable --now tlp
sudo powertop --auto-tune     # ajustes temporários
```

### Espaço em disco

```shell title="achar o que ocupa espaço"
sudo apt install ncdu -y
ncdu /
```

## Dicas e armadilhas

- Drivers gráficos corretos (NVIDIA/AMD) melhoram o desempenho de GPU.
- Em máquina antiga, use um desktop leve (XFCE, LXQt).
- Desligue o `tracker` (indexação) se não usa a busca de arquivos.
- Cuidado ao remover `snap`/`flatpak` se você depende de apps instalados por eles.
- Antes de desativar um serviço, veja se outro depende dele.
