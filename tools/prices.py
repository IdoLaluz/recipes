"""Builds the price files behind the "עדכון מחיר" button, from the public price files of the chains.

Writes rl.json, oa.json, sh.json, uv.json: {"at", "n", "i": [[barcode, name, price, size, deal, maker?], ...]},
products that more of the chains sell first. A chain that fails keeps its last file, and the run ends with an error.
"""
import collections, datetime, gzip, html, http.cookiejar, io, json, os, re, sys, time, traceback, urllib.parse, urllib.request, zipfile
import xml.etree.ElementTree as ET

# store in the app: chain name, source, branch, length at which the chain cuts product names
STORES = {
    'rl': ('רמי לוי', 'RamiLevi', '057', 20),
    'oa': ('אושר עד', 'osherad', '030', 20),
    'sh': ('שופרסל', 'shufersal', '359', 0),
    'uv': ('יוניברס', 'shufersal', '128', 0),
}
NOW = datetime.datetime.now(datetime.timezone.utc)
CERBERUS = 'https://url.publishedprices.co.il'


def opener():
    o = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    o.addheaders = [('User-Agent', 'Mozilla/5.0')]
    return o


def get(o, url, data=None):
    data = urllib.parse.urlencode(data).encode() if data else None
    for wait in (5, 20, 0):
        try:
            with o.open(url, data, timeout=90) as r:
                return r.read()
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def unpack(b):
    if b[:2] == b'\x1f\x8b':
        return gzip.decompress(b)
    if b[:2] == b'PK':
        z = zipfile.ZipFile(io.BytesIO(b))
        return z.read(z.namelist()[0])
    return b


def shufersal(branch):
    o, out = opener(), []
    for cat, kind in ((2, 'PriceFull'), (4, 'PromoFull')):
        page = get(o, f'https://prices.shufersal.co.il/FileObject/UpdateCategory?catID={cat}&storeId={int(branch)}').decode('utf-8', 'replace')
        links = [html.unescape(x) for x in re.findall(r'href="(https://[^"]+' + kind + r'[^"]+)"', page)]
        links = [x for x in links if re.search(rf'-0*{int(branch)}-\d{{8}}', x)]
        link = max(links, key=lambda x: re.search(r'-(\d{8}-\d+)', x)[1])
        out.append((link.split('/')[-1].split('?')[0], unpack(get(o, link))))
    return out


def cerberus(user, branch):
    # These user names are published by the chains for this purpose, and have no password.
    o = opener()
    token = lambda p: re.search(r'name="csrftoken" content="([^"]+)"', p)[1]
    page = get(o, CERBERUS + '/login').decode()
    get(o, CERBERUS + '/login/user', {'username': user, 'password': '', 'csrftoken': token(page)})
    page, out = get(o, CERBERUS + '/file').decode(), []
    for kind in ('PriceFull', 'PromoFull'):
        rows = json.loads(get(o, CERBERUS + '/file/json/dir', {'sSearch': kind, 'iDisplayLength': 5000, 'iDisplayStart': 0, 'csrftoken': token(page)}))['aaData']
        name = max((f['fname'] for f in rows if f['fname'].split('-')[2:3] == [branch]), key=lambda n: n.split('-', 3)[3])
        out.append((name, unpack(get(o, CERBERUS + '/file/d/' + name))))
    return out


def products(xml):
    for e in ET.fromstring(xml).iter():
        if e.tag.lower() in ('item', 'product'):
            d = {c.tag.lower(): (c.text or '').strip() for c in e}
            try:
                price = float(d.get('itemprice') or 0)
            except ValueError:
                continue
            name = d.get('itemname') or d.get('itemnm') or ''
            if price > 0 and name and d.get('itemcode'):
                yield {'c': d['itemcode'], 'n': name, 'p': round(price, 2), 'q': d.get('quantity'), 'u': d.get('unitqty') or '',
                       'm': d.get('manufacturername') or d.get('manufacturename') or ''}


def deals(xml):
    """Plain "N for M" deals open to everyone, by barcode. Coupons, gifts and club deals are left out."""
    out = {}
    for p in ET.fromstring(xml).iter():
        if p.tag.lower() != 'promotion':
            continue
        text = next((c.text or '' for c in p if c.tag.lower() == 'promotiondescription'), '')
        end = next((c.text or '' for c in p if c.tag.lower() == 'promotionenddate'), '')
        clubs = [(e.text or '0').strip() for e in p.iter() if e.tag.lower() == 'clubid']
        m = re.search(r'(?<![\d.])(\d{1,2})\s*ב-?\s*(\d+(?:\.\d+)?)(?![\d.%])', text)
        if not m or re.search('קופון|מתנה|אשראי|כרטיס|מועדון|הנחה|%', text) or any(c[:1] != '0' for c in clubs) or (end and end[:10] < str(NOW.date())):
            continue
        for e in p.iter():
            if e.tag.lower() == 'itemcode' and e.text:
                out.setdefault(e.text.strip(), (int(m[1]), float(m[2])))
    return out


UNITS = {'גרם': 'גרם', 'גרמים': 'גרם', 'קילוגרם': 'ק"ג', 'ק"ג': 'ק"ג', 'ליטר': 'ליטר', 'ליטרים': 'ליטר', 'מיליליטר': 'מ"ל', 'מיליליטרים': 'מ"ל'}


def size(x):
    try:
        q = float(x['q'])
    except (TypeError, ValueError):
        return ''
    u = UNITS.get(x['u'].strip())
    return f'{q:g} {u}' if u and q > 0 else ''


def main(folder):
    raw, failed = {}, []
    for key, (name, source, branch, _) in STORES.items():
        try:
            (pf, prices), (df, promos) = shufersal(branch) if source == 'shufersal' else cerberus(source, branch)
            stamp = re.search(r'-(20\d{6})-?\d{4}', pf)[1]
            raw[key] = (list(products(prices)), deals(promos), f'{stamp[:4]}-{stamp[4:6]}-{stamp[6:]}')
            print(name, pf, df, len(raw[key][0]), 'products', flush=True)
        except Exception:
            traceback.print_exc()
            failed.append(key)
    full = {x['c']: x['n'] for k in ('sh', 'uv') if k in raw for x in raw[k][0]}
    sold = collections.Counter(c for k in raw for c in {x['c'] for x in raw[k][0]})
    for key, (items, deal, day) in raw.items():
        path, cut = os.path.join(folder, key + '.json'), STORES[key][3]
        old = len(json.load(open(path, encoding='utf-8'))['i']) if os.path.exists(path) else 2000
        if len(items) < old / 2:
            print(key, 'has only', len(items), 'products, keeping the last file')
            failed.append(key)
            continue
        rows = []
        for x in sorted(items, key=lambda x: (-sold[x['c']], x['n'])):
            n, total = deal.get(x['c'], (0, 0))
            fits = 2 <= n <= 10 and .4 * n * x['p'] < total < n * x['p']
            name = (full.get(x['c']) or x['n'] + '…') if cut and len(x['n']) >= cut else x['n']
            rows.append([x['c'], name, x['p'], size(x), f'{n} ב-{total:g}' if fits else '', x['m']])
        same = collections.Counter((r[1], r[3]) for r in rows)
        for r in rows:
            if same[r[1], r[3]] < 2 or not re.search('[א-תA-Za-z]{2}', r[5]) or r[5] == 'לא ידוע':
                r.pop()
        with open(path, 'w', encoding='utf-8') as f:
            json.dump({'at': day, 'n': STORES[key][0], 'i': rows}, f, ensure_ascii=False, separators=(',', ':'))
        print(key, day, len(rows), 'products,', sum(bool(r[4]) for r in rows), 'deals', os.path.getsize(path) // 1024, 'KB')
    if failed:
        sys.exit('not updated: ' + ', '.join(failed))


main(sys.argv[1])
