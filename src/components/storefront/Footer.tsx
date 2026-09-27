import { MapPinIcon } from '@/components/ui/Icons';
import type { StoreSettings } from '@/lib/types';

const WEEKDAY_LABELS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export default function Footer({ settings }: { settings: StoreSettings }) {
  return (
    <footer className="mt-12 border-t border-brand-goldSoft/10 bg-brand-surface py-10">
      <div className="mx-auto max-w-6xl px-4 text-sm text-brand-muted">
        <div className="grid gap-8 sm:grid-cols-2">
          <div>
            <h3 className="mb-2 font-display font-semibold text-brand-cream">{settings.name}</h3>
            <p className="flex items-start gap-2">
              <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0" />
              {settings.address_street}, {settings.address_neighborhood} — {settings.address_city}/
              {settings.address_state}, CEP {settings.address_zip}
            </p>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${settings.address_street}, ${settings.address_neighborhood}, ${settings.address_city} - ${settings.address_state}`
              )}`}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block underline decoration-dotted hover:text-brand-gold"
            >
              Abrir no mapa
            </a>
          </div>

          {settings.business_hours.length > 0 && (
            <div>
              <h3 className="mb-2 font-display font-semibold text-brand-cream">Horário de funcionamento</h3>
              <ul className="space-y-0.5">
                {settings.business_hours.map((h) => (
                  <li key={h.day} className="flex justify-between gap-4">
                    <span>{WEEKDAY_LABELS[h.day]}</span>
                    <span>{h.closed ? 'Fechado' : `${h.open} — ${h.close}`}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <p className="mt-8 text-xs text-brand-muted/70">
          © {new Date().getFullYear()} {settings.name}. Sistema de pedidos exclusivo.
        </p>
      </div>
    </footer>
  );
}
