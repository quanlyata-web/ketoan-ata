#!/usr/bin/env bash
# Cài phần mềm Kế toán ATA lên VPS Ubuntu 22.04/24.04 với tên miền + HTTPS (Caddy).
# Dùng: sudo DOMAIN=ketoan.tuvanthueata.vn REPO_URL=<git url> bash install-vps.sh
#   hoặc chép sẵn mã nguồn vào /opt/ketoan rồi chạy không cần REPO_URL.
set -euo pipefail
DOMAIN=${DOMAIN:?Thiếu DOMAIN, ví dụ DOMAIN=ketoan.tuvanthueata.vn}
APP=/opt/ketoan; DATA=/var/lib/ketoan; PORT=3000
[ "$(id -u)" = 0 ] || { echo "Chạy bằng sudo"; exit 1; }

apt-get update -y
apt-get install -y curl git ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https ufw

# Node 22 LTS
if ! node -v 2>/dev/null | grep -qE '^v(2[2-9]|[3-9][0-9])'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

# Caddy (tự xin chứng chỉ HTTPS Let's Encrypt)
if ! command -v caddy >/dev/null; then
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi

id ketoan >/dev/null 2>&1 || useradd --system --home "$DATA" --shell /usr/sbin/nologin ketoan
mkdir -p "$DATA/backup"
if [ -n "${REPO_URL:-}" ] && [ ! -d "$APP/.git" ]; then git clone "$REPO_URL" "$APP"; fi
[ -f "$APP/server.js" ] || { echo "Không thấy mã nguồn ở $APP"; exit 1; }
cd "$APP" && npm ci --omit=dev
chown -R ketoan:ketoan "$DATA"

cat > /etc/systemd/system/ketoan.service <<UNIT
[Unit]
Description=Ke toan ATA
After=network.target
[Service]
User=ketoan
WorkingDirectory=$APP
Environment=NODE_ENV=production PORT=$PORT HOST=127.0.0.1 TRUST_PROXY=1 DB_PATH=$DATA/ketoan.db
ExecStart=/usr/bin/node --no-warnings server.js
Restart=always
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=$DATA
PrivateTmp=true
[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
  encode gzip
  reverse_proxy 127.0.0.1:$PORT
}
CADDY

# Sao lưu hằng ngày 23:30
cat > /etc/cron.d/ketoan-backup <<CRON
30 23 * * * ketoan DB_PATH=$DATA/ketoan.db BACKUP_DIR=$DATA/backup /usr/bin/node --no-warnings $APP/deploy/backup.js >> $DATA/backup/backup.log 2>&1
CRON

ufw allow OpenSSH; ufw allow 80/tcp; ufw allow 443/tcp; ufw --force enable
systemctl daemon-reload
systemctl enable --now ketoan
systemctl restart caddy
echo "Xong. Mở https://$DOMAIN (cần bản ghi DNS A trỏ $DOMAIN về IP máy chủ này)."
