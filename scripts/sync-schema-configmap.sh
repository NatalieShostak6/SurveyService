#!/usr/bin/env bash
# Лабораторна робота №3: перегенерація ConfigMap зі схемою бази даних.
#
# Схема живе в одному місці — db/init/01-schema.sql. Kubernetes не вміє
# підключати файл із диска в ConfigMap під час apply, тому вміст доводиться
# тримати всередині манифеста. Цей скрипт переносить SQL у манифест, щоб
# не правити дві копії вручну.
#
# Запускати після кожної зміни схеми:
#   ./scripts/sync-schema-configmap.sh

set -euo pipefail

cd "$(dirname "$0")/.."

SCHEMA=db/init/01-schema.sql
TARGET=k8s/03-postgres-init-configmap.yaml

if [ ! -f "$SCHEMA" ]; then
  echo "Не знайдено $SCHEMA" >&2
  exit 1
fi

{
  # Шапка манифеста
  cat <<'HEADER'
# Лабораторна робота №3: схема бази даних як ConfigMap.
#
# Образ postgres виконує всі файли з /docker-entrypoint-initdb.d при першому
# старті на порожньому томі. У docker compose туди монтувався каталог
# db/init/, у Kubernetes та сама роль у цього ConfigMap.
#
# УВАГА: файл згенерований зі db/init/01-schema.sql.
# Не правте його вручну — запустіть ./scripts/sync-schema-configmap.sh
apiVersion: v1
kind: ConfigMap
metadata:
  name: postgres-init
  namespace: surveyservice
  labels:
    app.kubernetes.io/name: postgres
    app.kubernetes.io/component: database
    app.kubernetes.io/part-of: surveyservice
data:
  01-schema.sql: |
HEADER

  # Вміст SQL з відступом 4 пробіли (блоковий скаляр YAML).
  # Порожні рядки лишаємо порожніми, а не рядками з пробілів.
  awk '{ if (length($0) > 0) print "    " $0; else print "" }' "$SCHEMA"
} > "$TARGET"

echo "Оновлено $TARGET зі $SCHEMA"

# Лабораторна робота №4: Helm-чарт читає схему з власного каталогу files/
# (.Files.Get бачить лише файли всередині чарта), тому копія потрібна й там
CHART_SCHEMA=charts/surveyservice/files/01-schema.sql
cp "$SCHEMA" "$CHART_SCHEMA"
echo "Оновлено $CHART_SCHEMA"

# Перевірка, що вийшов коректний YAML
if command -v python3 >/dev/null 2>&1; then
  python3 -c "import yaml,sys; yaml.safe_load(open('$TARGET')); print('YAML коректний')"
fi
