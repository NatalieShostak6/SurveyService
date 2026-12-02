# syntax=docker/dockerfile:1

# ── Етап 1: залежності ────────────────────────────────────────────────────────
# Виокремлений етап, щоб шар з npm ci перебудовувався лише при зміні
# package.json / package-lock.json, а не при кожній правці коду.
FROM node:22-alpine AS deps

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# ── Етап 2: статичний аналіз (лабораторна робота №2, пункт 3) ─────────────────
# Окрема ціль: docker build --target lint .
FROM node:22-alpine AS lint

WORKDIR /app
COPY package.json package-lock.json eslint.config.js ./
RUN npm ci
COPY src ./src
COPY tests ./tests
RUN npm run lint

# ── Етап 3: тести ─────────────────────────────────────────────────────────────
# Окрема ціль для CI (лабораторна №2): docker build --target test .
FROM node:22-alpine AS test

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY src ./src
COPY tests ./tests
RUN npm test

# ── Етап 4: фінальний образ ───────────────────────────────────────────────────
FROM node:22-alpine AS runtime

# Лабораторна робота №3, пункт 1: версія передається при збірці
# (docker build --build-arg APP_VERSION=1.0.0) і «запікається» в образ.
# Саме це дає дві різні версії образу для демонстрації rolling update.
ARG APP_VERSION=dev
ARG GIT_COMMIT=unknown

ENV NODE_ENV=production \
    PORT=3001 \
    APP_VERSION=${APP_VERSION} \
    GIT_COMMIT=${GIT_COMMIT}

# Лабораторна робота №2: OCI-мітки, щоб у реєстрі було видно походження образу
LABEL org.opencontainers.image.title="surveyservice-poll-api" \
      org.opencontainers.image.description="SurveyService — сервіс керування опитуваннями" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${GIT_COMMIT}"

WORKDIR /app

# Базовий образ node:alpine перезбирається рідше, ніж виходять патчі Alpine
# (busybox, openssl), тому підтягуємо вже доступні виправлення — інакше
# Trivy блокує збірку в CI.
# npm, вбудований у базовий образ, у runtime не потрібен (контейнер запускає
# лише node), а його власні залежності Trivy позначає як вразливі
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

# node:alpine уже містить непривілейованого користувача node — працюємо під ним
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src

USER node
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/index.js"]
