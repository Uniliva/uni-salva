---
# ============================================================
# MODELO DE DOCUMENTAÇÃO - Uniii docs
# Copie este arquivo, renomeie e apague os comentários.
# Arquivos que começam com "_" não aparecem no site (Docusaurus ignora).
# ============================================================
title: "Título curto e claro"            # obrigatório. Substantivo ou "Como fazer X". Sem número.
description: "Uma frase dizendo o que a nota resolve."   # obrigatório. Aparece em busca/SEO.
sidebar_position: 1                      # obrigatório. Ordem dentro da pasta (0 = index).
tags: [docker, linux]                    # opcional. minúsculas, sem acento, sem espaço.
created: 2026-12-02                      # opcional. AAAA-MM-DD.
updated: 2026-12-02                      # opcional. Atualize ao revisar.
---

{/* Não use "# Título" no corpo: o Docusaurus já mostra o `title` do frontmatter. */}

:::info Resumo
Em 1 ou 2 frases: **o que é** e **para que serve**. Quem lê só isto já entende o assunto.
:::

## Quando usar

- Situação 1 em que esta nota ajuda.
- Situação 2.

## Pré-requisitos

- Ferramenta ou versão necessária (ex.: `docker >= 24`).
- Outra nota relacionada: [Instalando o Docker](./exemplo.md).

## Conceitos-chave

- **Termo 1** (*sigla em inglês*): explicação curta.
- **Termo 2**: explicação curta.

```mermaid
flowchart LR
    A[Entrada] --> B[Processo] --> C[Saída]
```

> Diagrama é opcional. Use só quando ajudar a entender um fluxo.

## Como fazer

### 1. Nome do primeiro passo

Uma frase dizendo **o que** o bloco abaixo faz e, se não for óbvio, **por quê**.

```shell title="criar a rede"
# Cria uma rede própria para os containers se enxergarem pelo nome
docker network create minha-rede
```

Saída esperada:

```text
a1b2c3d4e5f6...
```

### 2. Nome do segundo passo

```yaml title="docker-compose.yml"
services:
  app:
    image: minha-app:1.0   # versão fixa, evita surpresa com "latest"
    ports:
      - "8080:80"          # <porta-host>:<porta-container>
```

:::warning Atenção
Algo que quebra, apaga dados ou é fácil de errar.
:::

## Comandos úteis

| Comando                  | O que faz                    |
| ------------------------ | ---------------------------- |
| `docker ps`              | Lista containers em execução |
| `docker logs -f <nome>`  | Acompanha os logs            |

## Dicas e armadilhas

:::tip Dica
Atalho ou boa prática que economiza tempo.
:::

- Erro comum 1 e como resolver.
- Erro comum 2 e como resolver.

## Referências

- [Documentação oficial](https://example.com)
- [Artigo ou vídeo que ajudou](https://example.com)
