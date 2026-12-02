---
title: "Java: Streams"
description: "Criar streams e usar min, max, distinct, skip, limit e takeWhile."
sidebar_position: 3
tags: [java, streams]
updated: 2026-12-02
---

:::info Resumo
Exemplos prontos de **Streams** (Java 8+; `takeWhile` exige Java 9+). Os exemplos de `min/max/distinct` usam uma classe `Aluno(String nome, double nota)` que precisa de `toString`, `equals` e `hashCode` (o `distinct` depende deles).
:::

## Criando streams

```java title="CriandoStreams.java"
import java.util.Arrays;
import java.util.List;
import java.util.function.Consumer;
import java.util.stream.Stream;

public class CriandoStreams {
  public static void main(String[] args) {
      Consumer<String> print = System.out::print;
      Consumer<Integer> println = System.out::println;

      Stream<String> langs = Stream.of("Java ", "Lua ", "JS\n");
      langs.forEach(print);

      String[] maisLangs = { "Python ", "Lisp ", "Perl ", "Go\n" };
      Stream.of(maisLangs).forEach(print);
      Arrays.stream(maisLangs).forEach(print);
      Arrays.stream(maisLangs, 1, 4).forEach(print);   // do índice 1 ao 3

      List<String> outrasLangs = Arrays.asList("C ", "PHP ", "Kotlin\n");
      outrasLangs.stream().forEach(print);
      outrasLangs.parallelStream().forEach(print);     // executa em paralelo

      // Streams infinitos: sempre use limit
      Stream.generate(() -> "a").limit(5).forEach(print);
      Stream.iterate(0, n -> n + 1).limit(5).forEach(println);
  }
}
```

Outras formas em [10 Ways to Create a Stream in Java](https://www.geeksforgeeks.org/10-ways-to-create-a-stream-in-java/).

## min e max

```java title="MinMax.java"
Aluno a1 = new Aluno("Ana", 7.1);
Aluno a2 = new Aluno("Luna", 6.1);
Aluno a3 = new Aluno("Gui", 8.1);
Aluno a4 = new Aluno("Gabi", 10);
List<Aluno> alunos = Arrays.asList(a1, a2, a3, a4);

Comparator<Aluno> melhorNota = (aluno1, aluno2) -> {
    if (aluno1.nota > aluno2.nota) return 1;
    if (aluno1.nota < aluno2.nota) return -1;
    return 0;
};
// Equivalente curto: Comparator.comparingDouble(a -> a.nota)
Comparator<Aluno> piorNota = melhorNota.reversed();

System.out.println(alunos.stream().max(melhorNota).get());  // maior nota
System.out.println(alunos.stream().min(piorNota).get());    // maior nota (comparador invertido)
System.out.println(alunos.stream().min(melhorNota).get());  // menor nota
System.out.println(alunos.stream().max(piorNota).get());    // menor nota
```

## distinct, skip, limit e takeWhile

```java title="Outros.java"
List<Aluno> alunos = Arrays.asList(
    new Aluno("Ana", 7.1), new Aluno("Luna", 6.1), new Aluno("Gui", 8.1), new Aluno("Gabi", 10),
    new Aluno("Ana", 7.1), new Aluno("Pedro", 9.1), new Aluno("Gui", 8.1), new Aluno("Maria", 10));

// distinct: valores únicos (precisa de equals e hashCode)
alunos.stream().distinct().forEach(System.out::println);

// skip pula N itens; limit corta o retorno em N
alunos.stream().distinct().skip(2).limit(2).forEach(System.out::println);

// takeWhile retorna até a condição falhar pela primeira vez
alunos.stream().distinct().skip(2).takeWhile(a -> a.nota >= 7).forEach(System.out::println);
```
