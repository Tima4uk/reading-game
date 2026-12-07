#!/usr/bin/env bash
set -euo pipefail

# Автоматическая установка «Словознайка» на Ubuntu 26.04 VPS
# Поддерживает безопасное сосуществование с другими сайтами в Caddy / Nginx / Apache
# Запуск от root: sudo bash setup-ubuntu.sh [ДОМЕН]

DOMAIN="${1:-slovo-dom.duckdns.org}"
APP_PORT="${APP_PORT:-3000}"
REPO_URL="${REPO_URL:-https://github.com/Tima4uk/reading-game.git}"
APP_DIR="/opt/reading-game"
DATA_DIR="/var/lib/reading-game"
BACKUP_DIR="/var/backups/reading-game"

echo "==> 1. Установка базовых пакетов..."
apt-get update
apt-get install -y curl git sqlite3 ufw ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https python3-venv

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

HAS_OTHER_PROXY=0
if systemctl is-active --quiet nginx || systemctl is-active --quiet apache2; then
  HAS_OTHER_PROXY=1
  echo "==> 3. Обнаружен активный Nginx/Apache — установку Caddy пропускаем."
else
  echo "==> 3. Проверка Caddy (авто-HTTPS)..."
  if ! command -v caddy >/dev/null 2>&1; then
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
    apt-get update
    apt-get install -y caddy
  fi
fi

echo "==> 4. Клонирование / обновление репозитория в ${APP_DIR}..."
if [ -d "${APP_DIR}/.git" ]; then
  git -C "${APP_DIR}" fetch origin
  git -C "${APP_DIR}" reset --hard origin/main
else
  git clone "${REPO_URL}" "${APP_DIR}"
fi

echo "==> 4b. Настройка нейронной озвучки (edge-tts в ${APP_DIR}/.venv)..."
if [ ! -x "${APP_DIR}/.venv/bin/edge-tts" ]; then
  python3 -m venv "${APP_DIR}/.venv"
  "${APP_DIR}/.venv/bin/pip" install --no-cache-dir --upgrade pip edge-tts
fi

echo "==> 5. Настройка директорий данных и ежедневного бэкапа SQLite..."
mkdir -p "${DATA_DIR}" "${DATA_DIR}/tts-cache" "${BACKUP_DIR}"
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

echo "==> 6. Настройка systemd-сервиса slovo.service (127.0.0.1:${APP_PORT})..."
sed "s/PORT=3000/PORT=${APP_PORT}/g" "${APP_DIR}/deploy/slovo.service" > /etc/systemd/system/slovo.service
systemctl daemon-reload
systemctl enable --now slovo.service
systemctl restart slovo.service

if [ "$HAS_OTHER_PROXY" -eq 0 ]; then
  echo "==> 7. Настройка Caddy для домена ${DOMAIN}..."
  SITE_BLOCK="${DOMAIN} {
	encode zstd gzip

	header {
		X-Content-Type-Options \"nosniff\"
		Referrer-Policy \"strict-origin-when-cross-origin\"
	}

	reverse_proxy 127.0.0.1:${APP_PORT}
}"

  if [ -f /etc/caddy/Caddyfile ] && grep -qF "${DOMAIN}" /etc/caddy/Caddyfile; then
    echo "Блок для ${DOMAIN} уже присутствует в /etc/caddy/Caddyfile — оставляем без изменений."
  elif [ -f /etc/caddy/Caddyfile ] && grep -qE '^[[:space:]]*[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}[[:space:]]*\{' /etc/caddy/Caddyfile; then
    echo "В /etc/caddy/Caddyfile уже есть другие домены — дописываем ${DOMAIN} в конец."
    printf "\n%s\n" "${SITE_BLOCK}" >> /etc/caddy/Caddyfile
  else
    printf "%s\n" "${SITE_BLOCK}" > /etc/caddy/Caddyfile
  fi

  caddy validate --config /etc/caddy/Caddyfile
  systemctl enable --now caddy
  systemctl reload caddy || systemctl restart caddy
else
  echo "==> 7. Пропуск настройки Caddy (используется Nginx/Apache)."
fi

echo "==> 8. Настройка фаервола UFW (SSH, HTTP, HTTPS)..."
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo ""
echo "✅ Готово! Сервис slovo запущен на 127.0.0.1:${APP_PORT}."
if [ "$HAS_OTHER_PROXY" -eq 1 ]; then
  echo ""
  echo "Добавьте этот блок в ваш Nginx (/etc/nginx/sites-available/${DOMAIN}) и выпустите сертификат:"
  cat << NGINX_EOF
server {
    listen 80;
    server_name ${DOMAIN};

    location / {
        proxy_pass http://127.0.0.1:${APP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
NGINX_EOF
  echo ""
  echo "Затем выполните: sudo certbot --nginx -d ${DOMAIN}"
else
  echo "🌐 Откройте в браузере: https://${DOMAIN}"
fi
echo "📊 Логи: journalctl -u slovo -f"
