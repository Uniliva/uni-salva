---
title: "RAG"
description: "Retrieval-Augmented Generation: buscar informação relevante e entregá-la ao modelo junto da pergunta."
sidebar_label: "🔎 RAG"
sidebar_position: 1
tags: [ia, rag]
created: 2026-12-02
updated: 2026-12-17
---

:::info Resumo
**RAG** (*Retrieval-Augmented Generation*, geração aumentada por recuperação) busca, em uma base própria, os trechos mais relevantes para a pergunta e os coloca no prompt. O modelo responde com base nesses trechos, sem precisar ser retreinado.
:::

## Quando usar

- Responder sobre documentos privados ou muito recentes (wiki, contratos, manuais).
- Reduzir alucinação, pedindo respostas baseadas nas fontes e com citação.
- Base grande demais para caber inteira no [contexto](../02-contexto-e-prompts/01-contexto.md).
- Se a base é pequena, às vezes basta colocá-la inteira no prompt.

## Conceitos-chave

- **Chunk**: pedaço do documento (por exemplo, alguns parágrafos) indexado separadamente.
- **Embedding**: vetor numérico que representa o significado de um texto; textos parecidos ficam próximos.
- **Banco vetorial** (*vector store*): guarda os embeddings e faz busca por similaridade.
- **Retriever**: componente que, dada a pergunta, devolve os chunks mais próximos.

```mermaid
flowchart LR
    D[Documentos] --> C[Chunks] --> E[Embeddings] --> V[(Banco vetorial)]
    Q[Pergunta] --> QE[Embedding da pergunta]
    QE --> V
    V --> R[Top chunks]
    R --> P[Prompt = pergunta + chunks]
    P --> L[LLM] --> A[Resposta]
```

## Como funciona

1. **Indexação** (uma vez): quebrar os documentos em chunks, gerar embeddings e guardar no banco vetorial.
2. **Consulta**: gerar o embedding da pergunta e buscar os chunks mais próximos.
3. **Geração**: montar o prompt com os chunks e pedir a resposta ao LLM.

```text title="exemplo de prompt montado"
Use apenas o contexto abaixo para responder. Se não souber, diga que não sabe.

Contexto:
<trecho 1>
<trecho 2>

Pergunta: <pergunta do usuário>
```

## Dicas e armadilhas

- A qualidade depende da busca: se o chunk certo não vem, o modelo não tem como acertar. Ajuste tamanho dos chunks e quantidade recuperada.
- RAG reduz, mas não elimina, alucinação.
- Mantenha o índice atualizado quando os documentos mudam.
- RAG x fine-tuning: RAG injeta *conhecimento* e é fácil de atualizar; fine-tuning muda *comportamento* e estilo.
- Busca híbrida (vetorial mais palavra-chave) e reranqueamento costumam melhorar resultados (**confirmar** o ganho no seu caso).
- Avalie o RAG em duas partes: a *recuperação* (o trecho certo veio no topo?) e a *geração* (a resposta usou os trechos fielmente?). Sem separar, você não sabe qual consertar.
- Dados de terceiros viram contexto: documentos indexados podem conter instruções maliciosas (*prompt injection indireta*). Trate como dado e controle quem pode escrever na base.
- Hoje o RAG também aparece como *ferramenta* de um agente (ele decide quando e o que buscar), em vez de um passo fixo antes de toda pergunta.

- Nem sempre RAG é a melhor escolha: veja as [alternativas](./02-alternativas-ao-rag.md).

## Referências

- [Artigo original do RAG (Lewis et al., 2020)](https://arxiv.org/abs/2005.11401)
