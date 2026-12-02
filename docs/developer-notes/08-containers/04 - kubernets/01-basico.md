---
title: "Kubernetes: básico"
description: "Conceitos de cluster, pods e services, instalação do Minikube e comandos kubectl essenciais."
sidebar_position: 1
tags: [kubernetes, kubectl, minikube]
created: 2021-10-18
updated: 2026-12-02
---

:::info Resumo
**Kubernetes** orquestra containers em um **cluster**. Aqui: conceitos mínimos (cluster, pod, service), Minikube para estudar localmente e os comandos `kubectl` do dia a dia.
:::

## Cluster

![Visão geral de um cluster Kubernetes](./_resources/80984159c15768c5ae04d3eb600aa343.png)

O nó **master** (plano de controle) gerencia o cluster:

- **Scheduler**: decide em qual nó cada pod sobe.
- **API Server**: ponto de comunicação entre os nós e o master.
- **Node Controller**: mantém o estado desejado do cluster.
- **Cluster store (etcd)**: guarda os dados do cluster.

![Componentes do master e dos nodes](./_resources/11b144a2991a13199dd0b549f0b8257d.png)

![Exemplo de um cluster](./_resources/dc3919f55e2e17994ce81a83230919d3.png)

![Master e nodes](./_resources/c74a8474a715978331643966700d8627.png)

![Estrutura do cluster](./_resources/3f5ae4e08a1027ac0218471e61177bf0.png)

### API e kubectl

Todo recurso (criar pod, apagar ReplicaSet, criar volume...) é manipulado pela API, e usamos o `kubectl` para falar com ela.

![kubectl falando com a API do cluster](./_resources/f7efb0daeea89e7838bec29a11f64691.png)

## Pods

- Cápsula com 1 ou mais containers.
- Cada pod recebe **um IP**; por isso dois containers do mesmo pod não podem usar a mesma porta.
- Se o pod falhar (todos os containers caírem), o Kubernetes o remove e cria outro, e **o IP novo não é controlável**.

![Pod com containers compartilhando o mesmo IP](./_resources/779a102bbf98855fee9ba035d55d67c6.png)

### Criar um pod de forma declarativa

```yaml title="pod.yaml"
apiVersion: v1          # versão da API
kind: Pod               # tipo do recurso (com P maiúsculo)
metadata:
  name: uni-pod         # nome do pod
spec:
  containers:           # containers do pod
    - name: uni-nginx-container
      image: nginx:latest
    - name: uni-http-container
      image: httpd:alpine
```

```shell title="aplicar e remover pelo arquivo"
kubectl apply -f pod.yaml
kubectl delete -f pod.yaml
```

## Services (svc)

Abstrações para expor aplicações que rodam em um ou mais pods: dão **IP fixo**, **DNS** e fazem **balanceamento de carga**.

![O que é um Service](./_resources/b263d888c3a260de0c146424fbbcc044.png)

Tipos: `ClusterIP`, `NodePort` e `LoadBalancer`.

![Tipos de Service](./_resources/66e138ccd2e6aa95ef17341ff13f19be.png)

### ClusterIP

Comunicação **interna** entre pods do mesmo cluster. Usa *labels* para direcionar o tráfego aos pods.

![Funcionamento do ClusterIP](./_resources/ada1a40e7cf896c9af3ceeff5735c9ad.png)

```yaml title="svc-clusterip.yaml (exemplo)"
apiVersion: v1
kind: Service
metadata:
  name: uni-svc
spec:
  type: ClusterIP
  selector:
    app: uni-pod      # label dos pods que recebem o tráfego
  ports:
    - port: 80        # porta do service
      targetPort: 80  # porta do container
```

:::note Complemento
A nota original deixava a criação do service via arquivo em branco; o exemplo acima é um modelo padrão. *Confirmar* os labels no seu pod (`metadata.labels`).
:::

## Instalar o Minikube (Linux)

```shell title="instalar e iniciar"
curl -LO https://storage.googleapis.com/minikube/releases/latest/minikube-linux-amd64
sudo install minikube-linux-amd64 /usr/local/bin/minikube

minikube start
minikube kubectl -- get nodes
minikube dashboard      # painel web
```

```shell title="alias para usar kubectl (~/.bashrc)"
alias kubectl="minikube kubectl --"
```

Mais em [minikube.sigs.k8s.io/docs/start](https://minikube.sigs.k8s.io/docs/start/).

## Comandos

```shell title="nodes e pods"
kubectl get nodes
kubectl get pods
kubectl get pods -o wide          # com mais detalhes
kubectl get pods --watch          # acompanhar o status

kubectl run nginx-pod --image=nginx:latest      # criar um pod
kubectl describe pod nginx-pod                  # detalhes
kubectl edit pod nginx-pod
kubectl delete pod nginx-pod

kubectl exec -it <pod> -- bash    # shell no container; sair com Ctrl+D
```

```shell title="services"
kubectl apply -f <arquivo-do-svc>.yaml
kubectl get services              # ou: kubectl get svc
kubectl describe service <nome>   # ou: kubectl describe svc <nome>
```
