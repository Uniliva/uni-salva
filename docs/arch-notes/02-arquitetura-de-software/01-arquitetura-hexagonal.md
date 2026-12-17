---
title: "Arquitetura hexagonal"
description: "Portas e adaptadores: como isolar o domínio de banco, API e frameworks, com exemplo em Java."
sidebar_position: 1
tags: [arquitetura, hexagonal, ports-and-adapters, java]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
A arquitetura hexagonal (ou *Ports and Adapters*, de Alistair Cockburn) coloca as **regras de negócio no centro** e empurra tudo que é detalhe (banco, HTTP, fila, framework) para fora, ligado por **portas** (interfaces) e **adaptadores** (implementações).
:::

## Quando usar

- Quando a regra de negócio é rica e precisa ser testada sem banco nem framework.
- Quando é provável trocar tecnologia de fora (banco, broker, provedor de pagamento).
- Quando o mesmo caso de uso é chamado por vários meios (REST, fila, CLI).

Para CRUD simples, é exagero: uma arquitetura em camadas básica basta.

## Pré-requisitos

- Entender [SOLID](../01-codigo/01-solid.md), principalmente o **D** (inversão de dependência).

## Conceitos-chave

- **Domínio**: entidades e regras de negócio. Não conhece nada de fora.
- **Porta de entrada** (*inbound port*): interface do que a aplicação oferece (casos de uso).
- **Porta de saída** (*outbound port*): interface do que a aplicação precisa do mundo (salvar, notificar).
- **Adaptador de entrada** (*driving*): traduz o mundo para a aplicação (controller REST, consumidor de fila).
- **Adaptador de saída** (*driven*): implementa a porta de saída (repositório JPA, cliente HTTP).
- **Regra de dependência**: as setas apontam sempre para dentro, em direção ao domínio.

```mermaid
flowchart LR
    REST[Adaptador REST] --> PIN[Porta de entrada]
    FILA[Consumidor de fila] --> PIN
    subgraph Aplicacao
        PIN --> DOM[Domínio e casos de uso]
        DOM --> POUT[Porta de saída]
    end
    POUT --> JPA[Adaptador JPA]
    POUT --> MAIL[Adaptador de e-mail]
```

## Como fazer

### 1. Organize os pacotes

A estrutura deixa a regra de dependência visível: `domain` não importa nada de `adapter`.

```text
com.exemplo.pedidos
├── domain            # entidades e regras (Java puro)
│   └── Pedido.java
├── application       # casos de uso e portas
│   ├── port
│   │   ├── in  FecharPedidoUseCase.java
│   │   └── out PedidoRepository.java
│   └── FecharPedidoService.java
└── adapter
    ├── in  web/PedidoController.java
    └── out persistence/PedidoJpaAdapter.java
```

### 2. Defina as portas

A porta de entrada descreve o caso de uso; a de saída descreve o que o domínio precisa, sem dizer como.

```java title="Portas"
// porta de entrada: o que a aplicação faz
public interface FecharPedidoUseCase {
    void fechar(String pedidoId);
}

// porta de saída: o que a aplicação precisa
public interface PedidoRepository {
    Pedido buscar(String id);
    void salvar(Pedido pedido);
}
```

### 3. Implemente o caso de uso

O serviço só conhece interfaces, então testa com *mocks* ou *fakes* em memória.

```java title="FecharPedidoService.java"
public class FecharPedidoService implements FecharPedidoUseCase {
    private final PedidoRepository repository;

    public FecharPedidoService(PedidoRepository repository) {
        this.repository = repository;
    }

    @Override
    public void fechar(String pedidoId) {
        Pedido pedido = repository.buscar(pedidoId);
        pedido.fechar();              // regra de negócio no domínio
        repository.salvar(pedido);
    }
}
```

### 4. Escreva os adaptadores

Os adaptadores ficam na borda e podem usar frameworks à vontade.

```java title="Adaptador de entrada (REST)"
@RestController
class PedidoController {
    private final FecharPedidoUseCase useCase;

    PedidoController(FecharPedidoUseCase useCase) { this.useCase = useCase; }

    @PostMapping("/pedidos/{id}/fechar")
    void fechar(@PathVariable String id) {
        useCase.fechar(id);
    }
}
```

```java title="Adaptador de saída (JPA)"
@Repository
class PedidoJpaAdapter implements PedidoRepository {
    private final PedidoJpaRepository jpa; // Spring Data
    // ...converte entre entidade JPA e objeto de domínio
}
```

### 5. Teste o domínio sem infraestrutura

```java title="Teste com repositório em memória"
@Test
void deveFecharPedido() {
    var repo = new PedidoRepositoryEmMemoria();
    repo.salvar(new Pedido("1"));

    new FecharPedidoService(repo).fechar("1");

    assertTrue(repo.buscar("1").estaFechado());
}
```

## Dicas e armadilhas

:::warning Vazamento de detalhes
Se o domínio tem `@Entity`, `@JsonProperty` ou importa classe do Spring, o isolamento acabou. Converta entre modelo de domínio e modelo de persistência no adaptador.
:::

- Mais classes e mapeamentos: o custo é real, aceite só quando o benefício compensar.
- Não crie uma porta para tudo; crie para o que muda ou precisa ser trocado em teste.
- A arquitetura hexagonal, a *Onion* e a *Clean Architecture* compartilham a mesma ideia central: dependências apontam para o domínio.

## Referências

- [Hexagonal Architecture, Alistair Cockburn](https://alistair.cockburn.us/hexagonal-architecture/)
- Livro *Get Your Hands Dirty on Clean Architecture*, Tom Hombergs
