// Backup to a file and back. History page only.
const Backup = (() => {
const MAPS = ['dishes', 'have', 'extra', 'stores', 'prices', 'past', 'people'];
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const num1 = (v, d = null) => typeof v === 'number' && isFinite(v) ? v : d;
const str = (v, n = 80) => typeof v === 'string' ? v.slice(0, n) : '';
const okKey = k => k.length > 0 && k.length < 200 && !/^__.*__$/.test(k) && !k.includes('/') && k !== '.' && k !== '..';
const each = (m, f) => { const o = {}; if (isMap(m)) for (const k of Object.keys(m)) if (okKey(k)) { const v = f(m[k], k); if (v) o[k] = v; } return o; };
const by = v => ({ ...(str(v.u) ? { u: str(v.u) } : {}), t: num1(v.t, 0) });

function make(past) {
  const s = K.state, out = { app: 'hamitbach', v: 1, at: Date.now(), wk: s.wk, shop: s.shop, home: s.home };
  for (const k of MAPS) out[k] = k === 'past' ? past : s[k];
  return JSON.stringify(out, null, 1);
}
// Takes only the fields the site knows, each in its own type, so a damaged file cannot break the shared list.
function read(text) {
  let j; try { j = JSON.parse(text); } catch (e) { return null; }
  if (!isMap(j) || j.app !== 'hamitbach' || j.v !== 1) return null;
  const paid = p => isMap(p) && str(p.u) && num1(p.t) ? { u: str(p.u), t: p.t, a: num1(p.a), ...(str(p.s) ? { s: str(p.s) } : {}), ...(str(p.h) ? { h: str(p.h) } : {}) } : null;
  const list = l => { const x = isMap(l) ? l : {}, p = paid(x.paid); return { s: str(x.s) || 'rl', ...(p ? { paid: p } : {}) }; };
  return {
    at: num1(j.at, 0), wk: /^\d{4}-\d\d-\d\d$/.test(j.wk) ? j.wk : '', shop: list(j.shop), home: list(j.home),
    dishes: each(j.dishes, (v, k) => R[k] && isMap(v) && { o: num1(v.o, 0) }),
    have: each(j.have, v => isMap(v) && by(v)),
    extra: each(j.extra, v => isMap(v) && str(v.n) && { n: str(v.n, 60), d: v.d ? 1 : 0, o: num1(v.o, 0), ...by(v) }),
    stores: each(j.stores, v => isMap(v) && str(v.n) && { n: str(v.n, 30) }),
    prices: each(j.prices, m => isMap(m) && each(m, v => isMap(v) && num1(v.p) > 0 && { p: v.p, ...(typeof v.c === 'string' && /^\d{1,20}$/.test(v.c) ? { c: v.c, g: String(v.g || '').slice(0, 40), ...(num1(v.q) > 1 ? { q: v.q } : {}) } : {}), ...by(v) })),
    people: each(j.people, v => str(v, 20)),
    past: each(j.past, v => isMap(v) && /^(shop|home)$/.test(v.l) && num1(v.t) && /^\d{4}-\d\d-\d\d$/.test(v.w) && {
      l: v.l, u: str(v.u), a: num1(v.a), t: v.t, sn: str(v.sn), w: v.w, d: (Array.isArray(v.d) ? v.d : []).filter(n => R[n]).map(Number),
      i: (Array.isArray(v.i) ? v.i : []).filter(isMap).slice(0, 300).map(x => ({ n: str(x.n), q: str(x.q, 60), c: num1(x.c), g: x.g ? 1 : 0, d: x.d ? 1 : 0 })) })
  };
}
// The home list, and in the same week the dishes and ticks, go back to the file. Prices and history only gain what is missing.
function plan(f, past) {
  const s = K.state, same = f.wk === s.wk, list = [], add = { past: 0, prices: 0 };
  list.push([['extra'], f.extra], [['home'], f.home]);
  if (same) list.push([['dishes'], f.dishes], [['have'], f.have], [['shop'], f.shop]);
  for (const id in f.stores) if (!s.stores[id]) list.push([['stores', id], f.stores[id]]);
  for (const u in f.people) if (!s.people[u]) list.push([['people', u], f.people[u]]);
  for (const st in f.prices) for (const k in f.prices[st]) if (!(s.prices[st] && s.prices[st][k])) { list.push([['prices', st, k], f.prices[st][k]]); add.prices++; }
  for (const id in f.past) if (!past[id]) { list.push([['past', id], f.past[id]]); add.past++; }
  return { list, add, same };
}
const at = (o, p) => p.reduce((x, k) => isMap(x) ? x[k] : undefined, o);
const undoOf = list => list.map(([p]) => { const v = at(K.state, p); return [p, v === undefined ? null : JSON.parse(JSON.stringify(v))]; });
function run(list, act) { for (let i = 0; i < list.length; i += 400) K.commit(list.slice(i, i + 400), act); }

/* the block on the page */
let msg = '', pick = null, undo = null, ready = null;
const count = (n, one, many) => n === 1 ? one : n + ' ' + many;
function show() {
  $('backup').innerHTML = `<h2>גיבוי</h2><p>כל ההיסטוריה, הרשימות והמחירים בקובץ אחד, ששומרים באייפון או ב-iCloud.</p>
  ${pick ? `<div class="load"><p><b>עותק מ-${dm(new Date(pick.f.at))}, ${new Date(pick.f.at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</b><br>${[count(Object.keys(pick.f.past).length, 'קנייה אחת', 'קניות'), count(Object.keys(pick.f.extra).length, 'פריט אחד לבית', 'פריטים לבית')].join(', ')}</p>
    <p>ההשלמות לבית${pick.p.same ? ', המנות והסימונים' : ''} יוחלפו במה שיש בקובץ, אצל שניכם. ${pick.p.add.past || pick.p.add.prices ? `יתווספו מהקובץ: ${[pick.p.add.past && count(pick.p.add.past, 'קנייה אחת בהיסטוריה', 'קניות בהיסטוריה'), pick.p.add.prices && count(pick.p.add.prices, 'מחיר אחד', 'מחירים')].filter(Boolean).join(', ')}.` : 'בהיסטוריה ובמחירים לא חסר כלום.'}${pick.p.same ? '' : ' המנות והסימונים של השבוע לא ישתנו, כי העותק משבוע אחר.'}</p>
    <button type="button" class="go" data-bk="load">להחליף ולטעון</button><button type="button" class="tx" data-bk="no">ביטול</button></div>`
  : `<button type="button" class="go" data-bk="save">${ready ? 'הקובץ מוכן, לשמור' : 'גיבוי לקובץ'}</button><label class="line">טעינה מגיבוי<input type="file" id="bkF" class="vh" accept=".json,.txt,application/json,text/plain"></label>`}
  <p role="status">${msg}${undo ? ' <button type="button" class="tx" data-bk="undo">לבטל את הטעינה</button>' : ''}</p>`;
}
async function save() {
  let text = ready;
  if (!text) {
    const live = K.status === 'live', whole = K.pastAll || K.status === 'off';
    let past = K.state.past;
    if (live && !whole) {
      msg = 'אוסף את כל ההיסטוריה'; show();
      try { past = await K.allPast(); } catch (e) { msg = 'לא הצלחתי לקרוא את כל ההיסטוריה. לנסות שוב כשיש חיבור.'; show(); return; }
    }
    text = make(past);
    msg = live || K.status === 'off' ? '' : 'אין חיבור, אז בקובץ יש רק מה ששמור בטלפון הזה.';
  }
  const d = new Date(), name = 'hamitbach-' + iso(d), files = [new File([text], name + '.json', { type: 'application/json' }), new File([text], name + '.txt', { type: 'text/plain' })];
  const f = navigator.canShare && files.find(x => { try { return navigator.canShare({ files: [x] }); } catch (e) { return false; } });
  if (f && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [f] }); ready = null; msg = msg || 'הקובץ נמסר לשמירה.'; }
    // Reading a long history can use up the tap, and then the phone wants another one.
    catch (e) { if (e.name === 'NotAllowedError' && !ready) { ready = text; msg = 'הקובץ מוכן. לחיצה אחת נוספת פותחת את השמירה.'; } else { ready = null; msg = e.name === 'AbortError' ? 'הקובץ לא נשמר.' : 'השמירה לא נפתחה בטלפון הזה.'; } }
  } else {
    const a = document.createElement('a'), u = URL.createObjectURL(files[0]); a.href = u; a.download = files[0].name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
    msg = msg || 'הקובץ ירד.';
  }
  show();
}
async function open(file) {
  msg = ''; undo = null;
  const f = file.size < 9e6 ? read(await file.text()) : null;
  if (!f) { msg = 'זה לא קובץ גיבוי של המטבח, או שהוא פגום. שום דבר לא השתנה.'; show(); return; }
  if (K.status !== 'live' && K.status !== 'off') { msg = 'טעינה אפשרית רק עם חיבור לרשימה המשותפת. שום דבר לא השתנה.'; show(); return; }
  let past = K.state.past;
  if (K.status === 'live' && !K.pastAll) { try { past = await K.allPast(); } catch (e) { msg = 'לא הצלחתי לקרוא את ההיסטוריה. שום דבר לא השתנה.'; show(); return; } }
  pick = { f, p: plan(f, past) }; show();
}
document.addEventListener('change', e => { if (e.target.id === 'bkF' && e.target.files[0]) open(e.target.files[0]); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-bk]'); if (!b) return;
  if (b.dataset.bk === 'save') { save(); return; }
  if (b.dataset.bk === 'load') { const { list } = pick.p, back = undoOf(list); pick = null; run(list, ['backup']); undo = back; msg = 'הגיבוי נטען.'; }
  if (b.dataset.bk === 'undo') { const l = undo; undo = null; run(l, ['backup-']); msg = 'הטעינה בוטלה.'; }
  if (b.dataset.bk === 'no') { pick = null; msg = ''; }
  show();
});
return { show, make, read, plan };
})();
