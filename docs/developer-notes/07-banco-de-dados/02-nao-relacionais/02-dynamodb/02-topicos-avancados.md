---
title: "DynamoDB: tópicos avançados"
description: "DynamoDB além do básico: capacidade e auto scaling, GSI/LSI, single-table com exemplo, hot partitions, transações, locking otimista, Streams, TTL, PITR, Global Tables, DAX, export para S3, IAM, VPC endpoint, IaC e custo."
sidebar_position: 2
sidebar_label: "Tópicos avançados"
tags: [dynamodb, aws, nosql, performance, seguranca, cloud]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
Você já sabe o básico (chaves, `Query` vs `Scan`, DynamoDB Local). Aqui vai o que separa o "funciona no meu teste" do "aguenta produção": escolher o modo de capacidade certo, modelar em single-table sem se enrolar, fugir de hot partition, garantir consistência com transações e *optimistic locking*, reagir a mudanças com Streams, proteger e recuperar dados, replicar entre regiões, cachear com DAX e **não tomar susto na fatura**. Como o DynamoDB já é cloud, a seção "Usando na cloud" foca em operar na AWS e compara rapidamente com Cosmos DB, Firestore e Bigtable.
:::

Para não repetir o [guia rápido](./01-guia-rapido.md): tudo aqui assume que você já domina partition key, sort key, `Query` e expressões básicas.

## Dicas avançadas

### Capacidade: on-demand vs provisionado, e auto scaling

A regra de bolso que funciona na prática:

- **On-demand**: comece por aqui. Tráfego imprevisível, picos, ambiente novo, time pequeno sem tempo para afinar capacidade. Você paga por requisição.
- **Provisionado**: vale quando o tráfego é estável e previsível o bastante para você reservar RCU/WCU e pagar menos por unidade. Dá para somar *reserved capacity* se o uso é constante por muito tempo.

Detalhes que importam:

- A troca de modo tem limite de frequência (hoje, em geral, uma vez a cada 24 horas por tabela). Confira na documentação antes de planejar.
- No provisionado, o **auto scaling** usa o *Application Auto Scaling* com política de *target tracking*: você define uma utilização-alvo (por exemplo, 70%) e ele ajusta RCU/WCU entre um mínimo e um máximo. Ele reage em minutos, então **não absorve pico súbito**: o que passa do provisionado leva *throttling* até a escala subir.
- On-demand também tem teto implícito: se o tráfego mais que dobra em pouco tempo sobre o pico anterior da tabela, você pode ver *throttling* até a tabela se adaptar. Para lançamentos grandes, vale pré-aquecer (existe o recurso de *warm throughput*; veja a doc).

```yaml title="auto scaling de escrita (trecho CloudFormation)"
# Registra a tabela como alvo escalável: mínimo 5, máximo 500 WCU
WriteScalableTarget:
  Type: AWS::ApplicationAutoScaling::ScalableTarget
  Properties:
    ServiceNamespace: dynamodb
    ScalableDimension: dynamodb:table:WriteCapacityUnits
    ResourceId: !Sub "table/${TabelaPedidos}"
    MinCapacity: 5
    MaxCapacity: 500
    # RoleARN pode ser omitida: usa a service-linked role
# ...
WriteScalingPolicy:
  Type: AWS::ApplicationAutoScaling::ScalingPolicy
  Properties:
    PolicyName: pedidos-write-scaling
    PolicyType: TargetTrackingScaling
    ScalingTargetId: !Ref WriteScalableTarget
    TargetTrackingScalingPolicyConfiguration:
      TargetValue: 70   # tenta manter 70% de utilização
      PredefinedMetricSpecification:
        PredefinedMetricType: DynamoDBWriteCapacityUtilization
```

:::tip Classe de tabela
Existe a classe **Standard-IA** (acesso infrequente): armazenamento mais barato, leitura/escrita um pouco mais cara. Compensa quando a tabela é grande e quase parada (logs, histórico). Faça a conta com a calculadora da AWS.
:::

### GSI, LSI e como escolher

| Pergunta | GSI | LSI |
| --- | --- | --- |
| Muda a partition key? | Sim | Não (mesma da tabela) |
| Quando criar? | Qualquer momento | **Só na criação da tabela** |
| Leitura fortemente consistente? | Não | Sim |
| Capacidade | Própria (no provisionado, é separada) | Compartilha a da tabela |
| Limite de 10 GB por partition key? | Não | **Sim** (coleção de itens) |

Na prática: **prefira GSI**. LSI só quando você precisa de consistência forte numa segunda ordenação e aceita o teto de 10 GB por partition key.

Dicas que economizam dinheiro e dor:

- **Projete só o necessário** (`KEYS_ONLY` ou `INCLUDE`) em vez de `ALL`. Cada atributo projetado é replicado e cobrado em escrita e armazenamento.
- **GSI esparso**: itens que não têm o atributo da chave do índice simplesmente **não entram** nele. Use isso para criar "filas" baratas, como um índice só dos pedidos pendentes.
- Escrita no GSI é assíncrona. Se o GSI estiver com pouca capacidade (no provisionado), o *throttling* dele **trava escritas na tabela base**.
- Um GSI com partition key de pouca variedade (ex.: `status`) vira hot partition. Combine com algo que espalhe (`status#shard`) ou rediscuta o acesso.

### Single-table design com exemplo

Vamos modelar um e-commerce pequeno com estes padrões de acesso:

1. Perfil de um cliente.
2. Pedidos de um cliente, do mais novo para o mais velho.
3. Itens de um pedido.
4. Pedidos por status (para o time de logística).

```text
PK                SK                         tipo      atributos             GSI1PK          GSI1SK
CLIENTE#c1        PERFIL                     cliente   nome, email
CLIENTE#c1        PEDIDO#2026-02-03#p2       pedido    total, status         STATUS#PAGO     2026-02-03#p2
PEDIDO#p2         META                       pedido    clienteId, total
PEDIDO#p2         ITEM#001                   item      sku, qtd, preco
PEDIDO#p2         ITEM#002                   item      sku, qtd, preco
```

Como cada padrão é respondido:

```python title="padroes_de_acesso.py"
from boto3.dynamodb.conditions import Key

# 1 e 2) Perfil + pedidos do cliente em UMA chamada (mais novo primeiro)
resp = tabela.query(
    KeyConditionExpression=Key("PK").eq("CLIENTE#c1"),
    ScanIndexForward=False,   # ordem decrescente pela SK
)

# 2 só pedidos: restringe pela faixa da sort key
resp = tabela.query(
    KeyConditionExpression=Key("PK").eq("CLIENTE#c1") & Key("SK").begins_with("PEDIDO#"),
    ScanIndexForward=False,
)

# 3) Pedido completo (META + itens) em uma chamada
resp = tabela.query(KeyConditionExpression=Key("PK").eq("PEDIDO#p2"))

# 4) Pedidos pagos, via GSI1 (esparso: só pedidos têm GSI1PK)
resp = tabela.query(
    IndexName="GSI1",
    KeyConditionExpression=Key("GSI1PK").eq("STATUS#PAGO"),
)
```

Regras para não se perder:

- Padronize nomes genéricos (`PK`, `SK`, `GSI1PK`...) e **prefixos** (`CLIENTE#`, `PEDIDO#`). Fica fácil de ler e de evoluir.
- Guarde um atributo `tipo` em cada item: facilita Streams, exports e debug.
- Documente os padrões de acesso **junto do código**. Em single-table, o esquema vive na cabeça do time, e isso é o maior risco.
- Quando o status muda, o item migra de `GSI1PK`: faça isso no mesmo `update-item`.

:::warning Single-table não é dogma
Se os padrões de acesso são poucos e independentes, tabelas separadas são mais simples de operar (métricas, backup, IAM e TTL por entidade). A técnica rende quando você realmente precisa buscar entidades relacionadas juntas.
:::

### Hot partitions

Cada partição física tem limite de throughput (cerca de 3.000 RCU e 1.000 WCU por segundo; confirme na doc). O *adaptive capacity* ajuda a redistribuir, mas não faz milagre com **uma chave só** recebendo tudo.

Como diagnosticar:

- **CloudWatch Contributor Insights** para DynamoDB: mostra as chaves mais acessadas e as mais *throttled*.
- Métricas `ThrottledRequests`, `ReadThrottleEvents` e `WriteThrottleEvents` com capacidade sobrando na tabela são o sinal clássico.

Como resolver:

- **Write sharding**: acrescente um sufixo à chave para espalhar escritas e leia juntando os shards.

```python title="write sharding para um contador popular"
import random

SHARDS = 10   # mais shards = mais espalhado, porém leitura mais cara

# Escrita: cai em um shard aleatório
pk = f"CONTADOR#home#{random.randrange(SHARDS)}"
tabela.update_item(
    Key={"PK": pk, "SK": "TOTAL"},
    UpdateExpression="ADD visitas :um",
    ExpressionAttributeValues={":um": 1},
)

# Leitura: soma todos os shards (10 get_item, ou um BatchGetItem)
total = 0
for i in range(SHARDS):
    r = tabela.get_item(Key={"PK": f"CONTADOR#home#{i}", "SK": "TOTAL"})
    total += int(r.get("Item", {}).get("visitas", 0))
```

- Troque partition keys de baixa cardinalidade (`status`, `data`) por algo com muitos valores.
- Coloque cache na frente (DAX ou cache da aplicação) para leitura muito repetida.

### TransactWriteItems

Transações dão **tudo ou nada** em até 100 itens (e um limite de tamanho total por transação; veja a doc), inclusive entre tabelas da mesma região e conta. Custam o **dobro** de unidades de capacidade (uma fase de preparação e outra de commit).

```python title="criar pedido e baixar estoque atomicamente"
import boto3

client = boto3.client("dynamodb")

client.transact_write_items(
    ClientRequestToken="<token-de-idempotencia>",   # repetir com o mesmo token não duplica
    TransactItems=[
        {   # 1) cria o pedido, mas falha se já existir
            "Put": {
                "TableName": "Loja",
                "Item": {"PK": {"S": "PEDIDO#p9"}, "SK": {"S": "META"}, "total": {"N": "150"}},
                "ConditionExpression": "attribute_not_exists(PK)",
            }
        },
        {   # 2) baixa estoque, mas só se tiver saldo
            "Update": {
                "TableName": "Loja",
                "Key": {"PK": {"S": "SKU#abc"}, "SK": {"S": "ESTOQUE"}},
                "UpdateExpression": "SET qtd = qtd - :n",
                "ConditionExpression": "qtd >= :n",
                "ExpressionAttributeValues": {":n": {"N": "2"}},
            }
        },
    ],
)
# Se qualquer condição falhar, levanta TransactionCanceledException
# e NADA é gravado. O motivo por item vem em CancellationReasons.
```

Limitações para ter em mente: o mesmo item não pode aparecer duas vezes na mesma transação, não funciona entre regiões nem entre contas, e em Global Tables a atomicidade vale **só na região de origem** (a replicação para as outras é item a item). Existe também `TransactGetItems` para leitura consistente de vários itens.

### Condition expressions e locking otimista

A condição é avaliada **no servidor, atomicamente** junto com a escrita. É a base para evitar "perdi a atualização" sem lock pessimista.

**Locking otimista** com atributo de versão:

```python title="optimistic locking com versao"
from botocore.exceptions import ClientError

def atualizar_status(pk, sk, novo_status, versao_lida):
    try:
        tabela.update_item(
            Key={"PK": pk, "SK": sk},
            # Só grava se ninguém mexeu desde que eu li; incrementa a versão
            UpdateExpression="SET #s = :novo, versao = :v1",
            ConditionExpression="versao = :v0",
            ExpressionAttributeNames={"#s": "status"},   # status é palavra reservada
            ExpressionAttributeValues={":novo": novo_status, ":v0": versao_lida, ":v1": versao_lida + 1},
        )
    except ClientError as e:
        if e.response["Error"]["Code"] == "ConditionalCheckFailedException":
            # Alguém alterou antes: releia, reaplique a regra e tente de novo
            raise ConflitoDeVersao()
        raise
```

Outros usos de condição:

- **Criar sem sobrescrever**: `attribute_not_exists(PK)`.
- **Idempotência**: grave um item com o ID da requisição e condição de não existir.
- **Lock distribuído leve**: item com `dono` e `expira_em`, adquirido com `attribute_not_exists(dono) OR expira_em < :agora`.
- **Máquina de estados**: `status = :esperado` impede transições inválidas.

A biblioteca de alto nível em Java (`DynamoDbEnhancedClient`) tem a anotação `@DynamoDbVersionAttribute`, que faz esse controle de versão sozinha.

### Streams + Lambda

O Stream entrega as mudanças em ordem **por item** (não global) e guarda por 24 horas. Você escolhe o que cada registro traz: `KEYS_ONLY`, `NEW_IMAGE`, `OLD_IMAGE` ou `NEW_AND_OLD_IMAGES`.

Usos típicos: atualizar índice de busca, enviar e-mail, invalidar cache, alimentar um data lake, manter agregados (contadores por cliente).

```yaml title="event source mapping da Lambda (trecho SAM/CloudFormation)"
Events:
  PedidosStream:
    Type: DynamoDB
    Properties:
      Stream: !GetAtt TabelaPedidos.StreamArn
      StartingPosition: LATEST
      BatchSize: 100
      MaximumRetryAttempts: 3
      BisectBatchOnFunctionError: true        # divide o lote para isolar o registro ruim
      FunctionResponseTypes: [ReportBatchItemFailures]   # reprocessa só os itens que falharam
      DestinationConfig:
        OnFailure:
          Destination: <arn-da-fila-sqs-de-descarte>   # dead-letter para o que não deu
      FilterCriteria:
        Filters:
          - Pattern: '{"eventName": ["INSERT"]}'   # só inserções, economiza invocações
```

Cuidados:

- **Idempotência é obrigatória**: a Lambda pode receber o mesmo registro mais de uma vez.
- Um registro "venenoso" pode **travar o shard** até expirar (24 h) se você não limitar retentativas e não tiver destino de falha.
- Se precisa reter além de 24 h ou ter vários consumidores, avalie o **Kinesis Data Streams para DynamoDB**.
- Mudanças feitas por TTL aparecem no stream como remoção feita pelo serviço (identificável no campo `userIdentity`), o que permite tratar expiração de forma diferente de remoção manual.

### TTL

```shell title="ligar TTL no atributo expira_em"
# O atributo deve ser Number com o instante de expiração em epoch (segundos)
aws dynamodb update-time-to-live \
  --table-name <tabela> \
  --time-to-live-specification "Enabled=true,AttributeName=expira_em"
```

- A remoção é em segundo plano e **não é imediata** (a doc fala em prazo de até alguns dias após expirar). **Filtre na leitura** quando o dado expirado não pode aparecer: `expira_em > :agora`.
- Não consome WCU, mas se a tabela tem GSI, a remoção propaga para ele.
- Cuidado com atributo em milissegundos: um valor 1000 vezes maior que o certo significa "expira daqui a milênios".

### PITR e backups

| Recurso | O que é | Observação |
| --- | --- | --- |
| **PITR** (*point-in-time recovery*) | Restaura a tabela para qualquer segundo dentro da janela configurada (de 1 a 35 dias) | Precisa ser **ligado**; não vem por padrão |
| **Backup sob demanda** | Snapshot completo que você dispara, sem impacto de performance | Fica até você apagar |
| **AWS Backup** | Políticas centralizadas, agendamento, cópia entre contas e regiões, *vault lock* | Ideal para compliance |

```shell title="ligar PITR e restaurar para uma nova tabela"
# Liga PITR (recomendo ligar em toda tabela de produção)
aws dynamodb update-continuous-backups \
  --table-name <tabela> \
  --point-in-time-recovery-specification PointInTimeRecoveryEnabled=true

# Restaura SEMPRE para uma tabela nova; nunca sobrescreve a original
aws dynamodb restore-table-to-point-in-time \
  --source-table-name <tabela> \
  --target-table-name <tabela>-restaurada \
  --restore-date-time <timestamp-iso-8601>
```

:::warning O restore não leva tudo
A tabela restaurada vem com os dados e índices, mas configurações como **auto scaling, políticas IAM, alarmes CloudWatch, Streams, TTL e tags** podem precisar ser reconfiguradas (confira a lista atual na doc). Tenha isso no seu código de infraestrutura e **ensaie o restore** antes do dia ruim.
:::

### Global Tables

Replicação **multi-região e multi-ativa**: você escreve em qualquer réplica e o serviço propaga.

- O modelo padrão tem **consistência eventual entre regiões** e resolução de conflitos *last writer wins* (vence a escrita com timestamp mais recente). Existe também um modo de consistência forte multi-região mais novo; verifique disponibilidade e restrições na doc.
- Serve para latência baixa perto do usuário e para **DR** com RTO/RPO muito baixos.
- Exige Streams ligado; condições e transações valem **dentro da região**, então "estoque nunca negativo" não é garantido entre regiões sem cuidado (roteie escritas do mesmo item para uma região, por exemplo).
- Custa: você paga escrita em cada réplica (escrita replicada) e transferência entre regiões.

### DAX

O **DynamoDB Accelerator** é um cache em memória, compatível com a API do DynamoDB, que derruba a leitura para microssegundos.

- Cacheia itens (`GetItem`/`BatchGetItem`) e resultados de `Query`/`Scan`, com TTL próprio.
- Só ajuda em leitura **eventualmente consistente** e muito repetida. Leitura fortemente consistente passa direto para a tabela.
- Roda em cluster **dentro da sua VPC** (vários nós, multi-AZ) e você troca o cliente do SDK pelo cliente DAX.
- É um custo fixo por hora de nó, diferente do resto do DynamoDB. Para leituras pouco repetidas, não compensa.
- Escritas passam pelo DAX (*write-through*), mas atualizações feitas direto na tabela só aparecem no cache após o TTL.

### Exportar para S3 (e importar)

O **export para S3** lê o *backup contínuo* (precisa de PITR ligado), **não consome RCU** da tabela e não afeta a performance. Formatos: DynamoDB JSON e Amazon Ion. Existe também export incremental.

```shell title="export completo para o S3"
aws dynamodb export-table-to-point-in-time \
  --table-arn <arn-da-tabela> \
  --s3-bucket <bucket-de-destino> \
  --s3-prefix exports/<tabela>/ \
  --export-format DYNAMODB_JSON
# Depois, consulte com Athena/Glue: é assim que se faz análise e agregação
```

É o caminho recomendado para analytics, relatórios e `GROUP BY`, que o DynamoDB não faz. Para o sentido contrário, existe o **import from S3**, que cria uma tabela nova a partir de arquivos (CSV, JSON ou Ion).

### Segurança: IAM com condições e VPC endpoint

**Menor privilégio** vale em dobro: o IAM do DynamoDB consegue restringir até por chave e atributo.

```json title="politica: cada usuário só enxerga as próprias linhas"
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["dynamodb:GetItem", "dynamodb:Query", "dynamodb:PutItem", "dynamodb:UpdateItem"],
      "Resource": "arn:aws:dynamodb:<regiao>:<conta>:table/<tabela>",
      "Condition": {
        "ForAllValues:StringEquals": {
          // Só chaves de partição iguais ao ID do usuário federado (Cognito)
          "dynamodb:LeadingKeys": ["${cognito-identity.amazonaws.com:sub}"],
          // E só estes atributos podem ser lidos/escritos
          "dynamodb:Attributes": ["PK", "SK", "nome", "preferencias"]
        },
        "StringEqualsIfExists": { "dynamodb:Select": "SPECIFIC_ATTRIBUTES" }
      }
    }
  ]
}
```

:::info JSON com comentários
O JSON acima tem comentários só para explicar; remova-os antes de usar a política de verdade.
:::

Outras camadas:

- **VPC gateway endpoint** para DynamoDB: o tráfego da sua VPC vai pela rede da AWS, **sem NAT e sem internet**, e o endpoint do tipo gateway **não tem custo adicional**. Dá para restringir a tabela a esse endpoint com a condição `aws:SourceVpce`.
- **Criptografia em repouso** é sempre ligada; você escolhe entre chave de propriedade da AWS, chave gerenciada pela AWS ou **CMK** no KMS (esta última dá controle e auditoria, com custo de chamadas ao KMS).
- **Criptografia em trânsito** via HTTPS (padrão).
- **Proteção contra exclusão** da tabela (*deletion protection*): ligue em produção.
- **CloudTrail** registra operações de gerenciamento e, se você habilitar *data events*, também as de dados (com custo).

```json title="restringir tabela ao VPC endpoint (política de recurso, trecho)"
{
  "Effect": "Deny",
  "Principal": "*",
  "Action": "dynamodb:*",
  "Resource": "arn:aws:dynamodb:<regiao>:<conta>:table/<tabela>",
  "Condition": { "StringNotEquals": { "aws:SourceVpce": "<id-do-vpc-endpoint>" } }
}
```

Teste com cuidado: um `Deny` assim também bloqueia você pelo console e por CI fora da VPC.

### Monitoramento

Alarmes que valem a pena criar no CloudWatch:

- `ThrottledRequests` / `WriteThrottleEvents` / `ReadThrottleEvents` maiores que zero por alguns minutos.
- `SystemErrors` e `UserErrors` (os de usuário incluem falha de condição e validação).
- `ConsumedReadCapacityUnits` / `ConsumedWriteCapacityUnits` contra o provisionado (no provisionado).
- `SuccessfulRequestLatency` por operação, em p99.
- `ReplicationLatency` (Global Tables) e `IteratorAge` da Lambda consumidora do Stream.
- Ative o **Contributor Insights** em tabelas e GSIs críticos.

### Infra como código

```hcl title="main.tf (Terraform, trecho)"
resource "aws_dynamodb_table" "loja" {
  name         = "<nome-da-tabela>"
  billing_mode = "PAY_PER_REQUEST"      # on-demand
  hash_key     = "PK"
  range_key    = "SK"

  attribute { name = "PK"     type = "S" }
  attribute { name = "SK"     type = "S" }
  attribute { name = "GSI1PK" type = "S" }
  attribute { name = "GSI1SK" type = "S" }

  global_secondary_index {
    name            = "GSI1"
    hash_key        = "GSI1PK"
    range_key       = "GSI1SK"
    projection_type = "KEYS_ONLY"       # projeta o mínimo
  }

  ttl {
    attribute_name = "expira_em"
    enabled        = true
  }

  point_in_time_recovery { enabled = true }
  deletion_protection_enabled = true
  stream_enabled   = true
  stream_view_type = "NEW_AND_OLD_IMAGES"

  server_side_encryption { enabled = true }   # com kms_key_arn para usar CMK própria
}
```

```yaml title="o mesmo em CloudFormation (trecho)"
TabelaLoja:
  Type: AWS::DynamoDB::Table
  DeletionPolicy: Retain          # não apaga a tabela se a stack for removida
  Properties:
    BillingMode: PAY_PER_REQUEST
    KeySchema:
      - { AttributeName: PK, KeyType: HASH }
      - { AttributeName: SK, KeyType: RANGE }
    AttributeDefinitions:
      - { AttributeName: PK, AttributeType: S }
      - { AttributeName: SK, AttributeType: S }
    PointInTimeRecoverySpecification:
      PointInTimeRecoveryEnabled: true
    DeletionProtectionEnabled: true
    TimeToLiveSpecification:
      AttributeName: expira_em
      Enabled: true
```

:::tip Mudar chave não dá
Chave primária de tabela **não muda depois de criada**. Em IaC, alterar `KeySchema` força substituição (recria a tabela). Com `DeletionPolicy: Retain` e proteção contra exclusão você evita desastres.
:::

## Usando na cloud

O DynamoDB **só existe como serviço gerenciado da AWS**, então não há "self-hosted" de verdade. O que existe é o DynamoDB Local (só para dev e teste) e bancos *compatíveis* de terceiros (como o ScyllaDB Alternator), que **não** são o mesmo serviço.

### Como subir e conectar

```shell title="criar tabela na AWS (CLI)"
# Perfil/credenciais via SSO ou role; nunca chave fixa no código
aws dynamodb create-table \
  --table-name <tabela> \
  --attribute-definitions AttributeName=PK,AttributeType=S AttributeName=SK,AttributeType=S \
  --key-schema AttributeName=PK,KeyType=HASH AttributeName=SK,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST \
  --deletion-protection-enabled \
  --region <regiao>
```

- Em produção a aplicação usa **IAM role** (Lambda, ECS, EKS com IRSA ou Pod Identity, EC2 com instance profile). Chave de acesso fixa em variável de ambiente é cheiro de problema.
- Reaproveite o cliente do SDK entre invocações (em Lambda, crie fora do *handler*) para não pagar handshake TLS toda vez.
- Configure *timeouts* e retentativas com backoff exponencial (o SDK já traz um padrão razoável).

### Alta disponibilidade, réplicas e DR

- Dentro de uma região, os dados já ficam replicados em **múltiplas zonas de disponibilidade**, sem configuração. O SLA do serviço é maior para tabelas globais; confira os números atuais na página de SLA da AWS.
- Para multirregião: **Global Tables** (ativo-ativo). Para DR mais simples e barato: PITR + cópia de backup entre regiões via AWS Backup.
- Leitura "de réplica" como no relacional não existe: leituras eventualmente consistentes já são servidas por qualquer réplica interna e custam metade.

### Custos: o que gera fatura e como controlar

O que você paga (nomes das parcelas, valores você confere na [página de preços](https://aws.amazon.com/dynamodb/pricing/)):

- Leituras e escritas (unidades on-demand ou capacidade provisionada).
- Armazenamento (GB por mês), incluindo índices.
- GSIs: cada um é uma cópia, com escrita e armazenamento próprios.
- Backup (PITR é cobrado por GB da tabela; backups sob demanda por GB) e restore.
- Streams (leituras acima do incluído), Global Tables (escrita replicada), DAX (hora de nó), export/import S3 (por GB), transferência entre regiões.

Como segurar a conta:

| Alavanca | Efeito |
| --- | --- |
| `Query` em vez de `Scan` | Maior economia isolada |
| Itens pequenos, atributos curtos, dados grandes no S3 | Menos RCU/WCU e menos GB |
| Poucos GSIs, projeção mínima, GSI esparso | Menos escrita amplificada |
| Leitura eventualmente consistente | Metade do custo de leitura |
| Provisionado + auto scaling (ou *reserved capacity*) em carga estável | Preço por unidade menor |
| TTL em dado temporário | Menos armazenamento, sem custo de WCU |
| Standard-IA em tabela grande e fria | Armazenamento mais barato |
| Orçamento e alarmes (AWS Budgets, Cost Explorer com tag por tabela) | Susto vira alerta |

:::tip Antes de lançar
Estime com a calculadora de preços da AWS usando: tamanho médio do item, leituras/s, escritas/s, número de GSIs e retenção de PITR. Depois compare com a fatura real da primeira semana e ajuste.
:::

### Lock-in

O lock-in é **alto**: API proprietária, expressões próprias, modelagem em single-table que não migra "de graça". Mitigações realistas: isole o acesso a dados numa camada (repositório), documente os padrões de acesso e mantenha o export para S3 em formato aberto como saída de emergência.

### Comparando com outros serviços gerenciados

| Aspecto | DynamoDB (AWS) | Cosmos DB (Azure) | Firestore (GCP) | Bigtable (GCP) |
| --- | --- | --- | --- | --- |
| Modelo | Chave-valor e documento | Multi-modelo (documento/NoSQL, Mongo, Cassandra, Gremlin, Table) | Documento, com coleções e subcoleções | Wide-column (família de colunas) |
| Cobrança de capacidade | RCU/WCU ou on-demand | RU/s (provisionado, autoscale ou serverless) | Por operação de leitura/escrita/exclusão | Por nós provisionados |
| Consultas além da chave | GSI/LSI, poucas | Linguagem tipo SQL e índices automáticos por padrão | Consultas com índices automáticos por campo | Praticamente só por row key e faixa |
| Multirregião | Global Tables | Multi-região nativa, com vários níveis de consistência configuráveis | Configurações multi-região | Replicação entre clusters |
| Ponto forte | Escala e latência estáveis, integração AWS | Flexibilidade de API e consistência ajustável | Sincronização com apps mobile/web e simplicidade | Throughput gigante com baixa latência (séries, telemetria) |

Como escolher, sem religião: já está na AWS e o acesso é conhecido, **DynamoDB**. Quer consultas mais livres e várias APIs, **Cosmos DB**. App mobile/web com sincronização em tempo real, **Firestore**. Volume massivo de séries temporais e analytics operacional, **Bigtable**. Preços e limites mudam, então confirme sempre nas páginas oficiais de cada serviço.

## Boas práticas

- [ ] Padrões de acesso **escritos antes** do modelo, e documentados no repositório.
- [ ] Partition key com alta cardinalidade e acesso distribuído; zero `Scan` em caminho crítico.
- [ ] Modo de capacidade escolhido por evidência (on-demand para incerto; provisionado + auto scaling para estável).
- [ ] GSIs com projeção mínima; revisados de tempos em tempos (índice sem uso é custo puro).
- [ ] Escritas críticas com `ConditionExpression`; versão para *optimistic locking*.
- [ ] Transações só onde atomicidade é necessária (custam 2x).
- [ ] Consumidores de Stream **idempotentes**, com retentativas limitadas e destino de falha.
- [ ] TTL em dados temporários, com filtro de expiração na leitura.
- [ ] PITR ligado, AWS Backup para retenção longa, e **restore ensaiado**.
- [ ] Proteção contra exclusão da tabela e `DeletionPolicy: Retain` no IaC.
- [ ] IAM de menor privilégio (por tabela, por ação, `LeadingKeys` quando fizer sentido), roles em vez de chaves.
- [ ] VPC gateway endpoint para tráfego privado.
- [ ] Alarmes de *throttling*, erros e latência; Contributor Insights nas tabelas críticas.
- [ ] Tags de custo por tabela e orçamento com alerta.
- [ ] Itens pequenos; blobs no S3 com ponteiro no item.

## Armadilhas clássicas em produção

:::warning As que mais doem
1. **`Scan` "só um pouquinho"** em produção, que cresce com a tabela e vira conta alta e latência alta.
2. **Hot partition** por chave óbvia (`status`, data de hoje, tenant gigante) causando *throttling* com a tabela quase vazia de uso.
3. **GSI com capacidade subdimensionada** (no provisionado) travando escritas da tabela base.
4. **TTL tratado como instantâneo**: itens expirados ainda aparecem por horas ou mais.
5. **Stream com registro venenoso** bloqueando o shard por falta de limite de retentativas.
6. **Restore que não traz as configurações** (auto scaling, IAM, alarmes) e ninguém testou.
7. **Esquecer paginação**: `Query` e `Scan` devolvem no máximo 1 MB; sem tratar `LastEvaluatedKey`, você processa dados incompletos sem erro nenhum.
8. **Atributo de TTL em milissegundos** em vez de segundos.
9. **Número como `float` no SDK Python**: o `boto3` rejeita `float` em favor de `Decimal`. Converta para evitar perda de precisão.
10. **Assumir consistência forte** em GSI ou em Global Tables: não existe leitura fortemente consistente em GSI, e a replicação entre regiões é eventual no modo padrão.
11. **Migração de chave primária**: não dá para alterar; é criar tabela nova e copiar (export/import ou job de migração).
12. **Transação com item repetido ou grande demais**, falhando só em produção com dados reais.
:::

## Referências

- [Documentação oficial do DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Introduction.html)
- [Preços do DynamoDB](https://aws.amazon.com/dynamodb/pricing/)
- [Modos de capacidade (on-demand e provisionado)](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/capacity-mode.html)
- [Auto scaling do DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/AutoScaling.html)
- [Índices secundários](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/SecondaryIndexes.html)
- [Transações](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transactions.html)
- [Expressões de condição](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.ConditionExpressions.html)
- [DynamoDB Streams e Lambda](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Streams.Lambda.html)
- [Time to Live (TTL)](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html)
- [Backup e PITR](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Backup-and-Restore.html)
- [Global Tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/GlobalTables.html)
- [DAX](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DAX.html)
- [Export para o S3](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/S3DataExport.HowItWorks.html)
- [IAM e condições no DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/specifying-conditions.html)
- [VPC endpoints para DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/vpc-endpoints-dynamodb.html)
- [Provider Terraform: aws_dynamodb_table](https://registry.terraform.io/providers/hashicorp/aws/latest/docs/resources/dynamodb_table)
- [Azure Cosmos DB](https://learn.microsoft.com/azure/cosmos-db/)
- [Cloud Firestore](https://cloud.google.com/firestore/docs) e [Cloud Bigtable](https://cloud.google.com/bigtable/docs)
- [The DynamoDB Book e artigos de Alex DeBrie](https://www.alexdebrie.com/posts/dynamodb-single-table/)
