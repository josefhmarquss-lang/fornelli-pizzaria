import { hostOf } from './util.js';

// Regras simples e gratuitas (heurísticas editáveis). Elas NUNCA afirmam que o restaurante
// "não tem" cardápio online: apenas indicam o que foi (ou não foi) encontrado nas fontes consultadas.

const MENU_PLATFORMS = [
  'goomer.app', 'goomer.com.br', 'menudino.com', 'anota.ai', 'deliverydireto.com.br',
  'cardapioweb.com', 'olaclick.com', 'instadelivery.com.br', 'seucardapioonline.com',
];
const MARKETPLACES = ['ifood.com.br', 'ubereats.com', 'rappi.com.br', '99food.com.br', 'keeta.com'];
const SOCIAL = [
  'instagram.com', 'facebook.com', 'fb.com', 'fb.me', 'linktr.ee', 'wa.me', 'whatsapp.com',
  'bio.link', 'beacons.ai', 'tiktok.com', 'linkin.bio',
];

const matches = (host, list) => list.some((d) => host === d || host.endsWith('.' + d));

function menuLike(url) {
  try {
    const u = new URL(url);
    return /(card[aá]pio|menu)/i.test(u.pathname) || /^(card[aá]pio|menu)\./i.test(u.hostname);
  } catch {
    return false;
  }
}

export function classify({ website, menu_url }) {
  if (menu_url) {
    const h = hostOf(menu_url);
    if (matches(h, MARKETPLACES)) {
      return { classification: 'needs_review', reason: `Link de cardápio em marketplace (${h}). Verifique se há cardápio próprio fora do marketplace.` };
    }
    return { classification: 'menu_found', reason: `Link de cardápio informado/encontrado (${h}).` };
  }
  if (website) {
    const h = hostOf(website);
    if (matches(h, MENU_PLATFORMS)) return { classification: 'menu_found', reason: `O site aponta para uma plataforma de cardápio digital (${h}).` };
    if (matches(h, MARKETPLACES)) return { classification: 'needs_review', reason: `O único link encontrado é de marketplace (${h}). Verifique se há cardápio próprio.` };
    if (menuLike(website)) return { classification: 'menu_found', reason: 'O endereço do site parece ser de um cardápio (contém "cardápio"/"menu").' };
    if (matches(h, SOCIAL)) {
      return { classification: 'possible_opportunity', reason: `O único link encontrado é de rede social/link na bio (${h}); nenhum cardápio próprio identificado. Confirme manualmente.` };
    }
    return { classification: 'needs_review', reason: `Há site próprio (${h}), mas nenhum link de cardápio foi identificado. Revise manualmente.` };
  }
  return {
    classification: 'possible_opportunity',
    reason: 'Nenhum site ou link de cardápio foi encontrado nas fontes consultadas. Isso NÃO confirma que não exista cardápio online; revise antes de abordar.',
  };
}
