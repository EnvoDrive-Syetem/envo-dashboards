"use client";
// Inventory by category: units (and value) of finished products per category,
// with warehouse and category filters. Picking a category (bar, row or filter)
// opens its SKU breakdown: each SKU's condition (new, demo...), where it sits
// and how much of it is free to sell.
import { useMemo, useState } from "react";
import { Panel, Select, Tile } from "./ui";
import { HBars, Legend, ChartState, type Part } from "./charts";
import { money, int } from "@/lib/format";
import { toStock, totals, groupBy, CONDITIONS, type Stock } from "@/lib/inventory";
import type { Row } from "@/lib/format";

const COND_COLOR: Record<string, string> = { New: "var(--c1)", Demo: "var(--c2)", "Older model": "var(--c3)", Prototype: "var(--muted-mark)" };
const SPLIT: Part[] = [{ name: "Available for sale", color: "var(--ok)" }, { name: "Committed to orders", color: "var(--warn)" }];
const ZOHO_ITEM = "https://inventory.zoho.com/app/695288197#/inventory/items/";

// On hand split into what's free and what's held for orders (over-committed stock shows as all committed).
const split = (xs: Stock[]) => {
  const t = totals(xs), onHand = Math.max(0, t.onHand);
  const committed = Math.min(onHand, Math.max(0, onHand - Math.max(0, t.available)));
  return [onHand - committed, committed];
};
const short = (w: string) => w.replace("Canada Envo Drive Systems BC", "1610 Ingleton BC").replace(/^Canada /, "").replace(/^USA /, "US ");

export function InventoryByCategory({ data }: { data: { status: string; error?: string; rows: Row[] } }) {
  const all = useMemo(() => toStock(data.rows), [data.rows]);
  const [wh, setWh] = useState("");
  const [cat, setCat] = useState("");
  const [cond, setCond] = useState("");

  const warehouses = useMemo(() => [...new Set(all.map((x) => x.warehouse))].sort(), [all]);
  const inWh = all.filter((x) => (!wh || x.warehouse === wh) && (!cond || x.condition === cond));
  const byCat = [...groupBy(inWh, (x) => x.category)].map(([c, xs]) => ({ c, xs, t: totals(xs) }))
    .filter((g) => g.t.onHand !== 0 || g.t.incoming !== 0 || g.t.committed !== 0).sort((a, b) => b.t.onHand - a.t.onHand);
  const categories = useMemo(() => [...new Set(all.map((x) => x.category))].sort(), [all]);
  const sel = inWh.filter((x) => !cat || x.category === cat);
  const t = totals(sel);
  const demo = totals(sel.filter((x) => x.condition !== "New")).onHand;
  const pick = (c: string) => setCat((cur) => (cur === c ? "" : c));

  const byWh = [...groupBy(all.filter((x) => (!cat || x.category === cat) && (!cond || x.condition === cond)), (x) => x.warehouse)]
    .map(([w, xs]) => ({ w, xs, onHand: totals(xs).onHand })).filter((g) => g.onHand > 0).sort((a, b) => b.onHand - a.onHand);

  // SKU breakdown of the picked category
  const skus = cat ? [...groupBy(sel, (x) => x.itemId)].map(([, xs]) => ({ x: xs[0], xs, t: totals(xs) }))
    .filter((s) => s.t.onHand !== 0 || s.t.incoming !== 0 || s.t.committed !== 0).sort((a, b) => b.t.onHand - a.t.onHand) : [];
  const conds = CONDITIONS.filter((c) => inWh.some((x) => x.condition === c));
  const catRows = byCat.filter((g) => g.t.onHand > 0);
  const skuRows = skus.filter((s) => s.t.onHand > 0 || s.t.committed > 0);

  return (
    <Panel id="inventory" title="Inventory by category: units and value"
      sub="Finished products in Zoho Inventory, per SKU and warehouse. Click a category bar or row to see its SKUs (new, demo, utility and so on).">
      <div className="filters">
        <Select label="Warehouse" value={wh} onChange={setWh} options={[{ value: "", label: "All warehouses" }, ...warehouses.map((w) => ({ value: w, label: w }))]} />
        <Select label="Category" value={cat} onChange={setCat} options={[{ value: "", label: "All categories" }, ...categories.map((c) => ({ value: c, label: c }))]} />
        <Select label="Condition" value={cond} onChange={setCond} options={[{ value: "", label: "New and demo" }, ...CONDITIONS.map((c) => ({ value: c, label: c }))]} />
        {(wh || cat || cond) && <button type="button" className="inv-pick" onClick={() => { setWh(""); setCat(""); setCond(""); }}>Clear filters</button>}
      </div>
      <ChartState status={data.status} error={data.error} empty={data.status === "ok" && !sel.length} />
      {data.status === "ok" && <>
        <div className="tiles">
          <Tile label={cat ? `${cat}: units on hand` : "Units on hand"} big={int(t.onHand)} note={<><b>{int(t.skus)}</b> SKUs{wh ? ` in ${short(wh)}` : " across all warehouses"}</>} />
          <Tile label="Available for sale" big={int(t.available)} tone={t.available < 0 ? "bad" : ""} note={<><b>{int(t.committed)}</b> committed to open orders</>} />
          <Tile label="Incoming" big={int(t.incoming)} note="On purchase orders and transfers not yet received" />
          <Tile label="Value at cost" big={money(t.value)} note="On hand × unit cost" />
          <Tile label="Demo and other non-new units" big={int(demo)} note={<><b>{int(t.onHand - demo)}</b> brand new</>} />
        </div>

        <div className="grid2">
          <Panel title="Units on hand by category" sub="Split by condition. Click a bar to open its SKUs.">
            <Legend items={conds.map((c) => ({ name: c, color: COND_COLOR[c] }))} />
            <HBars label="Units on hand by category, split by condition" onPick={pick} picked={cat || undefined}
              parts={conds.map((c) => ({ name: c, color: COND_COLOR[c] }))} fmt={int}
              sideNote={(i) => `${int(catRows[i].t.onHand)} · ${money(catRows[i].t.value)}`}
              rows={catRows.map((g) => ({ label: g.c, values: conds.map((c) => totals(g.xs.filter((x) => x.condition === c)).onHand) }))} />
          </Panel>
          <Panel title={cat ? `Where the ${cat} units are` : "Units on hand by warehouse"} sub="Available for sale vs committed to open orders. Click a bar to filter by that warehouse.">
            <Legend items={SPLIT} />
            <HBars label="Units on hand by warehouse, available vs committed" parts={SPLIT} fmt={int}
              onPick={(w) => setWh((cur) => (cur === w ? "" : w))} picked={wh || undefined}
              rows={byWh.map((g) => ({ label: g.w, values: split(g.xs) }))} />
          </Panel>
        </div>

        {cat && <section className="panel" id="inventory-skus">
          <div className="panel-head"><h2>{cat}: every SKU{wh ? ` in ${short(wh)}` : ""}</h2>
            <button type="button" className="inv-pick" onClick={() => setCat("")}>Back to all categories</button></div>
          <p className="sub">{int(t.onHand)} units on hand in {skus.length} SKUs. Bars show what is free to sell and what is held for orders.</p>
          <Legend items={SPLIT} />
          <HBars label={`${cat} units on hand by SKU, available vs committed`} parts={SPLIT} fmt={int}
            sideNote={(i) => int(skuRows[i].t.onHand) + (skuRows[i].t.available < 0 ? ` (${int(-skuRows[i].t.available)} short)` : "")}
            rows={skuRows.map((s) => ({ label: s.x.item, values: split(s.xs) }))} />
          <div className="scroll"><table className="table">
            <thead><tr><th>SKU</th><th>Condition</th><th>Where</th><th className="num">On hand</th><th className="num">Committed</th><th className="num">Available</th><th className="num">Incoming</th><th className="num">Value</th></tr></thead>
            <tbody>{skus.map((s) => <tr key={s.x.itemId}>
              <td><a href={ZOHO_ITEM + s.x.itemId} target="_blank" rel="noopener noreferrer">{s.x.item}</a><div className="wh">{s.x.sku}</div></td>
              <td><span className={`pill ${s.x.condition === "New" ? "new" : s.x.condition === "Demo" ? "demo" : "other"}`}>{s.x.condition}</span></td>
              <td className="wh">{s.xs.filter((x) => x.onHand !== 0).sort((a, b) => b.onHand - a.onHand).map((x) => `${short(x.warehouse)} ${int(x.onHand)}`).join(" · ") || "—"}</td>
              <td className="num">{int(s.t.onHand)}</td><td className="num">{int(s.t.committed)}</td>
              <td className={`num${s.t.available < 0 ? " neg" : ""}`}>{int(s.t.available)}</td>
              <td className="num">{int(s.t.incoming)}</td><td className="num">{money(s.t.value)}</td></tr>)}</tbody>
          </table></div>
        </section>}

        <div className="scroll"><table className="table">
          <thead><tr><th>Category</th><th className="num">On hand</th><th className="num">Committed</th><th className="num">Available</th><th className="num">Incoming</th><th className="num">Demo / other</th><th className="num">SKUs</th><th className="num">Value at cost</th></tr></thead>
          <tbody>{byCat.map((g) => <tr key={g.c} className={`clickable${g.c === cat ? " is-picked" : ""}`} onClick={() => pick(g.c)}
            tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(g.c); } }}>
            <td>{g.c === cat ? "▾ " : "▸ "}{g.c}</td><td className="num">{int(g.t.onHand)}</td><td className="num">{int(g.t.committed)}</td>
            <td className={`num${g.t.available < 0 ? " neg" : ""}`}>{int(g.t.available)}</td><td className="num">{int(g.t.incoming)}</td>
            <td className="num">{int(totals(g.xs.filter((x) => x.condition !== "New")).onHand)}</td><td className="num">{int(g.t.skus)}</td>
            <td className="num">{money(g.t.value)}</td></tr>)}
            {byCat.length > 1 && (() => { const a = totals(byCat.flatMap((g) => g.xs)); return <tr className="total"><td><b>Total</b></td>
              <td className="num"><b>{int(a.onHand)}</b></td><td className="num">{int(a.committed)}</td><td className="num">{int(a.available)}</td>
              <td className="num">{int(a.incoming)}</td><td className="num">{int(totals(byCat.flatMap((g) => g.xs).filter((x) => x.condition !== "New")).onHand)}</td>
              <td className="num">{int(a.skus)}</td><td className="num"><b>{money(a.value)}</b></td></tr>; })()}
          </tbody>
        </table></div>
      </>}
    </Panel>
  );
}
