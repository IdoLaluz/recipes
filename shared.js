// The shared state: one Firestore document plus one small document per finished purchase (path 'past'), mirrored in localStorage.
// Every change is a list of [path, value] pairs (value null = delete), so two people can edit different things at once.
(() => {
const LS = 'mp-kitchen', LSP = 'mp-kitchen-past';
const DOC = ['kitchen', 'main'];
const clone = v => JSON.parse(JSON.stringify(v));
const isMap = v => v && typeof v === 'object' && !Array.isArray(v);
const blank = () => ({ v: 1, wk: '', dishes: {}, have: {}, extra: {}, shop: { s: 'rl' }, home: { s: 'rl' }, stores: {}, prices: {}, past: {}, people: {}, last: null });
const fill = s => { const b = blank(); for (const k in b) if (s[k] === undefined || (isMap(b[k]) && !isMap(s[k]))) s[k] = b[k]; return s; };

function setAt(o, path, v) {
  let x = o;
  for (const p of path.slice(0, -1)) x = isMap(x[p]) ? x[p] : (x[p] = {});
  const last = path[path.length - 1];
  if (v === null) delete x[last]; else x[last] = clone(v);
}
// Same content, whatever the key order.
const canon = v => JSON.stringify(v, (k, x) => isMap(x) ? Object.fromEntries(Object.keys(x).sort().map(y => [y, x[y]])) : x);
const isPrefix = (a, b) => a.length <= b.length && a.every((x, i) => x === b[i]);

let S = blank(), pend = [], joined = '', lastUid = null, rev = 0;
let week = null, cfg = null, fb = null, auth = null, db = null, ref = null, user = null, unsub = null;
let unsubPast = null, status = 'off', recording = false, joining = false, timer = null, notice = '';
const subs = [];
const emit = () => subs.forEach(f => f());
const setStatus = s => { if (status !== s) { status = s; emit(); } };
const persist = () => { try { localStorage.setItem(LS, JSON.stringify({ S: { ...S, past: undefined }, pend, joined, lastUid })); } catch (e) {} };
const persistPast = () => { try { localStorage.setItem(LSP, JSON.stringify(S.past)); } catch (e) {} };

// pend: changes the server has not confirmed yet. They survive a reload and are sent again.
function remember(path, v) {
  const r = ++rev;
  const wide = pend.find(e => e.p.length < path.length && isPrefix(e.p, path));
  if (wide) { if (!isMap(wide.v)) wide.v = {}; setAt(wide.v, path.slice(wide.p.length), v); wide.r = r; return { p: wide.p, r }; }
  pend = pend.filter(e => !isPrefix(path, e.p));
  pend.push({ p: path, v: v === null ? null : clone(v), r });
  return { p: path, r };
}
function confirmed(marks) {
  pend = pend.filter(e => !marks.some(m => m.r === e.r));
  persist();
  if (!pend.length) { clearTimeout(slow); if (status === 'offline' && unsub) setStatus('live'); }
}
// Firestore can take long to notice a dead connection, so an unconfirmed change says it first.
let slow = null;
function watch() { clearTimeout(slow); slow = setTimeout(() => { if (pend.length && status === 'live') setStatus('offline'); }, 5000); }
const overlay = s => { for (const e of pend) setAt(s, e.p, e.v); return s; };

function send(list, marks) {
  const batch = fb.writeBatch(db);
  apply(batch, list);
  watch();
  return batch.commit().then(() => confirmed(marks), fail);
}
// Sends each change to where it lives, in a batch or a transaction, so a purchase and its reset go through together.
function apply(w, list) {
  const args = [];
  for (const [p, v] of list) {
    if (p[0] === 'past') { const d = fb.doc(ref, 'past', p[1]); if (v === null) w.delete(d); else w.set(d, v); }
    else args.push(new fb.FieldPath(...p), v === null ? fb.deleteField() : v);
  }
  if (args.length) w.update(ref, ...args);
}
function fail(e) {
  const c = e && e.code || '';
  if (c.includes('permission-denied')) { stopListening(); setStatus('denied'); }
  else if (c.includes('not-found')) join();
  else console.warn('kitchen sync', e);
}

function commit(list, act) {
  const u = user ? user.uid : lastUid;
  if (act) list = [...list, [['last'], { u, t: Date.now(), a: act }]];
  list = clone(list);
  for (const [p, v] of list) setAt(S, p, v);
  if (recording) {
    const marks = list.map(([p, v]) => remember(p, v));
    persist();
    if (list.some(([p]) => p[0] === 'past')) persistPast();
    if (unsub && joined && !joining && (status === 'live' || status === 'offline')) send(list, marks);
  } else { persist(); persistPast(); }
  emit();
}
const stamp = extra => ({ ...extra, u: user ? user.uid : lastUid, t: Date.now() });

function newWeek(s) {
  const dishes = {};
  week.dishes.forEach((n, i) => { dishes[n] = { o: i }; });
  const list = [[['dishes'], dishes], [['wk'], week.id]];
  // What was bought and paid for is behind us, so the next list starts with no ticks. Without a payment the ticks stay.
  if (s.shop && s.shop.paid) list.push(...closePaid('shop', s), [['have'], {}]);
  return list;
}
// Clears a payment. One that was not saved to the history yet is saved on the way, so it is not lost.
function closePaid(l, s = S) {
  const p = s[l].paid;
  return p ? [...(p.h ? [] : [[['past', pastId(l, p)], week.snap(l, s)]]), [[l, 'paid'], null]] : [];
}
// Both phones give the same purchase the same id, so saving it twice at once still makes one entry.
const pastId = (l, p) => l + p.t;

async function join() {
  if (joining || !user) return;
  joining = true; recording = true; setStatus('connecting');
  try {
    let kept = '';
    await fb.runTransaction(db, async tx => {
      kept = '';
      const snap = await tx.get(ref);
      const mine = clone(S);
      for (const id in mine.past) tx.set(fb.doc(ref, 'past', id), mine.past[id]);
      if (!snap.exists()) { delete mine.last; delete mine.past; tx.set(ref, { ...mine, last: { u: user.uid, t: Date.now(), a: ['start'] } }); return; }
      const r = fill(snap.data()), args = [];
      const add = (p, v) => args.push(new fb.FieldPath(...p), v);
      for (const k in mine.have) if (!r.have[k]) add(['have', k], isMap(mine.have[k]) ? mine.have[k] : stamp({}));
      const texts = new Set(Object.values(r.extra).map(x => x.n));
      for (const id in mine.extra) if (!r.extra[id] && !texts.has(mine.extra[id].n)) add(['extra', id], mine.extra[id]);
      for (const id in mine.stores) if (!r.stores[id]) add(['stores', id], mine.stores[id]);
      for (const st in mine.prices) for (const k in mine.prices[st]) if (!(r.prices[st] && r.prices[st][k])) add(['prices', st, k], mine.prices[st][k]);
      const a = Object.keys(mine.dishes).sort().join(), b = Object.keys(r.dishes).sort().join();
      if (a !== b && a !== [...week.dishes].map(String).sort().join()) kept = 'dishes';
      if (args.length) tx.update(ref, ...args);
    });
    joined = cfg.projectId; pend = pend.filter(e => e.p[0] !== 'dishes' || e.r > joinRev);
    notice = kept; persist(); joining = false;
    listen();
  } catch (e) {
    joining = false;
    const c = e && e.code || '';
    if (c.includes('permission-denied')) { recording = !!joined; setStatus('denied'); return; }
    setStatus('offline'); clearTimeout(timer); timer = setTimeout(join, 8000);
  }
}
let joinRev = 0;

function stopListening() { if (unsub) { unsub(); unsub = null; } if (unsubPast) { unsubPast(); unsubPast = null; } clearTimeout(timer); }
function listen() {
  stopListening();
  let first = true;
  unsub = fb.onSnapshot(ref, { includeMetadataChanges: true }, snap => {
    if (snap.metadata.fromCache) { setStatus('offline'); if (!snap.exists()) return; }
    else if (!snap.exists()) { joined = ''; persist(); stopListening(); join(); return; }
    const before = canon({ ...S, past: 0 }) + status, next = fill(snap.data());
    next.past = S.past; S = overlay(next); persist();
    if (!snap.metadata.fromCache) {
      status = 'live';
      if (first) {
        first = false;
        if (pend.length) send(pend.map(e => [e.p, e.v]), pend.map(e => ({ p: e.p, r: e.r })));
        if (S.wk < week.id) bumpWeek();
      }
    }
    // The echo of our own change draws nothing, so it cannot cut an animation or swallow a tap.
    if (canon({ ...S, past: 0 }) + status !== before) emit();
  }, fail);
  listenPast();
}
// Only the history page reads the finished purchases.
let pastMax = 0, pastAll = false;
function listenPast() {
  if (!pastMax || !user || !unsub) return;
  if (unsubPast) unsubPast();
  pastAll = false;
  unsubPast = fb.onSnapshot(fb.query(fb.collection(ref, 'past'), fb.orderBy('t', 'desc'), fb.limit(pastMax)), q => {
    if (q.metadata.fromCache && q.empty) return;
    const before = canon(S.past), got = {};
    q.forEach(d => { got[d.id] = d.data(); });
    if (!q.metadata.fromCache) pastAll = Object.keys(got).length < pastMax;
    S.past = got; overlay(S); persistPast();
    if (canon(S.past) !== before) emit();
  }, fail);
}
// Only the server copy decides, so a phone with an older version of the page cannot bring back an older week.
function bumpWeek() {
  fb.runTransaction(db, async tx => {
    const snap = await tx.get(ref), s = fill(snap.data());
    if (s.wk >= week.id) return;
    apply(tx, [...newWeek(s), [['last'], { u: null, t: Date.now(), a: ['week'] }]]);
  }).catch(fail);
}
function localWeek() {
  if (S.wk < week.id) { for (const [p, v] of newWeek(S)) setAt(S, p, v); persist(); persistPast(); }
}

function loadSdk(n = 0) {
  if (window.KitchenFB) return Promise.resolve(window.KitchenFB);
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = cfg.sdk || 'vendor/firebase.js?v=13.5.1c' + (n ? '&r=' + n : '');
    s.onload = () => window.KitchenFB ? ok(window.KitchenFB) : no(new Error('sdk'));
    s.onerror = () => no(new Error('sdk'));
    document.head.appendChild(s);
  });
}
async function connect(n = 0) {
  setStatus('loading');
  try { fb = await loadSdk(n); }
  catch (e) { setStatus('offline'); setTimeout(() => connect(n + 1), 8000); return; }
  const app = fb.initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId, appId: cfg.appId });
  auth = fb.initializeAuth(app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence] });
  db = fb.initializeFirestore(app, cfg.firestore || {});
  if (cfg.emulator) { fb.connectAuthEmulator(auth, cfg.emulator.auth, { disableWarnings: true }); fb.connectFirestoreEmulator(db, cfg.emulator.host, cfg.emulator.port); }
  ref = fb.doc(db, ...DOC);
  fb.onAuthStateChanged(auth, u => {
    stopListening(); user = u;
    if (!u) { localWeek(); setStatus('out'); emit(); return; }
    lastUid = u.uid; persist();
    if (joined === cfg.projectId) { recording = true; setStatus('connecting'); listen(); } else { joinRev = rev; join(); }
  });
  // iOS freezes a page in the background, and the old connection can stay silent after it returns.
  let hiddenAt = 0;
  const again = async () => { if (user) { await fb.disableNetwork(db); await fb.enableNetwork(db); } };
  addEventListener('offline', () => { if (status === 'live') setStatus('offline'); });
  addEventListener('online', again);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 15000) again();
  });
}

window.Kitchen = {
  init(w) {
    week = w; cfg = window.KITCHEN_CONFIG || null;
    try {
      const d = JSON.parse(localStorage.getItem(LS) || 'null');
      if (d && d.S) { S = fill(d.S); pend = d.pend || []; joined = d.joined || ''; lastUid = d.lastUid || null; rev = Math.max(0, ...pend.map(e => e.r)); }
      else this.migrate();
      S.past = JSON.parse(localStorage.getItem(LSP) || '{}') || {};
    } catch (e) { S = blank(); }
    if (!cfg || joined !== cfg.projectId) { recording = false; pend = []; localWeek(); } else recording = true;
    persist();
    if (cfg) connect();
  },
  // The page used to keep its state in these two keys. They are read once and left as they were.
  migrate() {
    S = blank();
    const read = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const o = read('mp-shop'), x = read('mp-extra'), t = Date.now();
    if (o && Array.isArray(o.sel) && o.sk === week.dishes.join(',')) { o.sel.forEach((n, i) => { S.dishes[n] = { o: i }; }); S.wk = week.id; }
    if (o && o.have) for (const k in o.have) if (o.have[k]) S.have[k] = { t };
    if (Array.isArray(x)) x.forEach((e, i) => { if (e && e.t) S.extra['m' + t.toString(36) + i] = { n: String(e.t).slice(0, 60), d: e.d ? 1 : 0, o: t + i }; });
  },
  get state() { return S; },
  get status() { return status; },
  get uid() { return user ? user.uid : null; },
  get email() { return user ? user.email : ''; },
  get waiting() { return pend.filter(e => e.p[0] !== 'last').length; },
  get notice() { return notice; },
  clearNotice() { notice = ''; emit(); },
  week: () => week,
  commit, stamp, closePaid, pastId,
  history(n) { pastMax = n; listenPast(); },
  // Whether the history in memory is all of it, and all of it from the server for a backup.
  get pastAll() { return pastAll; },
  async allPast() { const q = await fb.getDocsFromServer(fb.collection(ref, 'past')), o = {}; q.forEach(d => { o[d.id] = d.data(); }); return o; },
  id: () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
  subscribe: f => subs.push(f),
  signIn: (email, pw) => fb.signInWithEmailAndPassword(auth, email, pw),
  signOut: () => fb.signOut(auth)
};
})();
