---
title: "Conceitos de system design"
description: "Escalabilidade, latência, throughput, disponibilidade, consistência e o teorema CAP."
sidebar_position: 1
tags: [system-design, escalabilidade, cap, disponibilidade]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
System design é decidir **como as peças de um sistema se conectam** para atender volume, desempenho e disponibilidade esperados. Tudo é *trade-off*: não existe solução perfeita, só a que serve melhor ao requisito.
:::

## Quando usar

- Ao projetar um serviço novo ou planejar crescimento.
- Em entrevistas técnicas e discussões de arquitetura.

## Conceitos-chave

- **Latência**: tempo de uma requisição (ms). Quanto menor, melhor.
- **Throughput** (vazão): quantas requisições por segundo o sistema aguenta.
- **Escalabilidade vertical**: máquina maior (mais CPU e RAM). Simples, mas tem teto.
- **Escalabilidade horizontal**: mais máquinas. Sem teto prático, mas exige sistema sem estado (*stateless*).
- **Disponibilidade**: % do tempo em que o sistema responde.
- **Consistência forte vs eventual**: todos veem o dado atualizado já, ou "logo logo".
- **Idempotência**: repetir a mesma operação tem o mesmo efeito que fazer uma vez (essencial com *retries*).

### Disponibilidade em "noves"

| Disponibilidade | Indisponível por ano |
| --------------- | -------------------- |
| 99% | ~3,65 dias |
| 99,9% | ~8,76 horas |
| 99,99% | ~52 minutos |
| 99,999% | ~5 minutos |

### Teorema CAP

Em uma partição de rede (*Partition tolerance*), você escolhe entre **Consistência** (C) e **Disponibilidade** (A). Em sistemas distribuídos a partição acontece, então a escolha real é CP ou AP.

```mermaid
flowchart TD
    P[Partição de rede acontece] --> Q{Prioridade?}
    Q -->|Consistência| CP[CP: recusa requisições até sincronizar]
    Q -->|Disponibilidade| AP[AP: responde, dado pode estar velho]
```

- **CP** (ex.: transações financeiras, ZooKeeper): melhor errar com erro do que com dado errado.
- **AP** (ex.: feed de rede social, carrinho): melhor mostrar dado levemente velho do que ficar fora do ar.

## Dicas e armadilhas

:::tip Números de cabeça
Memória é ~100x mais rápida que SSD, que é ~100x mais rápida que rede entre regiões. Evite chamadas de rede em laço.
:::

- Estimativa rápida: 1 milhão de requisições por dia são ~12 por segundo, não é muito.
- Pico costuma ser 2 a 10 vezes a média; dimensione para o pico.
- Cada componente novo (cache, fila) é mais uma coisa que pode falhar. Só adicione com motivo.

## Referências

- Livro *Designing Data-Intensive Applications*, Martin Kleppmann
- [System Design Primer](https://github.com/donnemartin/system-design-primer)
