"use client";
// Inventory by category: units (and value) of finished products per category,
// with warehouse, category and condition filters. Clicking a category row in the
// table opens its breakdown right there: by warehouse, and by SKU (white, black,
// utility, demo...). Clicking a category bar opens the same row and scrolls to it.
import { Fragment, useEffect, useMemo, useState } from "react";
import { Panel, Select } from "./ui";
import { HBars, Legend, ChartState, type Part } from "./charts";
import { money, int } from "@/lib/format";
import { toStock, totals, groupBy, CONDITIONS, type Stock } from "@/lib/inventory";
import type { Row } from "@/lib/format";
import { WH6 } from "./SpareParts";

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

// Filter and open-row state, shared by the charts and the table when they sit in different
// places on the page (the page calls useInvState once and passes it to both).
export function useInvState() {
  const [wh, setWh] = useState("");
  const [cat, setCat] = useState("");
  const [cond, setCond] = useState("");
  const [open, setOpen] = useState<string[]>([]);
  const [scrollTo, setScrollTo] = useState("");
  return { wh, setWh, cat, setCat, cond, setCond, open, setOpen, scrollTo, setScrollTo };
}
export type InvState = ReturnType<typeof useInvState>;

export function InventoryByCategory({ data, state, view = "all" }: { data: { status: string; error?: string; rows: Row[] }; state?: InvState; view?: "charts" | "table" | "all" }) {
  // Same 6 warehouses as the inventory value at the top of the page.
  const all = useMemo(() => toStock(data.rows.filter((r) => WH6.includes(String(r.Warehouse)))), [data.rows]);
  const own = useInvState();
  const { wh, setWh, cat, setCat, cond, setCond, open, setOpen, scrollTo, setScrollTo } = state ?? own;
  const toggleOpen = (c: string) => setOpen((o) => (o.includes(c) ? o.filter((x) => x !== c) : [...o, c]));
  // A bar click opens that category in the table and brings it into view.
  const showInTable = (c: string) => { setOpen((o) => (o.includes(c) ? o : [...o, c])); setScrollTo(c); };
  useEffect(() => {
    if (!scrollTo) return;
    const el = document.getElementById("inv-row-" + encodeURIComponent(scrollTo));
    if (el) el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: no-preference)").matches ? "smooth" : "auto", block: "start" });
    if (el) setScrollTo("");
  }, [scrollTo, setScrollTo]);

  const warehouses = useMemo(() => [...new Set(all.map((x) => x.warehouse))].sort(), [all]);
  const inWh = all.filter((x) => (!wh || x.warehouse === wh) && (!cond || x.condition === cond));
  const byCat = [...groupBy(inWh, (x) => x.category)].map(([c, xs]) => ({ c, xs, t: totals(xs) }))
    .filter((g) => g.t.onHand !== 0 || g.t.incoming !== 0 || g.t.committed !== 0).sort((a, b) => b.t.onHand - a.t.onHand);
  const categories = useMemo(() => [...new Set(all.map((x) => x.category))].sort(), [all]);
  const sel = inWh.filter((x) => !cat || x.category === cat);

  const byWh = [...groupBy(all.filter((x) => (!cat || x.category === cat) && (!cond || x.condition === cond)), (x) => x.warehouse)]
    .map(([w, xs]) => ({ w, xs, onHand: totals(xs).onHand })).filter((g) => g.onHand > 0).sort((a, b) => b.onHand - a.onHand);

  const conds = CONDITIONS.filter((c) => inWh.some((x) => x.condition === c));
  const catRows = byCat.filter((g) => g.t.onHand > 0);

  const chartsView = (
    <Panel id="inventory" title="Finished products: units on hand"
      sub="Finished products in Zoho Inventory. The charts follow the filters; click a category bar to open it in the table further down.">
      <div className="filters">
        <Select label="Warehouse" value={wh} onChange={setWh} options={[{ value: "", label: "All warehouses" }, ...warehouses.map((w) => ({ value: w, label: w }))]} />
        <Select label="Category" value={cat} onChange={setCat} options={[{ value: "", label: "All categories" }, ...categories.map((c) => ({ value: c, label: c }))]} />
        <Select label="Condition" value={cond} onChange={setCond} options={[{ value: "", label: "New and demo" }, ...CONDITIONS.map((c) => ({ value: c, label: c }))]} />
        {(wh || cat || cond) && <button type="button" className="inv-pick" onClick={() => { setWh(""); setCat(""); setCond(""); }}>Clear filters</button>}
      </div>
      <ChartState status={data.status} error={data.error} empty={data.status === "ok" && !sel.length} />
      {data.status === "ok" && <>
        <div className="grid2">
          <Panel title="Units on hand by category" sub="Split by condition. Click a bar to see that category in the table below.">
            <Legend items={conds.map((c) => ({ name: c, color: COND_COLOR[c] }))} />
            <HBars label="Units on hand by category, split by condition" onPick={showInTable} picked={cat || undefined}
              parts={conds.map((c) => ({ name: c, color: COND_COLOR[c] }))} fmt={int}
              sideNote={(i) => `${int(catRows[i].t.onHand)} on hand · ${int(catRows[i].t.available)} available`}
              rows={catRows.map((g) => ({ label: g.c, values: conds.map((c) => totals(g.xs.filter((x) => x.condition === c)).onHand) }))} />
          </Panel>
          <Panel title={cat ? `Where the ${cat} units are` : "Units on hand by warehouse"} sub="Available for sale vs committed to open orders. Click a bar to filter by that warehouse.">
            <Legend items={SPLIT} />
            <HBars label="Units on hand by warehouse, available vs committed" parts={SPLIT} fmt={int}
              onPick={(w) => setWh((cur) => (cur === w ? "" : w))} picked={wh || undefined}
              rows={byWh.map((g) => ({ label: g.w, values: split(g.xs) }))} />
          </Panel>
        </div>
      </>}
    </Panel>
  );
  const tableView = (
    <Panel id="inventory-table" title="Finished products by category" sub="Click a category to see it by warehouse and by SKU (new, demo, utility and so on).">
      <div className="filters">
        <Select label="Warehouse" value={wh} onChange={setWh} options={[{ value: "", label: "All warehouses" }, ...warehouses.map((w) => ({ value: w, label: w }))]} />
        {wh && <button type="button" className="inv-pick" onClick={() => setWh("")}>Clear filter</button>}
      </div>
      <ChartState status={data.status} error={data.error} />
      {data.status === "ok" && <>
        <div className="scroll"><table className="table">
          <thead><tr><th>Category</th><th className="num">On hand</th><th className="num">Committed</th><th className="num">Available</th><th className="num">Incoming</th><th className="num">Demo / other</th><th className="num">SKUs</th><th className="num">Value at cost</th></tr></thead>
          <tbody>{byCat.map((g) => { const isOpen = open.includes(g.c); return <Fragment key={g.c}>
            <tr id={"inv-row-" + encodeURIComponent(g.c)} className={`clickable${isOpen ? " is-picked" : ""}`} onClick={() => toggleOpen(g.c)}
              tabIndex={0} aria-expanded={isOpen} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleOpen(g.c); } }}>
              <td>{isOpen ? "▾ " : "▸ "}{g.c}</td><td className="num">{int(g.t.onHand)}</td><td className="num">{int(g.t.committed)}</td>
              <td className={`num${g.t.available < 0 ? " neg" : ""}`}>{int(g.t.available)}</td><td className="num">{int(g.t.incoming)}</td>
              <td className="num">{int(totals(g.xs.filter((x) => x.condition !== "New")).onHand)}</td><td className="num">{int(g.t.skus)}</td>
              <td className="num">{money(g.t.value)}</td></tr>
            {isOpen && <tr className="inv-detail"><td colSpan={8}><Breakdown xs={g.xs} /></td></tr>}
          </Fragment>; })}
            {byCat.length > 1 && (() => { const a = totals(byCat.flatMap((g) => g.xs)); return <tr className="total"><td><b>Total</b></td>
              <td className="num"><b>{int(a.onHand)}</b></td><td className="num">{int(a.committed)}</td><td className="num">{int(a.available)}</td>
              <td className="num">{int(a.incoming)}</td><td className="num">{int(totals(byCat.flatMap((g) => g.xs).filter((x) => x.condition !== "New")).onHand)}</td>
              <td className="num">{int(a.skus)}</td><td className="num"><b>{money(a.value)}</b></td></tr>; })()}
          </tbody>
        </table></div>
      </>}
    </Panel>
  );
  if (view === "charts") return chartsView;
  if (view === "table") return tableView;
  return <>{chartsView}{tableView}</>;
}

// The breakdown under an opened category row: by warehouse, then by SKU.
function Breakdown({ xs }: { xs: Stock[] }) {
  const byWh = [...groupBy(xs, (x) => x.warehouse)].map(([w, ys]) => ({ w, t: totals(ys) }))
    .filter((r) => r.t.onHand || r.t.committed || r.t.incoming).sort((a, b) => b.t.onHand - a.t.onHand);
  const bySku = [...groupBy(xs, (x) => x.itemId)].map(([, ys]) => ({ x: ys[0], ys, t: totals(ys) }))
    .filter((r) => r.t.onHand || r.t.committed || r.t.incoming).sort((a, b) => b.t.onHand - a.t.onHand);
  return <div className="inv-break">
    <div>
      <h3>By warehouse</h3>
      <table className="table"><thead><tr><th>Warehouse</th><th className="num">On hand</th><th className="num">Committed</th><th className="num">Available</th><th className="num">Incoming</th></tr></thead>
        <tbody>{byWh.map((r) => <tr key={r.w}><td>{r.w}</td><td className="num">{int(r.t.onHand)}</td><td className="num">{int(r.t.committed)}</td>
          <td className={`num${r.t.available < 0 ? " neg" : ""}`}>{int(r.t.available)}</td><td className="num">{int(r.t.incoming)}</td></tr>)}</tbody></table>
    </div>
    <div>
      <h3>By SKU</h3>
      <table className="table"><thead><tr><th>SKU</th><th>Condition</th><th className="num">On hand</th><th className="num">Committed</th><th className="num">Available</th><th className="num">Incoming</th><th className="num">Value</th></tr></thead>
        <tbody>{bySku.map((r) => <tr key={r.x.itemId}>
          <td><a href={ZOHO_ITEM + r.x.itemId} target="_blank" rel="noopener noreferrer">{r.x.item}</a>
            <div className="wh">{r.x.sku}{r.ys.some((y) => y.onHand) ? " · " + r.ys.filter((y) => y.onHand).sort((a, b) => b.onHand - a.onHand).map((y) => `${short(y.warehouse)} ${int(y.onHand)}`).join(", ") : ""}</div></td>
          <td><span className={`pill ${r.x.condition === "New" ? "new" : r.x.condition === "Demo" ? "demo" : "other"}`}>{r.x.condition}</span></td>
          <td className="num">{int(r.t.onHand)}</td><td className="num">{int(r.t.committed)}</td>
          <td className={`num${r.t.available < 0 ? " neg" : ""}`}>{int(r.t.available)}</td><td className="num">{int(r.t.incoming)}</td>
          <td className="num">{money(r.t.value)}</td></tr>)}</tbody></table>
    </div>
  </div>;
}
