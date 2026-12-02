---
title: "Dockerizando uma app Java (Spring Boot)"
description: "Dockerfile e docker-compose para uma app Spring Boot com MySQL, e publicação da imagem pelo Travis CI."
sidebar_position: 15
tags: [docker, java, spring, compose]
created: 2020-02-19
updated: 2026-12-02
---

:::info Resumo
Empacota uma app **Spring Boot** em imagem Docker, sobe app e MySQL com Compose e publica a imagem no Docker Hub por CI. Baseado no curso [DockerFromZeroToMastery](https://github.com/leandrocgsi/DockerFromZeroToMastery-SpingBootAndJava).
:::

## 1. Dockerfile da aplicação

```dockerfile title="app/Dockerfile"
FROM openjdk:11-jdk-slim
VOLUME /tmp
# jar gerado pelo maven
ADD app/target/docker-from-zero-to-mastery-0.0.1-SNAPSHOT.jar app.jar
EXPOSE 8080
RUN bash -c 'touch /app.jar'
ENTRYPOINT ["java", "-Djava.security.egd=file:/dev/./urandom", "-jar", "/app.jar"]
```

O jar é gerado antes pelo Maven (`mvn clean package`) e depois copiado para a imagem.

## 2. docker-compose (app + MySQL)

Crie o arquivo na pasta acima da pasta do projeto.

```yaml title="docker-compose.yml"
version: '3.4'
services:
  db:
    image: mysql:5.7.22
    command: mysqld --default-authentication-plugin=mysql_native_password
    restart: always
    environment:
      TZ: America/Sao_Paulo
      MYSQL_ROOT_PASSWORD: <senha-root>
      MYSQL_USER: <usuario>
      MYSQL_PASSWORD: <senha>
      MYSQL_DATABASE: docker_from_zero_to_mastery_java
    ports:
      - "3308:3306"
    networks:
      - udemy-network

  docker-from-zero-to-mastery-java:
    image: docker-from-zero-to-mastery-java
    restart: always
    build:
      context: .                    # onde buscar os arquivos do build
      dockerfile: app/Dockerfile    # Dockerfile usado
    working_dir: /app
    environment:
      TZ: America/Sao_Paulo
    ports:
      - "8080:8080"
    command: mvn spring-boot:run    # confirmar: com ENTRYPOINT no Dockerfile isto vira argumento do java
    depends_on:
      - db
    networks:
      - udemy-network

networks:
  udemy-network:
    driver: bridge
```

## 3. Ajustar a conexão com o banco

Dentro do Compose o host do banco é o **nome do serviço** (`db`), não `localhost`.

```properties title="application.properties"
# antes
spring.datasource.url=jdbc:mysql://localhost:3306/docker_from_zero_to_mastery_java?useTimezone=true&serverTimezone=UTC
# depois
spring.datasource.url=jdbc:mysql://db:3306/docker_from_zero_to_mastery_java?useTimezone=true&serverTimezone=UTC
```

Estrutura do projeto:

![Estrutura de pastas do projeto com app, Dockerfile e docker-compose](./_resources/108776a8c6e5e6cadaa4e2740ceaf035.png)

## 4. Subir

```shell title="build do jar e containers"
cd app && mvn clean package && cd ..
docker-compose up -d       # sobe o MySQL e a aplicação
```

## 5. Publicar com Travis CI

No Travis, crie as variáveis `DOCKER_USERNAME` e `DOCKER_PASSWORD` (usuário e senha/token do Docker Hub) e adicione o arquivo na raiz do repositório. A cada push, o Travis builda e atualiza a imagem no Docker Hub.

```yaml title=".travis.yml"
language: java
jdk:
  - oraclejdk11
before_install:
  - sudo apt-get update
  - cd app/
  - echo "Let's start Maven Package!!!"
  - mvn clean package
  - cd ..
script:
  - docker-compose build
before_deploy:
  - echo $DOCKER_PASSWORD | docker login --username $DOCKER_USERNAME --password-stdin
deploy:
  provider: script
  script:
    docker tag docker-from-zero-to-mastery-java:latest $DOCKER_USERNAME/docker-from-zero-to-mastery-java:$TRAVIS_JOB_ID;
    docker tag docker-from-zero-to-mastery-java:latest $DOCKER_USERNAME/docker-from-zero-to-mastery-java:latest;
    docker push $DOCKER_USERNAME/docker-from-zero-to-mastery-java:$TRAVIS_JOB_ID;
    docker push $DOCKER_USERNAME/docker-from-zero-to-mastery-java:latest;
  on:
    branch: master
notifications:
  email: false
```

:::note Correção
O original tinha `brach: master` (typo) e o arquivo `.travus.yml`; o nome correto é `.travis.yml` e a chave é `branch`. O Travis CI mudou de plano e domínio; *confirmar* se ainda usa.
:::

## 6. Rodar em outra máquina

Copie só o `docker-compose.yml` e troque o `build` por uma imagem do Docker Hub:

```yaml title="docker-compose.yml (trecho do serviço da app)"
  docker-from-zero-to-mastery-java:
    image: <usuario-dockerhub>/docker-from-zero-to-mastery-java
    # ... demais campos iguais, sem a seção build
```

```shell title="subir"
docker-compose up -d
```
