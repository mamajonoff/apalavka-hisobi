/*
 * Apalavka hisoblash mantiqi. Barcha ichki o'lchamlar santimetrda.
 *
 * Uy poydevorida terish tartibi (c — ichki burchak, odatda 10; t — devor qalinligi):
 *   - tashqi burchakda tashqi tomonga ikkala yoqqa (t + c) apalavka;
 *   - ichki devor tutashgan joyda tashqi tomonga (t + 2c) apalavka;
 *   - qolgan oraliqda devorning ikki tomoniga bir xil apalavkalar ro'baro' qo'yiladi;
 *   - kerakli razmer bo'lmasa kichiklari qo'shiladi, taxta faqat iloji yo'q joyga;
 *   - ortib qolgan ichki burchak 10 sm bo'shliqni faqat apalavka mavjud devorga taqalib
 *     tugaydigan uchda yopadi; ochiq joyda taxta emas, apalavka tik qo'yilib to'ldiriladi;
 *     ichki burchak boshqa ichki burchakka ulanmaydi (bir tomonda bittadan);
 *   - yotqizilgan apalavkalar betondan oshadigan qilib ustma-ust terilmaydi.
 */
(function (root) {
  'use strict';

  const UNLIMITED = 1e6;
  const MAX_FILLERS = 1; // ichki burchaklar bir-biriga ulanmaydi: bir tomonda bitta
  const DEFAULT_INNER = 10;
  const DEFAULT_WALL = 20; // devor qalinligi kiritilmaganda chizma uchun
  /* Mavjud tortqi uzunliklari: devor qalinligi bilan bir xil */
  const TIE_SIZES = [15, 20, 25, 30, 35, 40, 50, 60, 70, 80, 90, 100, 110, 120];
  /* Chok uzunligiga qarab dona soni. 60 va 120 (shtir) hamda 120 (tortqi) aniq, qolgani taxmin */
  const defaultPins = (length) => Math.max(2, Math.round(length / 15) - 1);
  const defaultTies = (length) => Math.max(1, Math.round(length / 40));

  function gcd(a, b) {
    while (b) [a, b] = [b, a % b];
    return a;
  }

  /*
   * Bitta ustun: berilgan balandliklardan (eni bir xil) ustma-ust terish.
   * Devorda beton balandligidan oshsa bo'ladi (eng kam oshiq), plitada oshmaydi.
   */
  function bestStack(options, target, mayExceed) {
    const maxH = Math.max(...options.map((o) => o.h));
    const cap = mayExceed ? target + maxH : target;
    const dp = new Array(cap + 1).fill(null);
    dp[0] = [];

    for (const o of options) {
      const limit = Math.min(o.qty, Math.ceil(cap / o.h));
      for (let i = 0; i < limit; i++) {
        for (let s = cap; s >= o.h; s--) {
          const prev = dp[s - o.h];
          if (prev && (!dp[s] || prev.length + 1 < dp[s].length)) {
            dp[s] = prev.concat(o);
          }
        }
      }
    }

    if (mayExceed) {
      for (let s = target; s <= cap; s++) if (dp[s]) return { height: s, pieces: dp[s] };
    }
    for (let s = Math.min(target, cap); s > 0; s--) if (dp[s]) return { height: s, pieces: dp[s] };
    return null;
  }

  /*
   * Yotqizilgan apalavkalar: balandlikka aniq teng terish (masalan 40 + 20 = 60) yoki bitta o'zi
   * yetadigan apalavka. 40 + 40 = 80 kabi oshirib terilmaydi. partial: kam chiqishga ruxsat.
   */
  function lyingStack(options, H, partial) {
    const under = bestStack(options, H, false);
    if (under && under.height === H) return under;
    const single = options.filter((o) => o.h >= H).sort((a, b) => a.h - b.h)[0];
    if (single) return { height: single.h, pieces: [single] };
    return partial ? under : null;
  }

  /* Shu en uchun ombordan ketma-ket nechta ustun yig'ish mumkin */
  function buildColumns(width, options, L, H, mayExceed, partial) {
    const left = options.map((o) => ({ ...o }));
    const columns = [];
    const filler = Boolean(options[0].filler);
    const maxColumns = Math.min(Math.floor(L / width), filler ? MAX_FILLERS : Infinity);

    let stack = null;
    /* Oldingi terish hali ham omborda bo'lsa, qayta hisoblamaymiz */
    const stillAvailable = () => stack.pieces.every((p) => stack.pieces.filter((q) => q === p).length <= p.qty);

    while (columns.length < maxColumns) {
      if (!stack || !stillAvailable()) {
        const avail = left.filter((o) => o.qty > 0);
        const lying = mayExceed && avail.length && avail[0].turned;
        stack = !avail.length ? null : lying ? lyingStack(avail, H, partial) : bestStack(avail, H, mayExceed);
        if (!stack) break;
      }
      for (const piece of stack.pieces) piece.qty--;
      columns.push({
        width,
        height: stack.height,
        filler,
        pieces: stack.pieces.map((p) => ({ id: p.id, h: p.h, turned: p.turned, filler })),
      });
    }
    return columns;
  }

  function better(a, b) {
    if (a.area !== b.area) return a.area > b.area;
    if (a.pieces !== b.pieces) return a.pieces < b.pieces; // eng kam detal
    if (a.fill !== b.fill) return a.fill < b.fill; // teng bo'lsa haqiqiy apalavka afzal
    return a.over < b.over;
  }

  /* L uzunlikni ustunlar bilan bitta yo'nalishda to'ldirish */
  function fitOneWay(L, H, panels, stock, mayExceed, turned, partial) {
    const groups = new Map();
    for (const p of panels) {
      const qty = stock.get(p.id) || 0;
      const lying = turned && !p.filler; // ichki burchak doim tik turadi
      const w = lying ? p.h : p.w;
      const h = lying ? p.w : p.h;
      if (qty <= 0 || w > L) continue;
      const key = `${w}|${Boolean(p.filler)}`;
      if (!groups.has(key)) groups.set(key, { width: w, options: [] });
      groups.get(key).options.push({ id: p.id, h, qty, turned: lying, filler: p.filler });
    }
    if (!groups.size) return [];

    const sorted = [...groups.values()].sort((a, b) => b.width - a.width);
    const step = sorted.map((g) => g.width).reduce(gcd);
    const N = Math.floor(L / step);
    let best = new Array(N + 1).fill(null);
    best[0] = { area: 0, fill: 0, fillers: 0, pieces: 0, over: 0, chain: null };

    for (const { width, options } of sorted) {
      const columns = buildColumns(width, options, L, H, mayExceed, partial);
      const next = best.slice();
      const span = width / step;

      for (let x = 0; x <= N; x++) {
        if (!best[x]) continue;
        let { area, fill, fillers, pieces, over } = best[x];
        for (let k = 1; k <= columns.length && x + k * span <= N; k++) {
          const c = columns[k - 1];
          area += width * Math.min(c.height, H);
          pieces += c.pieces.length;
          if (c.filler) {
            fill += c.pieces.length;
            fillers++;
            if (fillers > MAX_FILLERS) break; // qaysi o'lchamda bo'lmasin, bitta
          }
          over += width * Math.max(0, c.height - H);
          const candidate = { area, fill, fillers, pieces, over, chain: { columns, k, prev: best[x].chain } };
          const y = x + k * span;
          if (!next[y] || better(candidate, next[y])) next[y] = candidate;
        }
      }
      best = next;
    }

    let top = best[0];
    for (const b of best) if (b && better(b, top)) top = b;

    const result = [];
    for (let node = top.chain; node; node = node.prev) result.push(...node.columns.slice(0, node.k));
    return result.sort((a, b) => b.width - a.width || b.height - a.height);
  }

  function take(stock, columns) {
    for (const c of columns) for (const p of c.pieces) stock.set(p.id, stock.get(p.id) - 1);
  }

  function score(columns, H) {
    const s = { area: 0, fill: 0, pieces: 0, over: 0 };
    for (const c of columns) {
      if (c.filler) s.fill += c.pieces.length;
      s.area += c.width * Math.min(c.height, H);
      s.pieces += c.pieces.length;
      s.over += c.width * Math.max(0, c.height - H);
    }
    return s;
  }

  const widthOf = (columns) => columns.reduce((sum, c) => sum + c.width, 0);
  /* To'ldiruvchi allaqachon qo'yilgan bo'lsa, davomida yana qo'shilmaydi */
  const allowed = (panels, columns) => (columns.some((c) => c.filler) ? panels.filter((p) => !p.filler) : panels);

  /*
   * Bitta tomonni (L x H) yopish. orientation: 'tik' | 'yotiq' | 'avto'.
   * 'avto' rejimida bir yo'nalishda terib, qolgan joy ikkinchisida to'ldiriladi. Birinchi
   * yo'nalishning oxirgi ustunlari olib tashlab ham ko'riladi: shunda eng kam detalli variant topiladi.
   */
  function fitFace(L, H, panels, stock, mayExceed, orientation) {
    /* "Faqat yotqizib" tanlangandagina ustida bo'sh joy qolishi mumkin */
    const partial = orientation === 'yotiq';
    const way = (length, list, from, turned) => fitOneWay(length, H, list, from, mayExceed, turned, partial);
    const candidates = [];
    const add = (columns) => candidates.push({ columns, ...score(columns, H) });

    if (orientation !== 'yotiq') add(way(L, panels, stock, false));
    if (orientation !== 'tik') add(way(L, panels, stock, true));
    if (orientation !== 'tik' && orientation !== 'yotiq') {
      /* To'ldiruvchi faqat oxirgi bosqichda: aks holda qolgan joy noqulay bo'linib qoladi */
      const real = panels.filter((p) => !p.filler);
      for (const turned of [true, false]) {
        const first = way(L, real, stock, turned);
        for (let drop = 0; drop <= Math.min(3, first.length - 1); drop++) {
          const kept = first.slice(0, first.length - drop);
          const local = new Map(stock);
          take(local, kept);
          add(kept.concat(way(L - widthOf(kept), panels, local, !turned)));
        }
      }
    }

    /*
     * Ochiq joyda taxta emas, apalavka tik qo'yilib bo'lsa ham to'liq yopiladi (masalan 70 sm ga
     * 60 + taxta emas, 35 + 35 tik). Shunday variantlardan eng kam detallisi tanlanadi.
     */
    const best = candidates.reduce((top, c) => (better(c, top) ? c : top));
    take(stock, best.columns);
    return best.columns;
  }

  /*
   * Devorning ikki tomonini ro'baro' terish: choklardan tortqi o'tishi uchun ikkala tomonda
   * apalavka enlari bir xil bo'lishi shart. Buning iloji bo'lmagan joyga taxta qo'yiladi.
   */
  function fitPair(segment, panels, stock) {
    const { L, H, mayExceed, orientation } = segment;
    const fit = (length, from, list = panels) => fitFace(length, H, list, from, mayExceed, orientation);

    const half = new Map([...stock].map(([id, qty]) => [id, Math.floor(qty / 2)]));
    const shared = fit(L, half);
    take(stock, shared);
    take(stock, shared);

    /* Toq qolgan donalar: eni bir xil, balandligi har xil bo'lsa ham juft bo'la oladi */
    const rest = L - widthOf(shared);
    if (rest > 0) {
      const trial = new Map(stock);
      const [first, second] = [fit(rest, trial, allowed(panels, shared)), fit(rest, trial, allowed(panels, shared))];
      if (first.map((c) => c.width).join() === second.map((c) => c.width).join()) {
        trial.forEach((qty, id) => stock.set(id, qty));
        return [shared.concat(first), shared.concat(second)];
      }
    }
    return [shared, shared];
  }

  /*
   * Ichki burchak to'ldiruvchi sifatida faqat apalavka mavjud devorga taqalib tugaydigan uchda
   * qo'yiladi (u apalavkani devorga bog'laydi). Ochiq joyda yoki apalavka bilan yopilgan uchda
   * qo'yilmaydi. Bunday uch bo'lmasa null.
   */
  function arrange(columns, abut) {
    const fillers = columns.filter((c) => c.filler);
    if (!fillers.length) return columns;
    const panels = columns.filter((c) => !c.filler);
    if (abut[1]) return panels.concat(fillers);
    if (abut[0]) return fillers.concat(panels);
    return null;
  }

  /* Bitta bo'lakni terish. To'ldiruvchiga joy topilmasa, usiz qayta teriladi */
  function fitSegment(segment, panels, fillers, stock) {
    const { L, H, mayExceed, orientation, abut = [false, false] } = segment;
    for (const list of [panels.concat(mayExceed && (abut[0] || abut[1]) ? fillers : []), panels]) {
      const trial = new Map(stock);
      const fitted = segment.sides.length === 2
        ? fitPair(segment, list, trial)
        : [fitFace(L, H, list, trial, mayExceed, orientation)];
      const placed = fitted.map((columns) => arrange(columns, abut));
      if (placed.every(Boolean)) {
        trial.forEach((qty, id) => stock.set(id, qty));
        return placed;
      }
    }
    return null; // panels bilan terishda to'ldiruvchi bo'lmaydi, bu yerga yetib kelinmaydi
  }

  /* Tomonning doimiy belgisi: qo'lda terilgan variant shu bo'yicha saqlanadi */
  const faceKey = ({ unit, x, z, ux, nx, nz, y }, L, H) => [unit, x, z, ux, nx, nz, L, H].join(':') + (y ? `:y${y}` : '');

  /* Qo'lda terilgan tomon: [[{id, turned}, ...ustma-ust], ...chapdan o'ngga] */
  function handColumns(spec, items) {
    if (!spec || !spec.every((column) => column.length && column.every((p) => items.has(p.id)))) return null;
    return spec.map((column) => {
      const pieces = column.map(({ id, turned }) => {
        const item = items.get(id);
        const filler = item.kind === 'burchak';
        const lying = Boolean(turned) && !filler;
        return { id, w: lying ? item.h : item.w, h: lying ? item.w : item.h, turned: lying, filler };
      });
      return {
        width: pieces[0].w,
        height: pieces.reduce((sum, p) => sum + p.h, 0),
        filler: pieces[0].filler,
        pieces: pieces.map(({ id, h, turned, filler }) => ({ id, h, turned, filler })),
      };
    });
  }

  /* Burchak elementlarini balandlik bo'yicha ustma-ust terish */
  function takeCorner(items, position, stock) {
    const options = items
      .filter((c) => stock.get(c.id) > 0)
      .map((c) => ({ id: c.id, h: c.h, qty: stock.get(c.id) }));
    const stack = options.length ? bestStack(options, position.H, true) : null;
    if (!stack) return { ...position, height: 0, pieces: [] };
    for (const p of stack.pieces) stock.set(p.id, stock.get(p.id) - 1);
    return { ...position, height: stack.height, pieces: stack.pieces.map((p) => ({ id: p.id, h: p.h })) };
  }

  /*
   * Uy rejasi — xonalar va devorlar to'ri. cols/rows: xonalarning ichki o'lchamlari,
   * vw/hw: ular orasidagi devor qalinliklari, cells: qaysi katakda xona bor,
   * open: olib tashlangan devorlar ('v:qator:chiziq' yoki 'h:chiziq:ustun').
   * Mayda to'rda juft indeks — devor tasmasi, toq indeks — xona tasmasi.
   */
  function planGrid(plan) {
    if (plan.rects) return gridOfRects(plan.rects);
    const { cols, vw, rows, hw, cells, open = [] } = plan;
    const strips = (rooms, walls) => walls.flatMap((wall, i) => (i < rooms.length ? [wall, rooms[i]] : [wall]));
    const widths = strips(cols, vw);
    const heights = strips(rows, hw);
    const edges = (list) => list.reduce((sums, size) => sums.concat(sums[sums.length - 1] + size), [0]);
    const room = (r, c) => Boolean(cells[r] && cells[r][c]);
    const removed = new Set(open);

    const wall = (j, i) => {
      if (j < 0 || i < 0 || j >= heights.length || i >= widths.length) return false;
      let a = false;
      let b = false;
      let key = '';
      if (i % 2 === 0 && j % 2 === 1) {
        a = room((j - 1) / 2, i / 2 - 1);
        b = room((j - 1) / 2, i / 2);
        key = `v:${(j - 1) / 2}:${i / 2}`;
      } else if (i % 2 === 1 && j % 2 === 0) {
        a = room(j / 2 - 1, (i - 1) / 2);
        b = room(j / 2, (i - 1) / 2);
        key = `h:${j / 2}:${(i - 1) / 2}`;
      }
      return (a || b) && !(a && b && removed.has(key));
    };
    /* Devorlar kesishgan kvadrat: yonidagi biror devor bo'lsa, beton */
    const concrete = (j, i) =>
      j % 2 === 0 && i % 2 === 0 ? wall(j, i - 1) || wall(j, i + 1) || wall(j - 1, i) || wall(j + 1, i) : wall(j, i);

    return withOutside({ widths, heights, xs: edges(widths), zs: edges(heights), room, concrete });
  }

  /* Betonning to'rtburchaklaridan to'r (Г, П va boshqa devor shakllari uchun) */
  function gridOfRects(rects) {
    const unique = (list) => [...new Set(list)].sort((a, b) => a - b);
    const xs = unique(rects.flatMap((r) => [r[0], r[2]]));
    const zs = unique(rects.flatMap((r) => [r[1], r[3]]));
    const widths = xs.slice(1).map((x, i) => x - xs[i]);
    const heights = zs.slice(1).map((z, j) => z - zs[j]);
    const concrete = (j, i) => j >= 0 && i >= 0 && j < heights.length && i < widths.length
      && rects.some(([x1, z1, x2, z2]) => x1 <= xs[i] && xs[i + 1] <= x2 && z1 <= zs[j] && zs[j + 1] <= z2);
    return withOutside({ widths, heights, xs, zs, room: () => false, concrete });
  }

  /* Bo'sh katak tashqi maydonga ulangan bo'lsa — tashqarida, aks holda xona ichida */
  function withOutside(grid) {
    const { widths, heights, concrete } = grid;
    const outside = new Set();
    const queue = [];
    const visit = (j, i) => {
      const key = `${j}:${i}`;
      if (j < 0 || i < 0 || j >= heights.length || i >= widths.length || concrete(j, i) || outside.has(key)) return;
      outside.add(key);
      queue.push([j, i]);
    };
    for (let j = 0; j < heights.length; j++) { visit(j, 0); visit(j, widths.length - 1); }
    for (let i = 0; i < widths.length; i++) { visit(0, i); visit(heights.length - 1, i); }
    while (queue.length) {
      const [j, i] = queue.pop();
      visit(j - 1, i); visit(j + 1, i); visit(j, i - 1); visit(j, i + 1);
    }
    return { ...grid, outside: (j, i) => !concrete(j, i) && (outside.has(`${j}:${i}`) || j < 0 || i < 0 || j >= heights.length || i >= widths.length) };
  }

  /* Ketma-ket rost bo'lgan indekslar oralig'i: [[boshi, oxiri], ...] */
  function spans(count, test) {
    const list = [];
    for (let i = 0; i < count; i++) {
      if (!test(i)) continue;
      const last = list[list.length - 1];
      if (last && last[1] === i - 1) last[1] = i;
      else list.push([i, i]);
    }
    return list;
  }

  /*
   * Rejadan bo'laklar:
   *  - beton chetining qavariq burchagiga tashqi burchak, botiq burchagiga ichki burchak;
   *  - devorning ikkala yuzi bor joy — ro'baro' oraliq (ichki burchakdan c sm qochib);
   *  - yuzning qolgan qismi — aniq razmerli bo'lak (burchakda t + c, tutashuvda t + 2c).
   */
  function planWalls(plan, c) {
    const g = planGrid(plan);
    const A = g.xs[g.xs.length - 1];
    const B = g.zs[g.zs.length - 1];
    const px = (i) => g.xs[i] - A / 2;
    const pz = (j) => g.zs[j] - B / 2;
    const columns = g.widths.length;
    const lines = g.heights.length;
    /* Qolip tomoni: 'both' — ikki tomonli, 'inner' — faqat ichki, 'outer' — faqat tashqi yuz */
    const mode = plan.mode === 'inner' || plan.mode === 'outer' ? plan.mode : 'both';

    /* Yuz ichkimi yoki tashqimi: xonalar rejasida — xona ichiga qaragani ichki;
       Г, П kabi shaklda — betonning og'irlik markaziga qaragani ichki */
    let centerX = 0;
    let centerZ = 0;
    if (!plan.rows) {
      let area = 0;
      for (let j = 0; j < lines; j++) {
        for (let i = 0; i < columns; i++) {
          if (!g.concrete(j, i)) continue;
          const size = g.widths[i] * g.heights[j];
          area += size;
          centerX += (size * (px(i) + px(i + 1))) / 2;
          centerZ += (size * (pz(j) + pz(j + 1))) / 2;
        }
      }
      centerX /= area;
      centerZ /= area;
    }
    const classOf = (axis, n, fixed, [j, i]) => {
      if (plan.rows) return g.outside(j, i) ? 'outer' : 'inner';
      return n * (fixed - (axis === 'x' ? centerZ : centerX)) > 0 ? 'outer' : 'inner';
    };

    const around = (j, i) =>
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dz]) => ({ dx, dz, solid: g.concrete(dz < 0 ? j - 1 : j, dx < 0 ? i - 1 : i) }));
    const solids = (j, i) => around(j, i).filter((q) => q.solid).length;

    let outer = [];
    const inner = [];
    for (let j = 0; j <= lines; j++) {
      for (let i = 0; i <= columns; i++) {
        const quads = around(j, i);
        const solid = quads.filter((q) => q.solid);
        if (solid.length === 1) outer.push({ x: px(i), z: pz(j), sx: -solid[0].dx, sz: -solid[0].dz });
        if (solid.length === 3) {
          const empty = quads.find((q) => !q.solid);
          inner.push({ x: px(i), z: pz(j), sx: empty.dx, sz: empty.dz });
        }
      }
    }

    /* axis 'x': uzunligi x bo'ylab (yotiq devor), 'z': tik devor */
    const view = {
      x: { count: columns, cross: lines, solid: (line, m) => g.concrete(line, m), pos: px, side: pz, size: g.heights, point: (line, m) => [line, m] },
      z: { count: lines, cross: columns, solid: (line, m) => g.concrete(m, line), pos: pz, side: px, size: g.widths, point: (line, m) => [m, line] },
    };

    const runs = [];
    const edges = [];
    for (const axis of ['x', 'z']) {
      const v = view[axis];
      for (let k = 0; k < v.cross; k++) {
        const double = (m) => v.solid(k, m) && !v.solid(k - 1, m) && !v.solid(k + 1, m);
        for (const [first, last] of spans(v.count, double)) {
          /* Davomida yon devor boshlansa — u yerda ichki burchak turadi */
          const trim = (m) => (v.solid(k, m) && (v.solid(k - 1, m) || v.solid(k + 1, m)) ? c : 0);
          const trimA = trim(first - 1);
          const trimB = trim(last + 1);
          const a = v.pos(first) + trimA;
          const b = v.pos(last + 1) - trimB;
          const outsideAt = (line) => g.outside(...v.point(line, first));
          if (b > a) {
            runs.push({
              axis, a, b, neg: v.side(k), pos: v.side(k + 1), t: v.size[k],
              outsideNeg: outsideAt(k - 1), outsidePos: outsideAt(k + 1),
              clsNeg: classOf(axis, -1, v.side(k), v.point(k - 1, first)),
              clsPos: classOf(axis, 1, v.side(k + 1), v.point(k + 1, first)),
            });
          }
        }
      }
      for (let line = 0; line <= v.cross; line++) {
        for (const n of [-1, 1]) {
          const face = (m) => (n < 0 ? v.solid(line, m) && !v.solid(line - 1, m) : v.solid(line - 1, m) && !v.solid(line, m));
          for (const [first, last] of spans(v.count, face)) {
            const endA = solids(...v.point(line, first));
            const endB = solids(...v.point(line, last + 1));
            const cls = classOf(axis, n, v.side(line), v.point(n < 0 ? line - 1 : line, first));
            edges.push({ axis, n, fixed: v.side(line), a: v.pos(first), b: v.pos(last + 1), endA, endB, cls });
          }
        }
      }
    }

    let specials = [];
    for (const edge of edges) {
      const busy = [];
      if (edge.endA === 3) busy.push([edge.a, edge.a + c]);
      if (edge.endB === 3) busy.push([edge.b - c, edge.b]);
      for (const run of runs) {
        const at = edge.n === 1 ? run.pos : run.neg;
        if (run.axis === edge.axis && at === edge.fixed && run.a >= edge.a && run.b <= edge.b) busy.push([run.a, run.b]);
      }
      busy.sort((p, q) => p[0] - q[0]);
      busy.push([edge.b, edge.b]);
      let from = edge.a;
      for (const [start, end] of busy) {
        if (start > from) {
          const cornerA = from === edge.a && edge.endA === 1;
          const cornerB = start === edge.b && edge.endB === 1;
          const kind = cornerA && cornerB ? 'devor uchi' : cornerA || cornerB ? "burchak bo'lagi" : "tutashuv bo'lagi";
          specials.push({ axis: edge.axis, n: edge.n, fixed: edge.fixed, a: from, b: start, kind });
        }
        from = Math.max(from, end);
      }
    }

    /* Mavjud devorga taqalgan uchlar: yopilmaydi, burchak ham qo'yilmaydi */
    const dropped = (plan.caps || []).filter((cap) => cap.abut).map((cap) => ({
      axis: cap.axis,
      fixed: cap.fixed - (cap.axis === 'z' ? A / 2 : B / 2),
      a: cap.a - (cap.axis === 'z' ? B / 2 : A / 2),
      b: cap.b - (cap.axis === 'z' ? B / 2 : A / 2),
    }));
    specials = specials.filter((s) => !dropped.some((d) => d.axis === s.axis && d.fixed === s.fixed && d.a === s.a && d.b === s.b));
    outer = outer.filter((o) => !dropped.some((d) => (d.axis === 'z'
      ? o.x === d.fixed && (o.z === d.a || o.z === d.b)
      : o.z === d.fixed && (o.x === d.a || o.x === d.b))));
    for (const run of runs) {
      const meets = (at) => dropped.some((d) => d.axis !== run.axis && d.fixed === at && d.a <= run.neg && run.pos <= d.b);
      run.abutA = meets(run.a);
      run.abutB = meets(run.b);
    }

    /*
     * Bir tomonlama qolip: faqat tanlangan tomon yuzlari teriladi (juftlash, tortqi va uch yopish yo'q).
     * Burchak elementi faqat ikkala qo'shni yuz ham qolipli bo'lgan burchakka qo'yiladi.
     */
    let singles = [];
    const wallRuns = runs.slice(); // qalinlik va yozuvlar uchun (bir tomonlamada runs bo'shatiladi)
    if (mode !== 'both') {
      const capOf = (cap) => ({
        axis: cap.axis,
        fixed: cap.fixed - (cap.axis === 'z' ? A / 2 : B / 2),
        a: cap.a - (cap.axis === 'z' ? B / 2 : A / 2),
        b: cap.b - (cap.axis === 'z' ? B / 2 : A / 2),
      });
      const caps = (plan.caps || []).map(capOf);
      const isCap = (e) => caps.some((d) => d.axis === e.axis && d.fixed === e.fixed && d.a === e.a && d.b === e.b);
      const kept = edges.filter((e) => e.cls === mode && !isCap(e));
      const abutting = (e, at) => dropped.some((d) => d.axis !== e.axis && d.fixed === at && d.a <= e.fixed && e.fixed <= d.b);
      singles = kept
        .map((e) => ({
          axis: e.axis, n: e.n, fixed: e.fixed,
          a: e.a + (e.endA === 3 ? c : 0), b: e.b - (e.endB === 3 ? c : 0),
          abutA: abutting(e, e.a), abutB: abutting(e, e.b),
        }))
        .filter((s) => s.b > s.a);
      const has = (axis, fixed, n, at) => kept.some((e) => e.axis === axis && e.fixed === fixed && e.n === n && (e.a === at || e.b === at));
      const both = (o) => has('x', o.z, o.sz, o.x) && has('z', o.x, o.sx, o.z);
      outer = outer.filter(both);
      inner.splice(0, inner.length, ...inner.filter(both));
      runs.length = 0;
      specials = [];
    }

    /* Chizma uchun: beton to'rtburchaklari, xonalar, devor qalinliklari */
    const rects = [];
    for (let j = 0; j < lines; j++) {
      for (let i = 0; i < columns; i++) if (g.concrete(j, i)) rects.push([px(i), pz(j), px(i + 1), pz(j + 1)]);
    }
    const rooms = [];
    (plan.rows || []).forEach((h, r) => plan.cols.forEach((w, col) => {
      if (g.room(r, col)) rooms.push({ x: px(2 * col + 1), z: pz(2 * r + 1), w, h });
    }));
    const walls = { x: {}, z: {} };
    for (const run of wallRuns) walls[run.axis][run.pos] = run.t; // ijobiy tomonining koordinatasi bo'yicha
    const marks = wallRuns.map((run) => ({
      x: run.axis === 'x' ? (run.a + run.b) / 2 : (run.neg + run.pos) / 2,
      z: run.axis === 'x' ? (run.neg + run.pos) / 2 : (run.a + run.b) / 2,
      t: run.t,
      vertical: run.axis === 'z',
    }));

    return { A, B, outer, inner, runs, specials, singles, rects, rooms, walls, marks, dropped };
  }

  /* Г va П shakldagi devor: beton to'rtburchaklari va uchlari. Uzunliklar tashqi tomondan. */
  function wallPath(form, [L1, L2, L3], t) {
    if (form === 'g') {
      return {
        rects: [[0, 0, L1, t], [0, 0, t, L2]],
        caps: [{ axis: 'z', fixed: L1, a: 0, b: t, dir: 1 }, { axis: 'x', fixed: L2, a: 0, b: t, dir: 1 }],
      };
    }
    return {
      rects: [[0, 0, L2, t], [0, 0, t, L1], [L2 - t, 0, L2, L3]],
      caps: [{ axis: 'x', fixed: L1, a: 0, b: t, dir: 1 }, { axis: 'x', fixed: L3, a: L2 - t, b: L2, dir: 1 }],
    };
  }

  /*
   * Devor qatlamlari: pastdan tepaga. Asosiy qatlam — part.H va part.mode, ustiga part.up
   * ([{ H, mode }]). mode: 'both' (ikki tomonli), 'inner' yoki 'outer' (bir tomonli).
   * Eski sides: 1 yozuvi bir tomonli (1-tomon) deb o'qiladi.
   */
  function layersOf(part) {
    const base = part.mode || ((part.sides || 2) === 1 ? 'inner' : 'both');
    const list = [{ H: part.H, mode: base }, ...(part.up || []).map((layer) => ({ H: layer.H, mode: layer.mode || 'both' }))];
    let y = 0;
    return list.map((layer, index) => {
      const withY = { ...layer, y, index };
      y += layer.H;
      return withY;
    });
  }

  /* Qismning beton konturi (eni x chuqurligi) va balandligi: ustiga monolit qo'yish uchun */
  function heightOf(part, parts, depth = 0) {
    if (part.type === 'plita') {
      const below = part.onto !== undefined && part.onto !== null && part.onto !== '' && depth < 5 ? parts[Number(part.onto)] : null;
      return (below ? heightOf(below, parts, depth + 1) : 0) + (part.beam || part.rim ? part.T || 0 : 0);
    }
    return (part.H || 0) + (part.up || []).reduce((sum, layer) => sum + (layer.H || 0), 0);
  }
  function outlineOf(part, parts) {
    if (part.type === 'plita' && part.beam) return { A: part.A, B: part.B };
    const sum = (list) => (list || []).reduce((total, v) => total + v, 0);
    if (part.type === 'karkas') return { A: part.N * part.a + (part.N - 1) * part.S, B: part.b };
    if (part.type === 'kolonna') return { A: part.a, B: part.b };
    if (part.type === 'devor' && part.form !== 'g' && part.form !== 'p') return { A: part.L, B: part.t };
    if (part.type === 'devor' && part.form === 'g') return { A: part.L1, B: part.L2 };
    if (part.type === 'devor' && part.form === 'p') return { A: part.L2, B: Math.max(part.L1, part.L3) };
    if (part.type === 'reja') return { A: sum(part.cols) + sum(part.vw), B: sum(part.rows) + sum(part.hw) };
    return null;
  }

  /*
   * Ish qismlarini bo'laklarga ajratish. Har bo'lakning joyi qism markaziga nisbatan:
   * (x, z) — boshlanish nuqtasi, (ux, uz) — uzunlik yo'nalishi, (nx, nz) — betondan tashqariga.
   * Ikki joyli bo'lak — devorning ro'baro' ikki tomoni.
   */
  function describe(parts, c) {
    const segments = [];
    const outer = [];
    const inner = [];
    const shapes = [];
    const errors = [];

    parts.forEach((part, index) => {
      const name = `${index + 1}-qism`;
      let level = { y: 0, index: 0 }; // hozirgi qatlam (balandlik boshi va tartibi)
      const at = (unit, label, x, z, ux, uz, nx, nz) =>
        ({ label: `${name}: ${label}`, place: { part: index, unit, x, z, ux, uz, nx, nz, y: level.y, layer: level.index } });
      const segment = (L, H, sides, extra) => {
        if (L > 0) segments.push({ L, H, sides, orientation: part.orientation || 'avto', mayExceed: true, ...extra });
      };
      const outerCorners = (unit, A, B, H) => {
        for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          outer.push({ kind: 'tashqi', part: index, unit, H, y: level.y, layer: level.index, x: (sx * A) / 2, z: (sz * B) / 2, sx, sz });
        }
      };
      const need = (...values) => values.every((v) => Number.isFinite(v) && v > 0);

      /* Reja bo'yicha uy yoki Г, П devor: har qatlam uchun bo'laklar, burchaklar va chizma ma'lumoti */
      const house = (plan, extra) => {
        const layers = layersOf(part);
        const side = (axis, n, fixed, from, label) => (axis === 'x'
          ? at(0, `${label} (uzunligi)`, from, fixed, 1, 0, 0, n)
          : at(0, `${label} (eni)`, fixed, from, 0, 1, n, 0));
        let first = null;

        for (const layer of layers) {
          level = layer;
          const H = layer.H;
          const found = planWalls({ ...plan, mode: layer.mode }, c);
          first = first || found;

          for (const piece of found.specials) {
            segment(piece.b - piece.a, H, [side(piece.axis, piece.n, piece.fixed, piece.a, piece.kind)], { special: true });
          }
          for (const run of found.runs) {
            /* Ikki tomoni ham ochiq maydonga qaragan devor (Г, П): oddiygina 1- va 2-tomon */
            const label = (outside, first) => (!run.outsideNeg && !run.outsidePos ? 'ichki devor'
              : run.outsideNeg && run.outsidePos ? `devor, ${first ? 1 : 2}-tomon`
              : outside ? 'tashqi devor, tashqi tomoni' : 'tashqi devor, ichki tomoni');
            segment(run.b - run.a, H, [
              side(run.axis, -1, run.neg, run.a, label(run.outsideNeg, true)),
              side(run.axis, 1, run.pos, run.a, label(run.outsidePos, false)),
            ], { abut: [run.abutA, run.abutB] });
          }
          for (const s of found.singles) {
            segment(s.b - s.a, H, [side(s.axis, s.n, s.fixed, s.a, layer.mode === 'inner' ? 'ichki tomon' : 'tashqi tomon')], { abut: [s.abutA, s.abutB] });
          }
          for (const corner of found.outer) outer.push({ kind: 'tashqi', part: index, unit: 0, H, y: layer.y, layer: layer.index, ...corner });
          for (const corner of found.inner) inner.push({ kind: 'ichki', part: index, unit: 0, H, y: layer.y, layer: layer.index, size: c, ...corner });
        }
        level = { y: 0, index: 0 };

        const { A, B, rects, rooms, walls, marks, dropped } = first;
        /* Taqaladigan mavjud devorni ko'rsatish uchun to'rtburchaklar (markazga nisbatan) */
        const olds = dropped.map((d, i) => {
          const dir = plan.caps.filter((cap) => cap.abut)[i].dir;
          const out = d.fixed + dir * 20;
          return d.axis === 'z'
            ? [Math.min(d.fixed, out), d.a - 30, Math.max(d.fixed, out), d.b + 30]
            : [d.a - 30, Math.min(d.fixed, out), d.b + 30, Math.max(d.fixed, out)];
        });
        const total = layers.reduce((sum, layer) => sum + layer.H, 0);
        shapes.push({ part: index, type: part.type, A, B, H: total, c, rects, rooms, walls, marks, olds, layers, ...extra });
      };

      if (part.type === 'poydevor') {
        const { t, H } = part;
        const nx = part.nx || 0;
        const ny = part.ny || 0;
        if (!need(part.A, part.B, t, H)) return errors.push(`${name}: uzunlik, eni, qalinlik va balandlikni kiriting`);
        /* O'lcham ichki berilgan bo'lsa (tashqi devorlarning ichki yuzlari orasi), ikki qalinlik qo'shiladi */
        const givenA = part.A + (part.innerA ? 2 * t : 0);
        const givenB = part.B + (part.innerB ? 2 * t : 0);
        const roomA = Math.floor((givenA - t * (2 + nx)) / (nx + 1));
        const roomB = Math.floor((givenB - t * (2 + ny)) / (ny + 1));
        if (roomA < 2 * c || roomB < 2 * c) return errors.push(`${name}: o'lchamlar devor qalinligiga nisbatan juda kichik`);

        const cols = Array(nx + 1).fill(roomA);
        const rows = Array(ny + 1).fill(roomB);
        house({ cols, rows, vw: Array(nx + 2).fill(t), hw: Array(ny + 2).fill(t), cells: rows.map(() => cols.map(() => true)) },
          { t, nx, ny });
      } else if (part.type === 'reja') {
        const { H, cols = [], rows = [], vw = [], hw = [], cells = [] } = part;
        if (!need(H)) return errors.push(`${name}: balandlikni kiriting`);
        if (!need(...cols, ...rows, ...vw, ...hw)) return errors.push(`${name}: hamma xona va devor o'lchamlarini kiriting`);
        if ([...cols, ...rows].some((size) => size < 2 * c)) return errors.push(`${name}: xona o'lchami juda kichik`);
        if (!cells.some((row) => row.some(Boolean))) return errors.push(`${name}: kamida bitta xona belgilang`);
        if ((part.up || []).some((layer) => !need(layer.H))) return errors.push(`${name}: qo'shimcha qatlam balandligini kiriting`);
        house(part, {});
      } else if (part.type === 'karkas') {
        /* Kolonnalar qatori va ular orasidagi devor: bitta beton kontur (devor kolonnaga ulanib ketadi) */
        const { a, b, t, S, H } = part;
        const N = Math.round(part.N);
        if (!need(a, b, t, S, H) || !(N >= 2)) return errors.push(`${name}: kolonna tomonlari, soni (kamida 2), oralig'i, devor qalinligi va balandligini kiriting`);
        if (t > b) return errors.push(`${name}: devor kolonnadan qalin bo'lishi mumkin emas`);
        if (S < 3 * c) return errors.push(`${name}: kolonnalar orasi juda kichik`);
        if ((part.up || []).some((layer) => !need(layer.H))) return errors.push(`${name}: qo'shimcha qatlam balandligini kiriting`);
        /* Devor kolonnaning o'rtasidan yoki bir yuziga tekis chiqadi */
        const flush = part.align === '1' ? 0 : part.align === '2' ? b - t : (b - t) / 2;
        const rects = [];
        for (let i = 0; i < N; i++) {
          const x = i * (a + S);
          rects.push([x, 0, x + a, b]);
          if (i < N - 1) rects.push([x + a, flush, x + a + S, flush + t]);
        }
        house({ rects, caps: [] }, { t, columnSize: [a, b], count: N });
      } else if (part.type === 'devor' && (part.form === 'g' || part.form === 'p')) {
        const { H, t } = part;
        const lengths = part.form === 'g' ? [part.L1, part.L2] : [part.L1, part.L2, part.L3];
        if (!need(H, t, ...lengths)) return errors.push(`${name}: balandlik, qalinlik va hamma devor uzunliklarini kiriting`);
        if (lengths.some((length) => length < t + 3 * c) || (part.form === 'p' && part.L2 < 2 * t + 3 * c)) {
          return errors.push(`${name}: devor uzunligi qalinlikka nisbatan juda kichik`);
        }
        const path = wallPath(part.form, lengths, t);
        const abuts = [Boolean(part.wall1), Boolean(part.wall2)];
        if ((part.up || []).some((layer) => !need(layer.H))) return errors.push(`${name}: qo'shimcha qatlam balandligini kiriting`);
        house({ rects: path.rects, caps: path.caps.map((cap, i) => ({ ...cap, abut: abuts[i] })) },
          { t, abuts, ends: abuts.filter((wall) => !wall).length });
      } else if (part.type === 'devor') {
        const { L, H } = part;
        if (!need(L, H)) return errors.push(`${name}: uzunlik va balandlikni kiriting`);
        if ((part.up || []).some((layer) => !need(layer.H))) return errors.push(`${name}: qo'shimcha qatlam balandligini kiriting`);
        const count = part.count || 1;
        const thickness = part.t || DEFAULT_WALL;
        const layers = layersOf(part);
        /* Devor uchlari: mavjud devorga taqalmasa, torets qilib yopiladi (faqat ikki tomonli qatlamda) */
        const abuts = [Boolean(part.wall1), Boolean(part.wall2)];
        const closed = abuts.map((wall) => !wall);
        if (layers.some((layer) => layer.mode === 'both') && closed.some(Boolean) && !need(part.t)) {
          return errors.push(`${name}: devor qalinligini kiriting (uchini yopish uchun)`);
        }

        for (let unit = 0; unit < count; unit++) {
          for (const layer of layers) {
            level = layer;
            const H = layer.H;
            const both = layer.mode === 'both';
            const sides = [];
            if (both || layer.mode === 'inner') sides.push(at(unit, 'devor, 1-tomon', -L / 2, thickness / 2, 1, 0, 0, 1));
            if (both || layer.mode === 'outer') sides.push(at(unit, 'devor, 2-tomon', -L / 2, thickness / 2 - thickness, 1, 0, 0, -1));
            segment(L, H, sides, { abut: both ? abuts : [false, false] });

            if (!both) continue;
            closed.forEach((yes, end) => {
              if (!yes) return;
              const sx = end ? 1 : -1;
              const x = (sx * L) / 2;
              const label = `devor uchi (${end ? "o'ng" : 'chap'})`;
              segment(thickness, H, [at(unit, label, x, -thickness / 2, 0, 1, sx, 0)], { special: true });
              for (const sz of [-1, 1]) {
                outer.push({ kind: 'tashqi', part: index, unit, H, y: layer.y, layer: layer.index, x, z: sz < 0 ? -thickness / 2 : thickness / 2, sx, sz });
              }
            });
          }
          level = { y: 0, index: 0 };
        }
        const total = layers.reduce((sum, layer) => sum + layer.H, 0);
        const ends = layers.some((layer) => layer.mode === 'both') ? closed.filter(Boolean).length : 0;
        shapes.push({ part: index, type: part.type, L, H: total, count, t: part.t || null, abuts, ends, layers });
      } else if (part.type === 'kolonna') {
        const { a, b, H } = part;
        if (!need(a, b, H)) return errors.push(`${name}: kolonna tomonlari va balandligini kiriting`);
        const count = part.count || 1;
        for (let unit = 0; unit < count; unit++) {
          segment(a, H, [at(unit, `kolonna ${a} sm tomoni`, -a / 2, b / 2, 1, 0, 0, 1), at(unit, `kolonna ${a} sm tomoni`, -a / 2, -b / 2, 1, 0, 0, -1)]);
          segment(b, H, [at(unit, `kolonna ${b} sm tomoni`, a / 2, -b / 2, 0, 1, 1, 0), at(unit, `kolonna ${b} sm tomoni`, -a / 2, -b / 2, 0, 1, -1, 0)]);
          outerCorners(unit, a, b, H);
        }
        shapes.push({ part: index, type: part.type, a, b, H, count, tieMode: part.tieMode === 'both' ? 'both' : 'short' });
      } else if (part.type === 'plita') {
        /* Monolit: yerda alohida yoki boshqa qismning (kolonna, devor, uy) tepasida; chetiga tik qolip ixtiyoriy */
        const hasTarget = part.onto !== undefined && part.onto !== null && part.onto !== '';
        const target = hasTarget ? parts[Number(part.onto)] : null;
        if (hasTarget && (!target || target === part || (target.type === 'plita' && !target.beam))) return errors.push(`${name}: monolit qo'yiladigan qism topilmadi`);
        const y0 = target ? heightOf(target, parts) : 0;
        let { A, B } = part;
        if (target && part.size !== 'qol') {
          const o = outlineOf(target, parts);
          if (!o) return errors.push(`${name}: bu qismning konturini olib bo'lmaydi, o'lchamni o'zingiz kiriting`);
          ({ A, B } = o);
        }
        if (!need(A, B)) return errors.push(`${name}: uzunlik va enini kiriting`);
        /* Regil (to'sin): faqat uzun tomonlarida tik qolip, ikki yoni tortqi bilan tortiladi */
        const beam = Boolean(part.beam);
        const rim = beam || Boolean(part.rim);
        const T = part.T;
        if (rim && !need(T)) return errors.push(`${name}: ${beam ? "regil balandligini" : 'plita qalinligini'} kiriting (tik qolip uchun)`);
        const count = target ? 1 : part.count || 1;
        level = { y: y0, index: 0 };
        for (let unit = 0; unit < count; unit++) {
          segment(A, B, [at(unit, 'monolit', -A / 2, -B / 2, 1, 0, 0, 0)], { mayExceed: false });
          if (rim) {
            /* Plita chetidagi tik qolip: plita qalinligicha, tashqariga qaragan */
            const side = (label, x, z, ux, uz, nx, nz) => {
              const place = at(unit, label, x, z, ux, uz, nx, nz);
              place.place.rim = true;
              return place;
            };
            segment(A, T, [side('monolit chet (uzunligi)', -A / 2, B / 2, 1, 0, 0, 1), side('monolit chet (uzunligi)', -A / 2, -B / 2, 1, 0, 0, -1)], {});
            if (!beam) {
              segment(B, T, [side('monolit chet (eni)', A / 2, -B / 2, 0, 1, 1, 0), side('monolit chet (eni)', -A / 2, -B / 2, 0, 1, -1, 0)], {});
              outerCorners(unit, A, B, T);
            }
          }
        }
        level = { y: 0, index: 0 };
        shapes.push({ part: index, type: part.type, A, B, count, y0, onto: target ? Number(part.onto) : null, rim, beam, T: rim ? T : 0, H: rim ? T : 0 });
      }
    });

    for (const shape of shapes) shape.pipes = ['h', 'v', 'hv'].includes((parts[shape.part] || {}).pipes) ? parts[shape.part].pipes : '';
    return { segments, outer, inner, shapes, errors };
  }

  /*
   * Bog'lash detallari. Har bir yuz chizig'ida yonma-yon turgan narsalar (apalavka, burchak)
   * orasida tik chok bor; ustma-ust apalavkalar orasida yotiq chok. Choklarga shtir va pona
   * qo'yiladi. Devorning ikkala yuzida bir joyga to'g'ri kelgan chokdan tortqi o'tadi.
   */
  /*
   * Truba (obvyazka): qismda "Truba" tanlangan bo'lsa — har apalavka qatorining ustki va pastki chetida
   * yuz bo'ylab gorizontal truba (katta ilgak) va/yoki yuz uchlarida tik truba (kichik ilgak).
   * Truba ombordagi uzunlikdan (kiritilmagan bo'lsa 3 m) kesiladi, bir bo'lakka ~75 sm ga bitta ilgak.
   * Qisqa yuzlar (devor uchi, kichik kolonna) va monolit uchun qo'yilmaydi.
   */
  const PIPE_MIN_FACE = 100;
  const PIPE_INSET = 15;
  const PIPE_DEFAULT = 300;
  const HOOK_STEP = 75;
  function pipeLayout(faces, shapeOf, stock) {
    const segments = [];
    const verticals = new Set();
    for (const face of faces) {
      const { part, unit, x, z, ux, uz, nx, nz } = face.place;
      const shape = shapeOf.get(part);
      const mode = shape.pipes || '';
      if (!mode || shape.type === 'plita' || face.L < PIPE_MIN_FACE) continue;
      const ref = face.columns.find((column) => !column.filler);
      if (!ref) continue;
      const base = face.place.y || 0;
      const heights = [];
      let y = 0;
      let rows = 0;
      for (const piece of ref.pieces) {
        const top = Math.min(piece.h, face.H - y);
        if (top <= 0) break;
        if (top >= 40) heights.push(y + PIPE_INSET, y + top - PIPE_INSET);
        else heights.push(y + top / 2);
        y += piece.h;
        rows++;
      }
      if (mode.includes('h')) {
        for (const at of heights) {
          segments.push({ kind: 'h', part, unit, y1: base + at, y2: base + at, x1: x, z1: z, x2: x + ux * face.L, z2: z + uz * face.L, nx, nz, len: face.L });
        }
      }
      if (mode.includes('v')) {
        for (const end of [0, face.L]) {
          const vx = x + ux * end;
          const vz = z + uz * end;
          const key = [part, unit, face.place.layer || 0, vx, vz].join('|');
          if (verticals.has(key)) continue;
          verticals.add(key);
          segments.push({ kind: 'v', part, unit, y1: base, y2: base + face.H, x1: vx, z1: vz, x2: vx, z2: vz, nx, nz, len: face.H });
        }
      }
    }

    /* Ombordagi uzunliklardan kesib olish: avval yetadigan eng qisqasi, bo'lmasa eng uzunini olib davom */
    const assumed = !stock.length;
    const lengths = [...new Set(assumed ? [PIPE_DEFAULT] : stock)].sort((a, b) => a - b);
    const byLength = new Map();
    let bigHooks = 0;
    let smallHooks = 0;
    for (const seg of segments) {
      let rest = seg.len;
      seg.hooks = 0;
      while (rest > 0) {
        const fit = lengths.find((length) => length >= rest);
        const piece = fit || lengths[lengths.length - 1];
        byLength.set(piece, (byLength.get(piece) || 0) + 1);
        const hooks = Math.max(2, Math.ceil(Math.min(rest, piece) / HOOK_STEP));
        seg.hooks += hooks;
        rest -= piece;
      }
      if (seg.kind === 'h') bigHooks += seg.hooks;
      else smallHooks += seg.hooks;
    }
    return {
      segments, assumed, bigHooks, smallHooks,
      total: segments.reduce((sum, seg) => sum + seg.len, 0),
      horizontal: segments.filter((seg) => seg.kind === 'h').length,
      vertical: segments.filter((seg) => seg.kind === 'v').length,
      byLength: [...byLength].map(([length, count]) => ({ length, count })).sort((a, b) => a.length - b.length),
    };
  }

  function hardware(faces, corners, shapes, settings = {}) {
    const pinsFor = (length) => (settings.pins && settings.pins[length] != null ? settings.pins[length] : defaultPins(length));
    const tiesFor = (length) => (settings.ties && settings.ties[length] != null ? settings.ties[length] : defaultTies(length));
    const shapeOf = new Map(shapes.map((s) => [s.part, s]));
    const lines = new Map();
    const keyOf = (part, unit, axis, fixed, n, layer = 0) => [part, unit, axis, fixed, n, layer].join('|');

    /* Har qatlam alohida chiziq: choklar va tortqi shu qatlam ichida */
    const add = (part, unit, axis, fixed, n, item, level) => {
      const key = keyOf(part, unit, axis, fixed, n, level.layer);
      if (!lines.has(key)) lines.set(key, { part, unit, axis, fixed, n, layer: level.layer, y: level.y, H: level.H, items: [], joints: new Map() });
      lines.get(key).items.push(item);
    };

    let pins = 0;
    for (const face of faces) {
      const { part, unit, x, z, ux, nx, nz } = face.place;
      if (shapeOf.get(part).type === 'plita' && !face.place.rim) continue;
      const level = { layer: face.place.layer || 0, y: face.place.y || 0, H: face.H };
      let at = ux ? x : z;
      for (const column of face.columns) {
        const pieces = column.pieces.map((p) => p.h);
        add(part, unit, ux ? 'x' : 'z', ux ? z : x, ux ? nz : nx, { a: at, b: at + column.width, pieces, panel: true }, level);
        pins += (pieces.length - 1) * pinsFor(column.width);
        at += column.width;
      }
    }
    for (const corner of corners) {
      const { part, unit, x, z, sx, sz } = corner;
      const size = corner.kind === 'ichki' ? corner.size : 0;
      const pieces = corner.pieces.map((p) => p.h);
      const angle = corner.kind === 'tashqi';
      const level = { layer: corner.layer || 0, y: corner.y || 0, H: corner.H };
      add(part, unit, 'x', z, sz, { a: Math.min(x, x + sx * size), b: Math.max(x, x + sx * size), pieces, angle }, level);
      add(part, unit, 'z', x, sx, { a: Math.min(z, z + sz * size), b: Math.max(z, z + sz * size), pieces, angle }, level);
    }

    const total = (list) => list.reduce((sum, h) => sum + h, 0);
    for (const line of lines.values()) {
      line.items.sort((p, q) => p.a - q.a || p.b - q.b);
      for (let i = 1; i < line.items.length; i++) {
        const [left, right] = [line.items[i - 1], line.items[i]];
        if (left.b !== right.a) continue; // orada taxta yoki bo'shliq
        const panels = [left, right].filter((item) => item.panel);
        const pieces = (panels.length ? panels : [left, right]).map((item) => item.pieces).sort((p, q) => total(p) - total(q))[0];
        pins += pieces.reduce((sum, h) => sum + pinsFor(h), 0);
        if (!left.angle && !right.angle) line.joints.set(right.a, pieces);
      }
    }

    /* Qatlamlar orasidagi yotiq chok: yuqori qatlam apalavkalari pastki qatlam bilan bir tomonda ulanadi */
    for (const line of lines.values()) {
      if (!line.layer) continue;
      const below = lines.get(keyOf(line.part, line.unit, line.axis, line.fixed, line.n, line.layer - 1));
      if (!below) continue;
      for (const item of line.items) if (item.panel) pins += pinsFor(item.b - item.a);
    }

    /* Tortqi: uy poydevori va ikki tomonli devorda */
    const ties = new Map();
    const tiePoints = [];
    let unmatched = 0;
    const noTie = new Map(); // omborda uzunligi yo'q tortqi: uzunlik -> chok soni
    for (const line of lines.values()) {
      const shape = shapeOf.get(line.part);
      const longSide = shape.type === 'devor' && line.axis === 'x';
      const column = shape.type === 'kolonna';
      const beamSide = shape.beam && line.axis === 'x';
      if (line.n !== 1 || (!shape.walls && !longSide && !column && !beamSide)) continue;
      /* Kolonnada tortqi ro'baro' yuzlarni kolonna kesimi bo'ylab tortadi: x chizig'ida b, z chizig'ida a */
      /* Kolonnada sukut bo'yicha tortqi parallel, faqat qisqa kesim bo'ylab; 'both' — ikkala yo'nalishda, balandligi siljitilgan */
      if (column && shape.tieMode !== 'both' && line.axis !== (shape.b <= shape.a ? 'x' : 'z')) continue;
      const thickness = (beamSide ? shape.B : column ? (line.axis === 'x' ? shape.b : shape.a) : shape.walls ? shape.walls[line.axis][line.fixed] : shape.t) || null;
      const other = lines.get(keyOf(line.part, line.unit, line.axis, line.fixed - (thickness || DEFAULT_WALL), -1, line.layer));
      if (!other) continue;

      const covers = (side, at) => side.items.some((item) => item.a < at && item.b > at);
      for (const at of other.joints.keys()) if (!line.joints.has(at) && covers(line, at)) unmatched++;

      for (const [at, pieces] of line.joints) {
        if (!other.joints.has(at)) {
          if (covers(other, at)) unmatched++;
          continue;
        }
        if (thickness != null && settings.tieLengths && !settings.tieLengths.includes(thickness)) {
          noTie.set(thickness, (noTie.get(thickness) || 0) + 1);
          continue;
        }
        const heights = [];
        let y = 0;
        const lift = line.y; // qatlamning balandlik boshi
        for (const h of pieces) {
          const inside = Math.min(h, line.H - y); // faqat beton balandligida
          if (inside <= 0) break;
          /* Tortqi apalavka yon profilidagi teshiklarning ba'zisidan o'tadi (120 da 7 tadan 3 tasi: 2-, 4-, 6-teshik) */
          const slots = Math.max(1, pinsFor(h));
          const count = Math.min(tiesFor(inside), slots);
          const turn = column && line.axis === 'z' && slots > count; // ikkinchi yo'nalish qo'shni teshikdan o'tadi
          for (let k = 0; k < count; k++) {
            let slot = Math.round(((k + 0.5) * slots) / count - 0.5);
            if (turn) slot = slot + 1 < slots ? slot + 1 : slot - 1;
            const at = (y + ((slot + 0.5) * h) / slots);
            if (at < line.H) heights.push(lift + at);
          }
          y += h;
        }
        ties.set(thickness, (ties.get(thickness) || 0) + heights.length);
        tiePoints.push({
          part: line.part, unit: line.unit, axis: line.axis, at,
          from: line.fixed, to: line.fixed - (thickness || DEFAULT_WALL), heights,
        });
      }
    }

    return {
      pins,
      ties: [...ties].map(([length, count]) => ({ length, count })).sort((a, b) => a.length - b.length),
      tiePoints,
      unmatched,
      noTie: [...noTie].map(([length, joints]) => ({ length, joints })).sort((a, b) => a.length - b.length),
      pipes: shapes.some((shape) => shape.pipes) ? pipeLayout(faces, shapeOf, settings.pipeLengths || []) : null,
    };
  }

  function run(parts, inventory, unlimited) {
    const panels = inventory.filter((i) => i.kind === 'panel' && i.w > 0 && i.h > 0);
    const innerItems = inventory.filter((i) => i.kind === 'burchak' && i.w > 0 && i.h > 0);
    const outerItems = inventory.filter((i) => i.kind === 'tashqi' && i.h > 0);
    const stock = new Map(inventory.map((i) => [i.id, unlimited && i.qty > 0 ? UNLIMITED : i.qty || 0]));
    const initial = new Map(stock);

    /* Ichki burchak o'lchami butun hisobda bitta: ombordagi eng kichigi */
    const c = innerItems.length ? Math.min(...innerItems.map((i) => i.w)) : DEFAULT_INNER;
    const { segments, outer, inner, shapes, errors } = describe(parts, c);

    const corners = [
      ...outer.map((position) => takeCorner(outerItems, position, stock)),
      ...inner.map((position) => takeCorner(innerItems.filter((i) => i.w === c), position, stock)),
    ];
    const openCorners = corners.filter((k) => k.height < k.H).length;

    /* Avval aniq razmerli bo'laklar (burchak, tutashuv), keyin tor tomonlar, keyin kattalari */
    const longest = Math.max(0, ...panels.map((p) => Math.max(p.w, p.h)));
    const rank = (s) => (s.special ? 0 : s.L < longest ? 1 : 2);
    segments.sort((a, b) => rank(a) - rank(b) || b.L * b.H - a.L * a.H);

    /* Burchaklarga ketganidan ortgan ichki burchaklar — to'ldiruvchi (plitada emas) */
    const fillers = innerItems.map((i) => ({ id: i.id, w: i.w, h: i.h, filler: true }));

    /* Qo'lda terilganlar birinchi: ombordan ularga ketgani ayriladi, qolgani avtomatik teriladi */
    const items = new Map(inventory.map((i) => [i.id, i]));
    for (const segment of segments) {
      segment.keys = segment.sides.map((side) => faceKey(side.place, segment.L, segment.H));
      segment.hand = segment.sides.map((side, i) => {
        const saved = parts[side.place.part].manual;
        return handColumns(saved && saved[segment.keys[i]], items);
      });
      for (const columns of segment.hand) if (columns) take(stock, columns);
    }

    const faces = [];
    let missing = 0;
    let total = 0;
    for (const segment of segments) {
      const { L, H, hand } = segment;
      const fitted = !hand.some(Boolean)
        ? fitSegment(segment, panels, fillers, stock)
        : hand.map((columns, i) => columns || fitSegment({ ...segment, sides: [segment.sides[i]] }, panels, fillers, stock)[0]);

      segment.sides.forEach((side, i) => {
        const columns = fitted[i];
        total += L * H;
        missing += L * H - score(columns, H).area;

        /* Yopilmay qolgan joylar (taxta bilan) */
        const gaps = [];
        const rest = L - widthOf(columns);
        if (rest > 0) gaps.push({ w: rest, h: H });
        for (const column of columns) {
          if (column.height < H) gaps.push({ w: column.width, h: H - column.height });
        }
        faces.push({
          ...side, L, H, columns, gaps,
          special: Boolean(segment.special),
          key: segment.keys[i],
          mate: segment.keys.length === 2 ? segment.keys[1 - i] : null,
          manual: Boolean(hand[i]),
        });
      });
    }

    const used = new Map(inventory.map((i) => [i.id, initial.get(i.id) - stock.get(i.id)]));
    return { faces, corners, openCorners, shapes, used, missing, total, errors };
  }

  function calculate(parts, inventory, settings) {
    const result = run(parts, inventory, false);
    /* Tortqi faqat omborda bor uzunlikda qo'yiladi (omborga kiritilmagan bo'lsa, doimiy razmerlar) */
    const owned = inventory.filter((i) => i.kind === 'tortqi' && i.h > 0).map((i) => i.h);
    const tieLengths = owned.length ? owned : TIE_SIZES;
    const pipeLengths = inventory.filter((i) => i.kind === 'truba' && i.h > 0).map((i) => i.h);
    result.hardware = hardware(result.faces, result.corners, result.shapes, { tieLengths, pipeLengths, ...settings });
    result.shortage = [];

    /* Ombor cheksiz bo'lganda yaxshiroq yopilsa, demak apalavka yetmayapti */
    const anyStock = inventory.map((i) => ({ ...i, qty: i.qty || 1 }));
    const ideal = run(parts, anyStock, true);
    const short = ideal.missing < result.missing || ideal.openCorners < result.openCorners;
    for (const item of inventory) {
      const over = result.used.get(item.id) - (item.qty || 0); // qo'lda ortiqcha qo'yilgan
      const wanted = short ? ideal.used.get(item.id) - (item.qty || 0) : 0;
      const more = Math.max(over, wanted);
      if (more > 0) result.shortage.push({ id: item.id, more });
    }
    return result;
  }

  /* Tovarning narx va og'irlik jadvalidagi kaliti */
  const priceKey = (kind, w, h) => `${kind}:${kind === 'panel' || kind === 'burchak' ? w : 0}:${kind === 'shtir' || kind === 'ilgak_kichik' || kind === 'ilgak_katta' ? 0 : h}`;

  /*
   * Jami narx va og'irlik. prices: { kalit: { price, kg } } — bitta dona uchun.
   * discount: { mode: 'percent' | 'sum' | 'final', value } — foiz, summa yoki kelishilgan yakuniy narx.
   */
  function pricing(result, inventory, prices = {}, discount = {}) {
    const lines = [];
    const add = (kind, w, h, count) => {
      if (!(count > 0)) return;
      const key = priceKey(kind, w, h);
      const { price = 0, kg = 0 } = prices[key] || {};
      lines.push({ key, kind, w, h, count, price, kg, sum: count * price, weight: count * kg, noPrice: !(price > 0), noKg: !(kg > 0) });
    };
    for (const item of inventory) {
      if (item.kind === 'panel' || item.kind === 'burchak' || item.kind === 'tashqi') add(item.kind, item.w, item.h, result.used.get(item.id));
    }
    add('shtir', 0, 0, result.hardware.pins);
    for (const { length, count } of result.hardware.ties) if (length != null) add('tortqi', 0, length, count);
    if (result.hardware.pipes) {
      for (const { length, count } of result.hardware.pipes.byLength) add('truba', 0, length, count);
      add('ilgak_katta', 0, 0, result.hardware.pipes.bigHooks);
      add('ilgak_kichik', 0, 0, result.hardware.pipes.smallHooks);
    }

    const subtotal = lines.reduce((sum, line) => sum + line.sum, 0);
    const weight = lines.reduce((sum, line) => sum + line.weight, 0);
    const value = Math.max(0, Number(discount.value) || 0);
    let amount = 0;
    if (discount.mode === 'percent') amount = Math.round((subtotal * Math.min(value, 100)) / 100);
    else if (discount.mode === 'sum') amount = Math.min(value, subtotal);
    else if (discount.mode === 'final' && value > 0) amount = subtotal - value; // manfiy bo'lsa — ustama
    return {
      lines, subtotal, weight, amount, total: subtotal - amount,
      noPrice: lines.filter((line) => line.noPrice), noKg: lines.filter((line) => line.noKg),
    };
  }

  const api = { calculate, pricing, priceKey, fitFace, bestStack, describe, planGrid, defaultPins, defaultTies, TIE_SIZES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
