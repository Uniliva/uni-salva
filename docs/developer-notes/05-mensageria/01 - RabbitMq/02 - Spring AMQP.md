---
title: "RabbitMQ: Spring AMQP"
description: "Exemplos de producer e consumer com Spring AMQP: uso simples, configuração Java e Spring Boot."
sidebar_position: 3
tags: [rabbitmq, spring, java]
created: 2020-08-04
updated: 2026-12-02
---

:::info Resumo
Exemplos de uso do **Spring AMQP** para declarar uma fila, enviar e receber mensagens no RabbitMQ.
:::

## Dependência

```xml title="pom.xml"
<dependency>
  <groupId>org.springframework.amqp</groupId>
  <artifactId>spring-rabbit</artifactId>
  <version>2.2.9.RELEASE</version>
</dependency>
```

:::tip Versão
`2.2.9.RELEASE` é de 2020. *Confirmar* a versão atual. Com Spring Boot, o starter `spring-boot-starter-amqp` já traz tudo e dispensa a configuração manual.
:::

## Exemplo simples

```java title="sem Spring"
ConnectionFactory connectionFactory = new CachingConnectionFactory();
AmqpAdmin admin = new RabbitAdmin(connectionFactory);
admin.declareQueue(new Queue("myqueue"));        // cria a fila
AmqpTemplate template = new RabbitTemplate(connectionFactory);
template.convertAndSend("myqueue", "foo");       // envia
String foo = (String) template.receiveAndConvert("myqueue");  // recebe
```

Imports usados: `org.springframework.amqp.core.{AmqpAdmin, AmqpTemplate, Queue}` e `org.springframework.amqp.rabbit.connection.{CachingConnectionFactory, ConnectionFactory}` e `org.springframework.amqp.rabbit.core.{RabbitAdmin, RabbitTemplate}`.

## Com configuração Java

```java title="RabbitConfiguration.java"
@Configuration
public class RabbitConfiguration {

    @Bean
    public ConnectionFactory connectionFactory() {
        return new CachingConnectionFactory("localhost");
    }

    @Bean
    public AmqpAdmin amqpAdmin() {
        return new RabbitAdmin(connectionFactory());
    }

    @Bean
    public RabbitTemplate rabbitTemplate() {
        return new RabbitTemplate(connectionFactory());
    }

    @Bean
    public Queue myQueue() {
        return new Queue("myqueue");
    }
}
```

```java title="usando o template"
ApplicationContext context = new AnnotationConfigApplicationContext(RabbitConfiguration.class);
AmqpTemplate template = context.getBean(AmqpTemplate.class);
template.convertAndSend("myqueue", "foo");
String foo = (String) template.receiveAndConvert("myqueue");
```

## Com Spring Boot (autoconfiguração)

```java title="Application.java"
@SpringBootApplication
public class Application {

    public static void main(String[] args) {
        SpringApplication.run(Application.class, args);
    }

    // envia uma mensagem na inicialização
    @Bean
    public ApplicationRunner runner(AmqpTemplate template) {
        return args -> template.convertAndSend("myqueue", "foo");
    }

    @Bean
    public Queue myQueue() {
        return new Queue("myqueue");
    }

    // consumer: chamado a cada mensagem da fila
    @RabbitListener(queues = "myqueue")
    public void listen(String in) {
        System.out.println(in);
    }
}
```

## Referências

- [Spring AMQP: documentação](https://docs.spring.io/spring-amqp/reference/)
