import http from 'node:http';
import { loadEnvFile, getConfig } from './config.js';
import { openDb } from './db.js';
import { createApp } from './app.js';
import { waStatus } from './whatsapp.js';

loadEnvFile();
const config = getConfig();
const db = openDb(config.dbPath);
const server = http.createServer(createApp({ db, config }));

server.listen(config.port, config.host, () => {
  const st = waStatus(config);
  console.log(`Prospector AI rodando em http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`);
  console.log(`WhatsApp: modo ${st.mode.toUpperCase()}${st.mode === 'test' ? ' (nenhuma mensagem real será enviada)' : st.live_ready ? ' (pronto)' : ` (faltam: ${st.send_missing.join(', ')})`}`);
  if (config.host !== '127.0.0.1' && !config.cookieSecure) console.warn('Aviso: exposto na rede sem COOKIE_SECURE=true. Use HTTPS em produção.');
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { server.close(() => { db.close(); process.exit(0); }); });
}
