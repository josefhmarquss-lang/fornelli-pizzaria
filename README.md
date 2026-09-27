# Fornelli Pizzaria — Sistema de Pedidos Online

Sistema de pedidos online exclusivo da **Fornelli Pizzaria** (R. Dr. Oswaldo Cruz, 739 — Chã de
Bebedouro, Maceió/AL). Next.js 14 (App Router) + TypeScript + Tailwind CSS no frontend, Supabase
(Postgres + Auth + Realtime + Storage) no backend, e Mercado Pago para pagamentos reais (Pix e
cartão), recebidos diretamente na conta da própria pizzaria.

> ⚠️ **Como este projeto foi gerado**: o código foi escrito por completo neste ambiente, mas o
> sandbox usado não tinha acesso liberado ao registro do npm (`registry.npmjs.org` retornou
> `403 host_not_allowed` por política de rede do ambiente), então **não foi possível rodar
> `npm install`, `npm run build` nem testes automatizados aqui**. O código foi revisado
> manualmente, mas você deve rodar `npm install` e testar localmente antes de ir para produção
> (veja a seção "Testes realizados" no fim deste documento — ela é honesta sobre o que foi e não
> foi verificado em execução real).

---

## 1. Estrutura do projeto

```
fornelli-pizzaria/
├── src/
│   ├── app/                     # Rotas (App Router)
│   │   ├── page.tsx              # Cardápio público (home)
│   │   ├── pedido/[trackingId]/  # Acompanhamento de pedido (link seguro)
│   │   ├── admin/                # Painel administrativo (protegido)
│   │   │   ├── login/
│   │   │   └── (dashboard)/      # Dashboard, Pedidos, Cardápio, Cupons, Configurações
│   │   └── api/
│   │       ├── orders/           # Criação de pedidos (validação e preços no servidor)
│   │       ├── coupons/validate/ # Prévia de cupom no carrinho
│   │       └── payments/mercadopago/webhook/  # Confirmação real de pagamento
│   ├── components/               # Componentes de UI (storefront, admin, ui)
│   ├── lib/                      # Supabase clients, regras de preço, Mercado Pago, etc.
│   ├── store/                    # Estado do carrinho (zustand + localStorage)
│   └── middleware.ts             # Protege /admin no nível de servidor
├── supabase/
│   ├── migrations/                # Schema completo + RLS + funções (rode em ordem)
│   └── seed.sql                   # Dados de EXEMPLO, claramente marcados "[DEMO]"
├── scripts/
│   ├── create-admin.ts            # Cria o primeiro administrador com segurança
│   └── seed.ts                    # Lembrete de como aplicar o seed
└── .env.example
```

---

## 2. Instalar e rodar localmente

Pré-requisitos: Node.js 18+ e uma conta gratuita no [Supabase](https://supabase.com).

```bash
npm install
cp .env.example .env.local
# preencha .env.local com os valores do seu projeto Supabase (passo 3)
npm run dev
```

Acesse `http://localhost:3000` (cardápio) e `http://localhost:3000/admin/login` (painel).

---

## 3. Configurar o Supabase

1. Crie um projeto em [supabase.com](https://supabase.com/dashboard).
2. Em **Project Settings → API**, copie:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (⚠️ secreta — nunca vai para o frontend)
3. Abra o **SQL Editor** do Supabase e rode, **nesta ordem**, o conteúdo de cada arquivo:
   1. `supabase/migrations/0001_init.sql` (tabelas)
   2. `supabase/migrations/0002_rls.sql` (segurança / Row Level Security)
   3. `supabase/migrations/0003_functions.sql` (função auxiliar de cupons)
   4. **(opcional, recomendado para testar)** `supabase/seed.sql` — ou rode `npm run seed`
      depois de configurar o `.env.local`, que insere os mesmos dados de exemplo via código.
4. Em **Database → Replication**, confirme que `orders` e `order_items` estão na publicação
   `supabase_realtime` (a migration 0002 já tenta habilitar isso automaticamente).
5. Se for usar upload de imagens pelo painel no futuro, crie um bucket público chamado
   `products` em **Storage** (o campo "URL da imagem" do cardápio aceita qualquer URL pública,
   então por enquanto você pode hospedar as fotos onde preferir e apenas colar o link).

### Criar o primeiro administrador

Nunca existe uma senha fixa no código nem um botão de "entrar como admin" sem autenticação.
O primeiro administrador é criado por um script que fala diretamente com o Supabase Auth:

```bash
npm run create-admin -- --email="dono@fornellipizzaria.com.br" --password="SenhaForte123!" --name="Nome do dono"
```

Depois disso, faça login normalmente em `/admin/login`. Para adicionar mais administradores,
rode o script de novo com outro e-mail (o dono da pizzaria deve controlar quem recebe acesso).

---

## 4. Configurar o Mercado Pago (pagamentos reais)

Os valores caem **diretamente na conta Mercado Pago da Fornelli** — este sistema não cria
nenhuma carteira intermediária e o desenvolvedor não tem acesso ao dinheiro.

1. A pizzaria cria (ou já tem) uma conta em [mercadopago.com.br](https://www.mercadopago.com.br).
2. Em **mercadopago.com.br/developers/panel**, crie uma aplicação e gere:
   - Um **Access Token** (comece com o de **teste** para validar o fluxo, depois troque pelo de
     **produção**) → `MERCADOPAGO_ACCESS_TOKEN`.
   - Configure a **assinatura de webhooks** (Webhooks → Configurar notificações) apontando para:
     `https://SEU-DOMINIO/api/payments/mercadopago/webhook`
     e copie a **chave secreta** gerada → `MERCADOPAGO_WEBHOOK_SECRET`.
3. Em **Configurações → Formas de pagamento** (dentro do painel administrativo do sistema, não do
   Mercado Pago), habilite Pix e/ou Cartão de crédito.
4. Faça um pedido de teste com as credenciais de **teste** do Mercado Pago antes de trocar para
   produção. Sem essas credenciais configuradas, o sistema **nunca finge que o pagamento foi
   aprovado** — ele avisa claramente ao cliente que aquela forma de pagamento está indisponível
   no momento.

Importante sobre a confirmação de pagamento: o sistema nunca aprova um pedido só porque o
cliente voltou para a tela de sucesso. A aprovação só acontece quando o webhook recebe uma
notificação **com assinatura válida** e o servidor **confirma o status diretamente na API do
Mercado Pago** (nunca confiando no corpo da notificação sozinho).

---

## 5. Publicar em um domínio próprio

O jeito mais simples é a [Vercel](https://vercel.com) (criadora do Next.js):

1. Suba este código para um repositório Git (GitHub/GitLab/Bitbucket).
2. Em vercel.com, "Add New Project" → importe o repositório.
3. Em **Environment Variables**, cadastre todas as variáveis do `.env.example` com os valores
   reais (as mesmas do `.env.local`, exceto que `NEXT_PUBLIC_SITE_URL` deve ser o domínio final).
4. Deploy. Depois, em **Settings → Domains**, aponte o domínio da Fornelli (ex.:
   `fornellipizzaria.com.br`) seguindo as instruções de DNS que a Vercel mostrar.
5. Atualize a URL de notificação do webhook no painel do Mercado Pago para o domínio final.

---

## 6. Decisões técnicas tomadas (documentadas conforme pedido)

- **Bordas e adicionais são globais** (não por produto individual) para manter o cadastro
  simples — qualquer pizza pode usar qualquer borda/adicional cadastrado. Se a Fornelli precisar
  de bordas exclusivas por sabor/tamanho no futuro, isso exige uma tabela de vínculo adicional
  (semelhante à de sabores por produto).
- **Preço do meio a meio**: regra configurável em Configurações (maior preço / média / soma),
  aplicada como acréscimo sobre o preço do tamanho escolhido.
- **Acompanhamento de pedido**: usa um token UUID não sequencial na URL (não o número visível do
  pedido), e a consulta acontece só pelo servidor com a service role — não existe policy pública
  de leitura em `orders`, então não dá para "adivinhar" pedidos trocando um ID na URL.
- **Atualização da página de acompanhamento do cliente**: por polling leve (a cada 8s), não por
  Supabase Realtime — isso evita ter que criar uma policy pública de leitura em `orders` (o que
  abriria a tabela para qualquer pessoa listar pedidos). O painel administrativo, que é
  autenticado, usa Realtime de verdade.
- **Pagamento com cartão** usa o Checkout Pro do Mercado Pago (redirecionamento) em vez de
  capturar os dados do cartão diretamente — assim nenhum número de cartão passa pelos servidores
  da Fornelli em momento algum.

---

## 7. O que está pronto vs. o que depende de credenciais externas

### ✅ Pronto e funcional (assumindo as migrations aplicadas)
- Cardápio público dinâmico (categorias, produtos, tamanhos, sabores, meio a meio, bordas,
  adicionais, ingredientes removíveis, destaque, disponibilidade).
- Carrinho persistente com edição de itens.
- Cálculo de preços **sempre recalculado no servidor** antes de gravar qualquer pedido.
- Cupons com validação real (mínimo, validade, limite de usos).
- Taxa de entrega por bairro, pedido mínimo, frete grátis configurável.
- Criação de pedidos com snapshot imutável de preços/itens.
- Painel administrativo com autenticação, dashboard com KPIs, gestão de pedidos em tempo real
  (Supabase Realtime), impressão de pedido para a cozinha, CRUD de cardápio/categorias/cupons,
  configurações da loja (horários, status, formas de pagamento, bairros).
- Página pública de acompanhamento do pedido com histórico de status.
- Link do WhatsApp com resumo do pedido (não envia mensagem sozinho — só abre o WhatsApp com o
  texto pronto, como exigido).
- RLS (Row Level Security) em todas as tabelas.

### ⏳ Depende de você configurar (credenciais externas)
- **Pix e cartão de crédito online**: precisam do `MERCADOPAGO_ACCESS_TOKEN` e
  `MERCADOPAGO_WEBHOOK_SECRET` reais da conta da Fornelli (seção 4). Sem isso, o sistema informa
  claramente que o método está indisponível — nunca finge sucesso.
- **Domínio próprio e HTTPS**: depende da publicação (seção 5).
- **Confirmação automática via WhatsApp Business API**: não foi implementada (o projeto pede
  para deixar claro o que é só link vs. o que exige integração comercial adicional — este
  sistema só implementa o link `wa.me`, que não exige credenciais).
- **Upload de imagens direto pelo painel (Supabase Storage)**: o schema e o campo já existem
  (`image_url`), mas a interface atual pede uma URL colada em vez de um botão de upload de
  arquivo — é uma extensão simples de adicionar depois, usando o bucket `products` sugerido no
  passo 3.

---

## 8. Testes realizados (seja honesto sobre o que foi e não foi verificado)

Por causa da restrição de rede do ambiente onde este projeto foi gerado (sem acesso ao registro
do npm), **não foi possível instalar dependências nem rodar `next build`, `next dev` ou qualquer
teste automatizado dentro deste ambiente**. O que foi feito:

- Revisão manual linha a linha de toda a lógica de precificação, criação de pedidos e webhook de
  pagamento (os pontos mais sensíveis do sistema).
- Conferência cruzada dos tipos TypeScript compartilhados entre frontend/backend
  (`src/lib/types.ts`) contra o schema SQL.
- Revisão das políticas de RLS coluna a coluna contra os requisitos de segurança do projeto.

**Antes de operar comercialmente, rode você mesmo** (com `npm install` funcionando no seu
ambiente):
```bash
npm run typecheck   # confere erros de TypeScript
npm run lint        # confere problemas de lint
npm run build       # confere se o projeto compila para produção
npm run dev          # testa o fluxo completo manualmente:
                      #   cadastro/login do admin, CRUD de produtos, carrinho,
                      #   criação de pedido, recebimento em tempo real no painel,
                      #   Pix/cartão em modo de teste do Mercado Pago, acompanhamento do pedido
```

Nenhum teste foi inventado ou reportado como "passou" sem ter sido realmente executado.
