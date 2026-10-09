import { readFile } from 'node:fs/promises';
import { join, normalize, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HttpError, SEGMENTS, STATES, STATUSES, CLASSIFICATIONS, CONTACT_STATUSES, normalizeUrl, normalizeKey, str, nowIso,
} from './util.js';
import {
  createSession, getSessionUser, destroySession, parseCookies, login, hashPassword, validatePasswordStrength, validateEmail, LoginLimiter,
} from './auth.js';
import * as repo from './repo.js';
import * as msg from './messaging.js';
import { analyzeRules, analyzeWithLlm } from './ai.js';
import { runDiscovery, SOURCES } from './discovery.js';
import { waStatus, verifySignature } from './whatsapp.js';

const PUBLIC_DIR = resolve(fileURLToPath(new URL('../public', import.meta.url)));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
};

export function createApp({ db, config, fetchImpl = globalThis.fetch }) {
  const routes = [];
  const limiter = new LoginLimiter();
  const route = (method, path, opts, handler) => {
    if (typeof opts === 'function') { handler = opts; opts = {}; }
    const keys = [];
    const re = new RegExp('^' + path.replace(/:([a-z_]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, ...opts, handler });
  };
  const admin = { roles: ['admin'] };
  const id = (c) => {
    const n = Number(c.params.id);
    if (!Number.isInteger(n) || n < 1) throw new HttpError(400, 'Identificador inválido');
    return n;
  };

  /* ---------- autenticação ---------- */
  const cookieHeader = (token, expires) => {
    const parts = [`sid=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Expires=${expires.toUTCString()}`];
    if (config.cookieSecure) parts.push('Secure');
    return parts.join('; ');
  };
  route('GET', '/api/auth/status', { auth: false }, () => ({
    setup_required: db.prepare('SELECT COUNT(*) n FROM users').get().n === 0,
  }));
  route('POST', '/api/auth/setup', { auth: false }, (c) => {
    if (db.prepare('SELECT COUNT(*) n FROM users').get().n > 0) throw new HttpError(403, 'A configuração inicial já foi feita');
    const email = validateEmail(c.body.email);
    validatePasswordStrength(c.body.password);
    const uid = Number(db.prepare('INSERT INTO users(email,password_hash,role,created_at) VALUES (?,?,?,?)')
      .run(email, hashPassword(c.body.password), 'admin', nowIso()).lastInsertRowid);
    const s = createSession(db, uid, config.sessionHours);
    c.res.setHeader('Set-Cookie', cookieHeader(s.token, s.expires));
    return { user: { id: uid, email, role: 'admin' } };
  });
  route('POST', '/api/auth/login', { auth: false }, (c) => {
    const key = `${c.req.socket.remoteAddress}|${String(c.body.email || '').toLowerCase()}`;
    if (limiter.blocked(key)) throw new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos.');
    const user = login(db, c.body.email, c.body.password);
    if (!user) { limiter.fail(key); throw new HttpError(401, 'E-mail ou senha incorretos'); }
    limiter.reset(key);
    const s = createSession(db, user.id, config.sessionHours);
    c.res.setHeader('Set-Cookie', cookieHeader(s.token, s.expires));
    return { user: { id: user.id, email: user.email, role: user.role } };
  });
  route('POST', '/api/auth/logout', { auth: false }, (c) => {
    destroySession(db, c.cookies.sid);
    c.res.setHeader('Set-Cookie', cookieHeader('', new Date(0)));
    return { ok: true };
  });
  route('GET', '/api/auth/me', (c) => ({ user: c.user }));

  route('GET', '/api/users', admin, () => db.prepare('SELECT id,email,role,created_at FROM users ORDER BY id').all());
  route('POST', '/api/users', admin, (c) => {
    const email = validateEmail(c.body.email);
    validatePasswordStrength(c.body.password);
    const role = c.body.role === 'admin' ? 'admin' : 'operator';
    try {
      const uid = Number(db.prepare('INSERT INTO users(email,password_hash,role,created_at) VALUES (?,?,?,?)').run(email, hashPassword(c.body.password), role, nowIso()).lastInsertRowid);
      return { id: uid, email, role };
    } catch (e) {
      if (/UNIQUE/.test(e.message)) throw new HttpError(409, 'E-mail já cadastrado');
      throw e;
    }
  });

  /* ---------- metadados e configurações ---------- */
  route('GET', '/api/meta', () => ({
    segments: SEGMENTS, states: STATES, statuses: STATUSES, classifications: CLASSIFICATIONS, contact_statuses: CONTACT_STATUSES,
    variables: msg.VARIABLES, sources: SOURCES, cities: repo.distinctCities(db),
  }));
  route('GET', '/api/settings', () => repo.getSettings(db));
  route('PUT', '/api/settings', admin, (c) => repo.saveSettings(db, c.body));
  route('GET', '/api/whatsapp/status', () => waStatus(config));
  route('POST', '/api/whatsapp/simulate-inbound', (c) => {
    if (config.wa.mode !== 'test') throw new HttpError(403, 'Simulação só existe no modo de teste');
    const text = str(c.body.text, 'Texto', { required: true, max: 1000 });
    if (!c.body.phone) throw new HttpError(400, 'Informe o telefone');
    return msg.recordInbound(db, { phone: c.body.phone, text, isTest: 1 });
  });

  /* ---------- painel ---------- */
  route('GET', '/api/dashboard', (c) => repo.dashboard(db, c.query));
  route('GET', '/api/cities', (c) => repo.distinctCities(db, c.query.state));

  /* ---------- restaurantes ---------- */
  route('GET', '/api/restaurants', (c) => repo.listRestaurants(db, c.query));
  route('GET', '/api/restaurants/export.csv', (c) => ({
    __raw: repo.exportCsv(db, c.query), type: 'text/csv; charset=utf-8', filename: `restaurantes-${nowIso().slice(0, 10)}.csv`,
  }));
  route('POST', '/api/restaurants/import', (c) => repo.importCsv(db, c.body.csv, c.user.id));
  route('POST', '/api/restaurants', (c) => repo.insertRestaurant(db, c.body, { userId: c.user.id }));
  route('GET', '/api/restaurants/:id', (c) => {
    const i = id(c);
    const r = repo.getRestaurant(db, i);
    return {
      restaurant: r,
      suppressed: !!r.phone_norm && repo.isSuppressed(db, r.phone_norm),
      interactions: db.prepare('SELECT * FROM interactions WHERE restaurant_id=? ORDER BY created_at DESC, id DESC LIMIT 200').all(i),
      messages: db.prepare('SELECT * FROM messages WHERE restaurant_id=? ORDER BY created_at DESC, id DESC LIMIT 100').all(i),
      consent_log: db.prepare('SELECT * FROM consent_log WHERE restaurant_id=? ORDER BY created_at DESC, id DESC').all(i),
    };
  });
  route('PATCH', '/api/restaurants/:id', (c) => repo.updateRestaurant(db, id(c), c.body, { userId: c.user.id }));
  route('DELETE', '/api/restaurants/:id', admin, (c) => { repo.deleteRestaurant(db, id(c)); return { ok: true }; });
  route('POST', '/api/restaurants/:id/interactions', (c) => { repo.addUserInteraction(db, id(c), c.body, c.user.id); return { ok: true }; });
  route('POST', '/api/restaurants/:id/classify', (c) => repo.setManualClassification(db, id(c), c.body, c.user.id));
  route('GET', '/api/restaurants/:id/analysis', (c) => analyzeRules(db, repo.getRestaurant(db, id(c))));
  route('POST', '/api/restaurants/:id/analysis', async (c) => analyzeWithLlm(db, config, fetchImpl, repo.getRestaurant(db, id(c))));
  route('POST', '/api/restaurants/:id/consent', (c) => repo.applyConsent(db, id(c), c.body, c.user.id));
  route('POST', '/api/restaurants/:id/messages', (c) => msg.createDraft(db, id(c), c.body, c.user.id));

  /* ---------- mensagens ---------- */
  route('PATCH', '/api/messages/:id', (c) => msg.editDraft(db, id(c), c.body));
  route('POST', '/api/messages/:id/approve', (c) => msg.approveDraft(db, id(c), c.user.id));
  route('POST', '/api/messages/:id/send', async (c) => msg.sendMessage(db, config, fetchImpl, id(c)));
  route('DELETE', '/api/messages/:id', (c) => { msg.deleteDraft(db, id(c)); return { ok: true }; });
  route('GET', '/api/conversations', () => msg.listConversations(db));
  route('GET', '/api/conversations/:phone', (c) => msg.conversationMessages(db, c.params.phone));
  route('POST', '/api/conversations/:phone/reply', async (c) => msg.sendReply(db, config, fetchImpl, c.params.phone, c.body.body, c.user.id));

  /* ---------- modelos ---------- */
  const validateTemplate = (b) => {
    const name = str(b.name, 'Nome do modelo', { required: true, min: 2, max: 80 });
    const body = str(b.body, 'Texto', { required: true, min: 10, max: 1000 });
    const r = msg.renderTemplate(body, {});
    if (r.unknown.length) throw new HttpError(400, `Variáveis desconhecidas: ${r.unknown.join(', ')}`);
    const wa = str(b.wa_template_name, 'Nome do modelo na Meta', { max: 100 });
    if (wa && !/^[a-z0-9_]+$/.test(wa)) throw new HttpError(400, 'Nome do modelo na Meta: apenas minúsculas, números e _');
    const params = (str(b.wa_params, 'Parâmetros', { max: 200 }) || '').split(',').map((s) => s.trim()).filter(Boolean);
    for (const p of params) if (!(p in msg.VARIABLES)) throw new HttpError(400, `Parâmetro desconhecido: ${p}`);
    return { name, body, wa, lang: str(b.wa_language, 'Idioma', { max: 10 }) || 'pt_BR', params: params.join(',') };
  };
  route('GET', '/api/templates', () => db.prepare('SELECT * FROM templates ORDER BY name').all());
  route('POST', '/api/templates', (c) => {
    const t = validateTemplate(c.body);
    try {
      const n = nowIso();
      const tid = Number(db.prepare('INSERT INTO templates(name,body,wa_template_name,wa_language,wa_params,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(t.name, t.body, t.wa, t.lang, t.params, n, n).lastInsertRowid);
      return db.prepare('SELECT * FROM templates WHERE id=?').get(tid);
    } catch (e) {
      if (/UNIQUE/.test(e.message)) throw new HttpError(409, 'Já existe um modelo com esse nome');
      throw e;
    }
  });
  route('PUT', '/api/templates/:id', (c) => {
    const i = id(c);
    if (!db.prepare('SELECT 1 FROM templates WHERE id=?').get(i)) throw new HttpError(404, 'Modelo não encontrado');
    const t = validateTemplate(c.body);
    try {
      db.prepare('UPDATE templates SET name=?,body=?,wa_template_name=?,wa_language=?,wa_params=?,updated_at=? WHERE id=?').run(t.name, t.body, t.wa, t.lang, t.params, nowIso(), i);
    } catch (e) {
      if (/UNIQUE/.test(e.message)) throw new HttpError(409, 'Já existe um modelo com esse nome');
      throw e;
    }
    return db.prepare('SELECT * FROM templates WHERE id=?').get(i);
  });
  route('DELETE', '/api/templates/:id', (c) => { db.prepare('DELETE FROM templates WHERE id=?').run(id(c)); return { ok: true }; });
  route('POST', '/api/templates/preview', (c) => {
    const body = str(c.body.body, 'Texto', { required: true, max: 1500 });
    const r = c.body.restaurant_id ? repo.getRestaurant(db, Number(c.body.restaurant_id)) : null;
    const vars = r ? msg.varsFor(r, repo.getSettings(db)) : { ...msg.varsFor({ name: 'Nome do restaurante', city: 'Cidade', state: 'UF', segment: 'restaurante' }, repo.getSettings(db)) };
    return msg.renderTemplate(body, vars);
  });

  /* ---------- consentimento / supressão ---------- */
  route('GET', '/api/consent-texts', () => db.prepare('SELECT * FROM consent_texts ORDER BY created_at DESC').all());
  route('POST', '/api/consent-texts', admin, (c) => {
    const version = str(c.body.version, 'Versão', { required: true, min: 1, max: 40 });
    const text = str(c.body.text, 'Texto', { required: true, min: 20, max: 2000 });
    try {
      db.prepare('INSERT INTO consent_texts(version,text,created_at) VALUES (?,?,?)').run(version, text, nowIso());
    } catch (e) {
      if (/UNIQUE|PRIMARY/.test(e.message)) throw new HttpError(409, 'Essa versão já existe (versões não podem ser alteradas)');
      throw e;
    }
    return { version, text };
  });
  route('GET', '/api/suppression', () => db.prepare('SELECT * FROM suppression ORDER BY created_at DESC').all());
  route('POST', '/api/suppression', (c) => { repo.addSuppressionManual(db, c.body, c.user.id); return { ok: true }; });
  route('DELETE', '/api/suppression/:phone', admin, (c) => { repo.removeSuppression(db, c.params.phone, c.body || {}, c.user.id); return { ok: true }; });

  /* ---------- descoberta ---------- */
  route('GET', '/api/discovery/runs', () => db.prepare('SELECT * FROM discovery_runs ORDER BY id DESC LIMIT 50').all());
  route('POST', '/api/discovery/run', async (c) => runDiscovery(db, config, fetchImpl, c.body, c.user.id));

  /* ---------- webhook do WhatsApp (público, validado por token/assinatura) ---------- */
  route('GET', '/webhook/whatsapp', { auth: false, csrf: false }, (c) => {
    const q = c.query;
    if (config.wa.verifyToken && q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === config.wa.verifyToken) {
      return { __raw: String(q['hub.challenge'] || ''), type: 'text/plain; charset=utf-8' };
    }
    throw new HttpError(403, 'Verificação inválida');
  });
  route('POST', '/webhook/whatsapp', { auth: false, csrf: false, raw: true }, (c) => {
    if (!config.wa.appSecret) throw new HttpError(503, 'Webhook não configurado (WHATSAPP_APP_SECRET ausente)');
    if (!verifySignature(c.raw, c.req.headers['x-hub-signature-256'], config.wa.appSecret)) throw new HttpError(401, 'Assinatura inválida');
    let payload;
    try { payload = JSON.parse(c.raw.toString('utf8')); } catch { throw new HttpError(400, 'JSON inválido'); }
    msg.handleWebhookPayload(db, payload);
    return { ok: true };
  });

  /* ---------- infraestrutura HTTP ---------- */
  function securityHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  }
  function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    res.writeHead(status, { 'Content-Type': type, 'Content-Length': buf.length, ...extra });
    res.end(buf);
  }
  async function readBody(req, limit) {
    const chunks = [];
    let size = 0;
    for await (const ch of req) {
      size += ch.length;
      if (size > limit) throw new HttpError(413, 'Corpo da requisição grande demais');
      chunks.push(ch);
    }
    return Buffer.concat(chunks);
  }

  async function handleApi(req, res, url) {
    const route_ = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
    if (!route_) {
      if (routes.some((r) => r.re.test(url.pathname))) throw new HttpError(405, 'Método não permitido');
      throw new HttpError(404, 'Rota não encontrada');
    }
    const m = url.pathname.match(route_.re);
    const params = {};
    route_.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    const cookies = parseCookies(req.headers.cookie);
    const mutating = !['GET', 'HEAD'].includes(req.method);
    if (mutating && route_.csrf !== false) {
      // Defesa contra CSRF: exige cabeçalho personalizado (navegadores não o enviam em formulários entre sites) e confere a origem.
      if (req.headers['x-requested-with'] !== 'prospector') throw new HttpError(403, 'Requisição bloqueada (CSRF)');
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, 'Origem não permitida');
    }
    let user = null;
    if (route_.auth !== false) {
      user = getSessionUser(db, cookies.sid);
      if (!user) throw new HttpError(401, 'Faça login para continuar');
      if (route_.roles && !route_.roles.includes(user.role)) throw new HttpError(403, 'Sem permissão para esta ação');
    }
    const query = Object.fromEntries(url.searchParams);
    let body = {};
    let raw = null;
    if (mutating) {
      raw = await readBody(req, route_.raw ? 1_000_000 : 6_000_000);
      if (!route_.raw && raw.length) {
        try { body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'JSON inválido'); }
        if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Corpo deve ser um objeto JSON');
      }
    }
    const out = await route_.handler({ req, res, params, query, body, raw, user, cookies });
    if (out && out.__raw !== undefined) {
      const extra = { 'Cache-Control': 'no-store' };
      if (out.filename) extra['Content-Disposition'] = `attachment; filename="${out.filename}"`;
      return send(res, 200, out.__raw, out.type, extra);
    }
    return send(res, 200, out ?? { ok: true }, undefined, { 'Cache-Control': 'no-store' });
  }

  async function serveStatic(req, res, url) {
    if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError(405, 'Método não permitido');
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    const file = resolve(join(PUBLIC_DIR, normalize(p)));
    if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + sep)) throw new HttpError(404, 'Não encontrado');
    try {
      const data = await readFile(file);
      return send(res, 200, data, MIME[extname(file)] || 'application/octet-stream', { 'Cache-Control': 'no-cache' });
    } catch {
      throw new HttpError(404, 'Não encontrado');
    }
  }

  return async function handler(req, res) {
    securityHeaders(res);
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/webhook/')) return await handleApi(req, res, url);
      return await serveStatic(req, res, url);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message, details: e.details });
      if (e instanceof URIError) return send(res, 400, { error: 'URL inválida' });
      console.error('[erro interno]', e);
      return send(res, 500, { error: 'Erro interno do servidor' });
    }
  };
}
