/*
 * Hisob natijasini 3D ko'rsatish. Tashqi kutubxonasiz (WebGL), internetsiz ishlaydi.
 * Hamma detal o'qlarga parallel "g'isht"lardan yig'iladi. O'lchov: santimetr, y — yuqoriga.
 */
(function (root) {
  'use strict';

  const COLORS = {
    frame: [0.93, 0.72, 0.10],
    plywood: [0.19, 0.17, 0.17],
    outer: [0.52, 0.10, 0.16],
    inner: [0.30, 0.34, 0.42],
    wood: [0.80, 0.62, 0.38],
    open: [0.95, 0.15, 0.10],
    floor: [0.70, 0.71, 0.73],
    tie: [0.16, 0.18, 0.20],
    pipe: [0.62, 0.65, 0.70],
    pin: [0.86, 0.87, 0.89],
    hook: [0.20, 0.22, 0.25],
    oldWall: [0.55, 0.53, 0.50],
  };
  /* Razmerlarni ajratish ranglari (burchak va taxta ranglaridan farqli) */
  const PALETTE = [
    [0.18, 0.49, 0.88], [0.97, 0.55, 0.13], [0.18, 0.66, 0.31], [0.58, 0.36, 0.84],
    [0.05, 0.70, 0.70], [0.91, 0.32, 0.62], [0.95, 0.80, 0.10], [0.55, 0.62, 0.15],
    [0.40, 0.75, 0.96], [0.62, 0.40, 0.24],
  ];
  const darker = (color) => color.map((c) => c * 0.62);
  const DEPTH = 6.3; // apalavka ramkasining qalinligi
  const PLY = 1.2;
  const BAR = 2.4;

  /* ---------- Sahnani yig'ish ---------- */

  function createScene() {
    const scene = {
      boxes: [], lines: [], picks: [], labels: [], counts: new Map(),
      min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity],
      stage: 1, // yig'ish qadami: 1 apalavka, 2 shtir-pona, 3 tortqi, 4 truba
      group: 0, dir: [0, 0, 0], travel: 0, // animatsiya: bir vaqtda keladigan detallar guruhi
      groupCount: 0, lineMeta: [],
    };
    /* Yangi guruh boshlanadi: detal shu yo'nalishdan travel sm masofadan kelib o'rniga tushadi */
    scene.begin = (dir, travel = 45) => { scene.group = ++scene.groupCount; scene.dir = dir; scene.travel = travel; };
    scene.end = () => { scene.group = 0; };
    scene.count = (id) => scene.counts.set(id, (scene.counts.get(id) || 0) + 1);

    scene.box = (a, b, color, countInBounds = true) => {
      const min = [0, 1, 2].map((i) => Math.min(a[i], b[i]));
      const max = [0, 1, 2].map((i) => Math.max(a[i], b[i]));
      scene.boxes.push({ min, max, color, stage: scene.stage, group: scene.group, dir: scene.dir, travel: scene.travel });
      if (countInBounds) {
        for (let i = 0; i < 3; i++) {
          scene.min[i] = Math.min(scene.min[i], min[i]);
          scene.max[i] = Math.max(scene.max[i], max[i]);
        }
      }
      return { min, max };
    };
    return scene;
  }

  /* Tomon koordinatasi: u — uzunlik bo'ylab, v — balandlik, d — betondan tashqariga */
  const point = (frame, u, v, d) => [0, 1, 2].map((i) => frame.P[i] + frame.U[i] * u + frame.V[i] * v + frame.N[i] * d);

  /* Yozuv joyi: apalavkaning ikkala yuzi (tashqi ramka va ichki faner tomoni) */
  function addLabel(scene, frame, u, v, w, h, depth, text) {
    const ring = (d) => [[u, v], [u + w, v], [u + w, v + h], [u, v + h]].map(([a, b]) => point(frame, a, b, d));
    scene.labels.push({ text, normal: frame.N, front: ring(depth + 0.6), back: ring(-0.6) });
  }

  function addPanel(scene, frame, u, v, w, h, style, text) {
    scene.begin(frame.N, 45);
    const box = (u1, v1, d1, u2, v2, d2, c) => scene.box(point(frame, u1, v1, d1), point(frame, u2, v2, d2), c);
    const g = 0.5;
    const color = style.frame;

    box(u + g, v + g, 0, u + w - g, v + h - g, PLY, style.face);
    box(u + g, v + g, PLY, u + BAR, v + h - g, DEPTH, color);
    box(u + w - BAR, v + g, PLY, u + w - g, v + h - g, DEPTH, color);
    box(u + BAR, v + g, PLY, u + w - BAR, v + BAR, DEPTH, color);
    box(u + BAR, v + h - BAR, PLY, u + w - BAR, v + h - g, DEPTH, color);

    /* Ko'ndalang qovurg'alar taxminan har 30 sm da, uzun tomonga ko'ndalang */
    const upright = h >= w;
    const count = Math.round((upright ? h : w) / 30);
    for (let k = 1; k < count; k++) {
      const at = (k * (upright ? h : w)) / count;
      if (upright) box(u + BAR, v + at - BAR / 2, PLY, u + w - BAR, v + at + BAR / 2, DEPTH - 0.6, color);
      else box(u + at - BAR / 2, v + BAR, PLY, u + at + BAR / 2, v + h - BAR, DEPTH - 0.6, color);
    }

    /* Apalavkalar chegarasi ko'rinib turishi uchun qora chiziq */
    const ring = [[u, v], [u + w, v], [u + w, v + h], [u, v + h]].map(([a, b]) => point(frame, a, b, DEPTH + 0.15));
    for (let i = 0; i < 4; i++) {
      scene.lines.push(ring[i], ring[(i + 1) % 4]);
      scene.lineMeta.push({ group: scene.group, stage: scene.stage, dir: scene.dir, travel: scene.travel });
    }

    const a = point(frame, u, v, 0);
    const b = point(frame, u + w, v + h, DEPTH);
    scene.picks.push({ min: [0, 1, 2].map((i) => Math.min(a[i], b[i])), max: [0, 1, 2].map((i) => Math.max(a[i], b[i])), text });
    scene.end();
  }

  function addFace(scene, frame, face, look) {
    const { nameOf, colorOf } = look;
    let u = 0;
    for (const column of face.columns) {
      let v = 0;
      for (const piece of column.pieces) {
        const text = `${nameOf(piece.id)}${piece.turned ? ', yotqizib' : ''} — ${face.label}`;
        const color = colorOf && colorOf(piece.id);
        const style = piece.filler ? { face: COLORS.inner, frame: COLORS.inner }
          : color ? { face: color, frame: darker(color) } : { face: COLORS.plywood, frame: COLORS.frame };
        addPanel(scene, frame, u, v, column.width, piece.h, style, text);
        addLabel(scene, frame, u, v, column.width, piece.h, DEPTH,
          piece.filler ? `burchak ${column.width}` : nameOf(piece.id).replace(' sm', ''));
        scene.count(piece.id);
        v += piece.h;
      }
      u += column.width;
    }

    /* Choklardagi shtir-pona: qo'shni apalavkalar orasida, ramka teshiklarida */
    scene.stage = 2;
    let edge = 0;
    face.columns.forEach((column, i) => {
      if (i > 0) {
        let v = 0;
        scene.begin(frame.N, 14);
        for (const piece of column.pieces) {
          const slots = Math.max(2, Math.round(piece.h / 15) - 1);
          for (let k = 0; k < slots; k++) {
            const y = v + ((k + 0.5) * piece.h) / slots;
            scene.box(point(frame, edge - 1.8, y - 0.9, DEPTH - 0.6), point(frame, edge + 1.8, y + 0.9, DEPTH + 0.9), COLORS.pin);
          }
          v += piece.h;
        }
        scene.end();
      }
      edge += column.width;
    });
    scene.stage = 1;

    /* Apalavka tushmagan joylar: taxta */
    const wood = (u1, v1, u2, v2) => {
      scene.begin(frame.N, 30);
      const box = scene.box(point(frame, u1, v1, 0), point(frame, u2, v2, 2.5), COLORS.wood);
      scene.picks.push({ ...box, text: `Bo'sh joy ${Math.round(u2 - u1)}×${Math.round(v2 - v1)} sm (taxta) — ${face.label}` });
      addLabel(scene, frame, u1, v1, u2 - u1, v2 - v1, 2.5, `taxta ${Math.round(u2 - u1)}`);
      scene.end();
    };
    if (face.L > u) wood(u + 0.3, 0, face.L, face.H);
    let at = 0;
    for (const column of face.columns) {
      if (column.height < face.H) wood(at + 0.3, column.height + 0.3, at + column.width - 0.3, face.H);
      at += column.width;
    }
  }

  /*
   * Tashqi burchak: ikki apalavka orasidagi burchak bo'shlig'ini yopadigan L profil.
   * Uning cho'qqisi betonning burchagida (beton tomonga qaragan), ikki qanoti esa tashqariga,
   * ikkala apalavka ramkasining chekka yuzi bo'ylab chiqadi va shtir-pona bilan ulanadi.
   */
  function addOuterCorner(scene, x, z, sx, sz, corner, nameOf) {
    const thick = 1.2; // qanot qalinligi
    const leg = DEPTH + 2; // qanot uzunligi: ramka chuqurligidan sal uzun
    const y0 = corner.y || 0; // qatlamning balandlik boshi
    let y = y0;
    for (const piece of corner.pieces) {
      scene.begin([sx, 0, sz], 40);
      const top = y + piece.h - 0.6;
      /* 1-qanot 1-apalavka ramkasining chekka yuziga, 2-qanot 2-apalavkaning chekka yuziga taqalgan */
      const a = scene.box([x, y, z], [x + sx * thick, top, z + sz * leg], COLORS.outer);
      const b = scene.box([x, y, z], [x + sx * leg, top, z + sz * thick], COLORS.outer);
      for (const box of [a, b]) scene.picks.push({ ...box, text: nameOf(piece.id) });
      scene.count(piece.id);
      /* Shtir-ponalar: qanotdan ramka teshigiga o'tadi */
      scene.stage = 2;
      for (let k = y + 15; k < top; k += 30) {
        scene.box([x + sx * thick, k, z + sz * 3], [x + sx * (thick + 3), k + 1.8, z + sz * 4.8], COLORS.floor);
        scene.box([x + sx * 3, k, z + sz * thick], [x + sx * 4.8, k + 1.8, z + sz * (thick + 3)], COLORS.floor);
      }
      scene.stage = 1;
      scene.end();
      y += piece.h;
    }
    if (y < y0 + corner.H) {
      const box = scene.box([x, y, z], [x + sx * DEPTH, y0 + corner.H, z + sz * DEPTH], COLORS.open);
      scene.picks.push({ ...box, text: 'Bu yerga tashqi burchak yetmadi' });
    }
  }

  function addInnerCorner(scene, x, z, sx, sz, corner, nameOf) {
    const y0 = corner.y || 0;
    let v = 0;
    for (const piece of corner.pieces) {
      const text = nameOf(piece.id);
      const style = { face: COLORS.inner, frame: COLORS.inner };
      addPanel(scene, { P: [x, y0, z], U: [sx, 0, 0], V: [0, 1, 0], N: [0, 0, sz] }, 0, v, corner.size, piece.h, style, text);
      addPanel(scene, { P: [x, y0, z], U: [0, 0, sz], V: [0, 1, 0], N: [sx, 0, 0] }, 0, v, corner.size, piece.h, style, text);
      scene.count(piece.id);
      v += piece.h;
    }
    if (v < corner.H) {
      const box = scene.box([x, y0 + v, z], [x + sx * 2, y0 + corner.H, z + sz * 2], COLORS.open);
      scene.picks.push({ ...box, text: 'Bu yerga ichki burchak yetmadi' });
    }
  }

  const perRow = (count) => (count <= 6 ? count : Math.ceil(Math.sqrt(count)));

  /* Bitta ish qismi qancha joy egallaydi (x bo'yicha) */
  function widthOf(shape) {
    if (shape.rects) return shape.A + 80;
    if (shape.type === 'kolonna') return perRow(shape.count) * (shape.a + 90);
    if (shape.type === 'devor') return shape.L + 80;
    return shape.A + 80;
  }

  /* Qism ichidagi har bir dona (kolonna, devor, plita) markazi: [x, z] */
  function layout(shape, left) {
    const cx = left + widthOf(shape) / 2;
    if (shape.type === 'kolonna') {
      const columns = perRow(shape.count);
      return (unit) => [
        left + (shape.a + 90) * ((unit % columns) + 0.5),
        -Math.floor(unit / columns) * (shape.b + 110),
      ];
    }
    if (shape.type === 'devor' && !shape.rects) return (unit) => [cx, -unit * ((shape.t || 20) + 100)];
    if (shape.type === 'plita') return (unit) => [cx, -unit * (shape.B + 100)];
    return () => [cx, 0];
  }

  /* [markaz x, markaz z, qaysi uch (-1 chap, 1 o'ng)] */
  function oldWalls(shape, center) {
    const list = [];
    if (shape.type !== 'devor') return list;
    for (let unit = 0; unit < shape.count; unit++) {
      const [x, z] = center(unit);
      shape.abuts.forEach((wall, end) => { if (wall) list.push([x, z, end ? 1 : -1]); });
    }
    return list;
  }

  function addShape(scene, shape, left, result, look) {
    const { nameOf } = look;
    const center = layout(shape, left);
    /* Yerdagi monolit tomga ko'tarib ko'rsatiladi; boshqa qismning tepasida uning balandligida turadi */
    const lift = shape.type === 'plita' && shape.onto == null ? 20 : 0;

    for (const face of result.faces) {
      if (face.place.part !== shape.part) continue;
      const { unit, x, z, ux, uz, nx, nz } = face.place;
      const [cx, cz] = center(unit);
      const flat = shape.type === 'plita' && !face.place.rim;
      const frame = flat
        ? { P: [cx + x, (face.place.y || 0) + lift, cz + z], U: [1, 0, 0], V: [0, 0, 1], N: [0, -1, 0] }
        : { P: [cx + x, (face.place.y || 0) + lift, cz + z], U: [ux, 0, uz], V: [0, 1, 0], N: [nx, 0, nz] };
      addFace(scene, frame, face, look);
    }

    for (const corner of result.corners) {
      if (corner.part !== shape.part) continue;
      const [cx, cz] = center(corner.unit);
      const add = corner.kind === 'tashqi' ? addOuterCorner : addInnerCorner;
      add(scene, cx + corner.x, cz + corner.z, corner.sx, corner.sz, lift ? { ...corner, y: (corner.y || 0) + lift } : corner, nameOf);
    }

    /* Г va П devorning taqaladigan uchlaridagi mavjud devor */
    for (const [x1, z1, x2, z2] of shape.olds || []) {
      const [cx] = center(0);
      scene.box([cx + x1, 0, z1], [cx + x2, shape.H + 30, z2], COLORS.oldWall);
    }

    /* Devor uchi taqaladigan mavjud devor */
    for (const [cx, cz, side] of oldWalls(shape, center)) {
      const x = cx + (side * shape.L) / 2;
      const half = (shape.t || 20) / 2 + 40;
      scene.box([x, 0, cz - half], [x + side * 20, shape.H + 30, cz + half], COLORS.oldWall);
    }

    /* Tortqilar: bir yuzdagi chokdan ikkinchisiga o'tgan yassi temir */
    scene.stage = 3;
    for (const tie of result.hardware.tiePoints) {
      if (tie.part !== shape.part) continue;
      const [cx, cz] = center(tie.unit);
      const reach = DEPTH + 3;
      const from = Math.max(tie.from, tie.to) + reach;
      const to = Math.min(tie.from, tie.to) - reach;
      const sign = tie.from >= tie.to ? 1 : -1;
      scene.begin(tie.axis === 'x' ? [0, 0, sign] : [sign, 0, 0], 70);
      for (const y of tie.heights) {
        if (tie.axis === 'x') scene.box([cx + tie.at - 0.4, y - 1.5, cz + from], [cx + tie.at + 0.4, y + 1.5, cz + to], COLORS.tie);
        else scene.box([cx + from, y - 1.5, cz + tie.at - 0.4], [cx + to, y + 1.5, cz + tie.at + 0.4], COLORS.tie);
      }
      scene.end();
    }

    /* Truba: apalavka ramkasining tashqi tomonida, ilgak bilan (gorizontalga katta, tikka kichik) */
    scene.stage = 4;
    for (const seg of (result.hardware.pipes && result.hardware.pipes.segments) || []) {
      if (seg.part !== shape.part) continue;
      const [cx, cz] = center(seg.unit);
      const out = DEPTH + 3.4;
      const half = 2.4;
      const xs = [seg.x1, seg.x2].map((v) => cx + v + seg.nx * out);
      const zs = [seg.z1, seg.z2].map((v) => cz + v + seg.nz * out);
      const lift = shape.type === 'plita' && shape.onto == null ? 20 : 0;
      scene.begin([seg.nx, 0, seg.nz], 45);
      const box = scene.box(
        [Math.min(...xs) - half, seg.y1 + lift - (seg.kind === 'h' ? half : 0), Math.min(...zs) - half],
        [Math.max(...xs) + half, seg.y2 + lift + (seg.kind === 'h' ? half : 0), Math.max(...zs) + half],
        COLORS.pipe);
      scene.picks.push({ ...box, text: seg.kind === 'h' ? 'Truba (katta ilgak bilan)' : 'Truba (kichik ilgak bilan)', stage: 4 });
      const reach = seg.kind === 'h' ? 3.6 : 2.9;
      for (let k = 0; k < seg.hooks; k++) {
        const t = (k + 0.5) / seg.hooks;
        const hx = xs[0] + (xs[1] - xs[0]) * t;
        const hz = zs[0] + (zs[1] - zs[0]) * t;
        const hy = seg.y1 + (seg.y2 - seg.y1) * t + lift;
        const along = seg.kind === 'h' ? [Math.abs(seg.x2 - seg.x1) > 0 ? 1.2 : reach, Math.abs(seg.z2 - seg.z1) > 0 ? 1.2 : reach] : [reach, reach];
        scene.box([hx - along[0], seg.kind === 'v' ? hy - 1.2 : hy - reach, hz - along[1]], [hx + along[0], seg.kind === 'v' ? hy + 1.2 : hy + reach, hz + along[1]], COLORS.hook);
      }
      scene.end();
    }
    scene.stage = 1;
  }

  /* ---------- Tepadan chizma (daftarga chizilgandek), o'lchov santimetrda ---------- */

  const rgb = (color, white = 0) => `rgb(${color.map((c) => Math.round((c + (1 - c) * white) * 255)).join(',')})`;

  function planSvg(result, part, colorOf, selected) {
    const shape = result.shapes.find((s) => s.part === part);
    const center = layout(shape, 0);
    const depth = shape.c || 10;
    const out = [];
    const min = [Infinity, Infinity];
    const max = [-Infinity, -Infinity];

    const include = (x, z) => {
      min[0] = Math.min(min[0], x);
      min[1] = Math.min(min[1], z);
      max[0] = Math.max(max[0], x);
      max[1] = Math.max(max[1], z);
    };
    const rect = (x1, z1, x2, z2, fill, stroke = '#4b5563', extra = '') => {
      include(x1, z1);
      include(x2, z2);
      out.push(`<rect x="${Math.min(x1, x2)}" y="${Math.min(z1, z2)}" width="${Math.abs(x2 - x1)}" height="${Math.abs(z2 - z1)}" fill="${fill}" stroke="${stroke}" stroke-width="0.7"${extra}/>`);
    };
    const label = (x, z, value, vertical, size = 7.5) => {
      include(x, z);
      const turn = vertical ? ` transform="rotate(-90 ${x} ${z})"` : '';
      out.push(`<text x="${x}" y="${z}" font-size="${size}" text-anchor="middle" dominant-baseline="central" fill="#111827" pointer-events="none"${turn}>${value}</text>`);
    };
    const fillOf = (id) => rgb((colorOf && colorOf(id)) || COLORS.frame, 0.5);
    const wood = rgb(COLORS.wood, 0.3);

    /* Beton */
    const concrete = '#cfd3d8';
    if (shape.rects) {
      const { A, B } = shape;
      const [cx] = center(0);
      for (const [x1, z1, x2, z2] of shape.rects) rect(cx + x1, z1, cx + x2, z2, concrete, concrete);
      for (const room of shape.rooms) {
        const size = Math.min(44, Math.max(10, Math.min(room.w, room.h) / 9));
        label(cx + room.x + room.w / 2, room.z + room.h / 2, `${+(room.w / 100).toFixed(2)} × ${+(room.h / 100).toFixed(2)} m`, false, size);
      }
      label(cx, -B / 2 - depth - 24, `${+(A / 100).toFixed(2)} m`, false, 30);
      label(cx - A / 2 - depth - 24, 0, `${+(B / 100).toFixed(2)} m`, true, 30);
    } else if (shape.type !== 'plita') {
      for (let unit = 0; unit < shape.count; unit++) {
        const [x, z] = center(unit);
        const half = shape.type === 'kolonna' ? [shape.a / 2, shape.b / 2] : [shape.L / 2, (shape.t || 20) / 2];
        rect(x - half[0], z - half[1], x + half[0], z + half[1], concrete);
      }
    }

    for (const [x1, z1, x2, z2] of shape.olds || []) {
      const [cx] = center(0);
      rect(cx + x1, z1, cx + x2, z2, rgb(COLORS.oldWall));
    }
    for (const [cx, cz, side] of oldWalls(shape, center)) {
      const x = cx + (side * shape.L) / 2;
      const half = (shape.t || 20) / 2 + 30;
      rect(x, cz - half, x + side * 20, cz + half, rgb(COLORS.oldWall));
    }

    /* Yuqoridan qaraganda eng yuqori qatlam ko'rinadi: pastdan tepaga chizamiz */
    const byHeight = (a, b) => (a.place ? a.place.y || 0 : a.y || 0) - (b.place ? b.place.y || 0 : b.y || 0);
    for (const face of [...result.faces].sort(byHeight)) {
      if (face.place.part !== shape.part) continue;
      const { unit, x, z, ux, uz, nx, nz } = face.place;
      const [cx, cz] = center(unit);
      let u = 0;

      if (shape.type === 'plita' && !face.place.rim) {
        for (const column of face.columns) {
          let v = 0;
          for (const piece of column.pieces) {
            rect(cx + x + u, cz + z + v, cx + x + u + column.width, cz + z + v + piece.h, fillOf(piece.id), '#4b5563', ` data-face="${result.faces.indexOf(face)}"`);
            label(cx + x + u + column.width / 2, cz + z + v + piece.h / 2, `${column.width}×${piece.h}`, column.width < 50);
            v += piece.h;
          }
          if (v < face.H) rect(cx + x + u, cz + z + v, cx + x + u + column.width, cz + z + face.H, wood);
          u += column.width;
        }
        if (u < face.L) rect(cx + x + u, cz + z, cx + x + face.L, cz + z + face.H, wood);
        continue;
      }

      const strip = (from, to, fill, value, column) => {
        const x1 = cx + x + ux * from;
        const z1 = cz + z + uz * from;
        const x2 = cx + x + ux * to + nx * depth;
        const z2 = cz + z + uz * to + nz * depth;
        const index = result.faces.indexOf(face);
        rect(x1, z1, x2, z2, fill, index === selected ? '#111827' : '#4b5563',
          ` data-face="${index}" data-column="${column}"${index === selected ? ' style="stroke-width:2.5;cursor:pointer"' : ' style="cursor:pointer"'}`);
        label((x1 + x2) / 2, (z1 + z2) / 2, value, uz !== 0);
      };
      face.columns.forEach((column, i) => {
        strip(u, u + column.width, column.filler ? rgb(COLORS.inner, 0.55) : fillOf(column.pieces[0].id), column.width, i);
        u += column.width;
      });
      if (u < face.L) strip(u, face.L, wood, face.L - u, 'add');
    }

    for (const corner of [...result.corners].sort(byHeight)) {
      if (corner.part !== shape.part) continue;
      const [cx, cz] = center(corner.unit);
      const x = cx + corner.x;
      const z = cz + corner.z;
      const size = corner.kind === 'ichki' ? corner.size : depth;
      const color = corner.kind === 'ichki' ? rgb(COLORS.inner, 0.55) : rgb(COLORS.outer, 0.1);
      const open = corner.height < corner.H;
      rect(x, z, x + corner.sx * size, z + corner.sz * size, open ? '#ffffff' : color, open ? '#dc2626' : '#4b5563');
      if (corner.kind === 'ichki') label(x + (corner.sx * size) / 2, z + (corner.sz * size) / 2, size, false, 6.5);
    }

    for (const tie of result.hardware.tiePoints) {
      if (tie.part !== shape.part) continue;
      const [cx, cz] = center(tie.unit);
      const [x1, z1, x2, z2] = tie.axis === 'x'
        ? [cx + tie.at, cz + tie.from, cx + tie.at, cz + tie.to]
        : [cx + tie.from, cz + tie.at, cx + tie.to, cz + tie.at];
      out.push(`<line x1="${x1}" y1="${z1}" x2="${x2}" y2="${z2}" stroke="#111827" stroke-width="1.6"/>`);
    }

    /* Devor qalinliklari (daftardagidek, beton ichida) */
    for (const mark of shape.marks || []) {
      const [cx] = center(0);
      const x = cx + mark.x;
      const turn = mark.vertical ? ` transform="rotate(-90 ${x} ${mark.z})"` : '';
      out.push(`<text x="${x}" y="${mark.z}" font-size="24" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="#111827" stroke="#cfd3d8" stroke-width="5" paint-order="stroke"${turn}>${mark.t}</text>`);
    }

    const pad = 10;
    const width = max[0] - min[0] + pad * 2;
    const height = max[1] - min[1] + pad * 2;
    const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${min[0] - pad} ${min[1] - pad} ${width} ${height}" role="img" aria-label="Tepadan chizma">${out.join('')}</svg>`;
    return { markup, width, height };
  }

  /* only: ko'rsatiladigan qism raqami yoki null (hammasi); colorOf bo'lmasa asl ranglar */
  function buildScene(result, nameOf, only, colorOf, upTo) {
    const scene = createScene();
    let left = 0;
    const lefts = new Map(); // qism -> chap chekka, markaz
    const chosen = result.shapes.find((s) => s.part === only);
    for (const shape of result.shapes) {
      /* Tanlangan qism bilan birga uning ustidagi yoki ostidagi qism ham ko'rinadi */
      const related = shape.part === only || shape.onto === only || (chosen && chosen.onto === shape.part);
      if (only != null && !related) continue;
      const base = shape.onto != null ? lefts.get(shape.onto) : null;
      if (base) {
        /* Boshqa qismning tepasida: markazlari ustma-ust */
        lefts.set(shape.part, { center: base.center });
        addShape(scene, shape, base.center - widthOf(shape) / 2, result, { nameOf, colorOf });
        continue;
      }
      lefts.set(shape.part, { left, center: left + widthOf(shape) / 2 });
      addShape(scene, shape, left, result, { nameOf, colorOf });
      left += widthOf(shape) + 60;
    }
    /* Yig'ish qadami: faqat shu qadamgacha qo'yilgan detallar ko'rinadi */
    if (upTo) {
      scene.boxes = scene.boxes.filter((box) => box.stage <= upTo);
      scene.picks = scene.picks.filter((pick) => (pick.stage || 1) <= upTo);
    }
    if (scene.boxes.length) {
      const m = 60;
      scene.box([scene.min[0] - m, -3, scene.min[2] - m], [scene.max[0] + m, -0.5, scene.max[2] + m], COLORS.floor, false);
    }
    return scene;
  }

  /* ---------- WebGL chizish ---------- */

  const FOV = (35 * Math.PI) / 180;

  /* Har bir tomon: normal va 4 ta burchak (0 = min, 1 = max) */
  const SIDES = [
    [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]],
    [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
    [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]],
    [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
    [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]],
    [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]],
  ];

  /* reveal(box) — yig'ish animatsiyasi: null bo'lsa detal hali yo'q, aks holda siljish [dx, dy, dz] */
  function triangles(boxes, reveal) {
    const shown = reveal ? boxes.map((box) => [box, reveal(box)]).filter((pair) => pair[1]) : boxes.map((box) => [box, null]);
    const data = new Float32Array(shown.length * 6 * 6 * 9);
    let n = 0;
    for (const [box, move] of shown) {
      const d = move || [0, 0, 0];
      for (const [normal, quad] of SIDES) {
        for (const i of [0, 1, 2, 0, 2, 3]) {
          for (let k = 0; k < 3; k++) data[n++] = (quad[i][k] ? box.max[k] : box.min[k]) + d[k];
          for (let k = 0; k < 3; k++) data[n++] = box.color[k];
          for (let k = 0; k < 3; k++) data[n++] = normal[k];
        }
      }
    }
    return data;
  }

  function lineData(points, color) {
    const data = new Float32Array(points.length * 9);
    points.forEach((p, i) => data.set([...p, ...color, 0, 0, 0], i * 9));
    return data;
  }

  /* Animatsiya paytida chiziqlar ham detal bilan birga keladi */
  function movingLines(scene, reveal) {
    if (!reveal) return scene.lines;
    const out = [];
    scene.lineMeta.forEach((meta, i) => {
      const move = meta.group ? reveal(meta) : [0, 0, 0];
      if (!move) return;
      for (const p of [scene.lines[2 * i], scene.lines[2 * i + 1]]) out.push(p.map((v, k) => v + move[k]));
    });
    return out;
  }

  /*
   * Yig'ish animatsiyasi: detallar ketma-ket (qadam bo'yicha: apalavka, shtir-pona, tortqi, truba)
   * o'z joyiga siljib keladi. reveal(time) — shu vaqtdagi ko'rinish funksiyasi.
   */
  function animation(scene) {
    const PAUSE = 0.6;
    const FLY = 0.55;
    const byStage = new Map();
    for (const box of scene.boxes) {
      if (!box.group) continue;
      if (!byStage.has(box.stage)) byStage.set(box.stage, new Map());
      const groups = byStage.get(box.stage);
      const at = groups.get(box.group) || { group: box.group, y: Infinity, p: Infinity };
      at.y = Math.min(at.y, box.min[1]);
      at.p = Math.min(at.p, box.min[0] + box.min[2]);
      groups.set(box.group, at);
    }
    const start = new Map();
    const spans = [];
    let cursor = 0.4;
    for (const stage of [...byStage.keys()].sort((a, b) => a - b)) {
      /* Pastdan tepaga, chapdan o'ngga */
      const list = [...byStage.get(stage).values()].sort((a, b) => Math.round(a.y / 8) - Math.round(b.y / 8) || a.p - b.p);
      const length = Math.min(8, Math.max(1.8, list.length * 0.16));
      list.forEach((entry, i) => start.set(`${stage}:${entry.group}`, cursor + (list.length > 1 ? (i / (list.length - 1)) * (length - FLY) : 0)));
      spans.push({ stage, from: cursor, to: cursor + length });
      cursor += length + PAUSE;
    }
    return {
      duration: cursor,
      stageAt: (time) => {
        const found = spans.find((span) => time < span.to + PAUSE) || spans[spans.length - 1];
        return found ? found.stage : 1;
      },
      reveal: (time) => (box) => {
        if (!box.group) return [0, 0, 0];
        const local = (time - start.get(`${box.stage}:${box.group}`)) / FLY;
        if (!(local > 0)) return null;
        const k = (1 - Math.min(1, local)) ** 3 * box.travel;
        return [box.dir[0] * k, box.dir[1] * k, box.dir[2] * k];
      },
    };
  }

  function outline(box) {
    const at = (x, y, z) => [x ? box.max[0] + 0.5 : box.min[0] - 0.5, y ? box.max[1] + 0.5 : box.min[1] - 0.5, z ? box.max[2] + 0.5 : box.min[2] - 0.5];
    const points = [];
    for (const a of [0, 1]) {
      for (const b of [0, 1]) points.push(at(0, a, b), at(1, a, b), at(a, 0, b), at(a, 1, b), at(a, b, 0), at(a, b, 1));
    }
    return points;
  }

  const VERTEX = `
    attribute vec3 position, color, normal;
    uniform mat4 matrix;
    varying vec3 shade;
    void main() {
      float light = 1.0;
      if (dot(normal, normal) > 0.5) {
        light = 0.62 + 0.38 * max(dot(normal, normalize(vec3(0.35, 0.8, 0.5))), 0.0)
                     + 0.16 * max(dot(normal, normalize(vec3(-0.8, 0.2, -0.4))), 0.0);
      }
      shade = color * light;
      gl_Position = matrix * vec4(position, 1.0);
    }`;
  const FRAGMENT = `
    precision mediump float;
    varying vec3 shade;
    void main() { gl_FragColor = vec4(shade, 1.0); }`;

  /* ---------- Sayr: odam shaklidagi qahramon ---------- */

  /* Qahramon (bo'yi ~165 sm): qutilardan; oyoq va qo'llari yurganda tebranadi. face — qaragan tomon (radian) */
  const BODY = [
    { c: [0, 8, 0], size: [12, 16, 15], color: [0.16, 0.13, 0.11], leg: 1 }, // etik
    { c: [0, 48, 0], size: [12, 64, 14], color: [0.20, 0.25, 0.36], leg: 1 }, // shim
    { c: [0, 110, 0], size: [30, 50, 18], color: [0.97, 0.55, 0.13] }, // jilet
    { c: [0, 111, 0], size: [31, 6, 19], color: [0.92, 0.93, 0.80] }, // yaltiroq chiziq
    { c: [0, 147, 0], size: [17, 19, 17], color: [0.88, 0.69, 0.55] }, // bosh
    { c: [0, 158, 0], size: [21, 8, 21], color: [0.97, 0.80, 0.10] }, // kaska
    { c: [0, 155, 7], size: [21, 3, 10], color: [0.97, 0.80, 0.10] }, // kaska soyaboni
  ];
  const ARM = { c: [0, -20, 0], size: [9, 44, 10], color: [0.97, 0.55, 0.13] };

  function actorData(x, z, face, phase, amount) {
    const verts = [];
    const sinF = Math.sin(face);
    const cosF = Math.cos(face);
    const place = (part, pivot, angle, offsetX) => {
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      const half = part.size.map((v) => v / 2);
      const toWorld = (p, isNormal) => {
        let [px, py, pz] = p;
        if (angle) { // pivot atrofida x o'qi bo'yicha burish
          const y2 = py * cosA - pz * sinA;
          const z2 = py * sinA + pz * cosA;
          py = y2;
          pz = z2;
        }
        if (!isNormal) { px += offsetX; py += pivot; }
        return [px * cosF + pz * sinF, py, -px * sinF + pz * cosF];
      };
      for (const [normal, quad] of SIDES) {
        for (const i of [0, 1, 2, 0, 2, 3]) {
          const local = [0, 1, 2].map((k) => part.c[k] + (quad[i][k] ? half[k] : -half[k]));
          const w = toWorld(local, false);
          const n = toWorld(normal, true);
          verts.push(w[0] + x, w[1], w[2] + z, ...part.color, ...n);
        }
      }
    };
    const swing = Math.sin(phase) * 0.75 * amount;
    BODY.forEach((part) => {
      if (part.leg) { // ikki oyoq: bel (85 sm) atrofida qarama-qarshi tebranadi
        const shifted = { ...part, c: [0, part.c[1] - 85, 0] };
        place(shifted, 85, swing, -7);
        place(shifted, 85, -swing, 7);
      } else place(part, 0, 0, 0);
    });
    place(ARM, 133, -swing, -20);
    place(ARM, 133, swing, 20);
    return new Float32Array(verts);
  }

  /* Bitta ko'rsatkich yaratiladi va qayta ishlatiladi. WebGL bo'lmasa null qaytaradi. */
  function create(onPick) {
    const element = document.createElement('div');
    element.className = 'view3d-wrap';
    const canvas = document.createElement('canvas');
    const overlay = document.createElement('canvas'); // razmer yozuvlari
    overlay.className = 'view3d-labels';
    overlay.setAttribute('aria-hidden', 'true');
    element.append(canvas, overlay);
    const pen = overlay.getContext('2d');
    canvas.className = 'view3d';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', "Terilgan apalavkalarning 3D ko'rinishi");
    canvas.tabIndex = 0;
    const gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) return null;

    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);

    const attributes = ['position', 'color', 'normal'].map((name) => gl.getAttribLocation(program, name));
    const matrixLocation = gl.getUniformLocation(program, 'matrix');
    const buffers = { solid: gl.createBuffer(), lines: gl.createBuffer(), mark: gl.createBuffer(), actor: gl.createBuffer() };
    const sizes = { solid: 0, lines: 0, mark: 0, actor: 0 };

    function upload(name, data) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      sizes[name] = data.length / 9;
    }

    let scene = null;
    let revealFn = null;
    let walk = null; // sayr holati
    const camera = { yaw: 0.6, pitch: 0.4, distance: 500, target: [0, 0, 0], start: null };

    /* Kamera o'qlari: oldinga, o'ngga, yuqoriga */
    function basis() {
      const { yaw, pitch } = camera;
      const f = [-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
      const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
      const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const eye = camera.target.map((t, i) => t - f[i] * camera.distance);
      return { f, r, u, eye };
    }

    function matrix(aspect) {
      const { f, r, u, eye } = basis();
      const near = Math.max(2, camera.distance * 0.05);
      const far = camera.distance * 6 + 2000;
      const y = 1 / Math.tan(FOV / 2);
      const x = y / aspect;
      const z = (far + near) / (near - far);
      const w = (2 * far * near) / (near - far);
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const tz = dot(f, eye);
      /* proyeksiya x ko'rish matritsasi, ustunlar bo'yicha */
      return new Float32Array([
        x * r[0], y * u[0], -z * f[0], f[0],
        x * r[1], y * u[1], -z * f[1], f[1],
        x * r[2], y * u[2], -z * f[2], f[2],
        -x * dot(r, eye), -y * dot(u, eye), z * tz + w, -tz,
      ]);
    }

    let queued = false;
    function draw() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const width = Math.round(canvas.clientWidth * ratio);
        const height = Math.round(canvas.clientHeight * ratio);
        if (!width || !height) return;
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        gl.viewport(0, 0, width, height);
        gl.clearColor(0.90, 0.92, 0.94, 1);
        gl.enable(gl.DEPTH_TEST);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniformMatrix4fv(matrixLocation, false, matrix(width / height));
        for (const [name, mode] of [['solid', gl.TRIANGLES], ['actor', gl.TRIANGLES], ['lines', gl.LINES], ['mark', gl.LINES]]) {
          if (!sizes[name]) continue;
          if (name === 'mark') gl.disable(gl.DEPTH_TEST);
          gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
          attributes.forEach((location, i) => {
            gl.enableVertexAttribArray(location);
            gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 36, i * 12);
          });
          gl.drawArrays(mode, 0, sizes[name]);
        }
        drawLabels(width, height, ratio);
      });
    }

    /* Ko'z bilan nuqta orasida boshqa detal bormi */
    function hidden(eye, target) {
      const ray = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
      return scene.picks.some((item) => {
        const t = hit(eye, ray, item, 0.995);
        return t !== null;
      });
    }

    /* Har bir apalavka ustiga razmerini yozish: faqat ko'rinib turgan va sig'adiganlariga */
    function drawLabels(width, height, ratio) {
      if (overlay.width !== width || overlay.height !== height) {
        overlay.width = width;
        overlay.height = height;
      }
      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
      const w = width / ratio;
      const h = height / ratio;
      pen.clearRect(0, 0, w, h);
      if (!scene || revealFn || walk) return; // animatsiya va sayr paytida yozuvlar yo'q

      const { f, r, u, eye } = basis();
      const tanY = Math.tan(FOV / 2);
      const tanX = tanY * (w / h);
      const project = (p) => {
        const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
        const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
        if (z <= 1) return null;
        const x = d[0] * r[0] + d[1] * r[1] + d[2] * r[2];
        const y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
        return [((x / (z * tanX) + 1) * w) / 2, ((1 - y / (z * tanY)) * h) / 2, z];
      };
      const middle = (a, b, k) => a.map((value, i) => value + (b[i] - value) * k);

      pen.font = '600 11px system-ui, "Segoe UI", sans-serif';
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';

      const candidates = [];
      for (const label of scene.labels) {
        const toEye = [0, 1, 2].reduce((sum, i) => sum + label.normal[i] * (eye[i] - label.front[0][i]), 0);
        const ring = toEye > 0 ? label.front : label.back;
        const screen = ring.map(project);
        if (screen.some((p) => !p)) continue;

        const side = (a, b) => Math.hypot(screen[a][0] - screen[b][0], screen[a][1] - screen[b][1]);
        const across = (side(0, 1) + side(3, 2)) / 2; // apalavka eni ekranda
        const along = (side(0, 3) + side(1, 2)) / 2; // balandligi ekranda
        const long = pen.measureText(label.text).width + 6;
        const flat = across >= long && along >= 15;
        const turned = !flat && across >= 14 && along >= long;
        if (!flat && !turned) continue;

        const x = screen.reduce((sum, p) => sum + p[0], 0) / 4;
        const y = screen.reduce((sum, p) => sum + p[1], 0) / 4;
        if (x < 0 || x > w || y < 0 || y > h) continue;
        const z = screen.reduce((sum, p) => sum + p[2], 0) / 4;
        candidates.push({ label, ring, x, y, z, turned, long });
      }

      const placed = [];
      for (const c of candidates.sort((a, b) => a.z - b.z)) {
        const boxW = c.turned ? 14 : c.long;
        const boxH = c.turned ? c.long : 14;
        const area = [c.x - boxW / 2, c.y - boxH / 2, c.x + boxW / 2, c.y + boxH / 2];
        if (placed.some((p) => area[0] < p[2] && area[2] > p[0] && area[1] < p[3] && area[3] > p[1])) continue;

        const center = middle(c.ring[0], c.ring[2], 0.5);
        const ends = c.turned
          ? [middle(c.ring[0], c.ring[1], 0.5), middle(c.ring[3], c.ring[2], 0.5)]
          : [middle(c.ring[0], c.ring[3], 0.5), middle(c.ring[1], c.ring[2], 0.5)];
        if ([center, middle(center, ends[0], 0.4), middle(center, ends[1], 0.4)].some((p) => hidden(eye, p))) continue;

        placed.push(area);
        pen.save();
        pen.translate(c.x, c.y);
        if (c.turned) pen.rotate(-Math.PI / 2);
        pen.fillStyle = 'rgba(255, 255, 255, 0.92)';
        pen.fillRect(-c.long / 2, -7, c.long, 14);
        pen.fillStyle = '#111827';
        pen.fillText(c.label.text, 0, 0.5);
        pen.restore();
      }
    }

    function reset() {
      Object.assign(camera, camera.start);
      draw();
    }

    /* Butun sahna ekranga sig'adigan eng yaqin masofa */
    function fitDistance(aspect) {
      const { f, r, u } = basis();
      const tanY = Math.tan(FOV / 2);
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      let distance = 100;
      for (let corner = 0; corner < 8; corner++) {
        const p = [0, 1, 2].map((i) => ((corner >> i) & 1 ? scene.max[i] : scene.min[i]) - camera.target[i]);
        distance = Math.max(distance,
          Math.abs(dot(p, r)) / (tanY * aspect) - dot(p, f),
          Math.abs(dot(p, u)) / tanY - dot(p, f));
      }
      return distance * 1.06;
    }

    /* keepCamera: faqat ranglar almashganda ko'rish burchagi saqlanadi */
    function show(next, keepCamera) {
      if (walk) stopWalk();
      scene = next;
      revealFn = null;
      upload('solid', triangles(scene.boxes));
      upload('lines', lineData(scene.lines, [0.08, 0.06, 0.02]));
      upload('mark', new Float32Array(0));
      onPick('');
      if (keepCamera) return draw();

      const size = [0, 1, 2].map((i) => scene.max[i] - scene.min[i]);
      const flat = size[1] < Math.max(size[0], size[2]) / 3;
      Object.assign(camera, {
        yaw: 0.6,
        pitch: flat ? 0.7 : 0.25,
        target: [0, 1, 2].map((i) => (scene.min[i] + scene.max[i]) / 2),
      });
      camera.distance = fitDistance(canvas.clientWidth / canvas.clientHeight || 1);
      camera.start = { yaw: camera.yaw, pitch: camera.pitch, distance: camera.distance, target: camera.target };
      draw();
    }

    /* Animatsiya kadri: reveal(box) yoki null (hammasi joyida), kamerani dyaw radianga burish */
    function frame(reveal, dyaw) {
      if (!scene) return;
      revealFn = reveal;
      upload('solid', triangles(scene.boxes, reveal));
      upload('lines', lineData(movingLines(scene, reveal), [0.08, 0.06, 0.02]));
      camera.yaw -= dyaw || 0;
      draw();
    }

    function zoom(factor) {
      if (walk) { walk.dist = Math.min(700, Math.max(80, walk.dist * factor)); return; }
      if (!camera.start) return;
      const base = camera.start.distance;
      camera.distance = Math.min(base * 3, Math.max(Math.min(base * 0.15, 150), camera.distance * factor));
      draw();
    }

    function turn(dx, dy) {
      camera.yaw -= dx * 0.008;
      camera.pitch = Math.min(1.5, Math.max(-0.1, camera.pitch + dy * 0.008));
      draw();
    }

    function pick(clientX, clientY) {
      if (!scene) return;
      const rect = canvas.getBoundingClientRect();
      const tan = Math.tan(FOV / 2);
      const x = (((clientX - rect.left) / rect.width) * 2 - 1) * tan * (rect.width / rect.height);
      const y = (1 - ((clientY - rect.top) / rect.height) * 2) * tan;
      const { f, r, u, eye } = basis();
      const ray = [0, 1, 2].map((i) => f[i] + r[i] * x + u[i] * y);

      let best = null;
      let nearest = Infinity;
      for (const item of scene.picks) {
        const t = hit(eye, ray, item, nearest);
        if (t !== null && t < nearest) { nearest = t; best = item; }
      }
      upload('mark', best ? lineData(outline(best), [1, 0.1, 0.1]) : new Float32Array(0));
      onPick(best ? best.text : '');
      draw();
    }

    /* Sichqoncha va barmoq: surish — aylantirish, ikki barmoq — kattalashtirish */
    const pointers = new Map();
    let moved = 0;
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };
    canvas.addEventListener('pointerdown', (e) => {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* sun'iy hodisa */ }
      if (!pointers.size) moved = 0;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
    });
    canvas.addEventListener('pointermove', (e) => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      const before = pointers.size === 2 ? spread() : 0;
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      moved += Math.abs(e.clientX - last[0]) + Math.abs(e.clientY - last[1]);
      if (pointers.size === 1) turn(e.clientX - last[0], e.clientY - last[1]);
      else if (before && spread()) zoom(before / spread());
    });
    canvas.addEventListener('pointerup', (e) => {
      if (pointers.size === 1 && moved < 8) pick(e.clientX, e.clientY);
      pointers.delete(e.pointerId);
    });
    canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (walk) return;
      const keys = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 30], ArrowDown: [0, -30] };
      if (keys[e.key]) { e.preventDefault(); turn(...keys[e.key]); }
    });
    if (window.ResizeObserver) new ResizeObserver(draw).observe(canvas);

    /* ---------- Sayr ---------- */

    const WALK_RADIUS = 24;
    const CELL = 100;

    function stopWalk() {
      if (!walk) return;
      cancelAnimationFrame(walk.raf);
      window.removeEventListener('keydown', walk.down);
      window.removeEventListener('keyup', walk.up);
      window.removeEventListener('blur', walk.blur);
      walk.hud.remove();
      walk.hud.pad.remove();
      Object.assign(camera, walk.saved);
      sizes.actor = 0;
      walk = null;
      draw();
    }

    function startWalk() {
      if (!scene || walk) return;
      /* To'siqlar: odam bo'yi oralig'idagi qolip qismlari (osti 30 sm gacha va 180 sm dan balandi o'tkazadi) */
      const solids = scene.picks.filter((b) => b.min[1] < 180 && b.max[1] > 30);
      const grid = new Map();
      solids.forEach((box, index) => {
        for (let i = Math.floor((box.min[0] - WALK_RADIUS) / CELL); i <= Math.floor((box.max[0] + WALK_RADIUS) / CELL); i++) {
          for (let j = Math.floor((box.min[2] - WALK_RADIUS) / CELL); j <= Math.floor((box.max[2] + WALK_RADIUS) / CELL); j++) {
            const key = `${i},${j}`;
            if (!grid.has(key)) grid.set(key, []);
            grid.get(key).push(index);
          }
        }
      });
      const blocked = (x, z) => {
        const list = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
        if (!list) return false;
        return list.some((index) => {
          const b = solids[index];
          const dx = Math.max(b.min[0] - x, 0, x - b.max[0]);
          const dz = Math.max(b.min[2] - z, 0, z - b.max[2]);
          return dx * dx + dz * dz < WALK_RADIUS * WALK_RADIUS;
        });
      };

      const touch = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      const hud = document.createElement('div');
      hud.className = 'view3d-hud';
      hud.innerHTML = touch
        ? "<span>Chapdagi doira — yurish (oxirigacha surilsa yuguradi) · o'ng tomonni sudrang — atrofga qarash · ikki barmoq — masofa</span>"
        : "<span>W A S D yoki o'qlar — yurish · Shift — yugurish · sichqoncha bilan sudrang — atrofga qarash · g'ildirak — masofa · Esc — chiqish</span>";
      const exit = document.createElement('button');
      exit.type = 'button';
      exit.textContent = 'Chiqish';
      exit.addEventListener('click', stopWalk);
      hud.append(exit);
      element.append(hud);

      /* Ekrandagi joystik (telefon va planshet) */
      const joy = { x: 0, y: 0 };
      const pad = document.createElement('div');
      pad.className = 'view3d-joy';
      const knob = document.createElement('i');
      pad.append(knob);
      const RANGE = 46;
      const moveKnob = (e) => {
        const box = pad.getBoundingClientRect();
        let dx = e.clientX - (box.left + box.width / 2);
        let dy = e.clientY - (box.top + box.height / 2);
        const length = Math.hypot(dx, dy);
        if (length > RANGE) { dx = (dx / length) * RANGE; dy = (dy / length) * RANGE; }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        joy.x = dx / RANGE;
        joy.y = -dy / RANGE;
      };
      const release = () => { joy.x = 0; joy.y = 0; knob.style.transform = ''; };
      pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); moveKnob(e); e.preventDefault(); });
      pad.addEventListener('pointermove', (e) => { if (pad.hasPointerCapture(e.pointerId)) moveKnob(e); });
      pad.addEventListener('pointerup', release);
      pad.addEventListener('pointercancel', release);
      if (touch) element.append(pad);
      hud.pad = pad;

      const keys = new Set();
      const wanted = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'];
      const down = (e) => {
        if (/^(INPUT|SELECT|TEXTAREA)$/.test((e.target || {}).tagName)) return;
        if (e.code === 'Escape') return stopWalk();
        if (wanted.includes(e.code)) { keys.add(e.code); e.preventDefault(); }
      };
      const up = (e) => keys.delete(e.code);
      const blur = () => keys.clear();
      window.addEventListener('keydown', down);
      window.addEventListener('keyup', up);
      window.addEventListener('blur', blur);

      /* Boshlanish joyi: sahna oldida, sahnaga qarab; to'siq bo'lsa orqaga */
      let x = (scene.min[0] + scene.max[0]) / 2;
      let z = scene.max[2] + 180;
      for (let k = 0; k < 20 && blocked(x, z); k++) z += 60;
      walk = {
        hud, down, up, blur, keys, joy, x, z, face: Math.PI, phase: 0, amount: 0, dist: 300,
        saved: { yaw: camera.yaw, pitch: camera.pitch, distance: camera.distance, target: camera.target },
        raf: 0,
      };
      camera.yaw = 0;
      camera.pitch = 0.35;

      let last = performance.now();
      const tick = (now) => {
        if (!walk) return;
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const pressed = (...codes) => codes.some((c) => keys.has(c));
        const ahead = (pressed('KeyW', 'ArrowUp') ? 1 : 0) - (pressed('KeyS', 'ArrowDown') ? 1 : 0) + walk.joy.y;
        const side = (pressed('KeyD', 'ArrowRight') ? 1 : 0) - (pressed('KeyA', 'ArrowLeft') ? 1 : 0) + walk.joy.x;
        const { yaw } = camera;
        let dx = -Math.sin(yaw) * ahead + Math.cos(yaw) * side;
        let dz = -Math.cos(yaw) * ahead - Math.sin(yaw) * side;
        const length = Math.hypot(dx, dz);
        const moving = length > 0;
        if (moving) {
          const power = Math.min(1, length);
          const run = pressed('ShiftLeft', 'ShiftRight') || power > 0.92;
          const speed = (run ? 460 : 220) * (power < 0.92 ? Math.max(0.35, power) : 1);
          dx = (dx / length) * speed * dt;
          dz = (dz / length) * speed * dt;
          if (!blocked(walk.x + dx, walk.z)) walk.x += dx;
          if (!blocked(walk.x, walk.z + dz)) walk.z += dz;
          const target = Math.atan2(dx, dz);
          let diff = target - walk.face;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          walk.face += diff * Math.min(1, dt * 12);
          walk.phase += (speed * dt) * 0.045;
        }
        walk.amount += ((moving ? 1 : 0) - walk.amount) * Math.min(1, dt * 10);

        /* Kamera: qahramon orqasida; devor bo'lsa yaqinlashadi */
        camera.target = [walk.x, 105, walk.z];
        const { f } = basis();
        const back = [-f[0], -f[1], -f[2]];
        let distance = walk.dist;
        for (const box of scene.picks) {
          const t = hit(camera.target, back, box, distance);
          if (t !== null && t < distance) distance = Math.max(45, t - 10);
        }
        camera.distance += (distance - camera.distance) * Math.min(1, dt * (distance < camera.distance ? 30 : 6));

        upload('actor', actorData(walk.x, walk.z, walk.face, walk.phase, walk.amount));
        draw();
        walk.raf = requestAnimationFrame(tick);
      };
      camera.distance = walk.dist;
      walk.raf = requestAnimationFrame(tick);
    }

    return { element, canvas, show, zoom, reset, turn, frame, startWalk, stopWalk, get walking() { return Boolean(walk); } };
  }

  /* Nur qutiga limit gacha tegsa masofani, aks holda null qaytaradi */
  function hit(origin, ray, box, limit) {
    let from = 0;
    let to = limit;
    for (let i = 0; i < 3; i++) {
      let a = (box.min[i] - origin[i]) / ray[i];
      let b = (box.max[i] - origin[i]) / ray[i];
      if (a > b) [a, b] = [b, a];
      if (a > from) from = a;
      if (b < to) to = b;
      if (from > to) return null;
    }
    return from;
  }

  const api = { buildScene, planSvg, create, animation, COLORS, PALETTE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.View3D = api;
})(typeof window !== 'undefined' ? window : globalThis);
