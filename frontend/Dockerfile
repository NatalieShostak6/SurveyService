# syntax=docker/dockerfile:1

# Стадія названа runtime, щоб у CI усі три сервіси збирались однаково:
# docker build --target runtime
FROM nginx:1.30-alpine AS runtime

# Лабораторна робота №3, пункт 1: версія передається при збірці.
ARG APP_VERSION=dev
ARG GIT_COMMIT=unknown

# Лабораторна робота №2: OCI-мітки для реєстру образів
LABEL org.opencontainers.image.title="surveyservice-frontend" \
      org.opencontainers.image.description="SurveyService — веб-інтерфейс" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${GIT_COMMIT}"

# Базовий образ nginx перезбирається рідше, ніж виходять патчі Alpine.
# Підтягуємо вже доступні виправлення, інакше Trivy блокує збірку в CI.
RUN apk upgrade --no-cache

# Конфігурація проксі на обидва бекенд-сервіси
COPY nginx.conf        /etc/nginx/conf.d/default.conf
COPY proxy-common.conf /etc/nginx/proxy-common.conf

# Статика
COPY public /usr/share/nginx/html

# Лабораторна робота №3: версію інтерфейсу віддаємо статичним файлом —
# сторінка читає його і показує в підвалі разом з версіями бекендів.
RUN printf '{"service":"frontend","version":"%s","commit":"%s"}\n' \
      "${APP_VERSION}" "${GIT_COMMIT}" > /usr/share/nginx/html/version.json

# Примітка: `nginx -t` тут свідомо не запускається — під час збірки імена
# poll-api / vote-api ще не резолвляться, перевірка впала б на порожньому місці.
# Конфігурацію валідує сам nginx при старті контейнера.

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget --quiet --spider http://127.0.0.1/healthz || exit 1

CMD ["nginx", "-g", "daemon off;"]
