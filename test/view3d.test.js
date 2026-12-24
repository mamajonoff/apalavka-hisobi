const test = require('node:test');
const assert = require('node:assert');
const { calculate } = require('../calc.js');
const { buildScene, COLORS } = require('../view3d.js');

const item = (id, kind, w, h, qty) => ({ id, kind, w, h, qty });
const inventory = [
  item('p', 'panel', 40, 150, 200),
  item('q', 'panel', 60, 60, 500),
  item('t', 'tashqi', 0, 150, 100),
  item('s', 'tashqi', 0, 60, 4),
  item('i', 'burchak', 20, 60, 100),
];

test('har kolonnaga 4 ta tashqi burchak, balandlik bo\'yicha ulanadi', () => {
  const r = calculate([{ type: 'kolonna', a: 40, b: 40, H: 300, count: 3 }], inventory);
  assert.strictEqual(r.used.get('t'), 3 * 4 * 2);
  assert.strictEqual(r.used.get('p'), 3 * 4 * 2);
  assert.strictEqual(r.openCorners, 0);
});

test('tashqi burchak yetmasa aytiladi', () => {
  const r = calculate([{ type: 'kolonna', a: 40, b: 40, H: 300 }], [inventory[0], item('t', 'tashqi', 0, 150, 6)]);
  assert.strictEqual(r.openCorners, 1);
  assert.deepStrictEqual(r.shortage, [{ id: 't', more: 2 }]);
});

test('3D kolonna: hamma detal beton atrofida, ichiga kirmaydi', () => {
  const r = calculate([{ type: 'kolonna', a: 40, b: 40, H: 300 }], inventory);
  const scene = buildScene(r, (id) => id, null);
  assert.ok(scene.picks.length >= 8 + 8);
  assert.ok(scene.max[1] === 299.8 || scene.max[1] <= 300);
  const cx = (scene.min[0] + scene.max[0]) / 2;
  const cz = (scene.min[2] + scene.max[2]) / 2;
  for (const box of scene.boxes) {
    if (box.color === COLORS.floor || box.color === COLORS.concrete) continue; // yer va beton izi
    const insideX = box.max[0] > cx - 19 && box.min[0] < cx + 19;
    const insideZ = box.max[2] > cz - 19 && box.min[2] < cz + 19;
    assert.ok(!(insideX && insideZ), `beton ichida: ${JSON.stringify(box)}`);
  }
});

test('3D uy poydevori: ichki apalavkalar xona ichida qoladi', () => {
  const r = calculate([{ type: 'poydevor', A: 600, B: 480, t: 40, H: 60, nx: 1 }], inventory);
  const scene = buildScene(r, (id) => id, 0);
  const width = scene.max[0] - scene.min[0];
  const depth = scene.max[2] - scene.min[2];
  assert.ok(width > 600 && width < 630, `eni ${width}`);
  assert.ok(depth > 480 && depth < 510, `chuqurligi ${depth}`);
  assert.ok(scene.boxes.some((b) => b.color === COLORS.inner));
  assert.ok(scene.boxes.some((b) => b.color === COLORS.outer));
});

test('3D dagi sanoq hisobdagi sarf bilan bir xil', () => {
  const r = calculate([
    { type: 'kolonna', a: 40, b: 40, H: 300, count: 2 },
    { type: 'poydevor', A: 600, B: 480, t: 40, H: 60, nx: 1 },
  ], inventory);
  const scene = buildScene(r, (id) => id, null, () => [1, 0, 0]);
  for (const [id, used] of r.used) assert.strictEqual(scene.counts.get(id) || 0, used, id);
  assert.ok(scene.labels.length >= r.faces.length);
});

test('3D hamma turdagi ishlar birga yig\'iladi', () => {
  const r = calculate([
    { type: 'devor', wall1: true, wall2: true, L: 400, H: 300 },
    { type: 'plita', A: 300, B: 200 },
    { type: 'devor', wall1: true, wall2: true },
    { type: 'kolonna', a: 40, b: 40, H: 150, count: 9 },
  ], inventory);
  const scene = buildScene(r, (id) => id, null);
  assert.ok(scene.boxes.every((b) => [...b.min, ...b.max].every(Number.isFinite)));
  assert.strictEqual(r.shapes.length, 3);
});

test("ko'rsatma: ichki burchakdan boshlanadi, kamera va belgilar qadamlar bo'yicha, hamma detal oxirida joyida", () => {
  const { guide } = require('../view3d.js');
  const stock = [...inventory, { id: 'tq', kind: 'tortqi', w: 0, h: 40, qty: 99 }];
  const r = calculate([{ type: 'devor', form: 'g', L1: 400, L2: 300, t: 40, H: 120, pipes: 'hv' }], stock);
  const scene = buildScene(r, (id) => id, null);
  const overview = { target: [0, 50, 0], distance: 900, yaw: 0.6, pitch: 0.3 };
  const g = guide(scene, overview);
  assert.strictEqual(g.steps[0].title, 'Ichki burchak');
  assert.deepStrictEqual(g.steps.map((s) => s.title).slice(-1), ['Tayyor']);
  assert.ok(g.steps.some((s) => s.title === 'Tortqi') && g.steps.some((s) => s.title === 'Shtir va pona'));
  /* hech qaysi detal boshida ko'rinmaydi, oxirida hammasi joyida */
  const moving = scene.boxes.filter((b) => b.group);
  assert.ok(moving.length > 100);
  assert.ok(moving.every((b) => g.reveal(0)(b) === null));
  assert.ok(moving.every((b) => { const m = g.reveal(g.duration)(b); return m && m.every((v) => Math.abs(v) < 1e-9); }));
  /* ichki burchak birinchi kelgan detal */
  const innerStep = g.steps[0];
  const firstShown = moving.filter((b) => g.reveal(innerStep.t1)(b)).map((b) => b.kind);
  assert.ok(firstShown.includes('inner') && !firstShown.includes('tie'));
  for (let t = 0; t <= g.duration; t += 2.5) {
    const cam = g.camera(t);
    assert.ok(Number.isFinite(cam.distance) && cam.target.every(Number.isFinite) && Number.isFinite(cam.yaw));
  }
  assert.ok(g.callouts(g.steps[0].t0 + 2).length === 1);
});
