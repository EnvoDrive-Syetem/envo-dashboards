"""UPT First 50 dashboard: reads Odoo and writes public/data/upt/*.json for the static page in public/upt/.
Runs in the "Update dashboards" GitHub workflow. Read-only on Odoo.
Needs secrets ODOO_LOGIN (user email) and ODOO_API_KEY (Odoo: Preferences > Account Security > New API Key).
If they are missing, it prints a note and exits without failing the site build."""
import json, os, sys, re, base64, collections, datetime, xmlrpc.client

URL = os.environ.get('ODOO_URL', 'https://envo-drive-system-inc1.odoo.com')
DB = os.environ.get('ODOO_DB', 'envo-drive-system-inc1')
LOGIN, KEY = os.environ.get('ODOO_LOGIN'), os.environ.get('ODOO_API_KEY')
out = sys.argv[1] if len(sys.argv) > 1 else 'public/data/upt'
FILES = ['subassemblies', 'vehicle_bom', 'plan_mix', 'parts', 'pos', 'bom_items', 'bom_lines', 'snapshot', 'vendor_prod']

def keep_previous(reason):
    # Odoo could not be read: republish the last published files so the page keeps working.
    import urllib.request
    repo = os.environ.get('GITHUB_REPOSITORY', 'EnvoDrive-Syetem/envo-dashboards')
    owner, name = repo.split('/')
    live = os.environ.get('UPT_LIVE_URL', f'https://{owner.lower()}.github.io/{name}/data/upt/')
    os.makedirs(out, exist_ok=True); kept = 0
    for f in FILES:
        try:
            data = urllib.request.urlopen(live + f + '.json', timeout=30).read()
            open(f'{out}/{f}.json', 'wb').write(data); kept += 1
        except Exception:
            pass
    print(f'UPT: {reason}. Kept {kept} previously published files.')
    sys.exit(0)

if not LOGIN or not KEY:
    keep_previous('ODOO_LOGIN / ODOO_API_KEY not set')
try:
    common = xmlrpc.client.ServerProxy(f'{URL}/xmlrpc/2/common', allow_none=True)
    uid = common.authenticate(DB, LOGIN, KEY, {})
    if not uid:
        raise RuntimeError('Odoo login failed (check ODOO_LOGIN / ODOO_API_KEY)')
    obj = xmlrpc.client.ServerProxy(f'{URL}/xmlrpc/2/object', allow_none=True)
    kw = lambda model, method, args, kwargs=None: obj.execute_kw(DB, uid, KEY, model, method, args, kwargs or {})

    KIND = {'UPT / Parts': 'Part', 'UPT / Sub-assemblies': 'Sub-assembly', 'UPT / Sections': 'Section', 'UPT / Vehicles': 'Vehicle'}
    cats = kw('product.category', 'search_read', [[['parent_id.name', '=', 'UPT']]], {'fields': ['id']})
    tm = kw('product.template', 'search_read', [[['categ_id', 'in', [c['id'] for c in cats]]]], {'fields': ['name', 'default_code', 'categ_id', 'x_vendor', 'x_drawing', 'x_drawing_latest', 'standard_price', 'x_bom_ref', 'product_variant_ids']})
    T = {t['id']: t for t in tm}
    sku = lambda t: t['default_code'] or f"T{t['id']}"
    PV = {v: t for t in tm for v in (t['product_variant_ids'] or [])}
    tids = [t['id'] for t in tm]
    D = {}
    for d in kw('product.document', 'search_read', [[['res_model', '=', 'product.template'], ['res_id', 'in', tids], ['type', '=', 'url']]], {'fields': ['res_id', 'url']}):
        D.setdefault(d['res_id'], d['url'])
    L = {}
    for s in kw('product.supplierinfo', 'search_read', [[['product_tmpl_id', 'in', tids]]], {'fields': ['product_tmpl_id', 'delay']}):
        L.setdefault(s['product_tmpl_id'][0], s['delay'])
    items = [dict(sku=sku(t), name=t['name'], kind=KIND.get(t['categ_id'][1], ''), vendor=t['x_vendor'] or '', drawing=t['x_drawing_latest'] or t['x_drawing'] or '',
                  drawing_url=D.get(t['id'], ''), lead_days=L.get(t['id']), unit_cost=round(t['standard_price'] or 0, 2), bom_codes=t['x_bom_ref'] or '') for t in tm]
    IMG = {}   # product photos (128 px) -> public/data/upt/img/<sku>.jpg|png
    for t in kw('product.template', 'search_read', [[['id', 'in', tids], ['image_128', '!=', False]]], {'fields': ['image_128']}):
        IMG[t['id']] = t['image_128']
    imgs = {}
    for it, t in zip(items, tm):
        if t['id'] in IMG:
            it['image'] = 'img/' + re.sub(r'[^A-Za-z0-9._-]', '_', it['sku']) + ('.png' if IMG[t['id']].startswith('iVBOR') else '.jpg')
            imgs[it['image']] = IMG[t['id']]
    boms = kw('mrp.bom', 'search_read', [[['product_tmpl_id', 'in', tids]]], {'fields': ['product_tmpl_id', 'product_qty']})
    B = {b['id']: b for b in boms}
    lines = kw('mrp.bom.line', 'search_read', [[['bom_id', 'in', list(B)]]], {'fields': ['bom_id', 'product_id', 'product_qty', 'sequence']})
    bl = [dict(parent=sku(T[B[l['bom_id'][0]]['product_tmpl_id'][0]]), child=sku(PV[l['product_id'][0]]), qty=l['product_qty'] / (B[l['bom_id'][0]]['product_qty'] or 1), seq=l['sequence'])
          for l in lines if l['product_id'][0] in PV]
    pids = list(PV)
    quants = kw('stock.quant', 'search_read', [[['product_id', 'in', pids], ['location_id.usage', 'in', ['internal', 'transit']], ['quantity', '!=', 0]]], {'fields': ['product_id', 'location_id', 'quantity']})
    stock = [dict(sku=sku(PV[q['product_id'][0]]), loc=q['location_id'][1], qty=q['quantity']) for q in quants]
    po = kw('purchase.order', 'search_read', [[['state', '!=', 'cancel']]], {'fields': ['name', 'partner_id', 'partner_ref', 'state', 'amount_total', 'date_order', 'date_planned', 'invoice_ids']})
    inv_ids = sorted({i for p in po for i in p['invoice_ids']})
    INV = {i['id']: i for i in (kw('account.move', 'read', [inv_ids, ['state', 'amount_total', 'amount_residual', 'move_type']]) if inv_ids else [])}
    d10 = lambda s: (s or '')[:10]
    pos = [dict(po=p['name'], vendor=p['partner_id'][1], pi_ref=p['partner_ref'] or '', state=p['state'], amount=p['amount_total'], order_date=d10(p['date_order']), expected=d10(p['date_planned']),
                paid=sum((-1 if INV[i]['move_type'] == 'in_refund' else 1) * (INV[i]['amount_total'] - INV[i]['amount_residual']) for i in p['invoice_ids'] if i in INV and INV[i]['state'] == 'posted')) for p in po]
    pl = kw('purchase.order.line', 'search_read', [[['order_id.state', 'in', ['purchase', 'done']], ['product_id', 'in', pids]]], {'fields': ['order_id', 'product_id', 'product_qty', 'qty_received', 'date_planned']})
    pol = [dict(po=l['order_id'][1], sku=sku(PV[l['product_id'][0]]), qty=l['product_qty'], received=l['qty_received'], date=d10(l['date_planned'])) for l in pl]
    mo = kw('mrp.production', 'search_read', [[['product_id', 'in', pids], ['state', '!=', 'cancel']]], {'fields': ['name', 'product_id', 'product_qty', 'qty_produced', 'state', 'date_start', 'date_finished', 'subcontractor_id', 'origin']})
    mos = [dict(mo=m['name'], sku=sku(PV[m['product_id'][0]]), qty=m['product_qty'], produced=m['qty_produced'], state=m['state'], start=d10(m['date_start']),
                due=d10(m['date_finished']), vendor=(m['subcontractor_id'] or [0, ''])[1], receipt=m['origin'] or '') for m in mo]
    raw = dict(imgs=imgs, at=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z'), items=items, bl=bl, stock=stock, pol=pol, pos=pos, mos=mos)
except Exception as e:
    keep_previous(f'Odoo read failed: {e}')
os.makedirs(out, exist_ok=True)
os.makedirs(f'{out}/img', exist_ok=True)
for path, b64 in raw['imgs'].items():
    open(f'{out}/{path}', 'wb').write(base64.b64decode(b64))

# ---- build the dashboard data sets (same rules as the Claude dashboard) ----
AT = raw['at']; FALLBACK_NEED_BY = '2027-01-29'   # "Prepared" date on the First-50 work order
I = {i['sku']: i for i in raw['items']}
kids = collections.defaultdict(list); parents = collections.defaultdict(set)
for l in raw['bl']:
    kids[l['parent']].append(l); parents[l['child']].add(l['parent'])
veh = [i for i in raw['items'] if i['kind'] == 'Vehicle']
vname = lambda s: I[s]['name'].replace('UPT ', '', 1)

def where(loc):
    if loc.startswith('MXUS'): return 'Mxus'
    if loc.startswith('Held at suppliers/'): return loc.split('/', 1)[1]
    if loc.startswith('WH/'): return 'ENVO warehouse (WH)'
    return loc
at_mxus = collections.defaultdict(float); at_sup = collections.defaultdict(float); sup_loc = collections.defaultdict(collections.Counter)
for q in raw['stock']:
    w = where(q['loc'])
    if w == 'Mxus': at_mxus[q['sku']] += q['qty']
    else: at_sup[q['sku']] += q['qty']; sup_loc[q['sku']][w] += q['qty']
on_order = collections.defaultdict(float); eta = {}; po_of = collections.defaultdict(set)
for l in raw['pol']:
    rem = l['qty'] - l['received']
    if rem > 0:
        on_order[l['sku']] += rem
        po_of[l['sku']].add(l['po'])
        if l['date'] and (l['sku'] not in eta or l['date'] < eta[l['sku']]): eta[l['sku']] = l['date']
mo_open = collections.defaultdict(float); produced = collections.defaultdict(float); planned = collections.defaultdict(float); starts = []
for m in raw['mos']:
    if m.get('vendor'): continue   # subcontracted at a vendor: same supply as its PO line (already in on_order)
    if I.get(m['sku'], {}).get('kind') == 'Vehicle':
        planned[m['sku']] += m['qty']; produced[m['sku']] += m['produced']
        if m['state'] not in ('done',) and m['start']: starts.append(m['start'])
    elif m['state'] != 'done':
        mo_open[m['sku']] += m['qty'] - m['produced']
need_by = min(starts) if starts else FALLBACK_NEED_BY

# depth for top-down netting
depth = {}
def dep(s):
    if s in depth: return depth[s]
    depth[s] = 0 if not parents[s] else 1 + max(dep(p) for p in parents[s])
    return depth[s]
for s in I: dep(s)
gross = collections.defaultdict(float)
for v in veh: gross[v['sku']] = max(0.0, planned[v['sku']] - produced[v['sku']])
avail = lambda s: at_mxus[s] + at_sup[s] + on_order[s] + mo_open[s]
net = {}
for s in sorted(I, key=lambda s: depth[s]):
    k = I[s]['kind']
    net[s] = gross[s] if k in ('Vehicle', 'Section') else max(0.0, gross[s] - avail(s))
    for l in kids[s]: gross[l['child']] += net[s] * l['qty']

# vehicle -> build items (through sections)
vb = collections.defaultdict(float)
def walk(v, s, m):
    for l in kids[s]:
        c = I[l['child']]
        if c['kind'] == 'Section': walk(v, c['sku'], m * l['qty'])
        else: vb[(v, c['sku'])] += m * l['qty']
for v in veh: walk(v['sku'], v['sku'], 1)
vbr = [dict(vehicle=vname(v), sku=s, item=I[s]['name'], qty=round(q, 4)) for (v, s), q in vb.items()]
used = collections.defaultdict(list)
for (v, s) in vb: used[s].append(vname(v))
in_veh = collections.defaultdict(float)
for (v, s), q in vb.items(): in_veh[s] += produced[v] * q

r1 = lambda x: round(x, 2)
sa = []
for s, vs in used.items():
    it = I[s]; g = gross[s]; mx = at_mxus[s]; at = at_sup[s]; ip = on_order[s] + mo_open[s]
    no = max(0.0, g - mx - at - ip); asm = in_veh[s]
    target = max(g + asm, mx + at + ip + asm + no)
    loc = sup_loc[s].most_common(1)[0][0] if sup_loc[s] else ''
    sa.append(dict(sku=s, item=it['name'], kind=it['kind'], used_in=', '.join(vs), drawing=it['drawing'], made_by=it['vendor'] or 'Mxus (assembly)',
                   target=r1(target), not_ordered=r1(no), in_production=r1(ip), at_supplier=r1(at), supplier_location=loc, at_mxus=r1(mx), assembled=r1(asm), next_eta=eta.get(s, '')))
usedp = collections.defaultdict(set)
def walkp(v, s):
    for l in kids[s]:
        c = I[l['child']]
        if c['kind'] == 'Part': usedp[c['sku']].add(vname(v))
        else: walkp(v, c['sku'])
for v in veh: walkp(v['sku'], v['sku'])
def woq(it):   # parts ordered from the work order but not in a vehicle BOM carry 'WO qty N' in x_bom_ref
    m = re.search(r'WO qty (\d+(?:\.\d+)?)', it.get('bom_codes') or '')
    return float(m.group(1)) if m else 0
pr = []
for it in raw['items']:
    if it['kind'] != 'Part': continue
    s = it['sku']; loc = sup_loc[s].most_common(1)[0][0] if sup_loc[s] else ''
    pr.append(dict(sku=s, part=it['name'], vendor=it['vendor'] or '—', drawing=it['drawing'], used_in=', '.join(sorted(usedp[s])) or ('Work order only' if woq(it) else ''),
                   need=r1(gross[s] + woq(it)), wo_qty=r1(woq(it)), at_mxus=r1(at_mxus[s]), at_supplier=r1(at_sup[s]), supplier_location=loc, on_order=r1(on_order[s]), eta=eta.get(s, ''), po=', '.join(sorted(po_of[s])),
                   lead_days=it['lead_days'] if it['lead_days'] is not None else 60, need_by=need_by))
plan = [dict(vehicle=vname(v['sku']), sku=v['sku'], planned=r1(planned[v['sku']]), built=r1(produced[v['sku']])) for v in veh]
order = ['ATV', 'Golf Cart', 'Mobile Display', 'Quadricycle', 'Dump Transporter']
plan.sort(key=lambda p: order.index(p['vehicle']) if p['vehicle'] in order else 99)
def status(p):
    if p['state'] in ('draft', 'sent', 'to approve'): return 'Draft'
    if p['state'] == 'done': return 'Locked'
    if p['amount'] and p['paid'] >= p['amount'] - 0.01: return 'Paid in full'
    return 'Deposit paid' if p['paid'] > 0 else 'Confirmed'
pos = [dict(po=p['po'], vendor=p['vendor'], pi_ref=p['pi_ref'], order_date=p['order_date'], expected=p['expected'], amount=r1(p['amount']), paid=r1(p['paid']), status=status(p)) for p in raw['pos']]
snap = [dict(refreshed_at=AT, planned_total=r1(sum(planned.values())), built_total=r1(sum(produced.values())), mo_count=len(raw['mos']), po_count=len(pos), need_by=need_by, stock_lines=len(raw['stock']))]
# vendor production: subcontracting MOs (one per PO line) -> progress per part, grouped by the Starway assembly it belongs to
MO_STATE = {'draft': 'Draft', 'confirmed': 'Planned', 'progress': 'In production', 'to_close': 'Ready to ship', 'done': 'Received at Mxus'}
def asm_of(sk):
    ps = sorted(p for p in parents[sk] if I.get(p, {}).get('kind') == 'Sub-assembly')
    return re.sub(r'\s*\(.*\)$', '', I[ps[0]]['name']) if ps else ('Work-order extras' if woq(I.get(sk, {})) else '')
vprod = [dict(mo=m['mo'], vendor=m['vendor'], sku=m['sku'], part=I.get(m['sku'], {}).get('name', m['sku']), assembly=asm_of(m['sku']),
              qty=r1(m['qty']), produced=r1(m['produced']), status=MO_STATE.get(m['state'], m['state']), start=m['start'], due=m['due'], receipt=m.get('receipt', ''))
         for m in raw['mos'] if m.get('vendor')]
meta = lambda note: [{'label': 'Source', 'value': note}, {'label': 'Read from Odoo at', 'value': AT}]
files = {'subassemblies': (sa, 'Odoo stock.quant by location, open purchase order lines, manufacturing orders, BOMs'),
         'vehicle_bom': (vbr, 'Odoo vehicle BOMs exploded through sections'),
         'plan_mix': (plan, 'Odoo manufacturing orders for UPT vehicles (not cancelled)'),
         'parts': (pr, 'Odoo BOMs (netted against stock and open POs), stock.quant, purchase order lines'),
         'pos': (pos, 'Odoo purchase orders and their posted vendor bills (paid = billed − residual)'),
         'bom_items': (raw['items'], 'Odoo product templates, documents (drawing links) and vendor lead times'),
         'bom_lines': (raw['bl'], 'Odoo BOM lines, qty per one parent'),
         'snapshot': (snap, 'Summary of this refresh'),
         'vendor_prod': (vprod, 'Odoo subcontracting manufacturing orders (vendor production per part, from confirmed POs)')}
# Drawings not final yet: hidden on the dashboard (Shayan, 1 Dec 2026). Remove a prefix once that drawing is released.
HIDE_DRAWINGS = ('EN-DW-UPT-05', 'EN-DW-UPT-06')  # Small headset, Big headset
for rows, _ in files.values():
    for r in rows:
        if str(r.get('drawing') or '').startswith(HIDE_DRAWINGS):
            r['drawing'] = ''
            if 'drawing_url' in r: r['drawing_url'] = ''
for n, (rows, note) in files.items():
    json.dump({'rows': rows, 'meta': meta(note), 'fetchedAt': AT}, open(f'{out}/{n}.json', 'w'))
print({n: len(r) for n, (r, _) in files.items()}, 'planned', snap[0]['planned_total'])
