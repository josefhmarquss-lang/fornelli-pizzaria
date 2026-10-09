// Interface do Prospector AI — JavaScript puro, sem build. Todo texto dinâmico passa por esc() (anti-XSS).
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDt = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const fmtD = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '—');

const state = { user: null, meta: null, view: 'dashboard', filters: { state: '', city: '', segment: '', status: '' }, rq: { q: '', page: 1, classification: '', contact_status: '' }, wa: null, settings: {}, convPhone: null };

/* ---------- API ---------- */
class ApiError extends Error { constructor(status, msg, details) { super(msg); this.status = status; this.details = details; } }
async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: { 'X-Requested-With': 'prospector', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  if (res.status === 401 && state.user) { state.user = null; render(); }
  if (!res.ok) throw new ApiError(res.status, data?.error || 'Erro', data?.details);
  return data;
}
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)).toString();

/* ---------- utilidades de UI ---------- */
function toast(msg, err = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (err ? ' err' : '');
  el.textContent = msg;
  $('#toast-root').appendChild(el);
  setTimeout(() => el.remove(), err ? 7000 : 3500);
}
const fail = (e) => toast(e.message || 'Erro', true);
let modalClose = null;
function openModal(html, { onMount } = {}) {
  closeModal();
  const root = $('#modal-root');
  root.innerHTML = `<div class="overlay" data-act="overlay"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  modalClose = () => { root.innerHTML = ''; modalClose = null; };
  onMount?.(root);
}
function closeModal() { modalClose?.(); }
function opts(map, sel = '', any = null) {
  return (any !== null ? `<option value="">${esc(any)}</option>` : '') + Object.entries(map).map(([k, v]) => `<option value="${esc(k)}"${k === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');
}
const stateOpts = (sel = '', any = 'Todos') => (any !== null ? `<option value="">${esc(any)}</option>` : '') + state.meta.states.map((s) => `<option${s === sel ? ' selected' : ''}>${s}</option>`).join('');
const isAdmin = () => state.user?.role === 'admin';
const form = (el) => Object.fromEntries(new FormData(el).entries());
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copiado!'); } catch { toast('Não foi possível copiar automaticamente.', true); }
}

const CLS_BADGE = { possible_opportunity: 'brand', menu_found: 'ok', needs_review: 'warn' };
const CONTACT_BADGE = { none: '', public_phone: 'info', interested: 'warn', authorized: 'ok', revoked: 'bad' };
const badge = (text, kind = '') => `<span class="badge ${kind}">${esc(text)}</span>`;
const clsBadge = (r) => badge(state.meta.classifications[r.classification], CLS_BADGE[r.classification]);
const contactBadge = (r) => badge(state.meta.contact_statuses[r.contact_status], CONTACT_BADGE[r.contact_status]);

/* ---------- inicialização ---------- */
async function boot() {
  let status;
  try { status = await api('GET', '/api/auth/status'); } catch (e) { $('#app').innerHTML = `<div class="login"><div class="notice bad">Não foi possível falar com o servidor: ${esc(e.message)}</div></div>`; return; }
  try { state.user = (await api('GET', '/api/auth/me')).user; } catch { state.user = null; }
  state.setupRequired = status.setup_required;
  if (state.user) await loadShared();
  render();
}
async function loadShared() {
  const [meta, settings, wa] = await Promise.all([api('GET', '/api/meta'), api('GET', '/api/settings'), api('GET', '/api/whatsapp/status')]);
  state.meta = meta; state.settings = settings; state.wa = wa;
}

function render() {
  if (!state.user) return renderLogin();
  const tabs = { dashboard: 'Painel', restaurants: 'Restaurantes', discovery: 'Descoberta', templates: 'Modelos de mensagem', conversations: 'Conversas', settings: 'Configurações' };
  $('#app').innerHTML = `
    <div class="topbar"><div class="brand">Prospector <span>AI</span> · Seu Cardápio Online</div>
      <div class="user">${esc(state.user.email)} (${state.user.role === 'admin' ? 'administrador' : 'operador'}) <button class="btn sm" data-act="logout">Sair</button></div></div>
    <nav class="tabs">${Object.entries(tabs).map(([k, v]) => `<button data-act="nav" data-view="${k}" class="${state.view === k ? 'active' : ''}">${v}</button>`).join('')}</nav>
    ${state.wa.mode === 'test' ? '<div class="notice warn mb">Modo de TESTE do WhatsApp: nenhuma mensagem real é enviada. Envios de teste não entram nas estatísticas reais.</div>' : ''}
    <main id="main"></main>`;
  views[state.view]().catch(fail);
}

function renderLogin() {
  const setup = state.setupRequired;
  $('#app').innerHTML = `<div class="login card"><h2>${setup ? 'Criar conta de administrador' : 'Entrar'}</h2>
    <p class="muted small">${setup ? 'Primeiro acesso: crie o administrador. Use uma senha longa (mínimo 10 caracteres).' : 'Prospector AI — acesso restrito.'}</p>
    <form data-form="${setup ? 'setup' : 'login'}">
      <div class="field"><label>E-mail</label><input name="email" type="email" required autocomplete="username"></div>
      <div class="field"><label>Senha</label><input name="password" type="password" required minlength="${setup ? 10 : 1}" autocomplete="${setup ? 'new-password' : 'current-password'}"></div>
      <button class="btn primary" type="submit">${setup ? 'Criar e entrar' : 'Entrar'}</button></form></div>`;
}

/* ---------- visões ---------- */
const views = {
  async dashboard() {
    const f = state.filters;
    const cities = await api('GET', '/api/cities?' + qs({ state: f.state }));
    const d = await api('GET', '/api/dashboard?' + qs(f));
    const stat = (n, l, h = '') => `<div class="card stat"><div class="n">${n}</div><div class="l">${l}</div>${h ? `<div class="h">${h}</div>` : ''}</div>`;
    const grp = (obj, map) => Object.entries(obj).map(([k, v]) => `<li class="row between"><span>${esc(map[k] || k)}</span><strong>${v}</strong></li>`).join('') || '<li class="muted">Sem dados</li>';
    $('#main').innerHTML = `
      <h2>Painel</h2>
      <div class="filters" id="dash-filters">
        <div><label>Estado</label><select data-filter="state">${stateOpts(f.state)}</select></div>
        <div><label>Cidade</label><select data-filter="city"><option value="">Todas</option>${cities.map((c) => `<option${c === f.city ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
        <div><label>Segmento</label><select data-filter="segment">${opts(state.meta.segments, f.segment, 'Todos')}</select></div>
        <div><label>Situação da prospecção</label><select data-filter="status">${opts(state.meta.statuses, f.status, 'Todas')}</select></div>
      </div>
      ${d.total_restaurants === 0 ? '<div class="notice">Nenhum restaurante cadastrado ainda — os zeros abaixo são reais. Use <b>Descoberta</b> ou <b>Restaurantes → Importar CSV</b> para começar.</div>' : ''}
      <div class="cards">
        ${stat(d.total_restaurants, 'Restaurantes cadastrados')}
        ${stat(d.opportunities, 'Oportunidades identificadas', 'Possível oportunidade + necessita de revisão')}
        ${stat(d.possibly_without_menu, 'Aparentemente sem cardápio próprio', 'Nada encontrado nas fontes consultadas — confirmar manualmente')}
        ${stat(d.consented_contacts, 'Contatos que autorizaram mensagens')}
        ${stat(d.messages_sent, 'Mensagens enviadas', d.test_messages_sent ? `+ ${d.test_messages_sent} de teste (não contam)` : 'Somente envios reais')}
        ${stat(d.replies_received, 'Respostas recebidas')}
        ${stat(d.demos_requested, 'Demonstrações solicitadas')}
        ${stat(d.customers_converted, 'Clientes convertidos')}
      </div>
      <div class="grid2 mt">
        <div class="card"><h3>Por classificação</h3><ul class="plain">${grp(d.by_classification, state.meta.classifications)}</ul></div>
        <div class="card"><h3>Por situação</h3><ul class="plain">${grp(d.by_status, state.meta.statuses)}</ul></div>
        <div class="card"><h3>Por status de contato</h3><ul class="plain">${grp(d.by_contact_status, state.meta.contact_statuses)}</ul></div>
      </div>`;
  },

  async restaurants() {
    const r = state.rq;
    const f = state.filters;
    const res = await api('GET', '/api/restaurants?' + qs({ ...f, ...r, page_size: 25 }));
    const pages = Math.max(1, Math.ceil(res.total / res.page_size));
    $('#main').innerHTML = `
      <div class="row between mb"><h2>Restaurantes <span class="muted small">(${res.total})</span></h2>
        <div class="row"><button class="btn primary" data-act="new-restaurant">+ Novo</button>
          <button class="btn" data-act="import-csv">Importar CSV</button>
          <a class="btn" href="/api/restaurants/export.csv?${qs({ ...f, q: r.q, classification: r.classification, contact_status: r.contact_status })}">Exportar CSV</a></div></div>
      <div class="filters">
        <div><label>Buscar (nome, cidade, site, telefone)</label><input data-rq="q" value="${esc(r.q)}" placeholder="Digite e pressione Enter"></div>
        <div><label>Estado</label><select data-filter="state">${stateOpts(f.state)}</select></div>
        <div><label>Segmento</label><select data-filter="segment">${opts(state.meta.segments, f.segment, 'Todos')}</select></div>
        <div><label>Situação</label><select data-filter="status">${opts(state.meta.statuses, f.status, 'Todas')}</select></div>
        <div><label>Classificação</label><select data-rq="classification">${opts(state.meta.classifications, r.classification, 'Todas')}</select></div>
        <div><label>Status do contato</label><select data-rq="contact_status">${opts(state.meta.contact_statuses, r.contact_status, 'Todos')}</select></div>
      </div>
      <div class="card tbl-wrap"><table class="stack"><thead><tr><th>Nome</th><th>Segmento</th><th>Local</th><th>Classificação</th><th>Situação</th><th>Contato</th></tr></thead><tbody>
      ${res.items.map((x) => `<tr class="click" data-act="open-restaurant" data-id="${x.id}">
        <td data-l="Nome"><strong>${esc(x.name)}</strong></td><td data-l="Segmento">${esc(state.meta.segments[x.segment])}</td>
        <td data-l="Local">${esc(x.city)}/${esc(x.state)}</td><td data-l="Classificação">${clsBadge(x)}</td>
        <td data-l="Situação">${badge(state.meta.statuses[x.status])}</td><td data-l="Contato">${contactBadge(x)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nenhum restaurante encontrado.</td></tr>'}
      </tbody></table></div>
      <div class="row between mt"><span class="muted small">Página ${res.page} de ${pages}</span>
        <div class="row"><button class="btn sm" data-act="page" data-p="${res.page - 1}" ${res.page <= 1 ? 'disabled' : ''}>Anterior</button><button class="btn sm" data-act="page" data-p="${res.page + 1}" ${res.page >= pages ? 'disabled' : ''}>Próxima</button></div></div>`;
  },

  async discovery() {
    const runs = await api('GET', '/api/discovery/runs');
    $('#main').innerHTML = `<h2>Descoberta de restaurantes</h2>
      <div class="notice">Fonte atual: <b>OpenStreetMap</b> (dados abertos, gratuito, sem chave). Só entram estabelecimentos com nome cadastrado no mapa; site e telefone aparecem apenas quando o mapa os possui. A ausência de site <b>não prova</b> que não há cardápio online. Telefones encontrados aqui <b>não autorizam</b> envio de mensagens.</div>
      <form class="card" data-form="discovery"><div class="grid2">
        <div class="field"><label>Fonte</label><select name="source">${Object.entries(state.meta.sources).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></div>
        <div class="field"><label>Estado</label><select name="state" required>${stateOpts('', null)}</select></div>
        <div class="field"><label>Cidade</label><input name="city" required placeholder="Ex.: Maceió"></div>
        <div class="field"><label>Segmento</label><select name="segment">${opts(state.meta.segments, 'pizzaria')}</select></div>
        <div class="field"><label>Máx. de resultados</label><input name="limit" type="number" min="1" max="200" value="100"></div></div>
        <button class="btn primary" type="submit">Pesquisar e cadastrar</button> <span class="muted small">Pode levar até ~1 minuto. Use com moderação (política de uso justo do OSM).</span></form>
      <h3 class="mt">Histórico de pesquisas</h3>
      <div class="card tbl-wrap"><table><thead><tr><th>Data</th><th>Local</th><th>Segmento</th><th>Encontrados</th><th>Novos</th><th>Duplicados</th><th>Situação</th></tr></thead><tbody>
      ${runs.map((r) => `<tr><td>${fmtDt(r.created_at)}</td><td>${esc(r.city)}/${esc(r.state)}</td><td>${esc(state.meta.segments[r.segment])}</td><td>${r.found}</td><td>${r.inserted}</td><td>${r.duplicates}</td>
        <td>${r.status === 'done' ? badge('Concluída', 'ok') : r.status === 'failed' ? badge('Falhou', 'bad') + `<div class="small muted">${esc(r.error)}</div>` : badge(r.status)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Nenhuma pesquisa feita ainda.</td></tr>'}
      </tbody></table></div>
      <p class="muted small mt">Dados de restaurantes © colaboradores do OpenStreetMap, licença ODbL (openstreetmap.org/copyright).</p>`;
  },

  async templates() {
    const list = await api('GET', '/api/templates');
    state.templates = list;
    $('#main').innerHTML = `<div class="row between mb"><h2>Modelos de mensagem</h2><button class="btn primary" data-act="edit-template" data-id="">+ Novo modelo</button></div>
      <div class="notice">Mensagens comerciais iniciadas por você precisam usar um <b>modelo aprovado pela Meta</b> (WhatsApp Business Platform). Cadastre aqui o texto e, quando a Meta aprovar, o nome do modelo aprovado. Toda mensagem é revisada e aprovada por você antes de qualquer envio.</div>
      ${list.map((t) => `<div class="card mb"><div class="row between"><div><h3>${esc(t.name)}</h3>${t.wa_template_name ? badge('Modelo Meta: ' + t.wa_template_name, 'ok') : badge('Sem modelo Meta (somente teste / janela de 24h)', 'warn')}</div>
        <div class="row"><button class="btn sm" data-act="edit-template" data-id="${t.id}">Editar</button><button class="btn sm danger" data-act="del-template" data-id="${t.id}">Excluir</button></div></div>
        <p class="small">${esc(t.body)}</p></div>`).join('')}`;
  },

  async conversations() {
    const list = await api('GET', '/api/conversations');
    const cur = state.convPhone;
    const msgs = cur ? await api('GET', '/api/conversations/' + encodeURIComponent(cur)) : [];
    const c = list.find((x) => x.phone_norm === cur);
    $('#main').innerHTML = `<h2>Conversas</h2>
      <div class="chat"><div class="list">${list.map((x) => `<button class="${x.phone_norm === cur ? 'active' : ''}" data-act="open-conv" data-phone="${esc(x.phone_norm)}">
        <strong>${esc(x.restaurant_name || '+' + x.phone_norm)}</strong><div class="small muted">${esc(x.last_body)}</div><div class="small muted">${fmtDt(x.last_at)}${x.suppressed ? ' · ' + 'não contatar' : ''}</div></button>`).join('') || '<p class="muted">Nenhuma conversa ainda.</p>'}</div>
      <div class="card">${cur ? `<h3>${esc(c?.restaurant_name || '+' + cur)}</h3>
        ${c?.suppressed ? '<div class="notice bad">Este número está na lista de supressão: respostas bloqueadas.</div>' : c?.window_open ? '<div class="notice ok small">Janela de 24h aberta: você pode responder livremente.</div>' : '<div class="notice warn small">Janela de 24h fechada: só modelos aprovados pela Meta podem iniciar contato.</div>'}
        <div class="bubbles">${msgs.map((m) => `<div class="bubble ${m.direction}">${esc(m.body)}<span class="meta">${fmtDt(m.created_at)}${m.direction === 'out' ? ' · ' + esc(m.status) : ''}${m.is_test ? ' · TESTE' : ''}${m.error ? ' · ' + esc(m.error) : ''}</span></div>`).join('')}</div>
        <form class="mt" data-form="reply" data-phone="${esc(cur)}"><textarea name="body" required maxlength="1500" placeholder="Digite a resposta"></textarea><div class="row mt"><button class="btn primary" type="submit">Responder</button></div></form>` : '<p class="muted">Selecione uma conversa.</p>'}
        ${state.wa.mode === 'test' ? `<hr><h3 class="small">Simular mensagem recebida (modo teste)</h3><form class="row" data-form="simulate"><input name="phone" placeholder="Telefone do restaurante" required class="grow"><input name="text" placeholder='Ex.: "Tenho interesse" ou "PARAR"' required class="grow"><button class="btn" type="submit">Simular</button></form>` : ''}
      </div></div>`;
  },

  async settings() {
    const [consent, supp, users] = await Promise.all([api('GET', '/api/consent-texts'), api('GET', '/api/suppression'), isAdmin() ? api('GET', '/api/users') : []]);
    const s = state.settings;
    const wa = state.wa;
    $('#main').innerHTML = `<h2>Configurações</h2>
      <div class="card mb"><h3>Links comerciais</h3><form data-form="settings">
        ${[['demo_url', 'Link da demonstração'], ['video_url', 'Link do vídeo de apresentação'], ['sales_url', 'Link da página de vendas']].map(([k, l]) => `
          <div class="field"><label>${l}</label><div class="row"><input class="grow" name="${k}" value="${esc(s[k])}" placeholder="https://..." ${isAdmin() ? '' : 'disabled'}><button class="btn sm" type="button" data-act="copy" data-text="${esc(s[k])}">Copiar</button></div></div>`).join('')}
        ${isAdmin() ? '<button class="btn primary" type="submit">Salvar links</button>' : '<p class="muted small">Somente administradores alteram os links.</p>'}</form>
        <p class="muted small">Use as variáveis <code>{{link_demo}}</code>, <code>{{link_video}}</code> e <code>{{link_vendas}}</code> nos modelos. Vídeos são enviados como link (não como anexo).</p></div>

      <div class="card mb"><h3>WhatsApp Business (Cloud API oficial)</h3>
        <p>Modo: ${badge(wa.mode === 'live' ? 'LIVE (envia de verdade)' : 'TESTE (não envia)', wa.mode === 'live' ? 'brand' : 'warn')} · Envio: ${wa.live_ready ? badge('credenciais presentes', 'ok') : badge('não configurado', 'warn')}</p>
        ${wa.send_missing.length ? `<p class="small">Faltam no <code>.env</code> (envio): <code>${wa.send_missing.map(esc).join(', ')}</code></p>` : ''}
        ${wa.webhook_missing.length ? `<p class="small">Faltam no <code>.env</code> (webhook): <code>${wa.webhook_missing.map(esc).join(', ')}</code></p>` : '<p class="small">Webhook: segredos presentes. URL de callback: <code>https://SEU-DOMINIO' + esc(wa.webhook_path) + '</code></p>'}
        <p class="muted small">As credenciais ficam só no servidor (arquivo <code>.env</code>) e nunca chegam ao navegador. Veja o README para o passo a passo.</p></div>

      <div class="card mb"><h3>Textos de consentimento</h3>
        <ul class="plain">${consent.map((c) => `<li><b>${esc(c.version)}</b> <span class="muted small">(${fmtD(c.created_at)})</span><div class="small">${esc(c.text)}</div></li>`).join('')}</ul>
        ${isAdmin() ? `<form class="mt" data-form="consent-text"><div class="grid2"><div class="field"><label>Nova versão (ex.: v2)</label><input name="version" required maxlength="40"></div></div><div class="field"><label>Texto</label><textarea name="text" required minlength="20"></textarea></div><button class="btn" type="submit">Adicionar versão</button> <span class="muted small">Versões antigas não podem ser alteradas.</span></form>` : ''}</div>

      <div class="card mb"><h3>Lista de supressão (não contatar)</h3>
        <div class="tbl-wrap"><table><thead><tr><th>Telefone</th><th>Motivo</th><th>Origem</th><th>Data</th><th></th></tr></thead><tbody>
        ${supp.filter((x) => x.phone_norm.length === 13 || !supp.some((y) => y.phone_norm.length === 13 && y.phone_norm.slice(0, 4) + y.phone_norm.slice(5) === x.phone_norm)).map((x) => `<tr><td>+${esc(x.phone_norm)}</td><td>${esc(x.reason)}</td><td>${esc(x.source)}</td><td>${fmtD(x.created_at)}</td>
          <td>${isAdmin() ? `<button class="btn sm" data-act="unsuppress" data-phone="${esc(x.phone_norm)}">Remover…</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Lista vazia.</td></tr>'}
        </tbody></table></div>
        <form class="row mt" data-form="suppress"><input name="phone" placeholder="Telefone (DDD + número)" required class="grow"><input name="reason" placeholder="Motivo (ex.: pediu por telefone)" class="grow"><button class="btn" type="submit">Adicionar pedido de não contato</button></form></div>

      ${isAdmin() ? `<div class="card mb"><h3>Usuários</h3><ul class="plain">${users.map((u) => `<li>${esc(u.email)} — ${u.role === 'admin' ? 'administrador' : 'operador'}</li>`).join('')}</ul>
        <form class="mt" data-form="user"><div class="grid2"><div class="field"><label>E-mail</label><input name="email" type="email" required></div><div class="field"><label>Senha (mín. 10)</label><input name="password" type="password" minlength="10" required autocomplete="new-password"></div>
        <div class="field"><label>Perfil</label><select name="role"><option value="operator">Operador</option><option value="admin">Administrador</option></select></div></div><button class="btn" type="submit">Criar usuário</button></form></div>` : ''}`;
  },
};

/* ---------- detalhe do restaurante ---------- */
async function openRestaurant(id, tab = 'data') {
  const d = await api('GET', `/api/restaurants/${id}`);
  const r = d.restaurant;
  state.detail = { id, tab };
  const tabs = { data: 'Dados', analysis: 'Análise', consent: 'Consentimento', messages: 'Mensagens', history: 'Histórico' };
  const body = await detailTab(tab, d);
  openModal(`<header><div><h2>${esc(r.name)}</h2><div class="row">${clsBadge(r)} ${badge(state.meta.statuses[r.status])} ${contactBadge(r)}${d.suppressed ? badge('Na lista de supressão', 'bad') : ''}</div></div><button class="btn sm" data-act="close">Fechar</button></header>
    <div class="body"><div class="subtabs">${Object.entries(tabs).map(([k, v]) => `<button data-act="tab" data-tab="${k}" data-id="${id}" class="${k === tab ? 'active' : ''}">${v}</button>`).join('')}</div>${body}</div>`);
}

async function detailTab(tab, d) {
  const r = d.restaurant;
  if (tab === 'data') {
    return `<form data-form="restaurant" data-id="${r.id}"><div class="grid2">
      <div class="field"><label>Nome comercial</label><input name="name" value="${esc(r.name)}" required></div>
      <div class="field"><label>Segmento</label><select name="segment">${opts(state.meta.segments, r.segment)}</select></div>
      <div class="field"><label>Cidade</label><input name="city" value="${esc(r.city)}" required></div>
      <div class="field"><label>Estado</label><select name="state">${stateOpts(r.state, null)}</select></div>
      <div class="field"><label>Site</label><input name="website" value="${esc(r.website)}" placeholder="https://"></div>
      <div class="field"><label>Link do cardápio (quando encontrado)</label><input name="menu_url" value="${esc(r.menu_url)}" placeholder="https://"></div>
      <div class="field"><label>Telefone comercial</label><input name="phone" value="${esc(r.phone)}" placeholder="(82) 99999-9999"></div>
      <div class="field"><label>Situação comercial</label><select name="status">${opts(state.meta.statuses, r.status)}</select></div></div>
      <div class="field"><label>Observações</label><textarea name="notes" maxlength="2000">${esc(r.notes)}</textarea></div>
      <dl class="kv small"><dt>Fonte</dt><dd>${esc(r.source)}</dd><dt>Coletado em</dt><dd>${fmtDt(r.collected_at)}</dd><dt>Último contato</dt><dd>${fmtDt(r.last_contact_at)}</dd>
        <dt>Justificativa da classificação</dt><dd>${esc(r.classification_reason)}</dd></dl>
      <div class="row mt"><button class="btn primary" type="submit">Salvar</button>${isAdmin() ? `<button class="btn danger" type="button" data-act="del-restaurant" data-id="${r.id}">Excluir</button>` : ''}</div></form>
      <hr><h3>Classificação manual</h3><form class="row" data-form="classify" data-id="${r.id}"><select name="classification">${opts(state.meta.classifications, r.classification)}</select><input name="reason" placeholder="Justificativa (obrigatória)" class="grow" required minlength="5"><button class="btn" type="submit">Definir</button><button class="btn" type="button" data-act="classify-auto" data-id="${r.id}">Voltar ao automático</button></form>`;
  }
  if (tab === 'analysis') {
    const a = await api('GET', `/api/restaurants/${r.id}/analysis`);
    return renderAnalysis(r, a);
  }
  if (tab === 'consent') {
    const texts = await api('GET', '/api/consent-texts');
    const L = state.meta.contact_statuses;
    return `<div class="notice">Ter um telefone público <b>não</b> autoriza publicidade. Só envie mensagens comerciais a quem autorizou, e guarde a evidência.</div>
      <p>Estado atual: ${contactBadge(r)}</p>
      <dl class="kv small"><dt>Estados possíveis</dt><dd>${Object.values(L).map(esc).join(' → ')}</dd>
        ${r.contact_status === 'authorized' ? `<dt>Autorizado em</dt><dd>${fmtDt(r.consent_at)}</dd><dt>Origem</dt><dd>${esc(r.consent_source)}</dd><dt>Evidência</dt><dd>${esc(r.consent_evidence)}</dd><dt>Texto aceito</dt><dd>versão ${esc(r.consent_text_version)}</dd>` : ''}
        ${r.consent_revoked_at ? `<dt>Cancelado em</dt><dd>${fmtDt(r.consent_revoked_at)}</dd>` : ''}</dl>
      ${['none', 'public_phone'].includes(r.contact_status) ? `<h3 class="mt">Registrar demonstração de interesse</h3><form data-form="consent" data-id="${r.id}" data-action="mark_interested"><div class="grid2"><div class="field"><label>Origem do interesse</label><input name="source" required minlength="3" placeholder="Ex.: pediu demonstração por ligação"></div><div class="field"><label>Evidência/observação</label><input name="evidence"></div></div><button class="btn" type="submit">Marcar interesse (não autoriza mensagens)</button></form>` : ''}
      ${r.contact_status !== 'authorized' && r.phone_norm ? `<h3 class="mt">Registrar autorização para mensagens</h3><form data-form="consent" data-id="${r.id}" data-action="authorize"><div class="grid2">
        <div class="field"><label>Origem</label><input name="source" required minlength="3" placeholder="Ex.: respondeu SIM no WhatsApp / formulário do site"></div>
        <div class="field"><label>Data e hora do consentimento</label><input name="consent_at" type="datetime-local"></div>
        <div class="field"><label>Texto aceito (versão)</label><select name="text_version">${texts.map((t) => `<option value="${esc(t.version)}">${esc(t.version)}</option>`).join('')}</select></div></div>
        <div class="field"><label>Evidência (onde está o registro)</label><textarea name="evidence" required minlength="5" placeholder="Ex.: print da resposta arquivado em ..., protocolo, link do registro"></textarea></div>
        <button class="btn primary" type="submit">Registrar autorização</button></form>` : ''}
      ${r.phone_norm && r.contact_status !== 'revoked' ? `<h3 class="mt">Cancelar / pedido de não contato</h3><form class="row" data-form="consent" data-id="${r.id}" data-action="revoke"><input name="reason" class="grow" placeholder="Motivo (opcional)"><button class="btn danger" type="submit">Cancelar autorização e suprimir número</button></form>` : ''}
      <h3 class="mt">Registro de consentimento</h3><ul class="plain small">${d.consent_log.map((c) => `<li>${fmtDt(c.created_at)} — <b>${esc(c.action)}</b> ${esc(c.source || '')} ${c.text_version ? '(texto ' + esc(c.text_version) + ')' : ''}<div class="muted">${esc(c.evidence || '')}</div></li>`).join('') || '<li class="muted">Sem registros.</li>'}</ul>`;
  }
  if (tab === 'messages') {
    const templates = await api('GET', '/api/templates');
    const s = state.settings;
    const stBadge = { draft: 'Rascunho', approved: 'Aprovada', sending: 'Enviando', sent: 'Enviada', delivered: 'Entregue', read: 'Lida', failed: 'Falhou', received: 'Recebida' };
    return `${r.contact_status !== 'authorized' ? '<div class="notice warn">Este contato ainda não autorizou mensagens comerciais: você pode preparar rascunhos, mas o envio será bloqueado.</div>' : ''}
      <div class="row mb"><span class="muted small">Copiar link:</span>
        ${[['demo_url', 'Demonstração'], ['video_url', 'Vídeo'], ['sales_url', 'Página de vendas']].map(([k, l]) => `<button class="btn sm" data-act="copy" data-text="${esc(s[k])}" ${s[k] ? '' : 'disabled'}>${l}</button>`).join('')}</div>
      <form data-form="draft" data-id="${r.id}"><div class="grid2"><div class="field"><label>Modelo</label><select name="template_id"><option value="">Texto livre…</option>${templates.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div></div>
        <div class="field"><label>Texto livre (se não usar modelo) — variáveis: ${Object.keys(state.meta.variables).map((v) => `<span class="chip" data-act="ins-var" data-v="${v}">{{${v}}}</span>`).join('')}</label><textarea name="body" id="draft-body" placeholder="Opcional se escolher um modelo"></textarea></div>
        <button class="btn primary" type="submit">Criar rascunho</button></form>
      <h3 class="mt">Mensagens</h3>
      ${d.messages.map((m) => `<div class="card mb"><div class="row between"><div>${badge(stBadge[m.status] || m.status, m.status === 'failed' ? 'bad' : m.status === 'approved' ? 'ok' : '')} ${m.is_test ? badge('TESTE', 'warn') : ''} <span class="muted small">${m.direction === 'in' ? 'recebida' : 'enviada'} · ${fmtDt(m.created_at)}</span></div>
        <div class="row">${m.direction === 'out' && ['draft', 'approved'].includes(m.status) ? `${m.status === 'draft' ? `<button class="btn sm" data-act="approve" data-id="${m.id}">Aprovar</button>` : ''}${m.status === 'approved' ? `<button class="btn sm primary" data-act="send" data-id="${m.id}">Enviar${state.wa.mode === 'test' ? ' (teste)' : ''}</button>` : ''}${!m.template_id ? `<button class="btn sm" data-act="edit-draft" data-id="${m.id}" data-rid="${r.id}">Editar</button>` : ''}` : ''}
          ${m.direction === 'out' && ['draft', 'approved', 'failed'].includes(m.status) ? `<button class="btn sm danger" data-act="del-msg" data-id="${m.id}" data-rid="${r.id}">Excluir</button>` : ''}</div></div>
        <p class="small">${esc(m.body)}</p>${m.error ? `<div class="notice bad small">${esc(m.error)}</div>` : ''}</div>`).join('') || '<p class="muted">Nenhuma mensagem.</p>'}`;
  }
  return `<form class="mb" data-form="interaction" data-id="${r.id}"><div class="grid2"><div class="field"><label>Tipo</label><select name="type"><option value="note">Anotação</option><option value="call">Ligação</option><option value="visit">Visita</option><option value="email">E-mail</option><option value="whatsapp_manual">WhatsApp manual</option></select></div></div>
    <div class="field"><label>Anotação</label><textarea name="note" required minlength="2"></textarea></div><button class="btn" type="submit">Adicionar ao histórico</button></form>
    <ul class="plain">${d.interactions.map((i) => `<li><span class="muted small">${fmtDt(i.created_at)} · ${esc(i.type)}</span><div>${esc(i.note)}</div></li>`).join('')}</ul>`;
}

function renderAnalysis(r, a) {
  const need = { possible: ['Possível necessidade', 'brand'], undetermined: ['Indeterminado', 'warn'], unlikely: ['Improvável', 'ok'] }[a.needs_digital_menu];
  return `<div class="notice">Análise baseada <b>somente</b> nos dados cadastrados. Nada aqui é afirmado além do que foi encontrado nas fontes. Motor: ${a.engine === 'llm' ? 'IA externa' : 'regras gratuitas'}.</div>
    ${a.llm_note ? `<div class="notice warn small">${esc(a.llm_note)}</div>` : ''}
    <h3>Resumo</h3><p>${esc(a.summary)}</p>
    <h3>Necessidade de cardápio digital</h3><p>${badge(need[0], need[1])}</p><p class="small">${esc(a.justification)}</p>
    <h3>Próxima ação recomendada</h3><p>${esc(a.next_action)}</p>
    <h3>Mensagem sugerida</h3>${a.suggested_message ? `<div class="card small">${esc(a.suggested_message)}</div>` : `<p class="muted small">${esc(a.suggested_message_note || 'Indisponível.')}</p>`}
    <div class="row mt">${a.suggested_message ? `<button class="btn primary" data-act="draft-from-analysis" data-id="${r.id}" data-text="${esc(a.suggested_message)}">Criar rascunho com esta mensagem</button>` : ''}
      <button class="btn" data-act="llm" data-id="${r.id}">Refinar com IA externa (opcional)</button></div>
    <details class="mt"><summary class="small muted">Fatos usados</summary><ul class="small">${a.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></details>`;
}

async function refreshDetail(tab) { await openRestaurant(state.detail.id, tab || state.detail.tab); }

/* ---------- ações (cliques) ---------- */
const actions = {
  overlay(el, e) { if (e.target === el) closeModal(); },
  close() { closeModal(); if (state.view !== 'conversations') render(); },
  async logout() { await api('POST', '/api/auth/logout'); state.user = null; state.setupRequired = false; render(); },
  nav(el) { state.view = el.dataset.view; render(); },
  page(el) { state.rq.page = Number(el.dataset.p); views.restaurants().catch(fail); },
  copy(el) { if (el.dataset.text) copy(el.dataset.text); },
  'open-restaurant'(el) { openRestaurant(Number(el.dataset.id)).catch(fail); },
  tab(el) { openRestaurant(Number(el.dataset.id), el.dataset.tab).catch(fail); },
  'new-restaurant'() {
    openModal(`<header><h2>Novo restaurante</h2><button class="btn sm" data-act="close">Fechar</button></header><div class="body"><form data-form="new-restaurant"><div class="grid2">
      <div class="field"><label>Nome comercial</label><input name="name" required></div><div class="field"><label>Segmento</label><select name="segment">${opts(state.meta.segments, 'restaurante')}</select></div>
      <div class="field"><label>Cidade</label><input name="city" required></div><div class="field"><label>Estado</label><select name="state">${stateOpts('', null)}</select></div>
      <div class="field"><label>Site</label><input name="website"></div><div class="field"><label>Link do cardápio</label><input name="menu_url"></div>
      <div class="field"><label>Telefone comercial</label><input name="phone"></div><div class="field"><label>Fonte</label><input name="source" placeholder="Ex.: indicação, site oficial"></div></div>
      <button class="btn primary" type="submit">Cadastrar</button></form></div>`);
  },
  'import-csv'() {
    openModal(`<header><h2>Importar CSV</h2><button class="btn sm" data-act="close">Fechar</button></header><div class="body">
      <div class="notice">Colunas aceitas: <code>nome; segmento; cidade; estado</code> (obrigatórias) e <code>site; link_cardapio; telefone; fonte; data_coleta</code>. Separador ; ou ,. Duplicados são ignorados. Qualquer coluna de “consentimento” é ignorada: autorização só pode ser registrada individualmente, com evidência.</div>
      <form data-form="import"><div class="field"><input type="file" name="file" accept=".csv,text/csv,text/plain" required></div><button class="btn primary" type="submit">Importar</button></form><div id="import-result" class="mt"></div></div>`);
  },
  async 'del-restaurant'(el) {
    if (!confirm('Excluir este restaurante e seu histórico? Isso não pode ser desfeito. (O telefone permanece na lista de supressão, se estiver.)')) return;
    await api('DELETE', `/api/restaurants/${el.dataset.id}`); closeModal(); toast('Excluído'); render();
  },
  async 'classify-auto'(el) { await api('POST', `/api/restaurants/${el.dataset.id}/classify`, { auto: true }); toast('Classificação automática restaurada'); await refreshDetail(); },
  async llm(el) {
    el.disabled = true;
    try {
      const a = await api('POST', `/api/restaurants/${el.dataset.id}/analysis`);
      const d = await api('GET', `/api/restaurants/${el.dataset.id}`);
      $('.modal .body').innerHTML = $('.modal .subtabs').outerHTML + renderAnalysis(d.restaurant, a);
    } finally { el.disabled = false; }
  },
  async 'draft-from-analysis'(el) {
    await api('POST', `/api/restaurants/${el.dataset.id}/messages`, { body: el.dataset.text });
    toast('Rascunho criado — revise e aprove na aba Mensagens'); await refreshDetail('messages');
  },
  async approve(el) { await api('POST', `/api/messages/${el.dataset.id}/approve`); toast('Aprovada'); await refreshDetail(); },
  async send(el) {
    el.disabled = true;
    try {
      await api('POST', `/api/messages/${el.dataset.id}/send`);
      toast(state.wa.mode === 'test' ? 'Envio de TESTE registrado (nada foi enviado de verdade)' : 'Mensagem enviada');
    } catch (e) {
      if (e.details?.blocks) toast('Envio bloqueado: ' + e.details.blocks.join(' | '), true); else fail(e);
    }
    await refreshDetail();
  },
  async 'del-msg'(el) { if (!confirm('Excluir esta mensagem?')) return; await api('DELETE', `/api/messages/${el.dataset.id}`); await refreshDetail(); },
  'edit-draft'(el) {
    const text = el.closest('.card').querySelector('p').textContent;
    $('.modal .body').innerHTML = `<form data-form="edit-draft" data-id="${el.dataset.id}"><div class="field"><label>Editar mensagem (a aprovação será removida)</label><textarea name="body" required>${esc(text)}</textarea></div><button class="btn primary" type="submit">Salvar</button> <button class="btn" type="button" data-act="tab" data-tab="messages" data-id="${el.dataset.rid}">Cancelar</button></form>`;
  },
  'ins-var'(el) { const t = $('#draft-body'); t.setRangeText(`{{${el.dataset.v}}}`, t.selectionStart, t.selectionEnd, 'end'); t.focus(); },
  async 'edit-template'(el) {
    const t = el.dataset.id ? state.templates.find((x) => x.id === Number(el.dataset.id)) : { name: '', body: '', wa_template_name: '', wa_language: 'pt_BR', wa_params: '' };
    openModal(`<header><h2>${el.dataset.id ? 'Editar' : 'Novo'} modelo</h2><button class="btn sm" data-act="close">Fechar</button></header><div class="body">
      <form data-form="template" data-id="${el.dataset.id || ''}"><div class="field"><label>Nome do modelo</label><input name="name" value="${esc(t.name)}" required></div>
      <div class="field"><label>Texto — variáveis: ${Object.entries(state.meta.variables).map(([k, v]) => `<span class="chip" title="${esc(v)}" data-act="ins-tvar" data-v="${k}">{{${k}}}</span>`).join('')}</label><textarea name="body" id="tpl-body" required minlength="10">${esc(t.body)}</textarea></div>
      <div class="notice small">Para envio real fora da janela de 24h, crie o modelo na Meta (categoria Marketing), aguarde a aprovação e informe abaixo exatamente o nome aprovado. Os parâmetros {{1}}, {{2}}… da Meta seguem a ordem da lista de variáveis abaixo.</div>
      <div class="grid2"><div class="field"><label>Nome do modelo aprovado na Meta</label><input name="wa_template_name" value="${esc(t.wa_template_name)}" placeholder="ex.: apresentacao_demo"></div>
      <div class="field"><label>Idioma</label><input name="wa_language" value="${esc(t.wa_language)}"></div>
      <div class="field"><label>Parâmetros em ordem</label><input name="wa_params" value="${esc(t.wa_params)}" placeholder="nome,segmento,cidade,link_demo"></div></div>
      <div class="row"><button class="btn primary" type="submit">Salvar</button><button class="btn" type="button" data-act="preview-tpl">Pré-visualizar</button></div><div id="tpl-preview" class="mt"></div></form></div>`);
  },
  'ins-tvar'(el) { const t = $('#tpl-body'); t.setRangeText(`{{${el.dataset.v}}}`, t.selectionStart, t.selectionEnd, 'end'); t.focus(); },
  async 'preview-tpl'() {
    const r = await api('POST', '/api/templates/preview', { body: $('#tpl-body').value });
    $('#tpl-preview').innerHTML = `<div class="card small">${esc(r.text)}</div>${r.missing.length ? `<div class="notice warn small">Variáveis sem valor: ${r.missing.map(esc).join(', ')} (configure em Configurações)</div>` : ''}${r.unknown.length ? `<div class="notice bad small">Variáveis desconhecidas: ${r.unknown.map(esc).join(', ')}</div>` : ''}`;
  },
  async 'del-template'(el) { if (!confirm('Excluir este modelo?')) return; await api('DELETE', `/api/templates/${el.dataset.id}`); render(); },
  'open-conv'(el) { state.convPhone = el.dataset.phone; render(); },
  async unsuppress(el) {
    const reason = prompt('Justificativa para remover este número da lista de supressão (mín. 10 caracteres).\nAtenção: isso NÃO restaura o consentimento anterior.');
    if (!reason) return;
    await api('DELETE', `/api/suppression/${el.dataset.phone}`, { reason }); toast('Removido'); render();
  },
};

/* ---------- formulários ---------- */
const forms = {
  async login(f) {
    const r = await api('POST', '/api/auth/login', form(f)); state.user = r.user; await loadShared(); render();
  },
  async setup(f) {
    const r = await api('POST', '/api/auth/setup', form(f)); state.user = r.user; state.setupRequired = false; await loadShared(); render();
  },
  async 'new-restaurant'(f) { await api('POST', '/api/restaurants', form(f)); closeModal(); toast('Cadastrado'); render(); },
  async restaurant(f) { await api('PATCH', `/api/restaurants/${f.dataset.id}`, form(f)); toast('Salvo'); await refreshDetail('data'); },
  async classify(f) { await api('POST', `/api/restaurants/${f.dataset.id}/classify`, form(f)); toast('Classificação atualizada'); await refreshDetail(); },
  async consent(f) {
    const b = form(f); b.action = f.dataset.action;
    if (b.consent_at) b.consent_at = new Date(b.consent_at).toISOString(); else delete b.consent_at;
    if (b.action === 'revoke' && !confirm('Cancelar a autorização e incluir o número na lista de supressão?')) return;
    await api('POST', `/api/restaurants/${f.dataset.id}/consent`, b); toast('Registrado'); await refreshDetail('consent');
  },
  async draft(f) {
    const b = form(f); const body = b.template_id ? { template_id: Number(b.template_id) } : { body: b.body };
    await api('POST', `/api/restaurants/${f.dataset.id}/messages`, body); toast('Rascunho criado — revise e aprove'); await refreshDetail('messages');
  },
  async 'edit-draft'(f) { await api('PATCH', `/api/messages/${f.dataset.id}`, form(f)); toast('Salvo (precisa ser aprovada novamente)'); await refreshDetail('messages'); },
  async interaction(f) { await api('POST', `/api/restaurants/${f.dataset.id}/interactions`, form(f)); toast('Adicionado'); await refreshDetail('history'); },
  async import(f) {
    const file = f.file.files[0];
    if (!file) return;
    const csv = await file.text();
    const r = await api('POST', '/api/restaurants/import', { csv });
    $('#import-result').innerHTML = `<div class="notice ok">${r.inserted} importados · ${r.duplicates} duplicados ignorados · ${r.errors.length} com erro (de ${r.total}).</div>${r.errors.length ? `<ul class="small">${r.errors.slice(0, 50).map((e) => `<li>Linha ${e.line}: ${esc(e.message)}</li>`).join('')}</ul>` : ''}`;
  },
  async discovery(f) {
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Pesquisando…';
    try {
      const r = await api('POST', '/api/discovery/run', form(f));
      toast(`${r.found} encontrados · ${r.inserted} novos · ${r.duplicates} duplicados`);
    } finally { render(); }
  },
  async template(f) {
    const b = form(f); const id = f.dataset.id;
    if (id) await api('PUT', `/api/templates/${id}`, b); else await api('POST', '/api/templates', b);
    closeModal(); toast('Modelo salvo'); render();
  },
  async reply(f) { await api('POST', `/api/conversations/${encodeURIComponent(f.dataset.phone)}/reply`, form(f)); render(); },
  async simulate(f) { const b = form(f); await api('POST', '/api/whatsapp/simulate-inbound', b); toast('Mensagem simulada registrada'); state.convPhone = null; render(); },
  async settings(f) { state.settings = await api('PUT', '/api/settings', form(f)); toast('Links salvos'); },
  async 'consent-text'(f) { await api('POST', '/api/consent-texts', form(f)); toast('Versão adicionada'); render(); },
  async suppress(f) { await api('POST', '/api/suppression', form(f)); toast('Número suprimido'); render(); },
  async user(f) { await api('POST', '/api/users', form(f)); toast('Usuário criado'); render(); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  if (el.tagName === 'A') return;
  Promise.resolve(fn(el, e)).catch(fail);
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  const fn = forms[f.dataset.form];
  if (fn) Promise.resolve(fn(f)).catch(fail);
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.filter !== undefined) {
    state.filters[t.dataset.filter] = t.value;
    if (t.dataset.filter === 'state') state.filters.city = '';
    state.rq.page = 1; render();
  } else if (t.dataset.rq !== undefined && t.tagName === 'SELECT') {
    state.rq[t.dataset.rq] = t.value; state.rq.page = 1; render();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset?.rq === 'q') { state.rq.q = e.target.value; state.rq.page = 1; render(); }
  if (e.key === 'Escape') closeModal();
});

boot();
