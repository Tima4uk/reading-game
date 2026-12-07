# Деплой на VPS (Ubuntu 26.04 — `vps-cf537829.vps.ovh.net`)

Ниже простая инструкция по запуску игры с авто-HTTPS, облачной синхронизацией SQLite и ежедневными бэкапами.

## Шаг 1. Бесплатное короткое имя (2 минуты, если нет домена)

Чтобы на планшете и телефоне полноценно работали PWA (установка на экран «Домой») и офлайн-режим, нужен HTTPS на доменном имени:

1. Зайдите на [duckdns.org](https://www.duckdns.org/) (вход через Google/GitHub).
2. Создайте короткий поддомен, например `slovo-dom.duckdns.org`.
3. Укажите в поле **current ip** IP-адрес вашего VPS во Франкфурте и нажмите **update ip**.

*(Запасной вариант без DuckDNS: использовать встроенное имя `vps-cf537829.vps.ovh.net`, но DuckDNS короче и надёжнее при выдаче SSL-сертификатов.)*

## Шаг 2. Установка на VPS одной командой

Подключитесь к серверу по SSH:

```bash
ssh ubuntu@vps-cf537829.vps.ovh.net
```

Скачайте и запустите скрипт установки (замените `slovo-dom.duckdns.org` на ваш адрес):

```bash
curl -fsSL https://raw.githubusercontent.com/Tima4uk/reading-game/main/deploy/setup-ubuntu.sh -o setup-ubuntu.sh
sudo bash setup-ubuntu.sh slovo-dom.duckdns.org
```

Скрипт сам установит Node.js 22+ (`node:sqlite`), Caddy (с автоматическим SSL-сертификатом Let's Encrypt), настроит UFW, создаст службу `slovo.service`, базу данных в `/var/lib/reading-game/slovo.db` и ежедневный бэкап в `/var/backups/reading-game`.

> **Сосуществование с другими проектами на одном VPS:**
> «Словознайка» слушает внутренний порт **`127.0.0.1:3000`** (`APP_PORT=3000`), поэтому не конфликтует, например, с `zacznijmy-mowic-po-polsku.duckdns.org` на порту `3010`. Скрипт не затирает существующий `/etc/caddy/Caddyfile` (аккуратно дописывает новый домен в конец), а если на VPS уже активен `nginx` или `apache2`, не ставит Caddy и печатает готовый конфиг для Nginx + `certbot`.

## Шаг 3. Синхронизация планшета и телефона

1. Откройте `https://slovo-dom.duckdns.org` на основном устройстве.
2. Нажмите **⚙️ Настройки** → блок **☁️ Семейная синхронизация** → **✨ Создать код семьи** (получится код вида `KOT-4821`).
3. На втором устройстве откройте тот же адрес, зайдите в **⚙️ Настройки**, введите этот код и нажмите **Войти**.

## Обновление приложения после `git push`

```bash
sudo git -C /opt/reading-game pull && sudo systemctl restart slovo
```

Если обновляетесь на этап 2 (нейронная озвучка `edge-tts`):

```bash
sudo apt-get update && sudo apt-get install -y python3-venv && \
sudo git -C /opt/reading-game pull && \
sudo python3 -m venv /opt/reading-game/.venv && \
sudo /opt/reading-game/.venv/bin/pip install --no-cache-dir --upgrade pip edge-tts && \
sudo cp /opt/reading-game/deploy/slovo.service /etc/systemd/system/slovo.service && \
sudo systemctl daemon-reload && sudo systemctl restart slovo && \
curl -s http://127.0.0.1:3000/api/health
```

## Полезные команды диагностики

```bash
# Статус сервиса и живые логи
sudo systemctl status slovo
sudo journalctl -u slovo -f

# Проверка API вручную
curl -s http://127.0.0.1:3000/api/health
```
