---
title: "Gradle: comandos básicos"
description: "Comandos do dia a dia do Gradle: tasks, build, test, run e relatórios."
sidebar_position: 1
tags: [gradle, java]
updated: 2026-12-02
---

:::info Resumo
Comandos mais usados do **Gradle**. Prefira o wrapper do projeto (`./gradlew`) ao `gradle` instalado, para usar a versão certa.
:::

```shell title="comandos do dia a dia"
gradle tasks                  # lista as tasks disponíveis
gradle help --task <task>     # ajuda de uma task específica
gradle init                   # cria um projeto novo
gradle run                    # executa a app (plugin application)
gradle test                   # roda os testes
gradle build                  # compila, testa e empacota
gradle build --scan           # build + relatório online (build scan)
gradle clean build            # limpa antes de buildar
```

As dependências são baixadas automaticamente no primeiro `build`; não existe um "install" separado.

Relatório HTML dos testes (não é cobertura; para cobertura use o plugin `jacoco`):

```text
<projeto>/build/reports/tests/test/index.html
```

## Inspecionar e executar o jar

```shell title="jar"
jar tf app.jar                           # lista o conteúdo
jar xf app.jar META-INF/MANIFEST.MF      # extrai o manifest
cat META-INF/MANIFEST.MF
java -jar app.jar                        # executa
```

Veja também [Utilidades do Java](../../04-linguagens-de-programacao/01-java/02-util.md).
