import { HttpError, SEGMENTS, STATES, nowIso, parseSegment, normalizePhone, normalizeUrl } from './util.js';
import { insertRestaurant } from './repo.js';

/*
 * Fontes de descoberta. Hoje: OpenStreetMap (Overpass API) — dados abertos (ODbL), gratuito, sem chave.
 * Exige atribuição "© colaboradores do OpenStreetMap" e uso moderado (poucas consultas por vez).
 *
 * O Google Places NÃO foi implementado de propósito: os termos do Google Maps Platform restringem
 * armazenar/copiar conteúdo do Places (telefone, site etc.) em um banco próprio.
 */
export const SOURCES = {
  osm: { label: 'OpenStreetMap (Overpass)', needs_key: false, note: 'Gratuito. Dados abertos ODbL; cobertura varia por cidade e muitos estabelecimentos não têm site/telefone cadastrados.' },
};

const SEGMENT_FILTERS = {
  pizzaria: ['nwr["amenity"~"^(restaurant|fast_food)$"]["cuisine"~"pizza",i]', 'nwr["name"~"pizz",i]["amenity"~"^(restaurant|fast_food)$"]'],
  hamburgueria: ['nwr["amenity"~"^(restaurant|fast_food)$"]["cuisine"~"burger",i]', 'nwr["name"~"hamb[uú]rg|burger",i]["amenity"~"^(restaurant|fast_food)$"]'],
  acaiteria: ['nwr["name"~"a[cç]a[ií]",i]["amenity"~"^(restaurant|fast_food|cafe|ice_cream)$"]', 'nwr["shop"="ice_cream"]["name"~"a[cç]a[ií]",i]'],
  lanchonete: ['nwr["amenity"="fast_food"]'],
  restaurante: ['nwr["amenity"="restaurant"]'],
  marmitaria: ['nwr["name"~"marmit",i]'],
  doceria: ['nwr["shop"~"^(confectionery|pastry)$"]', 'nwr["name"~"doceria|confeitaria",i]'],
  outro: ['nwr["amenity"~"^(restaurant|fast_food)$"]'],
};

const SAFE_NAME = /^[\p{L}\p{M}0-9 .'’-]{2,80}$/u;

export function buildOverpassQuery({ city, state, segment, limit }) {
  if (!SAFE_NAME.test(city)) throw new HttpError(400, 'Nome de cidade com caracteres não permitidos');
  const filters = SEGMENT_FILTERS[segment];
  return `[out:json][timeout:60];
area["ISO3166-2"="BR-${state}"]["boundary"="administrative"]->.st;
area["boundary"="administrative"]["name"="${city}"](area.st)->.c;
(
${filters.map((f) => `  ${f}(area.c);`).join('\n')}
);
out center tags ${limit};`;
}

export function mapOsmElements(elements) {
  const out = [];
  for (const el of elements || []) {
    const t = el.tags || {};
    const name = (t.name || '').trim();
    if (!name) continue;
    let website = null;
    let menu = null;
    try { website = normalizeUrl(t.website || t['contact:website'] || t.url || null); } catch { /* ignora URL inválida da fonte */ }
    try { menu = normalizeUrl(t['website:menu'] || t['contact:menu'] || null); } catch { /* idem */ }
    const rawPhone = t['contact:mobile'] || t.mobile || t.phone || t['contact:phone'] || t['contact:whatsapp'] || '';
    const phone = rawPhone.split(';').map((p) => normalizePhone(p)).find(Boolean) || null;
    out.push({ ref: `osm:${el.type}/${el.id}`, name, website, menu_url: menu, phone });
  }
  return out;
}

export async function runDiscovery(db, config, fetchImpl, input, userId) {
  const source = input.source || 'osm';
  if (!SOURCES[source]) throw new HttpError(400, 'Fonte desconhecida');
  const state = String(input.state || '').toUpperCase();
  if (!STATES.includes(state)) throw new HttpError(400, 'Estado inválido');
  const city = String(input.city || '').trim();
  if (city.length < 2) throw new HttpError(400, 'Informe a cidade');
  const segment = parseSegment(input.segment);
  if (!segment) throw new HttpError(400, `Segmento inválido. Use: ${Object.keys(SEGMENTS).join(', ')}`);
  const limit = Math.min(200, Math.max(1, parseInt(input.limit, 10) || 100));
  const query = buildOverpassQuery({ city, state, segment, limit });

  const run = Number(db.prepare('INSERT INTO discovery_runs(source,city,state,segment,status,created_at) VALUES (?,?,?,?,?,?)')
    .run(source, city, state, segment, 'running', nowIso()).lastInsertRowid);
  const finish = (status, f, ins, dup, error = null) =>
    db.prepare('UPDATE discovery_runs SET status=?,found=?,inserted=?,duplicates=?,error=?,finished_at=? WHERE id=?').run(status, f, ins, dup, error, nowIso(), run);

  let elements;
  try {
    const res = await fetchImpl(config.overpassUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': `ProspectorAI/0.1 (${config.contactEmail ? 'contato: ' + config.contactEmail : 'defina CONTACT_EMAIL no .env'})`,
      },
      body: 'data=' + encodeURIComponent(query),
      signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok) throw new Error(`Overpass respondeu HTTP ${res.status}${res.status === 429 ? ' (muitas consultas; aguarde alguns minutos)' : ''}`);
    elements = (await res.json()).elements || [];
  } catch (e) {
    const msg = `Falha ao consultar a fonte: ${String(e.message).slice(0, 200)}`;
    finish('failed', 0, 0, 0, msg);
    throw new HttpError(502, msg);
  }

  const places = mapOsmElements(elements);
  let inserted = 0;
  let duplicates = 0;
  let invalid = 0;
  for (const p of places) {
    try {
      insertRestaurant(db, {
        name: p.name, segment, city, state, website: p.website, menu_url: p.menu_url, phone: p.phone,
        source: 'OpenStreetMap (ODbL)', source_ref: p.ref, collected_at: nowIso(),
      }, { userId });
      inserted++;
    } catch (e) {
      if (e instanceof HttpError && e.status === 409) duplicates++;
      else if (e instanceof HttpError) invalid++;
      else throw e;
    }
  }
  finish('done', places.length, inserted, duplicates);
  return { run_id: run, found: places.length, inserted, duplicates, invalid };
}
