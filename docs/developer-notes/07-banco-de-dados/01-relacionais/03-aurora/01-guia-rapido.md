---
title: "Amazon Aurora"
description: "Guia rápido do Aurora (MySQL e PostgreSQL): como funciona, como testar localmente, como criar na AWS, quando vale a pena e onde ele pega."
sidebar_position: 1
sidebar_label: "Guia rápido"
tags: [aurora, aws, mysql, postgresql, banco-de-dados]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
O **Amazon Aurora** é o banco relacional gerenciado da AWS, compatível com **MySQL** e **PostgreSQL**. Seu código fala com ele como se fosse MySQL ou Postgres, mas por baixo existe uma camada de armazenamento própria, distribuída e replicada, que dá mais disponibilidade e escala de leitura. Ele **não roda em Docker**: para testar localmente, use MySQL ou PostgreSQL comuns.
:::

## Em uma frase

Aurora é "MySQL/Postgres com o motor de storage trocado": o SQL e os drivers são os mesmos, mas os dados vivem num volume compartilhado, replicado em 3 zonas de disponibilidade, e as réplicas de leitura enxergam o mesmo volume do servidor principal.

## Como ele funciona por baixo

A grande sacada do Aurora é **separar computação de armazenamento**:

- **Storage compartilhado e distribuído**: os dados ficam num *cluster volume* que mantém **6 cópias em 3 AZs** (*Availability Zones*, zonas de disponibilidade). Ele cresce sozinho conforme você grava; não existe "provisionar disco".
- **Instância writer**: uma só aceita escrita. É a "principal" do cluster.
- **Réplicas de leitura (Aurora Replicas)**: até 15 por cluster. Como todas leem o **mesmo volume**, a réplica não precisa reaplicar um log inteiro como no MySQL/Postgres clássico, então o atraso (*replica lag*) costuma ser baixo.
- **Failover**: se o writer cai, o Aurora promove uma réplica para writer e o endpoint do cluster passa a apontar para ela. Se não existir réplica, ele precisa recriar a instância, o que demora mais. Ter pelo menos uma réplica em outra AZ é o que dá alta disponibilidade de verdade.

```mermaid
flowchart TB
    App[Aplicação] -->|escrita| W[Cluster endpoint<br/>aponta para o writer]
    App -->|leitura| R[Reader endpoint<br/>balanceia entre réplicas]
    W --> I1[(Instância writer)]
    R --> I2[(Réplica 1)]
    R --> I3[(Réplica 2)]
    I1 --> S[Volume compartilhado<br/>6 cópias em 3 AZs]
    I2 --> S
    I3 --> S
```

### Endpoints

| Endpoint | Para quê | Observação |
| --- | --- | --- |
| Cluster (writer) | Escrita e leitura no writer atual | Segue o writer após um failover |
| Reader | Leituras balanceadas entre as réplicas | Distribui por conexão, não por query |
| Instância | Falar com uma instância específica | Evite em app: não acompanha failover |
| Custom | Um subconjunto de instâncias que você escolhe | Bom para separar relatórios pesados |

### Aurora Serverless v2

Em vez de escolher um tamanho fixo de instância, você define uma faixa de capacidade em **ACUs** (*Aurora Capacity Units*) e o Aurora ajusta a instância para cima e para baixo conforme a carga, em incrementos pequenos e sem derrubar conexões. A cobrança acompanha a capacidade usada. Ótimo para carga variável, ambientes de dev/homologação e picos imprevisíveis. Ele convive no mesmo cluster com instâncias provisionadas normais.

:::note Pausa automática
Versões recentes permitem capacidade mínima zero (pausa automática quando ocioso). Confira na documentação a disponibilidade para a sua versão de engine e região antes de contar com isso.
:::

### Global Database

Replica o cluster para **outras regiões** da AWS, com a replicação feita na camada de storage (latência normalmente abaixo de 1 segundo, segundo a AWS). Serve para leitura local em vários continentes e para recuperação de desastre: se a região primária cair, você promove uma região secundária.

## Subindo localmente

:::warning Aurora não roda em Docker
Aurora é um serviço proprietário da AWS, com storage próprio. **Não existe imagem Docker do Aurora** nem emulador oficial. Para desenvolver offline, você usa o MySQL ou o PostgreSQL oficiais, que são compatíveis com o protocolo e com a maior parte do SQL do Aurora.
:::

A paridade **não é total**: recursos exclusivos (Serverless, Global Database, endpoints de cluster/reader, clone rápido, algumas extensões e parâmetros específicos do Aurora) não existem no container. Para a versão, use a mesma major do seu cluster (por exemplo, MySQL 8.0 ou Postgres 16). Para testes que dependem de comportamento do Aurora, crie um cluster pequeno de verdade na AWS.

### Compatível com Aurora MySQL

Sobe um MySQL oficial, com um banco e um usuário já criados.

```shell title="MySQL local (equivalente ao Aurora MySQL)"
# Troque <sua-senha> por uma senha de desenvolvimento
docker run --name uni-aurora-mysql \
  -e MYSQL_ROOT_PASSWORD=<sua-senha> \
  -e MYSQL_DATABASE=appdb \
  -p 3306:3306 \
  -v aurora-mysql-data:/var/lib/mysql \
  -d mysql:8.0
```

### Compatível com Aurora PostgreSQL

```shell title="PostgreSQL local (equivalente ao Aurora PostgreSQL)"
# Troque <sua-senha> por uma senha de desenvolvimento
docker run --name uni-aurora-postgres \
  -e POSTGRES_PASSWORD=<sua-senha> \
  -e POSTGRES_DB=appdb \
  -p 5432:5432 \
  -v aurora-postgres-data:/var/lib/postgresql/data \
  -d postgres:16
```

### Os dois com docker-compose

Um arquivo só para subir ambos, com volumes nomeados para não perder dados ao recriar o container.

```yaml title="docker-compose.yml"
services:
  mysql:
    image: mysql:8.0             # mesma major do seu Aurora MySQL
    environment:
      MYSQL_ROOT_PASSWORD: <sua-senha>
      MYSQL_DATABASE: appdb
    ports:
      - "3306:3306"
    volumes:
      - mysql-data:/var/lib/mysql

  postgres:
    image: postgres:16           # mesma major do seu Aurora PostgreSQL
    environment:
      POSTGRES_PASSWORD: <sua-senha>
      POSTGRES_DB: appdb
    ports:
      - "5432:5432"
    volumes:
      - postgres-data:/var/lib/postgresql/data

volumes:
  mysql-data:
  postgres-data:
```

```shell title="subir e testar"
docker compose up -d

# MySQL
docker exec -it <nome-do-container-mysql> mysql -uroot -p appdb

# PostgreSQL
docker exec -it <nome-do-container-postgres> psql -U postgres -d appdb
```

## Criando de verdade na AWS

:::warning Custa dinheiro
Não conte com o Aurora ser grátis: confira na página de preços se sua conta tem algum crédito ou plano gratuito. Em geral, cada instância, o storage e as operações de I/O são cobrados, e réplicas e Global Database multiplicam a conta. Consulte a [página de preços](https://aws.amazon.com/rds/aurora/pricing/), use instâncias pequenas (ou Serverless v2 com capacidade mínima baixa) e **apague o cluster quando terminar**.
:::

### Pelo console

1. Abra o console do **RDS** e clique em **Create database**.
2. Em *Engine options*, escolha **Aurora (MySQL Compatible)** ou **Aurora (PostgreSQL Compatible)** e a versão.
3. Em *Templates*, escolha Dev/Test (mais barato) ou Production.
4. Defina o identificador do cluster e o usuário master. Deixe o **Secrets Manager** gerenciar a senha, se possível.
5. Em *Instance configuration*, escolha uma classe provisionada (por exemplo `db.r6g.large`) ou **Serverless v2** com a faixa de ACUs.
6. Em *Availability & durability*, crie uma réplica em outra AZ se quiser failover rápido.
7. Em *Connectivity*, escolha a **VPC**, o *subnet group* e o **security group**. Deixe acesso público desligado, a não ser que você saiba o que está fazendo.
8. Revise a estimativa de custo e clique em **Create database**. Leva alguns minutos.

### Pela AWS CLI

O Aurora é criado em duas etapas: primeiro o **cluster** e depois as **instâncias** dentro dele.

```shell title="criar cluster Aurora MySQL com Serverless v2"
# Cria o cluster (storage e endpoints). Ainda sem nenhuma instância.
aws rds create-db-cluster \
  --db-cluster-identifier <nome-do-cluster> \
  --engine aurora-mysql \
  --master-username <usuario-admin> \
  --manage-master-user-password \
  --db-subnet-group-name <subnet-group> \
  --vpc-security-group-ids <sg-xxxxxxxx> \
  --serverless-v2-scaling-configuration MinCapacity=0.5,MaxCapacity=4 \
  --region <regiao>

# Cria a instância writer. A classe db.serverless liga o Serverless v2.
aws rds create-db-instance \
  --db-instance-identifier <nome-do-cluster>-writer \
  --db-cluster-identifier <nome-do-cluster> \
  --engine aurora-mysql \
  --db-instance-class db.serverless \
  --region <regiao>
```

Para PostgreSQL, troque `--engine` por `aurora-postgresql`. Para instância provisionada, use uma classe como `db.r6g.large` no lugar de `db.serverless` (e omita a configuração de Serverless). Para adicionar uma réplica, rode outro `create-db-instance` apontando para o mesmo cluster.

```shell title="pegar os endpoints do cluster"
aws rds describe-db-clusters \
  --db-cluster-identifier <nome-do-cluster> \
  --query "DBClusters[0].[Endpoint,ReaderEndpoint]" \
  --output text
```

```shell title="apagar tudo quando terminar"
# Apague primeiro as instâncias, depois o cluster
aws rds delete-db-instance --db-instance-identifier <nome-do-cluster>-writer
aws rds delete-db-cluster --db-cluster-identifier <nome-do-cluster> --skip-final-snapshot
```

:::danger Cuidado ao apagar
`--skip-final-snapshot` descarta os dados sem backup final. Em qualquer cluster que importe, remova essa flag e use `--final-db-snapshot-identifier`.
:::

## Acessando

O Aurora é só um banco na rede: você conecta com o cliente de sempre, apontando para o **endpoint do cluster**.

```shell title="MySQL contra o endpoint writer"
mysql -h <nome-do-cluster>.cluster-<id>.<regiao>.rds.amazonaws.com -P 3306 -u <usuario> -p
```

```shell title="PostgreSQL contra o endpoint reader"
psql "host=<nome-do-cluster>.cluster-ro-<id>.<regiao>.rds.amazonaws.com port=5432 dbname=<banco> user=<usuario>"
```

- **Writer vs reader**: o endpoint `cluster-...` vai sempre para o writer atual; o `cluster-ro-...` balanceia entre as réplicas. Mande escritas para o primeiro e leituras que aceitam um pequeno atraso para o segundo.
- **Rede**: o cluster vive numa **VPC**. O security group precisa liberar a porta (3306 ou 5432) para a origem da conexão (sua aplicação, um bastion host ou uma VPN). Por padrão ele não é público.
- **IAM authentication**: dá para trocar a senha por um token temporário gerado via IAM (`aws rds generate-db-auth-token`), útil para não guardar senha na aplicação.
- **Senha master**: se você usou o Secrets Manager, ela fica lá e pode ser rotacionada.

```text title="strings JDBC"
jdbc:mysql://<cluster-endpoint>:3306/<banco>
jdbc:postgresql://<cluster-endpoint>:5432/<banco>
```

:::tip Failover mais rápido
O driver **AWS Advanced JDBC Wrapper** conhece a topologia do Aurora e reconecta mais rápido após um failover do que depender só do DNS. Vale olhar se sua aplicação é Java.
:::

## Vantagens

- **Alta disponibilidade embutida**: 6 cópias em 3 AZs e failover automático para uma réplica.
- **Storage elástico**: cresce sozinho, sem janela de manutenção para aumentar disco.
- **Leitura escalável**: várias réplicas lendo o mesmo volume, com lag baixo.
- **Compatibilidade**: troca com pouco esforço de MySQL ou Postgres, sem reescrever a aplicação.
- **Serverless v2**: capacidade acompanha a carga.
- **Backups contínuos e PITR** (*point-in-time recovery*), clones rápidos e Global Database.
- **Integração com a AWS**: IAM, Secrets Manager, CloudWatch, KMS e a VPC.

## Desvantagens

- **Custo**: em geral mais caro que RDS comum, principalmente com várias instâncias e réplicas.
- **Lock-in**: é um serviço proprietário da AWS; recursos exclusivos prendem você à nuvem.
- **Sem ambiente local fiel**: o container MySQL/Postgres não reproduz tudo.
- **Um único writer** por cluster no modo padrão: a escrita não escala horizontalmente.
- **Versões e extensões**: o Aurora costuma ficar atrás das versões mais novas do MySQL/Postgres e nem toda extensão é suportada.
- **Cobrança de I/O** no modo padrão, que pode surpreender em cargas pesadas.

## Onde e quando usar

- Aplicações de produção na AWS que precisam de **alta disponibilidade** sem montar replicação na mão.
- Carga com **muita leitura**, onde réplicas ajudam a aliviar o writer.
- Carga **variável ou imprevisível** (Serverless v2).
- Operação em **várias regiões** ou com requisito de recuperação de desastre (Global Database).
- Migração de um MySQL/Postgres que chegou ao limite de uma instância única.

## Quando NÃO usar

- **Projeto pequeno ou protótipo**: um **RDS comum** (ou até um Postgres num container) costuma bastar e custa menos.
- Orçamento apertado e sem necessidade real de 3 AZs ou de muitas réplicas.
- Você precisa de uma **versão ou extensão** que o Aurora ainda não oferece.
- Quer **portabilidade** entre nuvens ou rodar on-premises.
- Precisa escalar **escrita** horizontalmente em vários nós: outro tipo de banco (ou sharding) pode ser mais adequado.

## Aurora vs RDS vs Postgres/MySQL puro

| Critério | Aurora | RDS (MySQL/Postgres) | Postgres/MySQL puro (self-hosted) |
| --- | --- | --- | --- |
| Gerenciamento | Gerenciado pela AWS | Gerenciado pela AWS | Você cuida de tudo |
| Storage | Compartilhado, replicado, cresce sozinho | Volume EBS por instância | O que você configurar |
| Réplicas de leitura | Até 15, mesmo volume, lag baixo | Réplicas com replicação tradicional | Você monta e mantém |
| Failover | Automático, para réplica | Automático no modo Multi-AZ | Manual ou com ferramentas extras |
| Serverless | Serverless v2 | Não | Não |
| Multi-região | Global Database | Réplicas entre regiões | Por sua conta |
| Custo | Geralmente maior | Geralmente menor | Depende da infra e do seu tempo |
| Lock-in | Alto | Médio | Baixo |
| Ambiente local | Só compatível, não idêntico | Imagem oficial é bem próxima | Idêntico |

## Quem usa e por quê

Aurora aparece em empresas de todos os tamanhos que já estão na AWS, normalmente por três motivos: **disponibilidade** sem operar replicação, **escala de leitura** sem mexer na aplicação e **menos trabalho operacional** (backup, patch, failover). Você encontra casos públicos de clientes no site da AWS; vale ler os mais parecidos com o seu cenário em vez de confiar em lista genérica de nomes.

## Dicas e armadilhas

- **Custos de I/O**: no modo padrão (*Aurora Standard*), você paga por requisições de I/O além de instância e storage. Cargas com muita leitura/escrita podem gerar uma conta alta.
- **Aurora I/O-Optimized**: configuração do cluster em que não há cobrança por I/O, em troca de preço maior de instância e storage. Costuma compensar quando o I/O é uma parte grande da fatura; compare as duas opções com seus números reais antes de escolher. Dá para alternar depois, com limites de frequência.
- **Lock-in**: usar Global Database, Serverless, clone e integrações específicas torna a saída mais trabalhosa. Mantenha o SQL portátil e documente o que depende de Aurora.
- **Use o reader endpoint com consciência**: lê com um pequeno atraso. Leituras logo após uma escrita (*read-your-writes*) devem ir para o writer.
- **Cache de DNS**: após failover, o endpoint muda de IP. Evite TTL de DNS alto no cliente e configure bem o pool de conexões.
- **Muitas conexões**: aplicações com muitos clientes (Lambda, por exemplo) podem esgotar conexões; considere o **RDS Proxy**.
- **Serverless v2 não é de graça**: a capacidade mínima continua sendo cobrada enquanto estiver ligada. Calcule a faixa de ACUs.
- **Teste de failover**: simule um failover em homologação para ver como sua aplicação reage.
- **Não deixe sobrar cluster**: cluster esquecido em conta de estudo é causa clássica de susto na fatura.

## Referências

- [Documentação do Amazon Aurora](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/CHAP_AuroraOverview.html)
- [Preços do Aurora](https://aws.amazon.com/rds/aurora/pricing/)
- [Aurora Serverless v2](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2.html)
- [Aurora Global Database](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html)
- [Configurações de storage do Aurora (Standard e I/O-Optimized)](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/Concepts.Aurora_Fea_Regions_DB-eng.Feature.IOOptimized.html)
- [AWS Advanced JDBC Wrapper](https://github.com/aws/aws-advanced-jdbc-wrapper)
