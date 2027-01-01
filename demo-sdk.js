// Preview only: stands in for Firebase, keeps the "shared" list in this browser and plays the other person.
(() => {
const KEY = 'demo-doc-4', PAST = 'demo-past-4', uid = 'me';
const load = () => { const s = localStorage.getItem(KEY); return s ? JSON.parse(s) : null; };
let obs = [], pobs = [];
const loadP = () => JSON.parse(localStorage.getItem(PAST) || '{}');
const psnap = () => { const e = Object.entries(loadP()).sort((a, b) => b[1].t - a[1].t); return { metadata: { fromCache: false }, empty: !e.length, forEach: f => e.forEach(([id, v]) => f({ id, data: () => v })) }; };
const storeP = p => { localStorage.setItem(PAST, JSON.stringify(p)); pobs.forEach(f => setTimeout(() => f(psnap()), 0)); };
const writer = () => { const w = []; return { w, set: (r, v) => w.push(() => r.past ? storeP({ ...loadP(), [r.past]: v }) : store(v)), delete: r => w.push(() => { const p = loadP(); delete p[r.past]; storeP(p); }), update: (r, ...a) => w.push(() => apply(a)) }; };
const snapDoc = () => { const d = load(); return { metadata: { fromCache: false }, exists: () => !!d, data: () => JSON.parse(JSON.stringify(d)) }; };
const store = d => { localStorage.setItem(KEY, JSON.stringify(d)); obs.forEach(f => setTimeout(() => f(snapDoc()), 0)); };
const DEL = { del: 1 };
class FieldPath { constructor(...p) { this.p = p; } }
const put = (o, p, v) => { let x = o; for (const k of p.slice(0, -1)) x = x[k] && typeof x[k] === 'object' ? x[k] : (x[k] = {}); if (v === DEL) delete x[p.at(-1)]; else x[p.at(-1)] = v; };
const apply = args => { const d = load(); for (let i = 0; i < args.length; i += 2) put(d, args[i].p, args[i + 1]); store(d); };
if (!load()) { const t = Date.now(), extra = {}; ['סלים דליס', 'גבינה לבנה', 'ביצים', 'מיקס אגוזים', 'שוקולד מריר', 'קוטג 2', 'פיתות כוסמין מאריאל'].forEach((n, i) => { extra['x' + i] = { n, d: 0, o: i, u: 'her', t }; });
  store({ v: 1, wk: window.KITCHEN_WEEK.id, dishes: Object.fromEntries(window.KITCHEN_WEEK.dishes.map((n, o) => [n, { o }])), have: {}, extra, shop: { s: 'rl' }, home: { s: 'rl' }, stores: {}, prices: { rl: { '~סלים דליס': { p: 10.9, u: 'me', t } } }, people: { me: 'נועם', her: 'טל' }, last: { u: 'me', t, a: ['price', 'סלים דליס', 'rl', 10.9] } }); }
if (!localStorage.getItem(PAST)) {
  const base = { stores: {}, prices: { sh: { '~נייר טואלט': { p: 34.9 } }, oa: { '~אבקת כביסה': { p: 39.9 }, '~קפה טחון': { p: 24.9 } } } }, out = {};
  const week = (back, ds, s, u, a, home) => {
    const [y, m, d] = window.KITCHEN_WEEK.id.split('-').map(Number), at = (i, h) => new Date(y, m - 1, d - 7 * back + i, h).getTime(), day = new Date(at(0, 12));
    const st = { ...base, wk: day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0'), dishes: Object.fromEntries(ds.map((n, o) => [n, { o }])), have: {}, extra: {}, shop: { s, paid: { u, a, t: at(-1, 11) } }, home: { s, paid: null } };
    out['shop' + st.shop.paid.t] = snap('shop', st);
    if (home) { home[2].forEach((n, i) => { st.extra['x' + i] = { n, d: 1, o: i }; }); st.home.paid = { u: home[0], a: home[1], t: at(3, 19) }; out['home' + st.home.paid.t] = snap('home', st); }
  };
  week(1, [32, 68], 'oa', 'her', 246, ['me', 118.5, ['אבקת כביסה', 'קפה טחון', 'שקיות אשפה']]);
  week(2, [1, 14], 'sh', 'me', 231.4);
  week(3, [5, 36], 'rl', 'her', 198);
  localStorage.setItem(PAST, JSON.stringify(out));
}
const user = { uid, email: 'תצוגה מקדימה' };
window.KitchenFB = { FieldPath, deleteField: () => DEL, initializeApp: () => ({}), initializeAuth: () => ({}), initializeFirestore: () => ({}), doc: (r, c, id) => c === 'past' ? { past: id } : {}, collection: () => ({ q: 1 }), getDocsFromServer: async () => psnap(), query: q => q, orderBy: () => 0, limit: () => 0,
  writeBatch: () => { const b = writer(); return { ...b, commit: () => new Promise(ok => setTimeout(() => { b.w.forEach(f => f()); ok(); }, 60)) }; },
  onAuthStateChanged: (a, f) => setTimeout(() => f(user), 30), onSnapshot: (r, o, f) => { if (r.q) { pobs = [o]; setTimeout(() => o(psnap()), 60); return () => { pobs = []; }; } obs = [f]; setTimeout(() => f(snapDoc()), 60); return () => { obs = []; }; },
  runTransaction: async (d, f) => { const b = writer(); await f({ ...b, get: async () => snapDoc() }); b.w.forEach(x => x()); },
  signOut: async () => {}, signInWithEmailAndPassword: async () => {}, enableNetwork: async () => {}, disableNetwork: async () => {} };
let i = 0; const turn = () => {
  const d = load(), now = Date.now(), W = document.body.dataset.page;
  if (d && !document.hidden) {
    if (W === 'shop') { const ks = [...document.querySelectorAll('.rows input[type=checkbox]:not(:checked)')].filter(e => { const r = e.getBoundingClientRect(); return r.top > 90 && r.bottom < innerHeight - 110; }); const k = ks.length && ks[Math.floor(ks.length / 2)].dataset.k; if (k) { d.have[k] = { u: 'her', t: now }; d.last = { u: 'her', t: now, a: ['have+', k] }; store(d); } }
  }
  setTimeout(turn, 9000);
};
setTimeout(turn, 5000);
})();
