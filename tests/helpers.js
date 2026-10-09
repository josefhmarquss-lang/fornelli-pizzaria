import http from 'node:http';
import { createHmac } from 'node:crypto';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { getConfig } from '../server/config.js';

/** Sobe o servidor real (porta aleatória) com banco em memória. */
export async function startServer({ env = {}, fetchImpl } = {}) {
  const config = getConfig({
    WHATSAPP_VERIFY_TOKEN: 'verify-123',
    WHATSAPP_APP_SECRET: 'app-secret-xyz',
    ...env,
  });
  const db = openDb(':memory:');
  const server = http.createServer(createApp({ db, config, fetchImpl }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = makeClient(base);
  return { db, config, server, base, client, close: () => new Promise((r) => server.close(r)) };
}

export function makeClient(base) {
  let cookie = '';
  async function call(method, path, body, { headers = {}, csrf = true, raw } = {}) {
    const h = { ...headers };
    if (cookie) h.Cookie = cookie;
    if (csrf) h['X-Requested-With'] = 'prospector';
    let payload;
    if (raw !== undefined) payload = raw;
    else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(base + path, { method, headers: h, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].startsWith('sid=') && set.split(';')[0] !== 'sid=' ? set.split(';')[0] : '';
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* texto */ }
    return { status: res.status, json, text, headers: res.headers };
  }
  return {
    get: (p, o) => call('GET', p, undefined, o),
    post: (p, b, o) => call('POST', p, b ?? {}, o),
    patch: (p, b, o) => call('PATCH', p, b ?? {}, o),
    put: (p, b, o) => call('PUT', p, b ?? {}, o),
    del: (p, b, o) => call('DELETE', p, b ?? {}, o),
    call,
    clearCookie: () => { cookie = ''; },
  };
}

export async function setupAdmin(s) {
  const r = await s.client.post('/api/auth/setup', { email: 'admin@example.com', password: 'senha-forte-123' });
  if (r.status !== 200) throw new Error('setup falhou: ' + r.text);
  return r.json.user;
}

export const REST = (over = {}) => ({
  name: 'Pizzaria Teste', segment: 'pizzaria', city: 'Maceió', state: 'AL', ...over,
});

export function signedWebhook(secret, payload) {
  const raw = JSON.stringify(payload);
  const sig = 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex');
  return { raw, sig };
}

export function inboundPayload({ from, id, text, ts = Math.floor(Date.now() / 1000) }) {
  return { object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: { messages: [{ from, id, timestamp: String(ts), type: 'text', text: { body: text } }] } }] }] };
}
