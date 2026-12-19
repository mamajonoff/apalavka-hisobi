const test = require('node:test');
const assert = require('node:assert');
const { calculate, defaultPins, pricing } = require('../calc.js');
const { buildScene, planSvg } = require('../view3d.js');

const panel = (w, h = 120) => ({ id: 'p' + w, kind: 'panel', w, h, qty: 200 });
const inventory = [
  ...[60, 50, 40, 30, 20].map((w) => panel(w)),
  { id: 'k', kind: 'burchak', w: 10, h: 120, qty: 100 },
  { id: 't', kind: 'tashqi', w: 0, h: 120, qty: 100 },
];
const wall = (extra) => calculate([{ type: 'devor', L: 600, H: 240, t: 40, wall1: true, wall2: true, orientation: 'tik', ...extra }], inventory);
const normals = (r) => r.faces.map((f) => f.place.nz).sort();
const count = (r, kind) => r.corners.filter((c) => c.kind === kind).length;

test('to\'g\'ri devor: ikki tomonli va bir tomonli (1- yoki 2-tomon)', () => {
  assert.deepStrictEqual(normals(wall()), [-1, 1]);
  assert.deepStrictEqual(normals(wall({ mode: 'inner' })), [1]);
  assert.deepStrictEqual(normals(wall({ mode: 'outer' })), [-1]);
  assert.deepStrictEqual(normals(wall({ sides: 1 })), [1]); // eski yozuv
});

test('bir tomonli devorda tortqi va juftlash yo\'q', () => {
  const r = wall({ mode: 'outer' });
  assert.deepStrictEqual(r.hardware.ties, []);
  assert.strictEqual(r.hardware.unmatched, 0);
  assert.strictEqual(r.missing, 0);
});

test('pastki 240 bir tomonli, tepasida 60 ikki tomonli: qatlamlar va tortqi balandligi', () => {
  const r = wall({ mode: 'inner', up: [{ H: 60, mode: 'both' }] });
  const at = (layer) => r.faces.filter((f) => f.place.layer === layer);
  assert.strictEqual(at(0).length, 1);
  assert.strictEqual(at(0)[0].H, 240);
  assert.strictEqual(at(1).filter((f) => !f.special).length, 2);
  assert.ok(at(1).every((f) => f.place.y === 240 && f.H === 60));
  assert.strictEqual(r.shapes[0].H, 300);
  /* tortqi faqat ikki tomonli qatlamda: 240 dan 300 gacha */
  const heights = r.hardware.tiePoints.flatMap((t) => t.heights);
  assert.ok(heights.length > 0);
  assert.ok(heights.every((y) => y > 240 && y < 300), heights.join());
  assert.strictEqual(r.hardware.unmatched, 0);
  assert.strictEqual(r.missing, 0);
});

test("qatlamlar orasidagi yotiq chokka shtir-pona qo'shiladi", () => {
  const layered = wall({ mode: 'inner', up: [{ H: 60, mode: 'both' }] });
  const bottom = wall({ mode: 'inner' });
  const top = wall({ H: 60 });
  /* yuqori qatlamning pastki qatlam bilan bir yuzdagi (1-tomon) apalavkalari pastdan ulanadi */
  const shared = layered.faces
    .filter((f) => f.place.layer === 1 && f.place.nz === 1 && !f.special)
    .flatMap((f) => f.columns.map((c) => defaultPins(c.width)))
    .reduce((a, b) => a + b, 0);
  assert.ok(shared > 0);
  assert.strictEqual(layered.hardware.pins, bottom.hardware.pins + top.hardware.pins + shared);
});

test('devor uchi faqat ikki tomonli qatlamda yopiladi', () => {
  const r = wall({ wall1: false, wall2: false, mode: 'inner', up: [{ H: 60, mode: 'both' }] });
  const caps = r.faces.filter((f) => f.label.includes('devor uchi'));
  assert.strictEqual(caps.length, 2);
  assert.ok(caps.every((f) => f.place.layer === 1 && f.place.y === 240));
  const angles = r.corners.filter((c) => c.kind === 'tashqi');
  assert.strictEqual(angles.length, 4);
  assert.ok(angles.every((c) => c.y === 240 && c.H === 60));
  assert.strictEqual(r.shapes[0].ends, 2);
});

test('qatlam balandligi kiritilmasa xato', () => {
  assert.strictEqual(wall({ up: [{ H: 0, mode: 'both' }] }).errors.length, 1);
});

test('Г devor: faqat tashqi yoki faqat ichki yuzga qolip', () => {
  const g = (extra) => calculate([{ type: 'devor', form: 'g', L1: 400, L2: 300, t: 40, H: 120, ...extra }], inventory);
  const both = g();
  const outer = g({ mode: 'outer' });
  const inner = g({ mode: 'inner' });
  assert.strictEqual(outer.faces.length, 2);
  assert.strictEqual(inner.faces.length, 2);
  assert.deepStrictEqual([count(outer, 'tashqi'), count(outer, 'ichki')], [1, 0]); // tashqi burchakdagi 1 ta burchak
  assert.deepStrictEqual([count(inner, 'tashqi'), count(inner, 'ichki')], [0, 1]); // botiq burchakdagi 1 ta ichki burchak
  /* tashqi yuzlar: tashqi burchakdan uzoqlashadigan tomonda (markazdan uzoq) */
  assert.ok(outer.faces.every((f) => f.label.includes('tashqi tomon')));
  assert.ok(inner.faces.every((f) => f.label.includes('ichki tomon')));
  assert.ok(both.faces.length > outer.faces.length + inner.faces.length);
  for (const r of [outer, inner]) {
    assert.deepStrictEqual(r.hardware.ties, []);
    assert.strictEqual(r.missing, 0);
  }
});

test('Г devor: pastki 240 tashqi tomonli, tepada 60 ikki tomonli', () => {
  const r = calculate([{ type: 'devor', form: 'g', L1: 400, L2: 300, t: 40, H: 240, mode: 'outer', up: [{ H: 60, mode: 'both' }] }], inventory);
  assert.strictEqual(r.errors.length, 0);
  assert.ok(r.faces.filter((f) => f.place.layer === 0).every((f) => f.label.includes('tashqi tomon')));
  assert.ok(r.hardware.tiePoints.length > 0 && r.hardware.tiePoints.every((t) => t.heights.every((y) => y > 240)));
  assert.strictEqual(r.hardware.unmatched, 0);
});

test('uy: faqat ichki yoki faqat tashqi yuzlarga qolip', () => {
  const house = { type: 'reja', H: 120, cols: [400, 400], vw: [40, 40, 40], rows: [500], hw: [40, 40], cells: [[true, true]], open: [] };
  const run = (extra) => calculate([{ ...house, ...extra }], inventory);
  const inner = run({ mode: 'inner' });
  const outer = run({ mode: 'outer' });
  assert.strictEqual(inner.faces.length, 8); // 2 xona x 4 devor
  assert.deepStrictEqual([count(inner, 'tashqi'), count(inner, 'ichki')], [0, 8]);
  assert.strictEqual(outer.faces.length, 4); // 4 ta tashqi devor
  assert.deepStrictEqual([count(outer, 'tashqi'), count(outer, 'ichki')], [4, 0]);
  assert.ok(run({}).faces.length > inner.faces.length + outer.faces.length);
});

test('uy: pastki qatlam tashqi tomonli, tepasi ikki tomonli', () => {
  const house = { type: 'reja', H: 200, mode: 'outer', up: [{ H: 60, mode: 'both' }], cols: [400], vw: [40, 40], rows: [500], hw: [40, 40], cells: [[true]], open: [] };
  const r = calculate([house], inventory);
  assert.strictEqual(r.errors.length, 0);
  assert.strictEqual(r.shapes[0].H, 260);
  assert.strictEqual(r.faces.filter((f) => f.place.layer === 0).length, 4);
  assert.ok(r.faces.filter((f) => f.place.layer === 1).length > 4);
  assert.strictEqual(r.hardware.unmatched, 0);
});

test("qatlamli devorning 3D va tepadan chizmasi xatosiz, tepasi qatlamlar yig'indisidan past emas", () => {
  const r = wall({ mode: 'inner', up: [{ H: 60, mode: 'both' }], wall1: false, wall2: false, t: 40 });
  const plan = planSvg(r, 0);
  assert.ok(!/NaN|undefined/.test(plan.markup));
  const scene = buildScene(r, (id) => id, null);
  assert.ok(scene.boxes.every((b) => [...b.min, ...b.max].every(Number.isFinite)));
  /* 120 lik apalavka va burchak 60 lik qatlamdan tepaga chiqib turadi, lekin 300 dan pastga tushmaydi */
  const top = Math.max(...scene.boxes.map((b) => b.max[1]));
  assert.ok(top >= 299.5, `balandlik ${top}`);
});

test("qo'lda terish yuqori qatlam yuzida ham saqlanadi", () => {
  const base = wall({ mode: 'inner', up: [{ H: 60, mode: 'both' }] });
  const face = base.faces.find((f) => f.place.layer === 1 && f.place.nz === 1 && !f.special);
  const manual = { [face.key]: [[{ id: 'p20', turned: false }]] };
  const r = wall({ mode: 'inner', up: [{ H: 60, mode: 'both' }], manual });
  const hand = r.faces.find((f) => f.manual);
  assert.ok(hand && hand.place.layer === 1);
  assert.strictEqual(hand.columns.length, 1);
  assert.notStrictEqual(face.key, base.faces.find((f) => f.place.layer === 0).key);
});

test("kolonna: ro'baro' yuzlarning bir joyidagi chokdan tortqi o'tadi", () => {
  const stock = [...inventory, ...[120, 200].map((h) => ({ id: 'tq' + h, kind: 'tortqi', w: 0, h, qty: 50 }))];
  const r = calculate([{ type: 'kolonna', a: 200, b: 120, H: 120, tieMode: 'both' }], stock);
  assert.strictEqual(r.errors.length, 0);
  assert.strictEqual(r.hardware.unmatched, 0);
  assert.ok(r.hardware.tiePoints.length > 0);
  const along = (axis) => r.hardware.tiePoints.filter((t) => t.axis === axis).map((t) => Math.abs(t.from - t.to));
  assert.ok(along('x').every((len) => len === 120)); // 200 tomonidagi chokdan 120 kesim bo'ylab
  assert.ok(along('z').every((len) => len === 200));
  assert.deepStrictEqual(r.hardware.noTie, []);
});

test("omborda uzunligi yo'q tortqi qo'yilmaydi", () => {
  const stock = [...inventory, { id: 'tq120', kind: 'tortqi', w: 0, h: 120, qty: 50 }];
  const r = calculate([{ type: 'kolonna', a: 200, b: 120, H: 120, tieMode: 'both' }], stock);
  assert.ok(r.hardware.tiePoints.length > 0);
  assert.ok(r.hardware.tiePoints.every((t) => Math.abs(t.from - t.to) === 120));
  assert.deepStrictEqual(r.hardware.ties.map((t) => t.length), [120]);
  assert.ok(r.hardware.noTie.length === 1 && r.hardware.noTie[0].length === 200 && r.hardware.noTie[0].joints > 0);
  /* omborga tortqi kiritilmagan bo'lsa ham doimiy razmerlardan tashqari (150, 200) qo'yilmaydi */
  const none = calculate([{ type: 'kolonna', a: 150, b: 200, H: 120, tieMode: 'both' }], inventory);
  assert.deepStrictEqual(none.hardware.ties, []);
  assert.ok(none.hardware.noTie.length === 2);
});

test("kolonna: sukut bo'yicha tortqi parallel, faqat qisqa kesim bo'ylab", () => {
  const stock = [...inventory, ...[120, 200].map((h) => ({ id: 'tq' + h, kind: 'tortqi', w: 0, h, qty: 50 }))];
  const r = calculate([{ type: 'kolonna', a: 200, b: 120, H: 120 }], stock);
  assert.ok(r.hardware.tiePoints.length > 0);
  assert.ok(r.hardware.tiePoints.every((t) => t.axis === 'x' && Math.abs(t.from - t.to) === 120));
  assert.deepStrictEqual(r.hardware.ties.map((t) => t.length), [120]);
  assert.strictEqual(r.hardware.unmatched, 0);
  /* ikkala yo'nalishda: ikkinchi yo'nalish tortqilari birinchisidan boshqa balandlikda */
  const both = calculate([{ type: 'kolonna', a: 200, b: 120, H: 120, tieMode: 'both' }], stock);
  const hs = (axis) => both.hardware.tiePoints.filter((t) => t.axis === axis).flatMap((t) => t.heights);
  assert.ok(hs('x').length && hs('z').length);
  assert.ok(hs('x').every((x) => hs('z').every((z) => Math.abs(x - z) >= 3)));
});

test("kolonna + devor: devor kolonnaga ulanadi, 10 sm li ichki burchaklar, tortqi faqat devorda", () => {
  const stock = [...inventory, panel(10), { id: 'tq40', kind: 'tortqi', w: 0, h: 40, qty: 99 }];
  const r = calculate([{ type: 'karkas', a: 60, b: 60, t: 40, S: 300, N: 2, H: 240 }], stock);
  assert.strictEqual(r.errors.length, 0);
  assert.strictEqual(r.missing, 0);
  assert.strictEqual(count(r, 'tashqi'), 8); // har kolonnada 4 ta
  assert.strictEqual(count(r, 'ichki'), 4); // devor-kolonna tutashuvida 2 tadan, 2 tomondan
  assert.ok(r.corners.filter((c) => c.kind === 'ichki').every((c) => c.size === 10));
  assert.ok(r.hardware.tiePoints.length > 0);
  assert.deepStrictEqual(r.hardware.ties.map((t) => t.length), [40]);
  assert.strictEqual(r.hardware.unmatched, 0);
  const scene = buildScene(r, (id) => id, null);
  assert.ok(scene.boxes.every((b) => [...b.min, ...b.max].every(Number.isFinite)));
  assert.ok(!/NaN|undefined/.test(planSvg(r, 0).markup));
  /* devor kolonnaning bir yuziga tekis bo'lsa ham xatosiz */
  for (const align of ['1', '2']) {
    const flush = calculate([{ type: 'karkas', a: 60, b: 60, t: 40, S: 300, N: 3, H: 120, align }], stock);
    assert.strictEqual(flush.errors.length, 0);
    assert.ok(flush.faces.length > 0);
  }
  assert.strictEqual(calculate([{ type: 'karkas', a: 60, b: 60, t: 80, S: 300, N: 2, H: 120 }], stock).errors.length, 1);
});

test("monolit kolonna-devor tepasida: kontur, balandlik va chetiga tik qolip", () => {
  const stock = [...inventory, panel(10), panel(120), { id: 'tq40', kind: 'tortqi', w: 0, h: 40, qty: 99 }];
  const frame = { type: 'karkas', a: 60, b: 60, t: 40, S: 300, N: 2, H: 240 };
  const r = calculate([frame, { type: 'plita', onto: 0, rim: true, T: 20 }], stock);
  assert.strictEqual(r.errors.length, 0, r.errors.join());
  const slab = r.shapes.find((s) => s.type === 'plita');
  assert.deepStrictEqual([slab.A, slab.B, slab.y0, slab.onto], [420, 60, 240, 0]);
  const rim = r.faces.filter((f) => f.place.part === 1 && f.place.rim);
  assert.strictEqual(rim.length, 4);
  assert.ok(rim.every((f) => f.place.y === 240 && f.H === 20));
  assert.strictEqual(r.corners.filter((c) => c.part === 1).length, 4);
  /* qo'lda o'lcham: pastdagi konturga bog'liq emas */
  const own = calculate([frame, { type: 'plita', onto: 0, size: 'qol', A: 500, B: 200 }], stock);
  assert.deepStrictEqual([own.shapes[1].A, own.shapes[1].B, own.shapes[1].y0], [500, 200, 240]);
  /* 3D: monolit pastdagi qismning markazida, balandligida */
  const scene = buildScene(r, (id) => id, null);
  assert.ok(scene.boxes.every((b) => [...b.min, ...b.max].every(Number.isFinite)));
  assert.ok(Math.max(...scene.boxes.map((b) => b.max[1])) >= 260);
  assert.ok(!/NaN|undefined/.test(planSvg(r, 1).markup));
  /* yerda alohida monolit o'zgarmaydi */
  const alone = calculate([{ type: 'plita', A: 400, B: 300 }], stock);
  assert.strictEqual(alone.faces.length, 1);
  assert.strictEqual(calculate([{ type: 'plita', onto: 5, A: 100, B: 100 }], stock).errors.length, 1);
});

test("regil: kolonnalar tepasida, ikki uzun yoni tortqi bilan tortiladi, tepasida monolit", () => {
  const stock = [...inventory, panel(10), panel(120), { id: 'tq30', kind: 'tortqi', w: 0, h: 30, qty: 99 }, { id: 'tq60', kind: 'tortqi', w: 0, h: 60, qty: 99 }];
  const frame = { type: 'karkas', a: 60, b: 60, t: 40, S: 300, N: 2, H: 240 };
  const beam = { type: 'plita', beam: true, onto: 0, size: 'qol', A: 420, B: 30, T: 60 };
  const r = calculate([frame, beam, { type: 'plita', onto: 1, size: 'qol', A: 500, B: 300, rim: true, T: 20 }], stock);
  assert.strictEqual(r.errors.length, 0, r.errors.join());
  const [, b, slab] = r.shapes;
  assert.deepStrictEqual([b.y0, b.beam, slab.y0], [240, true, 300]); // monolit regil ustida
  const sides = r.faces.filter((f) => f.place.part === 1 && f.place.rim);
  assert.strictEqual(sides.length, 2);
  assert.ok(sides.every((f) => f.H === 60 && f.place.y === 240));
  assert.strictEqual(r.corners.filter((c) => c.part === 1).length, 0);
  const own = r.hardware.tiePoints.filter((t) => t.part === 1);
  assert.ok(own.length > 0 && own.every((t) => Math.abs(t.from - t.to) === 30));
  const scene = buildScene(r, (id) => id, null);
  assert.ok(scene.boxes.every((x) => [...x.min, ...x.max].every(Number.isFinite)));
});

test("truba: qismda tanlangan joyga, qator chetlarida va uchlarda; ombor uzunligidan kesiladi; ilgaklar", () => {
  const trubas = [300].map((h) => ({ id: 'tr' + h, kind: 'truba', w: 0, h, qty: 50 }));
  const part = (extra) => ({ type: 'devor', L: 600, H: 240, t: 40, wall1: true, wall2: true, ...extra });
  const hv = calculate([part({ pipes: 'hv' })], [...inventory, ...trubas]).hardware.pipes;
  /* 2 yuz x 2 qator x 2 truba = 8 gorizontal; har yuzning 2 uchida tik truba = 4 */
  assert.strictEqual(hv.horizontal, 8);
  assert.strictEqual(hv.vertical, 4);
  /* 600 li yuz = 2 ta 300 lik, 240 balandlik = 1 ta 300 lik */
  assert.deepStrictEqual(hv.byLength, [{ length: 300, count: 8 * 2 + 4 }]);
  /* 300 lik bo'lakka 4 ta ilgak: gorizontal 16 bo'lak, tik 4 bo'lak (240 / 75 = 4) */
  assert.strictEqual(hv.bigHooks, 16 * 4);
  assert.strictEqual(hv.smallHooks, 4 * 4);
  assert.ok(hv.segments.every((seg) => Number.isFinite(seg.y1) && Number.isFinite(seg.x1) && seg.hooks >= 2));
  /* faqat gorizontal yoki faqat tik */
  const onlyH = calculate([part({ pipes: 'h' })], [...inventory, ...trubas]).hardware.pipes;
  assert.deepStrictEqual([onlyH.horizontal, onlyH.vertical, onlyH.smallHooks], [8, 0, 0]);
  const onlyV = calculate([part({ pipes: 'v' })], [...inventory, ...trubas]).hardware.pipes;
  assert.deepStrictEqual([onlyV.horizontal, onlyV.vertical, onlyV.bigHooks], [0, 4, 0]);
  /* tanlanmagan bo'lsa umuman hisoblanmaydi; ombor bo'sh bo'lsa 3 m deb olinadi */
  assert.strictEqual(wall().hardware.pipes, null);
  const bare = calculate([part({ pipes: 'hv' })], inventory).hardware.pipes;
  assert.ok(bare.assumed && bare.byLength[0].length === 300);
  /* narx: truba va ilgaklar */
  const price = pricing(calculate([part({ pipes: 'hv' })], [...inventory, ...trubas]), [...inventory, ...trubas], { 'truba:0:300': { price: 100, kg: 2 }, 'ilgak_katta:0:0': { price: 10, kg: 0.5 } });
  assert.ok(price.lines.some((line) => line.kind === 'truba' && line.count === 20 && line.sum === 2000));
  assert.ok(price.lines.some((line) => line.kind === 'ilgak_katta' && line.count === 64 && line.sum === 640));
});
