import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, phoneVariants, normalizeKey, normalizeUrl, formatPhone } from '../server/util.js';
import { parseCsv, toCsv } from '../server/csv.js';
import { classify } from '../server/classify.js';
import { renderTemplate, isOptOut } from '../server/messaging.js';
import { hashPassword, verifyPassword } from '../server/auth.js';
import { buildOverpassQuery, mapOsmElements } from '../server/discovery.js';
import { verifySignature } from '../server/whatsapp.js';
import { createHmac } from 'node:crypto';

test('normalizePhone: formatos brasileiros', () => {
  assert.equal(normalizePhone('(82) 99999-1234'), '5582999991234');
  assert.equal(normalizePhone('+55 82 99999-1234'), '5582999991234');
  assert.equal(normalizePhone('082 99999-1234'), '5582999991234');
  assert.equal(normalizePhone('(82) 3333-4444'), '558233334444');
  assert.equal(normalizePhone('12345'), null);
  assert.equal(normalizePhone('(82) 89999-1234'), null); // 9 dígitos precisam começar com 9
  assert.equal(normalizePhone('0800 123 4567'), null);
  assert.equal(normalizePhone(''), null);
  assert.equal(formatPhone('5582999991234'), '+55 82 99999-1234');
});

test('phoneVariants: com e sem o 9º dígito', () => {
  assert.deepEqual(phoneVariants('5582999991234').sort(), ['558299991234', '5582999991234'].sort());
  assert.deepEqual(phoneVariants('558299991234').sort(), ['558299991234', '5582999991234'].sort());
  assert.deepEqual(phoneVariants('558233334444'), ['558233334444']); // fixo não ganha 9
});

test('normalizeKey e normalizeUrl', () => {
  assert.equal(normalizeKey('  Açaí do João!! '), 'acai do joao');
  assert.equal(normalizeUrl('exemplo.com.br/menu'), 'https://exemplo.com.br/menu');
  assert.equal(normalizeUrl(''), null);
  assert.throws(() => normalizeUrl('javascript:alert(1)'));
  assert.throws(() => normalizeUrl('ftp://exemplo.com'));
});

test('CSV: parse com aspas, ; e vírgula, e exportação segura contra fórmulas', () => {
  assert.deepEqual(parseCsv('a;b\n1;"x;y"\n'), [['a', 'b'], ['1', 'x;y']]);
  assert.deepEqual(parseCsv('a,b\r\n"1 ""q""",2'), [['a', 'b'], ['1 "q"', '2']]);
  assert.deepEqual(parseCsv('﻿a;b\n\n1;2'), [['a', 'b'], ['1', '2']]);
  const out = toCsv([['n'], ['=HYPERLINK("x")'], ['+55'], ['ok;1']]);
  assert.ok(out.includes("'=HYPERLINK"));
  assert.ok(out.includes("'+55"));
  assert.ok(out.includes('"ok;1"'));
  assert.equal(out.charCodeAt(0), 0xfeff); // BOM para o Excel abrir em UTF-8
});

test('classificação nunca afirma ausência; usa as três categorias', () => {
  const none = classify({});
  assert.equal(none.classification, 'possible_opportunity');
  assert.match(none.reason, /NÃO confirma/);
  assert.equal(classify({ menu_url: 'https://menu.exemplo.com.br' }).classification, 'menu_found');
  assert.equal(classify({ menu_url: 'https://www.ifood.com.br/delivery/x' }).classification, 'needs_review');
  assert.equal(classify({ website: 'https://goomer.app/x' }).classification, 'menu_found');
  assert.equal(classify({ website: 'https://instagram.com/x' }).classification, 'possible_opportunity');
  assert.equal(classify({ website: 'https://pizzariadoze.com.br' }).classification, 'needs_review');
  assert.equal(classify({ website: 'https://pizzariadoze.com.br/cardapio' }).classification, 'menu_found');
});

test('renderTemplate: variáveis, desconhecidas e sem valor', () => {
  const ok = renderTemplate('Oi {{nome}} em {{ cidade }}', { nome: 'A', cidade: 'B' });
  assert.equal(ok.text, 'Oi A em B');
  const bad = renderTemplate('{{nome}} {{xyz}} {{link_video}}', { nome: 'A', link_video: '' });
  assert.deepEqual(bad.unknown, ['xyz']);
  assert.deepEqual(bad.missing, ['link_video']);
});

test('detecção de pedido de parada', () => {
  for (const t of ['PARAR', 'Parar!', 'por favor, pare', 'não quero receber', 'Não envie mais', 'sair da lista', 'STOP', 'descadastrar']) {
    assert.equal(isOptOut(t), true, t);
  }
  for (const t of ['Oi, tenho interesse', 'Quero ver a demonstração', 'Quanto custa?', '']) {
    assert.equal(isOptOut(t), false, t);
  }
});

test('senhas: scrypt com sal e verificação', () => {
  const h = hashPassword('uma-senha-longa-123');
  assert.ok(h.startsWith('scrypt$'));
  assert.notEqual(h, hashPassword('uma-senha-longa-123'));
  assert.equal(verifyPassword('uma-senha-longa-123', h), true);
  assert.equal(verifyPassword('errada', h), false);
});

test('Overpass: consulta segura e mapeamento sem inventar dados', () => {
  const q = buildOverpassQuery({ city: 'Maceió', state: 'AL', segment: 'pizzaria', limit: 50 });
  assert.match(q, /BR-AL/);
  assert.match(q, /"name"="Maceió"/);
  assert.throws(() => buildOverpassQuery({ city: 'x"; out;', state: 'AL', segment: 'pizzaria', limit: 5 }));
  const mapped = mapOsmElements([
    { type: 'node', id: 1, tags: { name: 'A', website: 'a.com.br', phone: '+55 82 99999-1234; 1234' } },
    { type: 'way', id: 2, tags: { amenity: 'restaurant' } }, // sem nome → descartado
    { type: 'node', id: 3, tags: { name: 'B', phone: 'abc' } },
  ]);
  assert.equal(mapped.length, 2);
  assert.equal(mapped[0].phone, '5582999991234');
  assert.equal(mapped[0].website, 'https://a.com.br/');
  assert.equal(mapped[1].phone, null);
  assert.equal(mapped[1].website, null);
});

test('assinatura do webhook (HMAC SHA-256)', () => {
  const raw = Buffer.from('{"a":1}');
  const sig = 'sha256=' + createHmac('sha256', 's').update(raw).digest('hex');
  assert.equal(verifySignature(raw, sig, 's'), true);
  assert.equal(verifySignature(raw, sig, 'outro'), false);
  assert.equal(verifySignature(raw, 'sha256=00', 's'), false);
  assert.equal(verifySignature(raw, undefined, 's'), false);
  assert.equal(verifySignature(raw, sig, ''), false);
});
