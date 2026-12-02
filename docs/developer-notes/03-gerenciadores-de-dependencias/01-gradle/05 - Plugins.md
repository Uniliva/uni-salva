---
title: "Gradle: plugins"
description: "Como aplicar plugins no Gradle com o bloco plugins, pluginManagement e buildscript."
sidebar_position: 4
tags: [gradle, plugins]
updated: 2026-12-02
---

:::info Resumo
Plugins adicionam tasks e convenções ao build. Prefira o bloco `plugins {}`; `buildscript {}` + `apply plugin` é o jeito legado.
:::

## Aplicar plugins

```groovy title="build.gradle"
plugins {
    id 'java'                                       // plugin embutido
    id 'org.jetbrains.kotlin.jvm' version '1.9.0'   // de terceiros, com versão
    id 'com.github.johnrengelman.shadow' version '8.1.1' apply false  // declara sem aplicar
}
```

```kotlin title="build.gradle.kts"
plugins {
    java
    id("org.jetbrains.kotlin.jvm") version "1.9.0"
    id("com.github.johnrengelman.shadow") version "8.1.1" apply false
}
```

`apply false` resolve a versão sem aplicar no projeto atual; útil no *root* de um multi-projeto, aplicando só nos subprojetos.

## Repositórios de plugins (`settings.gradle`)

```groovy title="settings.gradle"
pluginManagement {
    repositories {
        gradlePluginPortal()
        mavenCentral()
        maven { url 'https://<repositorio-da-empresa>/repository/maven-public/' }
    }
}
```

## Legado: `buildscript`

Só para plugins antigos que exigem classpath do build.

```groovy title="build.gradle"
buildscript {
    repositories { mavenCentral() }
    dependencies { classpath 'com.some:old-plugin:1.2.3' }
}
apply plugin: 'com.some.old-plugin'
```

## Exemplos

```groovy title="aplicação executável"
plugins { id 'application' }
application { mainClass = 'com.example.Main' }
```

```groovy title="fat jar com Shadow"
plugins { id 'com.github.johnrengelman.shadow' version '8.1.1' }
// depois: gradle shadowJar
```

:::warning Shadow
O plugin `com.github.johnrengelman.shadow` foi descontinuado; o fork ativo é `com.gradleup.shadow`. *Confirmar* a versão atual no Plugin Portal.
:::

## Comandos úteis

```shell title="descobrir tasks"
./gradlew tasks --all                 # tasks adicionadas pelos plugins
./gradlew help --task compileJava     # detalhes de uma task
```

## Dicas e armadilhas

- Declare versões explícitas para builds reproduzíveis.
- Não misture `plugins {}` e `buildscript {}` para o mesmo plugin.
- Procure ids e versões no [Plugin Portal](https://plugins.gradle.org/).

## Referências

- [Plugins (Gradle)](https://docs.gradle.org/current/userguide/plugins.html)
- [Plugin management](https://docs.gradle.org/current/userguide/plugin_management.html)
- [Plugins principais](https://docs.gradle.org/current/userguide/plugin_reference.html)
