#!/usr/bin/env bash
# После подключения Cloudflare: nginx видит реальный IP клиента.
# Запуск на VPS от root.
# В Cloudflare → SSL/TLS: Full (не Flexible) — на VPS уже есть Let's Encrypt.
set -euo pipefail

curl -fsSL https://www.cloudflare.com/ips-v4 -o /tmp/cf-ips-v4
curl -fsSL https://www.cloudflare.com/ips-v6 -o /tmp/cf-ips-v6

{
  echo "# Managed by scripts/vps-cloudflare-realip.sh"
  while read -r cidr; do
    [[ -n "$cidr" ]] || continue
    echo "set_real_ip_from $cidr;"
  done < /tmp/cf-ips-v4
  while read -r cidr; do
    [[ -n "$cidr" ]] || continue
    echo "set_real_ip_from $cidr;"
  done < /tmp/cf-ips-v6
  echo "real_ip_header CF-Connecting-IP;"
} >/etc/nginx/conf.d/cloudflare-realip.conf

nginx -t
systemctl reload nginx

echo ""
echo "Готово: Cloudflare real_ip."
echo "Проверь в Cloudflare SSL/TLS = Full и оранжевое облако на A-записях."
