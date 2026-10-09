import { SEGMENTS, CLASSIFICATIONS, CONTACT_STATUSES, STATUSES, hostOf } from './util.js';
import { getSettings, isSuppressed } from './repo.js';
import { renderTemplate, varsFor } from './messaging.js';

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : null);

/** Análise por regras (gratuita). Usa SOMENTE dados que existem no cadastro. */
export function analyzeRules(db, r) {
  const settings = getSettings(db);
  const seg = SEGMENTS[r.segment] || r.segment;
  const facts = [
    `Nome: ${r.name}`,
    `Segmento: ${seg}`,
    `Local: ${r.city}/${r.state}`,
    `Fonte: ${r.source}, coletado em ${fmtDate(r.collected_at)}`,
    r.website ? `Site/link informado: ${hostOf(r.website)}` : 'Nenhum site informado nas fontes consultadas',
    r.menu_url ? `Link de cardápio: ${hostOf(r.menu_url)}` : 'Nenhum link de cardápio informado nas fontes consultadas',
    r.phone_norm ? 'Possui telefone cadastrado' : 'Sem telefone cadastrado',
  ];
  const summary = `${r.name} é um(a) ${seg.toLowerCase()} em ${r.city}/${r.state}, cadastrado a partir de "${r.source}". ` +
    `${r.website ? `Site/link encontrado: ${hostOf(r.website)}.` : 'Nenhum site foi encontrado nas fontes consultadas.'} ` +
    `${r.menu_url ? `Link de cardápio: ${hostOf(r.menu_url)}.` : 'Nenhum link de cardápio foi encontrado nas fontes consultadas.'}`;

  const need = { possible_opportunity: 'possible', needs_review: 'undetermined', menu_found: 'unlikely' }[r.classification] || 'undetermined';
  const needLabel = { possible: 'Possível necessidade de cardápio digital', undetermined: 'Indeterminado — requer revisão manual', unlikely: 'Improvável: já há cardápio online encontrado' }[need];

  const suppressed = r.phone_norm && isSuppressed(db, r.phone_norm);
  let next;
  if (r.status === 'do_not_contact' || r.contact_status === 'revoked' || suppressed) {
    next = 'Não contatar. O contato pediu para parar ou foi incluído na lista de supressão.';
  } else if (r.classification === 'menu_found') {
    next = 'Prioridade baixa: confira manualmente o cardápio encontrado antes de decidir se vale abordar.';
  } else if (!r.phone_norm) {
    next = 'Procurar um canal comercial do estabelecimento em fonte permitida (site ou perfil oficial) antes de qualquer abordagem.';
  } else if (r.contact_status === 'authorized') {
    next = r.last_contact_at
      ? 'Aguardar resposta; respeite o limite de frequência antes de uma nova mensagem.'
      : 'Gerar a mensagem, revisar, aprovar e enviar (o contato já autorizou).';
  } else {
    next = 'Antes de enviar publicidade por WhatsApp é preciso obter autorização do responsável (ex.: contato individual manual, formulário ou resposta dele). Registre o consentimento no cadastro.';
  }

  const msg = renderTemplate(
    'Olá! Aqui é do Seu Cardápio Online. Vi que a {{nome}} ({{segmento}} em {{cidade}}) pode se interessar por um cardápio digital próprio. Veja uma demonstração: {{link_demo}} Posso te mostrar como funciona? Para não receber mais mensagens, responda PARAR.',
    varsFor(r, settings),
  );
  return {
    engine: 'rules',
    summary,
    needs_digital_menu: need,
    needs_label: needLabel,
    justification: `${r.classification_reason || CLASSIFICATIONS[r.classification]} (Classificação: ${CLASSIFICATIONS[r.classification]}.)`,
    suggested_message: msg.missing.length || msg.unknown.length ? null : msg.text,
    suggested_message_note: msg.missing.length ? `Configure: ${msg.missing.join(', ')}.` : null,
    next_action: next,
    facts,
    context: { status: STATUSES[r.status], contact_status: CONTACT_STATUSES[r.contact_status] },
  };
}

/** Refinamento opcional por LLM (requer ANTHROPIC_API_KEY; cobrado por uso). Nunca é necessário. */
export async function analyzeWithLlm(db, config, fetchImpl, r) {
  const base = analyzeRules(db, r);
  if (!config.ai.apiKey) return { ...base, llm_note: 'IA externa não configurada (ANTHROPIC_API_KEY). Usando regras gratuitas.' };
  const settings = getSettings(db);
  const allowedLinks = [settings.demo_url, settings.video_url, settings.sales_url].filter(Boolean);
  const prompt =
    'Você ajuda a prospectar restaurantes para o Seu Cardápio Online (cardápio digital). ' +
    'Use SOMENTE os fatos abaixo. Não invente nada sobre o restaurante (preços, avaliações, pessoas, histórico). ' +
    'Não afirme que o restaurante "não tem" cardápio online: apenas que nada foi encontrado nas fontes consultadas. ' +
    'Responda APENAS um JSON {"summary": string (máx. 400 caracteres), "message": string (máx. 500 caracteres, em português, tom cordial, ' +
    `usando apenas estes links se necessário: ${allowedLinks.join(' ') || '(nenhum)'}, e terminando com a frase "Para não receber mais mensagens, responda PARAR.")}.\n` +
    `FATOS:\n${base.facts.map((f) => `- ${f}`).join('\n')}`;
  try {
    const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': config.ai.apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: config.ai.model, max_tokens: 700, messages: [{ role: 'user', content: prompt }] }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const text = data?.content?.[0]?.text || '';
    const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    let message = String(json.message || '').slice(0, 800);
    const urls = message.match(/https?:\/\/\S+/g) || [];
    const bad = urls.some((u) => !allowedLinks.some((a) => u.replace(/[.,;)]+$/, '').startsWith(a.replace(/\/$/, ''))));
    if (bad) throw new Error('mensagem com link não autorizado');
    if (!/PARAR/i.test(message)) message += ' Para não receber mais mensagens, responda PARAR.';
    return { ...base, engine: 'llm', summary: String(json.summary || base.summary).slice(0, 600), suggested_message: message, llm_note: 'Texto refinado por IA a partir dos mesmos fatos. Revise antes de aprovar.' };
  } catch (e) {
    return { ...base, llm_note: `Falha ao usar a IA externa (${String(e.message).slice(0, 100)}). Usando regras gratuitas.` };
  }
}
