---
title: "Gradle: criando tasks"
description: "Como declarar tasks no Gradle, encadear dependências e alterar o comportamento de uma task."
sidebar_position: 2
tags: [gradle, groovy]
updated: 2026-12-02
---

:::info Resumo
Tasks são declaradas com `tasks.register`. O código dentro de `doFirst`/`doLast` roda na **execução**; o que fica direto no bloco roda na **configuração** (a cada build, mesmo sem chamar a task).
:::

## Básico

```groovy title="build.gradle"
tasks.register('teste') {
    println 'Hello world'        // roda na configuração
}

tasks.register('hello') {
    doLast {
        println 'Hello world!'   // roda só quando a task executa
    }
}
```

```shell title="executar"
gradle -q hello     # -q esconde o log do Gradle
gradle hello        # mostra o status da execução
```

## Scripts dentro de tasks

```groovy title="build.gradle"
tasks.register('upper') {
    doLast {
        String someString = 'mY_nAmE'
        println "Original: $someString"
        println "Upper case: ${someString.toUpperCase()}"
    }
}

tasks.register('count') {
    doLast {
        4.times { print "$it " }
    }
}
```

## Dependência entre tasks

```groovy title="build.gradle"
tasks.register('taskX') {
    dependsOn 'taskY'
    doLast { println 'taskX' }
}
tasks.register('taskY') {
    doLast { println 'taskY' }
}
```

`gradle -q taskX` imprime `taskY` e depois `taskX`.

## Alterar uma task existente

`doFirst` entra no início da lista de ações e `doLast` no fim.

```groovy title="build.gradle"
tasks.register('hello') {
    doLast { println 'Hello Earth' }
}
tasks.named('hello') {
    doFirst { println 'Hello Venus' }
}
tasks.named('hello') {
    doLast { println 'Hello Mars' }
}
tasks.named('hello') {
    doLast { println 'Hello Jupiter' }
}
```

Saída esperada de `gradle -q hello`:

```text
Hello Venus
Hello Earth
Hello Mars
Hello Jupiter
```

## Referências

- [Tutorial de tasks (Gradle)](https://docs.gradle.org/current/userguide/tutorial_using_tasks.html)
- [Aplicando plugins com o plugins DSL](https://docs.gradle.org/current/userguide/plugins.html)
