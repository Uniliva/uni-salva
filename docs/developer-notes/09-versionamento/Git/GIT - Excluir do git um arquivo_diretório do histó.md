---
title: "Git: excluir arquivo ou pasta do histórico"
description: "Apagar um arquivo ou diretório de todo o histórico do Git com filter-branch e reenviar ao remoto."
sidebar_position: 3
tags: [git, historico]
created: 2020-03-24
updated: 2026-12-02
---

:::info Resumo
Reescreve o histórico para apagar um arquivo ou pasta (por exemplo, algo sensível commitado por engano) de **todos** os commits.
:::

:::danger Reescreve o histórico
Todos os hashes mudam e o push precisa ser forçado. Avise a equipe (cada pessoa precisará re-clonar ou ajustar) e faça backup antes. Se o segredo já foi publicado, **troque-o**: apagar do histórico não basta.
:::

:::tip Alternativas modernas
O próprio Git recomenda `git filter-repo` no lugar do `filter-branch`; para arquivos grandes ou segredos, veja o [BFG](./GIT%20-%20Remover%20arquivos%20grandes.md). *Confirmar* o uso na sua versão.
:::

## 1. Remover do histórico local

```shell title="arquivo"
git filter-branch --force --index-filter \
  "git rm --cached --ignore-unmatch <caminho/do/arquivo>" \
  --prune-empty --tag-name-filter cat -- --all
```

```shell title="diretório (-r recursivo)"
git filter-branch --force --index-filter \
  "git rm -r --cached --ignore-unmatch <caminho/do/diretorio>" \
  --prune-empty --tag-name-filter cat -- --all
```

| Opção                  | O que faz                                                                 |
| ---------------------- | ------------------------------------------------------------------------- |
| `--force`              | Força a execução                                                          |
| `--index-filter`       | Reescreve o índice; com `git rm --cached --ignore-unmatch` apaga o caminho de todo o histórico |
| `--prune-empty`        | Remove commits que ficaram vazios                                         |
| `--tag-name-filter cat`| Atualiza também as tags                                                   |
| `-- --all`             | Reescreve todas as branches (o `--` separa os parâmetros)                 |

Se o arquivo já teve outros caminhos (renomeado, movido), rode o comando também para cada um deles.

## 2. Enviar para o remoto

```shell title="forçar push de branches e tags"
git push origin --force --all
git push origin --force --tags
```

## 3. Atualizar os outros clones

```shell title="rebase em vez de merge"
# evita que os arquivos reapareçam como untracked
git pull --rebase
```
