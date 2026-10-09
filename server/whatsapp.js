import { createHmac, timingSafeEqual } from 'node:crypto';

/** Estado da integração. Nunca devolve segredos. */
export function waStatus(config) {
  const wa = config.wa;
  const missing = [];
  if (!wa.token) missing.push('WHATSAPP_TOKEN');
  if (!wa.phoneNumberId) missing.push('WHATSAPP_PHONE_NUMBER_ID');
  const webhookMissing = [];
  if (!wa.verifyToken) webhookMissing.push('WHATSAPP_VERIFY_TOKEN');
  if (!wa.appSecret) webhookMissing.push('WHATSAPP_APP_SECRET');
  return {
    mode: wa.mode,
    live_ready: wa.mode === 'live' && missing.length === 0,
    send_missing: missing,
    webhook_missing: webhookMissing,
    api_version: wa.apiVersion,
    webhook_path: '/webhook/whatsapp',
  };
}

export function verifySignature(rawBody, header, appSecret) {
  if (!appSecret || !header || !String(header).startsWith('sha256=')) return false;
  const expected = createHmac('sha256', appSecret).update(rawBody).digest();
  let given;
  try { given = Buffer.from(String(header).slice(7), 'hex'); } catch { return false; }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function post(config, fetchImpl, payload) {
  const { wa } = config;
  const url = `https://graph.facebook.com/${wa.apiVersion}/${encodeURIComponent(wa.phoneNumberId)}/messages`;
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${wa.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...payload }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new Error(`Falha de rede ao chamar a API do WhatsApp: ${e.name === 'TimeoutError' ? 'tempo esgotado' : 'sem conexão'}`);
  }
  let data = null;
  try { data = await res.json(); } catch { /* resposta sem JSON */ }
  if (!res.ok) {
    const err = data?.error;
    throw new Error(`WhatsApp API ${res.status}${err ? `: (${err.code}) ${String(err.message || '').slice(0, 300)}` : ''}`);
  }
  const id = data?.messages?.[0]?.id;
  if (!id) throw new Error('Resposta da API sem identificador de mensagem');
  return id;
}

export const sendText = (config, fetchImpl, to, body) =>
  post(config, fetchImpl, { to, type: 'text', text: { preview_url: true, body } });

export const sendTemplate = (config, fetchImpl, to, name, language, params) =>
  post(config, fetchImpl, {
    to,
    type: 'template',
    template: {
      name,
      language: { code: language },
      components: params.length
        ? [{ type: 'body', parameters: params.map((p) => ({ type: 'text', text: String(p).replace(/[\r\n\t]+/g, ' ').slice(0, 1000) })) }]
        : [],
    },
  });
