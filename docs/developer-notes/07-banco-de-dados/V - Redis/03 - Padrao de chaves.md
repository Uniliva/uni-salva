---
title: "Redis: padrão de chaves"
description: "Convenção tipo:identificador:campo para nomear chaves e facilitar as buscas."
sidebar_position: 3
tags: [redis, boas-praticas]
created: 2020-12-02
updated: 2026-12-02
---

:::info Resumo
Use um padrão fixo de nome de chave, separado por `:`, para facilitar buscas com `KEYS`/`SCAN`.
:::

```text
tipo:identificador:campo
```

Exemplo: `resultado:24-05-2015:megasena`

- **tipo**: o tipo do objeto (`resultado`).
- **identificador**: o que o diferencia dos outros (a data).
- **campo**: onde o objeto é guardado (`megasena`).
