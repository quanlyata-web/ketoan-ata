#!/usr/bin/env bash
# Cập nhật bản mới trên VPS: sao lưu -> git pull -> cài thư viện -> khởi động lại.
set -euo pipefail
cd /opt/ketoan
sudo -u ketoan DB_PATH=/var/lib/ketoan/ketoan.db BACKUP_DIR=/var/lib/ketoan/backup node --no-warnings deploy/backup.js
git pull --ff-only && npm ci --omit=dev && systemctl restart ketoan && echo "Đã cập nhật."
