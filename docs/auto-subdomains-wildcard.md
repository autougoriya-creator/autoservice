# Автоматические поддомены `{slug}.washcore.ru`

Цель: создал мойку в `/platform` → `https://{slug}.washcore.ru` открывается сразу, без правок DNS, nginx и сертификатов под каждый slug.

Это настраивается **один раз**. Дальше ничего делать не нужно.

## Как это работает

| Слой | Что даёт «авто» | Где |
| --- | --- | --- |
| DNS | `A *  →  62.217.179.102`, **DNS only** (серое облако) — любой slug резолвится в VPS | Cloudflare |
| TLS | один wildcard-сертификат `washcore.ru` + `*.washcore.ru` (DNS-01), автопродление | VPS, certbot dns-cloudflare |
| nginx | один `:80` (редирект на https) + один `:443` с `server_name washcore.ru *.washcore.ru` → `proxy_pass :3000` | VPS, `scripts/vps-wildcard-setup.sh nginx` |
| Приложение | Host → slug (`src/lib/site-mode.ts`) → org из БД. Белого списка хостов нет: неизвестный slug даёт «Мойка не найдена», а не ошибку | код |

Slug создаётся в `/platform` (валидация: латиница/цифры/дефис, 2–32, не `www/demo/api/app/platform/mail/ftp/cdn`). Многоуровневые хосты (`a.b.washcore.ru`) — это портал, не tenant.

## Один раз: Cloudflare

1. **DNS → Records**: `A` `*` → `62.217.179.102`, **Proxy status: DNS only** (серое облако). Если есть `CNAME *` — заменить на `A`.
2. **My Profile → API Tokens → Create Token → шаблон «Edit zone DNS»**:
   - Permissions: `Zone / DNS / Edit` (по желанию + `Zone / Zone / Read`)
   - Zone Resources: `Include / Specific zone / washcore.ru`
   - Скопировать токен (показывается один раз). В репо и в чат токен не класть.

## Один раз: VPS (root)

```bash
cd /var/www/autoservice
git pull origin cursor/auth-demo-booking-ux-199e

# 1) wildcard-сертификат (спросит токен скрытым вводом и email)
sudo bash scripts/vps-wildcard-setup.sh cert

# 2) nginx: *.washcore.ru во всех блоках, без certbot-дублей, :80 → https
sudo bash scripts/vps-wildcard-setup.sh nginx

# 3) проверка: DNS случайного slug, SAN сертификата, nginx, HTTPS
sudo bash scripts/vps-wildcard-setup.sh check
```

Или всё сразу: `sudo bash scripts/vps-wildcard-setup.sh all`.

Что делает скрипт:

- `cert` — ставит `certbot` + `python3-certbot-dns-cloudflare`, пишет токен в `/etc/letsencrypt/cloudflare.ini` (`chmod 600`, шаблон — `deploy/cloudflare.ini.example`), выпускает/перевыпускает lineage `washcore.ru` с `-d washcore.ru -d '*.washcore.ru'` (старые `demo`, `sever`, `www` входят в wildcard), ставит deploy-hook `nginx reload`, делает `certbot renew --dry-run`. Токен можно передать и через `CF_API_TOKEN=...`, но тогда он попадёт в историю shell — лучше ввести по запросу.
- `nginx` — делает бэкап в `/root/nginx-backup-<ts>`, отключает файлы-дубли с `washcore.ru` без `proxy_pass` (типичные «пустые» блоки certbot), пишет `/etc/nginx/sites-available/autoservice` из `deploy/nginx/autoservice.conf.template`, `nginx -t`, reload; при ошибке откатывает.
- `check` — A/AAAA случайного поддомена (ждём `62.217.179.102`, без AAAA), SAN на `:443`, `server_name` с `*.washcore.ru` в `nginx -T`, ответы `:80` и `:443`.

Переменные: `CERTBOT_EMAIL`, `CF_API_TOKEN`, `BASE_DOMAIN`, `CERT_NAME`, `EXTRA_DOMAINS`, `APP_PORT`, `VPS_IP`.

## После этого

1. `/platform` → создать мойку со slug `ivanova`.
2. Открыть `https://ivanova.washcore.ru` — сразу работает (клиентский вход этой мойки).

Никаких `certbot --expand`, правок nginx и записей в Cloudflare на каждую мойку.

## Ограничения

- Cloudflare API token нужен **один раз** при выпуске и лежит на VPS в `cloudflare.ini` для автопродления (раз в ~60 дней certbot продлевает сам). Если токен отозвать — продление встанет.
- Облако у `*` должно быть **серым**: оранжевое снова даёт AAAA Cloudflare, и часть мобильных идёт по IPv6 до CF и не открывает сайт.
- Wildcard не покрывает второй уровень (`www.demo.washcore.ru`): он не нужен, `src/proxy.ts` редиректит его на `demo.`; при желании добавить в `EXTRA_DOMAINS` (но DNS `*` на него тоже не сматчится, пока есть запись `demo`).
- Явные A-записи (`demo`, `sever`, `www`) продолжают работать и имеют приоритет над `*`; их удалять не обязательно.
- Reserved slug (`www`, `demo`, `api`, …) через `/platform` не создаются.
- Скрипты и конфиги в репо ничего сами не применяют — запускать на VPS вручную.
