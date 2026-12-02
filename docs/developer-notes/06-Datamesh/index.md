---
title: "Data Mesh com AWS"
description: "O que é Data Mesh, como montar um exemplo com S3, Glue, Lake Formation e Athena, e os conceitos SOR, SOT e SPEC."
sidebar_position: 1
tags: [datamesh, aws, glue, athena]
updated: 2026-12-02
---

:::info Resumo
**Data Mesh** descentraliza a responsabilidade pelos dados: cada domínio de negócio produz e cuida dos seus dados como **produtos** (com dono, contrato e qualidade), enquanto uma plataforma compartilhada fornece governança, descoberta e acesso seguro.
:::

## Arquitetura de exemplo na AWS

| Conta        | O que tem                                                                    |
| ------------ | ---------------------------------------------------------------------------- |
| Central (plataforma) | **Lake Formation** (permissões e governança) e **Glue Data Catalog** (metadados) |
| Produtoras   | Dados em **S3**, publicados de forma estruturada e com qualidade mínima, registrados no Glue Catalog |
| Consumidoras | **Athena** para consultar com SQL, com acesso ao Glue Catalog para achar os datasets |

O consumidor **não copia** os dados: consulta onde eles estão, com permissões controladas pela governança central. Isso reduz duplicação e melhora a segurança.

Fluxo resumido: o produtor publica em S3, o Glue Catalog passa a conhecer os dados, o consumidor consulta com Athena e o Lake Formation controla quem lê, escreve ou transforma cada conjunto.

## SOR, SOT e SPEC

| Sigla | Nome             | O que é                                                                                 |
| ----- | ---------------- | --------------------------------------------------------------------------------------- |
| SOR   | Source of Record | Onde o dado **nasce** (sistema operacional, banco transacional, log, arquivo externo). Pouco ideal para análise direta |
| SOT   | System of Truth  | Versão **curada** e confiável do dado, limpa, padronizada, particionada e pronta para consumo (dataset consolidado em S3, tabela curada no Glue) |
| SPEC  | Specification    | **Contrato** de uso: campos, regras de negócio, significado dos atributos, frequência de atualização e limites de qualidade |

## O papel do Glue

1. **Descoberta**: o *Glue Crawler* lê arquivos em S3, infere o schema e registra as tabelas no Glue Catalog.
2. **Transformação**: jobs *Glue ETL* limpam valores inválidos, padronizam colunas, fazem joins, particionam por data e convertem formatos.
3. **Publicação**: o resultado volta para o S3 e é registrado no Catalog; as contas consumidoras consultam com Athena.

## Fluxo típico

```mermaid
flowchart LR
    A[Produtor grava dado bruto no S3 - SOR] --> B[Glue Crawler cria ou atualiza o schema no Catalog]
    B --> C[Glue ETL limpa, tipa e particiona]
    C --> D[Dataset curado no S3 - SOT]
    D --> E[SPEC define regras, schema e acesso]
    E --> F[Consumidor consulta com Athena via Glue Catalog]
```

## Resumo

Funciona bem quando há domínio responsável pelo dado, catálogo compartilhado, governança centralizada com Lake Formation, consumo via Athena e transformação com Glue do bruto para o curado.
