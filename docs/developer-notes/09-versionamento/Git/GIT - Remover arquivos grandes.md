---
title: "Git: remover arquivos grandes"
description: "Usar o BFG Repo-Cleaner para tirar arquivos grandes do histórico do Git."
sidebar_position: 4
tags: [git, bfg]
created: 2020-04-09
updated: 2026-12-02
---

:::info Resumo
Para limpar arquivos grandes (ou segredos) do histórico, use o **BFG Repo-Cleaner**, mais simples e rápido que o `filter-branch`. Veja o [site do BFG](https://rtyley.github.io/bfg-repo-cleaner/).
:::

```shell title="exemplo (ver as opções na documentação do BFG)"
# remove blobs maiores que 50 MB do histórico
java -jar bfg.jar --strip-blobs-bigger-than 50M <repositorio>.git
cd <repositorio>.git
git reflog expire --expire=now --all && git gc --prune=now --aggressive
```

:::warning Reescreve o histórico
Mesmo cuidado de [Excluir do histórico](./GIT%20-%20Excluir%20do%20git%20um%20arquivo_diretório%20do%20histó.md): hashes mudam e o push é forçado. Rode o BFG em um clone `--mirror`. *Confirmar* os comandos na documentação.
:::
