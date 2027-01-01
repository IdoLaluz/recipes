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

def report(name, L):
    compact = json.dumps([[x['n'], x['p']] for x in L], ensure_ascii=False).encode()
    print(f'  {name}: {len(L)} products, compact json {len(compact)//1024} KB, gz {len(gzip.compress(compact))//1024} KB; newest price change', max((x['t'] or '' for x in L), default=''))
    for q in ITEMS:
        w = q.split(); m = [x for x in L if x['n'] and all(k in x['n'] for k in w)]
        print(f'   [{q}] {len(m)} matches:', ' | '.join(f"{x['n']} ({x['q']} {x['u']}) {x['p']}" for x in m[:14]))

def shufersal():
    o = opener()
    for sid in (413, 71, 128, 195, 244, 13, 229, 359):
        h = get(o, f'https://prices.shufersal.co.il/FileObject/UpdateCategory?catID=2&storeId={sid}').decode('utf-8', 'replace')
        l = [html.unescape(x) for x in re.findall(r'href="(https://[^"]+PriceFull[^"]+)"', h)]
        if not l: print('  no PriceFull for', sid); continue
        print('  file', l[0].split('/')[-1].split('?')[0])
        report(f'shufersal {sid}', items(unpack(get(o, l[0]))))

def cerberus(user):
    o = opener(); b = 'https://url.publishedprices.co.il'
    tok = lambda h: re.search(r'name="csrftoken" content="([^"]+)"', h).group(1)
    h = get(o, b + '/login').decode()
    h = get(o, b + '/login/user', urllib.parse.urlencode({'username': user, 'password': '', 'csrftoken': tok(h)}).encode()).decode()
    h = get(o, b + '/file').decode()
    def ls(s):
        return json.loads(get(o, b + '/file/json/dir', urllib.parse.urlencode({'sSearch': s, 'iDisplayLength': 2000, 'iDisplayStart': 0, 'csrftoken': tok(h)}).encode()))['aaData']
    st = sorted((f['fname'] for f in ls('Stores')), key=lambda n: re.findall(r'\d{8,}', n)[-1])
    print('  stores files', st[-3:])
    x = unpack(get(o, b + '/file/d/' + st[-1]))
    for e in ET.fromstring(x).iter():
        if e.tag.lower() == 'store':
            d = {c.tag.lower(): (c.text or '').strip() for c in e}
            print('   store', d.get('storeid'), d.get('storename'), '|', d.get('city'))
    pf = [f for f in ls('PriceFull')]
    print('  PriceFull files', len(pf), [(f['fname'], f.get('time')) for f in pf[:4]])
    by = {}
    for f in sorted(pf, key=lambda f: f.get('time', '')): by[f['fname'].split('-')[-3] if f['fname'].count('-') > 2 else f['fname'].split('-')[1]] = f
    for k in list(by)[:3]:
        f = by[k]; print('  file', f['fname'], f.get('time'))
        report(f'{user} {k}', items(unpack(get(o, b + '/file/d/' + f['fname']))))

for name, fn in (('shufersal', shufersal), ('RamiLevi', lambda: cerberus('RamiLevi')), ('osherad', lambda: cerberus('osherad'))):
    print('==', name, flush=True)
    try: fn()
    except Exception: traceback.print_exc()
