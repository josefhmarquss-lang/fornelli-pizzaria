import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { nowIso } from './util.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'operator' CHECK (role IN ('admin','operator')),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS restaurants (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  segment TEXT NOT NULL,
  city TEXT NOT NULL,
  city_key TEXT NOT NULL,
  state TEXT NOT NULL,
  website TEXT,
  menu_url TEXT,
  phone TEXT,
  phone_norm TEXT,
  source TEXT NOT NULL,
  source_ref TEXT,
  collected_at TEXT NOT NULL,
  classification TEXT NOT NULL DEFAULT 'needs_review',
  classification_reason TEXT NOT NULL DEFAULT '',
  classification_manual INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'new',
  last_contact_at TEXT,
  demo_requested_at TEXT,
  notes TEXT,
  contact_status TEXT NOT NULL DEFAULT 'none',
  consent_at TEXT,
  consent_source TEXT,
  consent_evidence TEXT,
  consent_text_version TEXT,
  consent_revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_rest_identity ON restaurants(name_key, city_key, state);
CREATE UNIQUE INDEX IF NOT EXISTS ux_rest_phone ON restaurants(phone_norm) WHERE phone_norm IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_rest_source_ref ON restaurants(source, source_ref) WHERE source_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_rest_filters ON restaurants(state, city_key, segment, status);

CREATE TABLE IF NOT EXISTS interactions (
  id INTEGER PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  note TEXT NOT NULL,
  created_by INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_inter_rest ON interactions(restaurant_id);

CREATE TABLE IF NOT EXISTS consent_texts (
  version TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS consent_log (
  id INTEGER PRIMARY KEY,
  restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
  phone_norm TEXT,
  action TEXT NOT NULL,
  source TEXT,
  evidence TEXT,
  text_version TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS suppression (
  phone_norm TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  source TEXT NOT NULL,
  created_by INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL,
  wa_template_name TEXT,
  wa_language TEXT NOT NULL DEFAULT 'pt_BR',
  wa_params TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
  phone_norm TEXT,
  direction TEXT NOT NULL CHECK (direction IN ('in','out')),
  kind TEXT NOT NULL CHECK (kind IN ('outreach','reply','inbound')),
  body TEXT NOT NULL,
  body_hash TEXT,
  template_id INTEGER REFERENCES templates(id) ON DELETE SET NULL,
  status TEXT NOT NULL,
  is_test INTEGER NOT NULL DEFAULT 0,
  wa_message_id TEXT,
  error TEXT,
  approved_by INTEGER,
  approved_at TEXT,
  sent_at TEXT,
  delivered_at TEXT,
  read_at TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_msg_wa ON messages(wa_message_id) WHERE wa_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_msg_phone ON messages(phone_norm, created_at);
CREATE INDEX IF NOT EXISTS ix_msg_rest ON messages(restaurant_id);

CREATE TABLE IF NOT EXISTS discovery_runs (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  segment TEXT NOT NULL,
  status TEXT NOT NULL,
  found INTEGER NOT NULL DEFAULT 0,
  inserted INTEGER NOT NULL DEFAULT 0,
  duplicates INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
`;

export const DEFAULT_CONSENT_TEXT =
  'Autorizo o Seu Cardápio Online a me enviar mensagens comerciais por WhatsApp sobre cardápio digital para o meu estabelecimento. Posso pedir para parar de receber a qualquer momento respondendo PARAR.';

export const DEFAULT_TEMPLATE_BODY =
  'Olá! Aqui é do Seu Cardápio Online. Vi que a {{nome}} ({{segmento}} em {{cidade}}) pode se interessar por um cardápio digital próprio. Veja uma demonstração: {{link_demo}} Posso te mostrar como funciona? Para não receber mais mensagens, responda PARAR.';

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  db.exec(SCHEMA);
  const t = nowIso();
  // Valores iniciais de configuração (links comerciais). A demo é a URL informada pelo dono do produto.
  const seed = db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)');
  seed.run('demo_url', 'https://seucardapioonline.com/brasa-e-massa');
  seed.run('video_url', '');
  seed.run('sales_url', '');
  db.prepare('INSERT OR IGNORE INTO consent_texts(version,text,created_at) VALUES (?,?,?)').run('v1', DEFAULT_CONSENT_TEXT, t);
  db.prepare('INSERT OR IGNORE INTO templates(name,body,wa_template_name,wa_language,wa_params,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('Apresentação com demonstração', DEFAULT_TEMPLATE_BODY, null, 'pt_BR', 'nome,segmento,cidade,link_demo', t, t);
  return db;
}

export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
