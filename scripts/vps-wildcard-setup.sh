#!/usr/bin/env bash
# Разовая настройка VPS: {slug}.washcore.ru открывается сам после создания мойки в /platform.
# Запуск на сервере от root, из каталога репозитория (/var/www/autoservice):
#
#   sudo bash scripts/vps-wildcard-setup.sh cert    # wildcard-сертификат (DNS-01, Cloudflare API token)
#   sudo bash scripts/vps-wildcard-setup.sh nginx   # один :80→https + один :443 с *.washcore.ru, без certbot-дублей
#   sudo bash scripts/vps-wildcard-setup.sh check   # проверка DNS / сертификата / nginx / случайного slug
#   sudo bash scripts/vps-wildcard-setup.sh all     # cert + nginx + check
#
# Переменные (все необязательные):
#   CERTBOT_EMAIL  email для Let's Encrypt (спросит, если не задан и сертификата ещё нет)
#   CF_API_TOKEN   Cloudflare API token (Zone:DNS:Edit для washcore.ru). Если не задан — спросит скрытым вводом.
#                  Токен пишется только в /etc/letsencrypt/cloudflare.ini (chmod 600), не в argv и не в репо.
#   BASE_DOMAIN    по умолчанию washcore.ru
#   CERT_NAME      по умолчанию = BASE_DOMAIN (имя lineage certbot)
#   EXTRA_DOMAINS  доп. имена в сертификат, например "www.demo.washcore.ru" (wildcard не покрывает 2-й уровень)
#   APP_PORT       по умолчанию 3000
set -euo pipefail

BASE_DOMAIN="${BASE_DOMAIN:-washcore.ru}"
CERT_NAME="${CERT_NAME:-$BASE_DOMAIN}"
APP_PORT="${APP_PORT:-3000}"
EXTRA_DOMAINS="${EXTRA_DOMAINS:-}"
VPS_IP="${VPS_IP:-62.217.179.102}"
CF_CREDENTIALS="/etc/letsencrypt/cloudflare.ini"
NGINX_AVAILABLE="/etc/nginx/sites-available/autoservice"
NGINX_ENABLED="/etc/nginx/sites-enabled/autoservice"

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NGINX_TEMPLATE="$REPO_DIR/deploy/nginx/autoservice.conf.template"
CF_TEMPLATE="$REPO_DIR/deploy/cloudflare.ini.example"

need_root() {
  if [[ $EUID -ne 0 ]]; then
    echo "Запусти от root: sudo bash $0 ${1:-}" >&2
    exit 1
  fi
}

cmd_cert() {
  need_root cert
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get install -y certbot python3-certbot-dns-cloudflare

  if [[ -z "${CF_API_TOKEN:-}" ]]; then
    read -rsp "Cloudflare API token (Zone:DNS:Edit для ${BASE_DOMAIN}), ввод скрыт: " CF_API_TOKEN
    echo
  fi
  if [[ -z "$CF_API_TOKEN" ]]; then
    echo "Пустой токен." >&2
    exit 1
  fi

  umask 077
  mkdir -p "$(dirname "$CF_CREDENTIALS")"
  if [[ ! "$CF_API_TOKEN" =~ ^[A-Za-z0-9_-]+$ ]]; then
    echo "Токен Cloudflare содержит неожиданные символы (ожидаются A-Za-z0-9_-)." >&2
    exit 1
  fi
  local tpl
  tpl="$(<"$CF_TEMPLATE")"
  printf '%s\n' "${tpl//__CF_API_TOKEN__/$CF_API_TOKEN}" >"$CF_CREDENTIALS"
  chmod 600 "$CF_CREDENTIALS"
  unset CF_API_TOKEN
  echo "Credentials: $CF_CREDENTIALS (600)"

  local email_args=(--register-unsafely-without-email)
  if [[ -n "${CERTBOT_EMAIL:-}" ]]; then
    email_args=(-m "$CERTBOT_EMAIL")
  elif [[ ! -d "/etc/letsencrypt/accounts" ]]; then
    read -rp "Email для Let's Encrypt: " CERTBOT_EMAIL
    [[ -n "$CERTBOT_EMAIL" ]] && email_args=(-m "$CERTBOT_EMAIL")
  fi

  local domain_args=(-d "$BASE_DOMAIN" -d "*.${BASE_DOMAIN}")
  local d
  for d in $EXTRA_DOMAINS; do
    domain_args+=(-d "$d")
  done

  # --cert-name с новым списком -d перевыпускает существующий lineage (старые
  # HTTP-01 имена demo/sever/www входят в wildcard) и переключает его на dns-cloudflare.
  certbot certonly \
    --non-interactive --agree-tos "${email_args[@]}" \
    --dns-cloudflare --dns-cloudflare-credentials "$CF_CREDENTIALS" \
    --dns-cloudflare-propagation-seconds 30 \
    --cert-name "$CERT_NAME" --expand \
    "${domain_args[@]}"

  mkdir -p /etc/letsencrypt/renewal-hooks/deploy
  cat >/etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh <<'HOOK'
#!/usr/bin/env bash
nginx -t && systemctl reload nginx
HOOK
  chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh

  certbot certificates --cert-name "$CERT_NAME" || true
  certbot renew --cert-name "$CERT_NAME" --dry-run
  echo "Сертификат готов: /etc/letsencrypt/live/${CERT_NAME}/ (автопродление — certbot.timer)."
}

backup_nginx() {
  TS="$(date +%Y%m%d-%H%M%S)"
  BK="/root/nginx-backup-$TS"
  mkdir -p "$BK"
  cp -a /etc/nginx/sites-enabled /etc/nginx/sites-available /etc/nginx/conf.d "$BK/" 2>/dev/null || true
  echo "Бэкап nginx: $BK"
}

has_washcore_server_name() {
  grep -Eq "^[[:space:]]*server_name[^;]*${BASE_DOMAIN//./\\.}" "$1" 2>/dev/null
}

cmd_nginx() {
  need_root nginx
  local cert_dir="/etc/letsencrypt/live/${CERT_NAME}"
  if [[ ! -f "$cert_dir/fullchain.pem" ]]; then
    echo "Нет $cert_dir/fullchain.pem — сначала: sudo bash $0 cert" >&2
    exit 1
  fi
  if ! openssl x509 -in "$cert_dir/fullchain.pem" -noout -ext subjectAltName 2>/dev/null | grep -q "\*\.${BASE_DOMAIN}"; then
    echo "В сертификате нет *.${BASE_DOMAIN} — сначала: sudo bash $0 cert" >&2
    exit 1
  fi

  backup_nginx

  # Чужие файлы с washcore-хостами: без proxy_pass (дубли certbot) отключаем, с proxy_pass — только предупреждаем.
  local f
  for f in /etc/nginx/sites-enabled/*; do
    [[ -e "$f" ]] || continue
    [[ "$(basename "$f")" == "autoservice" ]] && continue
    has_washcore_server_name "$f" || continue
    if grep -q 'proxy_pass' "$f"; then
      echo "ВНИМАНИЕ: $f тоже содержит server_name ${BASE_DOMAIN} и proxy_pass — проверь вручную, он может перехватывать Host."
    else
      mv "$f" "$BK/disabled-$(basename "$f")"
      echo "Отключён дубль без proxy_pass: $f → $BK/"
    fi
  done
  for f in /etc/nginx/conf.d/*.conf; do
    [[ -e "$f" ]] || continue
    has_washcore_server_name "$f" || continue
    echo "ВНИМАНИЕ: $f содержит server_name ${BASE_DOMAIN} — проверь вручную."
  done

  sed -e "s|__BASE_DOMAIN__|${BASE_DOMAIN}|g" \
      -e "s|__CERT_NAME__|${CERT_NAME}|g" \
      -e "s|__APP_PORT__|${APP_PORT}|g" \
      "$NGINX_TEMPLATE" >"$NGINX_AVAILABLE"
  rm -f "$NGINX_ENABLED"
  ln -s "$NGINX_AVAILABLE" "$NGINX_ENABLED"
  rm -f /etc/nginx/sites-enabled/default

  if nginx -t; then
    systemctl reload nginx
    echo "nginx перечитан: ${BASE_DOMAIN} и *.${BASE_DOMAIN} → :${APP_PORT}, :80 → https."
  else
    echo "nginx -t не прошёл — откатываю из $BK" >&2
    rm -f "$NGINX_ENABLED" "$NGINX_AVAILABLE"
    cp -a "$BK/sites-available/." /etc/nginx/sites-available/ 2>/dev/null || true
    cp -a "$BK/sites-enabled/." /etc/nginx/sites-enabled/ 2>/dev/null || true
    for f in "$BK"/disabled-*; do
      [[ -e "$f" ]] && mv "$f" "/etc/nginx/sites-enabled/$(basename "$f" | sed 's/^disabled-//')"
    done
    nginx -t && systemctl reload nginx || true
    exit 1
  fi
}

cmd_check() {
  local probe="check-$RANDOM"
  local ok=0

  echo "== DNS (ожидаем $VPS_IP, без AAAA Cloudflare)"
  for h in "$BASE_DOMAIN" "${probe}.${BASE_DOMAIN}"; do
    echo "A    $h: $(dig +short "$h" A @1.1.1.1 | tr '\n' ' ')"
    echo "AAAA $h: $(dig +short "$h" AAAA @1.1.1.1 | tr '\n' ' ')"
  done
  if [[ "$(dig +short "${probe}.${BASE_DOMAIN}" A @1.1.1.1 | head -1)" != "$VPS_IP" ]]; then
    echo "!! Случайный поддомен не резолвится в $VPS_IP — в Cloudflare нужна A * → $VPS_IP, DNS only (серое облако)."
    ok=1
  fi

  echo "== Сертификат (SAN)"
  local san
  san="$(echo | openssl s_client -connect 127.0.0.1:443 -servername "${probe}.${BASE_DOMAIN}" 2>/dev/null \
    | openssl x509 -noout -ext subjectAltName 2>/dev/null || true)"
  echo "$san"
  if ! grep -q "\*\.${BASE_DOMAIN}" <<<"$san"; then
    echo "!! В сертификате на :443 нет *.${BASE_DOMAIN} — запусти cert, затем nginx."
    ok=1
  fi

  echo "== nginx: блоки с server_name ${BASE_DOMAIN}"
  nginx -T 2>/dev/null | awk '
    /^[[:space:]]*server[[:space:]]*\{/ { inblk=1; names=""; proxy=0; listen="" }
    inblk && /server_name/ { names=$0 }
    inblk && /listen/ { listen=listen $0 }
    inblk && /proxy_pass/ { proxy=1 }
    inblk && /^[[:space:]]*\}[[:space:]]*$/ && names != "" && names ~ /washcore/ { print "server_name:" names " | proxy_pass=" proxy; inblk=0 }
  ' || true
  if ! nginx -T 2>/dev/null | grep -q "server_name .*\*\.${BASE_DOMAIN//./\\.}"; then
    echo "!! В nginx нет *.${BASE_DOMAIN} в server_name — запусти: sudo bash $0 nginx"
    ok=1
  fi

  echo "== HTTP :80 (ожидаем 301 → https)"
  curl -sI -m 10 --resolve "${probe}.${BASE_DOMAIN}:80:127.0.0.1" "http://${probe}.${BASE_DOMAIN}/" | head -3 || true

  echo "== HTTPS случайного slug (приложение должно ответить, не nginx-404)"
  curl -sI -m 10 --resolve "${probe}.${BASE_DOMAIN}:443:127.0.0.1" "https://${probe}.${BASE_DOMAIN}/" | head -8 || true

  echo "== Публично: https://${probe}.${BASE_DOMAIN}/"
  curl -sI -m 15 "https://${probe}.${BASE_DOMAIN}/" | head -5 || true

  if [[ $ok -eq 0 ]]; then
    echo "OK: любой новый slug будет открываться после создания мойки в /platform."
  else
    echo "Есть замечания (!! выше)."
    exit 1
  fi
}

case "${1:-}" in
  cert) cmd_cert ;;
  nginx) cmd_nginx ;;
  check) cmd_check ;;
  all) cmd_cert; cmd_nginx; cmd_check ;;
  *)
    sed -n '2,19p' "$0"
    exit 1
    ;;
esac
