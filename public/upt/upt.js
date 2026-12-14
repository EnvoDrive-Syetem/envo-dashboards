// UPT First 50 dashboard page logic. Data files come from scripts/upt-odoo.py (run by the Update dashboards workflow).
// Small stand-in for the Claude dashboard runtime: loads the data files the GitHub job writes and redraws on change.
window.dash = (function () {
  const BASE = '../data/upt/';
  const FILES = ['subassemblies', 'vehicle_bom', 'plan_mix', 'parts', 'pos', 'bom_items', 'bom_lines', 'snapshot', 'vendor_prod',
    'atv_summary', 'atv_by_vendor', 'casting_options', 'mould_batches', 'others_top', 'all_moulds'];
  // Cost-down snapshot files live next to the page (../upt/cd_<name>.json), not in the hourly Odoo data folder.
  const EXTRA = {atv_summary: 1, atv_by_vendor: 1, casting_options: 1, mould_batches: 1, others_top: 1, all_moulds: 1};
  const store = {}, calcs = {}, draws = {}; let cache = {};
  let pending = null;
  const schedule = () => { if (pending) return; pending = requestAnimationFrame(() => { pending = null; runAll(); }); };
  const changed = () => { cache = {}; schedule(); };
  FILES.forEach(f => {
    store[f] = {status: 'loading', data: []};
    fetch(EXTRA[f] ? '../upt/cd_' + f + '.json' : BASE + f + '.json', {cache: 'no-cache'}).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(j => { store[f] = {status: 'ok', data: j.rows || [], meta: j.meta}; changed(); })
      .catch(() => { store[f] = {status: 'error', data: [], message: 'Could not load ' + f}; changed(); });
  });
  function data(id) {
    if (store[id]) return store[id];
    const c = calcs[id]; if (!c) return {status: 'missing', data: []};
    if (cache[id]) return cache[id];
    const ins = c.inputs.map(data);
    const bad = ins.find(x => x.status !== 'ok');
    if (bad) return {status: bad.status === 'error' ? 'error' : 'loading', data: null};
    let r; try { r = {status: 'ok', data: c.fn(...ins.map(x => x.data))}; } catch (e) { console.error(id, e); r = {status: 'error', data: null, message: String(e)}; }
    return (cache[id] = r);
  }
  function runOne(name) { const f = draws[name]; if (!f) return; document.querySelectorAll('[data-draw="' + name + '"]').forEach(el => { if (el.closest('[hidden]')) return; try { f(el); } catch (e) { console.error(name, e); } }); }
  function runAll() { Object.keys(draws).forEach(runOne); }
  let rt = null; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(schedule, 150); });
  document.addEventListener('DOMContentLoaded', () => new MutationObserver(schedule).observe(document.getElementById('dash-root'), {attributes: true, attributeFilter: ['hidden'], subtree: true}));
  return {
    colors: ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--ok)'],
    data, calc: (id, c) => { calcs[id] = c; }, onData: f => f(), loader() {}, refresh() {}, params: () => ({}), setParams() {}, resetParams() {}, setLink() {},
    draw: (name, fn) => { if (fn) { draws[name] = fn; schedule(); } else runOne(name); }
  };
})();

{
window.U = (function(){
  const money = d3.format('$,.0f'), num = d3.format(',~r');
  const short$ = v => v>=1e6 ? '$'+d3.format(',.2f')(v/1e6)+'M' : v>=1e4 ? '$'+d3.format(',.1f')(v/1000)+'K' : money(v);
  const pdate = d3.utcParse('%Y-%m-%d'), fdate = d3.utcFormat('%b %-d, %Y');
  const fd = s => s ? fdate(pdate(s)) : '—';
  const stageColor = i => ['var(--cds-chart-muted)', dash.colors[2], dash.colors[1], dash.colors[0], dash.colors[3]][i];
  function tip(el){ let t=el.querySelector(':scope > .u-tip'); if(!t){t=document.createElement('div'); t.className='u-tip'; t.hidden=true; el.appendChild(t);} return {
    show(ev,lines){ t.replaceChildren(...lines.map((l,i)=>{const d=document.createElement('div'); d.textContent=l; if(i===0) d.style.fontWeight='600'; return d;})); t.hidden=false;
      const r=el.getBoundingClientRect(); let x=ev.clientX-r.left+12, y=ev.clientY-r.top+12; const w=t.offsetWidth; if(x+w>r.width) x=Math.max(0,ev.clientX-r.left-w-12); t.style.left=x+'px'; t.style.top=y+'px'; },
    hide(){ t.hidden=true; } }; }
  function msg(el,text,cls){ const p=document.createElement('p'); p.className=cls||'u-sub'; p.textContent=text; el.replaceChildren(p); }
  function rows(tb, list, cells, key){ tb.replaceChildren(...list.map(r => { const tr=document.createElement('tr'); if(key) tr.dataset.key=r[key];
    cells(r).forEach(c => { const td=tr.insertCell(); if (c && c.img !== undefined) { const src = U.imgSrc(c.img); if (src) { const im = document.createElement('img'); im.className = 'u-thumb'; im.loading = 'lazy'; im.alt = ''; im.src = src; im.onerror = () => im.remove(); td.appendChild(im); } td.appendChild(document.createTextNode(c.text)); td.className = 'u-imgcell'; } else if (c && c.pill) { const s=document.createElement('span'); s.className='u-pill u-st-'+String(c.pill).replace(/ /g,'-'); s.textContent=c.pill; td.appendChild(s); } else if (c && c.sku) { const b=document.createElement('button'); b.className='u-link'; b.textContent=c.sku; b.title='Show where this part is used in the BOM'; b.addEventListener('click', () => U.openBom(c.sku)); td.appendChild(b); } else if (c && c.n !== undefined) { td.textContent=c.n; td.className='n'; } else { td.textContent = c==null ? '' : c; if (/^[A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(td.textContent)) td.className = 'u-date'; } });
    return tr; })); }
  function hbar(el, rows, opt){ 
    const W = el.clientWidth || 600, bh = opt.bh || 18, gap = 6;
    const svg = d3.select(el).selectAll('svg').data([0]).join('svg').attr('role','img').attr('aria-label', opt.aria);
    const lab = svg.selectAll('text.tmp').data(rows).join('text').attr('class','tmp').text(opt.label);
    const lw = Math.min(W*0.45, d3.max(lab.nodes(), n => n.getComputedTextLength()) || 80) + 10; lab.remove();
    const m = {l: lw, r: opt.mr || 48, t: 2, b: 4}, H = m.t + rows.length*(bh+gap) + m.b;
    svg.attr('viewBox', `0 0 ${W} ${H}`).attr('height', H);
    const x = d3.scaleLinear().domain([0, opt.max(rows) || 1]).range([m.l, W - m.r]);
    const tp = tip(el);
    const g = svg.selectAll('g.r').data(rows, opt.key).join(e => { const r = e.append('g').attr('class','r'); r.append('text').attr('class','nm'); r.append('text').attr('class','vl'); r.append('g').attr('class','segs'); return r; })
      .attr('transform', (r,i) => `translate(0,${m.t + i*(bh+gap)})`);
    g.select('text.nm').attr('x', m.l-8).attr('y', bh/2).attr('dy','0.35em').attr('text-anchor','end').text(opt.label)
      .each(function(){ let t = this.textContent; while (this.getComputedTextLength() > lw - 12 && t.length > 4) { t = t.slice(0, -2); this.textContent = t.trimEnd() + '…'; } });
    g.each(function(r){ let acc=0; const segs = opt.segs(r).map(s => { const o={...s, x0: acc, y: s.y||0, h: s.h||bh}; if(!s.overlay) acc+=s.v; else o.x0=0; return o; });
      d3.select(this).select('g.segs').selectAll('rect').data(segs).join('rect').attr('x', s => x(s.x0)).attr('y', s => s.y).attr('height', s => s.h)
        .attr('width', s => Math.max(0, x(s.x0+s.v)-x(s.x0) - (s.overlay?0:1))).style('fill', s => s.color)
        .on('pointermove', (ev, s) => tp.show(ev, opt.tip(r, s))).on('pointerleave', () => tp.hide());
      d3.select(this).select('text.vl').attr('x', x(opt.endv ? opt.endv(r) : acc) + 6).attr('y', bh/2).attr('dy','0.35em').text(opt.end(r)); });
    g.classed('is-click', !!opt.click).classed('is-dim', r => opt.dim ? opt.dim(r) : false).on('click', opt.click ? (ev, r) => opt.click(r) : null);
  }
  return {money, num, short$, fd, pdate, stageColor, tip, msg, rows, hbar, state:{status:'short', vendor:'', vehicle:'ATV'}};
})();
U.imgSrc = sku => {
  // Claude version: 'images' data set holds data URIs. GitHub version: bom_items rows carry an image path under ../data/upt/.
  const im = dash.data('images');
  if (im && im.status === 'ok' && im.data) { if (U._imgData !== im.data) { U._imgData = im.data; U._imgMap = new Map(im.data.map(r => [r.sku, r.src])); } return U._imgMap.get(sku) || ''; }
  const bi = dash.data('bom_items');
  if (bi && bi.status === 'ok' && bi.data) { if (U._biData !== bi.data) { U._biData = bi.data; U._biMap = new Map(bi.data.filter(r => r.image).map(r => [r.sku, '../data/upt/' + r.image])); } return U._biMap.get(sku) || ''; }
  return '';
};
document.querySelectorAll('#where-legend i[data-stage]').forEach(i => { i.style.background = U.stageColor(+i.dataset.stage); });
document.querySelectorAll('i[data-spend]').forEach(i => { i.style.background = +i.dataset.spend===0 ? 'var(--cds-chart-muted)' : dash.colors[0]; });
document.querySelectorAll('i[data-plan]').forEach(i => { i.style.background = +i.dataset.plan===0 ? 'var(--cds-chart-muted)' : dash.colors[0]; });
(function(){
  const tiles = () => document.querySelectorAll('.u-tile[data-panel]');
  const panels = () => document.querySelectorAll('.u-panel');
  let lastTile = null;
  function open(tile){
    const byId = typeof tile === 'string'; const id = byId ? tile : tile && tile.getAttribute('aria-expanded') !== 'true' ? tile.dataset.panel : null; if (byId) tile = null;
    panels().forEach(p => { p.hidden = p.id !== id; });
    tiles().forEach(t => t.setAttribute('aria-expanded', t === tile && id ? 'true' : 'false'));
    document.querySelectorAll('.u-scrim').forEach(x => { x.hidden = !id; });
    document.body.classList.toggle('u-locked', !!id);
    if (id && tile && tile.dataset.status !== undefined) { U.state.status = tile.dataset.status; document.querySelectorAll('#stsel').forEach(s => { s.value = U.state.status; }); dash.draw('shorttable'); dash.draw('shortcount'); }
    if (id) { const p = document.getElementById(id); if (p) { p.scrollTop = 0; const c = p.querySelector('.u-close'); if (c) c.focus({preventScroll: true}); } }
    else if (lastTile) lastTile.focus({preventScroll: true});
    if (tile && id) lastTile = tile;
  }
  tiles().forEach(t => t.addEventListener('click', () => open(t)));
  U.openPanel = id => open(id);
  const VIEWS = {'tab-overview': ['kpis', 'hint', 'vendors', 'plan', 'where', 'defs'], 'tab-bom': ['p-bom'], 'tab-inventory': ['p-held'], 'tab-vprod': ['p-vprod'], 'tab-cost': ['p-cost']};
  function showTab(id, push) {
    if (!VIEWS[id]) id = 'tab-overview';
    if (document.querySelector('.u-panel:not([hidden])')) open(null);
    Object.keys(VIEWS).forEach(k => VIEWS[k].forEach(x => { const el = document.getElementById(x); if (el) el.hidden = k !== id; }));
    document.querySelectorAll('.u-tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === id ? 'true' : 'false'));
    if (push) { history.replaceState(null, '', id === 'tab-overview' ? location.pathname + location.search : '#' + id.slice(4)); window.scrollTo({top: 0}); }
  }
  U.showTab = showTab;
  document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab, true)));
  window.addEventListener('hashchange', () => showTab('tab-' + (location.hash.slice(1) || 'overview'), false));
  showTab('tab-' + (location.hash.slice(1) || 'overview'), false);
  U.state.bomveh = 'UPT-ATV'; U.state.bomq = ''; U.state.bomvend = ''; U.state.bomOpen = new Set(); U.state.bomAll = false;
  const redrawBom = () => { dash.draw('bomtree'); dash.draw('bomcount'); };
  U.openBom = (sku) => {
    U.state.bomq = sku; U.state.bomveh = '';
    document.querySelectorAll('#bomq').forEach(i => { i.value = sku; });
    document.querySelectorAll('#bomveh').forEach(s => { s.value = ''; });
    if (document.querySelector('.u-panel:not([hidden])')) open(null);
    showTab('tab-bom', true);
    redrawBom();
  };
  document.querySelectorAll('#bomveh').forEach(s => { s.value = U.state.bomveh; s.addEventListener('change', () => { U.state.bomveh = s.value; U.state.bomOpen = new Set(); U.state.bomAll = false; redrawBom(); }); });
  document.querySelectorAll('#bomvend').forEach(s => s.addEventListener('change', () => { U.state.bomvend = s.value; redrawBom(); }));
  let qt = null;
  document.querySelectorAll('#bomq').forEach(i => i.addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { U.state.bomq = i.value.trim(); redrawBom(); }, 200); }));
  document.querySelectorAll('#bomexp').forEach(b => b.addEventListener('click', () => { U.state.bomAll = true; U.state.bomOpen = new Set(); redrawBom(); }));
  document.querySelectorAll('#bomcol').forEach(b => b.addEventListener('click', () => { U.state.bomAll = false; U.state.bomOpen = new Set(); redrawBom(); }));
  document.querySelectorAll('[data-close], .u-scrim').forEach(b => b.addEventListener('click', () => open(null)));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.querySelector('.u-panel:not([hidden])')) open(null); });
  document.querySelectorAll('#stsel').forEach(s => { s.value = U.state.status; s.addEventListener('change', () => { U.state.status = s.value; dash.draw('shorttable'); dash.draw('shortcount'); }); });
  document.querySelectorAll('#vehsel').forEach(s => { s.value = U.state.vehicle; s.addEventListener('change', () => { U.state.vehicle = s.value; dash.draw('wherechart'); }); });
  document.querySelectorAll('#allparts').forEach(b => b.addEventListener('click', () => U.openParts(U.state.vehicle || 'ATV', '')));
  let was = [];
  window.addEventListener('beforeprint', () => { was = Array.from(panels()).map(p => p.hidden); panels().forEach(p => { p.hidden = false; }); });
  window.addEventListener('afterprint', () => { panels().forEach((p,i) => { if (was.length) p.hidden = was[i]; }); });
})();
}

{
const n0 = v => +v || 0;
dash.calc('build_plan', {
  title: 'Buildable vehicles by type',
  description: 'Gives stock at Mxus (at Mxus + in vehicles) to each vehicle type in plan order, up to its planned number; a vehicle counts only if all its sub-assemblies are there.',
  inputs: ['plan_mix', 'vehicle_bom', 'subassemblies'],
  fn: (plan_mix, vehicle_bom, subassemblies) => {
    const left = new Map(subassemblies.map(s => [s.sku, n0(s.at_mxus) + n0(s.assembled)]));
    const name = new Map(subassemblies.map(s => [s.sku, s.item]));
    return plan_mix.map(p => {
      const its = vehicle_bom.filter(b => b.vehicle === p.vehicle);
      let lim = null, n = n0(p.planned);
      its.forEach(b => { const can = Math.floor((left.get(b.sku) || 0) / n0(b.qty)); if (can < n) { n = Math.max(0, can); lim = b.sku; } });
      its.forEach(b => left.set(b.sku, (left.get(b.sku) || 0) - n * n0(b.qty)));
      return {vehicle: p.vehicle, planned: n0(p.planned), buildable: n, missing: n0(p.planned) - n, limited_by: n < n0(p.planned) && lim ? name.get(lim) : '—'};
    });
  }
});
dash.calc('sa_gaps', {
  title: 'Sub-assemblies not yet at Mxus',
  description: 'Sub-assemblies where at Mxus + in vehicles is below the quantity the plan needs.',
  inputs: ['subassemblies'],
  fn: (subassemblies) => subassemblies.filter(s => n0(s.at_mxus) + n0(s.assembled) < n0(s.target))
    .map(s => ({sku: s.sku, item: s.item, drawing: s.drawing || '', target: n0(s.target), at_mxus: n0(s.at_mxus), at_supplier: n0(s.at_supplier), in_production: n0(s.in_production), not_ordered: n0(s.not_ordered), next_eta: s.next_eta || ''}))
    .sort((a,b) => b.not_ordered - a.not_ordered || (a.at_mxus/a.target) - (b.at_mxus/b.target))
});
dash.calc('shortlist', {
  title: 'Parts shortage list',
  description: 'Short = need − at Mxus − at supplier − on order. Order by = need-by date − lead time. Late if past; order this week if within 7 days.',
  inputs: ['parts'],
  fn: (parts) => {
    const today = new Date(); today.setUTCHours(0,0,0,0);
    return parts.map(p => {
      const need = n0(p.need), mx = n0(p.at_mxus), at = n0(p.at_supplier), oo = n0(p.on_order), lead = n0(p.lead_days);
      const short = Math.max(0, Math.round((need - mx - at - oo) * 10) / 10);
      const ob = new Date(new Date(p.need_by + 'T00:00:00Z').getTime() - lead * 864e5);
      const days = Math.round((ob - today) / 864e5);
      const status = short <= 0 ? 'Covered' : days < 0 ? 'Late' : days <= 7 ? 'Order now' : 'Short';
      return {sku: p.sku, part: p.part, vendor: p.vendor, drawing: p.drawing || '', used_in: p.used_in, need, at_mxus: mx, at_supplier: at, on_order: oo, short, order_by: ob.toISOString().slice(0,10), status};
    }).sort((a,b) => (a.short>0?0:1) - (b.short>0?0:1) || a.order_by.localeCompare(b.order_by) || b.short - a.short);
  }
});
dash.calc('supplier_stock', {
  title: 'Our stock held at suppliers',
  description: 'Sub-assemblies and parts we own that are stored at a supplier, by supplier.',
  inputs: ['subassemblies', 'parts'],
  fn: (subassemblies, parts) => [
    ...subassemblies.filter(s => n0(s.at_supplier) > 0).map(s => ({id: s.sku, location: s.supplier_location, item: s.item, kind: 'Sub-assembly', qty: n0(s.at_supplier)})),
    ...parts.filter(p => n0(p.at_supplier) > 0).map(p => ({id: p.sku, location: p.supplier_location, item: p.part, kind: 'Part', qty: n0(p.at_supplier)}))
  ].sort((a,b) => a.location.localeCompare(b.location) || a.kind.localeCompare(b.kind) || b.qty - a.qty)
});
dash.calc('arrivals', {
  title: 'Arrivals at Mxus',
  description: 'Sub-assemblies with an expected arrival date: quantity in production plus held at supplier.',
  inputs: ['subassemblies'],
  fn: (subassemblies) => subassemblies.filter(s => s.next_eta).map(s => ({sku: s.sku, item: s.item, next_eta: s.next_eta, coming: n0(s.in_production) + n0(s.at_supplier), from: s.supplier_location || s.made_by})).sort((a,b) => a.next_eta.localeCompare(b.next_eta))
});
dash.calc('vendor_spend', {
  title: 'PO value by vendor',
  description: 'Sum of PO amount (committed) and amount paid, per vendor.',
  inputs: ['pos'],
  fn: (pos) => Array.from(d3.rollup(pos, v => ({committed: d3.sum(v, d => n0(d.amount)), paid: d3.sum(v, d => n0(d.paid))}), d => d.vendor), ([vendor, s]) => ({vendor, ...s})).sort((a,b) => b.committed - a.committed)
});
dash.calc('kpis', {
  title: 'Headline figures',
  description: 'Totals of the build plan, shortage list, supplier stock, POs and arrivals.',
  inputs: ['build_plan', 'shortlist', 'supplier_stock', 'pos', 'arrivals'],
  fn: (build_plan, shortlist, supplier_stock, pos, arrivals) => {
    const committed = d3.sum(pos, p => n0(p.amount)), paid = d3.sum(pos, p => n0(p.paid));
    return [{
      kit_complete: d3.sum(build_plan, b => b.buildable),
      kit_mix: build_plan.filter(b => b.buildable > 0).map(b => `${b.buildable} ${b.vehicle}`).join(', ') || 'none yet',
      parts_short: shortlist.filter(r => r.short > 0).length,
      order_now: shortlist.filter(r => r.status === 'Order now' || r.status === 'Late').length,
      late: shortlist.filter(r => r.status === 'Late').length,
      held_lines: supplier_stock.length,
      held_locations: Array.from(new Set(supplier_stock.map(s => s.location))).join(', ') || '—',
      committed, paid_pct: committed ? Math.round(paid / committed * 100) + '%' : '0%',
      next_eta: arrivals.length ? arrivals[0].next_eta : '', next_eta_item: arrivals.length ? arrivals[0].item : ''
    }];
  }
});
}

{
const n0 = v => +v || 0;
const K = () => { const k = dash.data('kpis'); return k.status === 'ok' && k.data && k.data[0] ? k.data[0] : null; };
const txt = (name, f) => dash.draw(name, el => { const k = K(); el.textContent = k ? f(k) : '—'; el.classList.toggle('dash-skeleton', !k && dash.data('kpis').status === 'loading'); });
txt('kit', k => k.kit_complete); txt('t_kit', k => k.kit_complete); txt('kitmix', k => k.kit_mix); txt('t_kitmix', k => k.kit_mix);
txt('short', k => k.parts_short); txt('t_short', k => k.parts_short);
txt('ordnow', k => k.order_now); txt('t_now', k => k.order_now);
dash.draw('t_nowtone', el => { const k = K(); el.classList.toggle('is-bad', !!(k && k.late > 0)); el.classList.toggle('is-warn', !!(k && !k.late && k.order_now > 0)); }); txt('t_late', k => k.late);
txt('t_held', k => k.held_lines); txt('t_heldloc', k => k.held_locations);
txt('t_comm', k => U.short$(k.committed)); txt('t_paid', k => k.paid_pct);
txt('t_eta', k => U.fd(k.next_eta)); txt('t_etai', k => k.next_eta_item);

const table = (name, src, key, cells, filter) => dash.draw(name, tb => {
  const d = dash.data(src);
  if (d.status !== 'ok' || !d.data) { tb.replaceChildren(); if (d.status === 'error') { const td = tb.insertRow().insertCell(); td.colSpan = 10; td.className = 'u-err'; td.textContent = 'Data failed to load.'; } return; }
  const list = filter ? d.data.filter(filter) : d.data;
  if (!list.length) { tb.replaceChildren(); const td = tb.insertRow().insertCell(); td.colSpan = 12; td.className = 'u-sub'; td.textContent = 'Nothing here yet.'; return; }
  U.rows(tb, list, cells, key);
});
const snapRow = () => { const d = dash.data('snapshot'); return d.status === 'ok' && d.data && d.data[0] ? d.data[0] : null; };
dash.draw('refreshed', el => { const s = snapRow(); el.textContent = s ? new Date(s.refreshed_at).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) : '—'; });
['plantot', 't_plantot'].forEach(n => dash.draw(n, el => { const s = snapRow(); el.textContent = s ? U.num(s.planned_total) : '—'; }));
dash.draw('noplan', el => { const s = snapRow(); el.textContent = s && !(+s.planned_total > 0) ? 'No vehicle plan in Odoo yet. Add manufacturing orders for the UPT vehicles and the needs, shortages and buildable counts will fill in.' : ''; });
table('buildtable', 'build_plan', 'vehicle', r => [r.vehicle, {n: r.planned}, {n: r.buildable}, {n: r.missing}, r.limited_by]);
table('gaptable', 'sa_gaps', 'sku', r => [r.item, r.drawing || '', {n: U.num(r.target)}, {n: U.num(r.at_mxus)}, {n: U.num(r.at_supplier)}, {n: U.num(r.in_production)}, {n: U.num(r.not_ordered)}, U.fd(r.next_eta)]);
const shortFilter = r => (!U.state.vendor || r.vendor === U.state.vendor) && (U.state.status === '' || (U.state.status === 'short' ? r.short > 0 : (r.status === 'Order now' || r.status === 'Late')));
table('shorttable', 'shortlist', 'sku', r => [{pill: r.status}, r.part, r.vendor, {n: U.num(r.need)}, {n: U.num(r.at_mxus)}, {n: U.num(r.at_supplier)}, {n: U.num(r.on_order)}, {n: U.num(r.short)}, U.fd(r.order_by), r.drawing || '', {sku: r.sku}], shortFilter);
dash.draw('shortcount', el => { const d = dash.data('shortlist'); const n = d.status === 'ok' && d.data ? d.data.filter(shortFilter).length : null; el.textContent = n === null ? '—' : `${n} part${n === 1 ? '' : 's'} shown`; });
dash.draw('vensel', sel => {
  const s = dash.data('parts'); const vs = s.status === 'ok' ? Array.from(new Set(s.data.map(r => r.vendor))).sort() : [];
  sel.replaceChildren(new Option('All vendors', ''), ...vs.map(x => new Option(x)));
  sel.value = U.state.vendor; sel.onchange = () => { U.state.vendor = sel.value; dash.draw('shorttable'); dash.draw('shortcount'); };
});
table('heldtable', 'supplier_stock', 'id', r => [r.location, r.item, r.kind, {n: U.num(r.qty)}]);
table('potable', 'pos', 'po', r => [r.po, r.vendor, r.pi_ref, {pill: r.status}, {n: U.money(n0(r.amount))}, {n: U.money(n0(r.paid))}, U.fd(r.expected)]);
table('etatable', 'arrivals', 'sku', r => [U.fd(r.next_eta), r.item, {n: U.num(r.coming)}, r.from]);
// ---- vendor production (subcontracting MOs) ----
const VPORDER = ['Planned', 'In production', 'Ready to ship', 'Received at Mxus'];
dash.calc('vprod_sum', {title: 'Vendor production by assembly', inputs: ['vendor_prod'], fn: (v) => {
  const g = new Map();
  (v || []).forEach(r => { const k = r.vendor + '|' + (r.assembly || 'Other'); const x = g.get(k) || {key: k, vendor: r.vendor, assembly: r.assembly || 'Other', orders: 0, qty: 0, produced: 0, due: '', st: new Set()};
    x.orders++; x.qty += +r.qty || 0; x.produced += +r.produced || 0; if (r.due && r.due > x.due) x.due = r.due; x.st.add(r.status); g.set(k, x); });
  return Array.from(g.values()).map(x => { const sts = Array.from(x.st).sort((a, b) => VPORDER.indexOf(a) - VPORDER.indexOf(b));
    return {key: x.key, vendor: x.vendor, assembly: x.assembly, orders: x.orders, qty: x.qty, produced: x.produced, pct: x.qty ? x.produced / x.qty : 0, status: sts.length === 1 ? sts[0] : sts[0] + ' +', due: x.due}; })
    .sort((a, b) => a.vendor.localeCompare(b.vendor) || a.assembly.localeCompare(b.assembly));
}});
const pct = p => Math.round((p || 0) * 100) + '%';
table('vprodsum', 'vprod_sum', 'key', r => [r.assembly, r.vendor, {n: r.orders}, {n: U.num(r.qty)}, {n: U.num(r.produced)}, {n: pct(r.pct)}, {pill: r.status}, U.fd(r.due)]);
U.state.vpven = ''; U.state.vpasm = ''; U.state.vpq = '';
const vpFilter = r => (!U.state.vpven || r.vendor === U.state.vpven) && (!U.state.vpasm || (r.assembly || 'Other') === U.state.vpasm) && (!U.state.vpq || [r.part, r.sku, r.mo].join(' ').toLowerCase().includes(U.state.vpq));
table('vprodtable', 'vendor_prod', 'mo', r => [{img: r.sku, text: r.part}, {sku: r.sku}, r.assembly, r.vendor, r.mo, {n: U.num(r.qty)}, {n: U.num(r.produced)}, {pill: r.status}, U.fd(r.start), U.fd(r.due)], vpFilter);
const vpRedraw = () => { dash.draw('vprodtable'); dash.draw('vprodcount'); };
dash.draw('vprodcount', el => { vpFill(); const d = dash.data('vendor_prod'); if (d.status !== 'ok') { el.textContent = '—'; return; } const n = d.data.filter(vpFilter).length; el.textContent = d.data.length ? `${n} of ${d.data.length} manufacturing orders shown` : 'No vendor manufacturing orders yet. They appear when a PO for a subcontracted part is confirmed.'; });
const vpFill = () => { const d = dash.data('vendor_prod'); if (d.status !== 'ok') return;
  ['vpven', 'vpasm'].forEach(id => document.querySelectorAll('#' + id).forEach(sel => { if (sel.dataset.filled) return; const vals = Array.from(new Set(d.data.map(r => id === 'vpven' ? r.vendor : (r.assembly || 'Other')))).sort();
    vals.forEach(v => sel.appendChild(new Option(v, v))); sel.dataset.filled = '1'; sel.addEventListener('change', () => { U.state[id] = sel.value; vpRedraw(); }); })); };
document.querySelectorAll('#vpq').forEach(i => i.addEventListener('input', () => { U.state.vpq = i.value.trim().toLowerCase(); vpRedraw(); }));
dash.draw('t_vprod', el => { const d = dash.data('vendor_prod'); if (d.status !== 'ok' || !d.data.length) { el.textContent = d.status === 'ok' ? '0' : '—'; return; }
  const q = d.data.reduce((a, r) => a + (+r.qty || 0), 0), p = d.data.reduce((a, r) => a + (+r.produced || 0), 0); el.textContent = pct(q ? p / q : 0); });
dash.draw('t_vprodn', el => { const d = dash.data('vendor_prod'); if (d.status !== 'ok') { el.textContent = '—'; return; }
  const due = d.data.map(r => r.due).filter(Boolean).sort().pop(); el.textContent = d.data.length ? `${d.data.length} orders at ${new Set(d.data.map(r => r.vendor)).size} vendor${new Set(d.data.map(r => r.vendor)).size === 1 ? '' : 's'}${due ? ' · due ' + U.fd(due) : ''}` : 'no vendor orders yet'; });

dash.draw('planchart', el => {
  const d = dash.data('build_plan');
  if (d.status !== 'ok' || !d.data) { if (d.status === 'error') U.msg(el, 'Build plan failed to load.', 'u-err'); else el.replaceChildren(); return; }
  U.hbar(el, d.data, {aria: 'Planned vehicles and vehicles buildable now, by vehicle type', key: r => r.vehicle, label: r => r.vehicle, bh: 22,
    max: rows => d3.max(rows, r => r.planned),
    segs: r => [{v: r.planned, color: 'var(--cds-chart-muted)', name: 'Planned', overlay: true}, {v: r.buildable, color: dash.colors[0], name: 'Buildable now', overlay: true, y: 5, h: 12}],
    endv: r => r.planned, end: r => `${r.buildable} of ${r.planned}`,
    tip: (r) => [r.vehicle, `Planned ${r.planned}`, `Buildable now ${r.buildable}`, r.limited_by !== '—' ? `Limited by ${r.limited_by}` : 'Fully covered']});
});
// Part readiness per sub-assembly, for one vehicle type. Basis = planned vehicles of that type, or a batch of 50 until there is a plan.
U.BATCH = 50; U.EXTRAS = 'Work-order extras';
// Sets ordered per sub-assembly on the First 50 work order. When a part is shared by sub-assemblies (e.g. Column T Bracket in Steering Column and Seat Column),
// the parts on order are given first to each sub-assembly up to its work-order sets, so one sub-assembly ordered short does not make the other look short.
U.WO_SETS = {'SA-1.1-ATV': 56, 'SA-2.1-ATVMDDT': 50, 'SA-2.2-ATV': 50, 'SA-3.1-ATV': 200, 'SA-5.1-ATV': 50, 'SA-5.2': 50, 'SA-5.3-ATV': 50, 'SA-7.1-ATV': 20, 'SA-8.1-ATV': 50, 'SA-8.2-ATV': 50, 'SA-8.3-ATV': 100, 'SA-8.4-ATV': 50, 'SA-8.5': 50};
U.PSTAGES = [['not_ordered', 'Not ordered', 0], ['ordered', 'On PO, not started', 1], ['in_prod', 'In production at vendor', 2], ['at_vendor', 'Made / held at vendor', 3], ['at_mxus', 'At Mxus', 4]];
dash.calc('part_ready', {
  title: 'Part readiness by sub-assembly',
  description: 'For each vehicle type: every part in each sub-assembly, the quantity needed for the plan (or a batch of 50 until there is a plan), and how much of it is at Mxus, made or held at a vendor, in production at a vendor, on a PO not started, or not ordered. Vendor progress comes from the subcontracting manufacturing orders.',
  inputs: ['bom_items', 'bom_lines', 'parts', 'subassemblies', 'vendor_prod', 'plan_mix'],
  fn: (bom_items, bom_lines, parts, subassemblies, vendor_prod, plan_mix) => {
    const I = new Map(bom_items.map(i => [i.sku, i])), P = new Map(parts.map(p => [p.sku, p])), S = new Map(subassemblies.map(s => [s.sku, s]));
    const kids = new Map(); bom_lines.forEach(l => { if (!kids.has(l.parent)) kids.set(l.parent, []); kids.get(l.parent).push(l); });
    const plan = new Map(plan_mix.map(p => [p.sku, n0(p.planned)]));
    const MO = new Map(); vendor_prod.forEach(m => { if (m.status === 'Received at Mxus') return; const o = MO.get(m.sku) || {qty: 0, produced: 0, started: 0, list: []}; o.qty += n0(m.qty); o.produced += n0(m.produced); if (m.status !== 'Planned' && m.status !== 'Draft') o.started += n0(m.qty) - n0(m.produced); o.list.push(m); MO.set(m.sku, o); });
    const SECN = s => ({1: 'Chassis', 2: 'Suspension', 3: 'Drivetrain', 4: 'Wheels & Tires', 5: 'Drive Control', 6: 'Steering Control & Brakes', 7: 'Seating', 8: 'Lower Body Parts', 9: 'Upper Body Parts', 10: 'Accessories'})[parseInt(String(s).replace(/^SA-/, ''), 10)] || '';
    const bn = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    const allocate = (sku, need) => {
      const p = P.get(sku) || {}, m = MO.get(sku) || {qty: 0, produced: 0, started: 0, list: []};
      const oo = n0(p.on_order), made = Math.min(m.produced, oo), inprod = Math.min(Math.max(0, m.started), oo - made);
      const sup = [['at_mxus', n0(p.at_mxus)], ['at_vendor', n0(p.at_supplier) + made], ['in_prod', inprod], ['ordered', Math.max(0, oo - made - inprod)]];
      let left = need; const a = {need, supply: sup.reduce((x, s) => x + s[1], 0)};
      sup.forEach(([k, q]) => { const t = Math.min(left, q); a[k] = t; left -= t; }); a.not_ordered = left;
      return {a, p, m};
    };
    const finish = (r, a, p, m) => {
      r.status = a.not_ordered > 1e-9 ? 'Not ordered' : a.ordered > 1e-9 ? 'On PO' : a.in_prod > 1e-9 ? 'In production' : a.at_vendor > 1e-9 ? 'At vendor' : 'At Mxus';
      r.po = p.po || ''; r.eta = p.eta || '';
      const ms = m.list; r.mo = ms.map(x => x.mo).join(', '); r.mo_status = Array.from(new Set(ms.map(x => x.status))).join(', ');
      r.mo_qty = m.qty; r.produced = m.produced; r.due = ms.map(x => x.due).filter(Boolean).sort()[0] || r.eta;
      return r;
    };
    const out = [];
    bom_items.filter(i => i.kind === 'Vehicle').forEach(v => {
      const veh = String(v.name).replace(/^UPT /, ''), planned = plan.get(v.sku) || 0, N = planned > 0 ? planned : U.BATCH;
      const lines = new Map(); // group|sku -> {group, sku, per}
      const total = new Map(); // sku -> need for this vehicle
      const walk = (sku, mult, group, sec, sa) => (kids.get(sku) || []).forEach(l => {
        const it = I.get(l.child); if (!it) return; const q = mult * n0(l.qty);
        if (it.kind === 'Section') return walk(it.sku, q, '', bn(it.name), '');
        if (it.kind === 'Sub-assembly') { const s = S.get(it.sku); const have = s ? n0(s.at_mxus) + n0(s.assembled) + n0(s.at_supplier) + n0(s.in_production) : 0;
          const left = Math.max(0, q * N - have) / N; return walk(it.sku, left, group || bn(it.name), sec || SECN(it.sku), sa || it.sku); }
        if (it.kind !== 'Part') return;
        const g = group || (sec ? 'Loose parts in ' + sec : 'Loose parts'); const k = g + '|' + it.sku;
        const o = lines.get(k) || {group: g, sku: it.sku, per: 0, sec, sa}; o.per += q; lines.set(k, o);
        total.set(it.sku, (total.get(it.sku) || 0) + q * N);
      });
      walk(v.sku, 1, '', '');
      const alloc = new Map();
      total.forEach((need, sku) => alloc.set(sku, allocate(sku, need)));
      // Split each shared part's covered quantity over its sub-assemblies: first up to each one's work-order sets, then the rest.
      const bySku = new Map(); lines.forEach(o => { if (!bySku.has(o.sku)) bySku.set(o.sku, []); bySku.get(o.sku).push(o); });
      bySku.forEach((ls, sku) => {
        const a = alloc.get(sku).a; let left = a.need - a.not_ordered;
        ls.forEach(o => { const ws = U.WO_SETS[o.sa]; const quota = Math.min(o.per * N, ws != null ? o.per * ws : o.per * N); o.cov = Math.min(quota, left); left -= o.cov; });
        ls.forEach(o => { const t = Math.min(o.per * N - o.cov, left); o.cov += t; left -= t; });
      });
      lines.forEach(o => {
        const {a, p, m} = alloc.get(o.sku), it = I.get(o.sku) || {}, covT = a.need - a.not_ordered, f = covT > 1e-9 ? o.cov / covT : 0;
        const r = {vehicle: veh, unit: 'vehicles', basis: N, planned, group: o.group, section: o.sec || '', sku: o.sku, part: it.name || p.part || o.sku, vendor: it.vendor || p.vendor || '', drawing: it.drawing || '', per: o.per, need: o.per * N};
        U.PSTAGES.forEach(([k]) => { r[k] = k === 'not_ordered' ? Math.max(0, o.per * N - o.cov) : a[k] * f; });
        r.covers = o.per > 0 ? Math.floor(a.supply / (a.need / N) + 1e-9) : 0;
        out.push(finish(r, a, p, m));
      });
    });
    // Parts ordered from the work order that are in no vehicle BOM (Odoo x_bom_ref 'WO qty N'): need = work-order quantity.
    parts.filter(p => n0(p.wo_qty) > 0).forEach(p0 => {
      const N = n0(p0.wo_qty), {a, p, m} = allocate(p0.sku, N), it = I.get(p0.sku) || {};
      const r = {vehicle: U.EXTRAS, unit: 'sets', basis: N, planned: 0, group: it.name || p0.part, section: U.EXTRAS, sku: p0.sku, part: it.name || p0.part, vendor: it.vendor || p0.vendor || '', drawing: it.drawing || '', per: 1, need: N};
      U.PSTAGES.forEach(([k]) => { r[k] = a[k]; }); r.covers = Math.floor(a.supply + 1e-9);
      out.push(finish(r, a, p, m));
    });
    return out;
  }
});
dash.calc('sa_ready', {
  title: 'Sub-assembly readiness (parts)',
  description: 'Per vehicle type and sub-assembly: share of the parts needed that are at each stage (each part weighted equally), parts ordered and the number of vehicles the parts on hand or ordered cover.',
  inputs: ['part_ready'],
  fn: (part_ready) => {
    const G = new Map();
    part_ready.forEach(r => { const k = r.vehicle + '|' + r.group; const g = G.get(k) || {vehicle: r.vehicle, unit: r.unit, group: r.group, basis: r.basis, planned: r.planned, parts: 0, ordered_parts: 0, covers: Infinity}; U.PSTAGES.forEach(([s]) => { g[s] = (g[s] || 0) + (r.need ? r[s] / r.need : 0); });
      g.parts++; if (r.not_ordered < 1e-9) g.ordered_parts++; g.covers = Math.min(g.covers, r.covers); G.set(k, g); });
    return Array.from(G.values()).map(g => { U.PSTAGES.forEach(([s]) => { g[s] = g[s] / g.parts; }); g.covers = Math.min(g.covers, g.basis); return g; })
      .sort((a, b) => a.vehicle.localeCompare(b.vehicle) || (a.group.startsWith('Loose') - b.group.startsWith('Loose')) || a.group.localeCompare(b.group));
  }
});
dash.draw('wherechart', el => {
  const d = dash.data('sa_ready');
  if (d.status !== 'ok' || !d.data) { if (d.status === 'error') U.msg(el, 'BOM or stock data failed to load.', 'u-err'); else el.replaceChildren(); return; }
  const veh = U.state.vehicle || 'ATV', rows = d.data.filter(r => r.vehicle === veh);
  document.querySelectorAll('#wherebasis').forEach(b => { b.textContent = veh === U.EXTRAS ? 'the work-order quantities (parts ordered outside the vehicle BOMs)' : rows.length ? (rows[0].planned > 0 ? `${U.num(rows[0].basis)} planned ${veh}s (Odoo plan)` : `a batch of ${U.BATCH} ${veh}s (no vehicle plan in Odoo yet)`) : ''; });
  if (!rows.length) { U.msg(el, 'No BOM found for this vehicle.'); return; }
  U.hbar(el, rows, {aria: 'Parts of each sub-assembly by stage, for ' + veh, key: r => r.group, label: r => r.group, bh: 18, mr: 120,
    max: () => 1, segs: r => U.PSTAGES.map(([k, name, c]) => ({v: r[k], color: U.stageColor(c), name})).filter(s => s.v > 1e-9),
    end: r => r.unit === 'sets' ? `${U.num(r.covers)}/${U.num(r.basis)} ordered` : `${r.ordered_parts}/${r.parts} parts ordered`,
    tip: (r, s) => [r.group, `${s.name}: ${Math.round(s.v * 100)}% of the parts needed`, `${r.ordered_parts} of ${r.parts} parts fully ordered`, r.unit === 'sets' ? `${r.covers} of ${r.basis} on hand or ordered` : `Parts cover ${r.covers} of ${r.basis} vehicles`, 'Click for the part-by-part breakdown'],
    click: r => U.openParts(r.vehicle, r.group)});
});
{
  const st = U.state; st.sagrp = ''; st.saveh = 'ATV'; st.sast = ''; st.saven = ''; st.sasec = ''; st.saex = false; st.saskus = null;
  const ORDER = {'Not ordered': 0, 'On PO': 1, 'In production': 2, 'At vendor': 3, 'At Mxus': 4};
  const f1 = v => v > 1e-9 ? U.num(Math.round(v * 10) / 10) : '';
  const list = (anyStatus) => { const d = dash.data('part_ready'); if (d.status !== 'ok' || !d.data) return null;
    const seen = new Map(); const vn = r => r.vendor && r.vendor !== '—' ? r.vendor : 'No vendor set', isx = r => r.vehicle === U.EXTRAS; d.data.filter(r => (r.vehicle === st.saveh || (st.saex && isx(r))) && (!st.sagrp || (st.sagrp === U.EXTRAS ? isx(r) : r.group === st.sagrp)) && (!st.saven || vn(r) === st.saven) && (!st.sasec || (st.sasec === U.EXTRAS ? isx(r) : r.section === st.sasec)) && (!st.saskus || st.saskus.includes(r.sku))).forEach(r => { if (st.sagrp) { seen.set(r.sku + '|' + r.group, r); return; }
      const o = seen.get(r.sku); if (o) { o.per += r.per; o.need += r.need; U.PSTAGES.forEach(([k]) => { o[k] += r[k]; }); o.group += ', ' + r.group; } else seen.set(r.sku, {...r}); });
    return Array.from(seen.values()).filter(r => anyStatus || !st.sast || r.status === st.sast).sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.group.localeCompare(b.group) || a.sku.localeCompare(b.sku)); };
  const redraw = () => ['satable', 'sasum', 'sagrpsel'].forEach(n => dash.draw(n));
  U.openParts = (veh, group, vendor, sec, skus) => { st.saveh = veh; st.sagrp = group || ''; st.saven = vendor || ''; st.sasec = sec || ''; st.saex = !!vendor; st.saskus = skus && !group ? skus : null; st.sast = ''; document.querySelectorAll('#sast').forEach(s => { s.value = ''; }); U.openPanel('p-sa'); redraw(); };
  document.querySelectorAll('#sast').forEach(s => s.addEventListener('change', () => { st.sast = s.value; redraw(); }));
  dash.draw('sagrpsel', sel => {
    const d = dash.data('sa_ready'); if (d.status !== 'ok' || !d.data) return;
    const gs = d.data.filter(r => r.vehicle === st.saveh).map(r => r.group).concat(st.saex ? [U.EXTRAS] : []);
    const o0 = document.createElement('option'); o0.value = ''; o0.textContent = st.saveh === U.EXTRAS ? 'All work-order extras' : 'All parts of the ' + st.saveh;
    sel.replaceChildren(o0, ...gs.map(g => { const o = document.createElement('option'); o.value = g; o.textContent = g; return o; }));
    sel.value = st.sagrp; sel.onchange = () => { st.sagrp = sel.value; st.sasec = ''; st.saskus = null; redraw(); };
  });
  dash.draw('sasum', el => {
    const r = list(); if (!r) { el.textContent = '—'; return; }
    const all = list(true); const own = all.filter(x => x.vehicle === st.saveh); const basis = (own[0] || all[0] || {basis: U.BATCH}).basis;
    const cnt = {}; all.forEach(x => { cnt[x.status] = (cnt[x.status] || 0) + 1; });
    const cov = own.length ? Math.min(basis, d3.min(own, x => x.covers)) : all.length ? Math.min(basis, d3.min(all, x => x.covers)) : 0;
    document.querySelectorAll('#satitle').forEach(h => { h.textContent = (st.sagrp || st.sasec || (st.saskus ? 'Parts for other sub-assemblies' : 'All parts')) + ' · ' + st.saveh + (st.saven ? ' · ' + st.saven : ''); });
    const ex = st.saveh === U.EXTRAS;
    el.textContent = (ex ? `${all.length} parts ordered from the work order outside the vehicle BOMs · ` : `${all.length} parts for ${U.num(basis)} vehicles${all.length && all[0].planned > 0 ? '' : ' (batch basis, no plan in Odoo yet)'} · `) + Object.keys(ORDER).filter(k => cnt[k]).map(k => `${cnt[k]} ${k.toLowerCase().replace(/po$/, "PO")}`).join(' · ') + (ex ? '' : ` · parts on hand or ordered cover ${cov} of ${U.num(basis)} vehicles`) + ` · ${r.length} shown`;
  });
  dash.draw('satable', tb => {
    const r = list(); if (!r) { tb.replaceChildren(); return; }
    if (!r.length) { tb.replaceChildren(); const td = tb.insertRow().insertCell(); td.colSpan = 14; td.className = 'u-sub'; td.textContent = 'No parts match.'; return; }
    U.rows(tb, r, x => [{pill: x.status}, {img: x.sku, text: x.part}, {sku: x.sku}, x.vendor, {n: U.num(Math.round(x.per * 1000) / 1000)}, {n: U.num(Math.round(x.need * 10) / 10)}, {n: f1(x.at_mxus)}, {n: f1(x.at_vendor)}, {n: f1(x.in_prod)}, {n: f1(x.ordered)}, {n: f1(x.not_ordered)},
      [x.po, x.mo_status ? (x.mo_status + (x.mo_qty ? ` ${U.num(x.produced)}/${U.num(x.mo_qty)} made` : '')) : ''].filter(Boolean).join(' · '), U.fd(x.due || ''), {n: U.num(x.covers)}], 'sku');
  });
}
dash.draw('spendchart', el => {
  const d = dash.data('vendor_spend');
  if (d.status !== 'ok' || !d.data) { if (d.status === 'error') U.msg(el, 'PO data failed to load.', 'u-err'); else el.replaceChildren(); return; }
  U.hbar(el, d.data, {aria: 'PO value committed and paid per vendor', key: r => r.vendor, label: r => r.vendor, bh: 18,
    max: rows => d3.max(rows, r => r.committed),
    segs: r => [{v: r.committed, color: 'var(--cds-chart-muted)', overlay: true}, {v: r.paid, color: dash.colors[0], overlay: true, y: 5, h: 8}],
    endv: r => r.committed, end: r => U.short$(r.committed),
    tip: r => [r.vendor, `Committed ${U.money(r.committed)}`, `Paid ${U.money(r.paid)}`]});
});
}

{
dash.calc('bom_stats', {
  title: 'BOM size',
  description: 'Number of sub-assembly products in Odoo, and how many items have a drawing.',
  inputs: ['bom_items'],
  fn: (bom_items) => [{subassemblies: bom_items.filter(i => i.kind === 'Sub-assembly').length, drawings: bom_items.filter(i => i.drawing).length}]
});
(function(){
  const S = name => { const d = dash.data(name); return d.status === 'ok' && d.data ? d.data : null; };
  const bs = name => dash.draw(name, el => { const d = dash.data('bom_stats'); const r = d.status === 'ok' && d.data ? d.data[0] : null; el.textContent = r ? (name === 't_bom' ? r.subassemblies : r.drawings) : '—'; });
  bs('t_bom'); bs('t_bomdw');
  const vehName = s => String(s || '').replace(/^UPT /, '');
  function model(){
    const items = S('bom_items'), lines = S('bom_lines'), plan = S('plan_mix');
    if (!items || !lines) return null;
    const I = new Map(items.map(i => [i.sku, i]));
    const kids = new Map(); lines.forEach(l => { if (!kids.has(l.parent)) kids.set(l.parent, []); kids.get(l.parent).push(l); });
    kids.forEach(a => a.sort((x, y) => (x.seq || 0) - (y.seq || 0)));
    const planned = new Map((plan || []).map(p => [p.vehicle, +p.planned || 0]));
    const vehicles = items.filter(i => i.kind === 'Vehicle');
    const invd = S('inventory'); window.U_inv = new Map((invd || []).map(r => [r.sku, r]));
    return {I, kids, planned, vehicles};
  }
  const fmtq = q => d3.format(',~r')(Math.round(q * 1000) / 1000);
  function cellsFor(tr, it, perVeh, forPlan, depth, hasKids, open, pathText){
    const td0 = tr.insertCell(); td0.style.paddingLeft = (8 + depth * 18) + 'px';
    const tw = document.createElement('span'); tw.className = 'u-tw'; tw.textContent = hasKids ? (open ? '▾' : '▸') : ''; td0.appendChild(tw);
    const src = U.imgSrc(it.sku); if (src) { const im = document.createElement('img'); im.className = 'u-thumb'; im.loading = 'lazy'; im.alt = ''; im.src = src; im.onerror = () => im.remove(); td0.appendChild(im); }
    td0.appendChild(document.createTextNode(it.name));
    if (it.kind && it.kind !== 'Part') { const k = document.createElement('span'); k.className = 'u-k'; k.textContent = it.kind; td0.appendChild(k); }
    if (pathText) { const p = document.createElement('span'); p.className = 'u-path'; p.textContent = pathText; td0.appendChild(p); }
    tr.insertCell().textContent = it.sku;
    const dw = tr.insertCell();
    if (it.drawing && /^https?:\/\//.test(it.drawing_url || '')) { const a = document.createElement('a'); a.href = it.drawing_url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = it.drawing; dw.appendChild(a); }
    else dw.textContent = it.drawing || '';
    tr.insertCell().textContent = it.vendor || '';
    const c4 = tr.insertCell(); c4.className = 'n'; c4.textContent = perVeh == null ? '' : fmtq(perVeh);
    const c5 = tr.insertCell(); c5.className = 'n'; c5.textContent = forPlan == null ? '' : fmtq(forPlan);
    const iv = (window.U_inv || new Map()).get(it.sku);
    const ca = tr.insertCell(); ca.className = 'n'; ca.textContent = iv ? fmtq(iv.at_mxus) : '';
    const cb = tr.insertCell(); cb.className = 'n'; cb.textContent = iv ? (iv.at_supplier ? fmtq(iv.at_supplier) + (iv.held_at ? ' (' + iv.held_at + ')' : '') : '0') : '';
    const cc = tr.insertCell(); cc.className = 'n'; cc.textContent = iv ? fmtq(iv.on_order) : '';
    const c6 = tr.insertCell(); c6.className = 'n'; c6.textContent = it.lead_days == null ? '' : it.lead_days;
    const c7 = tr.insertCell(); c7.className = 'n'; c7.textContent = it.unit_cost ? U.money(it.unit_cost) : '';
  }
  let shown = 0, vendCost = 0;
  dash.draw('bomtree', tb => {
    const m = model(); shown = 0; vendCost = 0;
    document.querySelectorAll('#bomvend').forEach(sel => {
      if (!m || sel.dataset.filled) return;
      const vs = Array.from(new Set(Array.from(m.I.values()).filter(i => i.kind === 'Part').map(i => i.vendor || '(no vendor)'))).sort((a, b) => a.localeCompare(b));
      vs.forEach(v => { const o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o); });
      sel.dataset.filled = '1'; sel.value = U.state.bomvend || '';
    });
    if (!m) { tb.replaceChildren(); if (['bom_items','bom_lines'].some(n => dash.data(n).status === 'error')) { const td = tb.insertRow().insertCell(); td.colSpan = 8; td.className = 'u-err'; td.textContent = 'BOM data failed to load.'; } return; }
    const st = U.state; st.bomClosed = st.bomClosed || new Set();
    const roots = st.bomveh ? m.vehicles.filter(v => v.sku === st.bomveh) : m.vehicles;
    const out = [];
    const q = (st.bomq || '').toLowerCase(); const vend = st.bomvend || '';
    if (q || vend) {
      const hits = new Map();
      const walk = (veh, sku, mult, path) => (m.kids.get(sku) || []).forEach(l => {
        const it = m.I.get(l.child); if (!it) return; const qty = mult * l.qty;
        const hay = [it.name, it.sku, it.drawing, it.vendor].join(' ').toLowerCase();
        const isLeaf = !(m.kids.get(it.sku) || []).length;
        const vOk = !vend || (isLeaf && (it.vendor || '(no vendor)') === vend);
        if (vOk && (!q || hay.includes(q))) { const k = veh.sku + '|' + it.sku; const h = hits.get(k) || {it, veh, per: 0, path: path.join(' › ')}; h.per += qty; hits.set(k, h); }
        walk(veh, it.sku, qty, path.concat(it.name));
      });
      roots.forEach(v => walk(v, v.sku, 1, [vehName(v.name)]));
      Array.from(hits.values()).forEach(h => { vendCost += h.per * (+h.it.unit_cost || 0); const tr = document.createElement('tr'); tr.dataset.key = h.it.sku; cellsFor(tr, h.it, h.per, h.per * (m.planned.get(vehName(h.veh.name)) || 0), 0, false, false, h.path); out.push(tr); });
    } else {
      const isOpen = (path, depth) => st.bomAll ? !st.bomClosed.has(path) : (st.bomOpen.has(path) || (depth === 0 && roots.length === 1 && !st.bomClosed.has(path)));
      const add = (veh, it, per, depth, path) => {
        const ks = m.kids.get(it.sku) || []; const open = ks.length > 0 && isOpen(path, depth);
        const tr = document.createElement('tr'); tr.dataset.key = it.sku; tr.className = 'lv' + depth + (ks.length ? ' u-node' : '');
        cellsFor(tr, it, depth === 0 ? null : per, depth === 0 ? null : per * (m.planned.get(vehName(veh.name)) || 0), depth, ks.length > 0, open, '');
        if (ks.length) tr.addEventListener('click', () => {
          if (open) { if (st.bomAll || depth === 0) st.bomClosed.add(path); st.bomOpen.delete(path); }
          else { st.bomClosed.delete(path); st.bomOpen.add(path); }
          dash.draw('bomtree'); dash.draw('bomcount');
        });
        out.push(tr);
        if (open) ks.forEach((l, i) => { const c = m.I.get(l.child); if (c) add(veh, c, per * l.qty, depth + 1, path + '/' + i + ':' + c.sku); });
      };
      roots.forEach(v => add(v, v, 1, 0, v.sku));
    }
    shown = out.length;
    tb.replaceChildren(...out);
  });
  dash.draw('bomcount', el => {
    const m = model(); if (!m) { el.textContent = '—'; return; }
    if (U.state.bomvend) { const vn = U.state.bomveh ? vehName((m.I.get(U.state.bomveh) || {}).name) : 'all vehicles combined'; el.textContent = `${shown} ${U.state.bomvend} part${shown === 1 ? '' : 's'}${U.state.bomq ? ' matching “' + U.state.bomq + '”' : ''} · BOM cost ${U.money(vendCost)} per ${U.state.bomveh ? vn : 'vehicle (sum of ' + vn + ')'}`; return; }
    el.textContent = U.state.bomq ? `${shown} match${shown === 1 ? '' : 'es'} for “${U.state.bomq}”${U.state.bomveh ? '' : ' across all vehicles'}` : `${shown} rows shown`;
  });
})();
}

{
dash.calc('inventory', {
  title: 'Inventory by location',
  description: 'x',
  inputs: ['subassemblies', 'parts'],
  fn: (subassemblies, parts) => {
    const v = x => +x || 0;
    const sa = subassemblies.filter(s => s.kind === 'Sub-assembly').map(s => ({sku: s.sku, item: s.item, kind: 'Sub-assembly', drawing: s.drawing || '', vendor: s.made_by || '',
      at_mxus: v(s.at_mxus) + v(s.assembled), at_supplier: v(s.at_supplier), held_at: s.supplier_location || '', on_order: v(s.in_production), need: v(s.target),
      short: Math.max(0, v(s.target) - v(s.at_mxus) - v(s.assembled) - v(s.at_supplier) - v(s.in_production))}));
    const pt = parts.map(p => ({sku: p.sku, item: p.part, kind: 'Part', drawing: p.drawing || '', vendor: p.vendor || '',
      at_mxus: v(p.at_mxus), at_supplier: v(p.at_supplier), held_at: p.supplier_location || '', on_order: v(p.on_order), need: v(p.need),
      short: Math.max(0, Math.round((v(p.need) - v(p.at_mxus) - v(p.at_supplier) - v(p.on_order)) * 10) / 10)}));
    return sa.concat(pt);
  }
});
dash.calc('inv_stats', {
  title: 'Inventory counts',
  description: 'x',
  inputs: ['inventory'],
  fn: (inventory) => [{items_in_stock: inventory.filter(r => r.at_mxus > 0 || r.at_supplier > 0).length, held_items: inventory.filter(r => r.at_supplier > 0).length}]
});
(function(){
  const st = U.state; st.invloc = ''; st.invkind = ''; st.invq = '';
  const redraw = () => { dash.draw('invtable'); dash.draw('invcount'); };
  document.querySelectorAll('#invkind').forEach(s => s.addEventListener('change', () => { st.invkind = s.value; redraw(); }));
  let t = null;
  document.querySelectorAll('#invq').forEach(i => i.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { st.invq = i.value.trim().toLowerCase(); redraw(); }, 200); }));
  const stat = (name, f) => dash.draw(name, el => { const d = dash.data('inv_stats'); const r = d.status === 'ok' && d.data ? d.data[0] : null; el.textContent = r ? f(r) : '—'; });
  stat('t_inv', r => r.items_in_stock); stat('t_invsup', r => r.held_items);
  const rowsNow = () => { const d = dash.data('inventory'); if (d.status !== 'ok' || !d.data) return null;
    return d.data.filter(r => (!st.invkind || r.kind === st.invkind)
      && (!st.invloc || (st.invloc === 'Mxus' ? r.at_mxus > 0 : st.invloc === '__order' ? r.on_order > 0 : (r.held_at === st.invloc && r.at_supplier > 0)))
      && (!st.invq || [r.item, r.sku, r.drawing, r.vendor].join(' ').toLowerCase().includes(st.invq))
      && (!st.invgrp || ((U.invGroupOf ? U.invGroupOf() : new Map()).get(r.sku) || []).includes(st.invgrp)))
      .sort((a, b) => (b.at_mxus + b.at_supplier) - (a.at_mxus + a.at_supplier) || a.item.localeCompare(b.item)); };
  dash.draw('invloc', sel => {
    const d = dash.data('inventory'); const locs = d.status === 'ok' && d.data ? Array.from(new Set(d.data.filter(r => r.at_supplier > 0 && r.held_at).map(r => r.held_at))).sort() : [];
    sel.replaceChildren(new Option('All locations', ''), new Option('Mxus factory (China)', 'Mxus'), ...locs.map(l => new Option('Held at ' + l, l)), new Option('On order', '__order'));
    sel.value = st.invloc; sel.onchange = () => { st.invloc = sel.value; redraw(); };
  });
  dash.draw('invsum', el => {
    const d = dash.data('inventory'); if (d.status !== 'ok' || !d.data) { el.replaceChildren(); return; }
    const by = new Map([['Mxus factory', {items: 0, units: 0}]]);
    d.data.forEach(r => { if (r.at_mxus > 0) { const b = by.get('Mxus factory'); b.items++; b.units += r.at_mxus; }
      if (r.at_supplier > 0 && r.held_at) { const k = 'At ' + r.held_at; const b = by.get(k) || {items: 0, units: 0}; b.items++; b.units += r.at_supplier; by.set(k, b); } });
    el.replaceChildren(...Array.from(by, ([k, b]) => { const s = document.createElement('span'); const strong = document.createElement('b'); strong.textContent = k + ': '; s.appendChild(strong); s.appendChild(document.createTextNode(`${b.items} items, ${U.num(Math.round(b.units))} units`)); return s; }));
  });
  dash.draw('invtable', tb => {
    const rows = rowsNow();
    if (!rows) { tb.replaceChildren(); return; }
    U.rows(tb, rows, r => [{img: r.sku, text: r.item}, {sku: r.sku}, r.kind, r.drawing, r.vendor, {n: U.num(r.at_mxus)}, {n: U.num(r.at_supplier)}, r.held_at, {n: U.num(r.on_order)}, {n: U.num(r.need)}, {n: U.num(r.short)}], 'sku');
  });
  dash.draw('invcount', el => { const r = rowsNow(); el.textContent = r ? `${r.length} item${r.length === 1 ? '' : 's'} shown · click a SKU to see where it is used in the BOM` : '—'; });
})();
}
{
const baseName = s => String(s || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
dash.calc('inv_groups', {
  title: 'Sub-assembly and category of each item',
  description: 'From the Odoo BOMs: the nearest sub-assembly above each part (or "Loose parts in <category>") and the top-level BOM category under the vehicle. Vehicle tags in brackets are dropped, so Frame (ATV) and Frame (Golf Cart) group together.',
  inputs: ['bom_items', 'bom_lines'],
  fn: (bom_items, bom_lines) => {
    const I = new Map(bom_items.map(i => [i.sku, i]));
    const parents = new Map(); bom_lines.forEach(l => { if (!parents.has(l.child)) parents.set(l.child, new Set()); parents.get(l.child).add(l.parent); });
    const catMemo = new Map();
    const cats = sku => {
      if (catMemo.has(sku)) return catMemo.get(sku);
      catMemo.set(sku, new Set());
      const out = new Set();
      (parents.get(sku) || new Set()).forEach(p => { const pi = I.get(p); if (!pi) return; if (pi.kind === 'Vehicle') { const me = I.get(sku); if (me) out.add(baseName(me.name)); } else cats(p).forEach(c => out.add(c)); });
      catMemo.set(sku, out); return out;
    };
    return bom_items.filter(i => i.kind === 'Part' || i.kind === 'Sub-assembly').map(i => {
      const cat = Array.from(cats(i.sku)).sort();
      let sa;
      if (i.kind === 'Sub-assembly') sa = [baseName(i.name)];
      else {
        const s = new Set();
        (parents.get(i.sku) || new Set()).forEach(p => { const pi = I.get(p); if (!pi) return; if (pi.kind === 'Sub-assembly') s.add(baseName(pi.name)); else if (pi.kind === 'Section') s.add('Loose parts in ' + baseName(pi.name)); else if (pi.kind === 'Vehicle') s.add('Loose parts on vehicle'); });
        sa = Array.from(s).sort();
      }
      return {sku: i.sku, subassembly: sa.join(' | ') || 'Not in a BOM', category: cat.join(' | ') || 'Not in a BOM'};
    });
  }
});
const invStatus = r => r.at_mxus > 0 ? 'at_mxus' : r.at_supplier > 0 ? 'at_supplier' : r.on_order > 0 ? 'on_order' : 'none';
dash.calc('inv_by_group', {
  title: 'Stock status by sub-assembly and by category',
  description: 'Number of items in each group by where they are: at Mxus if any stock is at Mxus, else held at supplier, else on order, else not in stock. A part used in several sub-assemblies counts once in each.',
  inputs: ['inventory', 'inv_groups'],
  fn: (inventory, inv_groups) => {
    const G = new Map(inv_groups.map(g => [g.sku, g]));
    const out = new Map();
    inventory.forEach(r => { const g = G.get(r.sku); ['subassembly', 'category'].forEach(mode => {
      const names = g ? g[mode].split(' | ') : ['Not in a BOM'];
      names.forEach(name => { const k = mode + '|' + name; const o = out.get(k) || {mode, group: name, items: 0, at_mxus: 0, at_supplier: 0, on_order: 0, none: 0, short: 0}; o.items++; o[invStatus(r)]++; if (r.short > 0) o.short++; out.set(k, o); });
    }); });
    return Array.from(out.values()).sort((a, b) => a.mode.localeCompare(b.mode) || b.items - a.items || a.group.localeCompare(b.group));
  }
});
dash.calc('inv_value', {
  title: 'Stock value by location',
  description: 'Quantity × Odoo unit cost, summed per location: Mxus factory, each supplier holding our stock, and on order (bought, not delivered).',
  inputs: ['inventory', 'bom_items'],
  fn: (inventory, bom_items) => {
    const C = new Map(bom_items.map(i => [i.sku, +i.unit_cost || 0]));
    const by = new Map([['Mxus factory', {location: 'Mxus factory', kind: 'at_mxus', value: 0, items: 0}]]);
    const add = (loc, kind, v) => { if (!(v > 0)) return; const o = by.get(loc) || {location: loc, kind, value: 0, items: 0}; o.value += v; o.items++; by.set(loc, o); };
    inventory.forEach(r => { const c = C.get(r.sku) || 0; add('Mxus factory', 'at_mxus', r.at_mxus * c); if (r.held_at) add('At ' + r.held_at, 'at_supplier', r.at_supplier * c); add('On order', 'on_order', r.on_order * c); });
    const rank = {at_mxus: 0, at_supplier: 1, on_order: 2};
    return Array.from(by.values()).map(o => ({...o, value: Math.round(o.value)})).sort((x, y) => rank[x.kind] - rank[y.kind] || y.value - x.value);
  }
});
(function(){
  const st = U.state; st.invgrpby = 'subassembly'; st.invgrp = ''; st.invgrpall = false; const TOP = 12;
  const STAT = [['at_mxus', 'At Mxus', 3], ['at_supplier', 'Held at supplier', 2], ['on_order', 'On order', 1], ['none', 'Not in stock', 0]];
  document.querySelectorAll('#invviz-legend i[data-inv]').forEach(i => { i.style.background = U.stageColor(+i.dataset.inv); });
  const redraw = () => { dash.draw('invgrpchart'); dash.draw('invgrpchip'); dash.draw('invtable'); dash.draw('invcount'); };
  U.invGroupOf = () => { const d = dash.data('inv_groups'); return d.status === 'ok' && d.data ? new Map(d.data.map(g => [g.sku, g[st.invgrpby].split(' | ')])) : new Map(); };
  document.querySelectorAll('#invgrpby').forEach(s => { s.value = st.invgrpby; s.addEventListener('change', () => { st.invgrpby = s.value; st.invgrp = ''; st.invgrpall = false; redraw(); dash.draw('invgrpmore'); }); });
  dash.draw('invgrpchart', el => {
    const d = dash.data('inv_by_group');
    if (d.status !== 'ok' || !d.data) { if (d.status === 'error') U.msg(el, 'Inventory data failed to load.', 'u-err'); else el.replaceChildren(); return; }
    const all = d.data.filter(r => r.mode === st.invgrpby);
    if (!all.length) { U.msg(el, 'No items to show.'); return; }
    const rows = st.invgrpall ? all : all.filter((r, i) => i < TOP || r.group === st.invgrp);
    U.hbar(el, rows, {aria: 'Number of items per ' + (st.invgrpby === 'category' ? 'category' : 'sub-assembly') + ', split by where the stock is', key: r => r.group, label: r => r.group, bh: 18,
      max: rs => d3.max(rs, r => r.items),
      segs: r => STAT.map(([k, name, c]) => ({v: r[k], color: U.stageColor(c), name})).filter(s => s.v > 0),
      end: r => r.items + (r.short ? ` · ${r.short} short` : ''),
      tip: (r, s) => [r.group, `${s.name}: ${s.v} of ${r.items} items`, r.short ? `${r.short} short for the plan` : 'Nothing short for the plan', 'Click to list these items'],
      click: r => { st.invgrp = st.invgrp === r.group ? '' : r.group; redraw(); },
      dim: r => !!st.invgrp && st.invgrp !== r.group, mr: 100});
  });
  dash.draw('invgrpmore', b => {
    const d = dash.data('inv_by_group'); const n = d.status === 'ok' && d.data ? d.data.filter(r => r.mode === st.invgrpby).length : 0;
    b.classList.toggle('is-on', n > TOP);
    b.textContent = st.invgrpall ? 'Show top ' + TOP : `Show all ${n} groups`;
    b.onclick = () => { st.invgrpall = !st.invgrpall; dash.draw('invgrpchart'); dash.draw('invgrpmore'); };
  });
  dash.draw('invgrpchip', el => {
    el.classList.toggle('is-on', !!st.invgrp);
    if (!st.invgrp) { el.replaceChildren(); return; }
    const t = document.createElement('span'); t.textContent = 'Table filtered to: ';
    const b = document.createElement('b'); b.textContent = st.invgrp;
    const x = document.createElement('button'); x.className = 'u-btn'; x.textContent = 'Show all'; x.addEventListener('click', () => { st.invgrp = ''; redraw(); });
    el.replaceChildren(t, b, x);
  });
  dash.draw('invvalchart', el => {
    const d = dash.data('inv_value');
    if (d.status !== 'ok' || !d.data) { if (d.status === 'error') U.msg(el, 'Inventory data failed to load.', 'u-err'); else el.replaceChildren(); return; }
    if (!d.data.some(r => r.value > 0)) { U.msg(el, 'No stock or open orders recorded in Odoo yet, so there is no value to show.'); return; }
    const col = {at_mxus: 3, at_supplier: 2, on_order: 1};
    U.hbar(el, d.data, {aria: 'Value of our stock at each location', key: r => r.location, label: r => r.location, bh: 18,
      max: rs => d3.max(rs, r => r.value), segs: r => [{v: r.value, color: U.stageColor(col[r.kind])}],
      end: r => U.short$(r.value), tip: r => [r.location, `${U.money(r.value)} in ${r.items} item${r.items === 1 ? '' : 's'}`]});
  });
})();
}
// "Who's making what": orders by vendor, bar chart with drill-down (9 Dec 2026, v2).
// A vendor's sub-assemblies = the ones where it supplies the biggest share of the parts' value; parts it supplies into
// other vendors' sub-assemblies are grouped in one "Parts for other sub-assemblies" bar.
dash.calc('vendor_board', {
  title: 'Orders by vendor',
  description: 'For each vehicle type (plan, or a batch of 50) plus the work-order extras: per vendor, the share of its parts at each stage (not ordered, on PO, in production, made or held at vendor, at Mxus), parts fully ordered, its POs with PI numbers, PO value and expected arrival. Drill-down: the sub-assemblies the vendor mainly supplies (largest share of part value), each with the same stage split for that vendor\'s parts, plus one row for its parts in other sub-assemblies.',
  inputs: ['part_ready', 'pos', 'bom_items'],
  fn: (part_ready, pos, bom_items) => {
    const today = new Date().toISOString().slice(0, 10);
    const C = new Map(bom_items.map(i => [i.sku, +i.unit_cost || 0]));
    const live = pos.filter(p => p.status !== 'Draft' && p.status !== 'Cancelled');
    const vkey = s => String(s || '').toLowerCase().split(/[\s,(]+/)[0];
    const poOf = v => live.filter(p => p.vendor === v || (vkey(p.vendor) && vkey(p.vendor) === vkey(v)));
    const vn = r => r.vendor && r.vendor !== '—' ? r.vendor : 'No vendor set';
    const merge = rows => { const m = new Map(); rows.forEach(r => { const o = m.get(r.sku); if (o) { o.need += r.need; U.PSTAGES.forEach(([k]) => { o[k] += r[k]; }); } else m.set(r.sku, {...r}); }); return Array.from(m.values()); };
    const agg = rows => { const ps = merge(rows), n = ps.length, o = {parts: n, nord: ps.filter(p => p.not_ordered < 1e-6).length, skus: ps.map(p => p.sku)};
      U.PSTAGES.forEach(([k]) => { o[k] = n ? d3.sum(ps, p => p.need ? p[k] / p.need : 0) / n : 0; });
      o.status = !n ? '' : o.nord === 0 && o.not_ordered > 0.999 ? 'Not ordered' : o.nord < n ? 'Partly ordered' : o.at_mxus > 0.999 ? 'At Mxus' : (o.in_prod + o.at_vendor) > 1e-6 ? 'In production' : 'On PO';
      return o; };
    const vehs = Array.from(new Set(part_ready.map(r => r.vehicle))).filter(v => v !== U.EXTRAS);
    const ex = part_ready.filter(r => r.vehicle === U.EXTRAS).map(r => ({...r, group: U.EXTRAS, section: U.EXTRAS}));
    const out = [];
    vehs.forEach(veh => {
      const rows = part_ready.filter(r => r.vehicle === veh).concat(ex);
      const owner = new Map();
      d3.group(rows, r => r.group).forEach((gr, g) => { if (g === U.EXTRAS) return; const val = d3.rollup(gr, v => d3.sum(v, r => (C.get(r.sku) || 0) * (r.need || 0)) + v.length * 1e-6, vn); owner.set(g, d3.greatest(val, ([, x]) => x)[0]); });
      d3.group(rows, vn).forEach((vr, vendor) => {
        const a = agg(vr), ps = poOf(vendor);
        const mine = [], other = [];
        d3.group(vr, r => r.group).forEach((gr, g) => { (g === U.EXTRAS || g.startsWith('Loose') || owner.get(g) === vendor ? mine : other).push([g, gr]); });
        const groups = mine.map(([g, gr]) => ({group: g, kind: g === U.EXTRAS ? 'extras' : g.startsWith('Loose') ? 'loose' : 'own', in: '', ...agg(gr)}))
          .sort((x, y) => (x.kind === 'own' ? 0 : 1) - (y.kind === 'own' ? 0 : 1) || x.group.localeCompare(y.group));
        if (other.length) groups.push({group: 'Parts for other sub-assemblies', kind: 'other', in: other.map(([g]) => g).sort().join(', '), ...agg(other.flatMap(([, gr]) => gr))});
        const due = ps.map(p => p.expected).filter(Boolean).sort();
        out.push({vehicle: veh, vendor, ...a, basis: (vr.find(r => r.vehicle === veh) || vr[0]).basis,
          makes: groups.filter(g => g.kind === 'own').map(g => g.group).join(', '),
          po: ps.map(p => p.po).join(', '), pi: ps.map(p => p.pi_ref).filter(Boolean).join(', '),
          value: d3.sum(ps, p => +p.amount || 0), due: due.find(d => d >= today) || due[0] || '',
          overdue: due.length > 0 && !due.some(d => d >= today) && a.at_mxus < 0.999, groups});
      });
    });
    return out.sort((a, b) => a.vehicle.localeCompare(b.vehicle) || (b.nord > 0) - (a.nord > 0) || b.value - a.value || b.parts - a.parts || a.vendor.localeCompare(b.vendor));
  }
});
{
  const CITY = /^(Suzhou|Shenzhen|Shenhen|Hangzhou|Shanghai|Qingdao|Guangzhou|Yiwu|Sichuan|Dongguan|Ningbo)$/i;
  U.vshort = v => { if (!v || v === 'No vendor set') return v || ''; const w = String(v).replace(/\([^)]*\)/g, ' ').replace(/[,.]/g, ' ').split(/\s+/).filter(x => x && !/^(co|ltd|inc|cp|int'l|the)$/i.test(x)); if (w.length > 1 && CITY.test(w[0])) w.shift(); return w.slice(0, CITY.test(String(v).split(/\s/)[0]) ? 1 : 2).join(' ') || v; };
  const st = U.state; st.vbveh = 'ATV'; st.vbsel = ''; st.vbgrp = '';
  const rowsNow = () => { const d = dash.data('vendor_board'); return d.status === 'ok' && d.data ? d.data.filter(r => r.vehicle === st.vbveh) : null; };
  const pct = v => Math.round(v * 100) + '%';
  const redraw = () => ['vbsum', 'vbchart', 'vbinfo'].forEach(n => dash.draw(n));
  const segs = r => U.PSTAGES.map(([k, name, c]) => ({v: r[k], color: U.stageColor(c), name})).filter(s => s.v > 1e-9);
  document.querySelectorAll('#vb-legend i[data-stage]').forEach(i => { i.style.background = U.stageColor(+i.dataset.stage); });
  document.querySelectorAll('#vbveh').forEach(s => { s.value = st.vbveh; s.addEventListener('change', () => { st.vbveh = s.value; st.vbgrp = ''; redraw(); }); });
  document.querySelectorAll('#vbback').forEach(b => b.addEventListener('click', () => { if (st.vbgrp) st.vbgrp = ''; else st.vbsel = ''; redraw(); }));
  dash.draw('vbsum', el => {
    const r = rowsNow(); if (!r) { el.replaceChildren(); return; }
    const real = r.filter(x => x.vendor !== 'No vendor set'), ord = real.filter(x => x.nord > 0);
    const parts = d3.sum(r, x => x.parts), op = d3.sum(r, x => x.nord);
    const d = dash.data('pos'), live = d.status === 'ok' && d.data ? d.data.filter(p => p.status !== 'Draft' && p.status !== 'Cancelled') : [];
    const today = new Date().toISOString().slice(0, 10);
    const open = r.filter(x => x.due && x.at_mxus < 0.999).sort((a, b) => (a.due < today) - (b.due < today) || a.due.localeCompare(b.due));
    const nx = open.find(x => x.due >= today) || open[0];
    const items = [
      ['Vendors ordered', `${ord.length} of ${real.length}`, ord.map(x => U.vshort(x.vendor)).join(', ') || 'none yet'],
      ['Parts fully ordered', `${op} of ${parts}`, `for ${U.num(r[0] ? r[0].basis : U.BATCH)} ${st.vbveh}s + work-order extras`],
      ['Value on PO', U.short$(d3.sum(live, p => +p.amount || 0)), `${live.length} PO${live.length === 1 ? '' : 's'}`],
      ['Next delivery to Mxus', nx ? U.fd(nx.due) : '—', nx ? (nx.due < today ? `${U.vshort(nx.vendor)} · overdue, not received` : U.vshort(nx.vendor)) : 'nothing on order']];
    el.replaceChildren(...items.map(([l, b, n]) => { const d0 = document.createElement('div'); d0.className = 'u-vbstat';
      const a = document.createElement('span'); a.className = 'u-lab'; a.textContent = l; const bb = document.createElement('span'); bb.className = 'u-vbbig'; bb.textContent = b; const nn = document.createElement('span'); nn.className = 'u-note'; nn.textContent = n; d0.append(a, bb, nn); return d0; }));
  });
  dash.draw('vbchart', el => {
    const d = dash.data('vendor_board');
    if (d.status !== 'ok' || !d.data) { if (d.status === 'error') U.msg(el, 'BOM or PO data failed to load.', 'u-err'); else el.replaceChildren(); return; }
    const r = d.data.filter(x => x.vehicle === st.vbveh), v = st.vbsel ? r.find(x => x.vendor === st.vbsel) : null;
    if (st.vbsel && !v) { st.vbsel = ''; st.vbgrp = ''; }
    const g = v && st.vbgrp ? v.groups.find(x => x.group === st.vbgrp) : null; if (st.vbgrp && !g) st.vbgrp = '';
    document.querySelectorAll('#vbback').forEach(b => { b.hidden = !v; b.textContent = g ? '← ' + U.vshort(v.vendor) : '← All vendors'; });
    document.querySelectorAll('#vbcrumb').forEach(c => { c.textContent = g ? `${v.vendor} › ${g.group}: components` : v ? `${v.vendor}: sub-assemblies · click one for its components` : 'All vendors · click a vendor for its sub-assemblies'; });
    if (g) {
      const pr = dash.data('part_ready'); const all = pr.status === 'ok' && pr.data ? pr.data : [];
      const vn = x => x.vendor && x.vendor !== '—' ? x.vendor : 'No vendor set';
      const m = new Map();
      all.filter(x => (x.vehicle === st.vbveh || x.vehicle === U.EXTRAS) && vn(x) === v.vendor && g.skus.includes(x.sku) && (g.kind === 'other' || (g.kind === 'extras' ? x.vehicle === U.EXTRAS : x.group === g.group)))
        .forEach(x => { const o = m.get(x.sku); if (o) { o.need += x.need; U.PSTAGES.forEach(([k]) => { o[k] += x[k]; }); } else m.set(x.sku, {...x}); });
      const parts = Array.from(m.values()).map(x => { const o = {...x}; U.PSTAGES.forEach(([k]) => { o['s_' + k] = x.need ? x[k] / x.need : 0; }); o.st = x.not_ordered > 1e-6 ? (x.not_ordered >= x.need - 1e-6 ? 'Not ordered' : 'Partly ordered') : x.at_mxus >= x.need - 1e-6 ? 'At Mxus' : (x.in_prod + x.at_vendor) > 1e-6 ? 'In production' : 'On PO'; return o; })
        .sort((a, b) => b.s_not_ordered - a.s_not_ordered || a.part.localeCompare(b.part));
      if (!parts.length) { U.msg(el, 'No components found.'); return; }
      const f = q => U.num(Math.round(q * 10) / 10);
      U.hbar(el, parts, {aria: 'Components of ' + g.group + ' from ' + v.vendor + ', by order stage', key: x => x.sku, label: x => x.part, bh: 18, mr: 170, max: () => 1,
        segs: x => U.PSTAGES.map(([k, name, c]) => ({v: x['s_' + k], q: x[k], color: U.stageColor(c), name})).filter(s => s.v > 1e-9),
        end: x => `${x.st} · need ${f(x.need)}`,
        tip: (x, s) => [x.part, x.sku + (g.kind === 'other' ? ' · in ' + x.group : ''), `${s.name}: ${f(s.q)} of ${f(x.need)}`, 'Click to see where it is used in the BOM'],
        click: x => U.openBom(x.sku)});
      return;
    }
    if (!v) {
      U.hbar(el, r, {aria: 'Parts of each vendor by order stage, for ' + st.vbveh, key: x => x.vendor, label: x => U.vshort(x.vendor), bh: 20, mr: 170, max: () => 1, segs,
        end: x => `${x.nord}/${x.parts} parts ordered${x.po ? ' · ' + x.po : ''}`,
        tip: (x, s) => [x.vendor, `${s.name}: ${pct(s.v)} of its parts`, `${x.nord} of ${x.parts} parts fully ordered`, x.makes ? 'Makes: ' + x.makes : 'Parts only (no sub-assembly of its own)', x.po ? `${x.po}${x.pi ? ' · PI ' + x.pi : ''} · ${U.money(x.value)}` : 'No PO yet', x.due ? `Due at Mxus ${U.fd(x.due)}${x.overdue ? ' (overdue)' : ''}` : '', 'Click for its sub-assemblies'].filter(Boolean),
        click: x => { st.vbsel = x.vendor; st.vbgrp = ''; redraw(); }});
      return;
    }
    U.hbar(el, v.groups, {aria: 'Sub-assemblies supplied by ' + v.vendor + ', by order stage', key: x => x.group, label: x => x.group, bh: 20, mr: 170, max: () => 1, segs,
      end: x => `${x.nord}/${x.parts} parts ordered`,
      tip: (x, s) => [x.group, `${s.name}: ${pct(s.v)} of ${v.vendor}'s parts here`, `${x.nord} of ${x.parts} parts fully ordered`, x.in ? 'In: ' + x.in : '', 'Click for its components'].filter(Boolean),
      click: x => { st.vbgrp = x.group; redraw(); }});
  });
  dash.draw('vbinfo', el => {
    const r = rowsNow(); const v = r && st.vbsel ? r.find(x => x.vendor === st.vbsel) : null;
    el.textContent = !v ? '' : [v.po ? `${v.po}${v.pi ? ' · PI ' + v.pi : ''}` : 'No PO yet', v.value ? U.money(v.value) : '', v.due ? `due at Mxus ${U.fd(v.due)}${v.overdue ? ' (overdue, not received)' : ''}` : '', `${v.nord} of ${v.parts} parts fully ordered`].filter(Boolean).join(' · ');
  });
}
