import { MapPinIcon, StarIcon } from '@/components/ui/Icons';
import type { StoreSettings } from '@/lib/types';
import { isStoreOpenNow } from '@/lib/utils';

export default function Hero({ settings }: { settings: StoreSettings }) {
  const openNow = settings.store_status === 'open' && isStoreOpenNow(settings.business_hours);
  const statusLabel =
    settings.store_status === 'temporarily_unavailable'
      ? 'Temporariamente indisponível'
      : settings.store_status === 'closed'
        ? 'Fechada no momento'
        : openNow
          ? 'Aberta agora'
          : 'Fechada no momento';

  return (
    <section
      className="relative overflow-hidden bg-gradient-to-b from-brand-surface to-brand-bg"
      style={
        settings.banner_url
          ? {
              backgroundImage: `linear-gradient(to bottom, rgba(26,18,16,0.55), rgba(26,18,16,0.95)), url(${settings.banner_url})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : undefined
      }
    >
      <div className="mx-auto max-w-6xl px-4 py-14 text-center sm:py-20">
        <span
          className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${
            openNow ? 'bg-emerald-600/20 text-emerald-300' : 'bg-red-600/20 text-red-300'
          }`}
        >
          {statusLabel}
        </span>

        <h1 className="mt-4 font-display text-3xl font-extrabold text-brand-cream sm:text-5xl">
          {settings.name}
        </h1>

        <p className="mx-auto mt-3 max-w-xl text-sm text-brand-muted sm:text-base">
          {settings.description}
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-sm text-brand-muted">
          <span className="flex items-center gap-1 text-brand-gold">
            <StarIcon className="h-4 w-4" />
            {settings.rating.toFixed(1)} ({settings.rating_count} avaliações)
          </span>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${settings.address_street}, ${settings.address_neighborhood}, ${settings.address_city} - ${settings.address_state}`
            )}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 underline decoration-dotted hover:text-brand-gold"
          >
            <MapPinIcon className="h-4 w-4" />
            {settings.address_neighborhood}, {settings.address_city} - {settings.address_state}
          </a>
        </div>

        <a
          href="#cardapio"
          className="mt-8 inline-block rounded-full bg-brand-red px-8 py-3 text-base font-bold text-white shadow-card transition hover:bg-brand-redDark"
        >
          Fazer meu pedido
        </a>
      </div>
    </section>
  );
}
