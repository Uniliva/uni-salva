---
title: "Boas práticas de programação"
description: "DRY, KISS, YAGNI, composição, testes, revisão de código e outros hábitos que evitam dor de cabeça."
sidebar_position: 3
tags: [boas-praticas, dry, kiss, yagni, testes]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Um checklist de hábitos que valem em qualquer linguagem: simplicidade, nada de duplicação desnecessária, testes confiáveis e revisão de código.
:::

## Quando usar

- Como guia ao começar um projeto novo.
- Como checklist de revisão de pull request.

## Conceitos-chave

| Sigla | Significado | Em uma frase |
| ----- | ----------- | ------------ |
| **DRY** | *Don't Repeat Yourself* | Cada regra de negócio mora em um lugar só |
| **KISS** | *Keep It Simple, Stupid* | A solução mais simples que resolve |
| **YAGNI** | *You Aren't Gonna Need It* | Não construa o que ninguém pediu ainda |
| **Lei de Demeter** | Princípio do menor conhecimento | Fale só com amigos diretos: `a.getB().getC().faz()` é cheiro ruim |
| **Composição > herança** | | Monte comportamento juntando objetos, não herdando |
| **Imutabilidade** | | Objetos que não mudam depois de criados evitam bugs de estado |

## Como fazer

### 1. Prefira composição à herança

Herança prende o filho ao pai. Composição permite trocar o comportamento depois.

```java title="Composição: comportamento injetado"
class Pedido {
    private final CalculadoraFrete frete; // trocável

    Pedido(CalculadoraFrete frete) { this.frete = frete; }

    double total() { return itens.soma() + frete.calcular(this); }
}
```

### 2. Duplicação: espere o terceiro caso

DRY errado é pior que duplicação. Duas partes parecidas hoje podem evoluir diferente amanhã. Regra prática: abstraia na **terceira** repetição (*rule of three*).

### 3. Escreva testes que valem a pena

Siga a pirâmide: muitos testes unitários, alguns de integração, poucos ponta a ponta.

```java title="Teste unitário no padrão Arrange, Act, Assert"
@Test
void deveAplicarDescontoVip() {
    // arrange: monta o cenário
    var pedido = new Pedido(100.0);
    var regra = new DescontoVip();

    // act: executa a ação
    double desconto = regra.calcular(pedido);

    // assert: confere o resultado
    assertEquals(10.0, desconto);
}
```

### 4. Configuração fora do código

Segredos e URLs vêm de variáveis de ambiente, nunca do repositório.

```java title="Lendo configuração do ambiente"
String url = System.getenv("DATABASE_URL"); // <url-do-banco> definida no deploy
```

### 5. Logs úteis

Registre o que ajuda a investigar: identificador, operação e resultado. Nunca logue senha, token ou dado pessoal.

```text
INFO  pedido.fechado pedidoId=123 total=250.00 duracaoMs=42
```

## Dicas e armadilhas

:::warning Otimização prematura
Meça antes de otimizar. Código ilegível "porque é mais rápido" sem benchmark é só dívida técnica.
:::

- Commits pequenos e com mensagem que explica o *porquê*.
- Revisão de código revisa ideias e riscos, deixe estilo para o *linter*.
- Cobertura de testes alta não garante qualidade: teste comportamento, não implementação.
- Atualize dependências com frequência, em passos pequenos.

## Referências

- Livro *The Pragmatic Programmer*, Hunt e Thomas
- [Refactoring Guru](https://refactoring.guru/pt-br)
- Veja também: [SOLID](./01-solid.md) e [Clean code](./02-clean-code.md)
