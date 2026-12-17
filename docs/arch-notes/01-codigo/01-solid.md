---
title: "SOLID"
description: "Os cinco princípios SOLID explicados com exemplos curtos em Java."
sidebar_position: 1
tags: [solid, orientacao-a-objetos, java]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
SOLID é um conjunto de cinco princípios de orientação a objetos que ajudam a escrever classes com **baixo acoplamento** e **alta coesão**, ou seja, código que muda sem quebrar o resto.
:::

## Quando usar

- Quando uma classe cresce demais e toda mudança mexe em vários lugares.
- Quando adicionar uma regra nova exige editar um `if/else` gigante.
- Quando testar uma classe exige subir meio sistema.

## Conceitos-chave

| Letra | Princípio | Ideia em uma frase |
| ----- | --------- | ------------------ |
| **S** | *Single Responsibility* (responsabilidade única) | Uma classe tem um único motivo para mudar |
| **O** | *Open/Closed* (aberto/fechado) | Aberta para extensão, fechada para modificação |
| **L** | *Liskov Substitution* (substituição de Liskov) | Subclasse pode entrar no lugar da classe pai sem surpresa |
| **I** | *Interface Segregation* (segregação de interfaces) | Interfaces pequenas e específicas |
| **D** | *Dependency Inversion* (inversão de dependência) | Dependa de abstrações, não de implementações |

## Como fazer

### 1. S: responsabilidade única

Aqui a classe calcula, persiste e envia e-mail. Três motivos para mudar numa só classe.

```java title="Antes: PedidoService faz tudo"
class PedidoService {
    void fechar(Pedido pedido) {
        // regra de negócio
        pedido.calcularTotal();
        // persistência
        jdbc.update("INSERT INTO pedido ...");
        // notificação
        smtp.enviar(pedido.getCliente().getEmail(), "Pedido fechado");
    }
}
```

Separando, cada classe muda por um único motivo.

```java title="Depois: cada um com seu papel"
class PedidoService {
    private final PedidoRepository repository;
    private final Notificador notificador;

    PedidoService(PedidoRepository repository, Notificador notificador) {
        this.repository = repository;
        this.notificador = notificador;
    }

    void fechar(Pedido pedido) {
        pedido.calcularTotal();
        repository.salvar(pedido);
        notificador.pedidoFechado(pedido);
    }
}
```

### 2. O: aberto/fechado

Cada desconto novo obriga a editar o `if`. Com uma interface, só adicionamos uma classe.

```java title="Antes: if/else cresce a cada regra"
double desconto(Pedido p, String tipo) {
    if (tipo.equals("VIP")) return p.total() * 0.10;
    if (tipo.equals("BLACKFRIDAY")) return p.total() * 0.20;
    return 0;
}
```

```java title="Depois: extensão por nova classe"
interface RegraDesconto {
    double calcular(Pedido pedido);
}

class DescontoVip implements RegraDesconto {
    public double calcular(Pedido p) { return p.total() * 0.10; }
}

class DescontoBlackFriday implements RegraDesconto {
    public double calcular(Pedido p) { return p.total() * 0.20; }
}
```

### 3. L: substituição de Liskov

Se `Quadrado extends Retangulo` muda o comportamento esperado de `setLargura`, quebrou Liskov. O teste é: onde eu uso o pai, posso trocar pelo filho sem alterar o resultado?

```java title="Violação clássica"
class Retangulo {
    protected int largura, altura;
    void setLargura(int l) { this.largura = l; }
    void setAltura(int a) { this.altura = a; }
    int area() { return largura * altura; }
}

class Quadrado extends Retangulo {
    // força largura = altura e quebra a expectativa de quem usa Retangulo
    @Override void setLargura(int l) { this.largura = l; this.altura = l; }
    @Override void setAltura(int a) { this.largura = a; this.altura = a; }
}
```

Saída esperada de `r.setLargura(5); r.setAltura(2); r.area()` com um `Retangulo` é `10`; com o `Quadrado` dá `4`. A saída é refazer a hierarquia (por exemplo, uma interface `Forma` com `area()`).

### 4. I: segregação de interfaces

Uma interface gorda obriga classes a implementar o que não usam.

```java title="Antes: interface gorda"
interface Funcionario {
    void trabalhar();
    void comer();
    void dirigirEmpilhadeira();
}
```

```java title="Depois: interfaces pequenas"
interface Trabalhador { void trabalhar(); }
interface Operador { void dirigirEmpilhadeira(); }

class Analista implements Trabalhador {
    public void trabalhar() { /* ... */ }
}
```

### 5. D: inversão de dependência

O serviço de alto nível não deve instanciar o detalhe de baixo nível. Ele recebe uma abstração.

```java title="Antes: dependência concreta"
class RelatorioService {
    // acoplado a MySQL, impossível trocar ou testar sem banco
    private final MySqlRepository repo = new MySqlRepository();
}
```

```java title="Depois: depende da interface, recebe por construtor"
class RelatorioService {
    private final VendaRepository repo; // interface

    RelatorioService(VendaRepository repo) {
        this.repo = repo;
    }
}
```

:::tip Ligação com a arquitetura hexagonal
O **D** é a base da [arquitetura hexagonal](../02-arquitetura-de-software/01-arquitetura-hexagonal.md): o domínio define a interface (porta) e a infraestrutura implementa (adaptador).
:::

## Dicas e armadilhas

:::warning Não exagere
Aplicar SOLID em tudo gera interface com uma única implementação e camadas inúteis. Só abstraia quando houver, ou for muito provável haver, uma segunda variação.
:::

- Classe com nome terminando em `Manager`, `Helper` ou `Utils` costuma violar o **S**.
- `instanceof` ou `switch` por tipo espalhado pelo código costuma indicar violação do **O** ou do **L**.
- Dica de ouro: se testar é difícil, provavelmente falta aplicar o **D**.

## Referências

- [SOLID (Wikipédia)](https://pt.wikipedia.org/wiki/SOLID)
- Livro *Clean Architecture*, Robert C. Martin
