---
title: "Java: utilidades do jar"
description: "Comandos para listar o conteúdo de um jar, ler o manifest e executar."
sidebar_position: 1
tags: [java, jar]
updated: 2026-12-02
---

:::info Resumo
Comandos para inspecionar e executar um `.jar`.
:::

```shell title="jar"
jar tf app.jar                         # lista o conteúdo
jar xf app.jar META-INF/MANIFEST.MF    # extrai o manifest
cat META-INF/MANIFEST.MF               # exibe
java -jar app.jar                      # executa
```

:::note Correção
O original usava `java -jar tf`, que não existe; o comando certo é `jar tf` (e `jar xf`).
:::
