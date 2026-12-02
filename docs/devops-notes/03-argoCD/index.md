---
title: "ArgoCD"
description: "Instalar o ArgoCD no Kubernetes, acessar a interface e a CLI e registrar uma aplicação (GitOps)."
sidebar_position: 1
tags: [argocd, kubernetes, gitops, cicd]
updated: 2026-12-02
---

:::info Resumo
**ArgoCD** é uma ferramenta de entrega contínua (*continuous delivery*) para Kubernetes. Ele roda dentro do cluster, observa um repositório Git com os manifestos e mantém o cluster igual ao que está no Git (GitOps).
:::

## Quando usar

- Fazer o *deploy* de aplicações no Kubernetes a partir de manifestos versionados no Git.
- Separar o CI (build e testes) do CD (entrega).

## Pré-requisitos

- Um cluster Kubernetes (ex.: [Kind](../01-kubernetes/kind.md) ou Minikube) e `kubectl` configurado.
- Um repositório Git com os manifestos da aplicação.

## Conceitos-chave

- **Pipeline separada para o CD**: estamos acostumados com o formato do Jenkins, onde um fluxo único cuida de CI e CD. No ArgoCD a entrega tem pipeline própria; o CI fica em outra ferramenta.
- **Roda no cluster**: o ArgoCD é praticamente uma extensão do Kubernetes e usa a maior parte das ferramentas dele. Vantagens:
  - Visibilidade do processo, coisa que o Jenkins não tem por ser um processo externo.
  - Interface gráfica que mostra o processo em tempo real.
- **Application**: recurso do ArgoCD que liga uma origem (repositório e pasta) a um destino (cluster e *namespace*).

![Diagrama do Argo CD: o repositório Git é a fonte da verdade e o Argo CD sincroniza o cluster Kubernetes](assets/10MpcMgFb4hkcqXtflGSYNQ.png)

```mermaid
flowchart LR
    Dev[Dev] -- push --> Git[(Repositório Git)]
    Git -- observa --> Argo[ArgoCD no cluster]
    Argo -- sincroniza --> K8s[Recursos do cluster]
```

## Como fazer

### 1. Instalar no cluster

Cria o *namespace* `argocd` e aplica o manifesto oficial de instalação.

```shell title="instalar o ArgoCD"
kubectl create namespace argocd
kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
```

```shell title="remover o ArgoCD"
kubectl delete -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
```

### 2. Acessar externamente

Há duas formas. A primeira troca o tipo do serviço para `LoadBalancer`; a segunda só abre uma porta local.

```shell title="opção 1: LoadBalancer"
kubectl patch svc argocd-server -n argocd -p '{"spec": {"type": "LoadBalancer"}}'

# No Minikube, abre o serviço no navegador
minikube service argocd-server -n argocd
```

```shell title="opção 2: port-forward (https://localhost:8080)"
kubectl port-forward svc/argocd-server -n argocd 8080:443
```

### 3. Login pela interface

O usuário padrão é `admin`. A senha inicial fica em um *secret*:

```shell title="pegar a senha inicial"
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}" | base64 -d; echo
```

### 4. Login pela CLI

Instale a CLI ([instalação](https://argo-cd.readthedocs.io/en/stable/cli_installation/)). A senha é a mesma do passo anterior.

```shell title="login e troca de senha"
# <ARGOCD_SERVER> é o IP:porta exposto (ex.: 192.168.49.2:30634 no Minikube)
argocd login <ARGOCD_SERVER>

# Com port-forward e certificado autoassinado, use --insecure (confirmar)
argocd login localhost:8080 --insecure

# Troca a senha do admin (defina a sua; não guarde em notas)
argocd account update-password
```

### 5. Registrar o cluster de destino

Informa ao ArgoCD em qual cluster ele pode fazer deploy.

```shell title="registrar um cluster"
# Lista os contextos válidos
kubectl config get-contexts -o name

# Registra um contexto como destino de deploy
argocd cluster add <contexto>
argocd cluster add minikube
```

### 6. Criar a aplicação

O `Application` diz **de onde** ler os manifestos (repo Git) e **para onde** aplicar (cluster e *namespace*). A imagem abaixo mostra um exemplo e logo depois o mesmo em YAML.

![Exemplo de manifesto Application do ArgoCD: origem no Git em vermelho e destino no Kubernetes em azul](assets/image-20220814214048656.png)

```yaml title="application.yaml"
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: myapp-argo-application
  namespace: argocd
spec:
  project: default
  source:                                  # origem: o repositório Git
    repoURL: https://gitlab.com/<usuario>/<repo-de-manifestos>.git
    targetRevision: HEAD
    path: dev                              # pasta com os manifestos
  destination:                             # destino: o cluster
    server: https://kubernetes.default.svc # o próprio cluster onde o ArgoCD roda
    namespace: myapp
  syncPolicy:
    syncOptions:
      - CreateNamespace=true               # cria o namespace se não existir
    automated:
      selfHeal: true                       # desfaz mudanças feitas direto no cluster
      prune: true                          # remove do cluster o que saiu do Git
```

```shell title="aplicar a Application"
kubectl apply -f application.yaml
```

## Dicas e armadilhas

:::warning Senha
A senha do `admin` é de uso pessoal: defina a sua com `argocd account update-password` e não a registre em repositório ou nota.
:::

- Com `prune: true`, o que for apagado do Git é apagado do cluster.
- O `v1alpha1` é a versão da API do recurso `Application`, e ainda é a usada na documentação atual (*confirmar* se mudar).

## Referências

- [ArgoCD Tutorial for Beginners (YouTube)](https://www.youtube.com/watch?v=MeU5_k9ssrs)
- [Documentação do ArgoCD](https://argo-cd.readthedocs.io/en/stable/getting_started/)
