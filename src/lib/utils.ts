import { clsx, type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

export function isStoreOpenNow(
  businessHours: { day: number; open: string; close: string; closed: boolean }[]
): boolean {
  if (!businessHours || businessHours.length === 0) return true; // sem horário configurado = sempre aberto
  const now = new Date();
  const day = now.getDay();
  const today = businessHours.find((h) => h.day === day);
  if (!today || today.closed) return false;

  const [openH, openM] = today.open.split(':').map(Number);
  const [closeH, closeM] = today.close.split(':').map(Number);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const openMinutes = openH * 60 + openM;
  const closeMinutes = closeH * 60 + closeM;

  if (closeMinutes <= openMinutes) {
    // horário atravessa a meia-noite (ex.: 18:00 - 01:00)
    return nowMinutes >= openMinutes || nowMinutes < closeMinutes;
  }
  return nowMinutes >= openMinutes && nowMinutes < closeMinutes;
}

export function generateOrderWhatsAppMessage(params: {
  storeName: string;
  displayNumber: number | string;
  customerName: string;
  totalFormatted: string;
  fulfillmentType: 'delivery' | 'pickup';
}): string {
  const modalidade = params.fulfillmentType === 'delivery' ? 'Entrega' : 'Retirada no local';
  return (
    `Olá! Meu nome é ${params.customerName}.\n` +
    `Acabei de fazer o pedido #${params.displayNumber} na ${params.storeName}.\n` +
    `Modalidade: ${modalidade}\n` +
    `Total: ${params.totalFormatted}\n` +
    `Poderiam confirmar o recebimento?`
  );
}

export function buildWhatsAppLink(phoneE164Digits: string, message: string): string {
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${phoneE164Digits}?text=${encoded}`;
}
