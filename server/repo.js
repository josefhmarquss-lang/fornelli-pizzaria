import {
  HttpError, SEGMENTS, STATES, STATUSES, CLASSIFICATIONS, CONTACT_STATUSES,
  nowIso, normalizeKey, normalizePhone, phoneVariants, formatPhone, normalizeUrl, str, parseSegment, parseDate,
} from './util.js';
import { classify } from './classify.js';
import { parseCsv, toCsv } from './csv.js';
import { tx } from './db.js';

/* ---------- configurações ---------- */
export function getSettings(db) {
  const out = {};
  for (const r of db.prepare('SELECT key,value FROM settings').all()) out[r.key] = r.value;
  return out;
}
export function saveSettings(db, body) {
  const allowed = { demo_url: 'Link da demonstração', video_url: 'Link do vídeo', sales_url: 'Link da página de vendas' };
  const up = db.prepare('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  for (const [k, label] of Object.entries(allowed)) {
    if (body[k] !== undefined) up.run(k, normalizeUrl(body[k], label) || '');
  }
  return getSettings(db);
}

/* ---------- supressão ---------- */
export function isSuppressed(db, norm) {
  const vs = phoneVariants(norm);
  if (!vs.length) return false;
  return !!db.prepare(`SELECT 1 FROM suppression WHERE phone_norm IN (${vs.map(() => '?').join(',')})`).get(...vs);
}
export function addSuppression(db, norm, { reason, source, userId = null }) {
  const ins = db.prepare('INSERT OR IGNORE INTO suppression(phone_norm,reason,source,created_by,created_at) VALUES (?,?,?,?,?)');
  for (const v of phoneVariants(norm)) ins.run(v, reason, source, userId, nowIso());
}

/* ---------- restaurantes ---------- */
export function findDuplicate(db, d, excludeId = 0) {
  if (d.phone_norm) {
    const vs = phoneVariants(d.phone_norm);
    const r = db.prepare(`SELECT id,name FROM restaurants WHERE phone_norm IN (${vs.map(() => '?').join(',')}) AND id<>?`).get(...vs, excludeId);
    if (r) return { field: 'telefone', id: r.id, name: r.name };
  }
  const r = db.prepare('SELECT id,name FROM restaurants WHERE name_key=? AND city_key=? AND state=? AND id<>?')
    .get(d.name_key, d.city_key, d.state, excludeId);
  if (r) return { field: 'nome/cidade/estado', id: r.id, name: r.name };
  if (d.source_ref) {
    const s = db.prepare('SELECT id,name FROM restaurants WHERE source=? AND source_ref=? AND id<>?').get(d.source, d.source_ref, excludeId);
    if (s) return { field: 'fonte', id: s.id, name: s.name };
  }
  return null;
}

function validateRestaurant(b, { partial = false } = {}) {
  const out = {};
  const has = (k) => b[k] !== undefined;
  if (!partial || has('name')) out.name = str(b.name, 'Nome', { required: true, min: 2, max: 150 });
  if (!partial || has('segment')) {
    const seg = parseSegment(b.segment);
    if (!seg) throw new HttpError(400, `Segmento inválido. Use: ${Object.keys(SEGMENTS).join(', ')}`);
    out.segment = seg;
  }
  if (!partial || has('city')) out.city = str(b.city, 'Cidade', { required: true, min: 2, max: 100 });
  if (!partial || has('state')) {
    const st = String(b.state || '').trim().toUpperCase();
    if (!STATES.includes(st)) throw new HttpError(400, 'Estado inválido (use a sigla, ex.: AL)');
    out.state = st;
  }
  if (has('website')) out.website = normalizeUrl(b.website, 'Site');
  if (has('menu_url')) out.menu_url = normalizeUrl(b.menu_url, 'Link do cardápio');
  if (has('phone')) {
    const raw = typeof b.phone === 'string' ? b.phone.trim() : b.phone;
    if (raw) {
      const n = normalizePhone(raw);
      if (!n) throw new HttpError(400, 'Telefone inválido (use DDD + número, ex.: (82) 99999-9999)');
      out.phone_norm = n;
      out.phone = formatPhone(n);
    } else {
      out.phone_norm = null;
      out.phone = null;
    }
  }
  if (has('notes')) out.notes = str(b.notes, 'Observações', { max: 2000 });
  if (has('source')) out.source = str(b.source, 'Fonte', { max: 150 });
  if (has('source_ref')) out.source_ref = str(b.source_ref, 'Referência da fonte', { max: 150 });
  if (has('collected_at')) out.collected_at = parseDate(b.collected_at, 'Data da coleta').toISOString();
  if (has('status')) {
    if (!STATUSES[b.status]) throw new HttpError(400, 'Situação inválida');
    out.status = b.status;
  }
  return out;
}

export function initialContactStatus(db, phone_norm) {
  if (!phone_norm) return 'none';
  return isSuppressed(db, phone_norm) ? 'revoked' : 'public_phone';
}

export function insertRestaurant(db, input, { userId = null } = {}) {
  const v = validateRestaurant(input);
  const d = {
    website: null, menu_url: null, phone: null, phone_norm: null, notes: null, source_ref: null, ...v,
    source: v.source || 'Cadastro manual',
    collected_at: v.collected_at || nowIso(),
    status: v.status || 'new',
  };
  d.name_key = normalizeKey(d.name);
  d.city_key = normalizeKey(d.city);
  const dup = findDuplicate(db, d);
  if (dup) throw new HttpError(409, `Duplicado: já existe "${dup.name}" com o mesmo ${dup.field}.`, { existing_id: dup.id });
  const c = classify(d);
  const t = nowIso();
  const info = db.prepare(
    `INSERT INTO restaurants(name,name_key,segment,city,city_key,state,website,menu_url,phone,phone_norm,source,source_ref,collected_at,
      classification,classification_reason,status,notes,contact_status,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(d.name, d.name_key, d.segment, d.city, d.city_key, d.state, d.website, d.menu_url, d.phone, d.phone_norm,
    d.source, d.source_ref, d.collected_at, c.classification, c.reason, d.status, d.notes,
    initialContactStatus(db, d.phone_norm), t, t);
  const id = Number(info.lastInsertRowid);
  addInteraction(db, id, 'system', `Cadastrado (${d.source}).`, userId);
  return getRestaurant(db, id);
}

export function getRestaurant(db, id) {
  const r = db.prepare('SELECT * FROM restaurants WHERE id=?').get(id);
  if (!r) throw new HttpError(404, 'Restaurante não encontrado');
  return r;
}

export function updateRestaurant(db, id, input, { userId = null } = {}) {
  const cur = getRestaurant(db, id);
  const v = validateRestaurant(input, { partial: true });
  const next = { ...cur, ...v };
  next.name_key = normalizeKey(next.name);
  next.city_key = normalizeKey(next.city);
  const dup = findDuplicate(db, next, id);
  if (dup) throw new HttpError(409, `Duplicado: já existe "${dup.name}" com o mesmo ${dup.field}.`, { existing_id: dup.id });
  const set = { ...v, name_key: next.name_key, city_key: next.city_key };

  // O consentimento pertence ao número: trocar o telefone invalida a autorização anterior.
  if ('phone_norm' in v && v.phone_norm !== cur.phone_norm) {
    set.contact_status = initialContactStatus(db, v.phone_norm);
    set.consent_at = null; set.consent_source = null; set.consent_evidence = null; set.consent_text_version = null;
    if (cur.contact_status === 'authorized') addInteraction(db, id, 'system', 'Telefone alterado: autorização anterior invalidada.', userId);
  }
  if (('website' in v || 'menu_url' in v) && !cur.classification_manual) {
    const c = classify(next);
    set.classification = c.classification;
    set.classification_reason = c.reason;
  }
  if (v.status && v.status !== cur.status) {
    if (v.status === 'demo_requested' && !cur.demo_requested_at) set.demo_requested_at = nowIso();
    if (v.status === 'do_not_contact' && next.phone_norm) {
      addSuppression(db, next.phone_norm, { reason: 'Marcado como "não contatar" no painel', source: 'manual', userId });
      set.contact_status = 'revoked';
      set.consent_revoked_at = nowIso();
    }
    addInteraction(db, id, 'system', `Situação alterada para "${STATUSES[v.status]}".`, userId);
  }
  set.updated_at = nowIso();
  const keys = Object.keys(set);
  tx(db, () => {
    db.prepare(`UPDATE restaurants SET ${keys.map((k) => `${k}=?`).join(',')} WHERE id=?`).run(...keys.map((k) => set[k] ?? null), id);
  });
  return getRestaurant(db, id);
}

export function deleteRestaurant(db, id) {
  const r = getRestaurant(db, id);
  db.prepare('DELETE FROM restaurants WHERE id=?').run(id);
  // O telefone permanece na lista de supressão (se estiver), pois ela protege o titular.
  return r;
}

export function setManualClassification(db, id, body, userId) {
  const r = getRestaurant(db, id);
  if (body.auto) {
    const c = classify(r);
    db.prepare('UPDATE restaurants SET classification=?,classification_reason=?,classification_manual=0,updated_at=? WHERE id=?')
      .run(c.classification, c.reason, nowIso(), id);
  } else {
    if (!CLASSIFICATIONS[body.classification]) throw new HttpError(400, 'Classificação inválida');
    const reason = str(body.reason, 'Justificativa', { required: true, min: 5, max: 500 });
    db.prepare('UPDATE restaurants SET classification=?,classification_reason=?,classification_manual=1,updated_at=? WHERE id=?')
      .run(body.classification, `(manual) ${reason}`, nowIso(), id);
    addInteraction(db, id, 'system', `Classificação definida manualmente: ${CLASSIFICATIONS[body.classification]}.`, userId);
  }
  return getRestaurant(db, id);
}

const CONTACT_TYPES = ['call', 'visit', 'email', 'whatsapp_manual', 'reply'];
export function addInteraction(db, restaurantId, type, note, userId = null) {
  const t = nowIso();
  db.prepare('INSERT INTO interactions(restaurant_id,type,note,created_by,created_at) VALUES (?,?,?,?,?)')
    .run(restaurantId, type, note, userId, t);
  if (CONTACT_TYPES.includes(type)) db.prepare('UPDATE restaurants SET last_contact_at=?,updated_at=? WHERE id=?').run(t, t, restaurantId);
}

export function addUserInteraction(db, id, body, userId) {
  getRestaurant(db, id);
  const type = ['note', ...CONTACT_TYPES.filter((x) => x !== 'reply')].includes(body.type) ? body.type : null;
  if (!type) throw new HttpError(400, 'Tipo de interação inválido');
  addInteraction(db, id, type, str(body.note, 'Anotação', { required: true, min: 2, max: 2000 }), userId);
}

/* ---------- listagem / filtros ---------- */
export function buildWhere(q) {
  const w = [];
  const p = [];
  if (q.state) { w.push('state=?'); p.push(String(q.state).toUpperCase()); }
  if (q.city) { w.push('city_key=?'); p.push(normalizeKey(q.city)); }
  if (q.segment) { w.push('segment=?'); p.push(q.segment); }
  if (q.status) { w.push('status=?'); p.push(q.status); }
  if (q.classification) { w.push('classification=?'); p.push(q.classification); }
  if (q.contact_status) { w.push('contact_status=?'); p.push(q.contact_status); }
  if (q.q) {
    const k = normalizeKey(q.q);
    const digits = String(q.q).replace(/\D/g, '');
    const parts = ['name_key LIKE ?', 'city_key LIKE ?', 'website LIKE ?'];
    p.push(`%${k}%`, `%${k}%`, `%${String(q.q).replace(/[%_]/g, '')}%`);
    if (digits.length >= 4) { parts.push('phone_norm LIKE ?'); p.push(`%${digits}%`); }
    w.push(`(${parts.join(' OR ')})`);
  }
  return { sql: w.length ? 'WHERE ' + w.join(' AND ') : '', params: p, count: w.length };
}

export function listRestaurants(db, q) {
  const { sql, params } = buildWhere(q);
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const size = Math.min(100, Math.max(1, parseInt(q.page_size, 10) || 25));
  const total = db.prepare(`SELECT COUNT(*) n FROM restaurants ${sql}`).get(...params).n;
  const items = db.prepare(`SELECT * FROM restaurants ${sql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...params, size, (page - 1) * size);
  return { items, total, page, page_size: size };
}

export function distinctCities(db, state) {
  const rows = state
    ? db.prepare('SELECT DISTINCT city FROM restaurants WHERE state=? ORDER BY city').all(state.toUpperCase())
    : db.prepare('SELECT DISTINCT city FROM restaurants ORDER BY city').all();
  return rows.map((r) => r.city);
}

/* ---------- painel (somente dados reais do banco) ---------- */
export function dashboard(db, q) {
  const { sql, params, count } = buildWhere(q);
  const one = (extra, p = []) => {
    const cond = sql ? `${sql} AND ${extra}` : `WHERE ${extra}`;
    return db.prepare(`SELECT COUNT(*) n FROM restaurants ${cond}`).get(...params, ...p).n;
  };
  const total = db.prepare(`SELECT COUNT(*) n FROM restaurants ${sql}`).get(...params).n;
  const scope = count ? `restaurant_id IN (SELECT id FROM restaurants ${sql})` : '1=1';
  const msg = (extra) => db.prepare(`SELECT COUNT(*) n FROM messages WHERE ${scope} AND ${extra}`).get(...(count ? params : [])).n;
  const group = (col) => {
    const rows = db.prepare(`SELECT ${col} k, COUNT(*) n FROM restaurants ${sql} GROUP BY ${col}`).all(...params);
    return Object.fromEntries(rows.map((r) => [r.k, r.n]));
  };
  return {
    total_restaurants: total,
    opportunities: one(`classification IN ('possible_opportunity','needs_review')`),
    possibly_without_menu: one(`classification='possible_opportunity'`),
    consented_contacts: one(`contact_status='authorized'`),
    messages_sent: msg(`direction='out' AND is_test=0 AND status IN ('sent','delivered','read')`),
    replies_received: msg(`direction='in' AND is_test=0`),
    demos_requested: one('demo_requested_at IS NOT NULL'),
    customers_converted: one(`status='customer'`),
    test_messages_sent: msg(`direction='out' AND is_test=1`),
    by_classification: group('classification'),
    by_status: group('status'),
    by_contact_status: group('contact_status'),
  };
}

/* ---------- CSV ---------- */
const HEADER_MAP = {
  nome: 'name', name: 'name', estabelecimento: 'name', restaurante: 'name',
  segmento: 'segment', segment: 'segment', categoria: 'segment',
  cidade: 'city', city: 'city', municipio: 'city',
  estado: 'state', uf: 'state', state: 'state',
  site: 'website', website: 'website', url: 'website',
  link_cardapio: 'menu_url', cardapio: 'menu_url', menu: 'menu_url', menu_url: 'menu_url', link_do_cardapio: 'menu_url',
  telefone: 'phone', phone: 'phone', fone: 'phone', celular: 'phone', whatsapp: 'phone',
  fonte: 'source', source: 'source',
  data_coleta: 'collected_at', collected_at: 'collected_at', data_da_coleta: 'collected_at',
};

export function importCsv(db, text, userId) {
  if (typeof text !== 'string' || !text.trim()) throw new HttpError(400, 'Arquivo CSV vazio');
  if (text.length > 5_000_000) throw new HttpError(413, 'CSV grande demais (máx. ~5 MB)');
  const rows = parseCsv(text);
  if (rows.length < 2) throw new HttpError(400, 'O CSV precisa de um cabeçalho e ao menos uma linha');
  const cols = rows[0].map((h) => HEADER_MAP[normalizeKey(h).replace(/ /g, '_')] || null);
  for (const need of ['name', 'segment', 'city', 'state']) {
    if (!cols.includes(need)) throw new HttpError(400, `Coluna obrigatória ausente: ${need === 'name' ? 'nome' : need === 'segment' ? 'segmento' : need === 'city' ? 'cidade' : 'estado'}`);
  }
  if (rows.length - 1 > 2000) throw new HttpError(413, 'Máximo de 2000 linhas por importação');
  const result = { total: rows.length - 1, inserted: 0, duplicates: 0, errors: [] };
  for (let i = 1; i < rows.length; i++) {
    const rec = {};
    cols.forEach((c, j) => { if (c && rows[i][j] !== undefined) rec[c] = rows[i][j]; });
    if (!rec.source) rec.source = 'Importação CSV';
    if (!rec.collected_at) delete rec.collected_at;
    try {
      insertRestaurant(db, rec, { userId });
      result.inserted++;
    } catch (e) {
      if (e instanceof HttpError && e.status === 409) result.duplicates++;
      else if (e instanceof HttpError) result.errors.push({ line: i + 1, message: e.message });
      else throw e;
    }
  }
  // Observação: colunas de consentimento são deliberadamente ignoradas na importação.
  return result;
}

export function exportCsv(db, q) {
  const { sql, params } = buildWhere(q);
  const rows = db.prepare(`SELECT * FROM restaurants ${sql} ORDER BY name_key`).all(...params);
  const head = ['nome', 'segmento', 'cidade', 'estado', 'site', 'link_cardapio', 'telefone', 'fonte', 'data_coleta',
    'classificacao', 'justificativa', 'situacao', 'ultimo_contato', 'status_contato'];
  const body = rows.map((r) => [
    r.name, SEGMENTS[r.segment], r.city, r.state, r.website, r.menu_url, r.phone_norm, r.source, r.collected_at,
    CLASSIFICATIONS[r.classification], r.classification_reason, STATUSES[r.status], r.last_contact_at, CONTACT_STATUSES[r.contact_status],
  ]);
  return toCsv([head, ...body]);
}

/* ---------- consentimento ---------- */
export function applyConsent(db, id, body, userId) {
  const r = getRestaurant(db, id);
  const action = body.action;
  const log = (act, extra = {}) => db.prepare(
    'INSERT INTO consent_log(restaurant_id,phone_norm,action,source,evidence,text_version,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)',
  ).run(id, r.phone_norm, act, extra.source ?? null, extra.evidence ?? null, extra.text_version ?? null, userId, nowIso());
  const t = nowIso();

  if (action === 'mark_interested') {
    if (!['none', 'public_phone'].includes(r.contact_status)) throw new HttpError(409, 'Este contato já está em outro estágio de consentimento');
    const source = str(body.source, 'Origem do interesse', { required: true, min: 3, max: 200 });
    const evidence = str(body.evidence, 'Evidência', { max: 2000 });
    tx(db, () => {
      db.prepare('UPDATE restaurants SET contact_status=?,updated_at=? WHERE id=?').run('interested', t, id);
      log('interested', { source, evidence });
      addInteraction(db, id, 'system', `Demonstrou interesse (${source}). Interesse NÃO equivale a autorização de mensagens.`, userId);
    });
  } else if (action === 'authorize') {
    if (!r.phone_norm) throw new HttpError(400, 'Cadastre um telefone antes de registrar o consentimento');
    if (r.status === 'do_not_contact') throw new HttpError(409, 'Restaurante marcado como "não contatar"');
    if (isSuppressed(db, r.phone_norm)) throw new HttpError(409, 'Este número está na lista de supressão. Um administrador precisa removê-lo antes (com justificativa).');
    const source = str(body.source, 'Origem do consentimento', { required: true, min: 3, max: 200 });
    const evidence = str(body.evidence, 'Evidência do consentimento', { required: true, min: 5, max: 2000 });
    const version = str(body.text_version, 'Versão do texto aceito', { required: true, max: 40 });
    if (!db.prepare('SELECT 1 FROM consent_texts WHERE version=?').get(version)) throw new HttpError(400, 'Versão de texto de consentimento inexistente');
    let when = new Date();
    if (body.consent_at) {
      when = parseDate(body.consent_at, 'Data do consentimento');
      if (when.getTime() > Date.now() + 5 * 60_000) throw new HttpError(400, 'A data do consentimento não pode estar no futuro');
    }
    tx(db, () => {
      db.prepare(`UPDATE restaurants SET contact_status='authorized',consent_at=?,consent_source=?,consent_evidence=?,consent_text_version=?,consent_revoked_at=NULL,updated_at=? WHERE id=?`)
        .run(when.toISOString(), source, evidence, version, t, id);
      log('authorized', { source, evidence, text_version: version });
      addInteraction(db, id, 'system', `Consentimento registrado (${source}, texto ${version}).`, userId);
    });
  } else if (action === 'revoke') {
    if (!r.phone_norm) throw new HttpError(400, 'Sem telefone para suprimir');
    const reason = str(body.reason, 'Motivo', { max: 300 }) || 'Autorização cancelada no painel';
    tx(db, () => {
      db.prepare(`UPDATE restaurants SET contact_status='revoked',consent_revoked_at=?,status='do_not_contact',updated_at=? WHERE id=?`).run(t, t, id);
      addSuppression(db, r.phone_norm, { reason, source: 'manual', userId });
      log('revoked', { source: 'manual', evidence: reason });
      addInteraction(db, id, 'system', `Autorização cancelada; número incluído na lista de supressão. Motivo: ${reason}`, userId);
    });
  } else {
    throw new HttpError(400, 'Ação inválida (mark_interested, authorize, revoke)');
  }
  return getRestaurant(db, id);
}

export function addSuppressionManual(db, body, userId) {
  const n = normalizePhone(body.phone);
  if (!n) throw new HttpError(400, 'Telefone inválido');
  const reason = str(body.reason, 'Motivo', { max: 300 }) || 'Pedido de não contato';
  tx(db, () => {
    addSuppression(db, n, { reason, source: 'manual', userId });
    for (const v of phoneVariants(n)) {
      db.prepare(`UPDATE restaurants SET contact_status='revoked',consent_revoked_at=?,status='do_not_contact',updated_at=? WHERE phone_norm=?`).run(nowIso(), nowIso(), v);
    }
    db.prepare('INSERT INTO consent_log(phone_norm,action,source,evidence,created_by,created_at) VALUES (?,?,?,?,?,?)').run(n, 'suppressed', 'manual', reason, userId, nowIso());
  });
}

export function removeSuppression(db, phone, body, userId) {
  const n = normalizePhone(phone);
  if (!n) throw new HttpError(400, 'Telefone inválido');
  const reason = str(body.reason, 'Justificativa', { required: true, min: 10, max: 500 });
  const vs = phoneVariants(n);
  const del = db.prepare(`DELETE FROM suppression WHERE phone_norm IN (${vs.map(() => '?').join(',')})`).run(...vs);
  if (!del.changes) throw new HttpError(404, 'Número não está na lista de supressão');
  db.prepare('INSERT INTO consent_log(phone_norm,action,source,evidence,created_by,created_at) VALUES (?,?,?,?,?,?)').run(n, 'suppression_removed', 'manual', reason, userId, nowIso());
  // Remover da supressão NÃO restaura o consentimento: é preciso registrar um novo.
}
