# SurveyService

Мікросервісний сервіс опитувань. Навчальний проєкт для лабораторних робіт
з дисципліни «Технології DevOps».

| Лабораторна | Тема | Де дивитися |
|---|---|---|
| №1 | Контейнеризація мікросервісів | `Dockerfile`, `docker-compose.yml` |
| №2 | Continuous Integration | `.github/workflows/ci.yml`, [`docs/lab2-ci.md`](docs/lab2-ci.md) |
| №3 | Розгортання в Kubernetes | `k8s/`, [`docs/lab3-report.md`](docs/lab3-report.md) |
| №4 | Пакування в Helm-чарт | `charts/surveyservice/`, [`charts/surveyservice/README.md`](charts/surveyservice/README.md) |
| №5 | GitOps з Argo CD | окремий репозиторій [surveyservice-gitops](https://github.com/NatalieShostak6/surveyservice-gitops) |
| №6 | Progressive delivery: canary з Argo Rollouts | [surveyservice-gitops](https://github.com/NatalieShostak6/surveyservice-gitops): `argocd-apps/argo-rollouts.yaml`, `charts/surveyservice/templates/rollout.yaml` |

---

## Архітектура

```
                    ┌──────────────┐
   браузер ────────▶│   frontend   │  nginx :8080
                    │  (статика +  │
                    │    проксі)   │
                    └──────┬───────┘
                           │
              ┌────────────┴────────────┐
              ▼                         ▼
      ┌───────────────┐         ┌───────────────┐
      │   poll-api    │         │   vote-api    │
      │     :3001     │         │     :3002     │
      │  опитування   │         │  голосування  │
      └───────┬───────┘         └───┬───────┬───┘
              │                     │       │
              └──────────┬──────────┘       │
                         ▼                  ▼
                 ┌───────────────┐  ┌──────────────┐
                 │  PostgreSQL   │  │    Redis     │
                 │     :5432     │  │    :6379     │
                 └───────────────┘  └──────────────┘
```

| Сервіс      | Технологія          | Призначення                                     |
|-------------|---------------------|-------------------------------------------------|
| `poll-api`  | Node.js 22, Express | Створення, читання та видалення опитувань       |
| `vote-api`  | Node.js 22, Express | Приймання голосів, дедуплікація, підрахунок     |
| `frontend`  | nginx, vanilla JS   | Веб-інтерфейс і зворотний проксі на обидва API  |
| `postgres`  | PostgreSQL 16       | Сховище опитувань, варіантів і голосів          |
| `redis`     | Redis 7             | Позначки голосування та кеш результатів         |

### Розподіл відповідальності

`poll-api` володіє таблицями `polls` і `options`, `vote-api` — таблицею
`votes`. Сервіси не викликають один одного: `vote-api` читає опитування
безпосередньо з бази, що для навчального проєкту простіше за HTTP-виклик
і не створює циклічної залежності між контейнерами.

### Як працює захист від повторного голосування

Два рівні:

1. **Redis** — ключ `vote:{pollId}:{voterHash}`, який ставиться через
   `SET NX`. Відсікає більшість повторів, не доходячи до бази.
2. **PostgreSQL** — унікальне обмеження `UNIQUE (poll_id, voter_hash)`.
   Остаточне джерело істини: навіть якщо Redis вимкнений або впав,
   проголосувати двічі неможливо.

`voterHash` — це SHA-256 від комбінації `pollId + IP + User-Agent + сіль`.
Сира IP-адреса в базу не потрапляє, а різні опитування дають різні хеші,
тож зв'язати голоси одного відвідувача між опитуваннями не вийде.

---

## Запуск (лабораторна №1)

Потрібен лише Docker з плагіном Compose.

```bash
cp .env.example .env        # необов'язково, значення за замовчуванням працюють
docker compose up --build
```

Відкрити <http://localhost:8080>.

Зупинка:

```bash
docker compose down         # зупинити
docker compose down -v      # зупинити й стерти дані БД
```

> Схема бази застосовується автоматично при першому старті — PostgreSQL
> виконує файли з `db/init/` лише на порожньому томі. Якщо ви змінили
> схему, перезапустіть стек з `docker compose down -v`.

---

## Тести

Юніт-тести не потребують жодної інфраструктури — запускаються будь-де:

```bash
cd poll-api && npm install && npm test     # 17 тестів
cd vote-api && npm install && npm test     # 24 тести
cd frontend && npm install && npm test     #  8 тестів
```

Інтеграційні тести потребують бази:

```bash
docker compose up -d postgres redis

cd poll-api
DATABASE_URL=postgres://survey:survey@localhost:5432/surveydb npm run test:integration

cd ../vote-api
DATABASE_URL=postgres://survey:survey@localhost:5432/surveydb \
REDIS_URL=redis://localhost:6379 npm run test:integration
```

Разом: **49 юніт-тестів** і **16 інтеграційних**.

Статичний аналіз (лабораторна №2):

```bash
cd poll-api && npm run lint
cd vote-api && npm run lint
cd frontend && npm run lint
```

---

## CI/CD (лабораторна №2)

Пайплайн: `.github/workflows/ci.yml`. Запускається при Pull Request,
push у `main` і push тега `v*`.

```
  node-services (матриця: poll-api, vote-api) ─┐
  frontend                                     ─┤─▶ images ──▶ publish
  dockerfiles (hadolint × 3)                   ─┘  збірка +    ghcr.io
                                                   Trivy       (лише push)
```

| Завдання | Що робить |
|---|---|
| `node-services` | ESLint → packaging → юніт-тести → інтеграційні тести проти справжніх PostgreSQL і Redis |
| `frontend` | ESLint → збірка статики → тести → перевірка `nginx -t` |
| `dockerfiles` | hadolint для всіх трьох Dockerfile |
| `images` | збірка образів + сканування Trivy, без публікації |
| `publish` | публікація в ghcr.io, лише для push |

Налаштування Branch Protection, демонстрація заблокованого PR і чекліст
до здачі — у [`docs/lab2-ci.md`](docs/lab2-ci.md).

Опубліковані образи:

```
ghcr.io/natalieshostak6/surveyservice-poll-api
ghcr.io/natalieshostak6/surveyservice-vote-api
ghcr.io/natalieshostak6/surveyservice-frontend
```

Теги: повний SHA коміту, `build-<номер запуску>`, `latest` (лише для
`main`) і `1.0.0` при push тега `v1.0.0`.

---

## Kubernetes (лабораторна №3)

### Порядок розгортання

```bash
# 1. кластер
minikube start --driver=docker
minikube addons enable metrics-server
minikube addons enable ingress

# 2. образи двох версій + завантаження в minikube
./scripts/build-images.sh

# 3. розгортання однією командою
kubectl apply -f k8s/

# 4. дочекатися готовності
kubectl wait --for=condition=available --timeout=180s \
  deployment --all -n surveyservice

# 5. відкрити
minikube service frontend -n surveyservice
```

Застосунок доступний двома шляхами:

- **NodePort** — `http://$(minikube ip):30080`
- **Ingress** — `http://surveyservice.local` (додайте
  `$(minikube ip) surveyservice.local` у `/etc/hosts`)

### Склад каталогу `k8s/`

По одному об'єкту на файл. Числові префікси визначають порядок
застосування: `kubectl apply -f k8s/` обробляє файли за алфавітом, тому
namespace створюється першим, Service'и — раніше за Deployment'и (nginx у
поді `frontend` резолвить імена бекендів ще при читанні конфігурації).

```
k8s/
├── 00-namespace.yaml                  Namespace surveyservice
├── 01-configmap.yaml                  параметри застосунку
├── 02-secret.yaml                     чутливі параметри
├── 03-postgres-init-configmap.yaml    схема БД
├── 04-postgres-pvc.yaml               том PostgreSQL, 1Gi
├── 05-redis-pvc.yaml                  том Redis, 512Mi
├── 10-postgres-service.yaml           ClusterIP
├── 11-redis-service.yaml              ClusterIP
├── 12-poll-api-service.yaml           ClusterIP :3001
├── 13-vote-api-service.yaml           ClusterIP :3002
├── 14-frontend-service.yaml           NodePort :30080
├── 20-postgres-deployment.yaml        1 репліка, Recreate
├── 21-redis-deployment.yaml           1 репліка, Recreate
├── 22-poll-api-deployment.yaml        2 репліки, RollingUpdate
├── 23-vote-api-deployment.yaml        2 репліки, RollingUpdate
├── 24-frontend-deployment.yaml        2 репліки, RollingUpdate
└── 30-ingress.yaml                    Ingress surveyservice.local
```

У `postgres` і `redis` одна репліка свідомо: том `ReadWriteOnce`
монтується лише одним подом, а дві копії PostgreSQL над одним каталогом
даних пошкодили б базу.

### Параметри ConfigMap

Файл `k8s/01-configmap.yaml`, об'єкт `surveyservice-config`:

| Параметр | Значення | Хто читає | Призначення |
|---|---|---|---|
| `POSTGRES_HOST` | `postgres` | обидва API | DNS-ім'я Service бази |
| `POSTGRES_PORT` | `5432` | обидва API | порт бази |
| `POSTGRES_DB` | `surveydb` | обидва API, postgres | ім'я бази |
| `POSTGRES_USER` | `survey` | обидва API, postgres | користувач бази |
| `REDIS_URL` | `redis://redis:6379` | `vote-api` | адреса Redis |
| `RESULTS_CACHE_SECONDS` | `5` | `vote-api` | скільки кешувати результати |
| `VOTE_TTL_SECONDS` | `2592000` | `vote-api` | строк позначки «вже голосував» |
| `PG_POOL_MAX` | `5` | обидва API | розмір пулу з'єднань на под |

### Параметри Secret

Файл `k8s/02-secret.yaml`, об'єкт `surveyservice-secret`:

| Параметр | Хто читає | Призначення |
|---|---|---|
| `POSTGRES_PASSWORD` | обидва API, postgres | пароль користувача `survey` |
| `VOTE_SALT` | `vote-api` | сіль для хешування ідентифікатора виборця |

> **Важливо.** Значення в `02-secret.yaml` — навчальні, не від робочих
> систем. Secret у Kubernetes за замовчуванням лише закодований у base64,
> а не зашифрований: будь-хто з доступом до namespace може його
> прочитати. У реальному розгортанні сюди підключають External Secrets
> Operator, Sealed Secrets або Vault, а сам файл у git не комітять.

`DATABASE_URL` не зберігається ніде: він збирається в манифесті з
параметрів ConfigMap і Secret через підстановку `$(VAR)` — див.
`22-poll-api-deployment.yaml`.

### Перевірити, що параметри дійшли до контейнера

```bash
kubectl exec -n surveyservice deploy/vote-api -- \
  printenv POSTGRES_HOST RESULTS_CACHE_SECONDS VOTE_SALT DATABASE_URL
```

### Проби

| Сервіс | liveness | readiness |
|---|---|---|
| `poll-api`, `vote-api` | `GET /health/live` | `GET /health/ready` |
| `frontend` | `GET /healthz` | `GET /healthz` |
| `postgres` | `pg_isready` | `pg_isready` |
| `redis` | `redis-cli ping` | `redis-cli ping` |

Розділення не формальне: `liveness` навмисно не торкається бази, бо
перезапуск пода не відновить недоступну PostgreSQL — лише подовжить
простій. `readiness` базу перевіряє: под без бази треба вивести з
балансування, але не вбивати. У `frontend` проба віддається самим nginx,
без звернення до бекендів, щоб падіння API не перезапускало под з
інтерфейсом, який насправді живий.

### Версії образів

Версія «запікається» в образ при збірці (`--build-arg APP_VERSION`), тому
кожен сервіс віддає її з `/version`:

```bash
curl -s "http://$(minikube ip):30080/api/version/poll"
# {"service":"poll-api","version":"1.0.0","commit":"abc1234","pod":"poll-api-7d9f..."}
```

Поле `pod` приходить із метаданих Kubernetes (`fieldRef`) і показує, між
якими репліками Service розподіляє трафік. Версії всіх трьох сервісів
видно й у підвалі сторінки в браузері — найзручніший спосіб спостерігати
rolling update.

Повний набір команд для демонстрації життєвого циклу, відкату та
діагностики — у [`docs/lab3-report.md`](docs/lab3-report.md).

---

## Helm (лабораторна №4)

Ті самі об'єкти, що й у `k8s/`, зібрані в чарт `charts/surveyservice/`
з параметрами для двох середовищ. Чарт ставиться на чистий кластер однією
командою: образи беруться з ghcr.io, namespace створює Helm.

```powershell
# dev: по 1 репліці, образи build-9, без Ingress
helm install survey ./charts/surveyservice -n surveyservice --create-namespace `
  -f ./charts/surveyservice/values-dev.yaml

# prod: по 3 репліки, образи 1.0.0, Ingress surveyservice.local
helm upgrade survey ./charts/surveyservice -n surveyservice `
  -f ./charts/surveyservice/values-prod.yaml

helm test survey -n surveyservice --logs
helm uninstall survey -n surveyservice
```

Таблиця параметрів, різниця між `version` і `appVersion`, пріоритет
значень, хук і тест релізу — у
[`charts/surveyservice/README.md`](charts/surveyservice/README.md).

---

## GitOps з Argo CD (лабораторна №5)

Опис розгортання винесено в окремий репозиторій конфігурації
[NatalieShostak6/surveyservice-gitops](https://github.com/NatalieShostak6/surveyservice-gitops):
там лежать копія чарта з `charts/surveyservice/`, файл значень для minikube
і об'єкти `Application` для Argo CD. Кластер приводить до описаного в Git
стану сам Argo CD, без `helm upgrade --install`.

Цей репозиторій відповідає за код і образи, репозиторій конфігурації — за
те, яка версія розгорнута:

1. зміна коду → PR → злиття в `main`;
2. git-тег `vX.Y.Z` → CI публікує образи `ghcr.io/natalieshostak6/surveyservice-*:X.Y.Z`;
3. у `surveyservice-gitops` змінюється `image.tag` в `envs/minikube/values.yaml`,
   commit і push → Argo CD сам перерозгортає застосунок.

Версію видно в бейджі поруч із заголовком сторінки, у підвалі сторінки
і в `/version` кожного сервісу. Чарт у `charts/surveyservice/` цього
репозиторію лишається як результат лабораторної №4; розгортанням керує
його копія в `surveyservice-gitops`.

### Поступовий реліз (лабораторна №6)

У `surveyservice-gitops` poll-api, vote-api і frontend розгортаються
об'єктами `Rollout` (Argo Rollouts) зі стратегією canary: нова версія
спершу отримує 25 % подів і чекає ручного `promote`, далі 50 % і 75 % з
паузами по 30 с. Реліз можна скасувати `abort` на будь-якому кроці.

З версії 1.2.0 підвал сторінки показує не лише версію кожного API, а й
под, що відповів: `poll-api 1.2.0 (64b7cb499f-ff9dh)` — хеш ReplicaSet і
id пода. Під час canary видно, що запити потрапляють на поди обох версій.

---

## API

### poll-api

| Метод    | Шлях             | Опис                                  |
|----------|------------------|---------------------------------------|
| `GET`    | `/health`        | Стан сервісу та доступність БД        |
| `GET`    | `/health/live`   | Liveness-проба (бази не торкається)   |
| `GET`    | `/health/ready`  | Readiness-проба (перевіряє БД)        |
| `GET`    | `/version`       | Версія образу, коміт, ім'я пода       |
| `POST`   | `/polls`         | Створити опитування                   |
| `GET`    | `/polls`         | Список опитувань                      |
| `GET`    | `/polls/:id`     | Опитування з варіантами відповіді     |
| `DELETE` | `/polls/:id`     | Видалити опитування                   |

```bash
curl -X POST localhost:3001/polls \
  -H 'content-type: application/json' \
  -d '{"question":"Улюблена БД?","options":["PostgreSQL","MySQL","SQLite"]}'
```

### vote-api

| Метод  | Шлях                | Опис                           |
|--------|---------------------|--------------------------------|
| `GET`  | `/health`           | Стан сервісу, БД і Redis       |
| `GET`  | `/health/live`      | Liveness-проба                 |
| `GET`  | `/health/ready`     | Readiness-проба                |
| `GET`  | `/version`          | Версія образу, коміт, ім'я пода |
| `POST` | `/votes`            | Віддати голос                  |
| `GET`  | `/results/:pollId`  | Поточні результати             |

```bash
curl -X POST localhost:3002/votes \
  -H 'content-type: application/json' \
  -d '{"pollId":"<uuid>","optionId":"<uuid>"}'
```

Повторний голос повертає `409`. Відсотки в результатах розподіляються
методом найбільшого залишку, тому їхня сума завжди рівно 100 %.

---

## Змінні оточення

| Змінна                  | За замовчуванням         | Сервіс     |
|-------------------------|--------------------------|------------|
| `DATABASE_URL`          | —                        | обидва API |
| `REDIS_URL`             | `redis://localhost:6379` | `vote-api` |
| `VOTE_SALT`             | `local-dev-salt`         | `vote-api` |
| `VOTE_TTL_SECONDS`      | `2592000` (30 днів)      | `vote-api` |
| `RESULTS_CACHE_SECONDS` | `5`                      | `vote-api` |
| `PG_POOL_MAX`           | `10`                     | обидва API |
| `PORT`                  | `3001` / `3002`          | обидва API |
| `APP_VERSION`           | `dev`                    | усі три    |
| `GIT_COMMIT`            | `unknown`                | усі три    |
| `POD_NAME`              | `local`                  | обидва API |

Повний перелік для docker compose — у `.env.example`.

---

## Структура репозиторію

```
SurveyService/
├── .github/workflows/ci.yml   пайплайн CI/CD            (лаб. №2)
├── docker-compose.yml         піднімає весь стек        (лаб. №1)
├── .env.example
├── .trivyignore               виключення для сканера    (лаб. №2)
├── db/init/01-schema.sql      схема + демонстраційні дані
├── k8s/                       манифести Kubernetes      (лаб. №3)
├── charts/surveyservice/      Helm-чарт                 (лаб. №4)
├── scripts/
│   ├── build-images.sh        збірка версій 1.0.0 і 1.1.0
│   └── sync-schema-configmap.sh
├── docs/
│   ├── lab2-ci.md             налаштування CI, захист гілки
│   └── lab3-report.md         команди та звіт для Kubernetes
├── poll-api/                  Dockerfile, eslint.config.js, src/, tests/
├── vote-api/                  Dockerfile, eslint.config.js, src/, tests/
└── frontend/                  Dockerfile, nginx.conf, public/, tests/
```
