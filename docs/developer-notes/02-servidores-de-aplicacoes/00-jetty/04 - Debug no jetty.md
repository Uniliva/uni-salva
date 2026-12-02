---
title: "Depuração remota no Jetty"
description: "Habilitar o debug remoto (JDWP) no Jetty e conectar o Eclipse."
sidebar_position: 3
tags: [jetty, java, debug]
updated: 2026-12-02
---

:::info Resumo
Sobe o Jetty com o agente JDWP na porta `9999` e conecta o Eclipse como *Remote Java Application* para depurar a aplicação implantada.
:::

## Habilitar o debug

Por linha de comando:

```shell title="start com debug"
# suspend=n: o Jetty sobe sem esperar o debugger conectar
java -agentlib:jdwp=transport=dt_socket,address=9999,server=y,suspend=n -jar start.jar
```

Ou permanente, no `start.ini` (`--exec` é necessário para abrir uma nova JVM com esses argumentos):

```ini title="start.ini"
--exec
-agentlib:jdwp=transport=dt_socket,address=9999,server=y,suspend=n
# -Xmx2000m
# -verbose:gc
```

:::note Java 9+
Em Java 9+ para aceitar conexões de fora da máquina use `address=*:9999`. Em Java 8 `address=9999` já escuta em todas as interfaces. *Confirmar* na sua versão.
:::

## Conectar o Eclipse

1. Clique com o direito no projeto, **Debug As → Debug Configurations** e crie uma **Remote Java Application** com a mesma porta (`9999`).

   ![Configuração de debug remoto no Eclipse](assets/2023-01-08-12-48-33-image.png)

2. Coloque um breakpoint em um servlet da aplicação.

   ![Breakpoint em um servlet](assets/2023-01-08-12-48-42-image.png)

3. Acesse o servlet pelo navegador; o Eclipse abre a perspectiva Debug no breakpoint.

   ![Eclipse parado no breakpoint](assets/2023-01-08-12-48-48-image.png)

:::warning Segurança
Nunca deixe a porta de debug aberta em produção.
:::
