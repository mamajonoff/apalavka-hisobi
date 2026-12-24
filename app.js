(function () {
  'use strict';

  const KEY = 'apalavka-v1';
  const $ = (selector) => document.querySelector(selector);

  /* ---------- Saqlash ---------- */

  let state = { inventory: [], parts: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && Array.isArray(saved.inventory) && Array.isArray(saved.parts)) state = saved;
  } catch (e) { /* buzilgan ma'lumot: bo'sh holatdan boshlaymiz */ }

  const needsWidth = (kind) => kind === 'panel' || kind === 'burchak';
  const sizeless = (kind) => kind === 'shtir' || kind === 'ilgak_kichik' || kind === 'ilgak_katta'; // razmeri yo'q, faqat soni
  function cleanJoints(joints) {
    const clean = { pins: {}, ties: {} };
    for (const kind of ['pins', 'ties']) {
      for (const [length, count] of Object.entries((joints && joints[kind]) || {})) {
        if (Number(length) > 0 && Number.isInteger(count) && count >= 0 && count <= 50) clean[kind][length] = count;
      }
    }
    return clean;
  }
  state.joints = cleanJoints(state.joints);

  /* Narx va og'irlik: { 'panel:60:120': { price, kg } } — bitta dona uchun. Chegirma — hisob uchun. */
  function cleanPrices(prices) {
    const clean = {};
    for (const [key, entry] of Object.entries(prices || {})) {
      const price = Number(entry && entry.price);
      const kg = Number(entry && entry.kg);
      if (/^[a-z]+:\d+:\d+$/.test(key) && (price > 0 || kg > 0)) clean[key] = { price: price > 0 ? price : 0, kg: kg > 0 ? kg : 0 };
    }
    return clean;
  }
  state.prices = cleanPrices(state.prices);
  state.discount = ['percent', 'sum', 'final'].includes((state.discount || {}).mode) ? state.discount : { mode: 'percent', value: 0 };

  /* "Uy poydevori" bo'limi olib tashlangan: saqlanganlari chizma bo'yicha uyga o'tkaziladi */
  function asPlan(part) {
    const { t, H, nx = 0, ny = 0 } = part;
    const roomA = Math.floor((part.A + (part.innerA ? 2 * t : 0) - t * (2 + nx)) / (nx + 1));
    const roomB = Math.floor((part.B + (part.innerB ? 2 * t : 0) - t * (2 + ny)) / (ny + 1));
    if (!(roomA > 0 && roomB > 0 && t > 0)) return null;
    const cols = Array(nx + 1).fill(roomA);
    const rows = Array(ny + 1).fill(roomB);
    return {
      type: 'reja', orientation: part.orientation || 'avto', H, cols, rows,
      vw: Array(nx + 2).fill(t), hw: Array(ny + 2).fill(t), cells: rows.map(() => cols.map(() => true)), open: [],
    };
  }
  state.parts = state.parts.map((p) => (p.type === 'poydevor' ? asPlan(p) : p)).filter(Boolean);

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* xotira yopiq */ }
  }

  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* ---------- Yordamchilar ---------- */

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (value !== false && value != null) node.setAttribute(key, value === true ? '' : value);
    }
    node.append(...children.flat().filter((c) => c != null && c !== false));
    return node;
  }

  const toNumber = (text) => {
    const clean = String(text).trim().replace(',', '.');
    return clean === '' ? NaN : Number(clean);
  };
  const meters = (cm) => `${+(cm / 100).toFixed(2)} m`;
  /* "1 250 000" kabi bo'shliqli yozuvni ham tushunadi */
  const toAmount = (text) => toNumber(String(text).replace(/[\s\u00a0_]/g, ''));
  const grouped = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const money = (n) => `${n < 0 ? '−' : ''}${grouped(Math.abs(n))} so'm`;
  /* 252,8 kg: bitta kasr xonasigacha */
  const decimal = (n) => {
    const tenths = Math.round(n * 10);
    const whole = Math.trunc(tenths / 10);
    return `${grouped(whole)}${tenths % 10 ? `,${tenths % 10}` : ''}`;
  };
  const kilo = (n) => `${decimal(n)} kg`;
  const itemName = (item) =>
    item.kind === 'tashqi' ? `Tashqi burchak ${item.h} sm`
    : item.kind === 'burchak' ? `Ichki burchak ${item.w}×${item.w}, bal. ${item.h} sm`
    : item.kind === 'tortqi' ? `Tortqi ${item.h} sm`
    : item.kind === 'truba' ? `Truba ${item.h} sm`
    : item.kind === 'shtir' ? 'Shtir va pona'
    : item.kind === 'ilgak_kichik' ? 'Kichik ilgak (tik truba)'
    : item.kind === 'ilgak_katta' ? 'Katta ilgak (gorizontal truba)'
    : `${item.w}×${item.h} sm`;
  const KINDS = ['panel', 'tashqi', 'burchak', 'tortqi', 'shtir', 'truba', 'ilgak_kichik', 'ilgak_katta'];
  const byKind = (a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || b.w - a.w || b.h - a.h;

  /* ---------- Ombor ---------- */

  /* Doimiy tovarlar: [eni, balandligi/uzunligi]. Burchak va tortqida eni 0 (yoki tomoni) */
  const CATALOG = [
    { title: 'Apalavka', kind: 'panel', items: [[20, 120], [30, 120], [25, 120], [35, 120], [40, 120], [45, 120], [50, 120], [60, 120], [40, 150]] },
    { title: 'Ichki burchak', kind: 'burchak', items: [[10, 120], [15, 120]] },
    { title: 'Tashqi burchak', kind: 'tashqi', items: [[0, 120], [0, 240], [0, 270], [0, 300]] },
    { title: 'Tortqi', kind: 'tortqi', items: [15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110].map((length) => [0, length]) },
  ];
  const GROUPS = [
    { kind: 'panel', title: 'Apalavka' },
    { kind: 'burchak', title: 'Ichki burchak' },
    { kind: 'tashqi', title: 'Tashqi burchak' },
    { kind: 'tortqi', title: 'Tortqi' },
    { kind: 'shtir', title: 'Shtir va pona' },
    { kind: 'truba', title: 'Truba' },
    { kind: 'ilgak_kichik', title: 'Kichik ilgak' },
    { kind: 'ilgak_katta', title: 'Katta ilgak' },
  ];
  let category = 'panel';

  const findItem = (kind, w, h) => state.inventory.find((i) => i.kind === kind && i.w === w && i.h === h);
  const keyOf = (item) => Calc.priceKey(item.kind, item.w, item.h);
  const labelOf = (item) =>
    item.kind === 'panel' ? `${item.w}×${item.h}`
    : item.kind === 'burchak' ? `${item.w}×${item.w}, bal. ${item.h}`
    : item.kind === 'shtir' ? 'Shtir va pona'
    : item.kind === 'ilgak_kichik' ? 'Kichik ilgak'
    : item.kind === 'ilgak_katta' ? 'Katta ilgak'
    : `${item.h} sm`;
  const stockOf = (item) => (findItem(item.kind, item.w, item.h) || {}).qty || 0;

  /* Toifadagi hamma tovar: doimiylari, keyin o'zingiz qo'shganlari */
  function itemsOf(kind) {
    const base = sizeless(kind) ? [[0, 0]] : (CATALOG.find((g) => g.kind === kind) || { items: [] }).items;
    const list = base.map(([w, h]) => ({ kind, w, h }));
    const seen = new Set(list.map(keyOf));
    const extra = state.inventory
      .filter((i) => i.kind === kind && !seen.has(keyOf(i)))
      .sort(byKind)
      .map(({ w, h }) => ({ kind, w, h, custom: true }));
    return list.concat(extra);
  }

  function renderStock() {
    $('#empty-stock').hidden = state.inventory.length > 0;

    const all = GROUPS.flatMap((group) => itemsOf(group.kind));
    const stocked = all.filter((item) => stockOf(item) > 0);
    const priced = (item) => (state.prices[keyOf(item)] || {}).price > 0;
    const stat = (value, label) => el('div', { class: 'stat' }, el('b', null, String(value)), el('span', null, label));

    const cats = el('div', { class: 'segments cats', role: 'tablist' }, GROUPS.map((group) => {
      const count = itemsOf(group.kind).filter((item) => stockOf(item) > 0).length;
      return el('button', {
        type: 'button', role: 'tab', 'aria-pressed': String(category === group.kind),
        onclick: () => { category = group.kind; renderStock(); },
      }, group.title, count ? el('i', { class: 'count' }, String(count)) : null);
    }));

    const rows = itemsOf(category).map((item) => {
      const qty = stockOf(item);
      const entry = state.prices[keyOf(item)] || {};
      const meta = [entry.price > 0 ? `${grouped(entry.price)} so'm` : null, entry.kg > 0 ? `${decimal(entry.kg)} kg` : null].filter(Boolean);
      return el('button', {
        type: 'button', class: qty ? 'item' : 'item empty', 'aria-label': `${itemName(item)}: ${qty} dona. Tahrirlash`,
        onclick: () => openEditor(item),
      },
      el('span', { class: 'what' },
        el('b', null, labelOf(item)),
        el('small', { class: meta.length ? null : 'none' }, meta.length ? meta.join(' · ') : 'narx va kg kiritilmagan')),
      el('span', { class: 'badge-qty' }, qty ? `${qty} dona` : '0'));
    });

    $('#warehouse').replaceChildren(
      el('div', { class: 'stats three' },
        stat(stocked.length, 'xil tovar bor'),
        stat(stocked.reduce((sum, item) => sum + stockOf(item), 0), 'dona'),
        stat(stocked.filter((item) => !priced(item)).length, "narxi yo'q")),
      cats,
      el('div', { class: 'card items' }, rows,
        el('button', { type: 'button', class: 'add-new', onclick: () => openEditor(null) }, "+ Yangi razmer qo'shish")));
    renderJoints();
  }

  /* Tovar oynasi: soni, narxi va og'irligi shu yerda kiritiladi */
  function openEditor(entry) {
    const dialog = $('#item-dialog');
    const fresh = !entry;
    const found = fresh ? null : findItem(entry.kind, entry.w, entry.h);
    const known = fresh ? {} : state.prices[keyOf(entry)] || {};
    const error = el('p', { class: 'error', role: 'alert', hidden: true });

    const kindSelect = el('select', { 'aria-label': 'Turi' },
      GROUPS.map((group) => el('option', { value: group.kind, selected: group.kind === category }, group.title)));
    const wLabel = el('span', null, 'Eni (sm)');
    const hLabel = el('span', null, 'Balandligi (sm)');
    const wInput = el('input', { inputmode: 'numeric', 'aria-label': 'Eni' });
    const hInput = el('input', { inputmode: 'numeric', 'aria-label': 'Balandligi yoki uzunligi' });
    const wField = el('label', null, wLabel, wInput);
    const hField = el('label', null, hLabel, hInput);
    const syncKind = () => {
      const kind = kindSelect.value;
      wLabel.textContent = kind === 'burchak' ? 'Tomoni (sm)' : 'Eni (sm)';
      hLabel.textContent = kind === 'tortqi' || kind === 'truba' ? 'Uzunligi (sm)' : 'Balandligi (sm)';
      wField.hidden = !needsWidth(kind);
      hField.hidden = sizeless(kind);
      if (kind === 'tortqi') hInput.setAttribute('list', 'tie-sizes');
      else hInput.removeAttribute('list');
    };
    kindSelect.addEventListener('change', syncKind);
    syncKind();

    const qtyInput = el('input', { inputmode: 'numeric', placeholder: '0', value: found ? found.qty || '' : '', 'aria-label': 'Soni' });
    const step = (delta) => {
      const current = toNumber(qtyInput.value);
      qtyInput.value = Math.max(0, (Number.isFinite(current) ? current : 0) + delta) || '';
    };
    const priceInput = el('input', { inputmode: 'decimal', placeholder: '0', value: known.price || '', 'aria-label': "Narxi, so'm" });
    const kgInput = el('input', { inputmode: 'decimal', placeholder: '0', value: known.kg || '', 'aria-label': "Og'irligi, kg" });

    const fail = (message) => { error.textContent = message; error.hidden = false; };
    const amount = (input) => (input.value.trim() === '' ? 0 : toAmount(input.value));

    function save_(e) {
      e.preventDefault();
      const kind = fresh ? kindSelect.value : entry.kind;
      const w = fresh ? (needsWidth(kind) ? toNumber(wInput.value) : 0) : entry.w;
      const h = fresh ? (sizeless(kind) ? 0 : toNumber(hInput.value)) : entry.h;
      const qty = qtyInput.value.trim() === '' ? 0 : toNumber(qtyInput.value);
      const price = amount(priceInput);
      const kg = amount(kgInput);

      if (fresh && !([needsWidth(kind) ? w : 1, sizeless(kind) ? 1 : h].every((v) => Number.isInteger(v) && v > 0) && w <= 1000 && h <= 1000)) {
        return fail("Razmerni butun sonda kiriting (santimetrda, 1000 gacha).");
      }
      if (!Number.isInteger(qty) || qty < 0) return fail('Sonini butun son qilib yozing.');
      if (fresh && qty < 1) return fail("Nechta borligini yozing.");
      if (![price, kg].every((v) => Number.isFinite(v) && v >= 0)) return fail("Narx va og'irlikni raqam bilan yozing.");

      const existing = findItem(kind, w, h);
      if (existing) existing.qty = qty;
      else if (qty > 0) state.inventory.push({ id: newId(), kind, w, h, qty });
      state.prices[Calc.priceKey(kind, w, h)] = { price, kg };
      state.prices = cleanPrices(state.prices);
      category = kind;
      save(); renderStock(); clearResult();
      dialog.close();
    }

    const form = el('form', { class: 'sheet', onsubmit: save_ },
      el('h2', null, fresh ? "Yangi razmer qo'shish" : itemName(entry)),
      fresh ? el('div', { class: 'fields' }, el('label', null, 'Turi', kindSelect), wField, hField) : null,
      el('label', null, 'Omborda nechta bor',
        el('div', { class: 'stepper' },
          el('button', { type: 'button', 'aria-label': 'Kamaytirish', onclick: () => step(-1) }, '−'),
          qtyInput,
          el('button', { type: 'button', 'aria-label': "Ko'paytirish", onclick: () => step(1) }, '+'))),
      el('div', { class: 'fields two' },
        el('label', null, "Narxi, so'm (1 dona)", priceInput),
        el('label', null, "Og'irligi, kg (1 dona)", kgInput)),
      error,
      el('div', { class: 'sheet-actions' },
        !fresh && entry.custom ? el('button', {
          type: 'button', class: 'danger',
          onclick: () => {
            if (!confirm(`${itemName(entry)} ombordan o'chirilsinmi?`)) return;
            state.inventory = state.inventory.filter((i) => i !== found);
            save(); renderStock(); clearResult();
            dialog.close();
          },
        }, "O'chirish") : null,
        el('button', { type: 'button', onclick: () => dialog.close() }, 'Bekor qilish'),
        el('button', { type: 'submit', class: 'primary' }, 'Saqlash')));

    dialog.replaceChildren(form);
    dialog.showModal();
    (fresh ? wField.hidden ? hInput : wInput : qtyInput).focus();
    if (!fresh) qtyInput.select();
  }

  $('#item-dialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  $('#tie-sizes').append(...Calc.TIE_SIZES.map((size) => el('option', { value: size })));

  /* Chok uzunligiga qarab nechta shtir-pona va tortqi ketishi (o'zgartirsa bo'ladi) */
  let jointsOpen = false;

  function renderJoints() {
    const lengths = [...new Set(state.inventory.filter((i) => i.kind === 'panel').flatMap((i) => [i.w, i.h]))].sort((a, b) => a - b);
    const input = (kind, length, fallback) => el('input', {
      class: 'qty', inputmode: 'numeric', value: state.joints[kind][length] ?? fallback,
      'aria-label': `${length} sm chokka ${kind === 'pins' ? 'shtir-pona' : 'tortqi'} soni`,
      onchange: (e) => {
        const value = toNumber(e.target.value);
        if (Number.isInteger(value) && value >= 0 && value <= 50) state.joints[kind][length] = value;
        else delete state.joints[kind][length];
        e.target.value = state.joints[kind][length] ?? fallback;
        save(); clearResult();
      },
    });
    $('#joints').replaceChildren(...(lengths.length ? [el('details', { class: 'card', open: jointsOpen, ontoggle: (e) => { jointsOpen = e.target.open; } },
      el('summary', null, "Bitta chokka nechta ketadi", el('small', null, "shtir-pona va tortqi soni")),
      el('p', { class: 'hint' }, "Shtir-pona: 60 va 120 sm siz aytgan son. Tortqi: 120 sm siz aytgan son. Qolgani taxmin, tekshirib to'g'rilang."),
      el('table', null,
        el('thead', null, el('tr', null, el('th', null, 'Chok uzunligi'), el('th', null, 'Shtir-pona'), el('th', null, 'Tortqi (tik chokda)'))),
        el('tbody', null, lengths.map((length) => el('tr', null,
          el('td', null, `${length} sm`),
          el('td', null, input('pins', length, Calc.defaultPins(length))),
          el('td', null, input('ties', length, Calc.defaultTies(length))))))))] : []));
  }

  $('#export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ inventory: state.inventory, joints: state.joints, prices: state.prices }, null, 2)], { type: 'application/json' });
    const link = el('a', { href: URL.createObjectURL(blob), download: 'apalavka-ombor.json' });
    link.click();
    URL.revokeObjectURL(link.href);
  });

  $('#import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const items = data.inventory.map((i) => ({
        id: newId(),
        kind: KINDS.includes(i.kind) ? i.kind : 'panel',
        w: needsWidth(i.kind) ? Number(i.w) : 0, h: sizeless(i.kind) ? 0 : Number(i.h), qty: Number(i.qty),
      }));
      const ok = items.every((i) => (!needsWidth(i.kind) || i.w > 0) && i.w <= 1000 && (sizeless(i.kind) || i.h > 0) && i.h <= 1000 && Number.isInteger(i.qty) && i.qty >= 0);
      if (!ok) throw new Error('format');
      if (state.inventory.length && !confirm('Hozirgi ombor fayldagisi bilan almashtirilsinmi?')) return;
      state.inventory = items;
      state.joints = cleanJoints(data.joints);
      state.prices = cleanPrices(data.prices);
      save(); renderStock(); clearResult();
    } catch (err) {
      alert("Faylni o'qib bo'lmadi. Bu dasturdan olingan zaxira nusxani tanlang.");
    }
  });

  /* ---------- Ish qismlari ---------- */

  /* scale: ekrandagi qiymatni santimetrga o'tkazish koeffitsienti */
  const TYPES = {
    reja: {
      title: "Chizma bo'yicha uy",
      hint: "Xonalarning ichki o'lchamini va devor qalinliklarini kiriting, pastdagi rejada xonalarni belgilang.",
      fields: [['H', 'Balandligi (sm)', 1]],
      orientation: true,
      pipes: true,
      editor: true,
      layers: true,
    },
    devor: {
      title: 'Devor',
      /* Shakliga qarab maydonlar: to'g'ri, Г (2 ta devor) yoki П (3 ta devor) */
      fieldsFor: (part) => ({
        g: [['L1', 'Yotiq devor uzunligi (m)', 100], ['L2', 'Tik devor uzunligi (m)', 100], ['H', 'Balandligi (sm)', 1], ['t', 'Qalinligi (sm)', 1]],
        p: [['L1', 'Chap devor uzunligi (m)', 100], ['L2', 'Ustki devor uzunligi (m)', 100], ['L3', "O'ng devor uzunligi (m)", 100], ['H', 'Balandligi (sm)', 1], ['t', 'Qalinligi (sm)', 1]],
      }[part.form] || [['L', 'Uzunligi (m)', 100], ['H', 'Balandligi (sm)', 1], ['t', 'Qalinligi (sm)', 1], ['count', 'Nechta devor', 0, 1]]),
      hintFor: (part) => (part.form === 'g' || part.form === 'p' ? "Uzunliklar tashqi tomondan, burchakdan boshlab o'lchanadi." : null),
      sides: true,
      orientation: true,
      pipes: true,
      layers: true,
    },
    kolonna: {
      title: 'Kolonna',
      fields: [['a', '1-tomoni (sm)', 1], ['b', '2-tomoni (sm)', 1], ['H', 'Balandligi (sm)', 1], ['count', 'Nechta kolonna', 0, 1]],
      orientation: true,
      pipes: true,
      ties: true,
    },
    karkas: {
      title: 'Kolonna + devor',
      hint: "Kolonnalar qatori va ular orasidagi devor bitta beton bo'lib quyiladi: devor kolonnaga ulanib ketadi.",
      fields: [['N', 'Kolonnalar soni', 0, 2], ['a', 'Kolonna eni (sm)', 1], ['b', 'Kolonna chuqurligi (sm)', 1], ['S', 'Kolonnalar orasi (m)', 100], ['t', 'Devor qalinligi (sm)', 1], ['H', 'Balandligi (sm)', 1]],
      align: true,
      orientation: true,
      pipes: true,
      layers: true,
    },
    plita: {
      title: 'Monolit',
      fieldsFor: (part) => {
        const onto = part.onto !== undefined && part.onto !== null && part.onto !== '';
        return [
          ...(onto && part.size !== 'qol' ? [] : [['A', 'Uzunligi (m)', 100], ['B', 'Eni (m)', 100]]),
          ...(part.rim || part.beam ? [[ 'T', part.beam ? 'Regil balandligi (sm)' : 'Plita qalinligi (sm)', 1]] : []),
          ...(onto ? [] : [['count', 'Nechta xona', 0, 1]]),
        ];
      },
      slab: true,
    },
  };

  const LIMIT_CM = 20000;
  const LIMIT_COUNT = 50;

  function select(part, key, label, options, after) {
    return el('label', null, label,
      el('select', { onchange: (e) => { part[key] = options.find((o) => String(o[0]) === e.target.value)[0]; save(); clearResult(); if (after) after(); } },
        options.map(([value, text]) => el('option', { value, selected: part[key] === value }, text))));
  }

  /* Ikki holatli tugma: part[key] false — birinchisi, true — ikkinchisi */
  function toggle(part, key, label, texts) {
    const box = el('div', { class: 'toggle', role: 'group', 'aria-label': label });
    for (const [value, text] of [[false, texts[0]], [true, texts[1]]]) {
      box.append(el('button', {
        type: 'button', 'aria-pressed': String(Boolean(part[key]) === value),
        onclick: (e) => {
          part[key] = value;
          for (const button of box.children) button.setAttribute('aria-pressed', String(button === e.currentTarget));
          save(); clearResult();
        },
      }, text));
    }
    return box;
  }

  /* ---------- Chizma bo'yicha uy: xonalar rejasi ---------- */

  const MAX_ROOMS = 10;

  /* Yangi chizma: daftardagi namuna (Г shaklidagi uy) */
  const samplePlan = () => ({
    cols: [400, 400, 400], vw: [50, 40, 40, 50],
    rows: [500, 400], hw: [50, 50, 50],
    cells: [[true, true, true], [false, false, true]],
    open: [], H: 60,
  });

  function planEditor(part) {
    const box = el('div', { class: 'editor' });
    const map = el('div', { class: 'map' });
    const changed = () => { save(); clearResult(); };

    const number = (list, i, scale, label) => el('input', {
      inputmode: 'decimal', value: list[i] ? +(list[i] / scale).toFixed(3) : '', 'aria-label': label,
      oninput: (e) => {
        const value = Math.round(toNumber(e.target.value) * scale);
        const ok = Number.isFinite(value) && value > 0 && value <= LIMIT_CM;
        e.target.classList.toggle('invalid', !ok);
        list[i] = ok ? value : 0;
        drawMap(); changed();
      },
    });

    /* devor, xona, devor, xona, ..., devor */
    const sequence = (title, rooms, walls, resize) => el('div', null,
      el('h3', null, title),
      el('div', { class: 'sequence' }, walls.map((_, i) => [
        el('label', { class: 'wall-size' }, 'devor, sm', number(walls, i, 1, `${title}: ${i + 1}-devor qalinligi`)),
        i < rooms.length ? el('label', null, `${i + 1}-xona, m`, number(rooms, i, 100, `${title}: ${i + 1}-xona o'lchami`)) : null,
      ]).flat()),
      el('div', { class: 'tools' },
        el('button', { type: 'button', disabled: rooms.length >= MAX_ROOMS, onclick: () => resize(1) }, "+ xona qo'shish"),
        el('button', { type: 'button', disabled: rooms.length <= 1, onclick: () => resize(-1) }, '− oxirgisini olish')));

    function resize(axis, step) {
      const rooms = part[axis];
      const walls = part[axis === 'cols' ? 'vw' : 'hw'];
      if (step > 0) {
        rooms.push(rooms[rooms.length - 1] || 400);
        walls.splice(walls.length - 1, 0, 40);
        if (axis === 'cols') part.cells.forEach((row) => row.push(true));
        else part.cells.push(part.cells[part.cells.length - 1].slice());
      } else {
        rooms.pop();
        walls.splice(walls.length - 2, 1);
        if (axis === 'cols') part.cells.forEach((row) => row.pop());
        else part.cells.pop();
      }
      part.open = [];
      draw(); changed();
    }

    function drawMap() {
      const g = Calc.planGrid(part);
      const track = (sizes, scale) => sizes.map((size, i) => (i % 2 ? `minmax(52px, ${scale(size)})` : '26px')).join(' ');
      map.style.gridTemplateColumns = track(g.widths, (size) => `${size || 1}fr`);
      map.style.gridTemplateRows = track(g.heights, (size) => `${Math.min(150, Math.max(52, size / 4))}px`);

      const cells = [];
      g.heights.forEach((_, j) => g.widths.forEach((__, i) => {
        const solid = g.concrete(j, i);
        if (i % 2 && j % 2) {
          const r = (j - 1) / 2;
          const c = (i - 1) / 2;
          const on = g.room(r, c);
          cells.push(el('button', {
            type: 'button', class: 'room', 'aria-pressed': String(on),
            'aria-label': `${r + 1}-qator ${c + 1}-ustun: ${on ? 'xona bor' : "bo'sh"}`,
            onclick: () => { part.cells[r][c] = !part.cells[r][c]; drawMap(); changed(); },
          }, on ? `${+(part.cols[c] / 100).toFixed(2)}×${+(part.rows[r] / 100).toFixed(2)}` : '+'));
          return;
        }
        if (i % 2 === 0 && j % 2 === 0) {
          cells.push(el('div', { class: solid ? 'solid' : null }));
          return;
        }
        /* Ikki xona orasidagi devorni bosib olib tashlash mumkin */
        const vertical = i % 2 === 0;
        const r = Math.floor((j - 1) / 2);
        const c = Math.floor((i - 1) / 2);
        const key = vertical ? `v:${(j - 1) / 2}:${i / 2}` : `h:${j / 2}:${(i - 1) / 2}`;
        const between = vertical
          ? g.room(r, i / 2 - 1) && g.room(r, i / 2)
          : g.room(j / 2 - 1, c) && g.room(j / 2, c);
        const size = vertical ? g.widths[i] : g.heights[j];
        if (!between) {
          cells.push(el('div', { class: solid ? 'solid' : null }, solid ? String(size) : null));
          return;
        }
        cells.push(el('button', {
          type: 'button', class: solid ? 'solid' : 'removed',
          'aria-label': solid ? `${size} sm devorni olib tashlash` : 'devorni qaytarish',
          onclick: () => {
            part.open = solid ? [...(part.open || []), key] : part.open.filter((k) => k !== key);
            drawMap(); changed();
          },
        }, solid ? String(size) : ''));
      }));
      map.replaceChildren(...cells);
    }

    function draw() {
      box.replaceChildren(
        sequence('Eniga (chapdan o\'ngga)', part.cols, part.vw, (step) => resize('cols', step)),
        sequence("Bo'yiga (tepadan pastga)", part.rows, part.hw, (step) => resize('rows', step)),
        el('h3', null, 'Reja'),
        el('div', { class: 'scroll' }, map),
        el('p', { class: 'hint' }, "Katakni bosing: xona qo'shiladi yoki olib tashlanadi. Ikki xona orasidagi devorni bossangiz, devor olib tashlanadi."));
      drawMap();
    }

    draw();
    return box;
  }

  /* ---------- Qolip tomoni va qatlamlar ---------- */

  const baseMode = (part) => part.mode || ((part.sides || 2) === 1 ? 'inner' : 'both');
  const isStraight = (part) => part.type === 'devor' && part.form !== 'g' && part.form !== 'p';
  const modeNames = (part) => (isStraight(part)
    ? { both: 'Ikki tomonli', inner: 'Faqat 1-tomon', outer: 'Faqat 2-tomon' }
    : { both: 'Ikki tomonli', inner: 'Faqat ichki tomon', outer: 'Faqat tashqi tomon' });
  const anyBoth = (part) => [baseMode(part), ...(part.up || []).map((layer) => layer.mode || 'both')].includes('both');

  /* Pastki qatlam (asosiy balandlik) va tepasiga qo'shiladigan qatlamlar: har birining qolip tomoni alohida */
  function layersEditor(part) {
    const names = modeNames(part);
    const options = (value) => Object.entries(names).map(([id, text]) => el('option', { value: id, selected: id === value }, text));
    const total = el('p', { class: 'hint' });
    const refresh = () => {
      const sum = (part.H || 0) + (part.up || []).reduce((s, layer) => s + (layer.H || 0), 0);
      total.textContent = `Jami balandlik: ${sum} sm. Bir tomonli qatlamda tortqi qo'yilmaydi.`;
    };
    const change = () => { save(); clearResult(); renderParts(); };

    const rows = (part.up || []).map((layer, i) => el('div', { class: 'layer' },
      el('label', null, `${i + 2}-qatlam, balandligi (sm)`, el('input', {
        inputmode: 'decimal', value: layer.H || '',
        oninput: (e) => {
          const value = Math.round(toNumber(e.target.value));
          const ok = Number.isFinite(value) && value > 0 && value <= LIMIT_CM;
          e.target.classList.toggle('invalid', e.target.value.trim() !== '' && !ok);
          layer.H = ok ? value : 0;
          save(); clearResult(); refresh();
        },
      })),
      el('label', null, 'Qolip', el('select', {
        'aria-label': `${i + 2}-qatlam qolip tomoni`,
        onchange: (e) => { layer.mode = e.target.value; change(); },
      }, options(layer.mode || 'both'))),
      el('button', {
        type: 'button', class: 'remove', 'aria-label': `${i + 2}-qatlamni o'chirish`,
        onclick: () => { part.up.splice(i, 1); change(); },
      }, '✕')));

    refresh();
    return el('div', { class: 'layers' },
      el('h3', null, 'Qolip tomoni va qatlamlar'),
      el('div', { class: 'layer' },
        el('label', null, '1-qatlam (pastki), qolip', el('select', {
          'aria-label': '1-qatlam qolip tomoni',
          onchange: (e) => { part.mode = e.target.value; change(); },
        }, options(baseMode(part))))),
      rows,
      el('div', { class: 'tools' },
        el('button', {
          type: 'button',
          onclick: () => { part.up = [...(part.up || []), { H: 60, mode: 'both' }]; change(); },
        }, "+ Tepasiga qatlam qo'shish")),
      el('p', { class: 'hint' }, "Masalan: pastki 240 sm bir tomonlama (orqasi tuproq), tepasida 60 sm ikki tomonlama."),
      total);
  }

  function renderParts() {
    const box = $('#parts');
    box.replaceChildren(...state.parts.map((part, index) => {
      const type = TYPES[part.type];
      const fields = type.fieldsFor ? type.fieldsFor(part) : type.fields;
      const shaped = part.form === 'g' || part.form === 'p';
      const inputs = fields.map(([key, label, scale]) => {
        const shown = part[key] == null ? '' : scale ? +(part[key] / scale).toFixed(3) : part[key];
        return el('label', null, label, el('input', {
          inputmode: 'decimal', value: shown,
          oninput: (e) => {
            const value = toNumber(e.target.value);
            const max = scale ? LIMIT_CM : LIMIT_COUNT;
            const result = scale ? Math.round(value * scale) : Math.floor(value);
            const ok = Number.isFinite(value) && value >= 0 && result <= max;
            e.target.classList.toggle('invalid', e.target.value.trim() !== '' && !ok);
            if (ok) part[key] = result; else delete part[key];
            save(); clearResult();
          },
        }));
      });
      if (type.sides) {
        inputs.unshift(select(part, 'form', 'Shakli', [['togri', "To'g'ri devor"], ['g', 'Г shakl'], ['p', 'П shakl']], () => {
          if (part.form === 'g') Object.assign(part, { sides: 2, L1: part.L1 || 300, L2: part.L2 || 200, H: part.H || 60 });
          if (part.form === 'p') Object.assign(part, { sides: 2, L1: part.L1 || 250, L2: part.L2 || 400, L3: part.L3 || 250, H: part.H || 60 });
          save(); renderParts();
        }));
        if (anyBoth(part)) {
          const names = part.form === 'g' ? ['1-uchi (yotiq devor)', '2-uchi (tik devor)']
            : part.form === 'p' ? ['Chap devor uchi', "O'ng devor uchi"] : ['Chap uchi', "O'ng uchi"];
          for (const [key, label] of [['wall1', names[0]], ['wall2', names[1]]]) {
            inputs.push(el('div', { class: 'sized ends' }, el('span', null, label),
              toggle(part, key, label, ['Yopiladi', 'Devorga taqaladi'])));
          }
        }
      }
      if (type.slab) {
        const others = state.parts.map((p, i) => [i, p]).filter(([i, p]) => i !== index && (p.type !== 'plita' || p.beam));
        const onto = part.onto !== undefined && part.onto !== null && part.onto !== '';
        inputs.unshift(select(part, 'onto', 'Qayerda turadi',
          [['', "Yerda, alohida (plitalar orasiga yamalgan)"], ...others.map(([i, p]) => [i, `${i + 1}-qism tepasida: ${p.beam ? 'Regil' : TYPES[p.type].title}`])], renderParts));
        if (onto) {
          inputs.splice(1, 0, select(part, 'size', "Monolit o'lchami",
            [['kontur', 'Pastdagi qism konturi bilan bir xil'], ['qol', "O'zim kiritaman"]], renderParts));
        }
        if (!part.beam) inputs.push(select(part, 'rim', 'Chetiga tik qolip',
          [[false, "Yo'q"], [true, 'Bor (plita qalinligicha)']], renderParts));
      }
      if (type.align) {
        inputs.push(select(part, 'align', 'Devor kolonnaga qanday ulanadi',
          [['markaz', "Kolonnaning o'rtasiga"], ['1', 'Old yuziga tekis'], ['2', 'Orqa yuziga tekis']]));
      }
      if (type.ties) {
        inputs.push(select(part, 'tieMode', 'Tortqi',
          [['short', "Parallel, qisqa tomon bo'ylab (bir yo'nalish)"], ['both', "Ikkala yo'nalishda (balandligi siljitilgan)"]]));
      }
      if (type.pipes) {
        inputs.push(select(part, 'pipes', 'Truba (ilgak bilan)',
          [['', "Qo'yilmaydi"], ['hv', 'Gorizontal + tik'], ['h', 'Faqat gorizontal'], ['v', 'Faqat tik']]));
      }
      if (type.orientation) {
        inputs.push(select(part, 'orientation', 'Apalavka qanday turadi',
          [['avto', 'Avtomatik'], ['tik', 'Faqat tik'], ['yotiq', 'Faqat yotqizib']]));
      }

      return el('div', { class: 'card' },
        el('div', { class: 'card-head' },
          el('span', { class: 'badge' }, String(index + 1)),
          el('h2', null, part.beam ? 'Regil' : type.title),
          el('button', {
            type: 'button', class: 'remove', 'aria-label': `${index + 1}-qismni o'chirish`,
            onclick: () => { state.parts.splice(index, 1); save(); renderParts(); clearResult(); },
          }, '✕')),
        (type.hint || (type.hintFor && type.hintFor(part))) && el('p', { class: 'hint' }, type.hint || type.hintFor(part)),
        el('div', { class: 'fields' }, inputs),
        type.layers ? layersEditor(part) : null,
        type.editor ? planEditor(part) : null);
    }));
    $('#calculate').hidden = !state.parts.length;
  }

  document.querySelectorAll('[data-add]').forEach((button) => {
    button.addEventListener('click', () => {
      const type = button.dataset.add === 'regil' ? 'plita' : button.dataset.add;
      const part = { type, orientation: 'avto', ...(type === 'reja' ? samplePlan() : {}), ...(button.dataset.add === 'regil' ? { beam: true, size: 'qol' } : {}) };
      for (const [key, , , initial] of (TYPES[type].fieldsFor ? TYPES[type].fieldsFor(part) : TYPES[type].fields)) if (initial) part[key] = initial;
      state.parts.push(part);
      save(); renderParts(); clearResult();
    });
  });

  /* ---------- Natija ---------- */

  function clearResult() {
    $('#result').replaceChildren();
  }

  function countBy(list, keyOf) {
    const map = new Map();
    for (const entry of list) {
      const key = keyOf(entry);
      if (!map.has(key)) map.set(key, { entry, count: 0 });
      map.get(key).count++;
    }
    return [...map.values()];
  }

  function drawFace(entry, count, items) {
    const face = entry;
    const height = Math.max(face.H, ...face.columns.map((c) => c.height));
    const scaleY = 180 / height;

    const columns = face.columns.map((column) =>
      el('div', { class: 'column', style: `flex:${column.width} 0 0` },
        [...column.pieces].reverse().map((piece) => {
          const item = items.get(piece.id);
          return el('div', { class: 'piece', style: `height:${piece.h * scaleY}px`, title: itemName(item) },
            el('span', null, `${column.width}×${piece.h}`));
        })));

    const rest = face.L - face.columns.reduce((sum, c) => sum + c.width, 0);
    if (rest > 0) {
      columns.push(el('div', { class: 'gap', style: `flex:${rest} 0 0;height:${face.H * scaleY}px` }, el('span', null, `${rest}`)));
    }

    const list = countBy(face.columns.flatMap((c) => c.pieces), (p) => p.id + (p.turned ? 'y' : ''))
      .map(({ entry: piece, count: n }) => `${itemName(items.get(piece.id))}${piece.turned ? ' (yotqizib)' : ''}: ${n} dona`);

    return el('div', { class: 'face' },
      el('h3', null, `${face.label}: ${meters(face.L)} × ${meters(face.H)}`, count > 1 ? el('b', null, ` — ${count} ta shunday`) : null),
      el('div', { class: 'scroll' }, el('div', { class: 'drawing', style: `min-width:${Math.min(face.columns.length * 34, 3000)}px` }, columns)),
      el('p', { class: 'hint' }, list.length ? list.join(', ') : "Bu tomonga mos apalavka yo'q"));
  }

  /* ---------- 3D ---------- */

  let viewer; // undefined: hali yaratilmagan, null: qurilma WebGL ni qo'llamaydi
  let colored = true; // true: har razmer o'z rangida, false: asl ko'rinish

  const css = (color) => `rgb(${color.map((c) => Math.round(c * 255))})`;
  const swatch = (color) => el('i', { class: 'swatch', style: `background:${css(color)}` });

  /* Har bir apalavka razmeriga doimiy rang */
  function sizeColor(id) {
    const index = state.inventory.filter((i) => i.kind === 'panel').sort(byKind).findIndex((i) => i.id === id);
    return index < 0 ? null : View3D.PALETTE[index % View3D.PALETTE.length];
  }
  const pickInfo = el('p', { class: 'pick', 'aria-live': 'polite' });

  function view3dCard(result, items) {
    if (viewer === undefined) {
      viewer = View3D.create((text) => { pickInfo.textContent = text || 'Detalni bossangiz, razmeri shu yerda chiqadi.'; });
    }
    if (!viewer) {
      return el('div', { class: 'card' }, el('p', null, "Bu qurilmada 3D ochilmadi. Pastdagi tomonma-tomon chizmadan foydalaning."));
    }

    const nameOf = (id) => itemName(items.get(id));
    const numbers = result.shapes.map((s) => s.part);
    const tabs = el('div', { class: 'segments' });
    const counts = el('ul', { class: 'counts' });
    const modes = el('div', { class: 'segments' });
    let current = result.shapes.some((s) => s.onto != null) ? null : numbers[0];
    let stage = null; // yig'ish qadami: null — hammasi

    /* Yig'ish tartibi: qayerga nima kirishi, qadamma-qadam */
    const hw = result.hardware;
    const panelsUsed = state.inventory.filter((i) => i.kind === 'panel').reduce((sum, i) => sum + (result.used.get(i.id) || 0), 0);
    const cornersUsed = state.inventory.filter((i) => i.kind === 'burchak' || i.kind === 'tashqi').reduce((sum, i) => sum + (result.used.get(i.id) || 0), 0);
    const steps = [
      { no: 1, title: 'Apalavka', text: `Apalavkalarni betonning ikki yoniga ro'baro' qilib turg'azing, burchaklarga burchak elementlarini qo'ying: ${panelsUsed} ta apalavka, ${cornersUsed} ta burchak.` },
      { no: 2, title: 'Shtir-pona', text: `Qo'shni apalavkalarni choklari bo'ylab ramka teshiklaridan shtir va pona bilan ulang: ${hw.pins} ta.` },
      ...(hw.tiePoints.length ? [{ no: 3, title: 'Tortqi', text: `Ro'baro' yuzlarda bir joyga to'g'ri kelgan choklarning teshiklaridan tortqi o'tkazing (120 li chokda 7 teshikdan 2-, 4-, 6-): ${hw.ties.map((t) => `${t.length} sm — ${t.count} ta`).join(', ')}.` }] : []),
      ...(hw.pipes ? [{ no: 4, title: 'Truba', text: `Trubani apalavka qatorlari chetiga qo'ying: gorizontal trubaga katta ilgak, tik trubaga kichik ilgak. ${hw.pipes.byLength.map((p) => `${p.length} sm truba — ${p.count} ta`).join(', ')}; ilgak: katta ${hw.pipes.bigHooks}, kichik ${hw.pipes.smallHooks}.` }] : []),
    ];
    const stageTabs = el('div', { class: 'segments' });
    /*
     * Yig'ish ko'rsatmasi: ichki burchakdan boshlab, har tur detal avval bitta joyda sekin va yaqindan
     * (qayerga qo'yilishi belgilanadi), keyin qolganlari tez ko'rsatiladi. Izoh pastda, pauza va qadamlar bor.
     */
    let tour = null;
    const tourTitle = el('b', { class: 'tour-title' });
    const tourText = el('span', { class: 'tour-text' });
    const tourCaption = el('div', { class: 'tour-caption' }, tourTitle, tourText);
    const tourSteps = el('div', { class: 'segments tour-steps' });
    const pauseButton = el('button', { type: 'button', onclick: () => {
      if (!tour) return;
      tour.playing = !tour.playing;
      pauseButton.textContent = tour.playing ? '⏸ Pauza' : '▶ Davom';
    } }, '⏸ Pauza');
    const seek = (step) => {
      if (!tour) return;
      const list = tour.g.steps;
      tour.time = list[Math.min(list.length - 1, Math.max(0, step))].t0;
      tour.playing = true;
      pauseButton.textContent = '⏸ Pauza';
    };
    const speedSelect = el('select', { 'aria-label': 'Tezlik', onchange: (e) => { if (tour) tour.speed = Number(e.target.value); } },
      [[0.5, 'Juda sekin'], [0.75, 'Sekin'], [1, "O'rtacha"], [1.5, 'Tez']].map(([v, t]) => el('option', { value: v, selected: v === 0.75 }, `Tezlik: ${t}`)));
    const tourBar = el('div', { class: 'tour', hidden: true },
      el('div', { class: 'tools' },
        el('button', { type: 'button', onclick: () => seek(tour.g.stepAt(tour.time) - (tour.time - tour.g.steps[tour.g.stepAt(tour.time)].t0 > 2.5 ? 0 : 1)) }, '◀ Oldingi'),
        pauseButton,
        el('button', { type: 'button', onclick: () => seek(tour.g.stepAt(tour.time) + 1) }, 'Keyingi ▶'),
        speedSelect,
        el('button', { type: 'button', onclick: () => stopTour() }, '■ Tugatish')),
      tourSteps);

    function stopTour(finish = true) {
      if (!tour) return;
      cancelAnimationFrame(tour.raf);
      tour = null;
      tourBar.hidden = true;
      tourCaption.remove();
      playButton.textContent = "▶ Yig'ishni ko'rsat";
      if (finish) { stage = null; render(true); viewer.reset(); }
    }
    function startTour() {
      stopTour(false);
      stage = null;
      render(true);
      const scene = View3D.buildScene(result, nameOf, current, colored ? sizeColor : null);
      if (scene.boxes.length > 30000) { stageText.textContent = "Obyekt juda katta: ko'rsatma uchun qismni alohida tanlang."; stageText.hidden = false; return; }
      const g = View3D.guide(scene, viewer.overview());
      viewer.show(scene, true);
      tourSteps.replaceChildren(...g.steps.map((step, i) => el('button', {
        type: 'button', 'data-step': String(i), onclick: () => seek(i),
      }, i === g.steps.length - 1 ? 'Tayyor' : `${i + 1}. ${step.title}`)));
      tour = { g, time: 0, playing: true, speed: Number(speedSelect.value), raf: 0, shown: -1 };
      tourBar.hidden = false;
      viewer.element.append(tourCaption);
      pauseButton.textContent = '⏸ Pauza';
      playButton.textContent = "↻ Qaytadan";
      let last = performance.now();
      const tick = (now) => {
        if (!tour) return;
        if (!document.body.contains(viewer.element)) return stopTour(false);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        if (tour.playing) tour.time += dt * tour.speed;
        if (tour.time >= g.duration) { stopTour(); return; }
        const step = g.stepAt(tour.time);
        if (step !== tour.shown) {
          tour.shown = step;
          const info = g.steps[step];
          tourTitle.textContent = step === g.steps.length - 1 ? info.title : `${step + 1}-qadam. ${info.title}`;
          tourText.textContent = info.text;
          [...tourSteps.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.step === String(step))));
        }
        viewer.frame(g.reveal(tour.time), 0, g.camera(tour.time), g.callouts(tour.time));
        tour.raf = requestAnimationFrame(tick);
      };
      tour.raf = requestAnimationFrame(tick);
    }
    const stopPlay = stopTour;
    const walkButton = el('button', { type: 'button', class: 'play walk', onclick: () => {
      stopTour(false);
      if (viewer.walking) viewer.stopWalk();
      else { stage = null; render(true); viewer.startWalk(); viewer.element.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    } }, '🚶 Sayr qilish');
    const playButton = el('button', { type: 'button', class: 'play', onclick: () => startTour() }, "▶ Yig'ishni ko'rsat");
    const stageText = el('p', { class: 'hint stage-text' });

    /* Hozir ko'rinib turgan narsalar ro'yxati: rang, razmer, soni */
    function listCounts(scene) {
      const shown = state.inventory.filter((i) => scene.counts.has(i.id)).sort(byKind);
      const panels = shown.filter((i) => i.kind === 'panel').reduce((sum, i) => sum + scene.counts.get(i.id), 0);
      const color = (item) =>
        item.kind === 'tashqi' ? View3D.COLORS.outer
        : item.kind === 'burchak' ? View3D.COLORS.inner
        : colored ? sizeColor(item.id) : View3D.COLORS.frame;
      counts.replaceChildren(
        ...shown.map((item) => el('li', null, swatch(color(item)), itemName(item), el('b', null, `${scene.counts.get(item.id)} dona`))),
        el('li', { class: 'total' }, "Ko'rinishdagi apalavkalar", el('b', null, `${panels} dona`)));
    }

    function render(keepCamera) {
      [...tabs.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.only === String(current))));
      [...modes.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.colored === String(colored))));
      [...stageTabs.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.stage === String(stage))));
      stageText.textContent = stage ? (steps.find((step) => step.no === stage) || {}).text || '' : '';
      stageText.hidden = !stage;
      const scene = View3D.buildScene(result, nameOf, current, colored ? sizeColor : null, stage);
      viewer.show(scene, keepCamera);
      listCounts(scene);
    }
    const choose = (only) => { current = only; render(false); };

    for (const [value, text] of [[true, "Razmer bo'yicha rangli"], [false, "Asl ko'rinish"]]) {
      modes.append(el('button', { type: 'button', 'data-colored': String(value), onclick: () => { colored = value; render(true); } }, text));
    }
    steps.forEach((step, i) => {
      stageTabs.append(el('button', { type: 'button', 'data-stage': String(step.no), onclick: () => { stopPlay(); stage = step.no; render(true); } }, `${i + 1}. ${step.title}`));
    });
    stageTabs.append(el('button', { type: 'button', 'data-stage': 'null', onclick: () => { stopPlay(); stage = null; render(true); } }, 'Hammasi'));
    if (numbers.length > 1) {
      for (const only of [...numbers, null]) {
        tabs.append(el('button', { type: 'button', 'data-only': String(only), onclick: () => choose(only) },
          only == null ? 'Hammasi' : `${only + 1}-qism`));
      }
    }
    /* Sahifaga qo'shilgandan keyin chiziladi: o'lcham shunda ma'lum bo'ladi */
    requestAnimationFrame(() => choose(current));

    return el('div', { class: 'card' },
      el('h2', null, "3D ko'rinish"),
      numbers.length > 1 ? tabs : null,
      el('div', { class: 'play-row' }, playButton, walkButton),
      viewer.element,
      tourBar,
      el('div', { class: 'tools zoom' },
        el('button', { type: 'button', 'aria-label': 'Yaqinlashtirish', onclick: () => viewer.zoom(1 / 1.25) }, '+'),
        el('button', { type: 'button', 'aria-label': 'Uzoqlashtirish', onclick: () => viewer.zoom(1.25) }, '−'),
        el('button', { type: 'button', onclick: () => viewer.reset() }, 'Boshidan')),
      pickInfo,
      modes,
      el('h3', { class: 'sub' }, "Qadamlar bo'yicha ko'rish"),
      stageTabs,
      stageText,
      counts,
      el('p', { class: 'hint' }, "Surib aylantiring, ikki barmoq yoki g'ildirak bilan kattalashtiring. Yaqinlashtirsangiz, kichik apalavkalarning ham razmeri chiqadi."));
  }

  let lastResult = null;
  let clientMode = false; // mijozga ko'rsatish: ichki hisob-kitob yashiriladi

  function renderResult(result) {
    lastResult = result;
    const box = $('#result');
    box.replaceChildren();
    if (result.errors.length) box.append(el('div', { class: 'error card' }, result.errors.map((e) => el('p', null, e))));
    if (!result.faces.length) return;

    const items = new Map(state.inventory.map((i) => [i.id, i]));
    const usedItems = state.inventory.filter((i) => result.used.get(i.id) > 0).sort(byKind);
    const totalOf = (test) => usedItems.filter(test).reduce((sum, i) => sum + result.used.get(i.id), 0);
    const totalText = `Jami: ${totalOf((i) => i.kind === 'panel')} ta apalavka, ${totalOf((i) => i.kind !== 'panel')} ta burchak`;
    const openCorners = countBy(result.corners.filter((c) => c.height < c.H), (c) => `${c.kind}|${c.H}`)
      .map(({ entry, count }) => `${entry.kind === 'ichki' ? `ichki burchak ${entry.size}×${entry.size}` : 'tashqi burchak'}, balandligi ${entry.H} sm — ${count} ta joyga`);
    /* Uyning o'lchami hamda burchak va tutashuvga qaysi razmer qo'yilishi */
    const rules = result.shapes.filter((s) => s.rects).map((s) => {
      const pieces = countBy(result.faces.filter((f) => f.special && f.place.part === s.part), (f) => f.L)
        .sort((x, y) => x.entry.L - y.entry.L)
        .map(({ entry, count }) => `${entry.L} sm — ${count} joy`)
        .join(', ');
      return `${s.part + 1}-qism: tashqi o'lcham ${meters(s.A)} × ${meters(s.B)}. Burchak va tutashuv bo'laklari: ${pieces} (ichki burchak ${s.c} sm).`;
    });
    /* Shtir-pona va tortqi: omborga kiritilgan bo'lsa, yetishi ham ko'rsatiladi */
    const have = (kind, length) => {
      const found = state.inventory.filter((i) => i.kind === kind && (length == null || i.h === length));
      return found.length ? found.reduce((sum, i) => sum + i.qty, 0) : null;
    };
    const pipes = result.hardware.pipes;
    const hardwareRows = [
      ...(result.hardware.pins ? [{ name: 'Shtir va pona', need: result.hardware.pins, have: have('shtir') }] : []),
      ...(pipes ? [
        ...pipes.byLength.map(({ length, count }) => ({
          name: `Truba ${length} sm${pipes.assumed ? ' (omborga kiritilmagan, 3 m deb olindi)' : ''}`, need: count, have: have('truba', length),
        })),
        ...(pipes.bigHooks ? [{ name: 'Katta ilgak (gorizontal truba)', need: pipes.bigHooks, have: have('ilgak_katta') }] : []),
        ...(pipes.smallHooks ? [{ name: 'Kichik ilgak (tik truba)', need: pipes.smallHooks, have: have('ilgak_kichik') }] : []),
      ] : []),
      ...result.hardware.ties.map(({ length, count }) => ({
        name: length == null ? "Tortqi (devor qalinligi kiritilmagan)"
          : `Tortqi ${length} sm`,
        need: count,
        have: length == null ? null : have('tortqi', length),
      })),
    ];
    for (const s of result.shapes.filter((x) => x.type === 'devor' && x.ends)) {
      rules.push(`${s.part + 1}-qism: ${s.ends === 2 ? 'ikkala uchi' : 'bir uchi'} yopiladi — har uchga ${s.t} sm apalavka va 2 ta tashqi burchak.`);
    }
    for (const s of result.shapes.filter((x) => x.layers && (x.layers.length > 1 || x.layers[0].mode !== 'both'))) {
      const names = modeNames(state.parts[s.part]);
      rules.push(`${s.part + 1}-qism, qatlamlar (pastdan): ${s.layers.map((layer) => `${layer.H} sm — ${names[layer.mode].toLowerCase()}`).join('; ')}.`);
    }
    const stockText = (row) =>
      row.have == null ? '—' : row.have < row.need ? `${row.need - row.have} dona yetmaydi` : `${row.have - row.need} qoladi`;
    const gaps = countBy(result.faces.flatMap((f) => f.gaps), (g) => `${g.w}×${g.h}`)
      .sort((a, b) => b.entry.w * b.entry.h - a.entry.w * a.entry.h);
    const covered = result.total - result.missing;
    const percent = result.missing ? Math.min(99, Math.floor((covered / result.total) * 100)) : 100;

    const stat = (value, label) => el('div', { class: 'stat' }, el('b', null, String(value)), el('span', null, label));
    const tieCount = result.hardware.ties.reduce((sum, t) => sum + t.count, 0);
    const left = (item) => item.qty - result.used.get(item.id);

    const summary = el('div', { class: 'card summary' },
      el('h2', null, 'Natija'),
      el('div', { class: 'stats' },
        stat(totalOf((i) => i.kind === 'panel'), 'apalavka'),
        stat(totalOf((i) => i.kind !== 'panel'), 'burchak'),
        stat(result.hardware.pins, 'shtir-pona'),
        stat(tieCount, 'tortqi')),
      el('div', { class: 'coverage' },
        el('div', { class: 'bar' }, el('i', { style: `width:${percent}%` })),
        el('span', null, `Yuzaning ${percent}% yopildi · ${(covered / 10000).toFixed(1)} / ${(result.total / 10000).toFixed(1)} m²`)),
      usedItems.length
        ? el('table', null,
            el('thead', null, el('tr', null, el('th', null, 'Razmer'), el('th', null, 'Ketadi'), el('th', null, 'Omborda'))),
            el('tbody', null, usedItems.map((i) => el('tr', null,
              el('td', null, i.kind === 'panel' ? swatch(sizeColor(i.id)) : null, itemName(i)),
              el('td', null, el('b', null, `${result.used.get(i.id)} dona`)),
              el('td', { class: left(i) < 0 ? 'error' : null }, left(i) < 0 ? `${-left(i)} yetmaydi` : `${left(i)} qoladi`)))))
        : el('p', null, 'Mos apalavka topilmadi. Omboringizni tekshiring.'));

    summary.append(...rules.map((line) => el('p', { class: 'hint' }, line)));

    if (openCorners.length) {
      const entered = (kind) => state.inventory.some((i) => i.kind === kind);
      const absent = result.corners.some((c) => c.height < c.H && !entered(c.kind === 'ichki' ? 'burchak' : 'tashqi'));
      summary.append(el('div', { class: 'warn' },
        el('b', null, 'Burchak yetmayapti:'),
        el('ul', null, openCorners.map((line) => el('li', null, line))),
        absent ? el('p', null, "Omborim bo'limida burchaklaringizni kiriting.") : null));
    }
    if (hardwareRows.length) {
      summary.append(
        el('h3', { class: 'sub' }, "Bog'lash detallari"),
        el('table', null,
          el('thead', null, el('tr', null, el('th', null, 'Detal'), el('th', null, 'Ketadi'), el('th', null, 'Omborda'))),
          el('tbody', null, hardwareRows.map((row) => el('tr', null,
            el('td', null, row.name),
            el('td', null, el('b', null, `${row.need} dona`)),
            el('td', { class: row.have != null && row.have < row.need ? 'error' : null }, stockText(row)))))));
    }
    if (result.hardware.noTie.length) {
      summary.append(el('div', { class: 'warn' },
        el('b', null, "Omborda uzunligi yo'q tortqi qo'yilmadi:"),
        el('ul', null, result.hardware.noTie.map((t) => el('li', null, `${t.length} sm tortqi — ${t.joints} ta chokka qo'yilmadi`))),
        el('p', null, "Omborim bo'limida shu uzunlikdagi tortqini qo'shsangiz, hisobga kiradi.")));
    }
    if (result.hardware.unmatched) {
      summary.append(el('div', { class: 'warn' },
        `${result.hardware.unmatched} ta chokning ro'parasida chok yo'q, u yerdan tortqi o'tmaydi. Tepadan chizmadan tekshiring.`));
    }

    if (result.shortage.length) {
      summary.append(el('div', { class: 'warn' },
        el('b', null, "Ombor yetmayapti. To'liq yopish uchun yana kerak:"),
        el('ul', null, result.shortage.map((s) => el('li', null, `${itemName(items.get(s.id))} — ${s.more} dona`)))));
    }
    if (gaps.length) {
      summary.append(el('div', { class: 'warn' },
        el('b', null, result.shortage.length ? 'Yopilmay qolgan joylar:' : 'Apalavka tushmagan joylar (taxta bilan yopiladi):'),
        el('ul', null, gaps.map(({ entry: g, count }) => el('li', null, `${g.w} × ${g.h} sm — ${count} ta joy`)))));
    }

    const text = [
      'Apalavka hisobi',
      ...usedItems.map((i) => `${itemName(i)} — ${result.used.get(i.id)} dona`),
      totalText,
      ...hardwareRows.map((row) => `${row.name} — ${row.need} dona${row.have != null && row.have < row.need ? ` (${row.need - row.have} yetmaydi)` : ''}`),
      ...(openCorners.length ? ['Burchak yetmaydi:', ...openCorners] : []),
      ...(result.shortage.length ? ['Yetmaydi:', ...result.shortage.map((s) => `${itemName(items.get(s.id))} — ${s.more} dona`)] : []),
      ...(gaps.length ? [result.shortage.length ? 'Yopilmay qoladi:' : 'Taxta kerak:',...gaps.map(({ entry: g, count }) => `${g.w}×${g.h} sm — ${count} ta`)] : []),
    ].join('\n');

    summary.append(el('div', { class: 'tools' },
      el('button', {
        type: 'button',
        onclick: (e) => {
          const done = () => { e.target.textContent = 'Nusxa olindi ✓'; };
          const manual = () => prompt('Matnni belgilab nusxa oling:', [text, ...pricingText(result)].join('\n'));
          const full = [text, ...pricingText(result)].join('\n');
          if (navigator.clipboard) navigator.clipboard.writeText(full).then(done, manual);
          else manual();
        },
      }, 'Nusxa olish (Telegram uchun)'),
      el('button', { type: 'button', onclick: () => window.print() }, 'Chop etish')));

    const faces = countBy(result.faces, (f) =>
      [f.label, f.L, f.H, ...f.columns.map((c) => c.pieces.map((p) => p.id + p.turned).join('.'))].join('|'))
      .sort((a, b) => a.entry.label.localeCompare(b.entry.label, undefined, { numeric: true }) || b.entry.L - a.entry.L);

    const drawings = el('details', { class: 'card', open: viewer === null },
      el('summary', null, 'Tomonma-tomon chizma (razmerlari bilan)'),
      faces.map(({ entry, count }) => drawFace(entry, count, items)));

    const modeBar = el('div', { class: 'segments view-mode', role: 'group', 'aria-label': "Ko'rinish turi" },
      [[false, 'Hisob'], [true, 'Mijoz uchun']].map(([value, text]) => el('button', {
        type: 'button', 'aria-pressed': String(clientMode === value),
        onclick: () => { clientMode = value; renderResult(lastResult); window.scrollTo({ top: $('#result').offsetTop - 70 }); },
      }, text)));

    if (clientMode) box.append(modeBar, clientCard(result), view3dCard(result, items));
    else box.append(modeBar, summary, pricingCard(result), planCard(result), editorCard(result, items), view3dCard(result, items), drawings);
  }

  /* Mijoz uchun taklif: faqat nima kerakligi, narxi va yig'ilishi; ombor va ichki ogohlantirishlarsiz */
  function partText(part, shape) {
    const m = (cm) => `${+(cm / 100).toFixed(2)} m`;
    const high = shape.H ? `, balandligi ${shape.H} sm` : '';
    if (part.type === 'devor' && (part.form === 'g' || part.form === 'p')) return `${part.form === 'g' ? 'Г' : 'П'} shakldagi devor, qalinligi ${part.t} sm${high}`;
    if (part.type === 'devor') return `Devor ${m(part.L)}, qalinligi ${part.t} sm${high}${part.count > 1 ? `, ${part.count} ta` : ''}`;
    if (part.type === 'kolonna') return `Kolonna ${part.a}×${part.b} sm${high}${part.count > 1 ? `, ${part.count} ta` : ''}`;
    if (part.type === 'karkas') return `${part.N} ta kolonna ${part.a}×${part.b} sm va ular orasida ${part.t} sm devor${high}`;
    if (part.type === 'reja') return `Uy ${m(shape.A)} × ${m(shape.B)}${high}`;
    if (part.type === 'plita' && part.beam) return `Regil ${m(shape.A)} × ${m(shape.B)}, balandligi ${shape.T} sm`;
    return `Monolit ${m(shape.A)} × ${m(shape.B)}`;
  }

  function clientCard(result) {
    const t = Calc.pricing(result, state.inventory, state.prices, state.discount);
    const priced = t.lines.some((line) => line.price > 0);
    const weighed = t.weight > 0;
    const now = new Date();
    const today = [now.getDate(), now.getMonth() + 1].map((n) => String(n).padStart(2, '0')).concat(now.getFullYear()).join('.');
    const rows = t.lines.map((line) => el('tr', null,
      el('td', null, itemName(line)),
      el('td', null, `${line.count} dona`),
      priced ? el('td', null, line.price > 0 ? grouped(line.price) : '—') : null,
      priced ? el('td', null, line.price > 0 ? grouped(line.sum) : '—') : null));
    return el('div', { class: 'card client' },
      el('h2', null, 'Qolip taklifi'),
      el('p', { class: 'hint' }, today),
      el('h3', { class: 'sub' }, 'Obyekt'),
      el('ul', { class: 'plain' }, result.shapes.map((shape) => el('li', null, partText(state.parts[shape.part], shape)))),
      el('h3', { class: 'sub' }, 'Nimalar kerak'),
      el('table', null,
        el('thead', null, el('tr', null, el('th', null, 'Tovar'), el('th', null, 'Soni'), priced ? el('th', null, "Narxi, so'm") : null, priced ? el('th', null, "Summa, so'm") : null)),
        el('tbody', null, rows)),
      priced || weighed ? el('div', { class: 'totals' }, [
        priced ? el('div', null, el('span', null, 'Jami summa'), el('b', null, money(t.subtotal))) : null,
        weighed ? el('div', null, el('span', null, "Jami og'irlik"), el('b', null, kilo(t.weight))) : null,
        priced && t.amount ? el('div', { class: t.amount > 0 ? 'cut' : null }, el('span', null, t.amount > 0 ? 'Chegirma' : 'Ustama'), el('b', null, money(-t.amount))) : null,
        priced ? el('div', { class: 'grand' }, el('span', null, "To'lanadigan summa"), el('b', null, money(t.total))) : null,
      ].filter(Boolean)) : null,
      el('div', { class: 'tools' }, el('button', { type: 'button', onclick: () => window.print() }, 'Chop etish')));
  }

  /* ---------- Narx, og'irlik va chegirma ---------- */

  const DISCOUNT_MODES = [['percent', 'Foiz, %'], ['sum', "Summa, so'm"], ['final', 'Kelishilgan narx']];

  /* Nusxa olish uchun qatorlar (hozirgi chegirma bilan) */
  function pricingText(result) {
    const t = Calc.pricing(result, state.inventory, state.prices, state.discount);
    if (!t.lines.length || (t.subtotal === 0 && t.weight === 0)) return [];
    const mode = DISCOUNT_MODES.find(([id]) => id === state.discount.mode)[1];
    return [
      `Jami summa: ${money(t.subtotal)}`,
      `Og'irligi: ${kilo(t.weight)}`,
      ...(t.amount ? [`${t.amount > 0 ? 'Chegirma' : 'Ustama'} (${mode.toLowerCase()}): ${money(-t.amount)}`] : []),
      `To'lanadigan summa: ${money(t.total)}`,
    ];
  }

  function pricingCard(result) {
    const totals = el('div', { class: 'totals' });
    const hint = el('p', { class: 'hint' });
    const input = el('input', {
      inputmode: 'decimal', placeholder: '0', 'aria-label': 'Chegirma qiymati',
      value: state.discount.value || '',
      oninput: (e) => {
        const value = toAmount(e.target.value);
        const ok = e.target.value.trim() === '' || (Number.isFinite(value) && value >= 0);
        e.target.classList.toggle('invalid', !ok);
        if (!ok) return;
        state.discount.value = value || 0;
        save(); draw();
      },
    });
    const modes = el('div', { class: 'segments', role: 'group', 'aria-label': 'Chegirma turi' },
      DISCOUNT_MODES.map(([id, text]) => el('button', {
        type: 'button', 'data-mode': id, 'aria-pressed': String(state.discount.mode === id),
        onclick: () => { state.discount.mode = id; save(); draw(); },
      }, text)));

    function draw() {
      const t = Calc.pricing(result, state.inventory, state.prices, state.discount);
      [...modes.children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === state.discount.mode)));
      const names = (list) => list.map((line) => itemName(line)).join(', ');
      hint.replaceChildren(
        t.noPrice.length ? el('span', { class: 'error' }, `Narxi kiritilmagan (0 deb olindi): ${names(t.noPrice)}. `) : '',
        t.noKg.length ? el('span', { class: 'error' }, `Og'irligi kiritilmagan: ${names(t.noKg)}.`) : '');
      totals.replaceChildren(...[
        el('div', null, el('span', null, 'Jami summa'), el('b', null, money(t.subtotal))),
        el('div', null, el('span', null, "Jami og'irlik"), el('b', null, kilo(t.weight))),
        t.amount ? el('div', { class: t.amount > 0 ? 'cut' : null }, el('span', null, t.amount > 0 ? 'Chegirma' : 'Ustama'), el('b', null, money(-t.amount))) : null,
        el('div', { class: 'grand' }, el('span', null, "To'lanadigan summa"), el('b', null, money(t.total))),
      ].filter(Boolean));
    }

    const t = Calc.pricing(result, state.inventory, state.prices, state.discount);
    const card = el('div', { class: 'card pricing' },
      el('h2', null, "Narx va og'irlik"),
      el('table', null,
        el('thead', null, el('tr', null, el('th', null, 'Tovar'), el('th', null, 'Soni'), el('th', null, 'Summa'), el('th', null, 'Kg'))),
        el('tbody', null, t.lines.map((line) => el('tr', null,
          el('td', null, itemName(line)),
          el('td', null, String(line.count)),
          el('td', { class: line.noPrice ? 'error' : null }, line.noPrice ? '—' : grouped(line.sum)),
          el('td', { class: line.noKg ? 'error' : null }, line.noKg ? '—' : decimal(line.weight)))))),
      hint,
      el('h3', { class: 'sub' }, 'Chegirma'),
      modes,
      el('label', null, 'Qiymati', input),
      totals);
    draw();
    return card;
  }

  let magnify = 1; // tepadan chizma: 1 — butun chizma ekran eniga sig'adi

  /* ---------- Qo'lda terish ---------- */

  const editing = { part: null, key: null, column: 0, mirror: true };

  const specOf = (face) => face.columns.map((c) => c.pieces.map((p) => ({ id: p.id, turned: Boolean(p.turned) })));

  function compute() {
    renderResult(Calc.calculate(state.parts, state.inventory, state.joints));
  }

  /* Qayta hisoblash: tahrirlash oynasi ekranda o'z joyida qoladi */
  function recompute() {
    const anchor = $('.manual');
    const top = anchor ? anchor.getBoundingClientRect().top : 0;
    compute();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const next = $('.manual');
      if (next) window.scrollBy(0, next.getBoundingClientRect().top - top);
    }));
  }

  function editorCard(result, items) {
    const faces = [...result.faces].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }) || b.L - a.L);
    /* Boshida eng ko'p apalavkali (uzun) tomon ochiladi */
    const face = faces.find((f) => f.place.part === editing.part && f.key === editing.key)
      || faces.reduce((top, f) => (f.columns.length > top.columns.length ? f : top));
    editing.part = face.place.part;
    editing.key = face.key;

    const part = state.parts[face.place.part];
    const slab = part.type === 'plita';
    const used = face.columns.reduce((sum, c) => sum + c.width, 0);
    const rest = face.L - used;
    const index = editing.column === 'add' || !face.columns.length ? 'add' : Math.min(editing.column, face.columns.length - 1);
    const current = index === 'add' ? null : face.columns[index];

    /* Yangi terilishni saqlash. Qarshi tomon: yo xuddi shunday, yo hozirgi holida qoladi */
    function apply(spec, column) {
      part.manual = part.manual || {};
      part.manual[face.key] = spec;
      if (face.mate) {
        const mate = result.faces.find((f) => f.place.part === face.place.part && f.key === face.mate);
        part.manual[face.mate] = editing.mirror ? spec : specOf(mate);
      }
      editing.column = column;
      save();
      recompute();
    }

    /* Shu joyga qo'yish mumkin bo'lgan detallar */
    function choices() {
      const list = [];
      for (const item of [...state.inventory].sort(byKind)) {
        if (item.kind === 'burchak' && !slab) list.push({ item, turned: false, width: item.w, height: item.h, filler: true });
        if (item.kind !== 'panel') continue;
        list.push({ item, turned: false, width: item.w, height: item.h });
        if (item.w !== item.h) list.push({ item, turned: true, width: item.h, height: item.w });
      }
      return list;
    }

    function chip(choice, onclick) {
      const { item, turned, width, filler } = choice;
      const stock = item.qty - result.used.get(item.id);
      return el('button', { type: 'button', class: 'chip', onclick },
        el('b', null, `${filler ? 'burchak ' : ''}${width} sm`),
        el('span', null, `${filler ? `${item.w}×${item.w}×${item.h}` : `${item.w}×${item.h}`}${turned ? ' yotiq' : ''}`),
        el('small', { class: stock <= 0 ? 'error' : null }, `omborda ${stock}`));
    }

    const spec = specOf(face);
    const free = rest + (current ? current.width : 0);
    const nextToFiller = (i) => [i - 1, i + 1].some((n) => n !== i && face.columns[n] && face.columns[n].filler);
    const position = index === 'add' ? face.columns.length : index;

    const replacements = choices()
      .filter((c) => c.width <= free && !(slab && c.height > face.H) && !(c.filler && nextToFiller(position)))
      .map((c) => chip(c, () => {
        /* Yotqizilgani bitta qo'yiladi, tik turgani balandlikka yetguncha ustma-ust */
        const count = slab ? Math.floor(face.H / c.height) : c.turned ? 1 : Math.max(1, Math.ceil(face.H / c.height));
        const column = Array.from({ length: count }, () => ({ id: c.item.id, turned: c.turned }));
        const next = spec.slice();
        if (current) next[index] = column; else next.push(column);
        apply(next, current ? index : next.length - 1);
      }));

    const onTop = current && !slab && current.height < face.H
      ? choices().filter((c) => c.width === current.width && Boolean(c.filler) === Boolean(current.filler)).map((c) => chip(c, () => {
          const next = spec.slice();
          next[index] = next[index].concat({ id: c.item.id, turned: c.turned });
          apply(next, index);
        }))
      : [];

    const move = (step) => {
      const next = spec.slice();
      [next[index], next[index + step]] = [next[index + step], next[index]];
      apply(next, index + step);
    };

    const seen = new Map();
    const options = faces.map((f, i) => {
      const name = `${f.label} · ${meters(f.L)}`;
      seen.set(name, (seen.get(name) || 0) + 1);
      return el('option', { value: i, selected: f === face }, `${name}${seen.get(name) > 1 ? ` (${seen.get(name)})` : ''}${f.manual ? ' ✎' : ''}`);
    });

    const tile = (column, i) => {
      const first = column.pieces[0];
      const color = column.filler ? View3D.COLORS.inner : sizeColor(first.id) || View3D.COLORS.frame;
      return el('button', {
        type: 'button', class: 'tile', 'aria-pressed': String(i === index),
        style: `flex-grow:${column.width};--tile:${css(color)}`,
        onclick: () => { editing.column = i; recompute(); },
      }, el('b', null, String(column.width)),
      el('small', null, column.filler ? 'burchak' : first.turned ? 'yotiq' : 'tik'),
      column.height < face.H ? el('small', { class: 'error' }, `−${face.H - column.height}`) : null);
    };

    const anyManual = state.parts.some((p) => p.manual && Object.keys(p.manual).length);

    return el('div', { class: 'card manual' },
      el('h2', null, "Qo'lda terish"),
      el('label', null, 'Qaysi tomon', el('select', {
        onchange: (e) => {
          const found = faces[Number(e.target.value)];
          Object.assign(editing, { part: found.place.part, key: found.key, column: 0 });
          recompute();
        },
      }, options)),
      el('div', { class: 'scroll' }, el('div', { class: 'strip' },
        face.columns.map(tile),
        rest > 0 ? el('button', {
          type: 'button', class: 'tile empty', 'aria-pressed': String(index === 'add'), style: `flex-grow:${rest}`,
          onclick: () => { editing.column = 'add'; recompute(); },
        }, el('b', null, String(rest)), el('small', null, "bo'sh")) : null)),
      el('p', { class: 'hint' }, `Band: ${used} / ${face.L} sm, balandlik ${face.H} sm. ${face.manual ? "Bu tomon qo'lda terilgan." : 'Hozir avtomatik terilgan.'}`),
      current ? el('div', { class: 'tools' },
        el('button', { type: 'button', disabled: index === 0, onclick: () => move(-1) }, '← Chapga'),
        el('button', { type: 'button', disabled: index === face.columns.length - 1, onclick: () => move(1) }, "O'ngga →"),
        el('button', {
          type: 'button', class: 'danger',
          onclick: () => apply(spec.filter((_, i) => i !== index), Math.max(0, index - 1)),
        }, "Olib tashlash")) : null,
      onTop.length ? [el('h3', { class: 'sub' }, "Ustiga qo'shish"), el('div', { class: 'chips' }, onTop)] : null,
      el('h3', { class: 'sub' }, current ? "O'rniga qo'yish" : "Qo'shish"),
      replacements.length ? el('div', { class: 'chips' }, replacements)
        : el('p', { class: 'hint' }, "Bu joyga sig'adigan detal yo'q. Avval bittasini olib tashlang."),
      face.mate ? el('label', { class: 'check' },
        el('input', { type: 'checkbox', checked: editing.mirror, onchange: (e) => { editing.mirror = e.target.checked; } }),
        'Devorning qarshi tomoni ham xuddi shunday (tortqi uchun)') : null,
      anyManual ? el('div', { class: 'tools' },
        face.manual ? el('button', {
          type: 'button',
          onclick: () => {
            delete part.manual[face.key];
            if (face.mate && editing.mirror) delete part.manual[face.mate];
            save(); recompute();
          },
        }, 'Shu tomonni avtomatik qilish') : null,
        el('button', {
          type: 'button',
          onclick: () => {
            if (!confirm("Qo'lda qilingan hamma o'zgarish bekor qilinsinmi?")) return;
            for (const p of state.parts) delete p.manual;
            save(); recompute();
          },
        }, 'Hammasini avtomatik qilish')) : null);
  }

  /* Tepadan chizma: daftarga chizilgandek, har bir apalavkaning eni yozilgan */
  function planCard(result) {
    const selected = result.faces.findIndex((f) => f.place.part === editing.part && f.key === editing.key);
    const drawingsOfParts = result.shapes.map((shape) => {
      const plan = View3D.planSvg(result, shape.part, sizeColor, selected);
      const holder = el('div', {
        class: 'plan',
        onclick: (e) => {
          const { face, column } = e.target.dataset;
          if (face == null) return;
          const found = result.faces[Number(face)];
          Object.assign(editing, {
            part: found.place.part, key: found.key,
            column: column === 'add' || column == null ? 'add' : Number(column),
          });
          recompute();
          requestAnimationFrame(() => requestAnimationFrame(() => $('.manual').scrollIntoView({ behavior: 'smooth' })));
        },
      });
      holder.innerHTML = plan.markup; // faqat o'zimiz yasagan sonlar va belgilar
      return { shape, plan, holder };
    });
    const resize = () => {
      for (const { plan, holder } of drawingsOfParts) {
        const fit = Math.min(1.4, (holder.clientWidth || 340) / plan.width); // piksel / santimetr
        holder.firstChild.style.width = `${Math.floor(plan.width * fit * magnify)}px`;
      }
    };
    const zoom = (factor) => { magnify = Math.min(8, Math.max(0.5, magnify * factor)); resize(); };
    requestAnimationFrame(resize); // sahifaga qo'shilgandan keyin eni ma'lum bo'ladi

    return el('div', { class: 'card' },
      el('h2', null, 'Tepadan chizma'),
      drawingsOfParts.map(({ shape, holder }) => [
        el('h3', null, `${shape.part + 1}-qism: ${shape.beam ? 'Regil' : TYPES[shape.type].title}`),
        holder,
      ]).flat(),
      el('div', { class: 'tools zoom' },
        el('button', { type: 'button', 'aria-label': 'Chizmani kattalashtirish', onclick: () => zoom(1.25) }, '+'),
        el('button', { type: 'button', 'aria-label': 'Chizmani kichraytirish', onclick: () => zoom(1 / 1.25) }, '−')),
      el('p', { class: 'hint' }, "Raqamlar — apalavka eni (sm). Qora chiziq — tortqi, kulrang — beton, to'q qizil — tashqi burchak, yashil-ko'k — ichki burchak, yog'och rang — taxta. Raqamlar mayda bo'lsa, + bilan kattalashtirib suring. Apalavkani bossangiz, uni qo'lda almashtirasiz."));
  }

  /* Chop etishda yig'ilgan chizma ham chiqsin */
  window.addEventListener('beforeprint', () => {
    document.querySelectorAll('#result details').forEach((d) => { d.open = true; });
  });

  $('#calculate').addEventListener('click', () => {
    compute();
    $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ---------- Bo'limlar ---------- */

  function showTab(name) {
    for (const id of ['hisob', 'ombor']) document.getElementById(id).hidden = id !== name;
    document.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  }
  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

  renderStock();
  renderParts();
  if (!state.inventory.length) showTab('ombor');

  /* Telefonga o'rnatish va internetsiz ishlash (faqat http/https orqali) */
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
