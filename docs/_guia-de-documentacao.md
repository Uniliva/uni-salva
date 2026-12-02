# Guia de uso do modelo (não publicado)

Como escrever uma nota nova ou padronizar uma antiga usando `docs/_template.md`.

## Passo a passo

1. Copie `docs/_template.md` para a pasta temática certa, com nome em minúsculas e hífens (`03-proxy-reverso.md`). O prefixo numérico define a ordem.
2. Preencha o frontmatter (`title`, `description` e `sidebar_position` são obrigatórios).
3. Mantenha as seções na ordem: Resumo, Quando usar, Pré-requisitos, Conceitos-chave, Como fazer, Comandos úteis, Dicas e armadilhas, Referências. Apague as que não se aplicam, mas não troque os nomes nem a ordem.
4. Rode `npm run build` para checar links quebrados.

## Convenções

**Títulos**
- Sem `# H1` no corpo; o `title` do frontmatter já é o H1.
- `##` para seções fixas, `###` para passos ou subtópicos. Não passe de `###`.
- Sentence case ("Criando um cluster", não "Criando Um Cluster"), sem numeração manual nos títulos de seção.

**Blocos de código** (a parte mais importante para descrever código)
- Sempre com a linguagem: `shell`, `yaml`, `java`, `json`, `text`, `mermaid`. Não use `shellscript` nem bloco sem linguagem.
- Antes do bloco: 1 frase com **o que** ele faz e **por quê**.
- Dentro do bloco: comentários em português explicando a intenção, não repetindo o óbvio. Comentário na linha anterior, ou no fim da linha para valores.
- Use `title="arquivo.ext"` quando o bloco é um arquivo, e `title="descrição"` para scripts.
- Placeholders sempre `<entre-angulares>`; nunca valores reais (senhas, tokens, IPs privados).
- Depois do bloco, quando houver resultado relevante: "Saída esperada:" e um bloco `text`.
- Blocos longos: mostre só o trecho que importa e indique cortes com `# ...`.
- Comando em texto corrido usa crase: `kubectl get pods`.

**Avisos (admonitions)**
- `:::info` resumo, `:::tip` dica, `:::warning` perigo ou erro comum, `:::danger` perda de dados. Um aviso por ideia.

**Imagens e links**
- Imagens em `assets/` ao lado da nota, com texto alternativo descritivo.
- Links entre notas sempre relativos (`./outra-nota.md`), porque `onBrokenLinks: 'throw'` derruba o build.

**Cuidado com MDX** (o Docusaurus lê `.md` como MDX e o build quebra)
- Não use link automático `<http://...>`; escreva `[texto](http://...)`.
- Fora de blocos de código e crases, não use `<` nem `{` soltos (ex.: `<pasta>`); coloque entre crases.

**Tom**
- Português informal e direto, na 1ª pessoa quando for experiência pessoal. Termos técnicos em inglês ficam em *itálico* na primeira vez, com tradução.
