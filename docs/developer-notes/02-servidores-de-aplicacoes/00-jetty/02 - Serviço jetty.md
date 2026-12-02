---
title: "Jetty como serviço no Windows"
description: "Registrar o Jetty como serviço do Windows usando o Apache Commons Daemon (ProcRun)."
sidebar_position: 2
tags: [jetty, windows, servico]
updated: 2026-12-02
---

:::info Resumo
Usa o **Apache Commons Daemon (ProcRun)** para instalar o Jetty como serviço do Windows, que sobe junto com a máquina.
:::

## Pré-requisitos

- Jetty instalado, veja [Instalando o Jetty](./01%20-%20install%20jetty.md).
- Binários do ProcRun, baixados em [downloads.apache.org/commons/daemon/binaries](https://downloads.apache.org/commons/daemon/binaries/windows/). Copie `prunmgr.exe` e `prunsrv.exe` para `C:\opt`.

## Criar o serviço

Crie `C:\opt\install-jetty-service.bat` com o conteúdo abaixo e dê dois cliques para instalar.

```bat title="C:\opt\install-jetty-service.bat"
@echo off
set SERVICE_NAME=JettyService
set JETTY_HOME=C:\opt\jetty
set JETTY_BASE=C:\opt\nexus-app
set STOPKEY=<chave-de-parada>
set STOPPORT=50001

set PR_INSTALL=C:\opt\prunsrv.exe

@REM Logs do serviço
set PR_LOGPREFIX=%SERVICE_NAME%
set PR_LOGPATH=C:\opt\logs
set PR_STDOUTPUT=auto
set PR_STDERROR=auto
set PR_LOGLEVEL=Debug

@REM Caminho do Java (ajuste para o JDK que você usa)
set JAVA_HOME=C:\Program Files\Java\<jdk>
set PR_JVM=%JAVA_HOME%\jre\bin\server\jvm.dll
set PR_CLASSPATH=%JETTY_HOME%\start.jar;%JAVA_HOME%\lib\tools.jar

@REM Memória da JVM (MB)
set PR_JVMMS=128
set PR_JVMMX=512
set PR_JVMSS=4000
set PR_JVMOPTIONS=-Duser.dir="%JETTY_BASE%";-Djava.io.tmpdir="C:\opt\temp";-Djetty.home="%JETTY_HOME%";-Djetty.base="%JETTY_BASE%"

@REM Início
set JETTY_START_CLASS=org.eclipse.jetty.start.Main
set PR_STARTUP=auto
set PR_STARTMODE=java
set PR_STARTCLASS=%JETTY_START_CLASS%
set PR_STARTPARAMS=STOP.KEY="%STOPKEY%";STOP.PORT=%STOPPORT%

@REM Parada
set PR_STOPMODE=java
set PR_STOPCLASS=%JETTY_START_CLASS%
set PR_STOPPARAMS=--stop;STOP.KEY="%STOPKEY%";STOP.PORT=%STOPPORT%;STOP.WAIT=10

"%PR_INSTALL%" //IS/%SERVICE_NAME% ^
  --DisplayName="%SERVICE_NAME%" ^
  --Install="%PR_INSTALL%" ^
  --Startup="%PR_STARTUP%" ^
  --LogPath="%PR_LOGPATH%" ^
  --LogPrefix="%PR_LOGPREFIX%" ^
  --LogLevel="%PR_LOGLEVEL%" ^
  --StdOutput="%PR_STDOUTPUT%" ^
  --StdError="%PR_STDERROR%" ^
  --JavaHome="%JAVA_HOME%" ^
  --Jvm="%PR_JVM%" ^
  --JvmMs="%PR_JVMMS%" ^
  --JvmMx="%PR_JVMMX%" ^
  --JvmSs="%PR_JVMSS%" ^
  --JvmOptions=%PR_JVMOPTIONS% ^
  --Classpath="%PR_CLASSPATH%" ^
  --StartMode="%PR_STARTMODE%" ^
  --StartClass="%JETTY_START_CLASS%" ^
  --StartParams="%PR_STARTPARAMS%" ^
  --StopMode="%PR_STOPMODE%" ^
  --StopClass="%PR_STOPCLASS%" ^
  --StopParams="%PR_STOPPARAMS%"

if not errorlevel 1 goto installed
echo Failed to install "%SERVICE_NAME%" service.  Refer to log in %PR_LOGPATH%
goto end

:installed
echo The Service "%SERVICE_NAME%" has been installed

:end
```

Depois abra os **Serviços** do Windows (`services.msc`) e inicie o `JettyService`.

![Serviço JettyService na lista de serviços do Windows](assets/2022-11-02-10-43-58-image.png)

:::warning Versão do Java
O script original usava JDK 1.7 (`jre\bin\server\jvm.dll` e `tools.jar` só existem até o Java 8). Em JDK 9+ o caminho da `jvm.dll` é `%JAVA_HOME%\bin\server\jvm.dll` e não há `tools.jar`. *Confirmar* conforme o JDK instalado.
:::

:::tip Pasta de logs
Crie `C:\opt\logs` antes de iniciar o serviço, para o `PR_LOGPATH` existir.
:::
