import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/** Carrega um arquivo .env simples (sem sobrescrever variáveis já definidas). */
export function loadEnvFile(path = '.env') {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

export function getConfig(env = process.env) {
  const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
  return {
    port: Number(env.PORT) || 3000,
    host: env.HOST || (env.RAILWAY_ENVIRONMENT ? '0.0.0.0' : '127.0.0.1'),
    // No Railway, o volume persistente informa seu caminho em RAILWAY_VOLUME_MOUNT_PATH.
    dbPath: env.DB_PATH || (env.RAILWAY_VOLUME_MOUNT_PATH ? join(env.RAILWAY_VOLUME_MOUNT_PATH, 'prospector.db') : './data/prospector.db'),
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : !!env.RAILWAY_ENVIRONMENT,
    sessionHours: num(env.SESSION_TTL_HOURS, 12),
    freq: { count: num(env.FREQ_LIMIT_COUNT, 1), days: num(env.FREQ_LIMIT_DAYS, 7) },
    dupDays: num(env.DUPLICATE_WINDOW_DAYS, 30),
    wa: {
      mode: env.WHATSAPP_MODE === 'live' ? 'live' : 'test',
      token: env.WHATSAPP_TOKEN || '',
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID || '',
      verifyToken: env.WHATSAPP_VERIFY_TOKEN || '',
      appSecret: env.WHATSAPP_APP_SECRET || '',
      apiVersion: env.WHATSAPP_API_VERSION || 'v23.0',
    },
    overpassUrl: env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter',
    contactEmail: env.CONTACT_EMAIL || '',
    ai: { apiKey: env.ANTHROPIC_API_KEY || '', model: env.AI_MODEL || 'claude-haiku-5-5' },
  };
}
