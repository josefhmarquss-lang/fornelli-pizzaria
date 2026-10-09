# Prospector AI — Seu Cardápio Online

Sistema para encontrar restaurantes que possam se interessar por cardápio digital, qualificar as oportunidades, registrar consentimento e conduzir a prospecção — com WhatsApp **oficial** (Cloud API) e proteções de privacidade (LGPD) embutidas.

**Custo: R$ 0.** Sem dependências externas: Node.js + SQLite embutido + JavaScript puro. Não precisa de `npm install`.

---

## 1. Como executar (computador próprio)

Requisito: **Node.js 22.5 ou superior** (baixe em nodejs.org, versão LTS recente). Confira com `node -v`.

```bash
cd prospector-ai
cp .env.example .env      # (Windows: copy .env.example .env)  — pode deixar como está para começar
npm start
```

Abra **http://localhost:3000**. No primeiro acesso você cria a conta de administrador (senha com no mínimo 10 caracteres). O banco é o arquivo `data/prospector.db` (faça backup dele).

Rodar os testes: `npm test`.

> Por padrão o servidor escuta só em `127.0.0.1` (apenas o seu computador). O WhatsApp em modo **teste** não envia nada de verdade.

---

## 2. O que o sistema faz

| Área | Funcionalidade |
|---|---|
| **Painel** | 8 indicadores calculados do banco (nada fictício), filtros por estado, cidade, segmento e situação. Envios de teste são contados à parte e **não** entram em "Mensagens enviadas". |
| **Restaurantes** | Cadastro completo, busca, edição, exclusão, histórico de interações, importação/exportação CSV, **sem duplicados** (por nome+cidade+estado, por telefone — inclusive com/sem o 9º dígito — e por referência da fonte). |
| **Classificação** | "Possível oportunidade", "Cardápio encontrado" ou "Necessita de revisão", sempre com justificativa. Nunca afirma que o restaurante *não tem* cardápio; pode ser corrigida manualmente. |
| **Descoberta** | Pesquisa por cidade/estado/segmento no **OpenStreetMap** (gratuito, sem chave), registrando fonte e data. Só grava o que a fonte retorna. |
| **IA** | Resumo, necessidade, justificativa, mensagem personalizada e próxima ação — por **regras gratuitas** usando só os dados do cadastro. Opcionalmente refina com a API da Anthropic (`ANTHROPIC_API_KEY`, pago por uso). |
| **Mensagens** | Modelos com variáveis (`{{nome}}`, `{{cidade}}`, `{{segmento}}`, `{{link_demo}}`, `{{link_video}}`, `{{link_vendas}}`), rascunho → **revisão → aprovação → envio**. Editar uma mensagem aprovada remove a aprovação. |
| **Consentimento** | Quatro estados distintos: telefone público → demonstrou interesse → **autorizou** → cancelou. Autorização exige origem, evidência, versão do texto aceito e data. Telefone público **nunca** habilita envio. |
| **Supressão** | Lista de "não contatar". Mensagem recebida com PARAR/SAIR/STOP etc. suprime o número automaticamente, cancela rascunhos pendentes e bloqueia novos envios. Só administrador remove (com justificativa) e isso **não** restaura o consentimento. |
| **WhatsApp** | Cloud API oficial: envio (modelo aprovado ou texto na janela de 24h), webhook de mensagens e status (enviada/entregue/lida/falha), conversas no painel, limite de frequência e bloqueio de duplicadas. Modo teste não envia nada. |
| **Segurança** | Login com senha em scrypt, sessão em cookie HttpOnly/SameSite=Strict, proteção CSRF, limite de tentativas de login, perfis admin/operador, CSP restritiva, validação de dados, assinatura HMAC no webhook, segredos só no servidor. |

### Regras que o sistema impõe antes de **qualquer** envio comercial
1. Número válido e **fora** da lista de supressão.
2. Restaurante não marcado como "não contatar".
3. Consentimento completo registrado (data, origem, evidência, versão do texto).
4. Mensagem **revisada e aprovada**.
5. Sem mensagem idêntica ao mesmo número nos últimos 30 dias (`DUPLICATE_WINDOW_DAYS`).
6. No máximo 1 mensagem comercial a cada 7 dias por contato (`FREQ_LIMIT_COUNT` / `FREQ_LIMIT_DAYS`).
7. Em modo live: credenciais configuradas e, fora da janela de 24h, um **modelo aprovado pela Meta**.

---

## 3. O que depende de você configurar

### 3.1 WhatsApp Business Platform (envio real)
Nada disso é gratuito/instantâneo; é exigência da Meta:
1. Conta no **Meta Business** (business.facebook.com) e, em geral, **verificação do negócio**.
2. Em developers.facebook.com: criar um app do tipo *Business* e adicionar o produto **WhatsApp**.
3. Registrar um **número de telefone** para a API (não pode estar em uso no app WhatsApp comum) e anotar o **Phone Number ID**.
4. Criar um **token de acesso permanente** (usuário do sistema) com permissão `whatsapp_business_messaging`.
5. Criar e submeter um **modelo de mensagem** (categoria *Marketing*) e esperar a aprovação. Mensagens de marketing são **cobradas por mensagem** — confira a tabela de preços atual da Meta.
6. Preencher no `.env`: `WHATSAPP_MODE=live`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN` (texto inventado por você), `WHATSAPP_APP_SECRET` (segredo do app) e confira `WHATSAPP_API_VERSION` na documentação da Meta.
7. Configurar o **webhook** no painel da Meta: URL `https://SEU-DOMINIO/webhook/whatsapp`, mesmo verify token, assinar o campo `messages`. O webhook exige **HTTPS público** (veja a seção 4).
8. No painel, em **Modelos de mensagem**, informe o **nome exato do modelo aprovado** e a ordem dos parâmetros.

> A Meta exige que o contato tenha dado **opt-in** para mensagens de marketing, e a LGPD exige base legal e canal de descadastro. Por isso o sistema só envia a quem tem consentimento registrado. Não use o sistema para disparo em massa a números "achados na internet".

### 3.2 Fonte de restaurantes
O **OpenStreetMap** funciona sem chave. Muitos estabelecimentos não têm site/telefone no mapa e a cobertura varia por cidade — por isso o sistema também aceita **importação CSV** (colunas: `nome;segmento;cidade;estado;site;link_cardapio;telefone;fonte;data_coleta`). Defina `CONTACT_EMAIL` no `.env` (vai no User-Agent, conforme a política do OSM). O **Google Places não foi usado de propósito**: os termos do Google restringem guardar telefone/site em banco próprio.

### 3.3 IA externa (opcional)
Sem configurar nada, a análise usa regras gratuitas. Para refinar textos: `ANTHROPIC_API_KEY` (console.anthropic.com, cobrança por uso) e `AI_MODEL`. O texto sempre passa pela sua aprovação.

### 3.4 Links comerciais
Em **Configurações**: link da demonstração (já preenchido com `https://seucardapioonline.com/brasa-e-massa`), do vídeo e da página de vendas. Vídeos são enviados **como link**, não como anexo.

---

## 4. Como colocar no ar (caminho mais simples)

- **Para usar sozinho, sem custo:** rode no seu computador (`npm start`). Para testar o webhook da Meta, exponha a porta com um túnel gratuito (ex.: *Cloudflare Tunnel* ou *ngrok*) e use a URL HTTPS gerada.
- **Para ficar sempre ligado:** um servidor pequeno (VPS) ou plataforma que ofereça **disco persistente** (o SQLite é um arquivo). Muitos planos gratuitos apagam o disco a cada reinício — confira antes. No servidor: instale Node 22+, copie a pasta, crie o `.env` com `HOST=0.0.0.0`, `COOKIE_SECURE=true`, coloque um proxy HTTPS na frente (Caddy/Nginx), e rode com `pm2` ou `systemd`. Faça backup diário de `data/prospector.db`.

---

## 5. Estrutura

```
server/   config, db (SQLite), auth, repo (regras de dados), classify, ai, discovery,
          messaging (rascunhos, bloqueios, webhook), whatsapp (API oficial), app (rotas HTTP)
public/   interface (index.html, app.js, style.css) — sem build
tests/    unit.test.js, api.test.js (npm test) e ui_smoke.py (navegador, opcional)
data/     banco de dados (não versionar)
```

## 6. Limitações conhecidas
- A integração real com a Graph API e com a Overpass/Anthropic foi testada com **respostas simuladas** (formato conforme a documentação); ainda não foi exercitada contra os serviços reais, que exigem credenciais/rede.
- Mídias recebidas no WhatsApp não são baixadas (só registra o tipo).
- Resposta automática de confirmação ao PARAR não é enviada (o número é suprimido e a conversa mostra o pedido).
- Sem recuperação de senha por e-mail: um administrador pode criar novo usuário.

---

## 7. Publicar no Railway (passo a passo)

O repositório já traz o `railway.json`. No Railway o servidor detecta sozinho o ambiente: escuta em `0.0.0.0`, usa cookie seguro (HTTPS) e grava o banco no **volume persistente**.

1. Em railway.com: **New Project → Deploy from GitHub repo** e escolha este repositório, **branch `prospector-ai`** (em *Settings → Source → Branch*; a `main` tem outro site).
2. No serviço: **Settings → Volumes → + New Volume**, ponto de montagem `/data`. **Sem o volume o banco é apagado a cada novo deploy.**
3. **Variables:** `WHATSAPP_MODE=test` (mantenha assim até configurar a Meta). Os demais valores do `.env.example` são opcionais.
4. **Settings → Networking → Generate Domain** para obter a URL pública (HTTPS).
5. Abra a URL e **crie o administrador imediatamente** (o primeiro acesso cria a conta; deixe isso pronto antes de divulgar o endereço).
6. Para o WhatsApp real: preencha as variáveis `WHATSAPP_*` (seção 3.1) e use `https://SUA-URL/webhook/whatsapp` como callback na Meta.

Mantenha **1 réplica** (SQLite é um arquivo) e faça backup periódico do arquivo `prospector.db` (ex.: exportando o CSV pelo painel).
