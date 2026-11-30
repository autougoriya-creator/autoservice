#!/usr/bin/env bash
# Короткое обновление демо на VPS до актуального tip.
# Запуск на сервере из /var/www/autoservice (или APP_DIR ниже).
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/autoservice}"
BRANCH="${BRANCH:-cursor/auth-demo-booking-ux-199e}"

cd "$APP_DIR"
git fetch origin
git checkout "$BRANCH"
git pull origin "$BRANCH"

npm install
npx prisma migrate deploy
npx prisma generate
# Полный seed затрёт данные. Для смены только пароля демо:
#   DEMO_PASSWORD='секрет' npm run demo:set-password
if [[ "${RUN_SEED:-0}" == "1" ]]; then
  DEMO_PASSWORD="${DEMO_PASSWORD:?задайте DEMO_PASSWORD при RUN_SEED=1}" npm run db:seed
fi
npm run build

pm2 restart autoservice
pm2 status
# Без -f: сразу после restart / может ещё подниматься; Host как у продакшена.
code="$(curl -sS -o /dev/null -w "%{http_code}" -H "Host: washcore.ru" http://127.0.0.1:3000/ || echo fail)"
echo "local check: $code (ожидаем 200; если не 200 — подожди 5с и curl снова)"
echo "Tip: $BRANCH — готово. Вход: клиент на /, сотрудники /login?staff=1."
