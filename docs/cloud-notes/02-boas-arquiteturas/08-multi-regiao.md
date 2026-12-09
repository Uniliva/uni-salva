---
title: "Multi-região e recuperação de desastre"
sidebar_label: "🌎 Multi-região"
description: "Estratégias de DR na AWS (backup, pilot light, warm standby, ativo-ativo), quando cada uma vale a pena e os trade-offs."
sidebar_position: 8
tags: [aws, multi-regiao, disaster-recovery, resiliencia]
created: 2026-12-02
updated: 2026-12-02
---

:::info Resumo
Multi-região protege contra a falha de uma região inteira, mas custa caro em dinheiro, complexidade e consistência de dados. As estratégias vão de simples e barata (backup e restauração) até ativo-ativo. Escolha pelo **RTO e RPO** que o negócio exige.
:::

## Quando usar

- Requisito de negócio ou regulatório de continuidade além de uma região.
- Usuários globais que precisam de latência baixa em regiões diferentes.
- Aplicação crítica em que o custo da indisponibilidade supera o custo do duplo ambiente.

:::tip Antes de ir para multi-região
Muitas vezes **multi-AZ** já atende. A própria AWS recomenda escolher a estratégia mais simples que cumpra os objetivos de recuperação.
:::

## Conceitos-chave

- **RTO** (*Recovery Time Objective*): quanto tempo posso ficar fora.
- **RPO** (*Recovery Point Objective*): quanto dado posso perder.
- **Ativo-passivo:** uma região atende; a outra está pronta para assumir.
- **Ativo-ativo:** duas ou mais regiões atendem ao mesmo tempo.

## Desenho da arquitetura

![Diagrama: Route 53 com health checks direciona tráfego à região A com ALB, aplicação e banco primário Aurora Global, e à região B com os mesmos componentes e banco secundário, com replicação assíncrona entre os bancos](./assets/multi-regiao.svg)

Fonte editável: [multi-regiao.drawio](./assets/multi-regiao.drawio).

### Estratégias de DR (da mais barata à mais cara)

| Estratégia | Como funciona | RTO / RPO aproximados | Custo | Complexidade |
| ---------- | ------------- | --------------------- | ----- | ------------ |
| Backup e restauração | Backups copiados para outra região; recria tudo na falha | Horas | Mais baixo | Baixa |
| Pilot light | Dados replicados e infraestrutura mínima pronta; escala na falha | Dezenas de minutos / minutos | Baixo | Média |
| Warm standby | Cópia reduzida, mas funcional, sempre ligada | Minutos | Médio | Média a alta |
| Ativo-ativo | Várias regiões atendendo, dados sincronizados | Próximo de zero | Mais alto | Muito alta |

Valores são ordem de grandeza segundo o guia de DR da AWS (confirmar na página oficial).

## Componentes

| Componente | Papel | Equivalente Azure / GCP |
| ---------- | ----- | ----------------------- |
| Route 53 | DNS com *health checks*, failover e roteamento por latência | Traffic Manager / Cloud DNS |
| Aurora Global Database | Replicação de baixa latência entre regiões | Azure SQL geo-replication / Spanner |
| DynamoDB Global Tables | Tabelas multi-região, ativo-ativo | Cosmos DB multi-região |
| S3 Cross-Region Replication | Replica objetos | Geo-redundant storage / dual-region buckets |
| CloudFront / Global Accelerator | Entrada global | Front Door / Cloud Load Balancing global |

## Trade-offs

| Critério | Avaliação |
| -------- | --------- |
| Latência | Boa para usuários próximos de cada região; escritas entre regiões têm latência maior. |
| Disponibilidade | Maior, mas só se o **failover for testado**. Failover nunca exercitado costuma falhar. |
| Custo | Alto: infraestrutura duplicada, replicação e tráfego entre regiões. |
| Complexidade | A mais alta: consistência de dados, conflitos de escrita no ativo-ativo, configuração e segredos replicados. |
| Operação | Exige runbooks, testes de DR periódicos e observabilidade nas duas regiões. |

:::warning Atenção
Em replicação assíncrona há perda de dados no failover (RPO maior que zero). E depender de um serviço que só existe numa região (plano de controle) pode anular a vantagem: valide as dependências.
:::

## Dicas e armadilhas

- Defina RTO e RPO por sistema; nem tudo precisa de ativo-ativo.
- Automatize a infraestrutura com IaC para recriar ambientes de forma idêntica.
- Teste failover e *failback* de verdade, com frequência.
- Cuide de dados regulados: replicar para outra região pode violar regras de residência.
- Mantenha cotas e capacidade reservadas na região de recuperação.

## Referências

- [Disaster Recovery of Workloads on AWS: opções de DR](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html)
- [REL13-BP02: estratégias de recuperação definidas](https://docs.aws.amazon.com/wellarchitected/latest/framework/rel_planning_for_recovery_disaster_recovery.html)
- [AWS Architecture Blog: DR na AWS, parte III (pilot light e warm standby)](https://aws.amazon.com/blogs/architecture/disaster-recovery-dr-architecture-on-aws-part-iii-pilot-light-and-warm-standby)
