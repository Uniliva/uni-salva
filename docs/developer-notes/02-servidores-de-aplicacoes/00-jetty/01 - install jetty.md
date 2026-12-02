---
title: "Instalando o Jetty"
description: "Instalação do Jetty 9.4 no Windows: diretórios, variáveis, módulos, HTTPS com keystore e deploy de WAR."
sidebar_position: 1
tags: [jetty, java, windows, https]
updated: 2026-12-02
---

:::info Resumo
Instala o servidor **Jetty** (testado na 9.4) com `JETTY_HOME` (distribuição) separado de `JETTY_BASE` (suas apps e configs). Exemplos em Windows; no Linux troque `%VAR%` por `$VAR` e `\` por `/`.
:::

## 1. Diretórios

```bat title="criar diretórios"
mkdir C:\opt\jetty
mkdir C:\opt\nexus-app
mkdir C:\opt\temp
```

| Diretório         | Para quê                                                           |
| ----------------- | ------------------------------------------------------------------ |
| `C:\opt\jetty`    | Distribuição do Jetty descompactada (`JETTY_HOME`)                 |
| `C:\opt\nexus-app`| Suas aplicações web e a configuração do servidor (`JETTY_BASE`)    |
| `C:\opt\temp`     | Diretório temporário do Java (`java.io.tmpdir`)                    |

:::tip Por que um temp próprio
Separe do `/tmp` padrão: scripts de limpeza do sistema costumam apagar arquivos que um Jetty de longa duração ainda usa.
:::

## 2. Baixar

Baixe em [eclipse.dev/jetty/download](https://eclipse.dev/jetty/download.php) (usei a 9.4) e descompacte em `C:\opt\jetty`.

## 3. Variáveis de ambiente

```bat title="variáveis"
JETTY_HOME=C:\opt\jetty
JETTY_BASE=C:\opt\nexus-app
TMPDIR=C:\opt\temp
```

Para impedir listagem de diretórios, em `%JETTY_HOME%\etc\webdefault.xml` troque `dirAllowed` para `false`:

```xml title="webdefault.xml"
<init-param>
  <param-name>dirAllowed</param-name>
  <param-value>false</param-value>
</init-param>
```

## 4. Criar o diretório base

```bat title="criar o base com os módulos"
cd %JETTY_BASE%
java -jar %JETTY_HOME%\start.jar --create-startd

REM sem HTTPS
java -jar %JETTY_HOME%\start.jar --add-to-start=http,deploy,jsp,console-capture

REM com HTTPS
java -jar %JETTY_HOME%\start.jar --add-to-start=https,ssl,deploy,jsp,console-capture
```

![Estrutura criada em JETTY_BASE após o --add-to-start](assets/2022-11-02-09-59-16-image.png)

Arquivos gerados em `start.d`:

| Arquivo                | O que configura                  |
| ---------------------- | -------------------------------- |
| `console-capture.ini`  | Logs                             |
| `deploy.ini`           | Caminhos e arquivos de deploy    |
| `http.ini`             | HTTP (porta, host)               |
| `https.ini`            | HTTPS (porta, host)              |
| `ssl.ini`              | Certificados                     |

## 5. Configurações personalizadas

Opções de JVM vão em `%JETTY_BASE%\start.d\start.ini` (crie se não existir). Exemplo para o erro de *timezone* com Oracle (a máquina em fuso diferente do banco):

```ini title="%JETTY_BASE%\start.d\start.ini"
# --exec sobe uma nova JVM para aceitar os argumentos abaixo
--exec
-Doracle.jdbc.timezoneAsRegion=false
```

```ini title="%JETTY_BASE%\start.d\console-capture.ini"
# Novos logs são anexados ao arquivo existente
jetty.console-capture.append=true
# Dias para manter logs antigos
jetty.console-capture.retainDays=30
```

```ini title="%JETTY_BASE%\start.d\http.ini"
jetty.http.port=8080
```

:::note Correção
O texto original mandava editar `%JETTY_BASE%\start.ini`, mas com `--create-startd` as configurações ficam em `start.d`. *Confirmar* na sua instalação qual dos dois existe.
:::

## 6. HTTPS com certificado

Se não adicionou os módulos no passo 4:

```bat title="adicionar módulos ssl e https"
java -jar %JETTY_HOME%\start.jar --add-to-start=https,ssl,deploy,jsp,console-capture
```

### Ofuscar a senha

A senha deve ser a mesma do certificado e do keystore.

```bat title="gerar senha ofuscada"
cd %JETTY_HOME%\lib
java -cp jetty-util-<versao>.jar org.eclipse.jetty.util.security.Password <sua-senha>
```

Saída esperada (use a linha `OBF:`):

```text
OBF:<senha-ofuscada>
MD5:<hash>
```

### Montar o keystore (JKS) a partir de um `.pfx`

No Linux:

```shell title="pfx para JKS"
keytool -importkeystore -srckeystore <certificado>.pfx -srcstoretype pkcs12 -destkeystore keystore -deststoretype JKS
```

No Windows, com o [KeyStore Explorer](https://keystore-explorer.org/) aberto como administrador:

1. Crie um keystore novo do tipo **JKS**.

   ![Escolhendo o tipo JKS no KeyStore Explorer](assets/2022-11-02-10-19-24-image.png)

2. Importe o certificado `.pfx` (informe a senha e procure o arquivo).

   ![Importando o pfx](assets/2022-11-02-10-20-24-image.png)

   ![Selecionando o arquivo do certificado](assets/2022-11-02-10-21-32-image.png)

3. Confirme o alias, defina a senha do keystore (por facilidade, a mesma do certificado) e salve com o nome `keystore`.

   ![Confirmando o alias](assets/2022-11-02-10-24-05-image.png)

   ![Definindo a senha do keystore](assets/2022-11-02-10-24-32-image.png)

   ![Salvando o keystore](assets/2022-11-02-10-27-06-image.png)

Copie o keystore para o base e aponte no `ssl.ini`:

```bat title="copiar o keystore"
copy keystore %JETTY_BASE%\etc
```

```ini title="%JETTY_BASE%\start.d\ssl.ini"
# Porta HTTPS
jetty.ssl.port=8443
# Use a senha ofuscada gerada acima nas três
jetty.sslContext.keyStorePassword=OBF:<senha-ofuscada>
jetty.sslContext.keyManagerPassword=OBF:<senha-ofuscada>
jetty.sslContext.trustStorePassword=OBF:<senha-ofuscada>
```

Acesse `https://localhost:8443` (o navegador avisa que é inseguro) ou `https://<seu-dominio>:8443` (seguro, se o certificado for válido).

## 7. Deploy

Copie os `.war` e o front para `%JETTY_BASE%\webapps`. Para rodar como serviço do Windows, veja [Configurando como serviço](./02%20-%20Serviço%20jetty.md).

Para servir um WAR na raiz (`/`), crie um XML junto das apps:

```xml title="webapps/<app>.xml"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE Configure PUBLIC "-//Jetty//Configure//EN" "http://www.eclipse.org/jetty/configure_9_0.dtd">
<Configure class="org.eclipse.jetty.webapp.WebAppContext">
  <Set name="contextPath">/</Set>
  <Set name="war">/opt/jetty/webapps/<app>.war</Set>
</Configure>
```

## 8. Ver logs

```powershell title="acompanhar log (PowerShell)"
# logs da aplicação
Get-Content C:\opt\nexus-app\logs\<arquivo>.log -Wait -Tail 100

# logs do serviço do Windows
Get-Content C:\opt\logs\<arquivo>.log -Wait -Tail 100
```
