import { WhatsAppIcon } from '@/components/ui/Icons';
import { buildWhatsAppLink } from '@/lib/utils';

export default function WhatsappButton({ whatsapp, storeName }: { whatsapp: string; storeName: string }) {
  const message = `Olá! Gostaria de tirar uma dúvida sobre o cardápio da ${storeName}.`;
  return (
    <a
      href={buildWhatsAppLink(whatsapp, message)}
      target="_blank"
      rel="noreferrer"
      aria-label="Falar no WhatsApp"
      className="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-card transition hover:bg-emerald-500"
    >
      <WhatsAppIcon className="h-7 w-7" />
    </a>
  );
}
