---
title: "Modelos abertos e rodando local"
description: "Quando e como rodar um LLM na sua máquina: modelos de pesos abertos, quantização e Ollama."
sidebar_label: "💻 Modelos abertos e local"
sidebar_position: 3
tags: [ia, llm, ollama, local]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Além das APIs (Claude, GPT, Gemini), dá para baixar **modelos de pesos abertos** e rodar no seu computador com ferramentas como o **Ollama**. Você ganha privacidade e custo previsível, mas perde qualidade e velocidade frente aos maiores modelos de API.
:::

## Quando usar

- Dados sensíveis que não podem sair da máquina ou da rede.
- Uso intenso e repetitivo em que o custo por token da API pesa.
- Estudo, experimentos e trabalho offline.
- Não use quando a tarefa exige o melhor raciocínio ou contexto muito longo: os modelos de API de ponta ainda costumam ganhar nisso (**confirmar** com um teste seu).

## Pré-requisitos

- Memória de vídeo (VRAM) ou RAM suficiente: o modelo inteiro precisa caber na memória para rodar rápido.
- [Ollama](https://ollama.com) instalado (ou outro executor, como LM Studio ou llama.cpp).

## Conceitos-chave

- **Pesos abertos** (*open-weight*): os parâmetros do modelo estão disponíveis para download. Não é o mesmo que *código aberto*: a licença pode restringir uso comercial e os dados de treino em geral não são públicos. Leia a licença.
- **Quantização** (*quantization*): reduzir a precisão dos números do modelo (por exemplo, de 16 para 4 bits) para ele ocupar menos memória e rodar mais rápido, com perda pequena de qualidade.
- **GGUF**: formato de arquivo usado por llama.cpp, Ollama e LM Studio. O nome da quantização aparece no arquivo, como `Q4_K_M` ou `Q8_0`.
- **Q4_K_M**: ponto de equilíbrio comum entre tamanho e qualidade, e o padrão de muitos modelos no Ollama (**confirmar** por modelo). Quantizações `Q8_0` e `FP16` são mais fiéis e bem maiores.
- **Janela de contexto local**: o contexto também usa memória; contexto grande num modelo local pode estourar a VRAM.

```mermaid
flowchart LR
    A[Modelo de pesos abertos] --> Q[Quantização GGUF]
    Q --> O[Ollama]
    O --> API[API local em localhost]
    API --> APP[Seu app ou agente]
```

## Como fazer

### 1. Baixar e conversar com um modelo

O comando abaixo baixa o modelo (na primeira vez) e abre um chat no terminal.

```shell title="rodar um modelo"
# <modelo> é o nome do catálogo do Ollama, como aparece em ollama.com/library
ollama run <modelo>
```

### 2. Usar pela API local

O Ollama sobe uma API HTTP em `localhost:11434`, útil para plugar em scripts e apps.

```shell title="chamar a API local"
# Envia uma pergunta e recebe a resposta em JSON (stream desligado para simplificar)
curl http://localhost:11434/api/chat -d '{
  "model": "<modelo>",
  "messages": [{"role": "user", "content": "Explique RAG em duas frases."}],
  "stream": false
}'
```

:::warning Atenção
Não exponha a porta 11434 na internet: a API não tem autenticação própria. Mantenha em `localhost` ou atrás de um proxy com login.
:::

## Comandos úteis

| Comando | O que faz |
| ------- | --------- |
| `ollama list` | Lista os modelos baixados |
| `ollama pull <modelo>` | Baixa ou atualiza um modelo |
| `ollama ps` | Mostra modelos carregados na memória |
| `ollama rm <modelo>` | Apaga um modelo do disco |

## Dicas e armadilhas

:::tip Dica
Comece com um modelo pequeno e suba de tamanho só se a qualidade não bastar. Compare com a API usando o mesmo [conjunto de testes](../08-qualidade-e-seguranca/02-avaliacao-e-observabilidade.md).
:::

- Se o modelo não cabe na VRAM, parte vai para a RAM e fica muito lento. Escolha uma quantização menor ou um modelo menor.
- Modelos locais seguem instruções e usam ferramentas pior que os de ponta; teste o [uso de tools](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md) antes de depender.
- Os melhores modelos abertos mudam a cada poucos meses: consulte o catálogo atual do Ollama e rankings (**confirmar**), em vez de decorar nomes.
- Custo "zero" de tokens não é custo zero: considere hardware e energia.

## Referências

- [Ollama](https://ollama.com)
- [Catálogo de modelos do Ollama](https://ollama.com/library)
