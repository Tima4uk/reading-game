#!/usr/bin/env bash
set -euo pipefail

# Автоматическая установка «Словознайка» на Ubuntu 26.04 VPS
# Запуск от root: sudo bash setup-ubuntu.sh [ДОМЕН]

DOMAIN="${1:-slovo.duckdns.org}"
REPO_URL="${REPO_URL:-https://github.com/Tima4uk/reading-game.git}"
APP_DIR="/opt/reading-game"
DATA_DIR="/var/lib/reading-game"
BACKUP_DIR="/var/backups/reading-game"

echo "==> 1. Установка базовых пакетов..."
apt-get update
apt-get install -y curl git sqlite3 ufw ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https

echo "==> 2. Проверка Node.js (>= 22 для node:sqlite)..."
NEED_NODE=1
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)
  if [ "$NODE_MAJOR" -ge 22 ]; then
    NEED_NODE=0
    echo "Node.js v$(node -v) уже установлен."
  fi
fi

if [ "$NEED_NODE" -eq 1 ]; then
  apt-get install -y nodejs || true
  if command -v node >/dev/null 2>&1; then
    NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)
  else
    NODE_MAJOR=0
  fi
  if [ "$NODE_MAJOR" -lt 22 ]; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
    apt-get install -y nodejs
  fi
  NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)
  if [ "$NODE_MAJOR" -lt 22 ]; then
    echo "Node.js >= 22 required"
    exit 1
  fi
fi

echo "==> 3. Установка Caddy (авто-HTTPS)..."
if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update
  apt-get install -y caddy
fi

echo "==> 4. Клонирование / обновление репозитория в ${APP_DIR}..."
if [ -d "${APP_DIR}/.git" ]; then
  git -C "${APP_DIR}" fetch origin
  git -C "${APP_DIR}" reset --hard origin/main
else
  git clone "${REPO_URL}" "${APP_DIR}"
fi

echo "==> 5. Настройка директорий данных и ежедневного бэкапа SQLite..."
mkdir -p "${DATA_DIR}" "${BACKUP_DIR}"
chown -R www-data:www-data "${DATA_DIR}"

cat << 'EOF' > /etc/cron.daily/reading-game-backup
#!/usr/bin/env bash
set -euo pipefail
DB="/var/lib/reading-game/slovo.db"
OUT="/var/backups/reading-game/slovo-$(date +%F).db"
if [ -f "$DB" ]; then
  sqlite3 "$DB" ".backup '${OUT}'"
  find /var/backups/reading-game -name "slovo-*.db" -mtime +14 -delete
fi
EOF
chmod +x /etc/cron.daily/reading-game-backup

echo "==> 6. Настройка systemd-сервиса slovo.service..."
cp "${APP_DIR}/deploy/slovo.service" /etc/systemd/system/slovo.service
systemctl daemon-reload
systemctl enable --now slovo.service
systemctl restart slovo.service

echo "==> 7. Настройка Caddy для домена ${DOMAIN}..."
sed "s/slovo\.duckdns\.org/${DOMAIN}/g" "${APP_DIR}/deploy/Caddyfile" > /etc/caddy/Caddyfile
systemctl reload caddy || systemctl restart caddy

echo "==> 8. Настройка фаервола UFW (SSH, HTTP, HTTPS)..."
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo ""
echo "✅ Готово! Сервис запущен."
echo "🌐 Откройте в браузере: https://${DOMAIN}"
echo "📊 Логи: journalctl -u slovo -f"
