// The "עדכון מחיר" button of the home list: looks each item up in the weekly price file of the chosen store (tools/prices.py).
// The first time, the person picks the product. Its barcode is kept with the price, so later one press refreshes it.
// A price typed by hand has no barcode and is never replaced here.
const PRICE_BASE = 'https://raw.githubusercontent.com/IdoLaluz/recipes/prices/';
const fileOf = st => { const n = stores()[st] || ''; return BASE_STORES[st] ? st : isUv(n) ? 'uv' : /שופרסל/.test(n) ? 'sh' : /רמי לוי/.test(n) ? 'rl' : /אושר/.test(n) ? 'oa' : null; };
const getFile = (window.KITCHEN_CONFIG || {}).priceFile || (f => fetch(PRICE_BASE + f + '.json').then(r => { if (!r.ok) throw Error(r.status); return r.json(); }));

/* words */
const FIN = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
const words = s => s.toLowerCase().replace(/["'״׳`]/g, '').replace(/(\d)(?=[א-ת])|([א-ת])(?=\d)/g, '$1$2 ').split(/[^א-תa-z\d.%]+/).filter(Boolean);
const stem = w => (w.length > 4 ? w.replace(/(ים|ות|יות|ה)$/, '') : w.replace(/ה$/, '')).replace(/[םןץףך]/g, c => FIN[c]);
const SKIP = new Set(['של', 'עם', 'את', 'חבילת', 'חבילה', 'אריזת', 'אריזה', 'קופסת', 'קצת']);
const SAME = [['מיקס', 'תערובת', 'מעורב'], ['סבון', 'נוזל'], ['סופג', 'מגבות'], ['אשפה', 'זבל'], ['פח', 'אשפה']].map(g => g.map(stem));
const alts = w => { const s = stem(w), a = [s]; for (const g of SAME) if (g.includes(s)) a.push(...g); if (/^[מהבל]./.test(s) && s.length > 4) a.push(s.slice(1)); return [...new Set(a)]; };
// "קוטג 2" is two of the product. A bigger number, as in "ביצים 12", is part of its name.
function amount(t) {
  const m = t.trim().match(/^(.*[^\d\s].*?)\s+[x×*]?\s*([2-9])$/i) || (t.trim().match(/^([2-9])\s+(.*)$/) || []).slice(0, 3).map((x, i, a) => a[[0, 2, 1][i]]);
  return m && m.length ? { base: m[1].trim(), q: +m[2] } : { base: t.trim(), q: 1 };
}
const baseKey = t => words(amount(t.replace(/^~/, '')).base).map(stem).join(' ');

/* files */
const files = {};
async function loadPrices(st) {
  const f = fileOf(st); if (!f) return null;
  if (!files[f] || Date.now() - files[f].got > 36e5) {
    const j = await getFile(f);
    files[f] = { got: Date.now(), at: j.at, list: j.i.map(([c, n, p, z, d, m], i) => ({ c, n, p, z, d, m, i, r: words(n), w: words(n).map(stem) })), by: {} };
    for (const x of files[f].list) files[f].by[x.c] = x;
  }
  return files[f];
}
function search(F, text) {
  const T = words(text).filter(w => !SKIP.has(w)).map(w => Object.assign(alts(w), { raw: w })); if (!T.length) return { hits: [], exact: false };
  const hit = (w, a) => Math.max(0, ...a.map((s, i) => (w === s ? 3 : w.startsWith(s) ? 2 : s.length > 3 && w.includes(s) ? 1 : 0) - (i ? .3 : 0)));
  const rows = [], df = T.map(() => 0);
  for (const x of F.list) { const h = T.map(a => Math.max(0, ...x.w.map(w => hit(w, a))) + (x.r.includes(a.raw) ? 1.5 : 0)); if (h.some(v => v > 0)) { h.forEach((v, i) => { if (v > 0) df[i]++; }); rows.push({ x, h }); } }
  const rare = df.map(n => Math.log((F.list.length + 1) / (n + 1)));
  const full = rows.filter(r => r.h.every(v => v > 0)), use = full.length ? full : rows;
  for (const r of use) r.s = (full.length ? 0 : r.h.reduce((a, v, i) => a + (v > 0 ? 9 * rare[i] : 0), 0)) + r.h.reduce((a, v) => a + 2 * v, 0) + (r.x.w.length && hit(r.x.w[0], T[0]) >= 2 ? 4 : 0) - r.x.w.length * .15;
  use.sort((a, b) => b.s - a.s || a.x.i - b.x.i);
  const seen = new Set(), hits = [];
  for (const { x } of use) { const k = x.n + x.z + x.p; if (!seen.has(k)) { seen.add(k); hits.push(x); } if (hits.length === 20) break; }
  return { hits, exact: full.length > 0 };
}

/* an item's product: picked before in this store, or in another store under the same barcode */
function known(st, name, F) {
  const b = baseKey(name), P = K.state.prices, here = own(st, homeKey(name));
  if (here && here.c && F.by[here.c]) return F.by[here.c];
  for (const s of [st, ...Object.keys(P).filter(s => s !== st)]) for (const k in P[s] || {}) if (k[0] === '~' && P[s][k].c && F.by[P[s][k].c] && baseKey(k) === b) return F.by[P[s][k].c];
  return null;
}
const entry = (x, q) => K.stamp({ p: round(x.p * q), c: x.c, g: x.n.slice(0, 40), ...(q > 1 ? { q } : {}) });
const qty = (st, name) => { const o = own(st, homeKey(name)); return o && o.c ? o.q || 1 : amount(name).q; };

/* the button */
let pBusy = false, pText = '';
const priceBtn = () => `<button type="button" class="upd" id="updB"${pBusy || !extras().length ? ' disabled' : ''}>${pBusy ? 'בודק מחירים' : 'עדכון מחיר'}</button>`;
const day = at => { const [, m, d] = at.slice(0, 10).split('-'); return +d + '.' + +m; };
async function openStore(st) {
  const name = stores()[st];
  if (!fileOf(st)) { pText = `אין מחירים ל${name}. אפשר לעדכן בשופרסל, ביוניברס, ברמי לוי ובאושר עד.`; draw(); return null; }
  pBusy = true; pText = ''; draw();
  try { return await loadPrices(st); } catch (e) { pText = navigator.onLine === false ? 'אין חיבור לאינטרנט, והמחירים לא עודכנו.' : 'קובץ המחירים לא נפתח. אפשר לנסות שוב בעוד כמה דקות.'; return null; } finally { pBusy = false; draw(); }
}
async function update() {
  const st = storeOf('home'), F = await openStore(st); if (!F) return;
  const list = [], ask = []; let hand = 0;
  for (const x of extras()) {
    const k = homeKey(x.n), o = own(st, k); if (o && !o.c) { hand++; continue; }
    const pr = known(st, x.n, F); if (!pr) { if (!x.d) ask.push(x); continue; }
    list.push([['prices', st, k], entry(pr, qty(st, x.n))]);
  }
  if (list.length) K.commit(list, ['prices', list.length, st]);
  const picked = ask.length ? await chooser(st, F, ask) : 0, n = list.length + picked, left = extras().filter(x => !x.d && !own(st, homeKey(x.n))).map(x => x.n);
  pText = [n ? `${n === 1 ? 'מחיר אחד עודכן' : n + ' מחירים עודכנו'} לפי ${stores()[st]}, מחירים מ-${day(F.at)}.` : hand ? '' : 'לא עודכנו מחירים.', hand ? (hand === 1 ? 'מחיר אחד שהוקלד ביד נשאר.' : hand + ' מחירים שהוקלדו ביד נשארו.') : '', left.length ? (left.length > 3 ? `עוד ${left.length} פריטים בלי מחיר.` : `בלי מחיר: ${left.join(', ')}.`) : ''].filter(Boolean).join(' ');
  draw();
}

/* choosing a product, one item after the other */
function chooser(st, F, queue) {
  return new Promise(done => {
    const dlg = document.createElement('dialog'); dlg.className = 'pick'; dlg.setAttribute('aria-labelledby', 'pkH'); document.body.append(dlg);
    let i = 0, n = 0;
    const end = () => { dlg.close(); };
    const rows = t => {
      const { hits, exact } = search(F, t), { q } = amount(queue[i].n);
      return (hits.length && exact ? '' : `<p class="pkN">${hits.length ? `לא מצאתי בדיוק את זה ב${esc(stores()[st])}. אולי אחד מאלה, או שם אחר בחיפוש:` : `לא מצאתי ב${esc(stores()[st])}. אפשר לחפש בשם אחר, או לדלג ולהקליד מחיר ביד.`}</p>`) +
        `<ul>${hits.slice(0, exact ? 20 : 8).map(x => `<li><button type="button" data-c="${esc(x.c)}"><span class="nm">${esc(x.n)}</span><b>${money(x.p)}</b><span class="q">${esc([x.z, x.m, x.d && 'במבצע ' + x.d, q > 1 && `ל-${q}: ${money(round(x.p * q))}`].filter(Boolean).join(' · '))}</span></button></li>`).join('')}</ul>`;
    };
    const show = () => {
      if (i >= queue.length) return end();
      const x = queue[i], { base } = amount(x.n);
      dlg.innerHTML = `<div class="pkT"><p>${queue.length > 1 ? `${i + 1} מתוך ${queue.length} · ` : ''}${esc(stores()[st])}, מחירים מ-${day(F.at)}</p><button type="button" class="tx" data-end>סגירה</button><h2 id="pkH" tabindex="-1">${esc(x.n)}</h2>
        <label class="vh" for="pkI">חיפוש מוצר</label><input id="pkI" type="search" autocomplete="off" enterkeyhint="search" value="${esc(base)}"></div><div class="pkL" aria-live="polite">${rows(base)}</div><button type="button" class="pkS" data-skip>${queue.length > 1 ? 'לדלג על הפריט הזה' : 'בלי לבחור'}</button>`;
      dlg.querySelector('.pkL').scrollTop = 0; if (dlg.open) dlg.querySelector('h2').focus();
    };
    dlg.addEventListener('input', e => { if (e.target.id === 'pkI') { const L = dlg.querySelector('.pkL'); L.innerHTML = rows(e.target.value); L.scrollTop = 0; } });
    dlg.addEventListener('keydown', e => { if (e.target.id === 'pkI' && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
    dlg.addEventListener('click', e => {
      const b = e.target.closest('[data-c]');
      if (b) { const x = queue[i], pr = F.by[b.dataset.c]; n++; fx.just = x.id; K.commit([[['prices', st, homeKey(x.n)], entry(pr, amount(x.n).q)]], ['price', x.n, st, pr.p]); i++; show(); }
      else if (e.target.closest('[data-skip]')) { i++; show(); } else if (e.target.closest('[data-end]') || e.target === dlg) end();
    });
    dlg.addEventListener('close', () => { dlg.remove(); done(n); });
    show(); dlg.showModal(); dlg.querySelector('h2').focus();
  });
}
const money = v => (Number.isInteger(v) ? v : v.toFixed(2)) + ' ₪';
document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.store === 'home' && pText) { pText = ''; draw(); } });
document.addEventListener('click', async e => {
  if (e.target.id === 'updB') return update();
  const f = e.target.closest('[data-find]'); if (!f) return;
  const x = K.state.extra[f.dataset.find]; if (!x) return; ed = null;
  const st = storeOf('home'), F = await openStore(st); if (F && await chooser(st, F, [{ id: f.dataset.find, ...x }])) { pText = ''; draw(); }
});
