#!/usr/bin/env bash
# MSS clamp на VPS — помогает при ERR_CONNECTION_TIMED_OUT с мобильных
# (PMTU blackhole: крупные пакеты Syn/ACK или данные не доходят).
# Запуск на сервере от root.
set -euo pipefail

# Фиксированный MSS надёжнее clamp-to-pmtu на мобильных (ICMP часто режется).
MSS="${MSS:-1360}"

apply_v4() {
  if ! iptables -t mangle -C POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss "$MSS" 2>/dev/null; then
    iptables -t mangle -A POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss "$MSS"
  fi
}

apply_v6() {
  if command -v ip6tables >/dev/null 2>&1; then
    if ! ip6tables -t mangle -C POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss "$MSS" 2>/dev/null; then
      ip6tables -t mangle -A POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss "$MSS"
    fi
  fi
}

apply_v4
apply_v6

# Persist across reboot (не мешает ufw: правим только mangle).
install -d -m 0755 /usr/local/sbin
cat >/usr/local/sbin/mss-clamp.sh <<EOF
#!/usr/bin/env bash
set -euo pipefail
MSS="${MSS}"
iptables -t mangle -C POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss "\$MSS" 2>/dev/null \\
  || iptables -t mangle -A POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss "\$MSS"
if command -v ip6tables >/dev/null 2>&1; then
  ip6tables -t mangle -C POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss "\$MSS" 2>/dev/null \\
    || ip6tables -t mangle -A POSTROUTING -p tcp --tcp-flags SYN,RST SYN -j TCPMSS --set-mss "\$MSS"
fi
EOF
chmod 755 /usr/local/sbin/mss-clamp.sh

cat >/etc/systemd/system/mss-clamp.service <<'UNIT'
[Unit]
Description=TCP MSS clamp for mobile PMTU blackholes
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/mss-clamp.sh
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now mss-clamp.service

echo ""
echo "MSS clamp active (mss=${MSS}). Check:"
echo "  iptables -t mangle -L POSTROUTING -n -v"
echo "Потом с телефона: https://demo.washcore.ru"
