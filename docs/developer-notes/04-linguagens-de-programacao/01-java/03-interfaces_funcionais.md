---
title: "Java: interfaces funcionais"
description: "Interfaces funcionais do Java 8, lambdas e exemplos de Predicate, Supplier, Function e operadores."
sidebar_position: 2
tags: [java, lambda]
updated: 2026-12-02
---

:::info Resumo
**Interface funcional** é a que tem um único método abstrato; pode ser implementada com *lambda*. `@FunctionalInterface` é opcional e só faz o compilador reclamar se alguém adicionar um segundo método abstrato. Pode ter `default methods`.
:::

```java title="interface própria e uso com lambda"
@FunctionalInterface
public interface DisplayFunction {
    void mostrar(String string);
}

public static void main(String[] args) {
    DisplayFunction print = (texto) -> System.out.println("Printando o " + texto);
    List<String> lsAprovados = Arrays.asList("uni", "duni", "té");
    lsAprovados.forEach(print);
}
```

## Interfaces que já vêm no Java

| Nome             | Assinatura     | Descrição                                           |
| ---------------- | -------------- | --------------------------------------------------- |
| `Supplier`       | nada → T       | Não recebe nada e devolve um T                      |
| `Consumer`       | T → nada       | Recebe um T e não devolve nada                      |
| `UnaryOperator`  | T → T          | Recebe um T e devolve um T                          |
| `BinaryOperator` | T, T → T       | Recebe dois T e devolve um T                        |
| `Function`       | S → T          | Recebe um S e devolve um T                          |
| `Predicate`      | T → boolean    | Recebe um T e devolve um boolean                    |

## Exemplos

```java title="Predicate"
Predicate<Produto> isCaro = prod -> (prod.preco * (1 - prod.desconto)) >= 750;
Produto produto = new Produto("Notebook", 3893.89, 0.15);
System.out.println(isCaro.test(produto));

Predicate<Integer> isPar = num -> num % 2 == 0;
Predicate<Integer> isTresDigitos = num -> num >= 100 && num <= 999;
System.out.println(isPar.and(isTresDigitos).negate().test(123));
System.out.println(isPar.or(isTresDigitos).test(123));
```

```java title="Supplier"
Supplier<List<String>> umLista = () -> Arrays.asList("Ana", "Bia", "Lia", "Gui");
System.out.println(umLista.get());
```

```java title="Function com andThen"
Function<Integer, String> parOuImpar = numero -> numero % 2 == 0 ? "Par" : "Ímpar";
Function<String, String> oResultadoE = valor -> "O resultado é: " + valor;
Function<String, String> empolgado = valor -> valor + "!!!";
Function<String, String> duvida = valor -> valor + "???";

String resultadoFinal1 = parOuImpar.andThen(oResultadoE).andThen(empolgado).apply(32);
System.out.println(resultadoFinal1);

String resultadoFinal2 = parOuImpar.andThen(oResultadoE).andThen(duvida).apply(33);
System.out.println(resultadoFinal2);

System.out.println(parOuImpar.apply(32));
```

```java title="UnaryOperator: andThen x compose"
UnaryOperator<Integer> maisDois = n -> n + 2;
UnaryOperator<Integer> vezesDois = n -> n * 2;
UnaryOperator<Integer> aoQuadrado = n -> n * n;

// andThen executa na ordem em que foi escrito
int resultado1 = maisDois.andThen(vezesDois).andThen(aoQuadrado).apply(0);
System.out.println(resultado1);

// compose executa do último para o primeiro (maisDois primeiro)
int resultado2 = aoQuadrado.compose(vezesDois).compose(maisDois).apply(0);
System.out.println(resultado2);
```

```java title="BinaryOperator e BiFunction"
BinaryOperator<Double> media = (n1, n2) -> (n1 + n2) / 2;
System.out.println(media.apply(9.8, 5.7));

BiFunction<Double, Double, String> resultado = (n1, n2) -> {
    double notaFinal = (n1 + n2) / 2;
    return notaFinal >= 7 ? "Aprovado" : "Reprovado";
};
System.out.println(resultado.apply(9.7, 4.1));

Function<Double, String> conceito = m -> m >= 7 ? "Aprovado" : "Reprovado";
System.out.println(media.andThen(conceito).apply(9.7, 5.1));
```

## Referências

- [Interfaces funcionais com Java 8 (Sensedia)](https://www.sensedia.com.br/post/interfaces-funcionais-com-java-8)
