---
title: "Evolução e compatibilidade de schemas"
sidebar_label: "🔁 Evolução de schemas"
description: "Como mudar o schema de um evento sem quebrar producers e consumers: tipos de compatibilidade, mudanças seguras no Avro, ordem de deploy e checagem no CI."
sidebar_position: 3
tags: [kafka, schema-registry, avro, compatibilidade, evolucao]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
O Schema Registry **recusa** uma nova versão de schema que viole a regra de compatibilidade do subject. A regra padrão é `BACKWARD`: consumidores com o schema novo conseguem ler dados gravados com o anterior. A compatibilidade escolhida define **quem atualiza primeiro**.
:::

## Quando usar

- Você precisa adicionar, remover ou renomear campos de um evento que já está em produção.
- Há vários times consumindo e o deploy deles não é sincronizado.
- Você quer reprocessar o tópico desde o início (*replay*) e ainda conseguir ler mensagens antigas.

## Desenho da arquitetura

![Diagrama com a ordem de atualização por tipo de compatibilidade: em BACKWARD os consumers atualizam primeiro, em FORWARD os producers atualizam primeiro e em FULL a ordem é livre](./assets/evolucao-compatibilidade.svg)

Fonte editável: [evolucao-compatibilidade.drawio](./assets/evolucao-compatibilidade.drawio).

## Conceitos-chave

| Tipo | Garantia | Quem atualiza primeiro |
| ---- | -------- | ---------------------- |
| `BACKWARD` (padrão) | Consumer com o schema novo lê dados do schema anterior | **Consumers** |
| `BACKWARD_TRANSITIVE` | Consumer com o schema novo lê dados de **todas** as versões anteriores | Consumers |
| `FORWARD` | Consumer com o schema anterior lê dados do schema novo | **Producers** |
| `FORWARD_TRANSITIVE` | Idem, contra todas as versões anteriores | Producers |
| `FULL` | Backward e forward com a versão anterior | Qualquer ordem |
| `FULL_TRANSITIVE` | Backward e forward com todas as versões | Qualquer ordem |
| `NONE` | Sem checagem | Coordenar tudo na mão |

A diferença entre a regra simples e a *transitive* é o alcance: `BACKWARD` compara só com a versão imediatamente anterior; a `_TRANSITIVE` compara com todas. Se o tópico guarda mensagens de várias versões e você faz replay do início, prefira `BACKWARD_TRANSITIVE`. Para Protobuf, a Confluent recomenda `BACKWARD_TRANSITIVE`, porque adicionar tipos de mensagem não é compatível para frente. Para **Kafka Streams**, a Confluent restringe os tipos aceitos (principalmente `BACKWARD`; confirmar a lista exata na seção "Order of upgrading clients" da documentação).

### Mudanças seguras no Avro

| Mudança | `BACKWARD` | `FORWARD` | Comentário |
| ------- | :--------: | :-------: | ---------- |
| Adicionar campo **com default** | Sim | Sim | A mais segura; é compatível nos dois sentidos (`FULL`) |
| Adicionar campo **sem default** | Não | Sim | Consumer novo não sabe preencher dados antigos |
| Remover campo **com default** | Sim | Sim | Pode virar `FULL` |
| Remover campo **sem default** | Sim | Não | Consumer antigo exige o campo |
| Renomear campo | Não | Não | Só com `aliases` no schema novo (leitor aceita o nome antigo) |
| Mudar tipo | Depende | Depende | Promoções como `int` para `long` são aceitas na leitura; confirmar a tabela de promoção na especificação |
| Adicionar símbolo em enum | Sim | Não | Consumer antigo falha ao ver símbolo novo (confirmar uso de `default` do enum) |

Para campo opcional, use união com `null` e `"default": null`; o Avro não tem palavra-chave "opcional".

## Componentes

| Componente | Papel |
| ---------- | ----- |
| Config de compatibilidade | Global ou por subject, na API `/config` do Registry |
| Checagem de compatibilidade | Endpoint `/compatibility` do Registry, usado no CI |
| Subject por tópico | Cada tópico evolui no seu ritmo |
| Contratos de dados (*data contracts*) | Recurso da Confluent com regras e migrações entre versões (confirmar disponibilidade e licença na sua distribuição) |

## Exemplo

Mudar a compatibilidade de um subject e testar um schema candidato antes de registrar:

```shell title="definir e testar compatibilidade"
# Define a compatibilidade do subject
curl -s -X PUT -H "Content-Type: application/vnd.schemaregistry.v1+json" \
  --data '{"compatibility": "BACKWARD_TRANSITIVE"}' \
  <url-do-registry>/config/pedidos.pedido-criado.v1-value

# Testa se o schema novo é compatível com a última versão (não registra nada)
curl -s -X POST -H "Content-Type: application/vnd.schemaregistry.v1+json" \
  --data @pedido-criado-v2.json \
  <url-do-registry>/compatibility/subjects/pedidos.pedido-criado.v1-value/versions/latest
```

Saída esperada:

```json
{"is_compatible": true}
```

O arquivo `pedido-criado-v2.json` tem o formato `{"schema": "<schema Avro como string JSON>"}`. Uma evolução segura da versão 1 para a 2: novo campo com default.

```json title="trecho da v2"
{"name": "cupom", "type": ["null", "string"], "default": null}
```

### Quando a mudança é incompatível

1. **Novo tópico versionado**: crie `pedidos.pedido-criado.v2`, publique nos dois durante a migração e desligue o `v1` quando todos migrarem.
2. **Dupla escrita temporária** ou um job que converte `v1` para `v2`.
3. Em último caso, `NONE` e atualização coordenada de todos, só para ambientes controlados.

## Trade-offs

| Escolha | Vantagem | Custo |
| ------- | -------- | ----- |
| `BACKWARD` | Padrão do Kafka; permite rebobinar consumers | Consumers sobem antes dos producers |
| `FORWARD` | Producer evolui na frente | Não garante ler mensagens antigas; mais difícil de manter |
| `FULL` | Deploy em qualquer ordem | Só aceita mudanças simples (campos opcionais com default) |
| `*_TRANSITIVE` | Segurança para replay completo | Mais restritivo; schemas antigos limitam o futuro |
| `NONE` | Liberdade | Quebra em silêncio |

## Dicas e armadilhas

- Rode o teste de compatibilidade **no CI** e registre o schema por pipeline, não pela aplicação.
- Todo campo novo recebe default; é a regra que evita 90% dos problemas.
- Nunca reaproveite o nome de um campo removido com outro significado.
- Evite remover campos usados por consumers que você não conhece; descubra os consumidores pelos consumer groups do tópico.
- Atualizar o consumer antes do producer vale para `BACKWARD`; confirme qual é a regra do subject antes de planejar o deploy.

## Referências

- [Confluent: schema evolution e compatibilidade](https://docs.confluent.io/platform/current/schema-registry/fundamentals/schema-evolution.html)
- [Confluent: data contracts](https://docs.confluent.io/platform/current/schema-registry/fundamentals/data-contracts.html)
- [Apache Avro: resolução de schemas](https://avro.apache.org/docs/current/specification/#schema-resolution)
- [Martin Kleppmann: evolução de schemas em Avro, Protocol Buffers e Thrift](https://martin.kleppmann.com/2012/12/05/schema-evolution-in-avro-protocol-buffers-thrift.html)
