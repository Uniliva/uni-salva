---
title: "Alternativas ao RAG"
description: "Contexto longo, cache, busca agêntica, GraphRAG, fine-tuning e memória: quando escolher cada um em vez de RAG."
sidebar_label: "⚖️ Alternativas ao RAG"
sidebar_position: 2
tags: [ia, rag, contexto]
created: 2026-12-02
updated: 2026-12-17
---

:::info Resumo
RAG não é a única forma de dar conhecimento ao modelo. Conforme as janelas de contexto crescem e os agentes ganham ferramentas, outras opções ficam mais simples ou melhores em certos casos. Esta nota compara as principais.
:::

## Quando usar

- Antes de montar um pipeline de [RAG](./01-rag.md) (embeddings, banco vetorial, indexação), checar se uma opção mais simples resolve.
- Quando o RAG que você já tem erra: ver se o problema é a busca, o tamanho da base ou o tipo de pergunta.

## Opções

### 1. Contexto longo (colocar tudo no prompt)

- **O que é**: enviar os documentos inteiros no [contexto](../02-contexto-e-prompts/01-contexto.md), sem busca.
- **Quando preferir ao RAG**: base pequena e estável, ou quando a resposta exige ver o documento completo.
- **Prós**: simples, sem índice nem busca para falhar.
- **Contras**: custo e latência crescem com o tamanho; limite da janela; qualidade pode cair em contextos muito longos (**confirmar** no modelo usado).

A Anthropic cita essa abordagem como opção para bases pequenas e diz que o cache de prompt a torna bem mais rápida e barata, mas que, com a base crescendo, é preciso uma solução mais escalável (ver [Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval)). Com janelas de 1 milhão de tokens nos modelos mais recentes da Anthropic (**confirmar** por modelo), "colocar tudo no prompt" cabe em bases bem maiores que antes. Isso não torna RAG obsoleto: custo, latência e perda de atenção em contextos muito longos continuam, então meça.

### 2. Cache de prompt / contexto

- **O que é**: reaproveitar o processamento de um prefixo repetido do prompt (por exemplo, os documentos), em vez de reprocessar a cada chamada.
- **Quando usar**: combinado com contexto longo, quando a mesma base é consultada muitas vezes.
- **Prós**: reduz custo e latência de leituras repetidas.
- **Contras**: o prefixo precisa ser idêntico e o cache expira após um tempo; regras e preços variam por provedor (**confirmar** na documentação).

Não é uma alternativa isolada: é um otimizador do contexto longo. Há também a proposta acadêmica de *cache-augmented generation* (CAG), que pré-carrega documentos e cache em vez de recuperar ([artigo](https://arxiv.org/abs/2412.15605)).

### 3. Busca agêntica

- **O que é**: em vez de um índice vetorial, o agente usa ferramentas de busca (grep, glob, leitura de arquivos, busca por palavra-chave) e decide iterativamente o que ler.
- **Quando preferir**: código e documentos em arquivos, onde a busca exata funciona bem e o agente pode refinar a consulta. É a abordagem típica de agentes de código (**confirmar** por ferramenta).
- **Prós**: sem pipeline de indexação, sempre lê a versão atual, segue pistas em vários passos.
- **Contras**: mais chamadas (latência e custo), depende da qualidade da busca textual e do raciocínio do agente, e a busca por significado (sinônimos) é mais fraca.

Veja [Ferramentas e agentes](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md).

### 4. RAG híbrido e GraphRAG

- **O que é**: variações do próprio RAG. *Híbrido* combina busca vetorial e por palavra-chave (BM25), muitas vezes com reranqueamento. *GraphRAG* extrai um grafo de conhecimento do texto e usa resumos de comunidades de entidades.
- **Quando usar**: RAG simples falha. A Anthropic reporta que o *Contextual Retrieval* (contexto por chunk, embeddings e BM25) reduziu falhas de recuperação em 49% em seus testes. O GraphRAG, da Microsoft, mira perguntas globais sobre a base inteira ("quais os temas principais?"), em que o RAG vetorial comum é fraco ([blog](https://www.microsoft.com/en-us/research/blog/graphrag-unlocking-llm-discovery-on-narrative-private-data/)).
- **Prós**: melhor recuperação (híbrido) e visão global (GraphRAG).
- **Contras**: mais complexidade; o GraphRAG tem indexação cara. Os ganhos vêm de testes dos próprios autores, em datasets específicos.

### 5. Fine-tuning

- **O que é**: ajustar o modelo com seus dados (ver [Treinamento](../01-fundamentos/02-treinamento.md)).
- **Quando usar**: mudar estilo, formato ou comportamento de forma consistente, ou tarefa específica e repetitiva.
- **Prós**: respostas consistentes, prompts menores.
- **Contras**: ruim para conhecimento que muda, exige dados e reajuste, não dá citação de fonte.

### 6. Memória e ferramentas via MCP

- **O que é**: guardar informação fora do contexto (arquivos, banco, servidor de memória) e deixar o agente consultá-la por ferramentas, inclusive expostas via [MCP](../04-agentes-e-integracoes/02-mcp.md). Uma [Skill](../04-agentes-e-integracoes/03-skills.md) também pode apontar para arquivos de referência lidos sob demanda.
- **Quando usar**: o conhecimento está em sistemas vivos (API, banco, SaaS) ou é preferência/histórico do usuário.
- **Prós**: dado sempre atual, sem copiar para um índice.
- **Contras**: depende de permissões e segurança; cada tool ocupa contexto.

## Qual escolher

| Situação | Opção sugerida |
| -------- | -------------- |
| Base pequena e estável | Contexto longo, com cache de prompt |
| Mesma base consultada muitas vezes | Contexto longo e cache |
| Código ou arquivos locais | Busca agêntica |
| Base grande, perguntas pontuais | RAG (híbrido, se o simples falhar) |
| Perguntas globais sobre toda a base | GraphRAG (**confirmar** custo) |
| Dados em sistemas vivos | Ferramentas via MCP |
| Mudar estilo ou comportamento | Fine-tuning |

```mermaid
flowchart TD
    A[Preciso de conhecimento externo] --> B{Base cabe no contexto?}
    B -- sim --> C[Contexto longo + cache]
    B -- não --> D{Dados em arquivos ou sistemas vivos?}
    D -- sim --> E[Busca agêntica ou MCP]
    D -- não --> F{Pergunta global?}
    F -- sim --> G[GraphRAG]
    F -- não --> H[RAG híbrido]
```

## Dicas e armadilhas

- Soluções se combinam: contexto longo com cache, agente com busca e RAG como uma das ferramentas.
- Meça com perguntas reais antes de escolher; a melhor opção depende dos seus dados.
- Números de artigos e blogs vêm de testes específicos; trate como indicação, não garantia.

## Referências

- [Anthropic: Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval)
- [Microsoft Research: GraphRAG](https://www.microsoft.com/en-us/research/blog/graphrag-unlocking-llm-discovery-on-narrative-private-data/)
- [Artigo sobre cache-augmented generation](https://arxiv.org/abs/2412.15605)
