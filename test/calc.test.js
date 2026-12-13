const test = require('node:test');
const assert = require('node:assert');
const { calculate } = require('../calc.js');

const panel = (id, w, h, qty, kind = 'panel') => ({ id, w, h, qty, kind });
const columnsWidth = (face) => face.columns.reduce((s, c) => s + c.width, 0);

/* Hech qachon ombordagidan ko'p ishlatilmaydi va tomon uzunligidan oshmaydi */
function assertValid(result, inventory) {
  for (const item of inventory) assert.ok(result.used.get(item.id) <= item.qty, `ombordan oshib ketdi: ${item.id}`);
  for (const face of result.faces) assert.ok(columnsWidth(face) <= face.L, 'uzunlikdan oshib ketdi');
}

test('devor ikki tomoni aniq yopiladi', () => {
  const inv = [panel('a', 60, 150, 100)];
  const r = calculate([{ type: 'devor', wall1: true, wall2: true, L: 600, H: 300, sides: 2 }], inv);
  assertValid(r, inv);
  assert.strictEqual(r.used.get('a'), 40);
  assert.strictEqual(r.missing, 0);
  assert.deepStrictEqual(r.shortage, []);
});

test('bir nechta razmerdan eng to\'g\'ri kombinatsiya tanlanadi', () => {
  // 100 = 50+50 (60 olinsa 40 qolib ketadi)
  const inv = [panel('a', 60, 150, 10), panel('b', 50, 150, 10)];
  const r = calculate([{ type: 'devor', wall1: true, wall2: true, L: 100, H: 150, sides: 1, orientation: 'tik' }], inv);
  assert.strictEqual(r.used.get('b'), 2);
  assert.strictEqual(r.used.get('a'), 0);
  assert.strictEqual(r.missing, 0);
});

test('past poydevorda apalavka yotqizib qo\'yiladi', () => {
  const inv = [panel('a', 60, 150, 100)];
  const r = calculate([{ type: 'devor', wall1: true, wall2: true, L: 600, H: 60, sides: 1 }], inv);
  assert.strictEqual(r.used.get('a'), 4);
  assert.ok(r.faces[0].columns.every((c) => c.pieces[0].turned));
});

test('qoldiq joy ikkinchi yo\'nalishda to\'ldiriladi', () => {
  const inv = [panel('a', 60, 150, 100)];
  const r = calculate([{ type: 'devor', wall1: true, wall2: true, L: 360, H: 60, sides: 1 }], inv);
  assert.strictEqual(columnsWidth(r.faces[0]), 360); // 2 ta yotiq + 1 ta tik
  assert.strictEqual(r.used.get('a'), 3);
});

test("ochiq joyda taxta emas, apalavka tik qo'yilib to'liq yopiladi", () => {
  /* 780 = 5 yotiq (750) + 30 taxta emas: 4 yotiq (600) + 3 tik (180) */
  const inv = [panel('a', 60, 150, 100)];
  const r = calculate([{ type: 'devor', L: 780, H: 60, sides: 1 }], inv);
  assert.strictEqual(r.missing, 0);
  assert.strictEqual(r.used.get('a'), 7);
});

test("70 sm ochiq joyga 60 + taxta emas, 35 + 35 tik", () => {
  const inv = [panel('a', 60, 120, 20), panel('b', 35, 120, 20)];
  const r = calculate([{ type: 'devor', L: 70, H: 60, sides: 1 }], inv);
  assert.deepStrictEqual(widths(r.faces[0]), [35, 35]);
  assert.strictEqual(r.faces[0].gaps.length, 0);
  assert.strictEqual(r.used.get('a'), 0);
});

test('ombor yetmasa qancha yetmasligi aytiladi', () => {
  const inv = [panel('a', 60, 150, 5)];
  const r = calculate([{ type: 'devor', wall1: true, wall2: true, L: 600, H: 150, sides: 1, orientation: 'tik' }], inv);
  assertValid(r, inv);
  assert.strictEqual(r.used.get('a'), 5);
  assert.deepStrictEqual(r.shortage, [{ id: 'a', more: 5 }]);
});

/* Videodagi qoida: devor t, ichki burchak 10 */
const stock = (ids) => [
  ...ids.map((w) => panel('p' + w, w, 60, 500)),
  panel('k', 10, 60, 100, 'burchak'),
  panel('t', 0, 60, 100, 'tashqi'),
];
const widths = (face) => face.columns.map((c) => c.width);
const named = (result, part) => result.faces.filter((f) => f.label.includes(part));

for (const t of [40, 30]) {
  test(`devor ${t}: burchakka ${t + 10}, tutashuvga ${t + 20}`, () => {
    const inv = stock([60, 50, 40, 30, 20]);
    const r = calculate([{ type: 'poydevor', A: 1000, B: 600, t, H: 60, nx: 1 }], inv);
    assertValid(r, inv);
    const corner = named(r, "burchak bo'lagi");
    assert.strictEqual(corner.length, 8);
    for (const f of corner) assert.deepStrictEqual(widths(f), [t + 10]);
    const junction = named(r, 'tutashuv');
    assert.strictEqual(junction.length, 2);
    for (const f of junction) assert.deepStrictEqual(widths(f), [t + 20]);
    assert.strictEqual(r.used.get('k'), 8);
    assert.strictEqual(r.used.get('t'), 4);
  });
}

test("ikki tomon ro'baro': joyi va terilishi bir xil", () => {
  const r = calculate([{ type: 'poydevor', A: 1200, B: 900, t: 40, H: 60, nx: 1, ny: 1 }], stock([60, 50, 40, 30, 20, 10]));
  const runs = r.faces.filter((f) => !/bo'lagi/.test(f.label));
  assert.strictEqual(runs.length % 2, 0);
  for (const face of runs) {
    const { x, z, ux, uz, nx, nz } = face.place;
    const mate = runs.find((o) => o !== face && o.place.ux === ux && o.place.uz === uz && o.place.nx === -nx && o.place.nz === -nz
      && o.place.x === x - nx * 40 && o.place.z === z - nz * 40);
    assert.ok(mate, `jufti yo'q: ${face.label}`);
    assert.deepStrictEqual(widths(mate), widths(face));
  }
  assert.strictEqual(r.hardware.unmatched, 0);
});

test("har tomon uzunligi to'liq: bo'laklar va burchaklar yig'indisi", () => {
  const r = calculate([{ type: 'poydevor', A: 1000, B: 600, t: 40, H: 60, nx: 1 }], stock([60, 50, 40, 30, 20, 10]));
  const outerTop = r.faces.filter((f) => f.place.nz === -1 && f.place.z === -300);
  assert.strictEqual(outerTop.reduce((s, f) => s + f.L, 0), 1000);
});

test("kerakli razmer yo'q bo'lsa kichiklari qo'shiladi", () => {
  const r = calculate([{ type: 'poydevor', A: 600, B: 500, t: 40, H: 60 }], stock([40, 30, 20, 10]));
  for (const f of named(r, "burchak bo'lagi")) {
    assert.strictEqual(widths(f).reduce((a, b) => a + b, 0), 50);
    assert.strictEqual(f.gaps.length, 0);
  }
});

test("taxta faqat iloji yo'q joyga", () => {
  /* ichki burchak faqat 4 ta burchakka yetadi, to'ldiruvchiga qolmaydi */
  const inv = [panel('p40', 40, 60, 500), panel('k', 10, 60, 4, 'burchak'), panel('t', 0, 60, 4, 'tashqi')];
  const r = calculate([{ type: 'poydevor', A: 600, B: 500, t: 40, H: 60 }], inv);
  for (const f of named(r, "burchak bo'lagi")) assert.deepStrictEqual(f.gaps, [{ w: 10, h: 60 }]);
});

test("ombor kam bo'lsa ham ikki tomon bir xil, qolgani taxta", () => {
  const inv = [panel('a', 40, 60, 1), panel('b', 20, 60, 2)];
  const r = calculate([{ type: 'devor', wall1: true, wall2: true, L: 40, H: 60 }], inv);
  assertValid(r, inv);
  assert.deepStrictEqual(widths(r.faces[0]), widths(r.faces[1]));
  assert.strictEqual(r.hardware.unmatched, 0);
});

test("toq qolgan eni bir xil donalar baribir juft bo'ladi", () => {
  const r = calculate([{ type: 'devor', wall1: true, wall2: true, L: 40, H: 60 }], [panel('a', 40, 60, 1), panel('b', 40, 120, 1)]);
  assert.strictEqual(r.missing, 0);
});

test('120x60: tik chokka 7 shtir, 3 tortqi', () => {
  const r = calculate([{ type: 'devor', wall1: true, wall2: true, L: 120, H: 120, t: 40, orientation: 'tik' }], [panel('a', 60, 120, 4)]);
  assert.strictEqual(r.hardware.pins, 7 * 2);
  assert.deepStrictEqual(r.hardware.ties, [{ length: 40, count: 3 }]);
});

test('120x60: ustma-ust chokka 3 shtir', () => {
  const r = calculate([{ type: 'devor', wall1: true, wall2: true, L: 60, H: 240, t: 40, orientation: 'tik' }], [panel('a', 60, 120, 4)]);
  assert.strictEqual(r.hardware.pins, 3 * 2);
  assert.deepStrictEqual(r.hardware.ties, []);
});

test("kolonna: shtir burchaklarga ham, tortqi yo'q", () => {
  const r = calculate([{ type: 'kolonna', a: 60, b: 60, H: 120 }], [panel('a', 60, 120, 4), panel('t', 0, 120, 4, 'tashqi')]);
  assert.strictEqual(r.hardware.pins, 4 * 2 * 7);
  assert.deepStrictEqual(r.hardware.ties, []);
});

test("uy poydevorida tortqi choklari to'liq ro'baro', uzunligi = qalinlik", () => {
  for (const t of [30, 40]) {
    const r = calculate([{ type: 'poydevor', A: 1200, B: 900, t, H: 60, nx: 1, ny: 1 }], stock([60, 50, 40, 30, 20, 10]));
    assert.strictEqual(r.hardware.unmatched, 0);
    assert.deepStrictEqual(r.hardware.ties.map((x) => x.length), [t]);
    assert.strictEqual(r.hardware.ties[0].count, r.hardware.tiePoints.length * 2);
  }
});

test("bog'lash sonini o'zgartirsa bo'ladi", () => {
  const parts = [{ type: 'devor', wall1: true, wall2: true, L: 120, H: 120, t: 40, orientation: 'tik' }];
  const r = calculate(parts, [panel('a', 60, 120, 4)], { pins: { 120: 5 }, ties: { 120: 2 } });
  assert.strictEqual(r.hardware.pins, 10);
  assert.strictEqual(r.hardware.ties[0].count, 2);
});

test("ichki o'lcham berilsa ikki qalinlik qo'shiladi", () => {
  const inv = stock([60, 50, 40, 30, 20, 10]);
  const outer = calculate([{ type: 'poydevor', A: 600, B: 500, t: 40, H: 60, ny: 1 }], inv);
  const inner = calculate([{ type: 'poydevor', A: 520, B: 420, innerA: true, innerB: true, t: 40, H: 60, ny: 1 }], inv);
  const mixed = calculate([{ type: 'poydevor', A: 520, B: 500, innerA: true, innerB: false, t: 40, H: 60, ny: 1 }], inv);
  for (const r of [inner, mixed]) {
    assert.deepStrictEqual([r.shapes[0].A, r.shapes[0].B], [600, 500]);
    assert.deepStrictEqual([...r.used], [...outer.used]);
  }
});

test('ichki burchak kiritilmasa yetmayotgani aytiladi', () => {
  const r = calculate([{ type: 'poydevor', A: 600, B: 500, t: 40, H: 60 }], [panel('a', 50, 60, 99)]);
  assert.strictEqual(r.openCorners, 8);
});

/* Devor uchlari: 120 balandlik, qalinligi 40 */
const wallStock = [panel('a', 60, 120, 100), panel('b', 40, 120, 10), panel('t', 0, 120, 10, 'tashqi')];
const wall = (extra) => calculate([{ type: 'devor', L: 600, H: 120, t: 40, orientation: 'tik', ...extra }], wallStock);

for (const [text, extra, ends] of [['ikkala uchi yopiq', {}, 2], ['bir uchi devorga taqalgan', { wall1: true }, 1], ['ikkala uchi taqalgan', { wall1: true, wall2: true }, 0]]) {
  test(`devor, ${text}: har yopiq uchga 40 lik apalavka va 2 tashqi burchak`, () => {
    const r = wall(extra);
    assert.strictEqual(r.used.get('b'), ends);
    assert.strictEqual(r.used.get('t'), 2 * ends);
    assert.strictEqual(r.used.get('a'), 20);
    assert.strictEqual(r.missing, 0);
  });
}

test('devor uchida tortqi yo\'q, shtir burchaklarga qo\'shiladi', () => {
  const closed = wall({});
  const open = wall({ wall1: true, wall2: true });
  assert.deepStrictEqual(closed.hardware.ties, open.hardware.ties);
  assert.strictEqual(closed.hardware.unmatched, 0);
  /* har uchda 4 ta tik chok (2 burchak x 2 tomoni), 7 tadan */
  assert.strictEqual(closed.hardware.pins - open.hardware.pins, 2 * 4 * 7);
});

test('uchi yopiladigan devorda qalinlik so\'raladi', () => {
  assert.strictEqual(calculate([{ type: 'devor', L: 600, H: 120 }], wallStock).errors.length, 1);
  assert.strictEqual(calculate([{ type: 'devor', L: 600, H: 120, sides: 1 }], wallStock).errors.length, 0);
});

/* 4.9 m devor: 4 ta 120 lik yotqizib 480, qolgan 10 sm */
const gapStock = [panel('a', 60, 120, 50), panel('b', 40, 120, 10), panel('t', 0, 120, 10, 'tashqi'), panel('k', 10, 120, 10, 'burchak')];
const gapWall = (extra) => calculate([{ type: 'devor', L: 490, H: 60, t: 40, ...extra }], gapStock);

test("10 sm bo'shliqqa ichki burchak qo'yiladi, taxta emas", () => {
  const r = gapWall({ wall2: true });
  assert.strictEqual(r.missing, 0);
  assert.strictEqual(r.used.get('k'), 2); // ikki tomonga bittadan
  assert.strictEqual(r.hardware.unmatched, 0);
});

test("to'ldiruvchi taqalgan uch tomonda turadi", () => {
  const long = (r) => r.faces.filter((f) => f.L === 490);
  for (const face of long(gapWall({ wall2: true }))) assert.strictEqual(face.columns[face.columns.length - 1].width, 10);
  for (const face of long(gapWall({ wall1: true }))) assert.strictEqual(face.columns[0].width, 10);
});

test("ichki burchak uzun devorni to'ldirib ketmaydi: bir tomonda bitta", () => {
  const r = calculate([{ type: 'devor', L: 400, H: 60, t: 40, wall1: true, wall2: true }], [panel('k', 10, 60, 100, 'burchak')]);
  assert.strictEqual(r.used.get('k'), 2); // ikki tomonga bittadan
});

test("ichki burchak faqat devorga taqalgan uchda: yopiq yoki ochiq uchda taxta qoladi", () => {
  const inv = [panel('a', 60, 120, 50), panel('b', 40, 120, 10), panel('t', 0, 120, 10, 'tashqi'), panel('k', 10, 120, 10, 'burchak')];
  const run = (extra) => calculate([{ type: 'devor', L: 490, H: 60, t: 40, ...extra }], inv);
  const closed = run({}); // ikkala uchi apalavka va burchak bilan yopiq
  assert.ok(closed.faces.filter((f) => f.L === 490).every((f) => f.columns.every((c) => !c.filler)));
  assert.strictEqual(closed.used.get('k'), 0);
  assert.deepStrictEqual(closed.faces.find((f) => f.L === 490).gaps, [{ w: 10, h: 60 }]);
  const right = run({ wall2: true }); // o'ng uch devorga taqalgan: burchak shu uchda
  assert.strictEqual(right.used.get('k'), 2);
  assert.ok(right.faces.filter((f) => f.L === 490).every((f) => f.columns[f.columns.length - 1].filler));
  const left = run({ wall1: true });
  assert.ok(left.faces.filter((f) => f.L === 490).every((f) => f.columns[0].filler));
});

test("ichki burchaklar bir-biriga ulanmaydi: bir tomonda bittadan", () => {
  const inv = [panel('a', 40, 150, 100), panel('k15', 15, 120, 10, 'burchak'), panel('k', 10, 120, 10, 'burchak'), panel('t', 0, 120, 4, 'tashqi')];
  for (const L of [485, 495, 505, 515]) {
    const r = calculate([{ type: 'devor', L, H: 60, t: 40, wall2: true }], inv);
    for (const face of r.faces) assert.ok(face.columns.filter((c) => c.filler).length <= 1, `${L}: ${widths(face)}`);
  }
});

test("uyda ichki burchak to'ldiruvchi bo'lmaydi: faqat burchaklarda", () => {
  const inv = [panel('p60', 60, 60, 500), panel('k', 10, 60, 200, 'burchak'), panel('t', 0, 60, 20, 'tashqi')];
  const r = calculate([{ type: 'poydevor', A: 470, B: 600, t: 40, H: 60, ny: 1 }], inv); // oraliq 370 = 6x60 + 10
  assert.ok(r.faces.every((f) => f.columns.every((c) => !c.filler)));
  const runs = r.faces.filter((f) => !f.special && f.gaps.length);
  assert.ok(runs.length > 0, "10 sm joy taxta bo'lib qoladi");
  assert.strictEqual(r.hardware.unmatched, 0);
});

test("60 balandlikka 40 + 40 qilib yotqizilmaydi", () => {
  const r = calculate([{ type: 'devor', L: 480, H: 60, sides: 1 }], [panel('a', 40, 150, 100)]);
  assert.strictEqual(r.missing, 0);
  assert.ok(r.faces[0].columns.every((c) => c.pieces.length === 1 && !c.pieces[0].turned));
});

test("40 + 20 bo'lsa 60 ga aniq yotqiziladi", () => {
  const r = calculate([{ type: 'devor', L: 450, H: 60, sides: 1 }], [panel('a', 40, 150, 100), panel('b', 20, 150, 100)]);
  assert.strictEqual(r.used.get('a'), 3);
  assert.strictEqual(r.used.get('b'), 3);
  assert.ok(r.faces[0].columns.every((c) => c.height === 60));
});

test("'faqat yotqizib' tanlansa 40 lik ustida bo'sh joy ko'rsatiladi, oshirilmaydi", () => {
  const r = calculate([{ type: 'devor', L: 450, H: 60, sides: 1, orientation: 'yotiq' }], [panel('a', 40, 150, 100)]);
  assert.strictEqual(r.used.get('a'), 3);
  assert.deepStrictEqual(r.faces[0].gaps, [{ w: 150, h: 20 }, { w: 150, h: 20 }, { w: 150, h: 20 }]);
});

for (const [pair, set] of [['40 + 30', [60, 40, 30, 25]], ['50 + 20', [60, 50, 30, 25, 20]], ['35 + 35', [60, 35, 30, 25]]]) {
  test(`70 sm qolsa 2 ta apalavka (${pair}), ichki burchaksiz`, () => {
    const inv = [...set.map((w) => panel('p' + w, w, 120, 20)), panel('k', 15, 120, 10, 'burchak'), panel('t', 0, 120, 10, 'tashqi')];
    const r = calculate([{ type: 'devor', L: 430, H: 60, t: 40, wall2: true }], inv);
    for (const face of r.faces.filter((f) => f.L === 430)) {
      assert.strictEqual(face.columns.length, 5, String(widths(face))); // 3 yotiq + 2
      assert.ok(face.columns.every((c) => !c.filler));
      assert.strictEqual(face.gaps.length, 0);
    }
  });
}

/* Qo'lda terish */
const handStock = [panel('a', 60, 120, 20), panel('b', 40, 120, 20), panel('c', 20, 120, 2)];
const handWall = (manual) => calculate([{ type: 'devor', L: 120, H: 120, t: 40, wall1: true, wall2: true, orientation: 'tik', manual }], handStock);
const upright = (...ids) => ids.map((id) => [{ id, turned: false }]);

test("qo'lda terilgan tomon saqlanadi va ombordan ayriladi", () => {
  const auto = handWall();
  const [front, back] = auto.faces;
  assert.strictEqual(front.mate, back.key);
  const r = handWall({ [front.key]: upright('b', 'b', 'b'), [back.key]: upright('b', 'b', 'b') });
  assert.strictEqual(r.used.get('b'), 6);
  assert.strictEqual(r.used.get('a'), 0);
  assert.ok(r.faces.every((f) => f.manual && f.missing === undefined && f.gaps.length === 0));
});

test("faqat bir tomon qo'lda bo'lsa, ikkinchisi avtomatik", () => {
  const { faces } = handWall();
  const r = handWall({ [faces[0].key]: upright('b', 'b', 'b') });
  const [hand, other] = [r.faces.find((f) => f.manual), r.faces.find((f) => !f.manual)];
  assert.deepStrictEqual(widths(hand), [40, 40, 40]);
  assert.deepStrictEqual(widths(other), [60, 60]);
  assert.ok(r.hardware.unmatched > 0, "choklar ro'baro' emasligi aytiladi");
});

test("qo'lda ombordagidan ko'p qo'yilsa yetmasligi aytiladi, joy bo'sh qolsa taxta", () => {
  const { faces } = handWall();
  const r = handWall({ [faces[0].key]: upright('c', 'c', 'c', 'c', 'c'), [faces[1].key]: upright('a') });
  assert.deepStrictEqual(r.shortage, [{ id: 'c', more: 3 }]);
  assert.deepStrictEqual(r.faces[0].gaps.concat(r.faces[1].gaps).map((g) => g.w).sort(), [20, 60]);
});

test("ombordan o'chirilgan apalavkali qo'lda terish bekor bo'ladi", () => {
  const { faces } = handWall();
  const r = handWall({ [faces[0].key]: upright('yoq') });
  assert.ok(r.faces.every((f) => !f.manual));
});

test('plita chegaradan chiqmaydi', () => {
  const inv = [panel('a', 100, 100, 50)];
  const r = calculate([{ type: 'plita', A: 350, B: 250 }], inv);
  assert.strictEqual(r.used.get('a'), 6);
  assert.ok(r.faces[0].columns.every((c) => c.height <= 250));
});

test('kolonna', () => {
  const inv = [panel('a', 40, 150, 100)];
  const r = calculate([{ type: 'kolonna', a: 40, b: 40, H: 300, count: 3 }], inv);
  assert.strictEqual(r.used.get('a'), 24);
});

test('bo\'sh ombor va to\'ldirilmagan qism xato bermaydi', () => {
  const r = calculate([{ type: 'devor', wall1: true, wall2: true, L: 100, H: 100 }, { type: 'plita' }], []);
  assert.strictEqual(r.errors.length, 1);
  assert.strictEqual(r.missing, r.total);
});

test('tor apalavkalar avval kolonnaga beriladi', () => {
  const inv = [panel('a', 60, 150, 10), panel('b', 30, 150, 8)];
  const r = calculate([
    { type: 'devor', wall1: true, wall2: true, L: 630, H: 300, sides: 1 },
    { type: 'kolonna', a: 30, b: 30, H: 300, count: 1 },
  ], inv);
  const column = r.faces.filter((f) => f.L === 30);
  assert.ok(column.every((f) => f.gaps.length === 0), 'kolonna ochiq qoldi');
});

test('katta obyekt tez hisoblanadi', () => {
  const inv = [60, 55, 50, 45, 40, 35, 30, 25, 20, 15].map((w, i) => panel('p' + i, w, 150, 200));
  const started = Date.now();
  const r = calculate([{ type: 'poydevor', A: 4000, B: 2500, t: 40, H: 300, nx: 4, ny: 2 }], inv);
  assertValid(r, inv);
  assert.ok(Date.now() - started < 5000, `${Date.now() - started} ms`);
});
