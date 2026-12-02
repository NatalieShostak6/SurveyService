# Лабораторна робота №3 — розгортання в Kubernetes

Покрокові команди для всіх пунктів умови. Виконуйте послідовно й
вставляйте вивід у відведені місця — це і буде звіт (пункт 8c).

Усі команди працюють з namespace `surveyservice`. Щоб не писати `-n`
щоразу, можна зафіксувати його для поточного контексту:

```bash
kubectl config set-context --current --namespace=surveyservice
```

У звіті `-n surveyservice` лишено явно — так однозначно видно, що жоден
об'єкт не створюється в `default`.

---

## Пункт 1. Підготувати образ застосунку

Дві версії всіх трьох образів збирає один скрипт:

```bash
cd SurveyService
./scripts/build-images.sh
```

Він збирає `1.0.0` і `1.1.0`, передаючи версію як `--build-arg APP_VERSION`,
і завантажує образи в minikube (`minikube image load`). Тег `latest` не
створюється — пункт 1c умови.

Перевірка:

```bash
docker images --filter 'reference=surveyservice-*'
minikube image ls | grep surveyservice
```

```
# вивід:

```

**Чим відрізняються версії.** Версія «запікається» в образ як змінна
оточення `APP_VERSION`, і кожен сервіс віддає її з `/version`. Саме цю
відповідь спостерігаємо під час rolling update — ніяких інших змін між
`1.0.0` і `1.1.0` немає, і це свідомо: демонстрації оновлення потрібна
помітна різниця, а не новий функціонал.

> **Варіант з реєстром.** Якщо берете образи з ghcr.io (опубліковані
> лабораторною №2), замініть `image:` у файлах `k8s/22-*.yaml`,
> `k8s/23-*.yaml`, `k8s/24-*.yaml` на
> `ghcr.io/natalieshostak6/surveyservice-<сервіс>:1.0.0`. Для приватного пакета
> знадобиться ще Secret типу `docker-registry` і `imagePullSecrets`.

---

## Пункт 2. Розгорнути локальний кластер

```bash
# a) встановлення (Linux; для Windows/macOS див. minikube.sigs.k8s.io/docs/start)
curl -LO https://storage.googleapis.com/minikube/releases/latest/minikube-linux-amd64
sudo install minikube-linux-amd64 /usr/local/bin/minikube

curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
sudo install kubectl /usr/local/bin/kubectl

# b) запуск кластера з драйвером docker
minikube start --driver=docker

# c) стан вузла та системних подів
kubectl get nodes -o wide
kubectl get pods -n kube-system

# d) доповнення
minikube addons enable metrics-server
minikube addons enable ingress
minikube addons list | grep -E 'metrics-server|ingress'
```

```
# вивід kubectl get nodes -o wide:

# вивід kubectl get pods -n kube-system:

```

---

## Пункт 3. Namespace проєкту

Namespace описаний у `k8s/00-namespace.yaml` і створюється разом з усім
іншим. Окремо створювати не потрібно.

```bash
kubectl get namespace surveyservice
kubectl describe namespace surveyservice
```

---

## Пункт 4. Манифести

Усі в каталозі `k8s/`, по одному об'єкту на файл:

| Файл | Об'єкт | Пункт умови |
|---|---|---|
| `00-namespace.yaml` | Namespace | 3 |
| `01-configmap.yaml` | ConfigMap (5 параметрів) | 4d |
| `02-secret.yaml` | Secret (2 параметри) | 4e |
| `03-postgres-init-configmap.yaml` | ConfigMap зі схемою БД | — |
| `04-postgres-pvc.yaml` | PersistentVolumeClaim 1Gi | 4g |
| `05-redis-pvc.yaml` | PersistentVolumeClaim 512Mi | 4g |
| `10-postgres-service.yaml` | Service ClusterIP | 4c |
| `11-redis-service.yaml` | Service ClusterIP | 4c |
| `12-poll-api-service.yaml` | Service ClusterIP | 4c |
| `13-vote-api-service.yaml` | Service ClusterIP | 4c |
| `14-frontend-service.yaml` | Service NodePort 30080 | 4c, 4f |
| `20-postgres-deployment.yaml` | Deployment (1 репліка) | 4b |
| `21-redis-deployment.yaml` | Deployment (1 репліка) | 4b |
| `22-poll-api-deployment.yaml` | Deployment (2 репліки) | 4b |
| `23-vote-api-deployment.yaml` | Deployment (2 репліки) | 4b |
| `24-frontend-deployment.yaml` | Deployment (2 репліки) | 4b |
| `30-ingress.yaml` | Ingress | 4f |

Числові префікси визначають порядок застосування: `kubectl apply -f k8s/`
обробляє файли за алфавітом. Service'и (10–14) описані раніше за
Deployment'и (20–24) не випадково: nginx у поді `frontend` резолвить імена
`poll-api` і `vote-api` ще при читанні конфігурації, тому Service має
існувати раніше.

**Чому в postgres і redis одна репліка.** Том `ReadWriteOnce` монтується
лише одним подом, а дві копії PostgreSQL над одним каталогом даних
пошкодили б базу. Вимога «не менше 2 реплік» виконана для сервісів самого
застосунку: `poll-api`, `vote-api`, `frontend`.

---

## Пункт 5. Розгорнути застосунок

### a) Однією командою з каталогу

```bash
kubectl apply -f k8s/
```

```
# вивід:

```

Дочекатися готовності:

```bash
kubectl wait --for=condition=available --timeout=180s \
  deployment --all -n surveyservice
```

> Перший старт довший: PostgreSQL виконує схему з ConfigMap, а поди API
> не проходять readiness-пробу, поки база не готова. Це нормально й добре
> видно командою `kubectl get pods -n surveyservice -w`.

### b) Перелік створених об'єктів

```bash
kubectl get all -n surveyservice
kubectl get pods,deploy,rs,svc,pvc,configmap,secret,ingress -n surveyservice
kubectl get pods -n surveyservice -o wide
```

```
# вивід:

```

### c) Відкрити застосунок у браузері

Через NodePort (простіший шлях):

```bash
minikube service frontend -n surveyservice
# або вручну:
echo "http://$(minikube ip):30080"
```

Через Ingress:

```bash
echo "$(minikube ip) surveyservice.local" | sudo tee -a /etc/hosts
# відкрити http://surveyservice.local

# без правки /etc/hosts:
curl -H 'Host: surveyservice.local' http://$(minikube ip)/healthz
```

У браузері: створіть опитування, проголосуйте, подивіться результати.
У підвалі сторінки — стан обох API і версії всіх трьох сервісів.

```
# скриншот сторінки:

```

### d) Показати, що ConfigMap і Secret потрапили в контейнер

```bash
# параметри з ConfigMap
kubectl exec -n surveyservice deploy/vote-api -- \
  printenv POSTGRES_HOST POSTGRES_DB RESULTS_CACHE_SECONDS VOTE_TTL_SECONDS PG_POOL_MAX

# параметри з Secret
kubectl exec -n surveyservice deploy/vote-api -- printenv VOTE_SALT

# рядок підключення, зібраний із ConfigMap + Secret через підстановку $(VAR)
kubectl exec -n surveyservice deploy/vote-api -- printenv DATABASE_URL
```

```
# вивід:

```

Звідки саме прийшло кожне значення:

```bash
kubectl get configmap surveyservice-config -n surveyservice -o yaml
kubectl get secret surveyservice-secret -n surveyservice -o yaml

# Secret зберігається в base64 — декодувати:
kubectl get secret surveyservice-secret -n surveyservice \
  -o jsonpath='{.data.VOTE_SALT}' | base64 -d; echo
```

Можна показати і зв'язок навпаки — які змінні описані в манифесті:

```bash
kubectl describe deployment vote-api -n surveyservice | grep -A 30 'Environment'
```

---

## Пункт 6. Керування життєвим циклом

### a) Самовідновлення

```bash
kubectl get pods -n surveyservice -l app.kubernetes.io/name=poll-api

# видалити один под
POD=$(kubectl get pod -n surveyservice -l app.kubernetes.io/name=poll-api \
  -o jsonpath='{.items[0].metadata.name}')
kubectl delete pod "$POD" -n surveyservice

# ReplicaSet одразу створює новий — у колонці AGE видно щойно створений под
kubectl get pods -n surveyservice -l app.kubernetes.io/name=poll-api
```

```
# вивід до і після:

```

Хто саме створив новий под:

```bash
kubectl get events -n surveyservice --sort-by=.lastTimestamp | tail -10
```

### b) Масштабування та розподіл трафіку

```bash
kubectl scale deployment/poll-api --replicas=4 -n surveyservice
kubectl get pods -n surveyservice -l app.kubernetes.io/name=poll-api -o wide
```

Кожен под віддає своє ім'я в `/version` (поле `pod`), тому розподіл
трафіку між репліками видно прямо:

```bash
URL="http://$(minikube ip):30080/api/version/poll"
for i in $(seq 40); do curl -s "$URL"; echo; done \
  | grep -o '"pod":"[^"]*"' | sort | uniq -c
```

```
# вивід — очікуються всі 4 поди з приблизно рівною кількістю запитів:

```

Повернути назад:

```bash
kubectl scale deployment/poll-api --replicas=2 -n surveyservice
```

### c) Оновлення (rolling update)

Спочатку запустіть у **окремому терміналі** перевірку доступності —
вона знадобиться для пункту 6e:

```bash
URL="http://$(minikube ip):30080/api/version/poll"
while true; do
  code=$(curl -s -o /tmp/v -w '%{http_code}' "$URL")
  echo "$(date +%T) HTTP $code $(cat /tmp/v)"
  sleep 0.3
done
```

У головному терміналі:

```bash
# підпис ревізії, щоб у історії було видно причину зміни
kubectl annotate deployment/poll-api -n surveyservice \
  kubernetes.io/change-cause="перехід на 1.1.0" --overwrite

kubectl set image deployment/poll-api \
  poll-api=surveyservice-poll-api:1.1.0 -n surveyservice

# процес оновлення
kubectl rollout status deployment/poll-api -n surveyservice
kubectl get pods -n surveyservice -l app.kubernetes.io/name=poll-api -w
```

```
# вивід rollout status:

```

Те саме для решти сервісів (на `frontend` зміну видно в браузері):

```bash
kubectl annotate deployment/frontend -n surveyservice \
  kubernetes.io/change-cause="перехід на 1.1.0" --overwrite
kubectl set image deployment/frontend \
  frontend=surveyservice-frontend:1.1.0 -n surveyservice
kubectl rollout status deployment/frontend -n surveyservice
```

### d) Історія оновлень та відкат

```bash
kubectl rollout history deployment/poll-api -n surveyservice
kubectl rollout history deployment/poll-api -n surveyservice --revision=2

# відкат до попередньої ревізії
kubectl rollout undo deployment/poll-api -n surveyservice
kubectl rollout status deployment/poll-api -n surveyservice

# переконатися, що повернулася версія 1.0.0
kubectl get deployment poll-api -n surveyservice \
  -o jsonpath='{.spec.template.spec.containers[0].image}'; echo
curl -s "http://$(minikube ip):30080/api/version/poll"; echo
```

```
# вивід history і перевірка версії після відкату:

```

Відкат до конкретної ревізії:

```bash
kubectl rollout undo deployment/poll-api --to-revision=2 -n surveyservice
```

### e) Доступність під час оновлення

У терміналі з циклом з пункту 6c **усі** відповіді мають бути `HTTP 200` —
жодного `000`, `502` чи `503`. Поле `version` при цьому перемикається з
`1.0.0` на `1.1.0`: частина запитів ще потрапляє на старі поди, частина —
вже на нові.

Так працює завдяки двом налаштуванням у манифесті:

- `maxUnavailable: 0` — старий под не вимикається, поки новий не пройде
  readiness-пробу;
- `readinessProbe` на `/health/ready` — под отримує трафік лише коли
  справді готовий його обслуговувати.

```
# фрагмент виводу циклу під час оновлення (видно зміну версії без жодної помилки):

```

---

## Пункт 7. Діагностика

### a) Неіснуючий тег образу

```bash
kubectl set image deployment/poll-api \
  poll-api=surveyservice-poll-api:9.9.9 -n surveyservice

kubectl get pods -n surveyservice -l app.kubernetes.io/name=poll-api
```

```
# очікується ErrImagePull, згодом ImagePullBackOff:

```

> Зверніть увагу: завдяки `maxUnavailable: 0` старі поди продовжують
> працювати, і застосунок **не падає** — зламана лише спроба оновлення.
> Це теж варто показати: `curl` далі повертає 200.

### b) Знайти причину

```bash
POD=$(kubectl get pod -n surveyservice -l app.kubernetes.io/name=poll-api \
  --field-selector=status.phase=Pending -o jsonpath='{.items[0].metadata.name}')

kubectl describe pod "$POD" -n surveyservice
```

У виводі дивимось:

- `State: Waiting`, `Reason: ImagePullBackOff`
- секцію `Events` у кінці — там рядок
  `Failed to pull image "surveyservice-poll-api:9.9.9"`

Події окремо:

```bash
kubectl get events -n surveyservice --sort-by=.lastTimestamp | tail -15
kubectl get events -n surveyservice --field-selector type=Warning
```

```
# вивід describe (секція Events) і get events:

```

### c) Логи та вхід у контейнер

```bash
# логи робочого пода
kubectl logs deploy/poll-api -n surveyservice

# логи конкретного пода, у режимі стеження
kubectl logs -f "$POD" -n surveyservice

# логи попереднього запуску контейнера (якщо був перезапуск)
kubectl logs "$POD" -n surveyservice --previous

# інтерактивний вхід у контейнер
kubectl exec -it deploy/poll-api -n surveyservice -- sh

# всередині контейнера:
#   printenv | sort
#   wget -qO- localhost:3001/version
#   wget -qO- localhost:3001/health/ready
#   exit
```

```
# вивід логів і сесія в контейнері:

```

### d) Виправити помилку

```bash
# варіант 1: відкат останньої зміни
kubectl rollout undo deployment/poll-api -n surveyservice

# варіант 2: явно вказати коректний тег
kubectl set image deployment/poll-api \
  poll-api=surveyservice-poll-api:1.1.0 -n surveyservice

kubectl rollout status deployment/poll-api -n surveyservice
kubectl get pods -n surveyservice
curl -s "http://$(minikube ip):30080/api/version/poll"; echo
```

```
# підтвердження, що застосунок у робочому стані:

```

---

## Пункт 8. Оформлення

- [ ] каталог `k8s/` закомічено в репозиторій
- [ ] у `README.md` описано порядок розгортання і параметри ConfigMap/Secret
- [ ] цей файл заповнено виводом команд для пунктів 5–7
- [ ] скриншот працюючого застосунку в браузері
- [ ] скриншот стану `ImagePullBackOff`
- [ ] скриншот `kubectl get all -n surveyservice`

---

## Корисне наостанок

```bash
# повне видалення застосунку (разом з даними)
kubectl delete -f k8s/

# видалити лише namespace — усі об'єкти зникнуть разом з ним
kubectl delete namespace surveyservice

# розгорнути з нуля на чистому кластері
minikube delete && minikube start --driver=docker
minikube addons enable metrics-server ingress
./scripts/build-images.sh
kubectl apply -f k8s/

# споживання ресурсів (потребує metrics-server)
kubectl top pods -n surveyservice
kubectl top nodes

# панель керування minikube
minikube dashboard
```

### Якщо щось не працює

| Симптом | Причина й що робити |
|---|---|
| `ErrImagePull` / `ImagePullBackOff` на першому розгортанні | образів немає в minikube: `./scripts/build-images.sh` |
| Поди API у `Running`, але `0/1 READY` | не проходить readiness: база ще піднімається. Перевірити `kubectl logs deploy/poll-api -n surveyservice` |
| Под `postgres` у `CrashLoopBackOff` | том лишився з попереднього розгортання з іншим паролем: `kubectl delete -f k8s/ && kubectl delete pvc --all -n surveyservice` |
| `frontend` перезапускається | Service `poll-api`/`vote-api` ще не існували при старті nginx; після `kubectl apply -f k8s/` він підніметься сам |
| Ingress не відповідає | не увімкнено доповнення: `minikube addons enable ingress` |
| `kubectl top` не працює | не увімкнено `metrics-server`; після включення дані з'являються за хвилину |
