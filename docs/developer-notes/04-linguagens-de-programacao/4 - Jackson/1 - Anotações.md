---
title: "Jackson: anotações"
description: "Anotações mais usadas do Jackson para serializar, desserializar e controlar propriedades JSON em Java."
sidebar_position: 4
tags: [java, jackson, json]
updated: 2026-12-02
---

:::info Resumo
Colinha das anotações do **Jackson** agrupadas por uso: serialização, desserialização, inclusão de propriedades e gerais. Baseado no guia da [Baeldung](https://www.baeldung.com/jackson-annotations).
:::

## Serialização

### `@JsonRawValue`

Serializa o conteúdo do campo como JSON cru, sem aspas/escape.

```java
public class RawBean {
    public String name;

    @JsonRawValue
    public String json;     // ex.: new RawBean("My bean", "{\"attr\":false}")
}
```

Saída esperada:

```json
{ "name": "My bean", "json": { "attr": false } }
```

### `@JsonValue`

Um único método que serializa a instância inteira (útil em enums).

```java
public enum TypeEnumWithValue {
    TYPE1(1, "Type A"), TYPE2(2, "Type 2");

    private Integer id;
    private String name;
    // construtor padrão

    @JsonValue
    public String getName() { return name; }
}
```

### `@JsonRootName`

Envolve o objeto em um nome raiz. Só funciona com `WRAP_ROOT_VALUE` habilitado.

```java
@JsonRootName(value = "user")
public class UserWithRoot {
    public int id;
    public String name;
}

// habilitar no ObjectMapper
new ObjectMapper().enable(SerializationFeature.WRAP_ROOT_VALUE);
```

Saída esperada:

```json
{ "user": { "id": 1, "name": "John" } }
```

### `@JsonSerialize`

Usa um serializador personalizado.

```java
public class EventWithSerializer {
    public String name;

    @JsonSerialize(using = CustomDateSerializer.class)
    public Date eventDate;
}
```

## Desserialização

### `@JsonCreator` e `@JsonProperty`

Escolhem o construtor usado ao desserializar; úteis quando o JSON não bate com a classe. Aqui o JSON tem `theName`, mas a classe tem `name`.

```java
public class BeanWithCreator {
    public int id;
    public String name;

    @JsonCreator
    public BeanWithCreator(
            @JsonProperty("id") int id,
            @JsonProperty("theName") String name) {
        this.id = id;
        this.name = name;
    }
}
```

```json
{ "id": 1, "theName": "My bean" }
```

### `@JacksonInject`

O valor vem de injeção e não do JSON.

```java
public class BeanWithInject {
    @JacksonInject
    public int id;
    public String name;
}

String json = "{\"name\":\"My bean\"}";
InjectableValues inject = new InjectableValues.Std().addValue(int.class, 1);
BeanWithInject bean = new ObjectMapper().reader(inject)
    .forType(BeanWithInject.class)
    .readValue(json);
// bean.name = "My bean", bean.id = 1
```

### `@JsonDeserialize`

Usa um desserializador personalizado.

```java
public class EventWithDeserializer {
    public String name;

    @JsonDeserialize(using = CustomDateDeserializer.class)
    public Date eventDate;
}
```

### `@JsonAlias`

Nomes alternativos aceitos na leitura.

```java
public class AliasBean {
    @JsonAlias({ "fName", "f_name" })
    private String firstName;
    private String lastName;
}
```

## Inclusão de propriedades

```java title="@JsonIgnoreProperties (classe): ignora campos pelo nome"
@JsonIgnoreProperties({ "id" })
public class BeanWithIgnore {
    public int id;
    public String name;
}
```

```java title="@JsonIgnore (campo)"
public class BeanWithIgnore {
    @JsonIgnore
    public int id;
    public String name;
}
```

```java title="@JsonIgnoreType: ignora todas as propriedades desse tipo"
public class User {
    public int id;
    public Name name;

    @JsonIgnoreType
    public static class Name {
        public String firstName;
        public String lastName;
    }
}
```

```java title="@JsonInclude: exclui nulos, vazios ou padrão"
@JsonInclude(Include.NON_NULL)
public class MyBean {
    public int id;
    public String name;
}
```

## Gerais

### `@JsonProperty`

Define o nome da propriedade no JSON, útil com getters e setters fora do padrão.

```java
public class MyBean {
    public int id;
    private String name;

    @JsonProperty("name")
    public void setTheName(String name) { this.name = name; }

    @JsonProperty("name")
    public String getTheName() { return name; }
}
```

### `@JsonFormat`

Formato de datas/horas.

```java
public class EventWithFormat {
    public String name;

    @JsonFormat(shape = JsonFormat.Shape.STRING, pattern = "dd-MM-yyyy hh:mm:ss")
    public Date eventDate;
}
```

### `@JsonManagedReference` e `@JsonBackReference`

Resolvem relação pai/filho e evitam loop infinito: o lado *managed* é serializado e o lado *back* é omitido.

```java
public class ItemWithRef {
    public int id;
    public String itemName;

    @JsonManagedReference
    public UserWithRef owner;
}

public class UserWithRef {
    public int id;
    public String name;

    @JsonBackReference
    public List<ItemWithRef> userItems;
}
```

## Anotação customizada

`@JacksonAnnotationsInside` agrupa várias anotações em uma só.

```java
@Retention(RetentionPolicy.RUNTIME)
@JacksonAnnotationsInside
@JsonInclude(Include.NON_NULL)
@JsonPropertyOrder({ "name", "id", "dateCreated" })
public @interface CustomAnnotation {}

@CustomAnnotation
public class BeanWithCustomAnnotation {
    public int id;
    public String name;
    public Date dateCreated;
}
```

Com `new BeanWithCustomAnnotation(1, "My bean", null)`, a saída esperada é:

```json
{ "name": "My bean", "id": 1 }
```
