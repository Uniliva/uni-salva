---
title: "Git: criando alias"
description: "Atalhos de comandos do Git no arquivo .gitconfig."
sidebar_position: 2
tags: [git, alias]
created: 2019-06-12
updated: 2026-12-02
---

:::info Resumo
Alias são atalhos para comandos do Git, definidos na seção `[alias]` do `~/.gitconfig`.
:::

```ini title="~/.gitconfig"
[user]
    name = <seu-nome>
    email = <seu-email>
[alias]
    st = status
    co = checkout
    br = branch
    diffc = diff --cached
```

Também dá para criar pelo terminal:

```shell title="alias via git config"
git config --global alias.st status
```
