---
title: "Embeddings e busca na prática"
description: "Como escolher embeddings, dividir documentos em chunks, usar busca híbrida e avaliar a recuperação."
sidebar_label: "🧭 Embeddings e busca"
sidebar_position: 3
tags: [ia, rag, embeddings]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
A qualidade de um [RAG](./01-rag.md) depende quase toda da **busca**. Esta nota mostra as decisões práticas: modelo de embedding, tamanho dos chunks, busca híbrida, reranqueamento e como medir se a recuperação funciona.
:::

## Quando usar

- O RAG existe, mas as respostas erram porque o trecho certo não chega ao prompt.
- Você vai montar a primeira versão e quer evitar as armadilhas comuns.

## Pré-requisitos

- Entender chunk, embedding e banco vetorial da nota de [RAG](./01-rag.md).

## Conceitos-chave

- **Modelo de embedding**: converte texto em vetor. Troque o modelo e você precisa **reindexar tudo**, porque vetores de modelos diferentes não se comparam.
- **Dimensão**: tamanho do vetor. Mais dimensões podem dar mais precisão, com mais armazenamento e busca mais lenta.
- **Similaridade de cosseno**: medida mais usada para dizer quão próximos dois vetores estão.
- **BM25**: busca por palavras-chave (lexical). Boa para nomes, códigos e termos exatos, onde embeddings falham.
- **Busca híbrida** (*hybrid search*): combina vetorial e BM25. Os resultados são fundidos, por exemplo, com RRF (*Reciprocal Rank Fusion*), que soma as posições de cada lista.
- **Reranker**: modelo (um *cross-encoder*) que reordena os melhores candidatos olhando pergunta e trecho juntos. É mais preciso e mais lento, por isso roda só em poucos candidatos.
- **recall@k**: dentre as perguntas de teste, em quantas o trecho correto aparece nos k primeiros resultados.

```mermaid
flowchart LR
    Q[Pergunta] --> V[Busca vetorial]
    Q --> B[Busca BM25]
    V --> F[Fusão RRF]
    B --> F
    F --> R[Reranker]
    R --> T[Top trechos]
    T --> L[LLM]
```

## Como fazer

### 1. Escolher o modelo de embedding

- Prefira o que se sai bem em **recuperação** no seu idioma (português) e domínio, não só a nota média de rankings gerais como o MTEB. Rankings divergem entre fontes (**confirmar** no leaderboard atual).
- Teste 2 ou 3 candidatos no **seu** conjunto de perguntas (passo 4). Há opções de API (Voyage, OpenAI, Cohere) e abertas para rodar local.
- Anote o modelo e a versão junto do índice; mudar exige reindexar.

### 2. Dividir em chunks

- Ponto de partida comum: trechos de 300 a 800 tokens, respeitando títulos e parágrafos, com pequena sobreposição (**confirmar** no seu caso; é uma regra de bolso, não verdade).
- Prefira dividir pela estrutura (seções do Markdown, funções do código) a cortar no meio de uma ideia.
- Guarde **metadados** por chunk (arquivo, título, data, autor) para filtrar e citar a fonte.
- Chunking "semântico" mais sofisticado nem sempre vence o simples nos testes: meça antes de complicar.

### 3. Melhorar a recuperação

Aplique em ordem de custo-benefício, medindo a cada passo:

1. Busca híbrida (vetorial mais BM25).
2. Reranqueamento dos 20 a 50 melhores candidatos.
3. *Contextual Retrieval*: antes de indexar, pedir a um modelo uma frase que situe cada chunk no documento. A Anthropic reportou grande queda de falhas de recuperação em testes próprios ([artigo](https://www.anthropic.com/news/contextual-retrieval)).
4. Reescrever a pergunta (*query rewriting*) em conversas de vários turnos.

### 4. Avaliar a recuperação

Monte 30 a 100 perguntas reais, cada uma com o trecho que deveria ser achado, e calcule o recall@k.

```python title="recall.py"
# Para cada pergunta, verifica se o chunk correto está entre os k primeiros resultados
def recall_at_k(casos, buscar, k=5):
    acertos = 0
    for pergunta, id_correto in casos:
        resultados = buscar(pergunta, k)        # devolve lista de ids de chunks
        if id_correto in resultados:
            acertos += 1
    return acertos / len(casos)
```

## Dicas e armadilhas

:::tip Dica
Se já usa PostgreSQL, a extensão `pgvector` guarda vetores no mesmo banco. Para busca híbrida você combina com a busca de texto do Postgres e funde os resultados por conta própria (**confirmar** recursos atuais). Bancos vetoriais dedicados costumam trazer híbrida pronta.
:::

- Sem avaliação, qualquer ajuste é palpite. Separe medir a *recuperação* de medir a *resposta* (ver [Avaliação](../08-qualidade-e-seguranca/02-avaliacao-e-observabilidade.md)).
- Documento atualizado e índice velho dão resposta velha: reindexe quando o conteúdo muda.
- Mais trechos no prompt não é melhor: custam tokens e diluem a atenção do modelo. Envie poucos e bons.
- Benchmarks de blogs e fornecedores valem como direção; só o seu teste decide.

## Referências

- [Anthropic: Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval)
- [Leaderboard MTEB](https://huggingface.co/spaces/mteb/leaderboard)
- [pgvector](https://github.com/pgvector/pgvector)
