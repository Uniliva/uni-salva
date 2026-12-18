---
title: "Avaliação e observabilidade"
description: "Como medir se uma aplicação com LLM funciona (evals) e acompanhar o que ela faz em produção."
sidebar_label: "📏 Avaliação e observabilidade"
sidebar_position: 2
tags: [ia, evals, observabilidade]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Como a saída do modelo varia, "parece bom" não basta. **Avaliações** (*evals*) são testes repetíveis que dizem se uma mudança melhorou ou piorou. **Observabilidade** é registrar o que o sistema fez para depurar, auditar e controlar custo.
:::

## Quando usar

- Ao mudar prompt, modelo, ferramentas ou [RAG](../03-conhecimento-externo/01-rag.md) e querer saber se piorou.
- Ao colocar um agente em produção e precisar entender falhas e gastos.
- Ao comparar modelos ou provedores para uma tarefa sua.

## Pré-requisitos

- Um caso de uso concreto, com exemplos reais de entrada.

## Conceitos-chave

- **Eval**: conjunto de casos (entrada e critério de sucesso) mais um jeito de pontuar.
- **Conjunto dourado** (*golden set*): casos de referência com resposta esperada, escolhidos a dedo.
- **Avaliação por código**: checagem automática exata (JSON válido, teste passou, resposta contém o valor certo). A melhor sempre que der.
- **Modelo como juiz** (*LLM-as-judge*): outro modelo nota a resposta segundo critérios escritos. Rápido e escalável, mas tem viés (prefere respostas longas, por exemplo).
- **Avaliação humana**: padrão-ouro e caro; use por amostragem para calibrar as outras.
- **Regressão**: algo que funcionava e parou depois de uma mudança.
- **Trace**: registro de uma execução inteira (prompt, cada tool call, resposta, tokens, latência).
- **Métricas de produção**: custo por tarefa, latência, taxa de erro, taxa de recusa, feedback do usuário.

```mermaid
flowchart LR
    C[Casos reais] --> R[Rodar o sistema]
    R --> P[Pontuar: código, juiz, humano]
    P --> A[Analisar falhas]
    A --> M[Mudar prompt ou ferramenta]
    M --> R
```

## Como fazer

### 1. Montar o conjunto de casos

Comece com 20 a 50 casos reais, incluindo os que já deram problema e alguns casos de borda. Cresça sempre que aparecer uma falha nova.

```json title="casos.json"
[
  { "entrada": "Ana: o botão salvar some no Safari", "esperado": { "categoria": "bug" } },
  { "entrada": "Seria legal ter modo escuro", "esperado": { "categoria": "sugestao" } }
]
```

### 2. Rodar e pontuar

O script abaixo roda cada caso e conta acertos. A função `classificar` é a sua chamada ao modelo.

```python title="rodar_evals.py"
import json

casos = json.load(open("casos.json"))

acertos = 0
for caso in casos:
    resposta = classificar(caso["entrada"])          # sua função que chama o modelo
    if resposta["categoria"] == caso["esperado"]["categoria"]:
        acertos += 1
    else:
        print("FALHOU:", caso["entrada"], "->", resposta)

print(f"{acertos}/{len(casos)} corretos")
```

### 3. Usar um modelo como juiz (respostas abertas)

Dê ao juiz critérios objetivos e uma escala curta, e peça a justificativa antes da nota.

```text title="prompt do juiz"
Você avalia respostas de um assistente de documentação.
Critérios: (1) usa só informação do contexto fornecido; (2) responde a pergunta; (3) é objetiva.
Dê uma justificativa curta e depois a nota: aprovado ou reprovado.
Pergunta: <pergunta>
Contexto: <contexto>
Resposta: <resposta do assistente>
```

### 4. Observar em produção

Registre cada execução com o necessário para reproduzir: versão do prompt, modelo, tools chamadas, tokens, latência e custo. Existem plataformas de tracing, ou o básico é gravar em log estruturado (**confirmar** a ferramenta que fizer sentido).

## Dicas e armadilhas

:::tip Dica
Rode os evals a cada troca de versão do modelo. Mesmo o prompt idêntico pode se comportar diferente em outra versão.
:::

- Mude uma coisa por vez, senão não dá para saber o que causou a diferença.
- Conferir o juiz: compare as notas dele com as suas em uma amostra antes de confiar.
- Para [agentes](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md), avalie também o **caminho** (tools certas, número de passos) e o resultado final.
- Avalie [RAG](../03-conhecimento-externo/03-embeddings-e-busca.md) em duas partes: recuperação e geração.
- Cuidado com dados pessoais nos logs; mascare ou limite a retenção.

## Referências

- [Anthropic: definindo critérios de sucesso e testes](https://docs.anthropic.com/en/docs/test-and-evaluate/develop-tests)
- [Anthropic: avaliando agentes](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)
