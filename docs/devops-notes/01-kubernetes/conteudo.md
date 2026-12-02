---
title: "Conheça o Kubernetes"
description: "Conceitos e recursos do Kubernetes (Pod, Service, ConfigMap, Deployment, volumes, probes, HPA) e uma introdução ao Helm."
sidebar_position: 1
tags: [kubernetes, minikube, helm]
updated: 2026-12-02
---

:::info Resumo
**Kubernetes** (*k8s*) orquestra containers em um cluster: sobe, escala, recupera e expõe aplicações a partir de manifestos YAML. Esta nota junta os conceitos, os recursos que mais usei (com exemplos prontos) e os comandos do dia a dia. Os arquivos de exemplo estão em `workspace/` (projetos *basico* e *avançado*).
:::

## Quando usar

- Consulta rápida de um comando ou de um modelo de manifesto (Pod, Service, Deployment, PVC, HPA...).
- Lembrar como funciona cada tipo de Service, de volume e de probe.

## Pré-requisitos

- Docker e `kubectl` instalados.
- Um cluster local: Minikube (abaixo) ou [Kind](./kind.md).

## Conceitos-chave

![Visão geral do Kubernetes: cluster com plano de controle e nós](assets/image-20211118205347741.png)

### Cluster

Um cluster é composto por:

- **Plano de controle** (*control plane*, o antigo *master*): gerencia os serviços dentro do cluster.
- **Scheduler**: decide em qual nó cada pod vai rodar.
- **API Server**: porta de entrada do cluster; é por ele que os nós e o `kubectl` se comunicam com o plano de controle.
- **Controllers** (*controller manager*, inclui o *node controller*): trabalham para manter o estado desejado do cluster.
- **Cluster store (etcd)**: armazena os dados e o estado do cluster.
- Em cada nó (*worker*) rodam também o **kubelet**, o **kube-proxy** e o *container runtime* (complemento; *confirmar*).

![Componentes do cluster: plano de controle e nós](assets/image-20211118205620779.png)

```mermaid
flowchart LR
    U[kubectl] --> API[API Server]
    subgraph CP[Plano de controle]
      API --> ETCD[(etcd)]
      API --> SCH[Scheduler]
      API --> CM[Controllers]
    end
    API --> N1[Nó 1: kubelet + pods]
    API --> N2[Nó 2: kubelet + pods]
```

Exemplo de um cluster:

![Exemplo de um cluster Kubernetes](assets/image-20211118205700816.png)

Master e nodes:

![Master e nodes do cluster](assets/image-20211118205722849.png)

Estrutura:

![Estrutura interna do cluster](assets/image-20211118205740206.png)

### API

- Gerencia os recursos do cluster (criar pod, deletar ReplicaSet, criar volume...).
- Para manipular os recursos do Kubernetes sempre usamos a API.
- Para usar a API usamos o `kubectl`.

![kubectl conversando com a API do Kubernetes](assets/image-20211118205810711.png)

### Pods

- Cápsula que pode conter 1 ou mais containers.
- Todo pod recebe um endereço IP; como um pod pode ter vários containers, **não pode haver dois containers usando a mesma porta no mesmo pod**.

![Pod com containers que compartilham o mesmo IP](assets/image-20211118210009141.png)

- Se um pod falha (todos os containers falham), o Kubernetes o mata e o substitui por outro, e não temos controle de qual IP será atribuído ao novo pod.

:::note Só quando há um controlador
Um pod "solto" (criado com `kubectl run` ou um Pod simples) não é recriado se for apagado. A recriação automática vem de um ReplicaSet/Deployment (veja mais abaixo). *Confirmar* o comportamento exato na sua versão.
:::

## Como fazer

### 1. Rodar o Kubernetes local (Minikube)

Para rodar localmente uso o **Minikube** ([download](https://minikube.sigs.k8s.io/docs/start/)). Ele cria um cluster de um nó dentro de um container Docker.

```shell title="instalar e iniciar o minikube (Linux)"
# Instala
curl -LO https://storage.googleapis.com/minikube/releases/latest/minikube-linux-amd64
sudo install minikube-linux-amd64 /usr/local/bin/minikube

# Inicia
minikube start

# Usa o kubectl embutido
minikube kubectl -- get nodes

# Atalho para o .bashrc
alias kubectl="minikube kubectl --"

# Dashboard web
minikube dashboard
```

Contextos (qual cluster o `kubectl` está usando):

```shell title="contextos e namespace padrão"
# Listando contextos possíveis
cat ~/.kube/config
kubectl config get-clusters

# Setar um contexto
kubectl cluster-info --context <contexto>
kubectl config use-context <contexto>

# Kind como cluster padrão no kubectl
kubectl cluster-info --context kind-kind
kubectl config use-context kind-kind

# Minikube como cluster padrão no kubectl
kubectl cluster-info --context minikube

# Namespace padrão
kubectl config set-context --current --namespace=<namespace>
kubectl config set-context --current --namespace=ucontas-app
```

### 2. Aliases úteis

Colocados no `~/.bashrc` (ou `~/.zshrc`) economizam muita digitação.

```shell title="~/.bashrc: aliases de Kubernetes"
alias k="kubectl"
alias ka="kubectl apply -f"
alias kl="kubectl logs"
alias kdd="kubectl describe deployment"
alias kdp="kubectl describe pod"
alias kds="kubectl describe service"
alias kei="kubectl exec -it"
alias kgd="kubectl get deployments"
alias kgp="kubectl get pods"
alias kgs="kubectl get services"
alias krrd="kubectl rollout restart deployment"
alias kdad="kubectl delete --all deployments"
alias kdap="kubectl delete --all pods"
alias kdas="kubectl delete --all services"
```

```shell title="~/.bashrc: aliases de Docker"
alias d="docker"
alias dc="docker compose"
alias di="docker images"
alias dl="docker logs"
alias db="docker build -t"
alias dps="docker ps"
alias dcu="docker compose up"
alias dcc="docker compose config"
alias dcps="docker compose ps"
alias dcenv="docker compose --env-file"
alias dsp="docker system prune -a --volumes"
alias usedd="docker context use docker-desktop"
alias usede="docker context use default"
# Aspas simples: o $(...) só pode rodar quando o alias for usado
alias drc='docker rm $(docker ps -a -q)'
alias dsa='docker kill $(docker ps -q)'
```

:::danger Cuidado com os aliases de apagar
`kdad`, `kdap`, `kdas`, `drc`, `dsa` e `dsp` apagam tudo do namespace atual ou do Docker (`dsp` remove também volumes). Confira o contexto antes de usar.
:::

:::warning Correção
Nos aliases `drc` e `dsa` eu tinha usado aspas duplas; assim o `$(...)` rodava ao carregar o `.bashrc`, e não ao usar o alias. Agora estão com aspas simples.
:::

### 3. Criar um pod de forma declarativa

Crie um arquivo `.yaml` descrevendo o pod e aplique com `kubectl apply`.

```yaml title="pod.yaml"
apiVersion: v1      # versão da API do Kubernetes
kind: Pod           # tipo de recurso criado
metadata:           # metadados do pod
  name: uni-pod     # nome do pod
  labels:
    app: segundo-pod
spec:               # especificação do pod
  containers:       # containers que compõem o pod
    - name: uni-nginx-container   # nome do container
      image: nginx:latest         # imagem usada para criar o container
    - name: uni-http-container
      image: httpd:alpine
    - name: db-noticias-container
      image: aluracursos/mysql-db:1
      env:
        - name: "MYSQL_ROOT_PASSWORD"
          value: "<senha-root>"
        - name: "MYSQL_DATABASE"
          value: "test_db"
        - name: "MYSQL_USER"
          value: "user"
      ports:
        - containerPort: 3306
```

:::warning Atenção
Neste exemplo `nginx` e `httpd` escutam a porta 80 no mesmo pod: um deles vai falhar (veja a regra de portas acima). Para testar, deixe só um deles. Também corrigi o `kind` (`Pod`, com P maiúsculo) e a indentação do `ports`, que estavam erradas.
:::

```shell title="criar e apagar pelo arquivo"
# Cria
kubectl apply -f <nome-do-arquivo>.yaml

# Apaga usando o mesmo arquivo
kubectl delete -f <arquivo>
```

### 4. Criar um Service (svc)

Service é uma abstração para expor aplicações que rodam em um ou mais pods: oferece IP fixo para comunicação, DNS e balanceamento de carga. Os tipos são **ClusterIP**, **NodePort** e **LoadBalancer**.

```mermaid
flowchart LR
    E[Cliente externo] -- NodePort / LoadBalancer --> S[Service]
    I[Outro pod] -- ClusterIP --> S
    S --> P1[Pod app=x]
    S --> P2[Pod app=x]
```

```shell title="comandos de service"
# Criando um novo service
kubectl apply -f <file-do-svc>

# Listando os services criados
kubectl get services
# ou
kubectl get svc

# Detalhes
kubectl describe service <nome-do-svc>
kubectl describe svc <nome-do-svc>

# Deletar
kubectl delete svc <nome-do-svc>
# Deletar todos os services
kubectl delete svc --all
```

#### ClusterIP

Serve para a comunicação entre pods **dentro** do cluster. Usa *labels* para direcionar o tráfego aos pods.

<img src="https://media.geeksforgeeks.org/wp-content/uploads/20220104122834/41.PNG" alt="Comparação entre ClusterIP e NodePort (GeeksforGeeks)" />

```yaml title="svc-pod-2.yml"
apiVersion: v1
kind: Service
metadata:
  name: svc-pod-2
spec:
  type: ClusterIP
  selector:
    app: segundo-pod     # seletor (label) dos pods
  ports:
  - name: svc-pod-io
    port: 80             # porta de entrada do service
    targetPort: 80       # porta do container (se igual a port, não precisa informar)
    protocol: TCP
```

Neste exemplo é criado um IP fixo (ClusterIP) para os pods com o seletor `app: segundo-pod`.

```shell title="ver os detalhes"
kubectl get service <nome-do-svc>
kubectl describe service <nome-do-svc>
```

![Saída do kubectl get service com o ClusterIP](assets/image-20211120085314918.png)

![Saída do kubectl describe service com os endpoints](assets/image-20211120085353313.png)

#### NodePort

Permite a comunicação com o mundo externo, abrindo uma porta em cada nó.

```yaml title="svc-pod-1.yml"
apiVersion: v1
kind: Service
metadata:
  name: svc-pod-1
spec:
  type: NodePort
  selector:
    app: primeiro-pod
  ports:
  - port: 80          # porta do service
    targetPort: 80    # porta do container (se igual a port, não precisa informar)
    nodePort: 30001   # porta de acesso externo; deve estar entre 30000 e 32767
```

```shell title="ver o IP do service"
# Mostra as configurações de forma estendida
kubectl get svc -o wide
```

![Saída do kubectl get svc -o wide com o NodePort](assets/image-20211120094110671.png)

Para acessar o service **dentro do cluster**, use o IP do service: `curl 10.106.182.107:80` (o IP aparece na coluna `CLUSTER-IP`).

Para acessar **de fora**:

- **Linux**: descubra o IP do nó e acesse `http://<ip-do-nó>:30001/` (no Minikube, algo como `http://192.168.49.2:30001/`).

  ```shell title="IP do nó"
  kubectl get node -o wide
  ```

  ![Saída do kubectl get node com o IP interno do nó](assets/image-20211120093342399.png)

  ![Página da aplicação aberta no navegador pela porta do NodePort](assets/image-20211120094146342.png)

- **Windows** (Docker Desktop): use `localhost:30001`.

#### LoadBalancer

É um NodePort que distribui o tráfego entre os pods. Vem com o Kubernetes das nuvens: você cria o arquivo com os seletores e o provedor monta a infraestrutura do balanceador para acessarmos pela web.

- Por ser LoadBalancer, também é NodePort e ClusterIP ao mesmo tempo.
- Usa automaticamente os balanceadores de carga dos *cloud providers*.

![Esquema do LoadBalancer na frente dos pods](assets/image-20211120094541264.png)

```yaml title="svc-lb-pod-1.yml"
apiVersion: v1
kind: Service
metadata:
  name: svc-lb-app-1
spec:
  type: LoadBalancer
  selector:
    app: primeiro-pod
  ports:
  - port: 20          # porta do service (veio assim do curso; confirmar se queria 80)
    targetPort: 80
```

```shell title="aplicar e ver o status"
kubectl apply -f <nome-arquivo>

kubectl get svc -o wide
# ou
kubectl describe svc <svc-name>
```

![Service LoadBalancer com EXTERNAL-IP pendente](assets/image-20211120095457188.png)

Repare que o `EXTERNAL-IP` ficou vazio porque executei localmente; em um provedor de nuvem ele seria preenchido com um IP de acesso web. Também foi gerada uma porta de acesso externo dentro da rede do cluster, como no NodePort. (No Minikube, `minikube tunnel` simula o LoadBalancer; *confirmar*.)

### 5. ConfigMap

Extrai as configurações específicas para tornar o pod genérico e reutilizável: uma mesma configuração pode servir a vários pods.

```yaml title="db-configmap.yaml"
apiVersion: v1
kind: ConfigMap
metadata:
  name: db-config-map
data:
  MYSQL_ROOT_PASSWORD: "<senha-root>"
  MYSQL_DATABASE: test_db
  MYSQL_USER: user
  MYSQL_PASSWORD: "<senha-do-banco>"
```

:::warning Senhas
ConfigMap não é criptografado. Para senhas de verdade use um `Secret` (*confirmar* o uso, que ainda não anotei aqui).
:::

```shell title="aplicar, listar e descrever"
kubectl apply -f <nome-arquivo>

kubectl get configmap

kubectl describe configmap <nome-config-map>
```

![Saída do kubectl get configmap](assets/image-20211120105736428.png)

![Saída do kubectl describe configmap](assets/image-20211120110007635.png)

Há duas formas de importar o ConfigMap no pod.

**Por variáveis** (mais verboso; útil quando vários ConfigMaps são compartilhados):

```yaml title="pod com configMapKeyRef"
apiVersion: v1
kind: Pod
metadata:
  name: db-noticias
  labels:
    app: db-noticias
spec:
  containers:
  - name: db-noticias-container
    image: aluracursos/mysql-db:1
    env:
      - name: "MYSQL_ROOT_PASSWORD"
        valueFrom:
          configMapKeyRef:
            name: db-config-map
            key: MYSQL_ROOT_PASSWORD
      - name: "MYSQL_DATABASE"
        valueFrom:
          configMapKeyRef:
            name: db-config-map
            key: MYSQL_DATABASE
      - name: "MYSQL_USER"
        valueFrom:
          configMapKeyRef:
            name: db-config-map
            key: MYSQL_USER
      - name: "MYSQL_PASSWORD"
        valueFrom:
          configMapKeyRef:
            name: db-config-map
            key: MYSQL_PASSWORD
    resources:
      limits:
        memory: "128Mi"
        cpu: "500m"
    ports:
      - containerPort: 3306
```

![Variáveis de ambiente importadas uma a uma do ConfigMap](assets/image-20211120110649603.png)

**Pelo arquivo completo** (menos verboso; use quando o ConfigMap tem a maioria ou todas as variáveis do pod):

```yaml title="pod com envFrom"
apiVersion: v1
kind: Pod
metadata:
  name: db-noticias
  labels:
    app: db-noticias
spec:
  containers:
  - name: db-noticias-container
    image: aluracursos/mysql-db:1
    envFrom:
      - configMapRef:
          name: db-config-map
    resources:
      limits:
        memory: "128Mi"
        cpu: "500m"
    ports:
      - containerPort: 3306
```

![Variáveis de ambiente importadas de uma vez com envFrom](assets/image-20211120111517650.png)

### 6. Recursos de disponibilidade: ReplicaSet e Deployment

Exemplos nas pastas `workspace/projeto-avançado` (e `workspace/modo-declarativo-examples`). Os tipos de recurso que vêm a seguir:

- Disponibilidade: ReplicaSet e Deployment.
- Armazenamento: Volumes, Persistent Volumes, Persistent Volume Claim e Storage Classes.

![Resumo: ReplicaSet e Deployment gerenciam pods](assets/1KtnpIx1twobr16FP7hvAUg.png)

```mermaid
flowchart LR
    D[Deployment] --> RS[ReplicaSet] --> P1[Pod]
    RS --> P2[Pod]
    RS --> P3[Pod]
```

#### ReplicaSet

Encapsula um ou mais pods e mantém **alta disponibilidade**: se um pod cai, o ReplicaSet sobe outro automaticamente.

![Esquema de um ReplicaSet com réplicas de pods](assets/image-20211122060546098.png)

```yaml title="portal-noticias-replicaset.yaml"
apiVersion: apps/v1
kind: ReplicaSet
metadata:
  name: portal-noticias-replicaset
spec:
  template:                  # template usado pelo ReplicaSet
    metadata:
      name: portal-noticias
      labels:
        app: portal-noticias # label usada para identificar os pods
    spec:
      containers:
        - name: portal-noticias-container
          image: aluracursos/portal-noticias:1
          ports:
            - containerPort: 80
          envFrom:
            - configMapRef:
                name: portal-configmap
  replicas: 3                # número de réplicas que deve existir
  selector:                  # diz ao Kubernetes quais pods gerenciar (por label)
    matchLabels:
      app: portal-noticias
```

Com três réplicas, ao listar os pods veremos:

![Três pods do ReplicaSet em execução](assets/image-20211122055649330.png)

Se algum pod do ReplicaSet for deletado, ele recria outro automaticamente.

```shell title="ver ReplicaSets"
kubectl get replicaset
kubectl get rs
# com mais detalhes
kubectl describe replicaset <nome>
kubectl describe rs <nome>
```

#### Deployment

O Deployment cria e gerencia um ReplicaSet (e os pods) e permite atualizar versões e fazer *rollback*.

![Esquema de um Deployment sobre ReplicaSet e pods](assets/image-20211122060612288.png)

```yaml title="nginx-deployment.yml"
apiVersion: apps/v1
kind: Deployment
metadata:
  name: nginx-deployment
spec:
  replicas: 3
  selector:
    matchLabels:
      app: nginx-pod   # deve ser igual ao label do template
  template:
    metadata:
      labels:
        app: nginx-pod
    spec:
      containers:
      - name: nginx-container
        image: nginx:stable
        resources:
          limits:
            memory: "128Mi"
            cpu: "500m"
        ports:
        - containerPort: 80
```

Ao aplicar, é criado um ReplicaSet com três pods, como visto antes:

```shell title="aplicar"
kubectl apply -f <nome-arquivo>
```

![Deployment, ReplicaSet e pods criados](assets/image-20211122061513408.png)

A diferença do Deployment é que ele permite colocar outros recursos no mesmo arquivo e tem comandos de controle de versão.

```shell title="comandos de deployment"
# Aplicar
kubectl apply -f <nome-arquivo>

# Deletar (apaga todos os recursos atrelados)
kubectl delete deployment <nome-do-deployment>
kubectl delete -f <nome-arquivo>

# Ver deployments
kubectl get deployments

# Mais detalhes
kubectl describe deployments <nome>

# Histórico
kubectl rollout history deployment <nome-do-deployment>

# Voltar para uma versão
kubectl rollout undo deployment <nome-do-deploy> --to-revision=2
```

**Histórico de versões.** O histórico mostra as alterações do Deployment:

```shell title="histórico de alterações"
kubectl rollout history deployment <nome-do-deployment>
```

![Histórico de revisões do Deployment](assets/image-20211122063059510.png)

Para guardar o comando usado em cada revisão, a anotação antiga era a flag `--record` no `apply`:

```shell title="flag --record (obsoleta)"
kubectl apply -f <arquivo-deployment> --record
```

![Histórico mostrando o comando gravado com --record](assets/image-20211122063130716.png)

:::warning --record está obsoleta
A flag `--record` foi marcada como obsoleta; prefira anotar a mudança com `kubernetes.io/change-cause` (abaixo). *Confirmar* se ainda existe na versão do seu `kubectl`.
:::

Para uma mensagem mais amigável no histórico, logo após o `apply` anote o Deployment:

```shell title="mensagem de alteração"
kubectl annotate deployment <nome-do-deploy> kubernetes.io/change-cause="Mensagem que queremos"
```

![Histórico com a mensagem de change-cause](assets/image-20211122063143936.png)

**Voltando uma versão (rollback)**, com o histórico acima:

```shell title="rollback"
kubectl rollout undo deployment <nome-do-deploy> --to-revision=2
```

:::tip Dica Linux: função para anotar o deploy
```shell title="~/.bashrc"
alias k="minikube kubectl --"
alias k-hd="kubectl rollout history deployment "

function k-deploy-msg() {
    echo "Adicionando ao deployment $1 a anotação: $2"
    kubectl annotate deployment "$1" kubernetes.io/change-cause="$2"
}
```
:::

### 7. Recursos de armazenamento

Documentação: [Volumes](https://kubernetes.io/docs/concepts/storage/volumes/).

#### Volumes

Semelhante aos volumes do Docker: se o container morre, os dados ficam no volume. A diferença é que o ciclo de vida do volume no Kubernetes está atrelado ao do **pod**: se um container do pod morre e é recriado, os dados continuam; se o pod é destruído, o volume é perdido.

```yaml title="pod-volume.yml"
apiVersion: v1
kind: Pod
metadata:
  name: pod-volume
spec:
  containers:
    - name: nginx-container
      image: nginx:latest
      volumeMounts:
        - mountPath: /volume-dentro-do-container
          name: segundo-volume
    - name: jenkins
      image: jenkins/jenkins:alpine
      volumeMounts:
        - mountPath: /volume-dentro-do-container
          name: segundo-volume
  volumes:
    - name: segundo-volume
      hostPath:
        path: /tmp/bkp
        type: DirectoryOrCreate
```

O `type` do volume `hostPath` pode ser:

- `Directory`: o diretório já deve existir.
- `DirectoryOrCreate`: se o diretório não existir, o Kubernetes cria.

:::note Minikube
No Linux o Minikube é um container Docker que roda o Kubernetes. Se usar `type: Directory`, a pasta precisa existir **dentro do Minikube**, não na sua máquina:

```shell title="criar a pasta dentro do minikube"
# Entra no minikube
minikube ssh

# Cria a pasta
cd /tmp
mkdir bkp

# Sai do minikube (Ctrl+D)
```
:::

#### Persistent Volumes (PV)

![Esquema de PV, PVC e pod](assets/image-20211123062417716.png)

A ideia do PV (*persistent volume*) é ter armazenamento que sobrevive ao pod, normalmente na nuvem: cria-se o volume lá e um PV guarda a conexão para ser usado no Kubernetes.

> Um PV é uma instância de armazenamento virtual que é incluída como um volume no cluster. O PV aponta para um dispositivo de armazenamento físico em sua conta na nuvem e resume a API usada para se comunicar com o dispositivo. Para montar um PV em um app, deve-se ter um PVC correspondente. Os PVs montados aparecem como uma pasta dentro do sistema de arquivos do contêiner.

```shell title="comandos de armazenamento"
# Listar storage classes
kubectl get storageclass
kubectl get sc

# Listar persistent volume claims
kubectl get pvc

# Listar persistent volumes
kubectl get pv
```

Criando um PV no Google Cloud:

```yaml title="pv-1.yaml"
apiVersion: v1
kind: PersistentVolume
metadata:
  name: pv-1
spec:
  capacity:
    storage: 10Gi
  accessModes:
    - ReadWriteOnce
  gcePersistentDisk:
    pdName: pv-disk
  storageClassName: standard
```

:::warning Atenção
Corrigi o `kind` (era `PersistVolume`). Além disso, o plugin `gcePersistentDisk` é antigo (hoje se usa o driver CSI do provedor); *confirmar* o equivalente na versão do seu cluster.
:::

<details>
<summary>Tipos de volumes persistentes (plugins)</summary>

Tipos de PersistentVolume são implementados como plugins. Lista que anotei da documentação:

- [`awsElasticBlockStore`](https://kubernetes.io/docs/concepts/storage/volumes/#awselasticblockstore): AWS Elastic Block Store (EBS)
- [`azureDisk`](https://kubernetes.io/docs/concepts/storage/volumes/#azuredisk): Azure Disk
- [`azureFile`](https://kubernetes.io/docs/concepts/storage/volumes/#azurefile): Azure File
- [`cephfs`](https://kubernetes.io/docs/concepts/storage/volumes/#cephfs): CephFS volume
- [`cinder`](https://kubernetes.io/docs/concepts/storage/volumes/#cinder): Cinder (OpenStack block storage) (**depreciado**)
- [`csi`](https://kubernetes.io/docs/concepts/storage/volumes/#csi): Container Storage Interface (CSI)
- [`fc`](https://kubernetes.io/docs/concepts/storage/volumes/#fc): Fibre Channel (FC) storage
- [`flexVolume`](https://kubernetes.io/docs/concepts/storage/volumes/#flexVolume): FlexVolume
- [`flocker`](https://kubernetes.io/docs/concepts/storage/volumes/#flocker): Flocker storage
- [`gcePersistentDisk`](https://kubernetes.io/docs/concepts/storage/volumes/#gcepersistentdisk): GCE Persistent Disk
- [`glusterfs`](https://kubernetes.io/docs/concepts/storage/volumes/#glusterfs): Glusterfs volume
- [`hostPath`](https://kubernetes.io/docs/concepts/storage/volumes/#hostpath): HostPath volume (somente para teste de nó único; **não funciona em cluster multi-nós**; nesse caso considere o volume `local`)
- [`iscsi`](https://kubernetes.io/docs/concepts/storage/volumes/#iscsi): iSCSI (SCSI over IP) storage
- [`local`](https://kubernetes.io/docs/concepts/storage/volumes/#local): storage local montado nos nós
- [`nfs`](https://kubernetes.io/docs/concepts/storage/volumes/#nfs): Network File System (NFS) storage
- `photonPersistentDisk`: Photon para disco persistente (não funciona mais desde a remoção do provedor de cloud correspondente)
- [`portworxVolume`](https://kubernetes.io/docs/concepts/storage/volumes/#portworxvolume): Volume Portworx
- [`quobyte`](https://kubernetes.io/docs/concepts/storage/volumes/#quobyte): Volume Quobyte
- [`rbd`](https://kubernetes.io/docs/concepts/storage/volumes/#rbd): Rados Block Device (RBD)
- [`scaleIO`](https://kubernetes.io/docs/concepts/storage/volumes/#scaleio): Volume ScaleIO (**depreciado**)
- [`storageos`](https://kubernetes.io/docs/concepts/storage/volumes/#storageos): Volume StorageOS
- [`vsphereVolume`](https://kubernetes.io/docs/concepts/storage/volumes/#vspherevolume): Volume vSphere VMDK

Vários desses plugins foram removidos nas versões recentes do Kubernetes (os drivers de nuvem migraram para o CSI). *Confirmar* a lista atual na documentação da sua versão.

</details>

**Modos de acesso** (abreviações usadas na linha de comando):

| Modo | Sigla | Significado |
| ---- | ----- | ----------- |
| ReadWriteOnce | RWO | leitura e escrita por um único nó |
| ReadOnlyMany | ROX | somente leitura por vários nós |
| ReadWriteMany | RWX | leitura e escrita por vários nós |

Para usar o PV é preciso configurar uma *claim* (PVC) que dá acesso aos containers.

#### Persistent Volume Claim (PVC)

![Esquema do PVC ligando o pod ao PV](assets/image-20211123063855580.png)

Um PVC é a solicitação para provisionar armazenamento persistente com um tipo e configuração específicos.

```yaml title="pvc-1.yaml"
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: pvc-1
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 10Gi
  storageClassName: standard
```

Para ligar um PVC a um PV, como o PVC é uma "requisição de armazenamento", as especificações do volume pedidas no PVC (modo de acesso, classe e tamanho) devem ser compatíveis com as do PV.

Criando um pod que usa um PVC:

```yaml title="pod-pv.yaml"
apiVersion: v1
kind: Pod
metadata:
  name: pod-pv
spec:
  containers:
    - name: nginx-container
      image: nginx:latest
      volumeMounts:
        - mountPath: /volume-dentro-do-container
          name: primeiro-pv
  volumes:
    - name: primeiro-pv
      persistentVolumeClaim:
        claimName: pvc-1
```

:::warning Correções
Neste exemplo corrigi `ReadWriteOnde` para `ReadWriteOnce`, a imagem `nginx-latest` para `nginx:latest`, a indentação e o bloco `hostPath` que estava envolvendo o `persistentVolumeClaim` (o PVC é uma opção alternativa ao `hostPath`, não um filho dele).
:::

#### Storage Classes

![Esquema da StorageClass criando o PV automaticamente](assets/image-20211124053008318.png)

Com uma Storage Class (SC), o disco na nuvem e o PV são criados **automaticamente** quando o PVC é feito.

```mermaid
flowchart LR
    POD[Pod] --> PVC[PVC] --> SC[StorageClass] -- provisiona --> PV[PV] --> DISK[(Disco na nuvem)]
```

Criando uma Storage Class no Google Cloud:

```yaml title="storageclass.yaml"
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: nome-sc
provisioner: kubernetes.io/gce-pd   # provisionador antigo; hoje: pd.csi.storage.gke.io (confirmar)
parameters:
  type: pd-standard
  fstype: ext4
  replication-type: none
```

Atrelando a Storage Class ao PVC:

```yaml title="pvc-2.yaml"
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: pvc-2
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 10Gi
  storageClassName: nome-sc
```

E o pod que usa o PVC:

```yaml title="pod-pv.yaml (com pvc-2)"
apiVersion: v1
kind: Pod
metadata:
  name: pod-pv
spec:
  containers:
    - name: nginx-container
      image: nginx:latest
      volumeMounts:
        - mountPath: /volume-dentro-do-container
          name: primeiro-pv
  volumes:
    - name: primeiro-pv
      persistentVolumeClaim:
        claimName: pvc-2
```

Os comandos para listar SC, PVC e PV são os mesmos mostrados na seção de PV.

#### StatefulSet

![Esquema de um StatefulSet com volumes por pod](assets/statefulset.png)

Bem parecido com um Deployment, mas voltado para aplicações que precisam **manter o estado** (*stateful*). Quando um pod do StatefulSet reinicia ou falha e volta, os dados são mantidos.

```yaml title="sistema-noticias-statefullset.yml"
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: systema-noticias-statefull-set
spec:
  serviceName: svc-sistema-noticias
  replicas: 2
  selector:
    matchLabels:
      app: sistema-noticias
  template:
    metadata:
      labels:
        app: sistema-noticias
      name: sistema-noticias
    spec:
      containers:
      - name: sistema-noticias-container
        image: aluracursos/sistema-noticias:1
        resources:
          limits:
            memory: "128Mi"
            cpu: "500m"
        ports:
        - containerPort: 80
        envFrom:
          - configMapRef:
              name: sistema-configmap
        volumeMounts:
          - name: vl-imagem
            mountPath: "/var/www/uploads"
          - name: vl-sessao
            mountPath: /tmp
      volumes:
        - name: vl-imagem
          persistentVolumeClaim:
            claimName: imagem-pvc
        - name: vl-sessao
          persistentVolumeClaim:
            claimName: sessao-pvc
```

Antes é preciso criar os PVCs usados:

```yaml title="imagem-pvc.yml e sessao-pvc.yml"
# imagem-pvc.yml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: imagem-pvc
spec:
  resources:
    requests:
      storage: 1Gi
  volumeMode: Filesystem
  accessModes:
    - ReadWriteOnce
---
# sessao-pvc.yml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: sessao-pvc
spec:
  resources:
    requests:
      storage: 1Gi
  volumeMode: Filesystem
  accessModes:
    - ReadWriteOnce
```

Salve nos arquivos com esses nomes e aplique:

```shell title="aplicar e conferir"
# Aplicar
kubectl apply -f <nome>

# Ver os PVCs criados
kubectl get pvc

# Ver os PVs criados
kubectl get pv

# Ver as storage classes existentes
kubectl get sc
```

:::warning Confirmar
Nesse exemplo as 2 réplicas apontam para os **mesmos** PVCs. Para cada réplica ter seu próprio volume, o normal é usar `volumeClaimTemplates` no StatefulSet. O `serviceName` também deve apontar para um Service *headless* (`clusterIP: None`). *Confirmar* antes de usar em algo real.
:::

```yaml title="trecho: volumeClaimTemplates"
spec:
  # ...
  volumeClaimTemplates:
    - metadata:
        name: vl-imagem
      spec:
        accessModes: ["ReadWriteOnce"]
        resources:
          requests:
            storage: 1Gi
```

### 8. Health check: liveness e readiness probes

O Kubernetes gerencia o pod sozinho, mas nem sempre sabe se a aplicação **dentro** do container está saudável. Para isso existem as *probes*:

- Podemos definir critérios de saúde com **probes**.
- **livenessProbe**: a aplicação está saudável? Se não, o container é reiniciado.
- **readinessProbe**: a aplicação já está pronta para receber requisições depois de iniciar?
- As verificações rodam em intervalos configuráveis, via HTTP (ou também via TCP).

```mermaid
flowchart LR
    S[Container inicia] --> R{readinessProbe OK?}
    R -- não --> W[Fora do Service]
    R -- sim --> T[Recebe tráfego]
    T --> L{livenessProbe OK?}
    L -- não, passou do limite --> X[Container reiniciado]
```

Documentação: [Configure Liveness, Readiness and Startup Probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/).

**Liveness probe**: checagem de que o container tem boa saúde. Fica junto da declaração do container.

```yaml title="livenessProbe"
livenessProbe:
  httpGet:               # método usado
    path: /              # caminho que recebe a requisição
    port: 80             # porta do container
  periodSeconds: 10      # de quanto em quanto tempo validar (s)
  failureThreshold: 3    # quantas falhas aceitar antes de reiniciar o container
  initialDelaySeconds: 20 # espera inicial para o container subir
```

![Pod com livenessProbe reiniciando o container](assets/image-20211126060259581.png)

**Readiness probe**: prova de que o container está *Ready*, pronto para receber requisições.

```yaml title="readinessProbe"
readinessProbe:
  httpGet:               # método usado para validar se o container está pronto
    path: /
    port: 80
  periodSeconds: 10      # de quanto em quanto tempo validar (s)
  failureThreshold: 5    # quantas falhas tolerar antes de parar de mandar requisições
  initialDelaySeconds: 3 # espera após o container subir antes de validar
```

![Pod aguardando a readinessProbe antes de ficar Ready](assets/image-20211126061230975.png)

### 9. Escalabilidade: HPA

O **HPA** (*Horizontal Pod Autoscaler*) escala o número de pods conforme a demanda. Ele se baseia no uso de CPU, por isso os Deployments precisam informar `resources` (requests e limits) de CPU:

```yaml title="resources do container"
resources:
  limits:
    memory: 128Mi
    cpu: 500m
  requests:
    cpu: 10m        # mili core de CPU
    memory: 128Mi
```

![Resources de CPU e memória definidos no deployment](assets/image-20211128085641444.png)

```yaml title="portal-noticias-hpa.yml"
apiVersion: autoscaling/v2   # era v2beta2, removida nas versões novas
kind: HorizontalPodAutoscaler
metadata:
  name: primeiro-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: portal-noticias-deployment
  minReplicas: 1
  maxReplicas: 5
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 20   # % da CPU "requested"
```

```shell title="comandos de HPA"
# Listar HPAs
kubectl get hpa

# Acompanhar
kubectl get hpa --watch

# Uso atual de CPU e memória (precisa do metrics-server)
kubectl top pods
```

:::warning Metrics Server
Só o HPA não basta: é preciso ter um **servidor de métricas** (*metrics-server*) para coletar o consumo. Repositório: [kubernetes-sigs/metrics-server](https://github.com/kubernetes-sigs/metrics-server). No Minikube, o jeito mais simples é `minikube addons enable metrics-server`; em outros clusters aplique o `components.yaml` da última *release*.
:::

```shell title="metrics-server atual"
# Minikube
minikube addons enable metrics-server

# Outros clusters (confirmar a versão na página do projeto)
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
```

<details>
<summary>Manifesto antigo do metrics-server (v0.3.7, o que usei no curso)</summary>

Está em `workspace/projeto-avançado/hpa/servidor-metricas.yaml`. A imagem `k8s.gcr.io` é antiga (o registry atual é `registry.k8s.io`) e a versão é velha; trocei só o `apiregistration.k8s.io/v1beta1` por `v1`.

```yaml title="servidor-metricas.yaml"
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: system:aggregated-metrics-reader
  labels:
    rbac.authorization.k8s.io/aggregate-to-view: "true"
    rbac.authorization.k8s.io/aggregate-to-edit: "true"
    rbac.authorization.k8s.io/aggregate-to-admin: "true"
rules:
- apiGroups: ["metrics.k8s.io"]
  resources: ["pods", "nodes"]
  verbs: ["get", "list", "watch"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata:
  name: metrics-server:system:auth-delegator
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: ClusterRole
  name: system:auth-delegator
subjects:
- kind: ServiceAccount
  name: metrics-server
  namespace: kube-system
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: metrics-server-auth-reader
  namespace: kube-system
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: extension-apiserver-authentication-reader
subjects:
- kind: ServiceAccount
  name: metrics-server
  namespace: kube-system
---
apiVersion: apiregistration.k8s.io/v1
kind: APIService
metadata:
  name: v1beta1.metrics.k8s.io
spec:
  service:
    name: metrics-server
    namespace: kube-system
  group: metrics.k8s.io
  version: v1beta1
  insecureSkipTLSVerify: true
  groupPriorityMinimum: 100
  versionPriority: 100
---
apiVersion: v1
kind: ServiceAccount
metadata:
  name: metrics-server
  namespace: kube-system
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: metrics-server
  namespace: kube-system
  labels:
    k8s-app: metrics-server
spec:
  selector:
    matchLabels:
      k8s-app: metrics-server
  template:
    metadata:
      name: metrics-server
      labels:
        k8s-app: metrics-server
    spec:
      serviceAccountName: metrics-server
      volumes:
      # mount in tmp so we can safely use from-scratch images and/or read-only containers
      - name: tmp-dir
        emptyDir: {}
      containers:
      - name: metrics-server
        image: k8s.gcr.io/metrics-server/metrics-server:v0.3.7
        imagePullPolicy: IfNotPresent
        args:
          - --cert-dir=/tmp
          - --secure-port=4443
        ports:
        - name: main-port
          containerPort: 4443
          protocol: TCP
        securityContext:
          readOnlyRootFilesystem: true
          runAsNonRoot: true
          runAsUser: 1000
        volumeMounts:
        - name: tmp-dir
          mountPath: /tmp
      nodeSelector:
        kubernetes.io/os: linux
---
apiVersion: v1
kind: Service
metadata:
  name: metrics-server
  namespace: kube-system
  labels:
    kubernetes.io/name: "Metrics-server"
    kubernetes.io/cluster-service: "true"
spec:
  selector:
    k8s-app: metrics-server
  ports:
  - port: 443
    protocol: TCP
    targetPort: main-port
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: system:metrics-server
rules:
- apiGroups:
  - ""
  resources:
  - pods
  - nodes
  - nodes/stats
  - namespaces
  - configmaps
  verbs:
  - get
  - list
  - watch
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata:
  name: system:metrics-server
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: ClusterRole
  name: system:metrics-server
subjects:
- kind: ServiceAccount
  name: metrics-server
  namespace: kube-system
```

</details>

Links:

- [Curso Alura: Kubernetes, deployments, volumes e escalabilidade](https://cursos.alura.com.br/course/kubernetes-deployments-volumes-escalabilidade/task/80509)
- [Vertical Pod Autoscaler](https://github.com/kubernetes/autoscaler/tree/master/vertical-pod-autoscaler)

```mermaid
flowchart LR
    M[metrics-server] --> H[HPA]
    H -- ajusta réplicas --> D[Deployment]
    D --> P[Pods]
    P -- uso de CPU --> M
```

### 10. Helm

O **Helm** é um gerenciador de pacotes para clusters Kubernetes. Imagine uma aplicação com vários arquivos de manifesto:

![Vários arquivos YAML que compõem uma aplicação](assets/image-20211128091344881.png)

Nesse caso teríamos que dar 5 `kubectl apply -f` para fazer o deploy, ou seja, controlar o processo manualmente. O Helm foi criado para resolver isso.

**Chart**: pense em um pacote versionado que contém todos os arquivos `.yaml` daquela versão.

![Estrutura de pastas de um chart do Helm](assets/image-20211128091657361.png)

![Exemplo de chart do Helm](assets/image-20211128091727836.png)

Comandos básicos (complemento; *confirmar* na doc do Helm):

```shell title="comandos básicos do helm"
# Repositórios de charts
helm repo add <nome> <url>
helm repo update

# Instala um chart (cria uma "release")
helm install <release> <chart>

# Lista as releases
helm list

# Atualiza e volta uma versão
helm upgrade <release> <chart>
helm rollback <release> <revisão>

# Remove a release
helm uninstall <release>

# Cria o esqueleto de um chart e gera os manifestos sem aplicar
helm create <nome-do-chart>
helm template <release> <chart>
```

## Comandos úteis

| Comando | O que faz |
| ------- | --------- |
| `kubectl get nodes` | Lista os nós criados |
| `minikube service <nome-do-serviço>` | Abre um service no navegador |
| `kubectl get pods` | Lista pods |
| `kubectl get pods -o wide` | Lista pods com detalhes (IP, nó) |
| `kubectl get pods --watch` | Acompanha o status dos pods |
| `kubectl run <nome-pod> --image=<imagem>:<versão>` | Cria um pod (ex.: `kubectl run nginx-pod --image=nginx:latest`) |
| `kubectl describe pod <nome-pod>` | Descreve um pod (ex.: `kubectl describe pod nginx-pod`) |
| `kubectl edit pod <nome-pod>` | Edita o pod |
| `kubectl delete pod <nome-pod>` | Apaga um pod |
| `kubectl delete pods --all` | Apaga todos os pods do namespace |
| `kubectl exec -it <pod> -- bash` | Entra no container em modo interativo |
| `kubectl exec -it <pod> --container <container> -- bash` | Entra em um container específico quando há mais de um |
| `kubectl proxy --port=8085` | Acessa a API do Kubernetes em `localhost:8085/apis` |
| `kubectl logs -f --selector <label> -n <namespace>` | Segue os logs dos pods com a label |

Para sair do container, use `Ctrl+D`. Exemplo de logs por label:

```shell title="logs por label"
kubectl logs --selector app=ucontas-api -n ucontas-app
```

## Dicas e armadilhas

- `kubectl describe` precisa do tipo do recurso: `kubectl describe pod nginx-pod`, e não só o nome.
- `kubectl proxy --port=8085` (a flag é `--port`, não `--porta`).
- Antes de rodar qualquer `delete --all`, confira o contexto e o namespace (`kubectl config current-context`).
- No NodePort, a porta tem que estar entre 30000 e 32767.
- O IP de um pod muda quando ele é recriado; para um endereço estável use um Service.

## Referências

- [Documentação do Kubernetes](https://kubernetes.io/docs/home/)
- [Minikube](https://minikube.sigs.k8s.io/docs/start/)
- [Volumes](https://kubernetes.io/docs/concepts/storage/volumes/)
- [Probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/)
- [Metrics Server](https://github.com/kubernetes-sigs/metrics-server)
- [Helm](https://helm.sh/docs/)
