---
title: "Clean code"
description: "Práticas de código limpo: nomes, funções pequenas, comentários e tratamento de erros."
sidebar_position: 2
tags: [clean-code, refatoracao, java]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Clean code é código escrito para **ser lido por pessoas**. Se o time entende rápido, muda rápido e erra menos. A regra geral: deixe o código um pouco melhor do que você encontrou (*regra do escoteiro*).
:::

## Quando usar

- Antes de abrir um pull request, como autorrevisão.
- Ao mexer em código legado: refatore o trecho que você vai alterar.
- Em revisões de código, como vocabulário comum do time.

## Conceitos-chave

- **Nomes que revelam intenção**: o nome responde o que é, o que faz e por que existe.
- **Funções pequenas**: fazem uma coisa só, em um único nível de abstração.
- **Comentário como último recurso**: se precisa explicar o *o quê*, renomeie; comente só o *porquê*.
- **Falhar cedo** (*fail fast*): valide na entrada e use *guard clauses* em vez de `if` aninhado.
- **Sem efeito colateral escondido**: função chamada `buscar` não deveria gravar nada.

## Como fazer

### 1. Dê nomes melhores

Um nome bom elimina a necessidade de comentário.

```java title="Antes e depois"
// Antes
int d; // dias desde a criação
List<int[]> lista1 = getThem();

// Depois
int diasDesdeCriacao;
List<Celula> celulasMarcadas = buscarCelulasMarcadas();
```

### 2. Use guard clauses

Sai cedo dos casos de erro e deixa o caminho feliz sem aninhamento.

```java title="Antes: aninhado"
double frete(Pedido p) {
    if (p != null) {
        if (p.temItens()) {
            if (p.getCep() != null) {
                return tabela.calcular(p.getCep(), p.peso());
            }
        }
    }
    return 0;
}
```

```java title="Depois: guard clauses"
double frete(Pedido p) {
    if (p == null || !p.temItens() || p.getCep() == null) {
        return 0;
    }
    return tabela.calcular(p.getCep(), p.peso());
}
```

### 3. Extraia funções

Cada função conta uma parte da história, e o método principal se lê como um índice.

```java title="Método principal legível"
void processarPedido(Pedido pedido) {
    validar(pedido);
    reservarEstoque(pedido);
    cobrar(pedido);
    notificarCliente(pedido);
}
```

### 4. Evite números e textos mágicos

```java title="Constante com significado"
// Antes
if (usuario.getIdade() >= 18) { ... }

// Depois
private static final int MAIORIDADE = 18;
if (usuario.getIdade() >= MAIORIDADE) { ... }
```

### 5. Trate erros com exceções claras

Não retorne `null` nem códigos mágicos; lance exceção específica com contexto.

```java title="Exceção com contexto"
Usuario buscar(String id) {
    return repository.findById(id)
        .orElseThrow(() -> new UsuarioNaoEncontradoException(id));
}
```

## Comandos úteis

| Ferramenta | Para que serve |
| ---------- | -------------- |
| Checkstyle / SpotBugs | Padrão de estilo e bugs comuns em Java |
| SonarQube | Complexidade, duplicação e *code smells* |
| `ESLint` / `Prettier` | Equivalente para JavaScript e TypeScript |

## Dicas e armadilhas

:::tip Teste do nome
Se você precisa de "e" ou "ou" para descrever o que a função faz, ela provavelmente faz coisa demais.
:::

- Função com mais de 3 ou 4 parâmetros: agrupe em um objeto.
- Código comentado: apague, o Git guarda o histórico.
- Não refatore e mude comportamento no mesmo commit.
- Clean code não é sinônimo de "mais abstrações": clareza vale mais que esperteza.

## Referências

- Livro *Código Limpo* (*Clean Code*), Robert C. Martin
- [Refactoring Guru: code smells](https://refactoring.guru/refactoring/smells)
