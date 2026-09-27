import 'server-only';
import { MercadoPagoConfig, Payment, Preference } from 'mercadopago';
import crypto from 'node:crypto';

/**
 * Integração com o Mercado Pago — SOMENTE servidor.
 *
 * IMPORTANTE (segurança/negócio):
 *  - O access token usado aqui é o da PRÓPRIA conta Mercado Pago da Fornelli
 *    Pizzaria (variável MERCADOPAGO_ACCESS_TOKEN no .env do servidor). Os
 *    valores caem diretamente na conta bancária cadastrada nessa conta —
 *    este sistema não cria nenhuma carteira intermediária e o desenvolvedor
 *    nunca tem acesso ao dinheiro.
 *  - Pix é criado via API de Pagamentos (Payment), que devolve o QR Code
 *    dinâmico (imagem base64) e o "Pix copia e cola" (campo qr_code).
 *  - Cartão de crédito usa o Checkout Pro (Preference) — o formulário de
 *    cartão fica hospedado pelo próprio Mercado Pago, então este sistema
 *    nunca recebe nem armazena número de cartão, validade ou CVV.
 *  - A confirmação de pagamento NUNCA deve ser considerada definitiva pelo
 *    simples retorno do cliente à página de sucesso. A fonte de verdade é
 *    sempre uma consulta ao endpoint de pagamentos do Mercado Pago (feita
 *    aqui, em getPayment) disparada a partir de um webhook validado.
 */

function getAccessToken(): string {
  const token = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!token) {
    throw new Error(
      'MERCADOPAGO_ACCESS_TOKEN não configurado. A pizzaria precisa gerar suas ' +
        'próprias credenciais em https://www.mercadopago.com.br/developers/panel ' +
        'e configurá-las no ambiente do servidor antes de aceitar pagamentos reais.'
    );
  }
  return token;
}

function getClient(): MercadoPagoConfig {
  return new MercadoPagoConfig({ accessToken: getAccessToken(), options: { timeout: 8000 } });
}

export interface CreatePixPaymentParams {
  orderId: string;
  amountCents: number;
  payerEmail: string;
  payerFirstName: string;
  description: string;
  notificationUrl: string;
}

export interface PixPaymentResult {
  providerPaymentId: string;
  status: string;
  qrCode: string | null; // "copia e cola"
  qrCodeBase64: string | null; // imagem do QR Code dinâmico
  ticketUrl: string | null;
}

/**
 * Cria uma cobrança Pix real via API do Mercado Pago.
 * Usa orderId como "external_reference" e uma chave de idempotência baseada
 * nele, para que reenvios acidentais da mesma requisição não dupliquem a cobrança.
 */
export async function createPixPayment(params: CreatePixPaymentParams): Promise<PixPaymentResult> {
  const client = getClient();
  const payment = new Payment(client);

  const result = await payment.create({
    body: {
      transaction_amount: Math.round(params.amountCents) / 100,
      description: params.description,
      payment_method_id: 'pix',
      external_reference: params.orderId,
      notification_url: params.notificationUrl,
      payer: {
        email: params.payerEmail,
        first_name: params.payerFirstName,
      },
    },
    requestOptions: {
      idempotencyKey: `order-${params.orderId}-pix`,
    },
  });

  return {
    providerPaymentId: String(result.id),
    status: result.status ?? 'pending',
    qrCode: result.point_of_interaction?.transaction_data?.qr_code ?? null,
    qrCodeBase64: result.point_of_interaction?.transaction_data?.qr_code_base64 ?? null,
    ticketUrl: result.point_of_interaction?.transaction_data?.ticket_url ?? null,
  };
}

export interface CreateCardPreferenceParams {
  orderId: string;
  amountCents: number;
  description: string;
  notificationUrl: string;
  successUrl: string;
  failureUrl: string;
  pendingUrl: string;
}

/**
 * Cria uma preferência de Checkout Pro para pagamento com cartão de crédito.
 * O cliente é redirecionado para o ambiente seguro do Mercado Pago; nenhum
 * dado de cartão passa pelos servidores da Fornelli.
 */
export async function createCardPreference(params: CreateCardPreferenceParams): Promise<{
  preferenceId: string;
  initPoint: string;
}> {
  const client = getClient();
  const preference = new Preference(client);

  const result = await preference.create({
    body: {
      items: [
        {
          id: params.orderId,
          title: params.description,
          quantity: 1,
          unit_price: Math.round(params.amountCents) / 100,
          currency_id: 'BRL',
        },
      ],
      external_reference: params.orderId,
      notification_url: params.notificationUrl,
      back_urls: {
        success: params.successUrl,
        failure: params.failureUrl,
        pending: params.pendingUrl,
      },
      auto_return: 'approved',
      payment_methods: {
        excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }],
      },
    },
    requestOptions: {
      idempotencyKey: `order-${params.orderId}-card`,
    },
  });

  if (!result.id || !result.init_point) {
    throw new Error('Mercado Pago não retornou uma preferência válida.');
  }

  return { preferenceId: result.id, initPoint: result.init_point };
}

export interface MercadoPagoPaymentSnapshot {
  id: string;
  status: string; // pending | approved | authorized | in_process | rejected | cancelled | refunded | charged_back
  externalReference: string | null;
  transactionAmountCents: number;
}

/**
 * Busca o estado ATUAL de um pagamento diretamente no Mercado Pago. Esta é a
 * única fonte confiável de confirmação — nunca confie apenas no corpo do
 * webhook ou no retorno do navegador do cliente.
 */
export async function getPayment(paymentId: string): Promise<MercadoPagoPaymentSnapshot> {
  const client = getClient();
  const payment = new Payment(client);
  const result = await payment.get({ id: paymentId });

  return {
    id: String(result.id),
    status: result.status ?? 'pending',
    externalReference: result.external_reference ?? null,
    transactionAmountCents: Math.round((result.transaction_amount ?? 0) * 100),
  };
}

/**
 * Valida a assinatura do webhook do Mercado Pago (header "x-signature"),
 * conforme documentado em:
 * https://www.mercadopago.com.br/developers/pt/docs/checkout-pro/additional-content/your-integrations/notifications/webhooks
 *
 * Formato do header: "ts=<timestamp>,v1=<hash>"
 * Manifesto assinado: "id:<data.id>;request-id:<x-request-id>;ts:<ts>;"
 */
export function verifyMercadoPagoSignature(params: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string;
  webhookSecret: string;
}): boolean {
  if (!params.xSignature || !params.xRequestId || !params.webhookSecret) return false;

  const parts = Object.fromEntries(
    params.xSignature.split(',').map((kv) => {
      const [k, v] = kv.split('=');
      return [k?.trim(), v?.trim()];
    })
  );
  const ts = parts.ts;
  const hash = parts.v1;
  if (!ts || !hash) return false;

  const manifest = `id:${params.dataId};request-id:${params.xRequestId};ts:${ts};`;
  const computed = crypto.createHmac('sha256', params.webhookSecret).update(manifest).digest('hex');

  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
