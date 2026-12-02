---
title: "Gradle: dependências"
description: "Diferença entre api e implementation e as configurações antigas removidas no Gradle 7."
sidebar_position: 3
tags: [gradle, java]
updated: 2026-12-02
---

:::info Resumo
Use `implementation` por padrão. Use `api` só em biblioteca cujos tipos aparecem na API pública e precisam ser vistos pelos consumidores.
:::

```groovy title="build.gradle"
dependencies {
    // api: exposta aos consumidores (entra no classpath de compilação deles). Requer o plugin java-library
    api 'org.apache.httpcomponents:httpclient:4.5.7'
    // implementation: interna, não vaza para os consumidores
    implementation 'org.apache.commons:commons-lang3:3.5'
    testImplementation 'junit:junit:4.13.2'
}
```

## Configurações removidas no Gradle 7

| Antiga    | Use agora                              |
| --------- | -------------------------------------- |
| `compile` | `implementation` (ou `api`)            |
| `runtime` | `runtimeOnly`                          |

:::note Correção
A nota original mapeava `runtime` para `api`, o que está errado: `runtime` virou `runtimeOnly`.
:::
