---
title: "Git: comandos essenciais"
description: "Colinha de Git: configuração, commits, histórico, desfazer, branches, merge, rebase, stash, remotos e submódulos."
sidebar_position: 1
tags: [git, versionamento]
created: 2018-01-11
updated: 2026-12-02
---

:::info Resumo
**Git** é um sistema de versionamento de código distribuído. Esta é a colinha dos comandos que mais uso, agrupados por tarefa.
:::

```mermaid
flowchart LR
    W[Working directory] -->|git add| S[Staging area]
    S -->|git commit| L[Repositório local]
    L -->|git push| R[Repositório remoto]
    R -->|git fetch| L
    L -->|git checkout / switch| W
    R -->|git pull = fetch + merge| W
```

## Configurar

```shell title="identidade global"
git config --global user.name "<seu-nome>"
git config --global user.email "<seu-email>"

# remover
git config --global --unset user.name
git config --global --unset user.email
```

### Conectar ao GitHub por SSH

```shell title="gerar a chave e copiar a pública"
ssh-keygen -t ed25519 -C "<seu-email>"
cat ~/.ssh/id_ed25519.pub
```

Cole a chave pública em **GitHub → Settings → SSH and GPG keys**.

## Repositório local

```shell title="criar e ignorar arquivos"
git init
tree .git      # opcional: ver o que há dentro de .git (precisa do tree instalado)
```

Para não commitar certos arquivos, crie um `.gitignore` com um arquivo ou pasta por linha.

## Dia a dia

```shell title="adicionar, ver status e commitar"
git add .                  # tudo
git add "*.txt"            # só os .txt
git add <arquivo>
git status
git commit -m "<mensagem>"
```

```shell title="ver alterações"
git diff                   # antes do git add
git diff --staged          # depois do git add
```

```shell title="histórico"
git log
git log --oneline                           # uma linha por commit
git log --oneline --decorate --all --graph  # com branches e ramificações em grafo
git log -p                                  # com o que mudou em cada commit
gitk                                        # interface gráfica
```

## Desfazer

```shell title="descartar e tirar do stage"
git restore <arquivo>                # descarta alterações locais (antigo: git checkout <arquivo>)
git restore --staged <arquivo>       # tira do stage (antigo: git reset HEAD <arquivo>)
```

```shell title="desfazer commit local"
git reset --soft <hash-anterior>     # mantém as alterações no stage
git reset --mixed <hash-anterior>    # mantém as alterações como modified (padrão)
git reset --hard <hash-anterior>     # apaga o commit e as alterações
```

:::danger reset --hard
`git reset --hard` descarta alterações sem volta. Se o commit já foi enviado ao remoto, prefira `git revert <hash>`.
:::

## Branches

```shell title="criar, trocar, apagar"
git branch                          # lista
git branch <nome>                   # cria
git checkout -b <nome>              # cria e já troca (ou: git switch -c <nome>)
git checkout <nome>                 # troca (ou: git switch <nome>)
git branch -d <nome>                # apaga local
git push origin --delete <nome>     # apaga no remoto
git cherry-pick <hash>              # aplica um commit específico na branch atual
```

## Merge e rebase

```shell title="juntar branches"
git merge <branch-com-as-novidades>     # aplica os commits da outra branch por cima
git rebase <branch-base>                # reaplica os seus commits, um a um, sobre a outra branch
git mergetool -t meld                   # resolver conflitos com o meld
```

:::warning Rebase
Não faça rebase de commits que já foram enviados para o remoto e que outras pessoas usam.
:::

## Stash

```shell title="guardar alterações temporariamente"
git stash save "<descrição>"
git stash list
git stash apply stash@{<n>}      # recupera e mantém no stash
git stash pop                    # recupera e remove do stash
git stash drop stash@{<n>}       # apaga
git stash branch <nova-branch>   # cria uma branch a partir do stash
```

## Remotos

```shell title="clonar e configurar o remoto"
git clone <url> [<pasta>]
git remote -v
git remote add origin <url>
```

```shell title="enviar e receber"
git push -u origin <branch>
git pull origin <branch>      # fetch + merge automático: atenção
git fetch origin <branch>     # só baixa; depois faça o merge/rebase
```

## Submódulos

```shell title="submódulos"
git submodule add <repositorio.git> <pasta>
git submodule update --init --recursive
```

## Limpar branches locais já apagadas no remoto

```shell title="remove branches marcadas como gone"
git fetch --all -p; git branch -vv | grep ": gone]" | awk '{ print $1 }' | xargs -n 1 git branch -d
```

## Outras notas

- [Criar alias](./GIT%20-%20Criando%20alias.md)
- [Remover arquivo ou pasta do histórico](./GIT%20-%20Excluir%20do%20git%20um%20arquivo_diretório%20do%20histó.md)
- [Remover arquivos grandes](./GIT%20-%20Remover%20arquivos%20grandes.md)

## Referências

- [Pro Git (pt-br)](https://git-scm.com/book/pt-br/v2)
