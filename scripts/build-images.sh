#!/usr/bin/env bash
# Лабораторна робота №3, пункт 1: збірка образів із конкретними версіями.
#
# Умова вимагає щонайменше дві версії образу (1.0.0 і 1.1.0), щоб було на
# чому показати rolling update і відкат. Версія передається як build-arg
# і «запікається» в образ, тому /version кожної версії відповідає різне
# значення — саме це видно в браузері під час оновлення.
#
# Використання:
#   ./scripts/build-images.sh                 # зібрати 1.0.0 і 1.1.0
#   ./scripts/build-images.sh 1.2.0           # зібрати лише вказану версію
#   LOAD=0 ./scripts/build-images.sh          # не завантажувати в minikube
#
# Тег latest навмисно не створюється — пункт 1c умови.

set -euo pipefail

cd "$(dirname "$0")/.."

SERVICES=(poll-api vote-api frontend)
VERSIONS=("$@")
if [ ${#VERSIONS[@]} -eq 0 ]; then
  VERSIONS=(1.0.0 1.1.0)
fi

# Завантажувати образи в minikube? За замовчуванням — так, якщо minikube є
LOAD=${LOAD:-1}

# Хеш коміту потрапляє в образ як мітка; поза git-репозиторієм — «unknown»
GIT_COMMIT=$(git rev-parse --short HEAD 2>/dev/null || echo unknown)

echo "Комміт: $GIT_COMMIT"
echo "Версії: ${VERSIONS[*]}"
echo

for version in "${VERSIONS[@]}"; do
  for service in "${SERVICES[@]}"; do
    image="surveyservice-${service}:${version}"
    echo "▶ Збираю $image"

    docker build \
      --target runtime \
      --build-arg "APP_VERSION=${version}" \
      --build-arg "GIT_COMMIT=${GIT_COMMIT}" \
      --tag "$image" \
      "./${service}"
  done
done

echo
echo "Зібрані образи:"
docker images --filter 'reference=surveyservice-*' \
  --format 'table {{.Repository}}\t{{.Tag}}\t{{.Size}}'

# ── Завантаження в minikube ───────────────────────────────────────────────────
# Кластер minikube має власне сховище образів і не бачить локальний Docker
# хоста. Без цього кроку поди зависнуть у стані ErrImagePull.
if [ "$LOAD" = "1" ] && command -v minikube >/dev/null 2>&1; then
  if minikube status >/dev/null 2>&1; then
    echo
    echo "Завантажую образи в minikube…"
    for version in "${VERSIONS[@]}"; do
      for service in "${SERVICES[@]}"; do
        image="surveyservice-${service}:${version}"
        echo "▶ $image"
        minikube image load "$image"
      done
    done

    echo
    echo "Образи в minikube:"
    minikube image ls | grep surveyservice || true
  else
    echo
    echo "minikube не запущено — образи лишились лише в локальному Docker."
    echo "Запустіть кластер і повторіть: minikube start --driver=docker"
  fi
fi

echo
echo "Готово."
