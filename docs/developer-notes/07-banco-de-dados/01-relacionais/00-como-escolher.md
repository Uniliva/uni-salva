---
title: "Como escolher um banco relacional"
description: "Guia de decisão entre MySQL, PostgreSQL, Aurora (MySQL e PostgreSQL), Oracle, RDS comum e SQL Server: perguntas, critérios e pesos, matriz, árvore de decisão, cenários resolvidos, ADR e erros comuns."
sidebar_position: 0
tags: [banco-de-dados, sql, mysql, postgresql, aurora, oracle, rds, decisao]
created: 2026-12-05
updated: 2026-12-05
---

:::info Resumo
**Regra de ouro:** dentro do mundo relacional, a escolha raramente é sobre "qual é o melhor" e quase sempre sobre **quatro coisas: o que o seu legado exige, o que o seu time sabe operar, onde você roda (e quanto aceita ficar preso) e se você precisa de algum recurso específico** (JSONB, PostGIS, pgvector, PL/SQL). Sem restrição nenhuma, **PostgreSQL** é o padrão seguro para projeto novo. Com a AWS como casa e pouca gente para operar, **RDS** é o meio-termo honesto e **Aurora** é o upgrade quando HA e leitura escalável pesam mais que custo e portabilidade. **MySQL** vence pela simplicidade e pelo ecossistema web. **Oracle** quase nunca é escolha de projeto novo: é consequência de legado, ERP ou exigência regulatória. A comparação entre relacional e NoSQL está na [visão geral](../00-visao-geral-e-comparacao.md); aqui assumimos que você já decidiu por relacional.
:::

## O cenário

Para a página não ficar abstrata, vamos acompanhar uma equipe fictícia do começo ao fim.

**A Mercadinho Digital** é uma empresa de médio porte que vende produtos de supermercado por aplicativo e por site, com entrega no mesmo dia. A situação:

- **Time:** 9 pessoas de engenharia, 2 delas com experiência real de banco; ninguém é DBA em tempo integral.
- **Stack:** Java e Node.js, tudo em containers na AWS.
- **Produto novo:** pedidos, estoque por loja, entregadores e um catálogo com atributos variáveis (cada categoria tem campos diferentes).
- **Legado:** o ERP financeiro da empresa roda em **Oracle** num datacenter próprio, e a nota fiscal sai dele. O novo produto precisa conversar com ele.
- **Pressões:** picos fortes às sextas e em datas promocionais; relatórios gerenciais diários que hoje deixam o banco lento; dados de clientes sob a LGPD; orçamento apertado e medo de "ficar refém" de fornecedor.
- **Ideia em estudo:** busca por similaridade de produtos ("quem comprou isso também levou aquilo") e rotas de entrega com geolocalização.

Vamos usar a Mercadinho como régua em cada seção. No final, você vê a decisão deles e como registrar a sua.

## Antes de olhar tecnologia: as perguntas

Resista à tentação de abrir uma tabela comparativa agora. Responda estas perguntas primeiro, por escrito, com o time.

### Padrão de acesso: leitura vs escrita

- **Por que importa:** bancos relacionais fazem bem OLTP (muitas transações curtas), mas o perfil muda o que você precisa: aplicação que lê muito pede réplicas de leitura; escrita pesada pede atenção a disco, *commit* e contenção.
- **Como muda a escolha:** leitura intensa e simples favorece MySQL (e Aurora MySQL); escrita com consultas variadas e complexas favorece PostgreSQL. Se você precisa **escalar leitura sem operar réplicas**, Aurora entra na conversa.
- **Mercadinho:** o app lê o catálogo o tempo todo e grava pedidos em rajada. Leitura domina, mas a escrita de pedido não pode falhar.

### Formato dos dados

- **Por que importa:** dado semi-estruturado (atributos que variam por produto), geografia, texto e vetores pedem recursos específicos. Todos os relacionais têm JSON, mas a profundidade muda.
- **Como muda a escolha:** JSONB indexado (GIN), PostGIS e pgvector são argumentos fortes para PostgreSQL. Se o dado é tabular e certinho, essa pergunta praticamente não pesa.
- **Mercadinho:** catálogo com atributos variáveis, rotas (geo) e a ideia de similaridade (vetores). Três pontos para o PostgreSQL.

### Consistência e transações

- **Por que importa:** estoque, pagamento e saldo não podem ser "eventualmente corretos". Todo relacional da página é ACID, mas as **réplicas** podem estar atrasadas e isso morde quem lê da réplica logo após gravar.
- **Como muda a escolha:** se o domínio exige integridade rígida (constraints, transações longas, níveis de isolamento bem entendidos), qualquer um serve; o diferencial passa a ser a maturidade do seu time com o comportamento de cada um.
- **Mercadinho:** reserva de estoque é o ponto crítico. Precisa de transação e de lock bem controlado.

### Volume e crescimento

- **Por que importa:** o teto de uma instância única é alto, mas existe. Crescimento previsível cabe em qualquer um; crescimento incerto valoriza armazenamento que cresce sozinho.
- **Como muda a escolha:** armazenamento que expande sem operação é um ponto de Aurora. Para volumes que passam de uma instância, olhe particionamento (PostgreSQL e MySQL têm) e, no extremo, rediscuta a arquitetura em vez de buscar um banco milagroso.
- **Mercadinho:** centenas de GB nos primeiros anos, sem previsão de terabytes. Não é o fator decisivo.

### Latência

- **Por que importa:** latência de p99 (o "pior caso comum") depende mais de índice, modelagem e rede do que da marca do banco.
- **Como muda a escolha:** quase nunca decide sozinha entre estes bancos. Decide **onde** colocar o banco: na mesma região e zona da aplicação.

### Disponibilidade e multi-região

- **Por que importa:** quanto custa uma hora fora do ar? E uma queda de região inteira? Disponibilidade é o critério que mais encarece a conta.
- **Como muda a escolha:** HA em uma região resolve-se com RDS Multi-AZ ou Aurora. Multi-região ativa-ativa com escrita em vários lugares não é terreno fácil para nenhum deles; Aurora Global Database e réplicas entre regiões cobrem o caso de recuperação de desastre com escrita em uma região só.
- **Mercadinho:** operação em uma região, falha de AZ precisa ser absorvida sozinha. Multi-região: só DR.

### Consulta ad hoc e analytics

- **Por que importa:** relatório pesado no mesmo banco do pedido derruba o OLTP. É a causa número um de "o app ficou lento às 9h".
- **Como muda a escolha:** com réplica dedicada para relatório você segura muita coisa. Quando o relatório vira o centro do negócio, o certo é um destino analítico à parte (data warehouse), não um banco relacional maior.
- **Mercadinho:** relatórios diários hoje atrapalham a operação. Réplica de leitura exclusiva para BI resolve o curto prazo.

### Custo e orçamento

- **Por que importa:** o custo total não é só a licença. Inclui instâncias, armazenamento, I/O, tráfego, backup, suporte, e as horas de gente para operar.
- **Como muda a escolha:** código aberto self-hosted parece grátis até você somar a operação. Gerenciado cobra mais pela infraestrutura e economiza gente. Oracle soma licença, que domina a conta.
- **Mercadinho:** orçamento apertado, time pequeno. Gente é o recurso mais caro.

### Operação e skills do time

- **Por que importa:** o banco será operado em incidente, de madrugada, por quem estiver de plantão. Ferramenta conhecida vence ferramenta superior que ninguém domina.
- **Como muda a escolha:** time vindo de MySQL migra com pouca fricção para Aurora MySQL; time de Postgres idem. Contratar DBA Oracle é caro e escasso.
- **Mercadinho:** o time conhece um pouco de PostgreSQL e MySQL, nada de Oracle (o ERP é de outro time).

### Lock-in

- **Por que importa:** sair de um fornecedor custa. Ele aparece em extensões proprietárias, dialeto SQL, ferramentas de backup e arquitetura em volta.
- **Como muda a escolha:** PostgreSQL e MySQL puros rodam em qualquer lugar. Aurora prende à AWS (o protocolo é compatível, a infraestrutura não). Oracle prende ao fornecedor e ao dialeto (PL/SQL).
- **Mercadinho:** o medo de ficar refém é declarado. Já aceitaram a AWS, mas querem poder sair do banco.

### Compliance e residência de dados

- **Por que importa:** LGPD, regras setoriais (financeiro, saúde) e contratos podem exigir criptografia, auditoria, região específica e retenção.
- **Como muda a escolha:** todos os bancos desta página criptografam em repouso e em trânsito e têm auditoria, cada um do seu jeito. Oracle tem um pacote de segurança e auditoria muito completo (alguns recursos em opções pagas). Em serviço gerenciado, confirme **em quais regiões** o serviço existe e o que a certificação do provedor cobre.
- **Mercadinho:** dados de clientes brasileiros; região de São Paulo na AWS atende, e criptografia com chaves gerenciadas é requisito.

## Critérios e pesos

Esta é a tabela que a equipe preenche **antes** de olhar a matriz. Pesos de 1 (pouco importa) a 5 (decisivo). Quem decide os pesos é o negócio junto com a engenharia, não o entusiasta da tecnologia.

| Critério | O que está em jogo | Peso de exemplo (Mercadinho) | Seu peso |
| --- | --- | --- | --- |
| Licença e custo total | Licença, instância, I/O, gente | 4 | |
| Ecossistema e extensões | JSONB, PostGIS, pgvector, drivers, ferramentas | 4 | |
| Replicação e leitura escalável | Réplicas, atraso, quantidade | 3 | |
| HA e failover gerenciado | Tempo de recuperação, automação | 4 | |
| Performance OLTP | Escrita e leitura transacional | 4 | |
| Performance de relatórios | Consultas pesadas e analíticas | 2 | |
| Compatibilidade com legado | ERP, PL/SQL, drivers, integração | 3 | |
| Skills do time | Quem opera, quem contrata | 5 | |
| Migração futura | Facilidade de entrar e de sair | 3 | |
| Lock-in de cloud | Dependência de provedor | 3 | |
| Requisitos regulatórios | Auditoria, criptografia, região, certificações | 4 | |

:::tip Dica de oficina
Limite a uns três critérios com peso 5. Se tudo é decisivo, nada é, e a tabela vira ruído. O exercício útil é a **discussão** sobre os pesos, não a conta.
:::

## Matriz de decisão

Notas qualitativas por critério. São tendências gerais, não veredito: **versão, configuração, edição e carga mudam o resultado**, então valide no seu cenário (veja a seção de prova de conceito mais abaixo). "RDS comum" significa o serviço gerenciado da AWS rodando MySQL, PostgreSQL ou Oracle em instâncias tradicionais, sem a camada de armazenamento do Aurora. SQL Server aparece só na linha final, como menção.

| Critério | MySQL | PostgreSQL | RDS comum (MySQL ou PG) | Aurora (MySQL ou PG) | Oracle |
| --- | --- | --- | --- | --- | --- |
| Licença e custo total | Forte (aberto; edições pagas existem) | Forte (licença permissiva) | Médio (paga a conveniência) | Médio a Fraco (conta cresce com I/O e réplicas) | Fraco (licença domina a conta) |
| Ecossistema e extensões | Médio | Forte (JSONB, PostGIS, pgvector, muitas extensões) | Médio a Forte (depende do motor e da lista de extensões suportadas) | Médio a Forte (lista de extensões do Aurora PG; confira a sua) | Forte em recursos nativos, Fraco em abertura |
| Replicação e leitura escalável | Forte (réplicas maduras) | Forte (replicação física e lógica) | Médio (poucas réplicas, atraso por replicação tradicional) | Forte (muitas réplicas sobre o mesmo armazenamento) | Forte (Data Guard, RAC), com custo |
| HA e failover gerenciado | Médio (você monta) | Médio (você monta, com Patroni ou similar) | Forte (Multi-AZ) | Forte (failover para réplica, armazenamento replicado) | Forte (RAC e Data Guard), com custo e complexidade |
| Performance OLTP | Forte | Forte | Forte | Forte (promessa de ganho sobre o motor comum: valide) | Forte |
| Performance de relatórios | Médio | Forte (planejador e SQL analítico mais ricos) | Médio a Forte | Médio a Forte (réplicas dedicadas ajudam) | Forte (paralelismo, particionamento; algumas opções pagas) |
| Compatibilidade com legado | Médio | Médio | Médio | Médio | Forte (é o legado) |
| Skills do time | Forte (mercado enorme) | Forte (mercado enorme e crescente) | Forte (mesmos skills do motor) | Forte se já conhece MySQL ou PG, mais conceitos de AWS | Fraco (escasso e caro) |
| Migração futura | Forte (portátil) | Forte (portátil) | Forte (sai com dump ou replicação) | Médio (sair do Aurora dá trabalho extra) | Fraco (PL/SQL, tipos e recursos próprios) |
| Lock-in de cloud | Forte (roda em qualquer lugar) | Forte (roda em qualquer lugar) | Médio (preso ao serviço, mas o motor é padrão) | Fraco (preso à AWS) | Médio (preso ao fornecedor, não necessariamente à nuvem) |
| Requisitos regulatórios | Médio | Médio a Forte | Forte (certificações do provedor) | Forte (certificações do provedor) | Forte (auditoria e segurança nativas, parte em opções pagas) |

:::note Sobre o SQL Server
**SQL Server** (Microsoft) é a opção natural quando o legado e o time são .NET e Windows, e existe como RDS. Tem licença comercial por edição, Always On para HA e ótimo ferramental, mas fica fora desta comparação por ser o terceiro "comercial" e raramente a escolha de um projeto novo fora do ecossistema Microsoft. Se o seu ERP é nele, trate-o como o Oracle da Mercadinho: legado manda.
:::

### Licença e custo total: o que olhar de verdade

- **MySQL:** a edição comunitária é gratuita; há edições comerciais com recursos extras. Leia a licença da versão que usar.
- **PostgreSQL:** licença permissiva, sem edição "enterprise" do projeto oficial. Distribuições comerciais de terceiros existem.
- **RDS comum:** você paga instância, armazenamento, backup e tráfego. A conta é previsível.
- **Aurora:** além de instância, há cobrança por I/O (no modo padrão) ou instância mais cara com I/O incluído (modo I/O-Optimized); o armazenamento e as réplicas somam. **Não invente preço: use a [calculadora da AWS](https://calculator.aws/) com a sua carga.**
- **Oracle:** licença por núcleo ou por usuário, edições (Standard e Enterprise) e opções pagas por recurso. Em nuvem pode ser *License Included* ou *BYOL* (traga a sua licença). Consulte o contrato e as regras do fornecedor; é o terreno mais fácil de errar.

### Ecossistema: onde as extensões decidem

- **JSONB:** PostgreSQL guarda JSON em formato binário e indexa por dentro (GIN). MySQL e Oracle também têm JSON, mas o conjunto de operadores e índices é o ponto em que o PostgreSQL costuma ser mais folgado.
- **PostGIS:** extensão geoespacial de referência, do PostgreSQL. Oracle tem Spatial (parte paga em algumas edições). MySQL tem funções espaciais mais básicas.
- **pgvector:** busca por similaridade de vetores no PostgreSQL, bom para embeddings de IA em escala moderada. Aurora e RDS PostgreSQL oferecem a extensão. Outros motores têm caminhos próprios e evoluem rápido; verifique o suporte na **versão** que você pretende usar.
- **Regra:** extensão é lock-in suave. Vale a pena, mas registre no ADR que você depende dela.

## Árvore de decisão

Percorra de cima para baixo. É um atalho para abrir a conversa, não a sentença.

```mermaid
flowchart TD
    A[Preciso de um banco relacional] --> B{Legado ou ERP exige<br/>Oracle ou SQL Server?}
    B -- Sim --> C{Projeto novo é<br/>parte do mesmo sistema?}
    C -- Sim --> OR[Oracle ou SQL Server<br/>legado manda]
    C -- Não --> D[Isole o legado com integração<br/>e escolha livremente]
    B -- Não --> D
    D --> E{Precisa de JSONB forte,<br/>PostGIS, pgvector ou SQL avançado?}
    E -- Sim --> F{Roda na AWS e quer<br/>menos operação?}
    F -- Sim --> G{HA, muitas réplicas e<br/>crescimento de disco justificam o custo?}
    G -- Sim --> AP[Aurora PostgreSQL]
    G -- Não --> RP[RDS PostgreSQL]
    F -- Não --> PG[PostgreSQL<br/>self-hosted ou outra nuvem]
    E -- Não --> H{Time e ecossistema<br/>vêm de MySQL?}
    H -- Sim --> I{Roda na AWS e quer<br/>menos operação?}
    I -- Sim --> J{HA e leitura escalável<br/>justificam o custo?}
    J -- Sim --> AM[Aurora MySQL]
    J -- Não --> RM[RDS MySQL]
    I -- Não --> MY[MySQL self-hosted]
    H -- Não --> PG2[PostgreSQL<br/>padrão seguro]

    style OR fill:#c8e6c9
    style AP fill:#c8e6c9
    style RP fill:#c8e6c9
    style PG fill:#c8e6c9
    style AM fill:#c8e6c9
    style RM fill:#c8e6c9
    style MY fill:#c8e6c9
    style PG2 fill:#c8e6c9
```

## Cenários típicos resolvidos

### E-commerce com picos (a Mercadinho)

- **Escolha recomendada:** **RDS PostgreSQL** Multi-AZ, com uma réplica de leitura dedicada a relatórios.
- **Alternativa:** **Aurora PostgreSQL**, se os picos exigirem várias réplicas e o armazenamento crescer rápido.
- **Por quê:** o catálogo com atributos variáveis pede JSONB; rotas pedem PostGIS; a ideia de similaridade pede pgvector. O time conhece Postgres e o medo de lock-in pesa. RDS entrega HA sem operação e permite subir para Aurora depois, porque o dialeto é o mesmo. O ERP Oracle fica isolado, integrado por eventos ou por uma camada de integração, sem contaminar o banco novo.

### Fintech com ledger

- **Escolha recomendada:** **PostgreSQL** (gerenciado, Multi-AZ), com transações em isolamento forte e *constraints* para impedir estado impossível.
- **Alternativa:** **Aurora PostgreSQL** quando o RPO e o tempo de failover pesarem mais que o custo.
- **Por quê:** ledger vive de integridade, e o PostgreSQL oferece constraints ricas, transações previsíveis e bons mecanismos de auditoria (tabelas de histórico, *triggers*, logs). Se houver exigência regulatória de um fornecedor específico ou o core bancário já for Oracle, o legado manda.

### Sistema interno, ERP e integração com legado

- **Escolha recomendada:** **o banco do legado**, normalmente Oracle ou SQL Server.
- **Alternativa:** PostgreSQL para o que for novo e isolado, com integração por API ou eventos.
- **Por quê:** migrar um ERP é projeto de anos e risco alto. Se o fornecedor do ERP só suporta Oracle, não há discussão. O que se negocia é **parar de espalhar** Oracle para sistemas novos.

### Aplicação web clássica e CMS

- **Escolha recomendada:** **MySQL** (ou RDS MySQL).
- **Alternativa:** **PostgreSQL**, se o framework suportar bem.
- **Por quê:** muitos CMS e frameworks nasceram em cima de MySQL, a hospedagem é trivial e o time quase sempre já conhece. Não há motivo técnico para brigar com a corrente.

### SaaS multi-tenant em crescimento

- **Escolha recomendada:** **PostgreSQL** (RDS ou Aurora), com esquema ou coluna de tenant e *row level security* quando o isolamento importar.
- **Alternativa:** **Aurora**, se o número de réplicas e a manutenção de armazenamento virarem dor.
- **Por quê:** recursos de isolamento por linha, JSONB para configurações por cliente e extensões compensam. Comece simples (um banco, uma coluna de tenant) e só fatie quando houver dor medida.

### Relatórios pesados sobre dados operacionais

- **Escolha recomendada:** **réplica de leitura dedicada** do mesmo banco, num primeiro momento.
- **Alternativa:** **data warehouse separado** quando o relatório virar o negócio.
- **Por quê:** relatório e OLTP competem por memória e I/O. A réplica protege o OLTP; um destino analítico dedicado evita forçar o relacional a ser o que ele não é.

## Como conduzir a decisão em equipe

### ADR curto (registro de decisão)

Uma página, escrita antes de provisionar qualquer coisa, guardada junto do código. O objetivo é que, daqui a dois anos, alguém entenda **por que** vocês escolheram.

```markdown title="adr-0007-banco-relacional.md"
# ADR 0007: banco relacional do pedido e estoque

- Status: proposta | aceita | substituída por ADR <número>
- Data: <data>
- Participantes: <nomes>

## Contexto
O que estamos construindo, restrições, legado, time, prazo e orçamento.

## Decisão
Vamos usar <banco e modo de operação>, na versão <versão>.

## Critérios e pesos
Tabela preenchida pela equipe (anexar).

## Alternativas consideradas
- <opção A>: por que não.
- <opção B>: por que não.

## Consequências
- Positivas: ...
- Negativas e riscos: ...
- Extensões ou recursos proprietários que passamos a usar: ...

## Plano de saída
Como migraríamos para outra opção, em quanto tempo e a que custo.

## Revisão
Revisitar em <data> ou se <gatilho> acontecer.
```

### Prova de conceito com critérios de sucesso

PoC sem critério de sucesso vira demonstração. Defina, **antes**, o que significa passar:

- **Funcional:** as consultas críticas rodam, as extensões necessárias estão disponíveis na versão escolhida, o driver da sua linguagem funciona.
- **Desempenho:** o p95 e o p99 das consultas principais ficam dentro da meta, com dados do tamanho esperado (não com 1.000 linhas).
- **Operação:** vocês conseguem restaurar um backup, promover uma réplica e simular um failover sem ajuda externa.
- **Custo:** a estimativa mensal, calculada com os números medidos, cabe no orçamento.

### Teste de carga

Use a carga real (ou um replay dela) e inclua o pior dia, não o dia médio. Meça o comportamento durante **failover**, durante um *vacuum* ou manutenção equivalente, e com a réplica atrasada. Ferramentas como `pgbench` e `sysbench` ajudam a começar, mas não substituem tráfego parecido com o seu.

```shell title="teste de carga básico com pgbench (PostgreSQL)"
# Cria as tabelas de teste com fator de escala <fator> (tamanho do dataset)
pgbench -i -s <fator> -h <host> -U <usuario> <banco>

# Roda 10 minutos com <clientes> conexões e <threads> threads, mostrando progresso a cada 10s
pgbench -c <clientes> -j <threads> -T 600 -P 10 -h <host> -U <usuario> <banco>
```

### Plano de saída

Antes de assinar, responda: **se precisarmos sair, como saímos?** Isso significa saber exportar (dump lógico, replicação lógica), quais recursos proprietários vocês usam, e quanto tempo de janela o negócio tolera. Plano de saída bom reduz o medo de lock-in e, ironicamente, deixa você mais livre para usar o serviço gerenciado.

### A decisão da Mercadinho

A equipe fechou assim: **RDS PostgreSQL Multi-AZ** com réplica para relatórios, ERP Oracle isolado por integração, JSONB para o catálogo, PostGIS para rotas e pgvector em experimento. Registraram no ADR que **migrar para Aurora PostgreSQL** é o próximo passo se as réplicas e o armazenamento passarem a doer, com gatilho mensurável (atraso de réplica e tempo de manutenção), e que a saída para fora da AWS é um dump lógico com replicação até a virada.

## Erros comuns de escolha

- **Escolher Aurora "porque é mais rápido"** sem medir. O ganho depende da carga e o custo de I/O pode surpreender. Meça antes.
- **Escolher Oracle para projeto novo** só porque "é o mais robusto". Você herda licença, dialeto e escassez de gente sem um requisito que justifique.
- **Ignorar o time:** o banco que ninguém sabe operar vira incidente. Se ninguém sabe PostgreSQL e todos sabem MySQL, isso pesa.
- **Usar extensão sem registrar:** PostGIS ou pgvector viram dependência silenciosa. Conste no ADR e confira se o serviço gerenciado a suporta na sua versão.
- **Rodar relatório pesado no primário**, e só descobrir quando o app trava.
- **Ler da réplica logo após gravar** e achar que o banco "perdeu" o dado: é atraso de replicação, não bug.
- **Confundir Multi-AZ com réplica de leitura:** Multi-AZ é para sobreviver a falha; réplica de leitura é para escalar leitura. São coisas diferentes.
- **Subestimar o custo de licença Oracle** (e a auditoria do fornecedor) em nuvem e em virtualização.
- **Achar que migrar depois é grátis.** Sair de PL/SQL ou de recursos proprietários é projeto, não script.
- **Decidir por moda ou por currículo** em vez de requisito.
- **Ignorar a versão:** suporte a extensão, recurso e prazo de fim de vida mudam por versão. Escolha a versão tanto quanto o produto.

## Checklist final

- [ ] Respondemos as perguntas de acesso, dados, consistência, volume, disponibilidade, custo, time, lock-in e compliance, por escrito.
- [ ] Preenchemos pesos e decidimos em grupo (no máximo uns três critérios com peso 5).
- [ ] Sabemos qual legado exige qual banco, e isolamos o que não precisa seguir o legado.
- [ ] Conferimos que as extensões necessárias existem **na versão e no serviço** escolhidos.
- [ ] Estimamos o custo total (instância, armazenamento, I/O, backup, tráfego e gente) com números medidos.
- [ ] Testamos failover, restauração de backup e réplica atrasada.
- [ ] Definimos onde roda relatório pesado.
- [ ] Verificamos região, criptografia, auditoria e retenção contra a LGPD e regras setoriais.
- [ ] Escrevemos o ADR com alternativas, riscos, plano de saída e gatilho de revisão.
- [ ] Alguém do time se compromete a ser dono da operação do banco.

## Mapa de links

Escolheu? Siga para o guia da opção (e depois para os tópicos avançados).

| Opção | Guia rápido | Tópicos avançados |
| --- | --- | --- |
| MySQL | [Guia rápido](./01-mysql/01-guia-rapido.md) | [Tópicos avançados](./01-mysql/02-topicos-avancados.md) |
| PostgreSQL | [Guia rápido](./02-postgresql/01-guia-rapido.md) | [Tópicos avançados](./02-postgresql/02-topicos-avancados.md) |
| Aurora (MySQL e PostgreSQL) | [Guia rápido](./03-aurora/01-guia-rapido.md) | [Tópicos avançados](./03-aurora/02-topicos-avancados.md) |
| Oracle | [Guia rápido](./04-oracle/01-guia-rapido.md) | [Tópicos avançados](./04-oracle/02-topicos-avancados.md) |

Ainda na dúvida entre relacional e NoSQL? Volte à [visão geral e comparação](../00-visao-geral-e-comparacao.md).

## Referências

- [Documentação do PostgreSQL](https://www.postgresql.org/docs/): extensões, replicação e licença.
- [Documentação do MySQL](https://dev.mysql.com/doc/): edições, replicação e InnoDB.
- [Amazon RDS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Welcome.html): Multi-AZ, réplicas de leitura e versões suportadas.
- [Amazon Aurora](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/CHAP_AuroraOverview.html): arquitetura, réplicas e extensões suportadas.
- [Calculadora de preços da AWS](https://calculator.aws/): simule custo com a sua carga.
- [Oracle Database: licenciamento](https://docs.oracle.com/en/database/oracle/oracle-database/): consulte a documentação de licenças da sua versão e o seu contrato.
- [pgvector](https://github.com/pgvector/pgvector) e [PostGIS](https://postgis.net/): extensões citadas na página.
- [ADR (Architecture Decision Records)](https://adr.github.io/): modelos e prática de registro de decisões.
