import { HttpError, SEGMENTS, nowIso, sha256, normalizePhone, phoneVariants, normalizeKey, str } from './util.js';
import { getSettings, getRestaurant, isSuppressed, addSuppression, addInteraction } from './repo.js';
import { sendText, sendTemplate, waStatus } from './whatsapp.js';
import { tx } from './db.js';

export const VARIABLES = {
  nome: 'Nome do restaurante',
  cidade: 'Cidade',
  estado: 'Estado (UF)',
  segmento: 'Segmento',
  link_demo: 'Link da demonstração',
  link_video: 'Link do vídeo de apresentação',
  link_vendas: 'Link da página de vendas',
};

export function varsFor(restaurant, settings) {
  return {
    nome: restaurant?.name || '',
    cidade: restaurant?.city || '',
    estado: restaurant?.state || '',
    segmento: restaurant ? (SEGMENTS[restaurant.segment] || restaurant.segment).toLowerCase() : '',
    link_demo: settings.demo_url || '',
    link_video: settings.video_url || '',
    link_vendas: settings.sales_url || '',
  };
}

/** Substitui {{variavel}}. Retorna o texto e listas de variáveis desconhecidas / sem valor. */
export function renderTemplate(body, vars) {
  const unknown = new Set();
  const missing = new Set();
  const text = String(body).replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, raw) => {
    const k = raw.toLowerCase();
    if (!(k in VARIABLES)) { unknown.add(raw); return `{{${raw}}}`; }
    if (!vars[k]) { missing.add(k); return `{{${k}}}`; }
    return vars[k];
  });
  return { text, unknown: [...unknown], missing: [...missing] };
}

function strictRender(body, vars) {
  const r = renderTemplate(body, vars);
  if (r.unknown.length) throw new HttpError(400, `Variáveis desconhecidas: ${r.unknown.join(', ')}`);
  if (r.missing.length) throw new HttpError(400, `Variáveis sem valor (configure em Configurações ou no cadastro): ${r.missing.join(', ')}`);
  return r.text;
}

/* ---------- rascunhos e aprovação ---------- */
export function createDraft(db, restaurantId, body, userId) {
  const r = getRestaurant(db, restaurantId);
  const settings = getSettings(db);
  let text;
  let templateId = null;
  if (body.template_id) {
    const t = db.prepare('SELECT * FROM templates WHERE id=?').get(body.template_id);
    if (!t) throw new HttpError(404, 'Modelo não encontrado');
    templateId = t.id;
    text = strictRender(t.body, varsFor(r, settings));
  } else {
    text = strictRender(str(body.body, 'Mensagem', { required: true, min: 5, max: 1500 }), varsFor(r, settings));
  }
  const info = db.prepare(
    `INSERT INTO messages(restaurant_id,phone_norm,direction,kind,body,body_hash,template_id,status,created_by,created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
  ).run(r.id, r.phone_norm, 'out', 'outreach', text, sha256(normalizeKey(text)), templateId, 'draft', userId, nowIso());
  return getMessage(db, Number(info.lastInsertRowid));
}

export function getMessage(db, id) {
  const m = db.prepare('SELECT * FROM messages WHERE id=?').get(id);
  if (!m) throw new HttpError(404, 'Mensagem não encontrada');
  return m;
}

export function editDraft(db, id, body) {
  const m = getMessage(db, id);
  if (m.direction !== 'out' || !['draft', 'approved'].includes(m.status)) throw new HttpError(409, 'Só é possível editar rascunhos');
  if (m.template_id) throw new HttpError(409, 'Esta mensagem vem de um modelo. Edite o modelo e crie um novo rascunho.');
  const r = m.restaurant_id ? getRestaurant(db, m.restaurant_id) : null;
  const text = strictRender(str(body.body, 'Mensagem', { required: true, min: 5, max: 1500 }), varsFor(r, getSettings(db)));
  // Editar remove a aprovação: o novo texto precisa ser revisado de novo.
  db.prepare(`UPDATE messages SET body=?,body_hash=?,status='draft',approved_by=NULL,approved_at=NULL WHERE id=?`).run(text, sha256(normalizeKey(text)), id);
  return getMessage(db, id);
}

export function approveDraft(db, id, userId) {
  const m = getMessage(db, id);
  if (m.status !== 'draft' || m.kind !== 'outreach') throw new HttpError(409, 'Somente rascunhos podem ser aprovados');
  if (/\{\{/.test(m.body)) throw new HttpError(409, 'A mensagem ainda contém variáveis não preenchidas');
  db.prepare(`UPDATE messages SET status='approved',approved_by=?,approved_at=? WHERE id=?`).run(userId, nowIso(), id);
  return getMessage(db, id);
}

export function deleteDraft(db, id) {
  const m = getMessage(db, id);
  if (!['draft', 'approved', 'failed'].includes(m.status) || m.direction !== 'out') throw new HttpError(409, 'Só rascunhos, aprovadas ou falhas podem ser removidas');
  db.prepare('DELETE FROM messages WHERE id=?').run(id);
}

/* ---------- regras de bloqueio antes de qualquer envio ---------- */
export function lastInboundAt(db, phoneNorm) {
  const vs = phoneVariants(phoneNorm);
  if (!vs.length) return null;
  const r = db.prepare(`SELECT MAX(created_at) t FROM messages WHERE direction='in' AND phone_norm IN (${vs.map(() => '?').join(',')})`).get(...vs);
  return r?.t || null;
}
export const inServiceWindow = (db, phoneNorm) => {
  const t = lastInboundAt(db, phoneNorm);
  return !!t && Date.now() - new Date(t).getTime() < 24 * 3600_000;
};

/** Lista de motivos de bloqueio (vazia = pode enviar). */
export function evaluateSend(db, config, message, restaurant) {
  const blocks = [];
  const isTest = config.wa.mode !== 'live';
  const phone = message.phone_norm;
  if (!phone) blocks.push('O restaurante não tem telefone válido cadastrado.');
  if (phone && isSuppressed(db, phone)) blocks.push('Número na lista de supressão (pediu para não receber mensagens).');
  if (restaurant?.status === 'do_not_contact') blocks.push('Restaurante marcado como "não contatar".');

  if (message.kind === 'outreach') {
    if (message.status !== 'approved') blocks.push('A mensagem precisa ser revisada e aprovada antes do envio.');
    const r = restaurant;
    if (!r || r.contact_status !== 'authorized') blocks.push('Sem consentimento: o contato não autorizou receber mensagens comerciais.');
    else if (!r.consent_at || !r.consent_source || !r.consent_evidence || !r.consent_text_version) blocks.push('Consentimento incompleto (faltam data, origem, evidência ou versão do texto).');
    if (phone) {
      const vs = phoneVariants(phone);
      const ph = vs.map(() => '?').join(',');
      const base = `phone_norm IN (${ph}) AND direction='out' AND kind='outreach' AND is_test=? AND status IN ('sending','sent','delivered','read') AND id<>?`;
      const dupSince = new Date(Date.now() - config.dupDays * 86400_000).toISOString();
      const dup = db.prepare(`SELECT COUNT(*) n FROM messages WHERE ${base} AND body_hash=? AND created_at>=?`)
        .get(...vs, isTest ? 1 : 0, message.id, message.body_hash, dupSince).n;
      if (dup) blocks.push(`Mensagem duplicada: o mesmo texto já foi enviado a este número nos últimos ${config.dupDays} dias.`);
      const freqSince = new Date(Date.now() - config.freq.days * 86400_000).toISOString();
      const cnt = db.prepare(`SELECT COUNT(*) n FROM messages WHERE ${base} AND created_at>=?`).get(...vs, isTest ? 1 : 0, message.id, freqSince).n;
      if (cnt >= config.freq.count) blocks.push(`Limite de frequência atingido (${config.freq.count} mensagem(ns) a cada ${config.freq.days} dias por contato).`);
    }
    if (!isTest && phone) {
      const st = waStatus(config);
      if (!st.live_ready) blocks.push(`WhatsApp (modo live) não configurado: faltam ${st.send_missing.join(', ')}.`);
      const t = message.template_id ? db.prepare('SELECT * FROM templates WHERE id=?').get(message.template_id) : null;
      const canFreeText = inServiceWindow(db, phone);
      if (!canFreeText && !(t && t.wa_template_name)) {
        blocks.push('Fora da janela de 24h só é possível enviar um modelo de mensagem aprovado pela Meta (informe o nome do modelo aprovado no modelo local).');
      }
    }
  } else if (message.kind === 'reply') {
    if (phone && !inServiceWindow(db, phone) && !isTest) blocks.push('Janela de 24h encerrada: só é possível responder livremente até 24h após a última mensagem do contato.');
    if (phone && isTest && !lastInboundAt(db, phone)) blocks.push('Não há mensagem recebida deste contato para responder.');
    if (!isTest) {
      const st = waStatus(config);
      if (!st.live_ready) blocks.push(`WhatsApp (modo live) não configurado: faltam ${st.send_missing.join(', ')}.`);
    }
  }
  return blocks;
}

/* ---------- envio ---------- */
async function dispatch(db, config, fetchImpl, message, restaurant) {
  const isTest = config.wa.mode !== 'live';
  const now = nowIso();
  // Transição atômica: impede envio duplo por cliques repetidos.
  const claim = db.prepare(`UPDATE messages SET status='sending',is_test=? WHERE id=? AND status IN ('approved','draft')`)
    .run(isTest ? 1 : 0, message.id);
  if (!claim.changes) throw new HttpError(409, 'Esta mensagem já está sendo enviada ou foi enviada.');
  try {
    let waId = null;
    if (!isTest) {
      const to = message.phone_norm;
      const t = message.template_id ? db.prepare('SELECT * FROM templates WHERE id=?').get(message.template_id) : null;
      if (message.kind === 'outreach' && t?.wa_template_name && !inServiceWindow(db, to)) {
        const vars = varsFor(restaurant, getSettings(db));
        const params = String(t.wa_params || '').split(',').map((s) => s.trim()).filter(Boolean).map((k) => vars[k] ?? '');
        waId = await sendTemplate(config, fetchImpl, to, t.wa_template_name, t.wa_language || 'pt_BR', params);
      } else {
        waId = await sendText(config, fetchImpl, to, message.body);
      }
    }
    db.prepare(`UPDATE messages SET status='sent',wa_message_id=?,sent_at=?,error=NULL WHERE id=?`).run(waId, now, message.id);
    if (restaurant) {
      db.prepare(`UPDATE restaurants SET last_contact_at=?,status=CASE WHEN status IN ('new','in_review') THEN 'contacted' ELSE status END,updated_at=? WHERE id=?`).run(now, now, restaurant.id);
      addInteraction(db, restaurant.id, 'system', `Mensagem ${isTest ? '(TESTE, não enviada de verdade) ' : ''}enviada via WhatsApp.`);
    }
  } catch (e) {
    const msg = String(e.message || e).replace(config.wa.token || '\u0000', '[token]').slice(0, 500);
    db.prepare(`UPDATE messages SET status='failed',error=? WHERE id=?`).run(msg, message.id);
    throw new HttpError(502, `Falha no envio: ${msg}`);
  }
  return getMessage(db, message.id);
}

export async function sendMessage(db, config, fetchImpl, id) {
  const m = getMessage(db, id);
  if (m.direction !== 'out') throw new HttpError(400, 'Mensagem inválida');
  const r = m.restaurant_id ? getRestaurant(db, m.restaurant_id) : null;
  const blocks = evaluateSend(db, config, m, r);
  if (blocks.length) throw new HttpError(422, 'Envio bloqueado', { blocks });
  return dispatch(db, config, fetchImpl, m, r);
}

export async function sendReply(db, config, fetchImpl, phoneRaw, body, userId) {
  const phone = normalizePhone(phoneRaw);
  if (!phone) throw new HttpError(400, 'Telefone inválido');
  const text = str(body, 'Mensagem', { required: true, min: 1, max: 1500 });
  const vs = phoneVariants(phone);
  const r = db.prepare(`SELECT * FROM restaurants WHERE phone_norm IN (${vs.map(() => '?').join(',')})`).get(...vs) || null;
  const info = db.prepare(
    `INSERT INTO messages(restaurant_id,phone_norm,direction,kind,body,body_hash,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
  ).run(r?.id ?? null, phone, 'out', 'reply', text, sha256(normalizeKey(text)), 'approved', userId, nowIso());
  const id = Number(info.lastInsertRowid);
  const m = getMessage(db, id);
  const blocks = evaluateSend(db, config, m, r);
  if (blocks.length) {
    db.prepare('DELETE FROM messages WHERE id=?').run(id);
    throw new HttpError(422, 'Envio bloqueado', { blocks });
  }
  return dispatch(db, config, fetchImpl, m, r);
}

/* ---------- recebimento (webhook) ---------- */
const OPT_OUT_TOKENS = new Set(['parar', 'pare', 'stop', 'sair', 'cancelar', 'cancela', 'descadastrar', 'descadastre', 'remover', 'remova', 'unsubscribe']);
const OPT_OUT_PHRASES = ['nao quero receber', 'nao envie', 'nao mande', 'nao me envie', 'nao me mande', 'parar de receber', 'sair da lista', 'nao tenho interesse em receber'];

export function isOptOut(text) {
  const k = normalizeKey(text);
  if (!k) return false;
  if (k.split(' ').some((w) => OPT_OUT_TOKENS.has(w))) return true;
  return OPT_OUT_PHRASES.some((p) => k.includes(p));
}

function findRestaurantByPhone(db, phone) {
  const vs = phoneVariants(phone);
  if (!vs.length) return null;
  return db.prepare(`SELECT * FROM restaurants WHERE phone_norm IN (${vs.map(() => '?').join(',')})`).get(...vs) || null;
}

export function recordInbound(db, { phone, waId, text, isTest = 0, timestamp = null }) {
  const norm = normalizePhone(phone) || String(phone || '').replace(/\D/g, '') || null;
  if (waId && db.prepare('SELECT 1 FROM messages WHERE wa_message_id=?').get(waId)) return { duplicate: true };
  const r = norm ? findRestaurantByPhone(db, norm) : null;
  const when = timestamp ? new Date(Number(timestamp) * 1000).toISOString() : nowIso();
  const optOut = isOptOut(text);
  tx(db, () => {
    db.prepare(
      `INSERT INTO messages(restaurant_id,phone_norm,direction,kind,body,status,is_test,wa_message_id,created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    ).run(r?.id ?? null, norm, 'in', 'inbound', String(text).slice(0, 4000), 'received', isTest, waId || null, when);
    if (optOut && norm) {
      addSuppression(db, norm, { reason: 'Pedido de parada recebido por WhatsApp', source: 'inbound_optout' });
      const vs = phoneVariants(norm);
      db.prepare(`UPDATE restaurants SET contact_status='revoked',consent_revoked_at=?,status='do_not_contact',updated_at=? WHERE phone_norm IN (${vs.map(() => '?').join(',')})`).run(nowIso(), nowIso(), ...vs);
      db.prepare(`INSERT INTO consent_log(restaurant_id,phone_norm,action,source,evidence,created_at) VALUES (?,?,?,?,?,?)`).run(r?.id ?? null, norm, 'revoked', 'whatsapp_inbound', String(text).slice(0, 200), nowIso());
      // Cancela envios comerciais pendentes para este número.
      db.prepare(`UPDATE messages SET status='failed',error='Cancelada: contato pediu para parar' WHERE direction='out' AND kind='outreach' AND status IN ('draft','approved') AND phone_norm IN (${vs.map(() => '?').join(',')})`).run(...vs);
      if (r) addInteraction(db, r.id, 'reply', 'Pediu para parar de receber mensagens. Número incluído na lista de supressão.');
    } else if (r) {
      addInteraction(db, r.id, 'reply', `Resposta recebida por WhatsApp${isTest ? ' (simulada)' : ''}.`);
      if (['new', 'in_review', 'contacted'].includes(r.status)) {
        db.prepare(`UPDATE restaurants SET status='replied',updated_at=? WHERE id=?`).run(nowIso(), r.id);
      }
    }
  });
  return { duplicate: false, optOut };
}

const RANK = { sent: 1, delivered: 2, read: 3 };

export function applyStatus(db, s) {
  const m = db.prepare('SELECT * FROM messages WHERE wa_message_id=?').get(s.id);
  if (!m) return false;
  const ts = s.timestamp ? new Date(Number(s.timestamp) * 1000).toISOString() : nowIso();
  if (s.status === 'failed') {
    const e = s.errors?.[0];
    db.prepare(`UPDATE messages SET status='failed',error=? WHERE id=?`).run(e ? `(${e.code}) ${String(e.title || e.message || '').slice(0, 300)}` : 'Falha informada pela API', m.id);
  } else if (RANK[s.status] && RANK[s.status] > (RANK[m.status] || 0)) {
    const col = s.status === 'delivered' ? 'delivered_at' : s.status === 'read' ? 'read_at' : 'sent_at';
    db.prepare(`UPDATE messages SET status=?,${col}=? WHERE id=?`).run(s.status, ts, m.id);
  }
  return true;
}

export function handleWebhookPayload(db, payload) {
  let messages = 0;
  let statuses = 0;
  for (const entry of payload?.entry || []) {
    for (const ch of entry.changes || []) {
      const v = ch.value || {};
      for (const m of v.messages || []) {
        let text;
        if (m.type === 'text') text = m.text?.body || '';
        else if (m.type === 'button') text = m.button?.text || '[botão]';
        else if (m.type === 'interactive') text = m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || '[resposta interativa]';
        else text = `[mensagem do tipo "${String(m.type).slice(0, 20)}" — mídia não armazenada]`;
        const out = recordInbound(db, { phone: m.from, waId: m.id, text, timestamp: m.timestamp });
        if (!out.duplicate) messages++;
      }
      for (const s of v.statuses || []) if (applyStatus(db, s)) statuses++;
    }
  }
  return { messages, statuses };
}

/* ---------- conversas ---------- */
export function listConversations(db) {
  const rows = db.prepare(
    `SELECT m.phone_norm, MAX(m.created_at) last_at, COUNT(*) total,
            SUM(CASE WHEN m.direction='in' THEN 1 ELSE 0 END) inbound
       FROM messages m WHERE m.phone_norm IS NOT NULL AND m.status<>'draft' GROUP BY m.phone_norm ORDER BY last_at DESC LIMIT 200`,
  ).all();
  return rows.map((c) => {
    const r = findRestaurantByPhone(db, c.phone_norm);
    const last = db.prepare('SELECT body,direction FROM messages WHERE phone_norm=? AND status<>\'draft\' ORDER BY created_at DESC, id DESC LIMIT 1').get(c.phone_norm);
    return { ...c, restaurant_id: r?.id ?? null, restaurant_name: r?.name ?? null, last_body: last?.body?.slice(0, 120) ?? '', last_direction: last?.direction ?? null,
      suppressed: isSuppressed(db, c.phone_norm), window_open: inServiceWindow(db, c.phone_norm) };
  });
}

export function conversationMessages(db, phoneRaw) {
  const n = normalizePhone(phoneRaw) || String(phoneRaw).replace(/\D/g, '');
  const vs = phoneVariants(n);
  if (!vs.length) throw new HttpError(400, 'Telefone inválido');
  return db.prepare(`SELECT * FROM messages WHERE phone_norm IN (${vs.map(() => '?').join(',')}) AND status<>'draft' ORDER BY created_at, id`).all(...vs);
}
