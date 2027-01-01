import gzip, html, http.cookiejar, io, json, re, time, traceback, urllib.parse, urllib.request, zipfile
import xml.etree.ElementTree as ET

ITEMS = ['סלים דליס', 'גבינה לבנה', 'ביצים', 'מיקס אגוזים', 'שוקולד מריר', 'קוטג', 'פיתות כוסמין', 'נייר טואלט', 'סבון כלים', 'אבקת כביסה', 'חלב']

def opener():
    o = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    o.addheaders = [('User-Agent', 'Mozilla/5.0')]
    return o

def get(o, url, data=None):
    t = time.time()
    with o.open(url, data, timeout=60) as r:
        b = r.read()
        print('  GET', url.split('?')[0], r.status, len(b), 'bytes', round(time.time() - t, 1), 's')
        return b

def unpack(b):
    if b[:2] == b'\x1f\x8b': return gzip.decompress(b)
    if b[:2] == b'PK':
        z = zipfile.ZipFile(io.BytesIO(b)); return z.read(z.namelist()[0])
    return b

def items(xml):
    out = []
    for e in ET.fromstring(xml).iter():
        if e.tag.lower() in ('item', 'product'):
            d = {c.tag.lower(): (c.text or '').strip() for c in e}
            out.append({'c': d.get('itemcode'), 'n': d.get('itemname') or d.get('itemnm'), 'm': d.get('manufacturername') or d.get('manufacturename'), 'p': d.get('itemprice'), 'q': d.get('quantity'), 'u': d.get('unitqty'), 't': d.get('priceupdatedate') or d.get('priceupdatetime')})
    return out


import os
os.makedirs('out', exist_ok=True)

def promos(xml):
    out = {}
    for p in ET.fromstring(xml).iter():
        if p.tag.lower() != 'promotion': continue
        d = {c.tag.lower(): (c.text or '').strip() for c in p if len(c) == 0}
        codes = [e.text for e in p.iter() if e.tag.lower() == 'itemcode']
        out_d = {k: d.get(k) for k in ('promotiondescription', 'minqty', 'discountedprice', 'discountrate', 'rewardtype', 'promotionenddate', 'clubid', 'clubs', 'minpurchaseamnt', 'additionaliscoupon')}
        cl = [e.text for e in p.iter() if e.tag.lower() == 'clubid']; out_d['club'] = cl[:3]
        if len(codes) <= 400:
            for c in codes: out.setdefault(c, []).append(out_d)
    return out

def save(name, L, P):
    for x in L: x['promo'] = P.get(x['c'], [])[:4]
    json.dump(L, open(f'out/{name}.json', 'w'), ensure_ascii=False)
    print(' ', name, len(L), 'products,', sum(bool(x['promo']) for x in L), 'with a promotion', flush=True)

def shufersal():
    o = opener()
    for sid in (413, 128, 359):
        r = {}
        for cat, kind in ((2, 'PriceFull'), (4, 'PromoFull')):
            h = get(o, f'https://prices.shufersal.co.il/FileObject/UpdateCategory?catID={cat}&storeId={sid}').decode('utf-8', 'replace')
            l = [html.unescape(x) for x in re.findall(r'href="(https://[^"]+' + kind + r'[^"]+)"', h)]
            r[kind] = unpack(get(o, l[0]))
        save(f'sh-{sid}', items(r['PriceFull']), promos(r['PromoFull']))

def cerberus(user, tag, stores):
    o = opener(); b = 'https://url.publishedprices.co.il'
    tok = lambda h: re.search(r'name="csrftoken" content="([^"]+)"', h).group(1)
    h = get(o, b + '/login').decode()
    get(o, b + '/login/user', urllib.parse.urlencode({'username': user, 'password': '', 'csrftoken': tok(h)}).encode())
    h = get(o, b + '/file').decode()
    def ls(s):
        return json.loads(get(o, b + '/file/json/dir', urllib.parse.urlencode({'sSearch': s, 'iDisplayLength': 2000, 'iDisplayStart': 0, 'csrftoken': tok(h)}).encode()))['aaData']
    newest = {}
    for kind in ('PriceFull', 'PromoFull'):
        for f in sorted(ls(kind), key=lambda f: f['fname']):
            newest[kind, f['fname'].split('-')[2]] = f['fname']
    for s in stores:
        if ('PriceFull', s) not in newest: print('  no file for store', s); continue
        pr = items(unpack(get(o, b + '/file/d/' + newest['PriceFull', s])))
        pm = promos(unpack(get(o, b + '/file/d/' + newest['PromoFull', s]))) if ('PromoFull', s) in newest else {}
        save(f'{tag}-{s}', pr, pm)

for name, fn in (('shufersal', shufersal), ('RamiLevi', lambda: cerberus('RamiLevi', 'rl', ('015', '016', '027', '039', '057', '727'))), ('osherad', lambda: cerberus('osherad', 'oa', ('005', '011', '025', '030')))):
    print('==', name, flush=True)
    try: fn()
    except Exception: traceback.print_exc()
