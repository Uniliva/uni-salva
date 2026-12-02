---
title: "Ubuntu: fontes e performance"
description: "Instalar fontes de terminal e o preload no Ubuntu."
sidebar_position: 3
tags: [linux, ubuntu]
updated: 2026-12-02
---

:::info Resumo
Ajustes rápidos de Ubuntu. Para pacotes veja [APT](./00%20-%20APT.md); para velocidade geral veja [Dicas para deixar o Ubuntu mais rápido](./Dicas%20parra%20deixar%20o%20ubunto%20mais%20rapido.md).
:::

## Fontes para terminal

```shell title="Hack e Fira Code"
sudo apt install fonts-hack-ttf fonts-firacode -y
```

## Preload

O `preload` é um daemon que aprende quais apps você mais usa e os pré-carrega em segundo plano.

```shell title="instalar o preload"
sudo apt install preload -y
```
