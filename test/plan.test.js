const test = require('node:test');
const assert = require('node:assert');
const { calculate } = require('../calc.js');
const { buildScene, planSvg } = require('../view3d.js');

const item = (id, kind, w, h, qty) => ({ id, kind, w, h, qty });
const inventory = [
  ...[70, 60, 50, 40, 30, 20, 10].map((w) => item('p' + w, 'panel', w, 60, 500)),
  item('k', 'burchak', 10, 60, 100),
  item('t', 'tashqi', 0, 60, 100),
];

/* Foydalanuvchi daftaridagi uy: 3 ta 4x5 xona, o'ng tagida 4x4 xona */
const notebook = {
  type: 'reja', H: 60,
  cols: [400, 400, 400], vw: [50, 40, 40, 50],
  rows: [500, 400], hw: [50, 50, 50],
  cells: [[true, true, true], [false, false, true]],
};

const sizes = (faces) => faces.map((f) => f.L).sort((a, b) => a - b);

test("daftardagi uy: o'lchami, burchaklari va xonalari", () => {
  const r = calculate([notebook], inventory);
  const shape = r.shapes[0];
  assert.deepStrictEqual([shape.A, shape.B], [1380, 1050]);
  assert.strictEqual(shape.rooms.length, 4);
  /* Г shakl: 5 ta tashqi burchak, 1 ta botiq burchak; xonalarda 16 ta ichki burchak */
  assert.strictEqual(r.corners.filter((c) => c.kind === 'tashqi').length, 5);
  assert.strictEqual(r.corners.filter((c) => c.kind === 'ichki').length, 4 * 4 + 1);
  assert.strictEqual(r.openCorners, 0);
  assert.strictEqual(r.missing, 0);
});

test("daftardagi uy: burchakda qalinlik + 10, tutashuvda qalinlik + 20", () => {
  const r = calculate([notebook], inventory);
  const corner = r.faces.filter((f) => f.label.includes("burchak bo'lagi"));
  const junction = r.faces.filter((f) => f.label.includes("tutashuv bo'lagi"));
  /* 5 burchak x 2 yuz; faqat pastki qanotning chap burchagida 40 + 10 = 50 */
  assert.deepStrictEqual(sizes(corner), [50, 60, 60, 60, 60, 60, 60, 60, 60, 60]);
  /* 40 devor tutashgan 3 joy: 60; 50 devor tutashgan o'ng yon: 70 */
  assert.deepStrictEqual(sizes(junction), [60, 60, 60, 70]);
});

test("daftardagi uy: choklar ro'baro', tortqi 40 va 50", () => {
  const r = calculate([notebook], inventory);
  assert.strictEqual(r.hardware.unmatched, 0);
  assert.deepStrictEqual(r.hardware.ties.map((t) => t.length), [40, 50]);
});

test("daftardagi uy: har tashqi tomon uzunligi to'liq yopiladi", () => {
  const r = calculate([notebook], inventory);
  const along = (test) => r.faces.filter(test).reduce((sum, f) => sum + f.L, 0);
  assert.strictEqual(along((f) => f.place.nz === -1 && f.place.z === -525), 1380); // tepa
  assert.strictEqual(along((f) => f.place.nx === 1 && f.place.x === 690), 1050); // o'ng
  assert.strictEqual(along((f) => f.place.nx === -1 && f.place.x === -690), 600); // chap
  /* Г ning ichki tomoni: 890 sm, oxirida 10 lik burchak (x < 200 — 4-xonaning devori kirmaydi) */
  assert.strictEqual(along((f) => f.place.nz === 1 && f.place.z === 75 && f.place.x < 200), 890 - 10);
});

test('devor olib tashlansa xonalar birlashadi', () => {
  const r = calculate([{ ...notebook, open: ['v:0:1'] }], inventory);
  assert.strictEqual(r.errors.length, 0);
  assert.strictEqual(r.corners.filter((c) => c.kind === 'ichki').length, 4 * 4 + 1 - 4);
  assert.strictEqual(r.hardware.unmatched, 0);
});

test('chizmalar xatosiz yasaladi', () => {
  const r = calculate([notebook], inventory);
  const plan = planSvg(r, 0);
  assert.ok(!/NaN|undefined/.test(plan.markup));
  assert.ok(plan.markup.includes('4 × 5 m') && plan.markup.includes('4 × 4 m'));
  const scene = buildScene(r, (id) => id, null);
  assert.ok(scene.boxes.every((b) => [...b.min, ...b.max].every(Number.isFinite)));
});

test("noto'g'ri reja xato matni beradi", () => {
  assert.strictEqual(calculate([{ ...notebook, cols: [400, 0, 400] }], inventory).errors.length, 1);
  assert.strictEqual(calculate([{ ...notebook, cells: [[false, false, false], [false, false, false]] }], inventory).errors.length, 1);
});
