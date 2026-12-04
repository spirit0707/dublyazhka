// Сервер соединений для Дубляжки.
// Он только знакомит браузеры друг с другом; голоса и видео идут напрямую между участниками.
const { PeerServer } = require('peer');

const port = Number(process.env.PORT) || 9000;

const server = PeerServer({
  port,
  host: '0.0.0.0',     // Render ждёт сервер на всех адресах
  path: '/',
  proxied: true,          // Render и похожие хостинги стоят за прокси
  allow_discovery: false, // не отдаём список подключённых
  alive_timeout: 60000,
});

server.on('connection', client => console.log('+', client.getId()));
server.on('disconnect', client => console.log('-', client.getId()));

console.log(`Сервер соединений Дубляжки слушает порт ${port}`);
