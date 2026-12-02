---
title: "Istio"
description: "O que é um service mesh, como instalar o Istio no Kubernetes e ativar os proxies sidecar."
sidebar_position: 1
tags: [istio, kubernetes, service-mesh]
updated: 2026-12-02
---

:::info Resumo
**Istio** é um *service mesh*: uma camada adicionada junto às aplicações no Kubernetes que gerencia a comunicação entre os serviços de um sistema distribuído, sem mudar o código deles.
:::

## Quando usar

- Ter métricas, logs e rastreamento da comunicação entre serviços de forma padronizada.
- Aplicar políticas de segurança (mTLS), roteamento e resiliência fora da aplicação.

## Pré-requisitos

- Um cluster Kubernetes (ex.: [Kind](../01-kubernetes/kind.md) ou Minikube) e `kubectl`.
- A CLI `istioctl` ([instale o Istio](https://istio.io/latest/docs/setup/getting-started/)).

## Conceitos-chave

> Um service mesh gerencia toda a comunicação serviço a serviço em um sistema de software distribuído (potencialmente baseado em microservices). Isso é feito normalmente por meio do uso de proxies "laterais" (*sidecar*) que são implantados ao lado de cada serviço, e por onde todo o tráfego é roteado de forma transparente.

Com o Istio podemos resolver os problemas:

- Externalização da configuração de comunicação dos serviços, incluindo locais de rede de serviços externos, credenciais de segurança e metas de qualidade de serviço.
- Fornecer monitoramento passivo e ativo de outros serviços.
- Descentralizar a aplicação da política em um sistema distribuído.
- Fornecer padrões de observabilidade e padronizar a coleta de dados associados.
- Ativar o registro de solicitações (logs).
- Configurar o rastreamento distribuído.
- Coletar métricas.

Existem outros *service mesh* além do Istio: Linkerd, Consul, Kuma e Maesh (hoje chamado Traefik Mesh; *confirmar*).

- **Data plane**: os proxies sidecar, que carregam o tráfego entre os serviços.
- **Control plane**: os componentes do Istio que configuram os proxies e recebem a telemetria.

![Service mesh: dois pods com proxy ao lado de cada serviço (data plane) e o conjunto de pods do Istio (control plane)](assets/image-20220813165959337.png)

```mermaid
flowchart LR
    subgraph PodA[Pod A]
      A[Serviço A] --> PA[Proxy]
    end
    subgraph PodB[Pod B]
      PB[Proxy] --> B[Serviço B]
    end
    PA -- data plane --> PB
    CP[Control plane: istiod] -. configura .-> PA
    CP -. configura .-> PB
```

![Arquitetura clássica do Istio com Pilot, Mixer e Citadel](assets/83image1-1595613674037.jpg)

:::note Imagem antiga
O diagrama acima mostra a arquitetura antiga (Pilot, Mixer e Citadel). Nas versões atuais esses componentes foram unificados em um só, o `istiod`, e o Mixer foi removido (*confirmar* na versão que estiver usando).
:::

## Como fazer

### 1. Instalar o Istio

```shell title="instalar no cluster"
# Perfis disponíveis: https://istio.io/latest/docs/setup/additional-setup/config-profiles/
istioctl install --set profile=demo -y
```

:::warning Perfil demo
O perfil `demo` liga quase tudo e é só para estudo. Para produção veja outros perfis.
:::

### 2. Conferir a instalação

```shell title="comandos úteis"
# Lista os namespaces
kubectl get namespaces

# Lista os pods do namespace do Istio (kgp é o alias de kubectl get pods)
kubectl get pods -n istio-system
kgp -n istio-system

# Lista os services (kgs é o alias de kubectl get services)
kubectl get svc -n istio-system
kgs -n istio-system
```

### 3. Instalar os addons (Kiali etc.)

Os addons (Kiali, Prometheus, Grafana, Jaeger) vêm na pasta `samples/addons` do pacote baixado do Istio.

```shell title="addons e dashboards"
kubectl apply -f <pasta-do-istio>/samples/addons
# exemplo da minha máquina: ~/Documents/programs/istio-1.14.3/samples/addons

# Abre o dashboard do Kiali
istioctl dashboard kiali

# Abre um serviço pelo Minikube
minikube service <nome-do-serviço>

# Porta local para um serviço do cluster
kubectl port-forward svc/<nome-serviço> -n <namespace> <porta-local>:<porta-serviço>
```

### 4. Ativar os proxies (injeção de sidecar)

Para o Istio colocar o proxy em cada pod, é preciso marcar o *namespace* com uma *label*. Depois disso o Istio sobe o container de proxy automaticamente nos pods novos.

```shell title="ativar a injeção no namespace"
# Lista as labels de um namespace
kubectl get ns <namespace> --show-labels=true

# Ativa o Istio no namespace
kubectl label namespace <namespace> istio-injection=enabled
kubectl label namespace ucontas-app istio-injection=enabled
```

Os pods que já existiam não recebem o sidecar sozinhos; é preciso recriá-los:

```shell title="recriar os pods para receberem o sidecar"
kubectl delete pods --all -n <namespace>

# Alternativa mais suave para Deployments (confirmar no seu caso)
kubectl rollout restart deployment -n <namespace>
```

## Dicas e armadilhas

- Se o pod continua com 1 container, a injeção não aconteceu: confira a label do namespace e recrie o pod.
- Os aliases `kgp` e `kgs` estão em [Conheça o Kubernetes](../01-kubernetes/conteudo.md#2-aliases-úteis).

## Referências

- [Service Mesh: o guia definitivo (InfoQ)](https://www.infoq.com/br/articles/service-mesh-ultimate-guide/)
- [Primeiros passos com o Istio](https://istio.io/latest/docs/setup/getting-started/)
