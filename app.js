// Shared by all pages: helpers, prices per store, the tab bar, the sync line and the checkout block.
const D = window.MP_DATA, B = window.MP_BOOK, ST = window.RECIPE_STEPS || { S: {}, SP: {} };
const R = Object.fromEntries(D.recs.map(r => [r.n, r]));
const K = window.Kitchen;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const round = (v, n = 2) => +v.toFixed(n);
const nis = v => (v < 100 ? round(v, 1) : Math.round(v)) + ' ₪';
const title = n => B[n] ? B[n].title : R[n] ? R[n].name : '';
const two = v => String(v).padStart(2, '0');
const when = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.getHours() + ':' + two(d.getMinutes()) : d.getDate() + '.' + (d.getMonth() + 1); };
const who = u => (u && K.state.people[u]) || '';

/* dishes */
const dishes = () => Object.entries(K.state.dishes).filter(([n]) => R[n]).sort((a, b) => a[1].o - b[1].o).map(([n]) => +n);
function keepInfo(n) {
  const t = (B[n] && B[n].keep) || R[n].store || '';
  const m = t.match(/(\d+)(?:\s*(?:-|עד)\s*\d+)?\s*ימים/);
  return { t, days: m ? +m[1] : /יומיים/.test(t) ? 2 : null, frz: /מקפיא|קופא/.test(t) && !/לא להקפיא/.test(t) };
}
const addDish = n => K.commit([[['dishes', String(n)], { o: Date.now() }]], ['dish+', n]);
const dropDish = n => K.commit([[['dishes', String(n)], null]], ['dish-', n]);
const swapDish = (from, to) => K.commit([[['dishes', String(from)], null], [['dishes', String(to)], { o: (K.state.dishes[from] || { o: Date.now() }).o }]], ['swap', from, to]);

/* prices: the site's price is Rami Levy's; a price typed by hand is kept per store */
const BASE_STORES = { rl: 'רמי לוי', sh: 'שופרסל', oa: 'אושר עד' };
const stores = () => ({ ...BASE_STORES, ...Object.fromEntries(Object.entries(K.state.stores).map(([k, v]) => [k, v.n])) });
const storeOf = l => stores()[K.state[l].s] ? K.state[l].s : 'rl';
const own = (st, k) => (K.state.prices[st] || {})[k];
const homeKey = t => '~' + t.trim().replace(/\s+/g, ' ').slice(0, 60);
const setPrice = (st, k, p, label) => K.commit([[['prices', st, k], p === null ? null : K.stamp({ p })]], [p === null ? 'price-' : 'price', label, st, p]);
function buy(k, q, st) {
  const [prod, size, lab, base, mode, stt] = D.pk[k], name = D.items[k][0], o = own(st, k);
  const p = o ? o.p : base;
  let n, what;
  if (mode === 'kg') { n = q / 1000; what = unitQ(q, 'גרם'); }
  else if (mode === 'ukg') { const u = Math.ceil(q - 0.01); n = u / size; what = u + " יח'"; }
  else { n = size ? Math.max(1, Math.ceil(q / size - 0.05)) : 1; what = (n > 1 ? n + ' × ' : '') + (lab || 'אריזה'); }
  // The product notes describe what Rami Levy's site had, so another store shows only what still matters there.
  let note = prod === name || k === 'spice' || (mode === 'kg' && stt === 'ok') ? '' : prod.replace(/^.*?לא נמצאו?ה?, /, 'לא נמצא ברמי לוי, ');
  if (st !== 'rl') note = (prod.match(/\(לוודא[^)]*\)/) || [''])[0].slice(1, -1);
  else if (stt === 'none') note = 'לא נמכר ברמי לוי';
  return { cost: p == null ? null : n * p, own: !!o, guess: !o && st !== 'rl', base, p, what, note, warn: !!note && (st !== 'rl' || stt === 'none' || stt === 'nf'), per: mode === 'pack' ? 'לאריזה' + (lab ? ', ' + lab : '') : 'לק"ג', mode };
}
const unitQ = (q, u) => u === 'גרם' && q >= 1000 ? round(q / 1000) + ' ק"ג' : u === 'מ"ל' && q >= 1000 ? round(q / 1000) + ' ליטר' : (round(q) === 0.5 ? 'חצי' : round(q)) + ' ' + u;
function basket() {
  const m = {};
  for (const n of dishes()) for (const [k, q] of R[n].it) { const e = m[k] = m[k] || { q: 0, by: [] }; e.q += q; if (!e.by.includes(n)) e.by.push(n); }
  const st = storeOf('shop'), sum = { left: 0, all: 0, items: 0, todo: 0 };
  for (const k in m) { const b = m[k].b = buy(k, m[k].q, st); m[k].have = K.state.have[k]; sum.items++; sum.all += b.cost || 0; if (!m[k].have) { sum.todo++; sum.left += b.cost || 0; } }
  return { m, sum };
}
const extras = () => Object.entries(K.state.extra).map(([id, x]) => ({ id, ...x })).sort((a, b) => a.o - b.o);

/* tab bar */
function drawTabs() {
  const page = document.body.dataset.page, b = basket().sum.todo, h = extras().filter(x => !x.d).length;
  const T = [['week', './', 'השבוע', 0], ['shop', 'shop.html', 'קניות', dishes().length ? b : 0], ['home', 'home.html', 'לבית', h], ['book', 'book.html', 'מתכונים', 0]];
  $('tabs').innerHTML = T.map(([p, href, t, n]) => `<a href="${href}"${p === page ? ' aria-current="page"' : ''}>${t}${n ? ` <b class="roll" data-roll="tab-${p}">${n}</b>` : ''}</a>`).join('');
}

/* what happened last, in words */
function actText(a) {
  const nm = k => D.items[k] ? D.items[k][0] : k;
  switch (a && a[0]) {
    case 'have+': return 'סימון: ' + nm(a[1]); case 'have-': return 'ביטול סימון: ' + nm(a[1]);
    case 'clear': return 'הסימונים נוקו'; case 'dish+': return 'נוספה מנה: ' + title(a[1]); case 'dish-': return 'ירדה מנה: ' + title(a[1]);
    case 'swap': return title(a[2]) + ' במקום ' + title(a[1]); case 'suggest': return 'חזרה להצעה לשבת'; case 'week': return 'הצעה חדשה לשבת';
    case 'x+': return 'נוסף לבית: ' + a[1]; case 'x-': return 'נמחק מהבית: ' + a[1]; case 'xd+': return 'סימון: ' + a[1]; case 'xd-': return 'ביטול סימון: ' + a[1]; case 'xclear': return 'הרשימה לבית נוקתה ממה שנקנה';
    case 'price': return 'מחיר חדש: ' + a[1]; case 'price-': return 'המחיר של ' + a[1] + ' חזר למקור';
    case 'store': return 'קונים ב' + (stores()[a[1]] || 'חנות אחרת'); case 'paid': return 'סומן מי שילם'; case 'paid-': return 'סימון התשלום ירד';
    case 'name': return 'הצטרפות לרשימה'; case 'start': return 'הרשימה המשותפת נפתחה';
  } return '';
}

/* sync line and sign-in */
let panel = false, signErr = '', busy = false;
function drawSync() {
  const el = $('sync'), s = K.status, l = K.state.last, w = K.waiting;
  el.hidden = s === 'off'; if (s === 'off') return;
  const needName = K.uid && s !== 'denied' && !K.state.people[K.uid] && s !== 'connecting';
  const offline = w ? `אין חיבור. ${w === 1 ? 'שינוי אחד ממתין' : w + ' שינויים ממתינים'} בטלפון` : 'אין חיבור. אפשר להמשיך לסמן';
  const line = { loading: 'מתחבר', connecting: 'מתחבר', out: 'הרשימה הזאת רק בטלפון הזה', denied: 'החשבון הזה לא מורשה', offline,
    live: l && who(l.u) ? `${esc(who(l.u))}, ${when(l.t)} · ${esc(actText(l.a))}` : l && actText(l.a) ? esc(actText(l.a)) : 'מסונכרן' }[s];
  if (el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && el.dataset.s === s + needName + panel) return;
  el.dataset.s = s + needName + panel;
  el.className = 'sync ' + s;
  let more = '';
  if (needName) more = `<form id="nameF" class="inl"><label for="nm">איך לקרוא לך ברשימה?</label><input id="nm" autocomplete="given-name" maxlength="20" required><button class="go">שמירה</button></form>`;
  else if (panel && s === 'out') more = `<form id="signF" class="sign"><label for="em">אימייל</label><input id="em" type="email" autocomplete="username" inputmode="email" dir="ltr" required><label for="pw">סיסמה</label><input id="pw" type="password" autocomplete="current-password" dir="ltr" required><button class="go"${busy ? ' disabled' : ''}>כניסה</button>${signErr ? `<p class="err" role="alert">${signErr}</p>` : ''}</form>`;
  else if (panel && K.uid) more = `<p class="acct"><bdi>${esc(K.email)}</bdi> <button type="button" class="tx" id="outB">יציאה</button></p>`;
  if (K.notice === 'dishes') more += `<p class="acct">במכשיר הזה נבחרו מנות אחרות. עכשיו מוצגות המנות מהרשימה המשותפת. <button type="button" class="tx" id="ntB">הבנתי</button></p>`;
  el.innerHTML = `<button type="button" id="syncB" aria-expanded="${panel}"><span role="status">${line}</span>${s === 'out' ? '<b>כניסה</b>' : ''}</button>${more}`;
}
document.addEventListener('click', e => {
  if (e.target.closest('#syncB')) { panel = !panel; signErr = ''; drawSync(); if (panel && $('em')) $('em').focus(); }
  else if (e.target.id === 'outB') { panel = false; K.signOut(); }
  else if (e.target.id === 'ntB') K.clearNotice();
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'nameF') { e.preventDefault(); const v = $('nm').value.trim(); if (v) { document.activeElement.blur(); K.commit([[['people', K.uid], v]], ['name']); } }
  if (e.target.id === 'signF') {
    e.preventDefault(); if (busy) return;
    const em = $('em').value.trim(), pw = $('pw').value; busy = true; signErr = '';
    e.target.querySelector('.go').disabled = true;
    try { await K.signIn(em, pw); panel = false; busy = false; drawSync(); }
    catch (x) {
      busy = false; const c = x.code || '';
      signErr = c.includes('network') ? 'אין חיבור לאינטרנט. לנסות שוב כשיש קליטה.' : c.includes('too-many') ? 'יותר מדי ניסיונות. לחכות כמה דקות ולנסות שוב.' : 'האימייל או הסיסמה לא נכונים.';
      e.target.querySelector('.go').disabled = false;
      let p = e.target.querySelector('.err'); if (!p) { p = document.createElement('p'); p.className = 'err'; p.setAttribute('role', 'alert'); e.target.append(p); } p.textContent = signErr;
    }
  }
});

/* store picker, one per list */
function storeSelect(l) {
  const s = stores(), cur = storeOf(l);
  return `<label class="store"><span>קונים ב</span><select data-store="${l}">${Object.entries(s).map(([k, n]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(n)}</option>`).join('')}<option value="+">חנות אחרת…</option></select></label>`;
}
let newStore = null;
document.addEventListener('change', e => {
  const l = e.target.dataset && e.target.dataset.store; if (!l) return;
  if (e.target.value === '+') { newStore = l; draw(); $('nsI').focus(); return; }
  newStore = null; K.commit([[[l, 's'], e.target.value]], ['store', e.target.value]);
});
const storeForm = l => newStore === l ? `<form id="nsF" class="inl"><label for="nsI">שם החנות</label><input id="nsI" maxlength="30" required><button class="go">הוספה</button></form>` : '';
document.addEventListener('submit', e => {
  if (e.target.id !== 'nsF') return; e.preventDefault();
  const n = $('nsI').value.trim(); if (!n) return;
  const l = newStore, old = Object.entries(stores()).find(([, x]) => x === n), id = old ? old[0] : K.id(); newStore = null;
  K.commit([...(old ? [] : [[['stores', id], { n }]]), [[l, 's'], id]], ['store', id]);
});

/* price editor, opened from the price of a row */
let ed = null;
const parsePrice = v => { const n = parseFloat(String(v).replace(',', '.').replace(/[^\d.]/g, '')); return n > 0 && n < 10000 ? round(n) : null; };
function priceForm(l, k, label, per, base, info) {
  const st = storeOf(l), o = own(st, k);
  return `<form class="price" data-k="${esc(k)}"><label for="prI">מחיר ב${esc(stores()[st])}, ${esc(per)}</label><span class="amt"><input id="prI" inputmode="decimal" autocomplete="off" value="${esc(ed.v)}" placeholder="${base == null ? '' : base}"> ₪</span><button class="go">שמירה</button>
  ${o ? `<button type="button" class="tx" data-reset>${base == null ? 'למחוק את המחיר' : 'לחזור ל-' + base + ' ₪ של רמי לוי'}</button>` : ''}${info || ''}</form>`;
}
function openPrice(l, k, label, row) { const o = own(storeOf(l), k); ed = ed && ed.k === k ? null : { l, k, label, row, v: o ? String(o.p) : '' }; draw(); if (ed) { $('prI').focus({ preventScroll: true }); $('prI').select(); document.querySelector('form.price').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); } }
document.addEventListener('input', e => { if (e.target.id === 'prI' && ed) ed.v = e.target.value; });
document.addEventListener('submit', e => {
  if (!e.target.classList.contains('price')) return; e.preventDefault();
  const p = parsePrice(ed.v), x = ed; if (p === null) { $('prI').focus(); return; }
  ed = null; fx.just = x.row || x.k; setPrice(storeOf(x.l), x.k, p, x.label);
});
document.addEventListener('click', e => { if (e.target.closest('[data-reset]')) { const x = ed; ed = null; setPrice(storeOf(x.l), x.k, null, x.label); } });

/* checkout: who paid and how much */
const draft = { shop: '', home: '' };
let sure = null;
function till(l, guess, clearText) {
  const p = K.state[l].paid, ppl = Object.entries(K.state.people), past = Object.values(K.state.past).filter(x => x.l === l).sort((a, b) => b.t - a.t).slice(0, 10);
  const val = p && p.a != null ? p.a : draft[l];
  const pay = K.status === 'off' ? '' : !ppl.length ? '<p>אחרי הכניסה לרשימה המשותפת אפשר לסמן כאן מי שילם.</p>' :
    `<div class="who" role="group" aria-label="מי שילם">${ppl.map(([u, n]) => `<button type="button" data-pay="${esc(u)}" data-l="${l}" aria-pressed="${!!p && p.u === u}">${esc(n)}</button>`).join('')}</div>
     <label class="sum">כמה שולם <span class="amt"><input data-sum="${l}" inputmode="decimal" autocomplete="off" value="${esc(val)}" placeholder="${guess ? Math.round(guess) : ''}"> ₪</span></label>
     ${ppl.length < 2 ? '<p>השם השני יופיע כאן אחרי הכניסה הראשונה שלו.</p>' : ''}`;
  const row = x => `<li><span>${when(x.t)}</span><span>${esc(stores()[x.s] || '')}</span><span>${esc(who(x.u))}</span><b>${x.a != null ? nis(x.a) : ''}</b></li>`;
  return `<section class="till"><h2>${pay ? 'מי שילם?' : 'סיום הקנייה'}</h2>${pay}<button type="button" class="line" data-clear="${l}">${sure === l ? (K.status === 'live' ? 'לחיצה נוספת תנקה לשניכם' : 'לחיצה נוספת תנקה') : clearText}</button>
  ${past.length ? `<details><summary>קניות קודמות</summary><ul>${past.map(row).join('')}</ul></details>` : ''}</section>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pay]'); if (!b) return;
  const l = b.dataset.l, u = b.dataset.pay, p = K.state[l].paid;
  if (p && p.u === u) K.commit([[[l, 'paid'], null]], ['paid-']);
  else K.commit([[[l, 'paid'], { u, a: p ? p.a : parsePrice(draft[l]), s: storeOf(l), t: p ? p.t : Date.now() }]], ['paid']);
});
document.addEventListener('input', e => { const l = e.target.dataset && e.target.dataset.sum; if (l) draft[l] = e.target.value; });
document.addEventListener('change', e => {
  const l = e.target.dataset && e.target.dataset.sum; if (!l) return;
  const p = K.state[l].paid; if (p) K.commit([[[l, 'paid', 'a'], parsePrice(e.target.value)]], ['paid']);
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-clear]'); if (!b) return; const l = b.dataset.clear;
  if (sure !== l) { sure = l; draw(); setTimeout(() => { if (sure === l) { sure = null; draw(); } }, 4000); return; }
  sure = null; draft[l] = '';
  if (l === 'shop') K.commit([[['have'], {}], ...K.closePaid('shop')], ['clear']);
  else K.commit([...extras().filter(x => x.d).map(x => [['extra', x.id], null]), ...K.closePaid('home')], ['xclear']);
});

/* motion */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fx = { just: null, theirs: null, seen: null, was: {} };
const mark = k => (fx.just === k ? ' just' : '') + (fx.theirs === k ? ' theirs' : '');
const star = pop => `<i class="star${pop ? ' pop' : ''}"></i>`;
// Numbers roll digit by digit from the last value to the new one.
function roll() {
  document.querySelectorAll('[data-roll]').forEach(el => {
    const k = el.dataset.roll, now = el.textContent, old = fx.was[k]; fx.was[k] = now;
    if (calm || old === undefined || old === now) return;
    const n = (now.match(/^\d+/) || [''])[0], o = (old.match(/^\d+/) || [''])[0].padStart(n.length, '0').slice(-n.length); if (!n) return;
    el.setAttribute('aria-label', now);
    el.innerHTML = `<span class="ds" aria-hidden="true">${[...n].map((c, i) => `<i style="--f:${o[i]};--t:${c}">0\n1\n2\n3\n4\n5\n6\n7\n8\n9</i>`).join('')}</span>${esc(now.slice(n.length))}`;
  });
}
// The other person's change: their row lights up and a ribbon says what it was.
let ribT = 0;
function news() {
  const l = K.state.last, first = fx.seen === null, t = l ? l.t : 0;
  if (!first && l && t !== fx.seen && l.u && l.u !== K.uid && who(l.u) && K.status === 'live') {
    const a = l.a || [], x = Object.entries(K.state.extra).find(([, v]) => v.n === a[1]);
    fx.theirs = x && /^x/.test(a[0]) ? x[0] : a[1];
    const r = $('ribbon'); r.textContent = who(l.u) + ' · ' + actText(a); r.classList.add('up');
    clearTimeout(ribT); ribT = setTimeout(() => r.classList.remove('up'), 2800);
  }
  fx.seen = t;
}
const swapView = f => { if (calm || !document.startViewTransition || document.hidden) { f(); return null; } return document.startViewTransition(f); };

/* redraw without losing the field someone is typing in */
let page = () => {};
function draw() {
  const a = document.activeElement, key = a && a.tagName === 'INPUT' && (a.id ? '#' + a.id : a.dataset.sum ? `[data-sum="${a.dataset.sum}"]` : a.dataset.k ? `input[data-k="${CSS.escape(a.dataset.k)}"]` : '');
  const v = key && a.type !== 'checkbox' ? [a.value, a.selectionStart, a.selectionEnd] : null;
  news(); drawTabs(); drawSync(); page(); roll();
  fx.just = fx.theirs = null;
  if (!key) return; const n = document.querySelector(key);
  if (n && n !== document.activeElement) { n.focus({ preventScroll: true }); if (v) { n.value = v[0]; try { n.setSelectionRange(v[1], v[2]); } catch (e) {} } }
}
function start(f, through = g => g()) {
  document.body.insertAdjacentHTML('beforeend', '<div class="ribbon" id="ribbon" role="status"></div>');
  page = f; K.init(window.KITCHEN_WEEK); draw(); K.subscribe(() => through(draw));
}
