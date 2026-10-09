import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, setupAdmin, REST, signedWebhook, inboundPayload, makeClient } from './helpers.js';

async function ctx(opts) {
  const s = await startServer(opts);
  await setupAdmin(s);
  return s;
}
async function authorize(s, id, over = {}) {
  return s.client.post(`/api/restaurants/${id}/consent`, {
    action: 'authorize', source: 'Resposta por WhatsApp', evidence: 'Print arquivado em 08/10/2026', text_version: 'v1', ...over,
  });
}
async function approvedDraft(s, rid) {
  const t = (await s.client.get('/api/templates')).json[0];
  const d = await s.client.post(`/api/restaurants/${rid}/messages`, { template_id: t.id });
  assert.equal(d.status, 200, d.text);
  const a = await s.client.post(`/api/messages/${d.json.id}/approve`);
  assert.equal(a.status, 200, a.text);
  return a.json;
}

test('autenticação: setup único, login, rotas protegidas, CSRF e limite de tentativas', async () => {
  const s = await startServer();
  try {
    assert.equal((await s.client.get('/api/auth/status')).json.setup_required, true);
    assert.equal((await s.client.get('/api/restaurants')).status, 401);
    assert.equal((await s.client.post('/api/auth/setup', { email: 'a@b.co', password: 'curta' })).status, 400);
    const ok = await s.client.post('/api/auth/setup', { email: 'a@b.co', password: 'senha-forte-123' });
    assert.equal(ok.status, 200);
    assert.equal((await s.client.get('/api/auth/status')).json.setup_required, false);
    assert.equal((await s.client.get('/api/restaurants')).status, 200);
    // setup não pode ser repetido
    const other = makeClient(s.base);
    assert.equal((await other.post('/api/auth/setup', { email: 'x@y.co', password: 'senha-forte-123' })).status, 403);
    // CSRF: sem o cabeçalho a escrita é bloqueada
    const noCsrf = await s.client.call('POST', '/api/restaurants', REST(), { csrf: false });
    assert.equal(noCsrf.status, 403);
    // cookie é HttpOnly + SameSite=Strict
    const l = await other.post('/api/auth/login', { email: 'a@b.co', password: 'senha-forte-123' });
    assert.equal(l.status, 200);
    const sc = l.headers.get('set-cookie');
    assert.match(sc, /HttpOnly/);
    assert.match(sc, /SameSite=Strict/);
    // logout invalida
    await other.post('/api/auth/logout');
    assert.equal((await other.get('/api/restaurants')).status, 401);
    // limite de tentativas
    const bad = makeClient(s.base);
    for (let i = 0; i < 5; i++) assert.equal((await bad.post('/api/auth/login', { email: 'a@b.co', password: 'errada' })).status, 401);
    assert.equal((await bad.post('/api/auth/login', { email: 'a@b.co', password: 'errada' })).status, 429);
  } finally { await s.close(); }
});

test('operador não acessa ações de administrador', async () => {
  const s = await ctx();
  try {
    const u = await s.client.post('/api/users', { email: 'op@x.co', password: 'senha-operador-1', role: 'operator' });
    assert.equal(u.status, 200);
    const op = makeClient(s.base);
    await op.post('/api/auth/login', { email: 'op@x.co', password: 'senha-operador-1' });
    const r = await s.client.post('/api/restaurants', REST());
    assert.equal((await op.del(`/api/restaurants/${r.json.id}`)).status, 403);
    assert.equal((await op.get('/api/users')).status, 403);
    assert.equal((await op.put('/api/settings', { video_url: 'https://x.com' })).status, 403);
    assert.equal((await op.del('/api/suppression/5582999991234', { reason: 'tentando remover' })).status, 403);
    assert.equal((await op.get('/api/restaurants')).status, 200);
  } finally { await s.close(); }
});

test('cadastro: validação, dedupe por nome/cidade e por telefone (inclusive 9º dígito), edição e exclusão', async () => {
  const s = await ctx();
  try {
    const c = s.client;
    assert.equal((await c.post('/api/restaurants', { name: 'X', segment: 'pizzaria', city: 'Maceió', state: 'AL' })).status, 400);
    assert.equal((await c.post('/api/restaurants', REST({ segment: 'sushi' }))).status, 400);
    assert.equal((await c.post('/api/restaurants', REST({ state: 'ZZ' }))).status, 400);
    assert.equal((await c.post('/api/restaurants', REST({ phone: '123' }))).status, 400);
    assert.equal((await c.post('/api/restaurants', REST({ website: 'javascript:alert(1)' }))).status, 400);

    const a = await c.post('/api/restaurants', REST({ phone: '(82) 99999-1234' }));
    assert.equal(a.status, 200, a.text);
    assert.equal(a.json.contact_status, 'public_phone'); // telefone público NÃO autoriza envio
    assert.equal(a.json.classification, 'possible_opportunity');
    assert.equal(a.json.source, 'Cadastro manual');

    // mesmo nome/cidade/estado (com variação de acento/caixa)
    const d1 = await c.post('/api/restaurants', REST({ name: 'PIZZARIA  teste' }));
    assert.equal(d1.status, 409);
    // mesmo telefone, nome diferente; e variante sem o 9º dígito
    assert.equal((await c.post('/api/restaurants', REST({ name: 'Outra', phone: '82 99999-1234' }))).status, 409);
    assert.equal((await c.post('/api/restaurants', REST({ name: 'Outra', phone: '(82) 9999-1234' }))).status, 409);

    const b = await c.post('/api/restaurants', REST({ name: 'Burger Alfa', segment: 'hamburgueria', city: 'Recife', state: 'PE', website: 'https://burgeralfa.com.br' }));
    assert.equal(b.json.classification, 'needs_review');
    // editar para colidir com telefone de outro
    assert.equal((await c.patch(`/api/restaurants/${b.json.id}`, { phone: '82999991234' })).status, 409);
    // editar site reclassifica
    const up = await c.patch(`/api/restaurants/${b.json.id}`, { menu_url: 'https://menu.burgeralfa.com.br' });
    assert.equal(up.json.classification, 'menu_found');
    // classificação manual não é sobrescrita
    await c.post(`/api/restaurants/${b.json.id}/classify`, { classification: 'possible_opportunity', reason: 'Cardápio é só um PDF' });
    const up2 = await c.patch(`/api/restaurants/${b.json.id}`, { website: 'https://outro.com.br' });
    assert.equal(up2.json.classification, 'possible_opportunity');
    assert.match(up2.json.classification_reason, /manual/);

    assert.equal((await c.del(`/api/restaurants/${b.json.id}`)).status, 200);
    assert.equal((await c.get(`/api/restaurants/${b.json.id}`)).status, 404);
  } finally { await s.close(); }
});

test('painel mostra apenas dados reais e respeita filtros', async () => {
  const s = await ctx();
  try {
    const c = s.client;
    const empty = (await c.get('/api/dashboard')).json;
    assert.equal(empty.total_restaurants, 0);
    assert.equal(empty.messages_sent, 0);
    assert.equal(empty.customers_converted, 0);

    await c.post('/api/restaurants', REST({ name: 'P1', phone: '82999990001' }));
    await c.post('/api/restaurants', REST({ name: 'P2', website: 'https://p2.com.br' }));
    const r3 = await c.post('/api/restaurants', REST({ name: 'H1', segment: 'hamburgueria', city: 'Recife', state: 'PE', menu_url: 'https://goomer.app/h1' }));
    await c.patch(`/api/restaurants/${r3.json.id}`, { status: 'demo_requested' });
    await c.patch(`/api/restaurants/${r3.json.id}`, { status: 'customer' });

    const all = (await c.get('/api/dashboard')).json;
    assert.equal(all.total_restaurants, 3);
    assert.equal(all.possibly_without_menu, 1);
    assert.equal(all.opportunities, 2);
    assert.equal(all.demos_requested, 1);
    assert.equal(all.customers_converted, 1);
    assert.equal(all.consented_contacts, 0);

    assert.equal((await c.get('/api/dashboard?state=PE')).json.total_restaurants, 1);
    assert.equal((await c.get('/api/dashboard?city=maceio&segment=pizzaria')).json.total_restaurants, 2);
    assert.equal((await c.get('/api/dashboard?status=customer')).json.total_restaurants, 1);
    const list = (await c.get('/api/restaurants?q=p1')).json;
    assert.equal(list.total, 1);
    assert.equal((await c.get('/api/restaurants?q=99999000')).json.total, 1); // busca por telefone
  } finally { await s.close(); }
});

test('CSV: importação com duplicados/erros, consentimento ignorado, exportação protegida', async () => {
  const s = await ctx();
  try {
    const c = s.client;
    await c.post('/api/restaurants', REST({ name: 'Já Existe' }));
    const csv = [
      'nome;segmento;cidade;estado;site;telefone;consentimento',
      'Novo Um;pizzaria;Maceió;AL;novoum.com.br;(82) 98888-0001;sim',
      'Já Existe;pizzaria;Maceió;AL;;;',
      'Sem Estado;pizzaria;Maceió;;;;',
      'Segmento Ruim;sushi;Maceió;AL;;;',
      '=CMD()|x;lanchonete;Maceió;AL;;;',
      'Novo Um;pizzaria;Maceió;AL;;;',
    ].join('\n');
    const r = await c.post('/api/restaurants/import', { csv });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.inserted, 2);
    assert.equal(r.json.duplicates, 2);
    assert.equal(r.json.errors.length, 2);
    assert.ok(r.json.errors.every((e) => e.line >= 2));
    const novo = (await c.get('/api/restaurants?q=novo um')).json.items[0];
    assert.equal(novo.contact_status, 'public_phone'); // "consentimento" do CSV é ignorado
    assert.equal(novo.source, 'Importação CSV');
    assert.equal((await c.post('/api/restaurants/import', { csv: 'foo;bar\n1;2' })).status, 400);

    const ex = await c.get('/api/restaurants/export.csv');
    assert.equal(ex.status, 200);
    assert.match(ex.headers.get('content-type'), /text\/csv/);
    assert.match(ex.headers.get('content-disposition'), /attachment/);
    assert.ok(ex.text.includes("'=CMD()|x")); // sem injeção de fórmula
    assert.ok(ex.text.startsWith('nome;segmento')); // (o BOM é removido pelo decodificador do fetch; ver teste unitário)
    const filtered = await c.get('/api/restaurants/export.csv?segment=lanchonete');
    assert.equal(filtered.text.trim().split(/\r?\n/).length, 2);
  } finally { await s.close(); }
});

test('consentimento: estados distintos, exigências de evidência e invalidação ao trocar telefone', async () => {
  const s = await ctx();
  try {
    const c = s.client;
    const semFone = await c.post('/api/restaurants', REST({ name: 'Sem Fone' }));
    assert.equal((await authorize(s, semFone.json.id)).status, 400);

    const r = (await c.post('/api/restaurants', REST({ phone: '82999991234' }))).json;
    assert.equal(r.contact_status, 'public_phone');
    assert.equal((await authorize(s, r.id, { evidence: '' })).status, 400);
    assert.equal((await authorize(s, r.id, { source: '' })).status, 400);
    assert.equal((await authorize(s, r.id, { text_version: 'v999' })).status, 400);
    assert.equal((await authorize(s, r.id, { consent_at: '2999-01-01' })).status, 400);

    const interested = await c.post(`/api/restaurants/${r.id}/consent`, { action: 'mark_interested', source: 'Pediu demonstração no Instagram' });
    assert.equal(interested.json.contact_status, 'interested'); // interesse ≠ autorização

    const ok = await authorize(s, r.id, { consent_at: '2026-10-01T12:00:00Z' });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.json.contact_status, 'authorized');
    assert.equal(ok.json.consent_text_version, 'v1');
    assert.equal(ok.json.consent_at, '2026-10-01T12:00:00.000Z');
    assert.equal((await c.get('/api/dashboard')).json.consented_contacts, 1);

    const det = (await c.get(`/api/restaurants/${r.id}`)).json;
    assert.equal(det.consent_log.length >= 2, true);

    // trocar o telefone invalida a autorização
    const chg = await c.patch(`/api/restaurants/${r.id}`, { phone: '82988887777' });
    assert.equal(chg.json.contact_status, 'public_phone');
    assert.equal(chg.json.consent_at, null);

    // versões de texto são imutáveis
    assert.equal((await c.post('/api/consent-texts', { version: 'v1', text: 'x'.repeat(30) })).status, 409);
    assert.equal((await c.post('/api/consent-texts', { version: 'v2', text: 'Novo texto de autorização bem completo.' })).status, 200);
  } finally { await s.close(); }
});

test('bloqueios de envio: sem consentimento, sem aprovação, duplicidade, frequência (modo teste)', async () => {
  const s = await ctx();
  try {
    const c = s.client;
    const r = (await c.post('/api/restaurants', REST({ phone: '82999991234' }))).json;
    const t = (await c.get('/api/templates')).json[0];

    // rascunho existe, mas sem aprovação e sem consentimento não envia
    const d = (await c.post(`/api/restaurants/${r.id}/messages`, { template_id: t.id })).json;
    assert.match(d.body, /Pizzaria Teste/);
    assert.match(d.body, /https:\/\/seucardapioonline\.com\/brasa-e-massa/);
    assert.equal(d.status, 'draft');
    let send = await c.post(`/api/messages/${d.id}/send`);
    assert.equal(send.status, 422);
    assert.ok(send.json.details.blocks.some((b) => /aprovad/.test(b)));
    assert.ok(send.json.details.blocks.some((b) => /consentimento/i.test(b)));

    // aprovado, mas ainda sem consentimento (só telefone público)
    await c.post(`/api/messages/${d.id}/approve`);
    send = await c.post(`/api/messages/${d.id}/send`);
    assert.equal(send.status, 422);
    assert.ok(send.json.details.blocks.some((b) => /consentimento/i.test(b)));

    // com consentimento: envia em modo teste (nada real), marcado como teste
    await authorize(s, r.id);
    send = await c.post(`/api/messages/${d.id}/send`);
    assert.equal(send.status, 200, send.text);
    assert.equal(send.json.status, 'sent');
    assert.equal(send.json.is_test, 1);
    const dash = (await c.get('/api/dashboard')).json;
    assert.equal(dash.messages_sent, 0); // teste não conta como envio real
    assert.equal(dash.test_messages_sent, 1);
    assert.equal((await c.get(`/api/restaurants/${r.id}`)).json.restaurant.status, 'contacted');

    // reenviar a mesma mensagem: bloqueado (já enviada)
    assert.equal((await c.post(`/api/messages/${d.id}/send`)).status, 422);

    // nova mensagem igual: duplicidade + frequência
    const d2 = await approvedDraft(s, r.id);
    const s2 = await c.post(`/api/messages/${d2.id}/send`);
    assert.equal(s2.status, 422);
    assert.ok(s2.json.details.blocks.some((b) => /duplicada/.test(b)));
    assert.ok(s2.json.details.blocks.some((b) => /frequência/.test(b)));

    // variável sem valor impede criar rascunho
    await c.put('/api/settings', { demo_url: '' });
    const tmpl = (await c.post('/api/templates', { name: 'Com vídeo', body: 'Oi {{nome}}, veja {{link_video}}' })).json;
    const e = await c.post(`/api/restaurants/${r.id}/messages`, { template_id: tmpl.id });
    assert.equal(e.status, 400);
    assert.match(e.json.error, /link_video/);
  } finally { await s.close(); }
});

test('editar rascunho aprovado remove a aprovação; modelo não é editável por rascunho', async () => {
  const s = await ctx();
  try {
    const c = s.client;
    const r = (await c.post('/api/restaurants', REST({ phone: '82999991234' }))).json;
    const free = (await c.post(`/api/restaurants/${r.id}/messages`, { body: 'Olá {{nome}}! Texto livre de teste.' })).json;
    assert.match(free.body, /Pizzaria Teste/);
    await c.post(`/api/messages/${free.id}/approve`);
    const ed = await c.patch(`/api/messages/${free.id}`, { body: 'Novo texto para {{cidade}}.' });
    assert.equal(ed.json.status, 'draft');
    assert.equal(ed.json.approved_at, null);
    assert.equal(ed.json.body, 'Novo texto para Maceió.');
    const t = (await c.get('/api/templates')).json[0];
    const fromT = (await c.post(`/api/restaurants/${r.id}/messages`, { template_id: t.id })).json;
    assert.equal((await c.patch(`/api/messages/${fromT.id}`, { body: 'mudando o modelo' })).status, 409);
  } finally { await s.close(); }
});

test('webhook: verificação, assinatura, resposta, PARAR → supressão e bloqueio de envios', async () => {
  const s = await ctx();
  try {
    const c = s.client;
    const anon = makeClient(s.base);
    // verificação do webhook
    const okv = await anon.get('/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=verify-123&hub.challenge=abc123');
    assert.equal(okv.status, 200);
    assert.equal(okv.text, 'abc123');
    assert.equal((await anon.get('/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=x')).status, 403);

    const r = (await c.post('/api/restaurants', REST({ phone: '82999991234' }))).json;
    await authorize(s, r.id);
    const d = await approvedDraft(s, r.id);

    // assinatura inválida/ausente é rejeitada
    const p = inboundPayload({ from: '558299991234', id: 'wamid.IN1', text: 'Oi, tenho interesse' });
    const { raw, sig } = signedWebhook('app-secret-xyz', p);
    assert.equal((await anon.call('POST', '/webhook/whatsapp', undefined, { csrf: false, raw, headers: { 'Content-Type': 'application/json' } })).status, 401);
    assert.equal((await anon.call('POST', '/webhook/whatsapp', undefined, { csrf: false, raw, headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=' + '0'.repeat(64) } })).status, 401);
    assert.equal(s.db.prepare('SELECT COUNT(*) n FROM messages WHERE direction=?').get('in').n, 0);

    // assinatura válida: registra resposta e muda a situação
    const good = await anon.call('POST', '/webhook/whatsapp', undefined, { csrf: false, raw, headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig } });
    assert.equal(good.status, 200);
    // reentrega do mesmo evento é idempotente
    await anon.call('POST', '/webhook/whatsapp', undefined, { csrf: false, raw, headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig } });
    assert.equal(s.db.prepare('SELECT COUNT(*) n FROM messages WHERE direction=?').get('in').n, 1);
    assert.equal((await c.get(`/api/restaurants/${r.id}`)).json.restaurant.status, 'replied');
    assert.equal((await c.get('/api/dashboard')).json.replies_received, 1);

    // pedido de parada vindo do número no formato canônico (o primeiro evento veio sem o 9º dígito)
    const stop = signedWebhook('app-secret-xyz', inboundPayload({ from: '5582999991234', id: 'wamid.IN2', text: 'PARAR' }));
    await anon.call('POST', '/webhook/whatsapp', undefined, { csrf: false, raw: stop.raw, headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': stop.sig } });
    const after = (await c.get(`/api/restaurants/${r.id}`)).json;
    assert.equal(after.restaurant.contact_status, 'revoked');
    assert.equal(after.restaurant.status, 'do_not_contact');
    assert.equal(after.suppressed, true);
    // o rascunho aprovado pendente foi cancelado e o envio é bloqueado
    const blocked = await c.post(`/api/messages/${d.id}/send`);
    assert.equal(blocked.status, 422);
    assert.ok(blocked.json.details.blocks.some((b) => /supressão/.test(b)));
    // não é possível reautorizar sem que um admin remova da lista
    assert.equal((await authorize(s, r.id)).status, 409);
    assert.equal((await c.get('/api/suppression')).json.length >= 1, true);
    // remoção exige justificativa
    assert.equal((await c.del('/api/suppression/5582999991234', { reason: 'curto' })).status, 400);
    assert.equal((await c.del('/api/suppression/5582999991234', { reason: 'Titular pediu para voltar a receber, por e-mail' })).status, 200);
    assert.equal((await c.get(`/api/restaurants/${r.id}`)).json.suppressed, false);
    // remover da supressão não restaura o consentimento
    assert.equal((await c.get(`/api/restaurants/${r.id}`)).json.restaurant.contact_status, 'revoked');
  } finally { await s.close(); }
});

test('webhook: statuses (enviada/entregue/lida/falha) e remetente desconhecido', async () => {
  const s = await ctx({ env: { WHATSAPP_MODE: 'live', WHATSAPP_TOKEN: 'TOKEN-SECRETO', WHATSAPP_PHONE_NUMBER_ID: '123456' },
    fetchImpl: async () => ({ ok: true, json: async () => ({ messages: [{ id: 'wamid.OUT1' }] }) }) });
  try {
    const c = s.client;
    const anon = makeClient(s.base);
    const post = async (payload) => {
      const w = signedWebhook('app-secret-xyz', payload);
      return anon.call('POST', '/webhook/whatsapp', undefined, { csrf: false, raw: w.raw, headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': w.sig } });
    };
    const r = (await c.post('/api/restaurants', REST({ phone: '82999991234' }))).json;
    await authorize(s, r.id);
    // modelo aprovado pela Meta configurado
    const t = (await c.get('/api/templates')).json[0];
    await c.put(`/api/templates/${t.id}`, { ...t, wa_template_name: 'apresentacao_demo' });
    const d = await approvedDraft(s, r.id);
    const sent = await c.post(`/api/messages/${d.id}/send`);
    assert.equal(sent.status, 200, sent.text);
    assert.equal(sent.json.wa_message_id, 'wamid.OUT1');
    assert.equal(sent.json.is_test, 0);
    assert.equal((await c.get('/api/dashboard')).json.messages_sent, 1);

    const st = (status, extra = {}) => ({ entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.OUT1', status, timestamp: String(Math.floor(Date.now() / 1000)), ...extra }] } }] }] });
    await post(st('delivered'));
    assert.equal(s.db.prepare('SELECT status FROM messages WHERE id=?').get(d.id).status, 'delivered');
    await post(st('read'));
    assert.equal(s.db.prepare('SELECT status FROM messages WHERE id=?').get(d.id).status, 'read');
    await post(st('delivered')); // evento fora de ordem não regride o status
    assert.equal(s.db.prepare('SELECT status FROM messages WHERE id=?').get(d.id).status, 'read');
    await post(st('failed', { errors: [{ code: 131049, title: 'Marketing message not delivered' }] }));
    const row = s.db.prepare('SELECT status,error FROM messages WHERE id=?').get(d.id);
    assert.equal(row.status, 'failed');
    assert.match(row.error, /131049/);

    // remetente desconhecido é armazenado sem vínculo
    await post(inboundPayload({ from: '5511988887777', id: 'wamid.UNK', text: 'Quem é?' }));
    const conv = (await c.get('/api/conversations')).json;
    assert.ok(conv.some((x) => x.phone_norm === '5511988887777' && x.restaurant_id === null));
  } finally { await s.close(); }
});

test('modo live: chamada oficial correta, token só no cabeçalho, erros sanitizados, modelo exigido fora da janela', async () => {
  const calls = [];
  let fail = false;
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (fail) return { ok: false, status: 400, json: async () => ({ error: { code: 131047, message: 'Re-engagement message TOKEN-SECRETO' } }) };
    return { ok: true, status: 200, json: async () => ({ messages: [{ id: `wamid.${calls.length}` }] }) };
  };
  const s = await ctx({ env: { WHATSAPP_MODE: 'live', WHATSAPP_TOKEN: 'TOKEN-SECRETO', WHATSAPP_PHONE_NUMBER_ID: '123456', WHATSAPP_API_VERSION: 'v23.0' }, fetchImpl });
  try {
    const c = s.client;
    const st = (await c.get('/api/whatsapp/status')).json;
    assert.equal(st.live_ready, true);
    assert.ok(!JSON.stringify(st).includes('TOKEN-SECRETO'));

    const r = (await c.post('/api/restaurants', REST({ phone: '82999991234' }))).json;
    await authorize(s, r.id);
    // sem nome de modelo da Meta: bloqueado fora da janela de 24h
    const d = await approvedDraft(s, r.id);
    const b = await c.post(`/api/messages/${d.id}/send`);
    assert.equal(b.status, 422);
    assert.ok(b.json.details.blocks.some((x) => /janela de 24h/.test(x)));
    assert.equal(calls.length, 0);

    const t = (await c.get('/api/templates')).json[0];
    assert.equal((await c.put(`/api/templates/${t.id}`, { ...t, wa_template_name: 'Nome Inválido' })).status, 400);
    await c.put(`/api/templates/${t.id}`, { ...t, wa_template_name: 'apresentacao_demo', wa_params: 'nome,segmento,cidade,link_demo' });

    fail = true;
    const f = await c.post(`/api/messages/${d.id}/send`);
    assert.equal(f.status, 502);
    assert.ok(!f.text.includes('TOKEN-SECRETO')); // erro da API não vaza segredo
    assert.equal(s.db.prepare('SELECT status FROM messages WHERE id=?').get(d.id).status, 'failed');
    fail = false;

    // falha não conta para frequência/duplicidade: novo rascunho pode ser enviado
    const d2 = await approvedDraft(s, r.id);
    const ok = await c.post(`/api/messages/${d2.id}/send`);
    assert.equal(ok.status, 200, ok.text);
    const call = calls[calls.length - 1];
    assert.equal(call.url, 'https://graph.facebook.com/v23.0/123456/messages');
    assert.equal(call.init.headers.Authorization, 'Bearer TOKEN-SECRETO');
    const body = JSON.parse(call.init.body);
    assert.equal(body.messaging_product, 'whatsapp');
    assert.equal(body.to, '5582999991234');
    assert.equal(body.type, 'template');
    assert.equal(body.template.name, 'apresentacao_demo');
    assert.equal(body.template.language.code, 'pt_BR');
    assert.deepEqual(body.template.components[0].parameters.map((p) => p.text), ['Pizzaria Teste', 'pizzaria', 'Maceió', 'https://seucardapioonline.com/brasa-e-massa']);

    // resposta livre só dentro da janela de 24h
    assert.equal((await c.post('/api/conversations/5582999991234/reply', { body: 'Claro!' })).status, 422);
    const w = signedWebhook('app-secret-xyz', inboundPayload({ from: '558299991234', id: 'wamid.R1', text: 'Quero ver' }));
    await makeClient(s.base).call('POST', '/webhook/whatsapp', undefined, { csrf: false, raw: w.raw, headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': w.sig } });
    const rep = await c.post('/api/conversations/5582999991234/reply', { body: 'Claro! Segue a demonstração.' });
    assert.equal(rep.status, 200, rep.text);
    assert.equal(JSON.parse(calls[calls.length - 1].init.body).type, 'text');
  } finally { await s.close(); }
});

test('modo live sem credenciais: nada é enviado e o motivo é explicado', async () => {
  let called = false;
  const s = await ctx({ env: { WHATSAPP_MODE: 'live' }, fetchImpl: async () => { called = true; throw new Error('não deveria chamar'); } });
  try {
    const r = (await s.client.post('/api/restaurants', REST({ phone: '82999991234' }))).json;
    await authorize(s, r.id);
    const d = await approvedDraft(s, r.id);
    const x = await s.client.post(`/api/messages/${d.id}/send`);
    assert.equal(x.status, 422);
    assert.ok(x.json.details.blocks.some((b) => /WHATSAPP_TOKEN/.test(b)));
    assert.equal(called, false);
  } finally { await s.close(); }
});

test('webhook sem WHATSAPP_APP_SECRET é recusado; simulação só no modo teste', async () => {
  const s = await startServer({ env: { WHATSAPP_APP_SECRET: '' } });
  try {
    await setupAdmin(s);
    const anon = makeClient(s.base);
    assert.equal((await anon.call('POST', '/webhook/whatsapp', undefined, { csrf: false, raw: '{}', headers: { 'Content-Type': 'application/json' } })).status, 503);
    const sim = await s.client.post('/api/whatsapp/simulate-inbound', { phone: '82999991234', text: 'PARAR' });
    assert.equal(sim.status, 200);
    assert.equal(s.db.prepare('SELECT COUNT(*) n FROM suppression').get().n >= 1, true);
  } finally { await s.close(); }
  const live = await startServer({ env: { WHATSAPP_MODE: 'live' } });
  try {
    await setupAdmin(live);
    assert.equal((await live.client.post('/api/whatsapp/simulate-inbound', { phone: '82999991234', text: 'oi' })).status, 403);
  } finally { await live.close(); }
});

test('supressão manual e "não contatar" marcam o restaurante e bloqueiam', async () => {
  const s = await ctx();
  try {
    const c = s.client;
    const r = (await c.post('/api/restaurants', REST({ phone: '82999991234' }))).json;
    await authorize(s, r.id);
    assert.equal((await c.post('/api/suppression', { phone: '(82) 99999-1234', reason: 'Pediu por telefone' })).status, 200);
    const after = (await c.get(`/api/restaurants/${r.id}`)).json;
    assert.equal(after.restaurant.contact_status, 'revoked');
    assert.equal(after.restaurant.status, 'do_not_contact');
    // novo cadastro com número suprimido nasce como revogado
    const novo = await c.post('/api/restaurants', REST({ name: 'Outro Lugar', phone: '82999991234' }));
    assert.equal(novo.status, 409); // duplicado pelo telefone
    await c.del(`/api/restaurants/${r.id}`);
    const re = (await c.post('/api/restaurants', REST({ name: 'Outro Lugar', phone: '82999991234' }))).json;
    assert.equal(re.contact_status, 'revoked'); // a supressão sobrevive à exclusão do cadastro
    // marcar como não contatar adiciona à supressão
    const q = (await c.post('/api/restaurants', REST({ name: 'Terceiro', phone: '82977776666' }))).json;
    await c.patch(`/api/restaurants/${q.id}`, { status: 'do_not_contact' });
    assert.equal((await c.get('/api/suppression')).json.some((x) => x.phone_norm === '5582977776666'), true);
  } finally { await s.close(); }
});

test('descoberta (fonte mockada): grava fonte/data, não inventa nada, evita duplicados e registra falhas', async () => {
  let mode = 'ok';
  const fetchImpl = async (url, init) => {
    assert.match(String(init.body), /BR-AL/);
    assert.match(init.headers['User-Agent'], /ProspectorAI/);
    if (mode === 'fail') return { ok: false, status: 429, json: async () => ({}) };
    return {
      ok: true,
      json: async () => ({
        elements: [
          { type: 'node', id: 11, tags: { name: 'Pizza Mock Um', website: 'pizzamock.com.br', phone: '+55 82 99999-0001' } },
          { type: 'node', id: 12, tags: { name: 'Pizza Mock Dois' } },
          { type: 'way', id: 13, tags: { amenity: 'restaurant' } },
        ],
      }),
    };
  };
  const s = await ctx({ fetchImpl });
  try {
    const c = s.client;
    const run = await c.post('/api/discovery/run', { source: 'osm', city: 'Maceió', state: 'AL', segment: 'pizzaria' });
    assert.equal(run.status, 200, run.text);
    assert.deepEqual([run.json.found, run.json.inserted, run.json.duplicates], [2, 2, 0]);
    const list = (await c.get('/api/restaurants')).json.items;
    const um = list.find((x) => x.name === 'Pizza Mock Um');
    assert.equal(um.source, 'OpenStreetMap (ODbL)');
    assert.equal(um.source_ref, 'osm:node/11');
    assert.equal(um.classification, 'needs_review');
    assert.equal(um.contact_status, 'public_phone');
    assert.equal(list.find((x) => x.name === 'Pizza Mock Dois').classification, 'possible_opportunity');
    assert.ok(um.collected_at);

    const again = await c.post('/api/discovery/run', { source: 'osm', city: 'Maceió', state: 'AL', segment: 'pizzaria' });
    assert.deepEqual([again.json.inserted, again.json.duplicates], [0, 2]);

    mode = 'fail';
    const bad = await c.post('/api/discovery/run', { source: 'osm', city: 'Maceió', state: 'AL', segment: 'pizzaria' });
    assert.equal(bad.status, 502);
    const runs = (await c.get('/api/discovery/runs')).json;
    assert.equal(runs[0].status, 'failed');
    assert.equal(runs.length, 3);
    assert.equal((await c.post('/api/discovery/run', { source: 'google', city: 'X', state: 'AL', segment: 'pizzaria' })).status, 400);
    assert.equal((await c.post('/api/discovery/run', { city: 'Maceió"; out', state: 'AL', segment: 'pizzaria' })).status, 400);
  } finally { await s.close(); }
});

test('análise: baseada só nos dados do cadastro; IA externa opcional com fallback', async () => {
  const s = await ctx();
  try {
    const c = s.client;
    const r = (await c.post('/api/restaurants', REST({ phone: '82999991234' }))).json;
    const a = (await c.get(`/api/restaurants/${r.id}/analysis`)).json;
    assert.equal(a.engine, 'rules');
    assert.equal(a.needs_digital_menu, 'possible');
    assert.match(a.summary, /Pizzaria Teste/);
    assert.match(a.summary, /Nenhum site foi encontrado nas fontes consultadas/);
    assert.match(a.suggested_message, /Pizzaria Teste/);
    assert.match(a.next_action, /autoriza/i);
    // sem chave: usa regras e explica
    const llm = (await c.post(`/api/restaurants/${r.id}/analysis`)).json;
    assert.equal(llm.engine, 'rules');
    assert.match(llm.llm_note, /não configurada/);
  } finally { await s.close(); }

  const calls = [];
  const s2 = await ctx({
    env: { ANTHROPIC_API_KEY: 'k' },
    fetchImpl: async (url, init) => {
      calls.push(JSON.parse(init.body));
      return { ok: true, json: async () => ({ content: [{ text: '{"summary":"Resumo X","message":"Olá! Veja https://seucardapioonline.com/brasa-e-massa"}' }] }) };
    },
  });
  try {
    const r = (await s2.client.post('/api/restaurants', REST())).json;
    const out = (await s2.client.post(`/api/restaurants/${r.id}/analysis`)).json;
    assert.equal(out.engine, 'llm');
    assert.match(out.suggested_message, /PARAR/); // opt-out garantido
    assert.match(calls[0].messages[0].content, /Pizzaria Teste/);
    assert.match(calls[0].messages[0].content, /Não invente/);
  } finally { await s2.close(); }

  const s3 = await ctx({
    env: { ANTHROPIC_API_KEY: 'k' },
    fetchImpl: async () => ({ ok: true, json: async () => ({ content: [{ text: '{"summary":"x","message":"Acesse http://golpe.example/x"}' }] }) }),
  });
  try {
    const r = (await s3.client.post('/api/restaurants', REST())).json;
    const out = (await s3.client.post(`/api/restaurants/${r.id}/analysis`)).json;
    assert.equal(out.engine, 'rules'); // link não autorizado → descartado
  } finally { await s3.close(); }
});

test('segurança: arquivos estáticos sem path traversal e cabeçalhos de segurança', async () => {
  const s = await startServer();
  try {
    const anon = makeClient(s.base);
    assert.equal((await anon.get('/..%2fserver%2fconfig.js')).status, 404);
    assert.equal((await anon.get('/%2e%2e/package.json')).status, 404);
    assert.equal((await anon.get('/../package.json')).status, 404);
    const idx = await anon.get('/');
    assert.equal(idx.status, 200);
    assert.match(idx.headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal(idx.headers.get('x-content-type-options'), 'nosniff');
    assert.equal((await anon.get('/api/inexistente')).status, 404);
  } finally { await s.close(); }
});
