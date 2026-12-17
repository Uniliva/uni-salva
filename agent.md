# agent.md

## O que é este projeto

**Uniii docs** (`uni-salva`) é o caderno de estudos pessoal do Uni, publicado como um site [Docusaurus](https://docusaurus.io) 3 em <https://docs.uniii.com.br>. O conteúdo são anotações técnicas, em **português (pt-BR)**, sobre coisas que ele estudou: comandos, conceitos, receitas de configuração e exemplos.

O tom é informal e prático (anotações "do dia a dia", com alguns erros de português assumidos pelo autor). Não é documentação oficial de nada.

## Estrutura

```
docs/                     # TODO o conteúdo (Markdown/MDX)
  developer-notes/        # Linux, servidores (Jetty, Nginx), Gradle, Java, gRPC, Jackson,
                          # mensageria (RabbitMQ, Kafka), Datamesh, Redis, Docker, Kubernetes básico, Git
  devops-notes/           # Kubernetes (com exemplos YAML em workspace/ e kind-workspace/),
                          # Istio, ArgoCD, Grafana, Prometheus (docker-compose em treinando/)
  cloud-notes/            # AWS (ainda quase vazio)
  arch-notes/              # SOLID, clean code, boas práticas, arquitetura hexagonal, system design e multi-tenant
  ai-notes/               # IA em trilha de estudo, em grupos (fundamentos, contexto e prompts, conhecimento externo, agentes e integrações)
src/                      # css, pages e theme do site
static/                   # imagens do site, CNAME, slides (.pptx do Kafka)
docusaurus.config.ts      # configuração do site (navbar, tema, Mermaid habilitado)
sidebars.ts               # 3 sidebars autogeradas, uma por pasta de docs/
.github/workflows/        # deploy.yml: build e publicação no GitHub Pages ao dar push na main
```

Cada pasta de `docs/` vira uma aba no navbar: Developer Notes, Cloud Notes, DevOps Notes, AI Notes e Arch Notes. A sidebar é **autogerada a partir das pastas**, então a organização em disco é a organização do site.

Convenções observadas:
- Pastas e arquivos com prefixo numérico (`01-linux`, `02-servidores-de-aplicacoes`) para ordenar; a numeração nem sempre é consistente.
- `_category_.json` define rótulo, posição e link da categoria. `index.md` (ou `_index.md`) é a página de entrada, com frontmatter `sidebar_position` e `title`.
- Imagens ficam em `assets/` ou `_resources/` ao lado da nota que as usa.
- Diagramas podem usar Mermaid (blocos ` ```mermaid `).

## Como trabalhar aqui

- Escreva em **português**, mantendo o estilo direto das notas existentes.
- Coloque notas novas na pasta temática certa dentro de `docs/`; crie uma nova subpasta numerada só se não houver tema equivalente. Siga o padrão de nome vizinho.
- Notas novas precisam de título claro (`# ...` ou `title:` no frontmatter). Use blocos de código com a linguagem indicada.
- Ao mover ou renomear arquivos, cuide dos links e das imagens relativas: `onBrokenLinks` está como `'throw'`, e links quebrados **quebram o build**.
- Não edite o conteúdo existente além do pedido; as notas são o texto original do autor.
- Não mexa em `node_modules/`, `build/` ou `.docusaurus/` (gerados, ignorados no git).
- Para validar: `npm install`, depois `npm start` (dev) ou `npm run build` (checa links). O README cita `yarn start`, mas o repositório usa `package-lock.json` (npm).
- Deploy é automático via GitHub Actions ao fazer push na `main`; o workflow usa o secret `GH_PAT` e não deve ser alterado sem pedido.
- O objetivo principal é crescer como base de consulta pessoal, e não como material para terceiros.
- `cloud-notes` (AWS) está em construção; `04-grafana` tem só um esboço.
- Arquivos `6666*.md` estão no `.gitignore`, provavelmente rascunhos locais que não devem ser publicados.
- O `editUrl` do Docusaurus ainda aponta para o template padrão, não para este repositório.
- Não li o conteúdo de cada nota, apenas a estrutura e os arquivos de configuração.
