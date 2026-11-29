#!/usr/bin/env bash
# HTTPS для Autoservice на VPS (Let's Encrypt + nginx).
# Запуск на сервере от root. DNS A-записи уже должны указывать на этот VPS.
set -euo pipefail

APP_PORT="${APP_PORT:-3000}"
EMAIL="${CERTBOT_EMAIL:-}"

# Домены: демо + корень (можно переопределить: DOMAINS="demo.washcore.ru")
DOMAINS="${DOMAINS:-demo.washcore.ru www.demo.washcore.ru washcore.ru www.washcore.ru}"

if [[ -z "$EMAIL" ]]; then
  echo "Задай email для Let's Encrypt, например:"
  echo "  CERTBOT_EMAIL=you@example.com bash $0"
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y nginx certbot python3-certbot-nginx

# Один server_name на все перечисленные хосты → один сертификат
PRIMARY=$(echo "$DOMAINS" | awk '{print $1}')
cat >/etc/nginx/sites-available/autoservice <<NGINX
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name ${DOMAINS};

    client_max_body_size 20m;

    location / {
        proxy_pass http://127.0.0.1:${APP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }
}
NGINX

ln -sfn /etc/nginx/sites-available/autoservice /etc/nginx/sites-enabled/autoservice
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx
systemctl reload nginx

# Firewall: 80 и 443 обязательны для выпуска и HTTPS
if command -v ufw >/dev/null 2>&1; then
  ufw allow OpenSSH || true
  ufw allow 80/tcp || true
  ufw allow 443/tcp || true
fi

CERTBOT_ARGS=()
for d in $DOMAINS; do
  CERTBOT_ARGS+=(-d "$d")
done

certbot --nginx --non-interactive --agree-tos -m "$EMAIL" \
  --redirect "${CERTBOT_ARGS[@]}"

echo ""
echo "Готово. Открой https://${PRIMARY}/"
echo "Продление: certbot renew (таймер обычно ставится сам)."
