const test = require('node:test');
const assert = require('node:assert');
const { calculate, pricing, priceKey } = require('../calc.js');

const item = (id, kind, w, h, qty) => ({ id, kind, w, h, qty });
const inventory = [
  item('a', 'panel', 60, 120, 40),
  item('t', 'tashqi', 0, 120, 10),
  item('k', 'burchak', 10, 120, 10),
];
/* Ikkala uchi yopiq 3 m devor: 120 balandlik, 40 qalinlik */
const wall = () => calculate([{ type: 'devor', L: 300, H: 120, t: 40, orientation: 'tik' }],
  [...inventory, item('b', 'panel', 40, 120, 10)]);

const prices = {
  [priceKey('panel', 60, 120)]: { price: 100000, kg: 20 },
  [priceKey('panel', 40, 120)]: { price: 80000, kg: 14 },
  [priceKey('tashqi', 0, 120)]: { price: 50000, kg: 8 },
  [priceKey('shtir', 0, 0)]: { price: 1000, kg: 0.2 },
  [priceKey('tortqi', 0, 40)]: { price: 5000, kg: 1.5 },
};

test('narx kaliti tovar turiga qarab', () => {
  assert.strictEqual(priceKey('panel', 60, 120), 'panel:60:120');
  assert.strictEqual(priceKey('burchak', 10, 120), 'burchak:10:120');
  assert.strictEqual(priceKey('tashqi', 0, 120), 'tashqi:0:120');
  assert.strictEqual(priceKey('tortqi', 0, 40), 'tortqi:0:40');
  assert.strictEqual(priceKey('shtir', 5, 7), 'shtir:0:0');
});

test("jami summa va og'irlik: apalavka, burchak, shtir-pona va tortqi", () => {
  const r = wall();
  const t = pricing(r, [...inventory, item('b', 'panel', 40, 120, 10)], prices);
  const expected = { a: r.used.get('a'), b: r.used.get('b'), t: r.used.get('t') };
  const sumOf = (kind, w, h) => t.lines.find((l) => l.key === priceKey(kind, w, h));
  assert.strictEqual(sumOf('panel', 60, 120).count, expected.a);
  assert.strictEqual(sumOf('tashqi', 0, 120).count, expected.t);
  assert.strictEqual(sumOf('shtir', 0, 0).count, r.hardware.pins);
  assert.strictEqual(sumOf('tortqi', 0, 40).count, r.hardware.ties[0].count);
  const money = expected.a * 100000 + expected.b * 80000 + expected.t * 50000 + r.hardware.pins * 1000 + r.hardware.ties[0].count * 5000;
  assert.strictEqual(t.subtotal, money);
  const kg = expected.a * 20 + expected.b * 14 + expected.t * 8 + r.hardware.pins * 0.2 + r.hardware.ties[0].count * 1.5;
  assert.ok(Math.abs(t.weight - kg) < 1e-9);
  assert.strictEqual(t.total, t.subtotal);
  assert.deepStrictEqual([t.noPrice.length, t.noKg.length], [0, 0]);
});

test('narxi yoki kilosi kiritilmagan tovar belgilanadi va 0 deb olinadi', () => {
  const r = wall();
  const t = pricing(r, [...inventory, item('b', 'panel', 40, 120, 10)], { [priceKey('panel', 60, 120)]: { price: 100000, kg: 0 } });
  assert.ok(t.noPrice.length > 0 && t.noKg.length > 0);
  assert.strictEqual(t.subtotal, r.used.get('a') * 100000);
  assert.ok(t.lines.filter((l) => l.noPrice).every((l) => l.sum === 0));
});

test('chegirma: foiz, summa, kelishilgan narx', () => {
  const r = wall();
  const inv = [...inventory, item('b', 'panel', 40, 120, 10)];
  const base = pricing(r, inv, prices).subtotal;
  assert.ok(base > 0);

  const percent = pricing(r, inv, prices, { mode: 'percent', value: 10 });
  assert.strictEqual(percent.amount, Math.round(base * 0.1));
  assert.strictEqual(percent.total, base - Math.round(base * 0.1));

  const sum = pricing(r, inv, prices, { mode: 'sum', value: 150000 });
  assert.strictEqual(sum.total, base - 150000);

  const final = pricing(r, inv, prices, { mode: 'final', value: base - 1234 });
  assert.strictEqual(final.total, base - 1234);
  assert.strictEqual(final.amount, 1234);
});

test("chegirma chegarasi: 100 foizdan va jami summadan oshmaydi, bo'sh qiymat — chegirmasiz", () => {
  const r = wall();
  const inv = [...inventory, item('b', 'panel', 40, 120, 10)];
  const base = pricing(r, inv, prices).subtotal;
  assert.strictEqual(pricing(r, inv, prices, { mode: 'percent', value: 250 }).total, 0);
  assert.strictEqual(pricing(r, inv, prices, { mode: 'sum', value: base * 3 }).total, 0);
  for (const mode of ['percent', 'sum', 'final']) assert.strictEqual(pricing(r, inv, prices, { mode, value: 0 }).total, base);
  assert.strictEqual(pricing(r, inv, prices, { mode: 'percent', value: -5 }).total, base);
  assert.strictEqual(pricing(r, inv, prices, {}).total, base);
});

test("bo'sh natija xato bermaydi", () => {
  const r = calculate([], []);
  const t = pricing(r, [], {});
  assert.deepStrictEqual([t.lines.length, t.subtotal, t.weight, t.total], [0, 0, 0, 0]);
});
