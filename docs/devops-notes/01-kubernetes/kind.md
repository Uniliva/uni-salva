---
title: "Conheça o Kind"
description: "Criar e gerenciar clusters Kubernetes locais com o Kind (Kubernetes in Docker)."
sidebar_position: 2
tags: [kubernetes, kind, docker]
updated: 2026-12-02
---

:::info Resumo
O **Kind** (*Kubernetes IN Docker*) cria clusters Kubernetes usando containers Docker como nós. É leve e bom para testar manifestos e configurações. Alternativa ao Minikube, que está em [Conheça o Kubernetes](./conteudo.md).
:::

## Quando usar

- Testar manifestos YAML e Helm charts sem gastar com nuvem.
- Subir clusters descartáveis (inclusive com vários nós) em segundos.

## Pré-requisitos

- Docker em execução.
- `kubectl` instalado.

## Como fazer

### 1. Instalar o Kind

Baixa o binário e coloca no `PATH`. O link oficial está em [Quick start](https://kind.sigs.k8s.io/docs/user/quick-start/#installation).

```shell title="instalar o kind (Linux amd64)"
# v0.16.0 foi a versão que usei; veja a última no site e troque aqui
curl -Lo ./kind https://kind.sigs.k8s.io/dl/v0.16.0/kind-linux-amd64
chmod +x ./kind
sudo mv ./kind /usr/local/bin/kind
```

### 2. Criar e gerenciar clusters

```shell title="comandos básicos do kind"
# Cria um cluster (nome padrão: kind)
kind create cluster

# Cria com nome
kind create cluster --name uni-cluster

# Cria a partir de um arquivo de configuração (veja a próxima seção)
kind create cluster --config=config.yaml

# Lista os clusters
kind get clusters

# Apaga um cluster
kind delete cluster --name <nome>
```

### 3. Escolher o contexto do kubectl

Cada cluster vira um *contexto* em `~/.kube/config`. O do Kind se chama `kind-<nome-do-cluster>`.

```shell title="listar e trocar de contexto"
# Lista os contextos e clusters conhecidos
cat ~/.kube/config
kubectl config get-clusters
kubectl config get-contexts

# Usa um contexto
kubectl cluster-info --context <contexto>
kubectl config use-context <contexto>

# Kind como padrão
kubectl cluster-info --context kind-kind
kubectl config use-context kind-kind

# Minikube como padrão
kubectl cluster-info --context minikube

# Namespace padrão do contexto atual
kubectl config set-context --current --namespace=<namespace>
```

### 4. Criar o cluster via arquivo

O arquivo de configuração do Kind descreve nós, portas e rede. Documentação: [kind – Configuration](https://kind.sigs.k8s.io/docs/user/configuration/). O arquivo que uso está em `kind-workspace/k8s/config.yml`:

```yaml title="config.yml"
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
name: uni-cluster
networking:
  apiServerAddress: "127.0.0.1"
  apiServerPort: 6443
  podSubnet: "10.244.0.0/16"
  serviceSubnet: "10.96.0.0/12"
nodes:
- role: control-plane
  kubeadmConfigPatches:
  - |
    kind: InitConfiguration
    nodeRegistration:
      kubeletExtraArgs:
        node-labels: "ingress-ready=true"
  extraPortMappings:        # <porta-container> do nó -> <porta-host> da sua máquina
  - containerPort: 8095
    hostPort: 30100
    protocol: TCP
  - containerPort: 80
    hostPort: 30200
    protocol: TCP
- role: worker
```

```shell title="criar o cluster com o arquivo"
kind create cluster --config=config.yml
```

### 5. Testar com uma aplicação de exemplo

Este manifesto (um Pod e um Service `NodePort`) é o *foo-app* da documentação do Kind, usado para testar que o cluster responde. Salve como `foo.yaml`.

```yaml title="foo.yaml"
kind: Pod
apiVersion: v1
metadata:
  name: foo
  labels:
    app: foo
spec:
  containers:
  - name: foo
    image: hashicorp/http-echo:0.2.3
    args:
    - "-text=foo"
    ports:
    - containerPort: 5678
---
apiVersion: v1
kind: Service
metadata:
  name: foo
spec:
  type: NodePort
  ports:
  - name: http
    nodePort: 30950
    port: 5678
  selector:
    app: foo
```

```shell title="aplicar o manifesto de teste"
kubectl apply -f foo.yaml
```

## Dicas e armadilhas

:::tip Funções de apoio
Em `kind-workspace/k8s/install.conf` tenho as funções `kind-create` e `kind-destroy`, que criam e apagam o `uni-cluster`. Elas têm um caminho absoluto da minha máquina (`~/Documents/uni-notas/...`); ajuste para o seu antes de usar (*confirmar* o caminho atual).
:::

- Para acessar um serviço do cluster pelo navegador, use as portas definidas em `extraPortMappings`, ou `kubectl port-forward`.
- O `nodePort` do `foo.yaml` (30950) só é alcançável na máquina se também houver um `extraPortMappings` para ele.

## Referências

- [Kind - Quick start](https://kind.sigs.k8s.io/docs/user/quick-start/)
- [Kind - Configuration](https://kind.sigs.k8s.io/docs/user/configuration/)
