---
title: "Criando agentes e skills"
description: "Passo a passo para montar seu kit: agentes (papéis), skills (conhecimento) e AGENTS.md, tudo em Markdown."
sidebar_label: "🧩 Criando agentes e skills"
sidebar_position: 4
tags: [ia, agentes, skills, agents-md]
created: 2026-12-18
updated: 2026-12-18
---

:::info Resumo
Poucos **agentes** genéricos (o *papel*: como trabalhar) combinados com muitas **skills** pequenas (o *conhecimento*: o que saber) e um **AGENTS.md** por projeto (o *contexto*: o que vale aqui) cobrem qualquer mistura de linguagem, plataforma e lib. Tudo é Markdown puro, sem código, e serve para Claude Code, Codex, Copilot, Cursor e outros.
:::

## Quando usar

- Você repete as mesmas instruções ao assistente (linguagem, plataforma, lib interna).
- Quer que o time inteiro tenha o mesmo comportamento do agente.
- Quer trocar de ferramenta de IA sem refazer tudo.

## Pré-requisitos

- [Ferramentas e agentes](./01-ferramentas-e-agentes.md)
- [Skills](./03-skills.md) (o conceito) e [Rules](../05-harness-e-metodos/02-rules.md)

## Conceitos-chave

| Peça | Responde a | Arquivo | Exemplo |
| ---- | ---------- | ------- | ------- |
| Agente | Como trabalhar (o papel) | `agents/<nome>.md` | dev, qa |
| Skill | O que saber (o conhecimento) | `skills/<nome>/SKILL.md` | java, aws-eks, minha-lib-auth |
| AGENTS.md | O que vale neste projeto | `AGENTS.md` na raiz do repositório | "Java, EKS, usa minha-lib-auth" |

- `AGENTS.md` e `SKILL.md` são formatos abertos, lidos por vários assistentes.
- Agentes **não** têm formato único entre ferramentas, mas um Markdown com cabeçalho simples se adapta a qualquer uma.
- **Por que separar papel de conhecimento**: um agente por linguagem (dev-java, dev-go, dev-java-eks...) multiplica arquivos e repete instruções.

## Como fazer

### 1. Crie um agente

Um agente é um arquivo `.md` que define quem ele é, o que pode fazer e o que deve entregar. O assistente principal lê a `description` e decide quando delegar; ferramentas com subagentes rodam o agente em contexto próprio e devolvem só o resultado.

```markdown title="agents/qa.md"
---
name: qa
description: Use depois de uma implementação, para testar e achar bugs.
permissoes: ler, executar   # sem editar
---

Você é um analista de QA. Encontre problemas, não corrija.
1. Veja o que mudou (git diff) e rode os testes.
2. Teste casos de borda.
Ao terminar: bugs encontrados e veredito APROVADO ou REPROVADO.
```

- `description` diz **quando** usar o agente; é o campo mais importante.
- `permissoes` declara o que ele pode fazer. Cada ferramenta aplica do seu jeito (no Claude Code, pelo campo `tools`); sem permissão de editar, o qa não altera código.
- O corpo é o prompt de sistema. Numa ferramenta sem subagentes, vira um modo ou prompt reutilizável, ou é citado no `AGENTS.md`.

Um segundo agente, o que implementa, aponta para as skills em vez de repetir conhecimento:

```markdown title="agents/dev.md"
---
name: dev
description: Desenvolvedor backend. Use para implementar ou alterar código.
permissoes: ler, editar, executar
---

1. Leia o AGENTS.md do projeto para saber linguagem, plataforma e libs.
2. Use as skills relevantes (linguagem, plataforma, libs internas).
3. Faça a menor mudança que resolve o pedido.
4. Rode build e testes antes de terminar.
Ao terminar, liste os arquivos alterados e como testar.
```

### 2. Crie uma skill

Uma skill é uma pasta com um `SKILL.md` sobre **um** assunto. O assistente só a carrega quando é relevante, então dá para ter dezenas sem pesar no contexto.

```markdown title="skills/minha-lib-auth/SKILL.md"
---
name: minha-lib-auth
description: Use ao autenticar requisições em serviços que usam a minha-lib-auth.
---

- Java: `AuthClient.fromEnv()`; crie uma vez só, nunca por requisição.
- `TokenExpired` → renove o token; outros erros → 401.
```

- Uma skill por assunto: uma por linguagem, uma por plataforma, uma por lib.
- Elas se combinam sozinhas: a tarefa puxa as que precisa.
- Detalhes longos vão em arquivos extras na mesma pasta, lidos só quando necessário.

### 3. Crie o AGENTS.md do projeto

Fica na raiz de cada repositório e aponta o que vale ali. Ferramentas que leem outro nome (como o `CLAUDE.md`) podem apontar para ele com link simbólico ou importação.

```markdown title="AGENTS.md"
# Serviço de pedidos
- Linguagem: Java 21 (Maven)
- Plataforma: AWS EKS
- Libs internas: minha-lib-auth
```

### 4. Veja tudo junto

Pedido: "crie um endpoint de pedidos" num serviço Java no EKS com a `minha-lib-auth`.

```text title="estrutura do kit"
~/ai-kit/
├── agents/
│   ├── dev.md
│   └── qa.md
└── skills/
    ├── java/SKILL.md
    ├── go/SKILL.md
    ├── aws-eks/SKILL.md
    ├── aws-lambda/SKILL.md
    └── minha-lib-auth/SKILL.md
servico-pedidos/
└── AGENTS.md   # Java, EKS, minha-lib-auth
```

```mermaid
flowchart TD
    P[Pedido: criar endpoint de pedidos] --> A[Assistente principal]
    M[AGENTS.md do projeto] --> A
    A --> D[Agente dev: implementa]
    S[Skills sob demanda: java, aws-eks, minha-lib-auth] --> D
    D --> Q[Agente qa: só lê e executa]
    Q -->|reprovou| D
    Q --> R[Código mais relatório do qa]
```

O dev carrega só `java`, `aws-eks` e `minha-lib-auth`; Go e Lambda ficam de fora. Num projeto Go no Lambda, os mesmos agentes usam `go` e `aws-lambda`: só o `AGENTS.md` muda. Trocar de assistente não muda nenhum arquivo.

### 5. Guarde e compartilhe

| Uso | Como |
| --- | ---- |
| Só você, em todos os projetos | Repositório pessoal (ex.: `~/ai-kit/`) com `agents/` e `skills/`, ligado por link simbólico à pasta que cada ferramenta lê |
| Só um projeto | `agents/` e `skills/` no repositório, mais o `AGENTS.md` na raiz |
| Time inteiro | O mesmo `ai-kit` num repositório git compartilhado; cada pessoa clona e liga às suas ferramentas |

## Dicas e armadilhas

:::tip Dica
Comece com 2 ou 3 agentes e uma skill para cada coisa que você mais usa. Sempre que o assistente errar algo da sua lib ou plataforma, acrescente a correção na skill correspondente.
:::

- `description` vaga faz o agente ou a skill nunca ser acionado; diga **quando** usar.
- Skill que mistura vários assuntos carrega contexto à toa; divida.
- Dê ao agente só as permissões de que ele precisa (o qa não precisa editar).
- Nomes de campos como `permissoes` variam por ferramenta; **confirmar** na documentação da que você usa.

## Referências

- [AGENTS.md](https://agents.md)
- [Claude Code: subagentes e skills](https://code.claude.com/docs)
