import { createHash } from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const SEGMENTS = {
  pizzaria: 'Pizzaria',
  hamburgueria: 'Hamburgueria',
  acaiteria: 'Açaíteria',
  lanchonete: 'Lanchonete',
  restaurante: 'Restaurante',
  marmitaria: 'Marmitaria',
  doceria: 'Doceria',
  outro: 'Outro',
};

const SEGMENT_ALIASES = {
  pizza: 'pizzaria', pizzaria: 'pizzaria',
  hamburguer: 'hamburgueria', hamburgueria: 'hamburgueria', hamburger: 'hamburgueria',
  acai: 'acaiteria', acaiteria: 'acaiteria',
  lanche: 'lanchonete', lanchonete: 'lanchonete',
  restaurante: 'restaurante',
  marmita: 'marmitaria', marmitaria: 'marmitaria',
  doce: 'doceria', doceria: 'doceria', confeitaria: 'doceria',
  outro: 'outro',
};

export const STATES = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

export const STATUSES = {
  new: 'Novo',
  in_review: 'Em revisão',
  contacted: 'Contatado',
  replied: 'Respondeu',
  demo_requested: 'Demonstração solicitada',
  customer: 'Cliente convertido',
  lost: 'Perdido',
  do_not_contact: 'Não contatar',
};

export const CLASSIFICATIONS = {
  possible_opportunity: 'Possível oportunidade',
  menu_found: 'Cardápio encontrado',
  needs_review: 'Necessita de revisão',
};

export const CONTACT_STATUSES = {
  none: 'Sem telefone',
  public_phone: 'Telefone de fonte pública',
  interested: 'Demonstrou interesse',
  authorized: 'Autorizou mensagens',
  revoked: 'Cancelou a autorização',
};

export const nowIso = () => new Date().toISOString();
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function normalizeKey(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function parseSegment(v) {
  const k = normalizeKey(v);
  if (SEGMENTS[k]) return k;
  return SEGMENT_ALIASES[k] || null;
}

/** Valida e limpa texto vindo do usuário. */
export function str(v, label, { min = 0, max = 255, required = false } = {}) {
  if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) {
    if (required) throw new HttpError(400, `Campo obrigatório: ${label}`);
    return null;
  }
  if (typeof v !== 'string') throw new HttpError(400, `Campo inválido: ${label}`);
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (s.length < min) throw new HttpError(400, `${label} deve ter ao menos ${min} caracteres`);
  if (s.length > max) throw new HttpError(400, `${label} deve ter no máximo ${max} caracteres`);
  return s;
}

/** Normaliza telefone brasileiro para dígitos com DDI (55). Retorna null se inválido. */
export function normalizePhone(input) {
  let d = String(input ?? '').replace(/\D/g, '');
  if (!d) return null;
  d = d.replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  if (!d.startsWith('55') || (d.length !== 12 && d.length !== 13)) return null;
  const ddd = Number(d.slice(2, 4));
  if (ddd < 11 || ddd > 99) return null;
  const local = d.slice(4);
  if (local.length === 9 && local[0] !== '9') return null;
  if (local.length === 8 && !/[2-9]/.test(local[0])) return null;
  return d;
}

/** O WhatsApp pode entregar números móveis com ou sem o 9º dígito. */
export function phoneVariants(norm) {
  if (!norm) return [];
  const out = new Set([norm]);
  if (norm.length === 13 && norm[4] === '9') out.add(norm.slice(0, 4) + norm.slice(5));
  if (norm.length === 12 && /[6-9]/.test(norm[4])) out.add(norm.slice(0, 4) + '9' + norm.slice(4));
  return [...out];
}

export function formatPhone(norm) {
  if (!norm) return null;
  const ddd = norm.slice(2, 4);
  const l = norm.slice(4);
  return `+55 ${ddd} ${l.length === 9 ? `${l.slice(0, 5)}-${l.slice(5)}` : `${l.slice(0, 4)}-${l.slice(4)}`}`;
}

export function normalizeUrl(v, label = 'URL') {
  if (v === undefined || v === null) return null;
  let s = String(v).trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new HttpError(400, `${label} inválida: ${v}`);
  }
  if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) {
    throw new HttpError(400, `${label} inválida (use http/https): ${v}`);
  }
  const out = u.toString();
  if (out.length > 500) throw new HttpError(400, `${label} muito longa`);
  return out;
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function parseDate(v, label) {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${label} inválida`);
  return d;
}
