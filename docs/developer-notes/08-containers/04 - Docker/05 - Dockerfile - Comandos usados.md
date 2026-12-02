---
title: "Dockerfile: instruções"
description: "Instruções do Dockerfile (FROM, RUN, CMD, ENTRYPOINT, EXPOSE, ENV, VOLUME, WORKDIR, ADD/COPY) e boas práticas de camadas."
sidebar_position: 7
tags: [docker, dockerfile]
created: 2020-02-16
updated: 2026-12-02
---

:::info Resumo
Referência rápida das instruções do **Dockerfile**, com exemplos.
:::

```shell title="construir a imagem"
docker build -t <nome-imagem> <pasta>
docker build -t uniserver .
```

## Instruções

### FROM

Imagem base.

```dockerfile
FROM ubuntu:18.04
```

### LABEL (antigo MAINTAINER)

`MAINTAINER` está depreciado; use `LABEL`.

```dockerfile
LABEL maintainer="<seu-email>"
```

### RUN

Executa comandos na construção da imagem. **Cada `RUN` cria uma camada.**

```dockerfile
RUN apt-get update
RUN apt-get install -y vim
RUN apt-get clean       # limpa o cache do apt
```

### CMD e ENTRYPOINT

- `CMD`: comando padrão do container. O que for passado no final do `docker run` **substitui** o `CMD`. Só vale o último `CMD` do Dockerfile.
- `ENTRYPOINT`: define o programa que sempre roda; o que vier no final do `docker run` vira **argumento**.
- Combinação comum: `ENTRYPOINT` com o processo principal e `CMD` com os parâmetros padrão (que podem ser sobrescritos).

```dockerfile title="exec form (preferida)"
ENTRYPOINT ["apache2ctl"]
CMD ["-D", "FOREGROUND"]
```

```dockerfile title="só CMD"
CMD ["echo", "HELLO WORLD"]
```

![ENTRYPOINT recebendo argumentos passados no docker run](./_resources/3e32658970351ae461d4f88e598adc9f.png)

![Execução do CMD, parecida com rodar no terminal](./_resources/b97ffcf4e2b5175735c720b55f93ecc2.png)

Prefira a *exec form* (lista JSON) à *shell form* (texto corrido):

![Comparação entre exec form e shell form](./_resources/3bf3dc87efb25f5089bea9cc68032865.png)

### EXPOSE

Documenta a porta em que o container escuta. Não publica a porta no host: para isso use `-p` no `docker run`.

```dockerfile
EXPOSE 80
EXPOSE 80 85 8090
```

### ENV

```dockerfile
ENV var1=Uniliva var2=Alves
```

### VOLUME

Cria um volume no caminho indicado, para separar os dados da aplicação.

```dockerfile
VOLUME /opt/web/unisite
```

```shell title="gerenciar volumes"
docker volume --help
docker volume ls
```

Montar uma pasta do host só é possível na execução (`docker run -v`), não no Dockerfile.

### WORKDIR

Diretório de trabalho do container. É criado se não existir.

```dockerfile
WORKDIR /opt/web/unisite
```

### ADD e COPY

Copiam arquivos para a imagem. Prefira `COPY`; `ADD` também extrai `.tar` e baixa URLs.

```dockerfile
ADD app/target/docker-from-zero-to-mastery-0.0.1-SNAPSHOT.jar app.jar
```

![Resultado da cópia do jar para a imagem](./_resources/90e603864ec19b8c7a9e9602c9f5a2b5.png)

## Boas práticas

Cada instrução gera uma camada, então junte os `RUN` e limpe o cache na mesma camada.

```dockerfile title="melhor: uma camada só"
FROM ubuntu:18.04
RUN apt-get update && apt-get install -y \
        apache2 \
        apache2-utils \
        vim \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/*
EXPOSE 80
CMD ["apache2ctl", "-D", "FOREGROUND"]
```

```dockerfile title="evite: uma camada por comando"
FROM ubuntu:18.04
RUN apt-get update
RUN apt-get install -y apache2
RUN apt-get install -y apache2-utils
RUN apt-get install -y vim
RUN apt-get clean
EXPOSE 80
CMD ["apache2ctl", "-D", "FOREGROUND"]
```

## Multi-stage build

Com *multi-stage build* você compila numa imagem com as ferramentas de build e copia só o resultado para uma imagem final enxuta.

```mermaid
flowchart LR
    A[Estágio build<br/>JDK + Gradle] -->|COPY --from=build| B[Estágio final<br/>só o JRE e o jar]
```

```dockerfile title="Dockerfile"
# Estágio 1: compila o projeto
FROM gradle:8-jdk17 AS build
WORKDIR /app
COPY . .
RUN gradle build -x test --no-daemon

# Estágio 2: imagem final, sem JDK nem Gradle
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app/build/libs/*.jar app.jar
ENTRYPOINT ["java", "-jar", "app.jar"]
```

:::tip Dica
As tags de imagem acima são exemplos; confirme as versões disponíveis no Docker Hub antes de usar.
:::
