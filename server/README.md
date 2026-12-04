# Сервер соединений Дубляжки

Маленький сервер на PeerJS: знакомит браузеры участников комнаты, дальше они общаются напрямую.

## Запуск на Render (бесплатно)

1. Если сервер живёт в этом же репозитории, на Render укажи Root Directory `server`. Иначе загрузи `package.json` и `server.js` в отдельный репозиторий.
2. На render.com войди через GitHub → New → Web Service → выбери этот репозиторий.
3. Настройки: Runtime — Node, Build Command — `npm install`, Start Command — `npm start`, Instance Type — Free.
4. После деплоя открой выданный адрес (например `https://dublyazhka-server.onrender.com`) — должна появиться строчка `{"name":"PeerJS Server", ...}`.
5. В файле `.env` в корне Дубляжки впиши этот адрес без `https://` в `VITE_SIGNAL_SERVER=` и запушь — Netlify пересоберёт сайт.

Бесплатный сервер на Render засыпает после 15 минут без подключений; первый вход после этого может занять до минуты — приложение подождёт и переподключится само.

## Проверка локально

```
npm install
npm start
```
