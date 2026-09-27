'use client';

import { useMemo, useState } from 'react';
import { useCartStore } from '@/store/cart';
import { formatCentsToBRL } from '@/lib/pricing';
import type { DeliveryZone, PaymentMethod, StoreSettings } from '@/lib/types';
import { TrashIcon, XIcon, WhatsAppIcon } from '@/components/ui/Icons';
import { buildWhatsAppLink, generateOrderWhatsAppMessage, onlyDigits } from '@/lib/utils';

type View = 'cart' | 'checkout' | 'confirmation';

interface OrderApiResponse {
  order: {
    id: string;
    displayNumber: number;
    trackingToken: string;
    totalCents: number;
  };
  payment: {
    method: PaymentMethod;
    pix?: { qrCode: string | null; qrCodeBase64: string | null; ticketUrl: string | null };
    redirectUrl?: string;
  };
}

const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix (QR Code / copia e cola)',
  credit_card: 'Cartão de crédito online',
  cash_on_delivery: 'Dinheiro na entrega/retirada',
  card_on_delivery: 'Cartão na entrega/retirada',
};

export default function CartDrawer({
  open,
  onClose,
  settings,
  deliveryZones,
  onEditItem,
}: {
  open: boolean;
  onClose: () => void;
  settings: StoreSettings;
  deliveryZones: DeliveryZone[];
  onEditItem: (cartItemId: string) => void;
}) {
  const { items, updateQuantity, removeItem, clear, couponCode, setCoupon } = useCartStore();
  const subtotalCents = items.reduce((acc, i) => acc + i.totalPriceCentsPreview, 0);

  const [view, setView] = useState<View>('cart');
  const [fulfillmentType, setFulfillmentType] = useState<'delivery' | 'pickup'>('delivery');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [zip, setZip] = useState('');
  const [street, setStreet] = useState('');
  const [number, setNumber] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [complement, setComplement] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [couponInput, setCouponInput] = useState(couponCode ?? '');
  const [couponFeedback, setCouponFeedback] = useState<string | null>(null);
  const [appliedDiscountCents, setAppliedDiscountCents] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<OrderApiResponse | null>(null);

  const availablePaymentMethods = (Object.keys(PAYMENT_LABELS) as PaymentMethod[]).filter(
    (m) => settings.payment_methods?.[m]
  );

  const deliveryFeeCents = useMemo(() => {
    if (fulfillmentType !== 'delivery') return 0;
    const zone = deliveryZones.find(
      (z) => z.neighborhood.toLowerCase() === neighborhood.trim().toLowerCase()
    );
    return zone?.fee_cents ?? 0;
  }, [fulfillmentType, neighborhood, deliveryZones]);

  const freeDelivery =
    settings.free_delivery_min_cents != null && subtotalCents >= settings.free_delivery_min_cents;

  const totalCents = Math.max(
    0,
    subtotalCents + (freeDelivery ? 0 : deliveryFeeCents) - appliedDiscountCents
  );

  const belowMinimum = settings.min_order_cents > 0 && subtotalCents < settings.min_order_cents;

  async function handleValidateCoupon() {
    if (!couponInput.trim()) return;
    setCouponFeedback('Validando...');
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponInput.trim(), subtotalCents }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCouponFeedback(data.error ?? 'Cupom inválido.');
        setAppliedDiscountCents(0);
        setCoupon(null);
        return;
      }
      setAppliedDiscountCents(data.discountCents);
      setCoupon(couponInput.trim().toUpperCase());
      setCouponFeedback(`Cupom aplicado: -${formatCentsToBRL(data.discountCents)}`);
    } catch {
      setCouponFeedback('Não foi possível validar o cupom agora.');
    }
  }

  async function handleSubmitOrder() {
    setErrorMsg(null);
    if (!customerName.trim() || !customerPhone.trim()) {
      setErrorMsg('Informe seu nome e telefone.');
      return;
    }
    if (fulfillmentType === 'delivery' && (!street.trim() || !number.trim() || !neighborhood.trim())) {
      setErrorMsg('Preencha o endereço de entrega completo.');
      return;
    }
    if (!paymentMethod) {
      setErrorMsg('Escolha uma forma de pagamento.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          customerPhone: onlyDigits(customerPhone),
          fulfillmentType,
          address:
            fulfillmentType === 'delivery'
              ? {
                  zip: onlyDigits(zip),
                  street,
                  number,
                  neighborhood,
                  complement,
                  reference,
                }
              : null,
          notes,
          couponCode: couponCode ?? null,
          paymentMethod,
          items: items.map((it) => ({
            cartItemId: it.cartItemId,
            productId: it.productId,
            sizeId: it.sizeId,
            flavorIds: it.flavors.map((f) => f.flavorId),
            crustId: it.crustId,
            extraIds: it.extras.map((e) => e.extraId),
            removedIngredients: it.removedIngredients,
            notes: it.notes,
            quantity: it.quantity,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Não foi possível concluir o pedido. Tente novamente.');
        setSubmitting(false);
        return;
      }

      setResult(data as OrderApiResponse);
      setView('confirmation');
      clear();
    } catch {
      setErrorMsg('Falha de conexão. Verifique sua internet e tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
      <div className="flex h-full w-full max-w-md flex-col bg-brand-surface shadow-card">
        <div className="flex items-center justify-between border-b border-brand-goldSoft/10 px-5 py-4">
          <h2 className="font-display text-lg font-bold text-brand-cream">
            {view === 'cart' && 'Seu carrinho'}
            {view === 'checkout' && 'Finalizar pedido'}
            {view === 'confirmation' && 'Pedido enviado!'}
          </h2>
          <button onClick={onClose} className="text-brand-muted hover:text-brand-cream" aria-label="Fechar carrinho">
            <XIcon className="h-6 w-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {view === 'cart' && (
            <>
              {items.length === 0 ? (
                <p className="mt-10 text-center text-brand-muted">Seu carrinho está vazio.</p>
              ) : (
                <ul className="space-y-4">
                  {items.map((item) => (
                    <li key={item.cartItemId} className="rounded-lg border border-brand-goldSoft/10 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-brand-cream">{item.productName}</p>
                          {item.sizeName && <p className="text-xs text-brand-muted">Tamanho: {item.sizeName}</p>}
                          {item.flavors.length > 0 && (
                            <p className="text-xs text-brand-muted">
                              Sabores: {item.flavors.map((f) => f.name).join(' / ')}
                            </p>
                          )}
                          {item.crustName && <p className="text-xs text-brand-muted">Borda: {item.crustName}</p>}
                          {item.extras.length > 0 && (
                            <p className="text-xs text-brand-muted">
                              Adicionais: {item.extras.map((e) => e.name).join(', ')}
                            </p>
                          )}
                          {item.removedIngredients.length > 0 && (
                            <p className="text-xs text-brand-muted">
                              Sem: {item.removedIngredients.join(', ')}
                            </p>
                          )}
                          {item.notes && <p className="text-xs italic text-brand-muted">"{item.notes}"</p>}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => onEditItem(item.cartItemId)}
                            className="text-xs font-semibold text-brand-gold hover:underline"
                          >
                            Editar
                          </button>
                          <button
                            onClick={() => removeItem(item.cartItemId)}
                            className="text-brand-muted hover:text-red-400"
                            aria-label="Remover item"
                          >
                            <TrashIcon className="h-5 w-5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between">
                        <div className="flex items-center gap-2 rounded-full border border-brand-goldSoft/20 px-2 py-1">
                          <button
                            onClick={() => updateQuantity(item.cartItemId, item.quantity - 1)}
                            className="px-1 font-bold text-brand-cream"
                          >
                            −
                          </button>
                          <span className="w-5 text-center text-sm text-brand-cream">{item.quantity}</span>
                          <button
                            onClick={() => updateQuantity(item.cartItemId, item.quantity + 1)}
                            className="px-1 font-bold text-brand-cream"
                          >
                            +
                          </button>
                        </div>
                        <span className="font-semibold text-brand-gold">
                          {formatCentsToBRL(item.totalPriceCentsPreview)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {view === 'checkout' && (
            <div className="space-y-5">
              <section>
                <label className="mb-1 block text-sm font-semibold text-brand-gold">Nome completo</label>
                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
                  placeholder="Seu nome"
                />
                <label className="mb-1 mt-3 block text-sm font-semibold text-brand-gold">Telefone / WhatsApp</label>
                <input
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
                  placeholder="(82) 9xxxx-xxxx"
                />
              </section>

              <section>
                <label className="mb-2 block text-sm font-semibold text-brand-gold">Modalidade</label>
                <div className="flex gap-2">
                  <button
                    onClick={() => setFulfillmentType('delivery')}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm ${fulfillmentType === 'delivery' ? 'border-brand-gold bg-brand-gold/10 text-brand-cream' : 'border-brand-goldSoft/15 text-brand-muted'}`}
                  >
                    Entrega
                  </button>
                  <button
                    onClick={() => setFulfillmentType('pickup')}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm ${fulfillmentType === 'pickup' ? 'border-brand-gold bg-brand-gold/10 text-brand-cream' : 'border-brand-goldSoft/15 text-brand-muted'}`}
                  >
                    Retirada no local
                  </button>
                </div>
              </section>

              {fulfillmentType === 'delivery' && (
                <section className="space-y-2">
                  <label className="block text-sm font-semibold text-brand-gold">Endereço de entrega</label>
                  <input
                    value={zip}
                    onChange={(e) => setZip(e.target.value)}
                    placeholder="CEP"
                    className="w-full rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
                  />
                  <div className="flex gap-2">
                    <input
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      placeholder="Rua"
                      className="flex-[2] rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
                    />
                    <input
                      value={number}
                      onChange={(e) => setNumber(e.target.value)}
                      placeholder="Número"
                      className="flex-1 rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
                    />
                  </div>
                  <input
                    list="bairros-atendidos"
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    placeholder="Bairro"
                    className="w-full rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
                  />
                  <datalist id="bairros-atendidos">
                    {deliveryZones.map((z) => (
                      <option key={z.id} value={z.neighborhood} />
                    ))}
                  </datalist>
                  <input
                    value={complement}
                    onChange={(e) => setComplement(e.target.value)}
                    placeholder="Complemento (opcional)"
                    className="w-full rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
                  />
                  <input
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="Ponto de referência (opcional)"
                    className="w-full rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
                  />
                  {neighborhood && !deliveryZones.some((z) => z.neighborhood.toLowerCase() === neighborhood.toLowerCase()) && (
                    <p className="text-xs text-brand-muted">
                      Bairro fora da lista pré-cadastrada — a taxa será confirmada pela pizzaria.
                    </p>
                  )}
                </section>
              )}

              <section>
                <label className="mb-1 block text-sm font-semibold text-brand-gold">Cupom de desconto</label>
                <div className="flex gap-2">
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Código do cupom"
                    className="flex-1 rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
                  />
                  <button
                    onClick={handleValidateCoupon}
                    className="rounded-lg border border-brand-gold px-3 py-2 text-sm font-semibold text-brand-gold"
                  >
                    Aplicar
                  </button>
                </div>
                {couponFeedback && <p className="mt-1 text-xs text-brand-muted">{couponFeedback}</p>}
              </section>

              <section>
                <label className="mb-2 block text-sm font-semibold text-brand-gold">Forma de pagamento</label>
                <div className="space-y-2">
                  {availablePaymentMethods.map((method) => (
                    <label
                      key={method}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                        paymentMethod === method ? 'border-brand-gold bg-brand-gold/10 text-brand-cream' : 'border-brand-goldSoft/15 text-brand-muted'
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment"
                        checked={paymentMethod === method}
                        onChange={() => setPaymentMethod(method)}
                      />
                      {PAYMENT_LABELS[method]}
                    </label>
                  ))}
                  {availablePaymentMethods.length === 0 && (
                    <p className="text-xs text-red-400">
                      Nenhuma forma de pagamento está habilitada. Peça ao administrador para configurar em
                      Configurações.
                    </p>
                  )}
                </div>
              </section>

              <section>
                <label className="mb-1 block text-sm font-semibold text-brand-gold">Observações do pedido</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value.slice(0, 300))}
                  rows={2}
                  className="w-full rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 px-3 py-2 text-sm text-brand-cream"
                />
              </section>

              {errorMsg && <p className="text-sm text-red-400">{errorMsg}</p>}
            </div>
          )}

          {view === 'confirmation' && result && (
            <div className="space-y-4 text-center">
              <p className="text-lg font-semibold text-brand-cream">
                Pedido #{result.order.displayNumber} recebido!
              </p>
              <p className="text-sm text-brand-muted">
                Total: <span className="font-semibold text-brand-gold">{formatCentsToBRL(result.order.totalCents)}</span>
              </p>

              {result.payment.method === 'pix' && result.payment.pix && (
                <div className="rounded-lg border border-brand-goldSoft/15 p-4">
                  <p className="mb-2 text-sm text-brand-muted">Pague com Pix para confirmar seu pedido:</p>
                  {result.payment.pix.qrCodeBase64 && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`data:image/png;base64,${result.payment.pix.qrCodeBase64}`}
                      alt="QR Code Pix"
                      className="mx-auto h-48 w-48"
                    />
                  )}
                  {result.payment.pix.qrCode && (
                    <textarea
                      readOnly
                      value={result.payment.pix.qrCode}
                      rows={3}
                      className="mt-2 w-full rounded-lg border border-brand-goldSoft/15 bg-brand-surface2 p-2 text-xs text-brand-muted"
                      onFocus={(e) => e.target.select()}
                    />
                  )}
                  <p className="mt-2 text-xs text-brand-muted">
                    Pix copia e cola acima — cole no app do seu banco. O status muda automaticamente assim
                    que o pagamento for confirmado pelo Mercado Pago.
                  </p>
                </div>
              )}

              {result.payment.method === 'credit_card' && result.payment.redirectUrl && (
                <a
                  href={result.payment.redirectUrl}
                  className="block rounded-full bg-brand-red px-6 py-3 font-bold text-white"
                >
                  Pagar com cartão agora
                </a>
              )}

              {(result.payment.method === 'cash_on_delivery' || result.payment.method === 'card_on_delivery') && (
                <p className="text-sm text-brand-muted">
                  Pagamento combinado para a entrega/retirada. Tenha o valor ou a maquininha disponível.
                </p>
              )}

              <a
                href={`/pedido/${result.order.trackingToken}`}
                className="block rounded-full border border-brand-gold px-6 py-3 font-semibold text-brand-gold"
              >
                Acompanhar meu pedido
              </a>

              <a
                href={buildWhatsAppLink(
                  settings.whatsapp,
                  generateOrderWhatsAppMessage({
                    storeName: settings.name,
                    displayNumber: result.order.displayNumber,
                    customerName: customerName || 'Cliente',
                    totalFormatted: formatCentsToBRL(result.order.totalCents),
                    fulfillmentType,
                  })
                )}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 rounded-full bg-emerald-600 px-6 py-3 font-semibold text-white"
              >
                <WhatsAppIcon className="h-5 w-5" />
                Avisar a pizzaria pelo WhatsApp
              </a>
              <p className="text-xs text-brand-muted">
                Este link abre uma mensagem pronta no WhatsApp — o envio depende de você tocar em enviar,
                nenhuma mensagem é disparada automaticamente.
              </p>
            </div>
          )}
        </div>

        {view !== 'confirmation' && (
          <div className="border-t border-brand-goldSoft/10 px-5 py-4">
            <div className="mb-2 space-y-1 text-sm text-brand-muted">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatCentsToBRL(subtotalCents)}</span>
              </div>
              {view === 'checkout' && (
                <>
                  <div className="flex justify-between">
                    <span>Entrega</span>
                    <span>{freeDelivery ? 'Grátis' : formatCentsToBRL(deliveryFeeCents)}</span>
                  </div>
                  {appliedDiscountCents > 0 && (
                    <div className="flex justify-between text-emerald-400">
                      <span>Desconto</span>
                      <span>-{formatCentsToBRL(appliedDiscountCents)}</span>
                    </div>
                  )}
                </>
              )}
              <div className="flex justify-between text-base font-bold text-brand-cream">
                <span>Total</span>
                <span>{formatCentsToBRL(view === 'checkout' ? totalCents : subtotalCents)}</span>
              </div>
            </div>

            {belowMinimum && (
              <p className="mb-2 text-xs text-red-400">
                Pedido mínimo: {formatCentsToBRL(settings.min_order_cents)}
              </p>
            )}

            {view === 'cart' && (
              <button
                disabled={items.length === 0 || belowMinimum}
                onClick={() => setView('checkout')}
                className="w-full rounded-full bg-brand-red py-3 font-bold text-white shadow-card transition hover:bg-brand-redDark disabled:opacity-40"
              >
                Continuar
              </button>
            )}

            {view === 'checkout' && (
              <div className="flex gap-2">
                <button
                  onClick={() => setView('cart')}
                  className="flex-1 rounded-full border border-brand-goldSoft/20 py-3 font-semibold text-brand-muted"
                >
                  Voltar
                </button>
                <button
                  disabled={submitting}
                  onClick={handleSubmitOrder}
                  className="flex-[2] rounded-full bg-brand-red py-3 font-bold text-white shadow-card transition hover:bg-brand-redDark disabled:opacity-40"
                >
                  {submitting ? 'Enviando...' : 'Confirmar pedido'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
