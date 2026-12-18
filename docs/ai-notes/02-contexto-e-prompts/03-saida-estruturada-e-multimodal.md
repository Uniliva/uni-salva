---
title: "Saída estruturada e multimodal"
description: "Como obter JSON confiável do modelo e como enviar imagens e PDFs, com exemplos."
sidebar_label: "🧾 Saída estruturada e multimodal"
sidebar_position: 3
tags: [ia, prompt, json, multimodal]
created: 2026-12-17
updated: 2026-12-17
---

:::info Resumo
Para usar a resposta do modelo em código, peça **saída estruturada** (JSON que segue um *schema*). Para trabalhar com imagens e PDFs, use entradas **multimodais**. Os dois juntos permitem, por exemplo, extrair campos de uma nota fiscal em foto.
:::

## Quando usar

- Extrair dados de texto livre, imagem ou PDF para um formato fixo (campos, listas, categorias).
- Classificar entradas em um conjunto fechado de opções.
- Ligar a resposta do modelo a outro sistema que espera um formato exato.

## Pré-requisitos

- Conhecer [prompts](./02-prompts.md) e o básico de [tool use](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md).
- Uma chave de API em variável de ambiente (`ANTHROPIC_API_KEY`), nunca no código.

## Conceitos-chave

- **JSON Schema**: descrição dos campos, tipos e quais são obrigatórios.
- **Saída estruturada** (*structured outputs*): a API restringe a geração para que a resposta siga o schema. É mais confiável que pedir "responda em JSON" no texto.
- **Tool use estrito** (*strict tool use*): o mesmo para os argumentos de uma [tool](../04-agentes-e-integracoes/01-ferramentas-e-agentes.md), garantindo que o modelo chame com os tipos certos.
- **Multimodal**: o modelo aceita imagens e PDFs na entrada, além de texto. Há limites de tamanho e de quantidade por chamada (**confirmar** na documentação).

## Como fazer

### 1. Pedir JSON com schema

O exemplo usa o SDK Python da Anthropic: o schema vai em `output_config` e a resposta vem como JSON no bloco de texto. Parâmetros mudaram entre versões (antes era uma *beta*), então **confirme** na documentação atual.

```python title="extrair_dados.py"
import json
import anthropic

client = anthropic.Anthropic()  # lê ANTHROPIC_API_KEY do ambiente

# Schema: o que queremos de volta
schema = {
    "type": "object",
    "properties": {
        "nome": {"type": "string"},
        "categoria": {"type": "string", "enum": ["bug", "duvida", "sugestao"]},
        "urgente": {"type": "boolean"},
    },
    "required": ["nome", "categoria", "urgente"],
    "additionalProperties": False,
}

resposta = client.messages.create(
    model="<id-do-modelo>",  # veja a lista de modelos na documentação
    max_tokens=500,
    messages=[{"role": "user", "content": "Ana: o botão salvar some no Safari, preciso disso hoje!"}],
    output_config={"format": {"type": "json_schema", "schema": schema}},
)

dados = json.loads(resposta.content[0].text)
print(dados)
```

Saída esperada:

```text
{'nome': 'Ana', 'categoria': 'bug', 'urgente': True}
```

### 2. Enviar uma imagem ou PDF

Imagens e documentos entram como blocos de conteúdo na mensagem, antes da pergunta.

```python title="imagem.py"
import base64
import anthropic

client = anthropic.Anthropic()

# Lê a imagem e converte para base64, como a API espera
with open("nota-fiscal.png", "rb") as f:
    imagem = base64.standard_b64encode(f.read()).decode()

resposta = client.messages.create(
    model="<id-do-modelo>",
    max_tokens=500,
    messages=[{
        "role": "user",
        "content": [
            {"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": imagem}},
            {"type": "text", "text": "Liste o valor total e a data desta nota."},
        ],
    }],
)
print(resposta.content[0].text)
```

:::warning Atenção
Saída estruturada garante o **formato**, não a **verdade**. O modelo ainda pode preencher um campo com valor errado ou inventado. Valide regras de negócio no seu código.
:::

## Dicas e armadilhas

:::tip Dica
Use `enum` para campos com opções fechadas e marque como `required` só o que realmente precisa vir. Schemas enormes ou muito aninhados funcionam pior e têm limites (**confirmar**).
:::

- Se o provedor não oferece schema garantido, valide com uma biblioteca (Pydantic, Zod) e tente de novo em caso de erro.
- Imagens e PDFs consomem muitos tokens: reduza a resolução ou envie só as páginas necessárias.
- Texto em imagem de baixa qualidade vira erro de leitura; para documentos digitais, extrair o texto antes costuma ser mais barato e preciso.
- Dados pessoais em imagens e PDFs seguem a mesma regra de [boas práticas](../08-qualidade-e-seguranca/03-boas-praticas.md): saiba para onde vão.

## Referências

- [Documentação de structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
- [Documentação de visão (imagens)](https://platform.claude.com/docs/en/build-with-claude/vision)
