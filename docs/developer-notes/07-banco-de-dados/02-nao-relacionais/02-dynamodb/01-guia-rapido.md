---
title: "Amazon DynamoDB"
description: "Guia rápido do DynamoDB: modelagem por padrão de acesso, chaves, índices, rodando local com Docker e primeiros comandos."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [dynamodb, aws, nosql, docker]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
O **Amazon DynamoDB** é o banco NoSQL (chave-valor e documento) *serverless* da AWS: você não gerencia servidor, ele escala sozinho e responde em milissegundos, desde que você modele os dados **para as consultas que vai fazer**. Aqui tem o essencial para entender, subir local e começar a mexer.
:::

## Em uma frase

DynamoDB é um mapa gigante, distribuído e gerenciado: você acha qualquer item rapidinho pela **chave**, e em troca abre mão de `JOIN`, consultas livres e de pensar em tabelas como no modelo relacional.

## Conceitos que você precisa antes de tudo

### Chaves: partition key e sort key

Todo item vive em uma tabela e é identificado pela **chave primária**, que pode ser de dois jeitos:

- **Só partition key** (*chave de partição*): o valor passa por uma função de hash e define em qual partição física o item mora. Buscar por ela é um acesso direto, igual `get` em um mapa.
- **Partition key + sort key** (*chave de ordenação*): vários itens compartilham a mesma partition key e ficam **ordenados** pela sort key dentro da partição. Isso destrava consultas por faixa (`begins_with`, `between`, maior que, menor que).

Pense assim: a partition key é "qual gaveta", a sort key é "em que ordem as pastas estão dentro da gaveta".

```mermaid
flowchart LR
    Q[Consulta: pedidos do cliente C1] --> H[Hash da partition key]
    H --> P[Partição do C1]
    P --> I1[PEDIDO#2026-01-10]
    P --> I2[PEDIDO#2026-02-03]
    P --> I3[PEDIDO#2026-03-21]
```

### Modele pelo padrão de acesso, não pelas entidades

No relacional você desenha as entidades (cliente, pedido, produto), normaliza e depois descobre as consultas com `JOIN`. No DynamoDB é **o contrário**:

1. Liste as perguntas que o app vai fazer ("pedidos de um cliente, do mais novo para o mais velho", "itens de um pedido", "pedidos por status").
2. Desenhe as chaves e os índices que respondem **cada pergunta com uma única chamada**.
3. Só então pense nos atributos.

Se você modelar pelas entidades, vai acabar fazendo `Scan` e sofrendo (veja mais abaixo).

### Single-table design em uma explicação simples

Em vez de uma tabela por entidade, muita gente coloca **várias entidades na mesma tabela**, usando chaves genéricas (`PK` e `SK`) com prefixos. O motivo: itens relacionados ficam na mesma partição e vêm juntos em **uma única** `Query`, sem `JOIN`.

| PK | SK | Atributos |
| --- | --- | --- |
| `CLIENTE#c1` | `PERFIL` | nome, email |
| `CLIENTE#c1` | `PEDIDO#2026-01-10#p1` | total, status |
| `CLIENTE#c1` | `PEDIDO#2026-02-03#p2` | total, status |

Uma `Query` com `PK = CLIENTE#c1` traz o perfil e todos os pedidos de uma vez. Com `begins_with(SK, "PEDIDO#")` traz só os pedidos, já ordenados por data.

:::tip Precisa mesmo?
Single-table é uma técnica, não uma obrigação. Para projetos pequenos, uma tabela por entidade funciona bem e é mais fácil de entender. Vale a pena quando você precisa de latência mínima e muitas consultas relacionadas.
:::

### Índices: GSI e LSI

Quando a chave principal não responde uma pergunta, você cria um índice:

- **GSI** (*Global Secondary Index*): tem **partition key e sort key próprias**, diferentes da tabela. Pode ser criado e removido a qualquer momento. Tem capacidade própria e é **eventualmente consistente**. É o índice que você mais vai usar.
- **LSI** (*Local Secondary Index*): **mesma partition key** da tabela, mas sort key diferente. Só pode ser criado **junto com a tabela** e limita o tamanho de cada coleção de itens (mesma partition key) a 10 GB. Suporta leitura fortemente consistente.

Um índice é, na prática, uma cópia dos itens reorganizada por outra chave (você escolhe quais atributos copiar). Mais índices significam mais custo de escrita, porque cada `put` precisa atualizar todos.

### Capacidade: on-demand vs provisionado

| Modo | Como funciona | Bom para |
| --- | --- | --- |
| **On-demand** | Você paga por leitura e escrita realmente feitas, sem planejar nada | Tráfego imprevisível, projetos novos, ambientes de dev |
| **Provisionado** | Você define RCU e WCU (leitura/escrita por segundo), com *auto scaling* opcional | Tráfego previsível e constante, onde dá para otimizar custo |

Referência de unidades: 1 **RCU** cobre uma leitura fortemente consistente de até 4 KB por segundo (o dobro em leitura eventualmente consistente), e 1 **WCU** cobre uma escrita de até 1 KB por segundo. Dá para trocar de modo depois, com limite de frequência.

### Streams e TTL

- **DynamoDB Streams**: um log ordenado das mudanças nos itens (inserção, alteração, remoção), guardado por 24 horas. Serve para disparar uma Lambda, replicar dados, atualizar um índice de busca, auditar.
- **TTL** (*Time To Live*): você escolhe um atributo numérico com o instante de expiração em **epoch (segundos)** e o DynamoDB apaga o item sozinho depois. Não é instantâneo: a remoção acontece em segundo plano, então filtre itens expirados na leitura se isso importar. A remoção por TTL não consome capacidade de escrita.

### Por que Scan é o vilão

O `Scan` **lê a tabela inteira** (em páginas de até 1 MB) e só depois aplica o filtro. Você paga pela leitura de tudo, não só pelo que voltou, e a latência cresce junto com a tabela. Em tabela pequena de estudo, tudo bem. Em produção, se você precisa de `Scan`, quase sempre o modelo de chaves ou um índice está errado.

`Query` é o oposto: vai direto na partição certa e lê só a faixa pedida.

## Subindo localmente

A AWS oferece o **DynamoDB Local**, uma versão que roda na sua máquina, ótima para desenvolver sem gastar nada e sem conta AWS.

### Com docker run

Sobe em memória, porta `8000`. Quando o container para, os dados somem.

```shell title="DynamoDB Local em memória"
# Sobe na porta 8000; -inMemory não grava nada em disco
docker run --name uni-dynamodb -p 8000:8000 -d amazon/dynamodb-local \
  -jar DynamoDBLocal.jar -inMemory
```

Para manter os dados entre reinícios, use `-sharedDb` com `-dbPath` e um volume.

```shell title="DynamoDB Local com persistência"
# Cria a pasta local antes, para o volume não nascer como root
mkdir -p ./dynamodb-data

# -sharedDb: um único arquivo de banco para todas as credenciais/regiões
# -dbPath: onde o arquivo fica dentro do container (mapeado no volume)
docker run --name uni-dynamodb -p 8000:8000 -d \
  -v "$(pwd)/dynamodb-data:/home/dynamodblocal/data" \
  amazon/dynamodb-local \
  -jar DynamoDBLocal.jar -sharedDb -dbPath /home/dynamodblocal/data
```

:::warning Permissão no volume
Em algumas versões da imagem o usuário do container não consegue escrever na pasta montada. Se aparecer erro de permissão, rode o container com `--user root` ou ajuste as permissões da pasta.
:::

Resumo das flags:

| Flag | Efeito |
| --- | --- |
| `-inMemory` | Dados só na memória, somem ao parar. Não combina com `-dbPath` |
| `-sharedDb` | Usa um único arquivo de banco, independente de credencial ou região. Facilita enxergar as mesmas tabelas por CLI, SDK e Workbench |
| `-dbPath` | Pasta onde o arquivo de banco é gravado |

Sem `-sharedDb`, o DynamoDB Local cria um banco separado por combinação de *access key* e região, e isso confunde: você cria a tabela com uma credencial e "some" com ela usando outra.

### Com docker-compose

Já com o `dynamodb-admin` (interface web opcional) junto.

```yaml title="docker-compose.yml"
services:
  dynamodb:
    image: amazon/dynamodb-local:latest   # considere fixar uma versão
    container_name: uni-dynamodb
    command: "-jar DynamoDBLocal.jar -sharedDb -dbPath /home/dynamodblocal/data"
    ports:
      - "8000:8000"
    volumes:
      - dynamodb-data:/home/dynamodblocal/data
    user: root   # evita problema de permissão no volume

  # Opcional: interface web para ver tabelas e itens
  dynamodb-admin:
    image: aaronshaf/dynamodb-admin
    container_name: uni-dynamodb-admin
    ports:
      - "8001:8001"
    environment:
      DYNAMO_ENDPOINT: http://dynamodb:8000   # aponta para o serviço acima
      AWS_REGION: us-east-1
      AWS_ACCESS_KEY_ID: fake
      AWS_SECRET_ACCESS_KEY: fake
    depends_on:
      - dynamodb

volumes:
  dynamodb-data:
```

```shell title="subir e derrubar"
# Sobe tudo em segundo plano
docker compose up -d

# Para tudo (os dados continuam no volume)
docker compose down
```

O dynamodb-admin fica em `http://localhost:8001`.

## Acessando

### AWS CLI

O DynamoDB Local não valida credenciais, mas o CLI exige que existam. Use valores falsos e aponte o `--endpoint-url` para o local.

```shell title="credenciais fake"
# Qualquer valor serve no DynamoDB Local
export AWS_ACCESS_KEY_ID=fake
export AWS_SECRET_ACCESS_KEY=fake
export AWS_DEFAULT_REGION=us-east-1
```

```shell title="testar a conexão"
# Lista as tabelas do DynamoDB Local
aws dynamodb list-tables --endpoint-url http://localhost:8000
```

Saída esperada (banco vazio):

```text
{
    "TableNames": []
}
```

:::tip Cansou de repetir o endpoint?
Crie um alias: `alias awsl='aws --endpoint-url http://localhost:8000'`. Assim você digita `awsl dynamodb list-tables`.
:::

### NoSQL Workbench

O **NoSQL Workbench** é o cliente gráfico oficial da AWS. Na aba de conexões, adicione uma conexão **DynamoDB local** com host `localhost` e porta `8000`. Ele também ajuda a desenhar o modelo de dados e testar consultas visualmente.

### SDK (Python)

Exemplo curto com `boto3`, apontando para o local.

```python title="exemplo_boto3.py"
import boto3

# endpoint_url faz o SDK falar com o DynamoDB Local em vez da AWS
dynamodb = boto3.resource(
    "dynamodb",
    endpoint_url="http://localhost:8000",
    region_name="us-east-1",
    aws_access_key_id="fake",
    aws_secret_access_key="fake",
)

tabela = dynamodb.Table("Pedidos")

# Grava um item
tabela.put_item(Item={
    "clienteId": "c1",
    "pedidoId": "2026-01-10#p1",
    "total": 150,
    "status": "PAGO",
})

# Busca por chave completa
resposta = tabela.get_item(Key={"clienteId": "c1", "pedidoId": "2026-01-10#p1"})
print(resposta.get("Item"))
```

Em Java o caminho é parecido: com o AWS SDK v2, o `DynamoDbClient.builder()` aceita `.endpointOverride(URI.create("http://localhost:8000"))`.

## Primeiros comandos

Todos com AWS CLI apontando para o local. Vamos criar uma tabela de pedidos: partition key `clienteId` e sort key `pedidoId`.

### create-table

```shell title="criar a tabela"
# --billing-mode PAY_PER_REQUEST = on-demand, sem planejar capacidade
# HASH = partition key, RANGE = sort key
aws dynamodb create-table \
  --table-name Pedidos \
  --attribute-definitions \
      AttributeName=clienteId,AttributeType=S \
      AttributeName=pedidoId,AttributeType=S \
  --key-schema \
      AttributeName=clienteId,KeyType=HASH \
      AttributeName=pedidoId,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST \
  --endpoint-url http://localhost:8000
```

Você só declara em `--attribute-definitions` os atributos que são chave (da tabela ou de índices). Os demais são livres, item a item. Tipos: `S` (string), `N` (número), `B` (binário).

### put-item

```shell title="inserir itens"
# Cada valor leva o tipo: S para string, N para número (número vai como texto)
aws dynamodb put-item \
  --table-name Pedidos \
  --item '{"clienteId":{"S":"c1"},"pedidoId":{"S":"2026-01-10#p1"},"total":{"N":"150"},"status":{"S":"PAGO"}}' \
  --endpoint-url http://localhost:8000

aws dynamodb put-item \
  --table-name Pedidos \
  --item '{"clienteId":{"S":"c1"},"pedidoId":{"S":"2026-02-03#p2"},"total":{"N":"80"},"status":{"S":"PENDENTE"}}' \
  --endpoint-url http://localhost:8000
```

:::warning put-item sobrescreve
Se já existe um item com a mesma chave, o `put-item` **substitui o item inteiro**, sem avisar. Para evitar, use `--condition-expression "attribute_not_exists(clienteId)"`.
:::

### get-item

```shell title="buscar por chave completa"
# Precisa da chave inteira (partition + sort). É o acesso mais barato e rápido
aws dynamodb get-item \
  --table-name Pedidos \
  --key '{"clienteId":{"S":"c1"},"pedidoId":{"S":"2026-01-10#p1"}}' \
  --endpoint-url http://localhost:8000
```

### query

```shell title="todos os pedidos de fevereiro do cliente c1"
# Partition key sempre com igualdade; sort key aceita condições de faixa.
# Os nomes de atributo ficam em placeholders (#) e os valores em (:)
aws dynamodb query \
  --table-name Pedidos \
  --key-condition-expression "clienteId = :c AND begins_with(pedidoId, :mes)" \
  --expression-attribute-values '{":c":{"S":"c1"},":mes":{"S":"2026-02"}}' \
  --endpoint-url http://localhost:8000
```

Dá para inverter a ordem com `--no-scan-index-forward` (mais novo primeiro) e limitar com `--limit`.

### scan

```shell title="varrer a tabela inteira (evite em produção)"
# Lê tudo e filtra depois; o filtro NÃO reduz o que você paga
aws dynamodb scan \
  --table-name Pedidos \
  --filter-expression "#s = :st" \
  --expression-attribute-names '{"#s":"status"}' \
  --expression-attribute-values '{":st":{"S":"PAGO"}}' \
  --endpoint-url http://localhost:8000
```

`status` é palavra reservada no DynamoDB, por isso o `#s` em `--expression-attribute-names`.

### update-item

```shell title="alterar só alguns atributos"
# SET altera apenas o que você citou, sem reescrever o item inteiro
aws dynamodb update-item \
  --table-name Pedidos \
  --key '{"clienteId":{"S":"c1"},"pedidoId":{"S":"2026-02-03#p2"}}' \
  --update-expression "SET #s = :novo" \
  --expression-attribute-names '{"#s":"status"}' \
  --expression-attribute-values '{":novo":{"S":"PAGO"}}' \
  --return-values ALL_NEW \
  --endpoint-url http://localhost:8000
```

Também existe `ADD` para contadores atômicos (`SET total = total + :x` ou `ADD total :x`) e `REMOVE` para apagar atributos.

## Vantagens

- **Serverless de verdade**: sem servidor, patch, replicação ou *sharding* para cuidar.
- **Latência previsível** em milissegundos de um dígito, em qualquer tamanho de tabela, quando o acesso é por chave.
- **Escala horizontal** praticamente sem limite de volume e de requisições.
- **Alta disponibilidade** embutida (dados replicados em múltiplas zonas) e opção de *global tables* para multirregião.
- **Integração com a AWS**: Lambda via Streams, IAM para permissões finas, backup e recuperação em ponto no tempo.
- **TTL, Streams e transações** (até 100 itens por transação) prontos.
- Modo **on-demand** cobra pelo uso, bom para começar.

## Desvantagens

- **Modelagem exige planejamento**: mudar o padrão de acesso depois pode significar reprocessar a tabela.
- **Sem `JOIN`** e sem consultas ad hoc: perguntas novas muitas vezes pedem um novo índice.
- **Curva de aprendizado** (single-table, expressões, placeholders) maior do que SQL.
- **Limites rígidos**: item de até 400 KB, resposta de `Query`/`Scan` de até 1 MB por chamada.
- **Vendor lock-in**: é um serviço proprietário da AWS. O DynamoDB Local serve para desenvolvimento, mas não replica todos os comportamentos do serviço real.
- **Custo pode surpreender** com `Scan`, muitos GSIs e itens grandes.
- Agregações (`SUM`, `GROUP BY`) não existem; você calcula na aplicação ou exporta os dados para outra ferramenta.

## Onde e quando usar

- Carrinho de compras, sessão de usuário, perfil e preferências.
- Catálogos e pedidos com acesso conhecido (por cliente, por data, por status).
- Placar de jogos, contadores e *rate limiting*.
- Backend de aplicações serverless (API Gateway + Lambda + DynamoDB).
- IoT e séries de eventos que chegam em alto volume e são lidos por chave e faixa de tempo.
- Quando o padrão de acesso é **conhecido e estável** e você quer escala sem operar banco.

## Quando NÃO usar

- Relatórios e análises com consultas livres, agregações e `JOIN`: prefira um banco relacional ou um data warehouse.
- Quando o modelo ainda está mudando muito e você não sabe quais consultas virão.
- Dados altamente relacionais, com integridade referencial e transações complexas entre muitas tabelas.
- Itens grandes (arquivos, imagens): guarde no S3 e salve só a referência no DynamoDB.
- Busca textual: use um motor de busca (OpenSearch, Elasticsearch) alimentado via Streams.
- Se você precisa ficar portável entre nuvens sem esforço.

## DynamoDB vs MongoDB vs relacional

| Aspecto | DynamoDB | MongoDB | Relacional (PostgreSQL, MySQL) |
| --- | --- | --- | --- |
| Modelo | Chave-valor e documento | Documento | Tabelas e linhas |
| Consultas | Por chave e índices | Flexíveis, com agregação | SQL livre, `JOIN` |
| Operação | Gerenciado pela AWS | Self-hosted ou Atlas | Self-hosted ou gerenciado |
| Escala | Horizontal automática | Horizontal com sharding | Vertical, horizontal com mais esforço |
| Modelagem | Pelo padrão de acesso | Flexível, por documento | Normalizada, por entidade |
| Ponto forte | Latência estável em qualquer escala | Flexibilidade de esquema e consultas | Integridade e consultas ad hoc |

## Quem usa e por quê

A própria **Amazon** usa o DynamoDB em serviços internos e o descreve como base de partes do e-commerce, motivo pelo qual o serviço nasceu (o paper *Dynamo*, de 2007, descreve as ideias originais). Em geral, empresas que rodam na AWS o adotam para sessões, carrinhos, catálogos e backends serverless, porque elimina a operação do banco e entrega latência estável sob tráfego variável. Para casos específicos de empresas e números, consulte os estudos de caso publicados pela AWS, em vez de confiar em cifras soltas.

## Dicas e armadilhas

:::warning Hot partition
Se muitas requisições batem na **mesma partition key**, aquela partição vira gargalo (o limite por partição é de cerca de 3.000 RCU e 1.000 WCU por segundo) e você recebe `ProvisionedThroughputExceededException` mesmo com capacidade sobrando na tabela. Escolha chaves com muitos valores distintos e acessos bem distribuídos. Evite algo como `PK = "PEDIDOS"` ou usar só a data como partition key. Se necessário, espalhe com um sufixo (*write sharding*).
:::

- **Limite de item: 400 KB**, contando nomes e valores de atributos. Dados grandes vão para o S3.
- **Resposta de até 1 MB**: `Query` e `Scan` paginam. Se vier `LastEvaluatedKey`, tem mais página; passe-o como `ExclusiveStartKey`.
- **Prefira `Query` a `Scan`**. Se precisou de `Scan`, revise chaves e índices.
- **Leitura é eventualmente consistente por padrão**. Peça leitura fortemente consistente (`--consistent-read`) quando precisar do dado mais recente; ela custa o dobro e não existe em GSI.
- **Custos**: cada GSI replica dados e consome escrita; itens grandes consomem mais unidades; tráfego baixo e constante costuma sair mais barato em provisionado, tráfego irregular em on-demand.
- **Nomes reservados** (`status`, `name`, `data` e outros) pedem `--expression-attribute-names`.
- **Números** viajam como texto na API (`{"N":"150"}`), mas são numéricos.
- **Projete os atributos dos índices**: projetar só o necessário reduz custo de armazenamento e escrita.
- **DynamoDB Local não é a AWS**: não simula limites de throughput, latência nem todas as nuances de IAM. Teste de carga se faz na AWS de verdade.
- Use **TTL** para dados temporários (sessões, tokens) em vez de rotina de limpeza própria.

## Referências

- [Documentação oficial do DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Introduction.html)
- [DynamoDB Local (guia oficial)](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.html)
- [Melhores práticas de modelagem](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/best-practices.html)
- [NoSQL Workbench](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/workbench.html)
- [Paper Dynamo (Amazon, 2007)](https://www.allthingsdistributed.com/2007/10/amazons_dynamo.html)
- [The DynamoDB Book e artigos de Alex DeBrie](https://www.alexdebrie.com/posts/dynamodb-single-table/)
- [dynamodb-admin](https://github.com/aaronshaf/dynamodb-admin)
