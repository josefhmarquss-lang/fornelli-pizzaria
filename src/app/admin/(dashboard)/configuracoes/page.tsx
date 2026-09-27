import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatCentsToBRL } from '@/lib/pricing';
import type { StoreSettings } from '@/lib/types';
import {
  createDeliveryZone,
  deleteDeliveryZone,
  updateBusinessHours,
  updateGeneralSettings,
  updatePaymentMethods,
  updateStoreStatus,
} from './actions';

export const dynamic = 'force-dynamic';

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export default async function AdminSettingsPage() {
  const supabase = createServerSupabaseClient();
  const { data: settingsRaw } = await supabase.from('store_settings').select('*').eq('id', true).maybeSingle();
  const settings = settingsRaw as unknown as StoreSettings;
  const { data: zones } = await supabase.from('delivery_zones').select('*').order('neighborhood');

  const hoursByDay = new Map(settings.business_hours.map((h) => [h.day, h]));

  return (
    <div className="space-y-10">
      <h1 className="font-display text-2xl font-bold">Configurações</h1>

      <section className="rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-5">
        <h2 className="mb-3 font-display font-semibold text-brand-gold">Status da loja</h2>
        <form action={updateStoreStatus} className="flex flex-wrap gap-2">
          {(['open', 'closed', 'temporarily_unavailable'] as const).map((status) => (
            <button
              key={status}
              name="store_status"
              value={status}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${
                settings.store_status === status ? 'bg-brand-gold text-brand-bg' : 'bg-brand-surface2 text-brand-muted'
              }`}
            >
              {status === 'open' ? 'Aberta' : status === 'closed' ? 'Fechada' : 'Temporariamente indisponível'}
            </button>
          ))}
        </form>
        <p className="mt-2 text-xs text-brand-muted">
          Use isso para fechar a loja manualmente a qualquer momento, mesmo dentro do horário normal.
        </p>
      </section>

      <section className="rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-5">
        <h2 className="mb-3 font-display font-semibold text-brand-gold">Dados gerais</h2>
        <form action={updateGeneralSettings} encType="multipart/form-data" className="grid gap-3 sm:grid-cols-2">
          <L label="Nome"><input name="name" defaultValue={settings.name} className="input" /></L>
          <L label="WhatsApp (só números, com DDI 55)"><input name="whatsapp" defaultValue={settings.whatsapp} className="input" /></L>
          <L label="Telefone"><input name="phone" defaultValue={settings.phone} className="input" /></L>

          <div className="block text-sm">
            <span className="mb-1 block font-medium text-brand-muted">Logo</span>
            {settings.logo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={settings.logo_url} alt="Logo atual" className="mb-2 h-16 w-16 rounded-lg object-cover" />
            )}
            <input name="logo_file" type="file" accept="image/*" className="input" />
            <span className="mt-1 block text-xs text-brand-muted">Escolha uma foto do seu dispositivo (JPG/PNG/WEBP, até 8MB).</span>
            <details className="mt-1">
              <summary className="cursor-pointer text-xs text-brand-muted">ou colar um link (opcional)</summary>
              <input name="logo_url" defaultValue={settings.logo_url ?? ''} placeholder="https://..." className="input mt-1" />
            </details>
          </div>

          <div className="block text-sm">
            <span className="mb-1 block font-medium text-brand-muted">Banner (foto de capa)</span>
            {settings.banner_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={settings.banner_url} alt="Banner atual" className="mb-2 h-16 w-32 rounded-lg object-cover" />
            )}
            <input name="banner_file" type="file" accept="image/*" className="input" />
            <span className="mt-1 block text-xs text-brand-muted">Escolha uma foto do seu dispositivo (JPG/PNG/WEBP, até 8MB).</span>
            <details className="mt-1">
              <summary className="cursor-pointer text-xs text-brand-muted">ou colar um link (opcional)</summary>
              <input name="banner_url" defaultValue={settings.banner_url ?? ''} placeholder="https://..." className="input mt-1" />
            </details>
          </div>

          <L label="CEP"><input name="address_zip" defaultValue={settings.address_zip} className="input" /></L>
          <L label="Rua/Endereço"><input name="address_street" defaultValue={settings.address_street} className="input" /></L>
          <L label="Bairro"><input name="address_neighborhood" defaultValue={settings.address_neighborhood} className="input" /></L>
          <L label="Cidade"><input name="address_city" defaultValue={settings.address_city} className="input" /></L>
          <L label="Estado (UF)"><input name="address_state" defaultValue={settings.address_state} className="input" /></L>
          <L label="Descrição"><textarea name="description" defaultValue={settings.description} className="input sm:col-span-2" rows={2} /></L>
          <L label="Tempo médio de preparo (min)"><input name="avg_prep_minutes" type="number" defaultValue={settings.avg_prep_minutes} className="input" /></L>
          <L label="Tempo médio de entrega (min)"><input name="avg_delivery_minutes" type="number" defaultValue={settings.avg_delivery_minutes} className="input" /></L>
          <L label="Pedido mínimo (R$)"><input name="min_order" type="number" step="0.01" defaultValue={settings.min_order_cents / 100} className="input" /></L>
          <L label="Valor mínimo p/ entrega grátis (R$, opcional)">
            <input name="free_delivery_min" type="number" step="0.01" defaultValue={settings.free_delivery_min_cents != null ? settings.free_delivery_min_cents / 100 : ''} className="input" />
          </L>
          <L label="Regra de preço para pizza meio a meio">
            <select name="half_and_half_price_rule" defaultValue={settings.half_and_half_price_rule} className="input">
              <option value="highest">Maior preço entre os sabores</option>
              <option value="average">Média entre os sabores</option>
              <option value="sum">Soma dos sabores</option>
            </select>
          </L>
          <L label="Política de cancelamento (opcional)">
            <textarea name="cancellation_policy" defaultValue={settings.cancellation_policy ?? ''} className="input sm:col-span-2" rows={2} />
          </L>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="allow_scheduled_orders" defaultChecked={settings.allow_scheduled_orders} />
            Permitir pedidos agendados quando a loja estiver fechada
          </label>
          <button className="btn-primary sm:col-span-2 w-fit">Salvar dados gerais</button>
        </form>
      </section>

      <section className="rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-5">
        <h2 className="mb-3 font-display font-semibold text-brand-gold">Formas de pagamento</h2>
        <form action={updatePaymentMethods} className="space-y-2">
          {(
            [
              ['pix', 'Pix (QR Code / copia e cola) — via Mercado Pago'],
              ['credit_card', 'Cartão de crédito online — via Mercado Pago'],
              ['cash_on_delivery', 'Dinheiro na entrega/retirada'],
              ['card_on_delivery', 'Cartão na entrega/retirada (maquininha)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name={key} defaultChecked={settings.payment_methods?.[key]} />
              {label}
            </label>
          ))}
          <button className="btn-primary">Salvar formas de pagamento</button>
        </form>
        <p className="mt-2 text-xs text-brand-muted">
          Pix e cartão online exigem as credenciais do Mercado Pago configuradas no servidor (veja o README). Sem
          elas, o pedido informa ao cliente que o método está indisponível em vez de fingir sucesso.
        </p>
      </section>

      <section className="rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-5">
        <h2 className="mb-3 font-display font-semibold text-brand-gold">Horário de funcionamento</h2>
        <form action={updateBusinessHours} className="space-y-2">
          {WEEKDAYS.map((label, day) => {
            const h = hoursByDay.get(day);
            return (
              <div key={day} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-24 shrink-0">{label}</span>
                <input type="time" name={`open_${day}`} defaultValue={h?.open ?? '18:00'} className="input w-28" />
                <span>até</span>
                <input type="time" name={`close_${day}`} defaultValue={h?.close ?? '23:00'} className="input w-28" />
                <label className="flex items-center gap-1 text-brand-muted">
                  <input type="checkbox" name={`closed_${day}`} defaultChecked={h?.closed ?? false} /> Fechado
                </label>
              </div>
            );
          })}
          <button className="btn-primary">Salvar horários</button>
        </form>
      </section>

      <section className="rounded-xl2 border border-brand-goldSoft/10 bg-brand-surface p-5">
        <h2 className="mb-3 font-display font-semibold text-brand-gold">Bairros atendidos e taxas de entrega</h2>
        <ul className="mb-3 space-y-1 text-sm">
          {(zones ?? []).map((z) => (
            <li key={z.id} className="flex items-center justify-between">
              <span>
                {z.neighborhood} — {formatCentsToBRL(z.fee_cents)}
                {z.estimated_minutes ? ` · ~${z.estimated_minutes} min` : ''}
              </span>
              <form action={deleteDeliveryZone}>
                <input type="hidden" name="id" value={z.id} />
                <button className="text-xs text-red-400">remover</button>
              </form>
            </li>
          ))}
        </ul>
        <form action={createDeliveryZone} className="flex flex-wrap gap-2">
          <input name="neighborhood" placeholder="Bairro" required className="input flex-1" />
          <input name="fee" type="number" step="0.01" placeholder="Taxa (R$)" required className="input w-32" />
          <input name="estimated_minutes" type="number" placeholder="Min. estimado" className="input w-32" />
          <button className="btn-secondary">Adicionar</button>
        </form>
      </section>
    </div>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-brand-muted">{label}</span>
      {children}
    </label>
  );
}
