---
title: "Comandos úteis"
description: "Colinha de comandos Linux: disco, CPU, portas, links, SCP, rsync, SSH, tmux e htop."
sidebar_position: 2
tags: [linux, shell, ssh, tmux]
updated: 2026-12-02
---

:::info Resumo
Comandos de Linux que mais uso no dia a dia, prontos para copiar.
:::

## Disco

```shell title="espaço em disco"
df -h                  # uso por filesystem
du -sh * | sort -h     # tamanho de cada item da pasta atual, ordenado
du -h --max-depth=1    # tamanho por subdiretório (1 nível)
ncdu <caminho>         # navegador interativo (sudo apt install ncdu)
```

## CPU e GPU

```shell title="hardware"
lscpu                       # resumo da CPU
cat /proc/cpuinfo           # detalhe por core
htop                        # monitor em tempo real
lspci | grep -i vga         # placa de vídeo
nvidia-smi                  # GPU NVIDIA em uso
glxinfo | grep -i opengl    # requer mesa-utils
```

## Processo por porta

```shell title="quem usa a porta"
sudo lsof -i:<porta>
sudo ss -ltnp | grep :<porta>
sudo fuser -n tcp <porta>
```

## Firewall

```shell title="ufw / firewalld"
sudo ufw status
sudo ufw disable && sudo ufw enable        # desliga e religa
sudo systemctl stop firewalld && sudo systemctl start firewalld
```

:::warning iptables
Limpar regras com `iptables -F` remove toda a proteção. Faça backup antes e não faça isso em produção.

```shell
sudo iptables-save > ~/iptables.backup     # backup
sudo iptables -F && sudo iptables -X       # zera regras
sudo iptables -P INPUT ACCEPT && sudo iptables -P FORWARD ACCEPT && sudo iptables -P OUTPUT ACCEPT
sudo iptables-restore < ~/iptables.backup  # volta ao que era
```
:::

## Links

```shell title="criar links"
ln -s <original> <link>   # simbólico (o mais comum)
ln <original> <hardlink>  # hard link: mesmo inode, só no mesmo filesystem
```

## SCP e rsync

```shell title="scp"
scp <arquivo> <usuario>@<host>:<destino>/       # local para remoto
scp <usuario>@<host>:<arquivo> <destino-local>  # remoto para local
scp -P 2222 <arquivo> <usuario>@<host>:<destino>/
```

Para transferências grandes e retomáveis, prefira `rsync`:

```shell title="rsync sobre ssh"
# -a preserva atributos, -v verboso, -P mostra progresso e retoma
rsync -avP -e "ssh -i ~/.ssh/id_ed25519" <origem>/ <usuario>@<host>:<destino>/

# --delete apaga no destino o que não existe na origem (espelho)
rsync -avP --delete <origem>/ <usuario>@<host>:<destino>/

# porta SSH diferente; -z comprime em link lento
rsync -avzP -e "ssh -p 2222" <origem>/ <usuario>@<host>:<destino>/
```

## SSH com chave

```shell title="gerar e copiar a chave"
ssh-keygen -t ed25519 -C "<seu-email>" -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519.pub <usuario>@<host>
ssh -i ~/.ssh/id_ed25519 <usuario>@<host>
```

## Buscar texto

```shell title="grep, ag e rg"
grep -R "<termo>" <pasta>
ag "<termo>" <pasta>    # sudo apt install silversearcher-ag
rg "<termo>" <pasta>    # sudo apt install ripgrep (o mais rápido)
```

## Terminal, tmux e zsh

```shell title="instalar e trocar o shell"
sudo apt install tilix tmux zsh htop
chsh -s $(which zsh)    # precisa de logout/login
```

```shell title="tmux"
tmux new -s <sessao>
tmux attach -t <sessao>
tmux list-sessions
tmux kill-session -t <sessao>
```

Atalhos do `tmux` (prefixo padrão `Ctrl+b`, depois a tecla):

| Tecla    | Ação                           |
| -------- | ------------------------------ |
| `c`      | Nova janela                    |
| `%`      | Divide na vertical             |
| `"`      | Divide na horizontal           |
| `o`      | Alterna entre painéis          |
| `;`      | Volta ao último painel ativo   |
| `n` / `p`| Próxima / anterior janela      |
| `w`      | Lista janelas                  |
| `d`      | Desanexa a sessão (detach)     |
| `[`      | Modo de rolagem (copy-mode)    |
| `x`      | Fecha o painel                 |
| `&`      | Fecha a janela                 |
| `:`      | Prompt de comando do tmux      |

Atalhos do `htop`:

| Tecla      | Ação                         |
| ---------- | ---------------------------- |
| `F2`       | Configuração (colunas, cores)|
| `F3` / `F4`| Buscar / filtrar             |
| `F5`       | Modo árvore                  |
| `F6`       | Ordenar por coluna           |
| `F7` / `F8`| Diminui / aumenta o *nice*   |
| `F9`       | Mata o processo              |
| `F10`      | Sai                          |
| `Espaço`   | Marca o processo             |
| `u`        | Só processos de um usuário   |
