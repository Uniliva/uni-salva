---
title: "Instalando o Arch Linux"
description: "Passo a passo de instalação do Arch Linux em UEFI com GRUB e GNOME."
sidebar_position: 4
tags: [linux, arch]
updated: 2026-12-02
---

:::info Resumo
Instalação manual do Arch em UEFI: particionar, instalar a base, configurar sistema, GRUB e GNOME. Os nomes de disco (`/dev/sda1` etc.) são do meu exemplo; confira os seus com `lsblk`.
:::

:::warning Apaga dados
Particionar e formatar destrói o conteúdo do disco. Confirme o disco com `lsblk` antes.
:::

## Preparar o live

```shell title="teclado e rede"
loadkeys br-abnt2
ip link
ping -c 3 archlinux.org
```

Wi-Fi (o antigo `wifi-menu` não existe mais no live atual; use `iwctl`):

```shell title="wi-fi com iwctl"
iwctl
# dentro do prompt:
#   station <wlan0> scan
#   station <wlan0> get-networks
#   station <wlan0> connect <rede>
```

## Particionar e formatar

```shell title="particionamento GPT"
lsblk
cfdisk /dev/sda
```

| Partição       | Tipo            | Tamanho sugerido | Montagem    |
| -------------- | --------------- | ---------------- | ----------- |
| `/dev/sda1`    | EFI System      | 500 MB           | `/mnt/boot/efi` |
| `/dev/sda2`    | Linux swap      | 2 GB             | `[SWAP]`    |
| `/dev/sda3`    | Linux root (/)  | o resto          | `/mnt`      |

```shell title="formatar e montar"
mkfs.fat -F32 /dev/sda1
mkswap /dev/sda2
mkfs.ext4 /dev/sda3

mount /dev/sda3 /mnt
mkdir -p /mnt/boot/efi
mount /dev/sda1 /mnt/boot/efi
swapon /dev/sda2
```

## Instalar a base

```shell title="pacstrap e fstab"
pacstrap /mnt base linux linux-firmware
# -U usa UUID dos discos em vez de rótulos
genfstab -U /mnt >> /mnt/etc/fstab
cat /mnt/etc/fstab
arch-chroot /mnt
```

Dali em diante os comandos rodam dentro do sistema novo.

## Configurar o sistema

```shell title="fuso, relógio e idioma"
ln -sf /usr/share/zoneinfo/America/Sao_Paulo /etc/localtime
hwclock --systohc

pacman -S nano
# descomente "pt_BR.UTF-8 UTF-8" em /etc/locale.gen
nano /etc/locale.gen
locale-gen
echo LANG=pt_BR.UTF-8 > /etc/locale.conf
echo KEYMAP=br-abnt2 > /etc/vconsole.conf
```

```shell title="hostname e hosts"
echo <hostname> > /etc/hostname
```

```text title="/etc/hosts"
127.0.0.1   localhost
::1         localhost
127.0.1.1   <hostname>.localdomain   <hostname>
```

```shell title="senha do root, usuário e sudo"
passwd                                          # senha do root
useradd -m -g users -G wheel <usuario>
passwd <usuario>
pacman -S sudo
EDITOR=nano visudo                              # adicione: <usuario> ALL=(ALL) ALL
```

```shell title="pacotes úteis"
pacman -S dosfstools os-prober mtools networkmanager network-manager-applet wpa_supplicant wireless_tools dialog
systemctl enable NetworkManager
```

:::tip Em VM
Em máquina virtual dá para usar a rede do próprio systemd (`systemd-networkd` e `systemd-resolved` já vêm no pacote `systemd`) e `iwd` para Wi-Fi, em vez do NetworkManager. *Confirmar* a configuração de rede escolhida, porque o texto original só listava os pacotes.
:::

## Bootloader (GRUB, UEFI)

```shell title="instalar o GRUB"
pacman -S grub efibootmgr
grub-install --target=x86_64-efi --efi-directory=/boot/efi --bootloader-id=arch_grub --recheck
grub-mkconfig -o /boot/grub/grub.cfg
```

Depois: `exit`, `reboot` e remova o pendrive.

## Interface gráfica

```shell title="Xorg e GNOME"
pacman -Sy
pacman -S xorg-server gnome gnome-terminal nautilus gnome-tweaks gnome-control-center gnome-backgrounds adwaita-icon-theme firefox
systemctl enable gdm
```

```shell title="VirtualBox (só se for VM)"
pacman -S virtualbox-guest-utils mesa
```

## Referências

- [Guia de instalação (Arch Wiki)](https://wiki.archlinux.org/title/Installation_guide_(Portugu%C3%AAs))
- [Recomendações gerais (Arch Wiki)](https://wiki.archlinux.org/title/General_recommendations_(Portugu%C3%AAs))
- [GRUB (Arch Wiki)](https://wiki.archlinux.org/title/GRUB)
- [Tutorial Diolinux](https://diolinux.com.br/linux/arch-linux/como-instalar-arch-linux-tutorial-iniciantes.html)
