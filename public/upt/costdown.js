// UPT cost-down tab: casting vs mould break-even, mould batch size, ATV cost vs goal.
(function(){
  const m0 = d3.format('$,.0f'), m2 = d3.format('$,.2f');
  const n0 = v => +v || 0;
  const PAL = dash.colors.concat(['var(--bad)', 'var(--warn)']);
  document.querySelectorAll('.u-wrap i[data-cd]').forEach(i => { i.style.background = dash.colors[+i.dataset.cd]; });
  const S = id => { const d = dash.data(id); return d.status === 'ok' && d.data ? d.data : null; };
  const one = id => { const r = S(id); return r && r[0] ? r[0] : null; };

  dash.calc('atv_scenarios', {
    title: 'ATV cost: today, with casting, and the goals',
    description: 'Starway and other-vendor cost per ATV. With casting = Starway minus the casting saving per ATV over the first 200 vehicles (moulds paid from it). Goals keep Starway as it is and give the rest to the other vendors.',
    inputs: ['atv_summary'],
    fn: (atv_summary) => { const s = atv_summary[0]; if (!s) return [];
      const sw = n0(s.starway), ot = n0(s.others), cs = n0(s.casting_saving_200);
      return [
        {scenario: 'Today (Odoo)', starway: sw, others: ot, total: sw + ot},
        {scenario: 'With casting, first 200', starway: sw - cs, others: ot, total: sw - cs + ot},
        {scenario: 'Goal $4,000', starway: sw, others: Math.max(0, 4000 - sw), total: 4000},   // ATV goals: Shayan, 7 Dec 2026
        {scenario: 'Goal $3,500', starway: sw, others: Math.max(0, 3500 - sw), total: 3500}
      ]; }
  });
  dash.calc('casting_net', {
    title: 'Casting: net saving per ATV by volume',
    description: 'Saving per ATV minus mould cost spread over the volume: saving_per_atv − mould_cost ÷ vehicles.',
    inputs: ['casting_options'],
    fn: (casting_options) => casting_options.map(c => ({id: c.id, part: c.part,
      n200: Math.round((n0(c.saving_per_atv) - n0(c.mould_cost) / 200) * 100) / 100,
      n500: Math.round((n0(c.saving_per_atv) - n0(c.mould_cost) / 500) * 100) / 100,
      n1000: Math.round((n0(c.saving_per_atv) - n0(c.mould_cost) / 1000) * 100) / 100}))
  });

  const put = (name, f) => dash.draw(name, el => { const s = one('atv_summary'); el.textContent = s ? f(s) : '—'; });
  put('cd_total', s => m0(s.total)); put('cd_sw', s => m0(s.starway)); put('cd_ot', s => m0(s.others));
  put('cd_cut35', s => m0(s.cut_needed_3500)); put('cd_cut40', s => m0(s.cut_needed_4000));
  put('cd_cast', s => m0(s.casting_saving_200)); put('cd_ot35', s => m0(s.others_max_for_3500)); put('cd_ot40', s => m0(s.others_max_for_4000));
  put('cd_mxus', s => m0(s.starway_via_mxus)); put('cd_mv', s => m0(s.moulded_value_per_atv));
  put('t_cd_total', s => m0(s.total)); put('t_cd_ot', s => m0(s.others)); put('t_cd_cut', s => m0(s.cut_needed_3500)); put('t_cd_cut4', s => m0(s.cut_needed_4000)); put('t_cd_cast', s => m0(s.casting_saving_200));

  function tipOf(el){ return U.tip(el); }

  dash.draw('cd_scen', el => {
    const rows = S('atv_scenarios');
    if (!rows) { if (dash.data('atv_scenarios').status === 'error') U.msg(el, 'Cost data failed to load.', 'u-err'); else el.replaceChildren(); return; }
    U.hbar(el, rows, {aria: 'ATV cost per vehicle: Starway and other vendors, today, with casting, and at the goals', key: r => r.scenario, label: r => r.scenario, bh: 22, mr: 70,
      max: rs => d3.max(rs, r => r.total),
      segs: r => [{v: r.starway, color: dash.colors[0], name: 'Starway'}, {v: r.others, color: dash.colors[1], name: 'Other vendors'}],
      end: r => m0(r.total),
      tip: (r, s) => [r.scenario, `${s.name}: ${m0(s.v)}`, `Total ${m0(r.total)}`]});
  });

  dash.draw('cd_be', el => {
    const rows = S('casting_options');
    if (!rows) { if (dash.data('casting_options').status === 'error') U.msg(el, 'Casting data failed to load.', 'u-err'); else el.replaceChildren(); return; }
    const W = el.clientWidth || 640, H = 300, m = {l: 64, r: 16, t: 12, b: 34}, N = 1000;
    const series = rows.map((c, i) => ({c, i, pts: d3.range(0, N + 1, 10).map(n => ({n, v: n0(c.saving_per_atv) * n - n0(c.mould_cost)}))}));
    const x = d3.scaleLinear().domain([0, N]).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain(d3.extent(series.flatMap(s => s.pts), p => p.v)).nice().range([H - m.b, m.t]);
    const svg = d3.select(el).selectAll('svg').data([0]).join('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Cumulative net saving of each casting option against number of vehicles built');
    svg.selectAll('g.ax-x').data([0]).join('g').attr('class', 'ax-x').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.max(3, Math.floor(W / 110))).tickSizeOuter(0)).call(g => g.select('.domain').remove());
    svg.selectAll('g.ax-y').data([0]).join('g').attr('class', 'ax-y').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickFormat(v => d3.format('$,.2s')(v)).tickSize(-(W - m.l - m.r))).call(g => { g.select('.domain').remove(); g.selectAll('line').style('stroke', 'var(--cds-chart-grid)'); });
    svg.selectAll('line.zero').data([0]).join('line').attr('class', 'zero').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0)).style('stroke', 'var(--cds-chart-axis)').style('stroke-width', 1.2);
    svg.selectAll('text.xl').data([0]).join('text').attr('class', 'xl').attr('x', W - m.r).attr('y', H - 4).attr('text-anchor', 'end').text('Vehicles built');
    const line = d3.line().x(p => x(p.n)).y(p => y(p.v));
    svg.selectAll('path.s').data(series, s => s.c.id).join('path').attr('class', 's').attr('d', s => line(s.pts)).style('fill', 'none')
      .style('stroke', s => PAL[s.i % PAL.length]).style('stroke-width', 2).style('stroke-dasharray', s => s.c.basis === 'Estimate' ? '5 4' : null);
    const tp = tipOf(el);
    svg.selectAll('rect.hit').data([0]).join('rect').attr('class', 'hit').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).style('fill', 'transparent')
      .on('pointermove', ev => { const [px] = d3.pointer(ev); const n = Math.round(x.invert(px) / 10) * 10;
        tp.show(ev, [`${n} vehicles`, ...series.map(s => `${s.c.part.split(':')[0]}: ${m0(n0(s.c.saving_per_atv) * n - n0(s.c.mould_cost))}`)]); })
      .on('pointerleave', () => tp.hide());
  });
  dash.draw('cd_belegend', el => {
    const rows = S('casting_options'); if (!rows) { el.replaceChildren(); return; }
    el.replaceChildren(...rows.map((c, i) => { const s = document.createElement('span'); const k = document.createElement('i'); k.style.background = PAL[i % PAL.length]; s.appendChild(k);
      s.appendChild(document.createTextNode(c.part.split(':')[0] + (c.basis === 'Estimate' ? ' (estimate, dashed)' : ''))); return s; }));
  });

  const tbl = (name, src, cells) => dash.draw(name, tb => {
    const d = dash.data(src);
    if (d.status !== 'ok' || !d.data) { tb.replaceChildren(); if (d.status === 'error') { const td = tb.insertRow().insertCell(); td.colSpan = 10; td.className = 'u-err'; td.textContent = 'Data failed to load.'; } return; }
    U.rows(tb, d.data, cells);
  });
  tbl('cd_casttable', 'casting_options', r => [r.part, {pill: r.basis}, r.process, {n: r.qty_per_atv}, {n: m2(r.current_unit)}, {n: m2(r.cast_unit)}, {n: m2(r.saving_per_atv)}, {n: m0(r.mould_cost)}, {n: r.breakeven_vehicles == null ? '—' : d3.format(',')(r.breakeven_vehicles)}, r.note]);
  tbl('cd_nettable', 'casting_net', r => [r.part, {n: m2(r.n200)}, {n: m2(r.n500)}, {n: m2(r.n1000)}]);
  tbl('cd_mouldtable', 'mould_batches', r => [r.label, {n: r.batches_for_200}, {n: m0(r.setup_total)}, {n: m2(r.setup_per_vehicle)}, {n: m0(r.ahead_cash)}]);
  tbl('cd_vendtable', 'atv_by_vendor', r => [r.vendor, r.scope, {n: m2(r.current)}, {n: m2(r.with_casting)}]);
  tbl('cd_toptable', 'others_top', r => [r.part, r.vendor, {sku: r.sku}, {n: d3.format(',~r')(r.qty)}, {n: m2(r.unit_cost)}, {n: m2(r.per_atv)}, r.note || '']);

  // All moulds: saving per ATV (unit prices only), mould ÷ vehicles, net per ATV, break-even. Volume picker #cdvol.
  U.state.cdvol = 200;
  const AMG = [['Ordered', 'Already ordered'], ['Recommended', 'New: recommended'], ['Not worth it at 200', 'New: not worth it at 200']];
  const amCalc = () => {
    const rows = S('all_moulds'); if (!rows) return null; const V = U.state.cdvol || 200;
    const R = rows.map(r => { const sv = (n0(r.cnc_unit) - n0(r.cast_unit)) * n0(r.qty_per_atv), m = n0(r.mould_cost); return {...r, sv, m, mp: m / V, net: sv - m / V, be: sv > 0 ? Math.ceil(m / sv) : null}; });
    const tot = (label, rs) => { const sv = d3.sum(rs, r => r.sv), m = d3.sum(rs, r => r.m); return {label, rs, sv, m, mp: m / V, net: sv - m / V, be: sv > 0 ? Math.ceil(m / sv) : null}; };
    const G = AMG.map(([k, label]) => tot(label, R.filter(r => r.status === k)));
    return {V, R, G, plan: tot('Plan: ordered + recommended', R.filter(r => r.status !== 'Not worth it at 200')), all: tot('Every mould above', R)};
  };
  document.querySelectorAll('#cdvol').forEach(s => { s.value = '200'; s.addEventListener('change', () => { U.state.cdvol = +s.value; dash.draw('cd_alltable'); dash.draw('cd_alltake'); }); });
  dash.draw('cd_alltake', el => {
    const a = amCalc(); if (!a) { el.textContent = '—'; return; } const p = a.plan;
    el.textContent = `At ${d3.format(',')(a.V)} vehicles, the ordered moulds plus the recommended new ones save ${m2(p.sv)} per ATV on unit price (no mould cost), cost ${m0(p.m)} in moulds (${m0(p.m)} ÷ ${d3.format(',')(a.V)} = ${m2(p.mp)} per ATV), so the net saving is ${m2(p.sv)} − ${m2(p.mp)} = ${m2(p.net)} per ATV, ${m0(p.net * a.V)} in total. They pay back after ${p.be} vehicles.`;
  });
  dash.draw('cd_alltable', tb => {
    const a = amCalc(); if (!a) { tb.replaceChildren(); if (dash.data('all_moulds').status === 'error') { const td = tb.insertRow().insertCell(); td.colSpan = 12; td.className = 'u-err'; td.textContent = 'Mould data failed to load.'; } return; }
    const V = d3.format(',')(a.V), out = [];
    const tr = (cells, cls) => { const r = document.createElement('tr'); if (cls) r.className = cls; cells.forEach(c => { const td = r.insertCell(); if (c && typeof c === 'object') { if (c.pill) { const s = document.createElement('span'); s.className = 'u-pill u-st-' + c.pill.replace(/ /g, '-'); s.textContent = c.pill; td.appendChild(s); } else { td.textContent = c.t; if (c.n) td.className = 'n'; if (c.neg) td.style.color = 'var(--bad)'; if (c.span) td.colSpan = c.span; } } else td.textContent = c == null ? '' : c; }); if (cls === 'u-tot' || cls === 'u-grp') r.style.fontWeight = '600'; if (r.cells.length === 12) { r.cells[6].style.whiteSpace = 'nowrap'; r.cells[11].style.minWidth = '320px'; r.cells[11].style.fontSize = '12px'; } out.push(r); };
    const num = (v, f) => ({t: f(v), n: 1, neg: v < 0});
    const totRow = t => tr([t.label, '', '', '', '', num(t.sv, m2), '', {t: m0(t.m), n: 1}, {t: m2(t.mp), n: 1}, num(t.net, m2), {t: t.be == null ? 'never' : d3.format(',')(t.be), n: 1}, `${m0(t.net * a.V)} over ${V} vehicles`], 'u-tot');
    a.G.forEach(g => {
      tr([{t: g.label, span: 12}], 'u-grp');
      g.rs.forEach(r => tr([r.part, {pill: r.basis === 'Estimate' || /estimated/.test(r.basis) ? 'Estimate' : 'Starway quote'}, {t: d3.format(',~r')(r.qty_per_atv), n: 1}, {t: m2(r.cnc_unit), n: 1}, {t: m2(r.cast_unit), n: 1}, num(r.sv, m2),
        `(${m2(r.cnc_unit)} − ${m2(r.cast_unit)}) × ${r.qty_per_atv}`, {t: m0(r.m), n: 1}, {t: m2(r.mp), n: 1}, num(r.net, m2), {t: r.be == null ? 'never' : d3.format(',')(r.be), n: 1}, r.basis + '. ' + r.note]));
      totRow({...g, label: 'Subtotal'});
    });
    totRow(a.plan); totRow(a.all);
    tb.replaceChildren(...out);
  });
})();
