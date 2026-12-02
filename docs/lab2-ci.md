# Лабораторна робота №2 — Continuous Integration

Усе, що потрібно зробити в інтерфейсі GitHub (пайплайн уже в репозиторії),
і що саме показувати при захисті.

---

## 1. Підключити CI/CD до проєкту

Конфігурація пайплайну: **`.github/workflows/ci.yml`**. Інструмент — GitHub
Actions: він не потребує окремого сервера, а статус перевірок показується
прямо в інтерфейсі Pull Request.

Залити проєкт на GitHub:

```bash
cd SurveyService
git init
git add .
git commit -m "Лабораторні 1-3: мікросервіси, CI/CD, Kubernetes"
git branch -M main
git remote add origin https://github.com/NatalieShostak6/SurveyService.git
git push -u origin main
```

Після першого push відкрийте вкладку **Actions** — пайплайн запуститься сам.

**Коли запускається** (секція `on:` у `ci.yml`):

| Подія | Що виконується |
|---|---|
| Pull Request у `main` | усе, крім публікації образів |
| push у `main` | усе, разом із публікацією в ghcr.io |
| push тега `v*` | усе; образ додатково отримує тег версії |
| вручну (`workflow_dispatch`) | усе — зручно для демонстрації |

> **Що показати:** вкладку Actions зі списком запусків і Pull Request, у
> якому внизу видно блок «All checks have passed» з переліченими завданнями.

---

## 2. Збірка та тестування сервісів

Структура пайплайну:

```
  node-services (матриця: poll-api, vote-api) ─┐
  frontend                                     ─┤─▶ images ──▶ publish
  dockerfiles (hadolint × 3)                   ─┘  збірка +    ghcr.io
                                                   Trivy       (лише push)
```

| Завдання | Сервіс | Кроки |
|---|---|---|
| `node-services` | poll-api, vote-api | lint → build → юніт-тести → схема БД → інтеграційні тести |
| `frontend` | frontend | lint → build → тести → перевірка `nginx -t` |
| `dockerfiles` | усі три | hadolint |

**Матриця.** `poll-api` і `vote-api` однотипні (Node.js + Express), тому
описані однією матрицею — умова це прямо дозволяє. `frontend` виділено
окремо: інший стек і інші перевірки.

**Паралельність і незалежність.** `fail-fast: false` у кожній матриці —
падіння `poll-api` не скасовує `vote-api`. Перевірити легко: зламайте тест
в одному сервісі й подивіться, що другий дійде до кінця.

**Кешування залежностей.** `actions/setup-node` з `cache: npm`. Ключ кешу
будується з `package-lock.json` кожного сервісу окремо
(`cache-dependency-path`), тому зміна залежностей одного сервісу не
інвалідує кеш інших. Для шарів Docker — `cache-from/cache-to: type=gha`.

> **Що показати:** у логах другого запуску крок «Встановити залежності»
> проходить за секунди, а в логах `setup-node` видно `Cache restored`.

**Інтеграційні тести** виконуються проти справжніх PostgreSQL і Redis —
GitHub Actions підіймає їх як service containers (секція `services:`),
схема застосовується кроком `psql ... -f db/init/01-schema.sql`.

---

## 3. Статичний аналіз

| Інструмент | Що перевіряє | Де |
|---|---|---|
| ESLint | код обох API | крок «Статичний аналіз» у `node-services` |
| ESLint | браузерний код | крок «Статичний аналіз» у `frontend` |
| hadolint | усі три Dockerfile | окреме завдання `dockerfiles` |
| nginx -t | синтаксис конфігурації | крок у `frontend` |

Усі кроки **блокуючі**: ESLint завершується кодом 1 при будь-якому
порушенні, hadolint налаштований з `failure-threshold: warning`.

Правила ESLint — у `eslint.config.js` кожного сервісу. Перевірити локально:

```bash
cd poll-api && npm run lint
```

> **Що показати:** крок «Статичний аналіз» з червоним хрестиком у
> заблокованому PR (див. пункт 6) і текст помилки в логах.

---

## 4. Збірка контейнерних образів

Завдання `images` має `needs: [node-services, frontend, dockerfiles]` —
стартує лише коли всі перевірки пройшли. Образ **лише збирається** в межах
раннера (`push: false`, `load: true`), публікації тут немає.

Далі образ сканується **Trivy** на вразливості. Крок блокуючий:
`exit-code: 1` для рівнів `CRITICAL` і `HIGH`, з `ignore-unfixed: true` —
вразливості без доступного патча не враховуються.

Останній крок — перевірка, що контейнер справді стартує: образ, який падає
одразу після запуску, не має доходити до реєстру.

> **Якщо Trivy заблокував збірку** через вразливість у базовому образі, яку
> виправити неможливо: додайте її ідентифікатор у `.trivyignore` з
> коментарем — хто, коли і чому. Файл уже є в репозиторії з інструкцією.

---

## 5. Публікація образів у ghcr.io

Завдання `publish`:

- `if: github.event_name == 'push'` — для Pull Request публікації немає;
- автентифікація через `secrets.GITHUB_TOKEN`, який GitHub видає самому
  запуску. **Жодних облікових даних у репозиторії** — саме цього вимагає
  умова. Право на запис дає `permissions: packages: write`;
- імена образів приводяться до нижнього регістру (вимога ghcr.io).

Теги кожного образу:

| Тег | Коли | Призначення |
|---|---|---|
| `<повний SHA коміту>` | завжди | унікальний тег збірки |
| `build-<номер запуску>` | завжди | другий унікальний тег |
| `latest` | лише `main` | останній стан основної гілки |
| `1.0.0` | push тега `v1.0.0` | версія для лабораторної №3 |

Готові образи:

```
ghcr.io/natalieshostak6/surveyservice-poll-api
ghcr.io/natalieshostak6/surveyservice-vote-api
ghcr.io/natalieshostak6/surveyservice-frontend
```

**Перевірка працездатності** (пункт 5 умови):

```bash
# за потреби: echo $GITHUB_TOKEN | docker login ghcr.io -u NatalieShostak6 --password-stdin
docker pull ghcr.io/natalieshostak6/surveyservice-poll-api:latest
docker run --rm -p 3001:3001 ghcr.io/natalieshostak6/surveyservice-poll-api:latest
curl localhost:3001/version
```

Образи з'являються на сторінці профілю у вкладці **Packages**. Щоб
`docker pull` працював без автентифікації: Package settings → Change
visibility → Public.

> **Що показати:** сторінку пакета в ghcr.io з переліком тегів, вивід
> `docker pull` і відповідь `curl localhost:3001/version`.

---

## 6. Захист основної гілки

Налаштовується лише в інтерфейсі — у репозиторії цього файлу немає.

**Settings → Branches → Add branch protection rule**

1. Branch name pattern: `main`
2. ✅ **Require a pull request before merging**
   (за потреби знімiть «Require approvals» — в навчальному репозиторії
   рецензента немає)
3. ✅ **Require status checks to pass before merging**
   → ✅ **Require branches to be up to date before merging**
   → у полі пошуку додайте всі перевірки як обов'язкові:

   ```
   poll-api
   vote-api
   frontend
   hadolint (poll-api)
   hadolint (vote-api)
   hadolint (frontend)
   образ poll-api
   образ vote-api
   образ frontend
   ```

   > Перевірки з'являються у списку лише після того, як хоч раз
   > виконалися. Якщо список порожній — зробіть один PR, дайте пайплайну
   > пройти, і повертайтесь до налаштування.

4. ✅ **Do not allow bypassing the above settings** — щоб заборона
   діяла і для адміністратора (тобто для вас)

Перевірка, що прямий push заблоковано:

```bash
git checkout main
echo "# test" >> README.md
git commit -am "перевірка захисту гілки"
git push
# ! [remote rejected] main -> main (protected branch hook declined)
```

### Демонстрація заблокованого PR

Умова вимагає свідомо зламати перевірку й показати, що злиття неможливе.
Найшвидший варіант — порушення, яке зловить ESLint:

```bash
git checkout -b demo/broken-lint

# додаємо невикористану змінну та порівняння через ==
cat >> vote-api/src/lib/results.js <<'EOF'

// Навмисне порушення для демонстрації блокування PR (лабораторна №2, пункт 6)
const unusedVariable = 'це порушує правило no-unused-vars';
export function brokenHelper(value) {
  if (value == null) {
    return 'правило eqeqeq вимагає ===';
  }
  return value;
}
EOF

git commit -am "demo: навмисне порушення лінту"
git push -u origin demo/broken-lint
```

Далі відкрийте Pull Request. Результат:

- завдання `vote-api` падає на кроці «Статичний аналіз»;
- завдання `poll-api` і `frontend` **проходять** — це і є демонстрація
  незалежності завдань (пункт 2);
- `images` і `publish` не запускаються зовсім — їх блокує `needs`;
- кнопка Merge неактивна, видно надпис «Required statuses must pass before
  merging».

> **Що показати:** скриншот PR з червоними й зеленими перевірками та
> заблокованою кнопкою Merge; лог кроку ESLint із текстом помилок.

Прибрати після демонстрації:

```bash
git checkout main
git branch -D demo/broken-lint
git push origin --delete demo/broken-lint
```

Другий варіант — зламати тест замість лінту: у
`vote-api/tests/unit/results.test.js` змініть очікування
`[25, 25, 50]` на `[30, 30, 40]`. Тоді впаде крок «Юніт-тести».

---

## Чекліст до здачі

- [ ] пайплайн запускається при PR і при push у `main`
- [ ] статуси перевірок видно в інтерфейсі PR
- [ ] окреме завдання на кожен сервіс, однотипні — через матрицю
- [ ] у кожному завданні є крок Build і крок Test
- [ ] завдання виконуються паралельно, падіння одного не скасовує решту
- [ ] кешування залежностей налаштоване (видно `Cache restored` у логах)
- [ ] лінтер підключений і блокує завдання
- [ ] результати аналізу видно в PR
- [ ] образи збираються в окремому завданні з `needs`
- [ ] образ сканується Trivy
- [ ] образи публікуються в ghcr.io лише для push
- [ ] у кожного образу є унікальний тег і `latest` (для `main`)
- [ ] `docker pull` і запуск опублікованого образу працюють
- [ ] Branch Protection Rules увімкнені, прямий push заборонено
- [ ] усі перевірки позначені як обов'язкові
- [ ] заблокований PR продемонстровано
