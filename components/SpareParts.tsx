"use client";
// Spare parts by category: value of the spare parts in Zoho Inventory, per short category
// (batteries, motors, controllers, accessories...). The category is set in Zoho Analytics
// ("Spare Parts by Warehouse Qry"); Snowkart, Veemo and UPT parts (held at MXUS) and all
// vehicles are left out there. Click a category to see its biggest SKUs.
import { Fragment, useMemo, useState } from "react";
import { Panel, Select } from "./ui";
import { HBars, ChartState } from "./charts";
import { money, int, num, type Row } from "@/lib/format";

const ZOHO_ITEM = "https://inventory.zoho.com/app/695288197#/inventory/items/";
// Display order; anything new from Zoho goes after these.
const ORDER = ["Batteries & chargers", "Motors", "Controllers & electrical", "Wheels, tires & tubes", "Brakes & drivetrain",
  "Frame, fork & body", "Accessories", "Moonbike parts", "Conversion kits", "Other parts"];
const short = (w: string) => w.replace("Canada Envo Drive Systems BC", "1610 Envo BC").replace(/^Canada /, "").replace(/^USA /, "US ");

type P = { cat: string; itemId: string; sku: string; item: string; wh: string; qty: number; value: number };
type T = { skus: number; qty: number; netQty: number; onHand: number; below: number; belowLines: number; net: number };
function tot(xs: P[]): T {
  const t = { skus: new Set(xs.filter((x) => x.qty > 0).map((x) => x.itemId)).size, qty: 0, netQty: 0, onHand: 0, below: 0, belowLines: 0, net: 0 };
  for (const x of xs) {
    t.net += x.value; t.netQty += x.qty;
    if (x.qty > 0) { t.qty += x.qty; t.onHand += x.value; } else if (x.value < 0) { t.below += x.value; t.belowLines++; }
  }
  return t;
}

// Warehouse filter and open rows, shared by the charts and the table (the page calls this once).
export function usePartsState() {
  const [wh, setWh] = useState("");
  const [open, setOpen] = useState<string[]>([]);
  return { wh, setWh, open, setOpen };
}
export type PartsState = ReturnType<typeof usePartsState>;

export function SpareParts({ data, state, view = "all" }: { data: { status: string; error?: string; rows: Row[] }; state?: PartsState; view?: "charts" | "table" | "all" }) {
  const all = useMemo<P[]>(() => data.rows.map((r) => ({
    cat: String(r.Category ?? "Other parts"), itemId: String(r.ItemID ?? ""), sku: String(r.SKU ?? ""), item: String(r.Item ?? "").replace(/&amp;/g, "&"),
    wh: String(r.Warehouse ?? ""), qty: num(r.OnHand) || 0, value: num(r.Value) || 0,
  })).filter((x) => WH6.includes(x.wh)), [data.rows]);
  const own = usePartsState();
  const { wh, setWh, open, setOpen } = state ?? own;
  const toggle = (c: string) => setOpen((o) => (o.includes(c) ? o.filter((x) => x !== c) : [...o, c]));
  const showInTable = (c: string) => {
    setOpen((o) => (o.includes(c) ? o : [...o, c]));
    setTimeout(() => document.getElementById("parts-row-" + encodeURIComponent(c))?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: no-preference)").matches ? "smooth" : "auto", block: "start" }), 50);
  };

  const warehouses = useMemo(() => [...new Set(all.map((x) => x.wh))].sort(), [all]);
  const sel = all.filter((x) => !wh || x.wh === wh);
  const cats = [...new Set(sel.map((x) => x.cat))].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  // Net values only: stock on hand at cost with lines below zero netted in, largest first.
  const byCat = cats.map((c) => ({ c, xs: sel.filter((x) => x.cat === c), t: tot(sel.filter((x) => x.cat === c)) }))
    .filter((g) => Math.round(g.t.net) !== 0).sort((a, b) => b.t.net - a.t.net);
  const t = tot(sel);
  const valueBars = byCat.filter((g) => g.t.net > 0);
  const unitBars = byCat.filter((g) => g.t.netQty > 0).sort((a, b) => b.t.netQty - a.t.netQty);
  // Net value per warehouse; warehouses below zero are left out of the chart (they stay in the tables).
  const whBars = WH6.map((w) => ({ w, v: all.filter((x) => x.wh === w).reduce((s, x) => s + x.value, 0) })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v);

  const chartsView = (
    <Panel id="spare-parts" title="Spare parts: net value and units"
      sub="Spare parts at Envo (1610), 3PL BC, Toronto, LA, Detroit and Poland, at unit cost with lines below zero netted in. Vehicles and the Snowkart, Veemo and UPT parts held at MXUS are left out. Click a category bar to open it in the table further down; click a warehouse bar to filter. Anything whose net value is below zero is left out of the charts but stays in the tables.">
      <div className="filters">
        <Select label="Warehouse" value={wh} onChange={setWh} options={[{ value: "", label: "All warehouses" }, ...warehouses.map((w) => ({ value: w, label: w }))]} />
        {wh && <button type="button" className="inv-pick" onClick={() => setWh("")}>Clear filter</button>}
      </div>
      <ChartState status={data.status} error={data.error} empty={data.status === "ok" && !sel.length} />
      {data.status === "ok" && all.length > 0 && <Panel title="Net value at cost, by warehouse">
        <HBars label="Spare parts net value at cost by warehouse" fmt={money} onPick={(w) => setWh((cur) => (cur === w ? "" : w))} picked={wh || undefined}
          parts={[{ name: "Net value", color: "var(--c4)" }]} rows={whBars.map((r) => ({ label: r.w, values: [r.v] }))} />
      </Panel>}
      {data.status === "ok" && sel.length > 0 && <div className="grid2">
        <Panel title="Net value at cost, by category">
          <HBars label="Spare parts net value at cost by category" fmt={money} onPick={showInTable}
            parts={[{ name: "Net value", color: "var(--c4)" }]} rows={valueBars.map((g) => ({ label: g.c, values: [g.t.net] }))} />
        </Panel>
        <Panel title="Net units, by category">
          <HBars label="Spare parts net units by category" fmt={int} onPick={showInTable}
            parts={[{ name: "Net units", color: "var(--c4)" }]} rows={unitBars.map((g) => ({ label: g.c, values: [g.t.netQty] }))} />
        </Panel>
      </div>}
    </Panel>
  );
  const tableView = (
    <Panel id="spare-parts-table" title={`Spare parts by category${wh ? `, ${short(wh)}` : ""}`} sub="Click a category to see its biggest SKUs.">
      <ChartState status={data.status} error={data.error} />
      {data.status === "ok" && sel.length > 0 && <div className="scroll"><table className="table">
        <thead><tr><th>Category</th><th className="num">Net value</th></tr></thead>
        <tbody>{byCat.map((g) => { const isOpen = open.includes(g.c); return <Fragment key={g.c}>
          <tr id={"parts-row-" + encodeURIComponent(g.c)} className={`clickable${isOpen ? " is-picked" : ""}`} onClick={() => toggle(g.c)} tabIndex={0} aria-expanded={isOpen}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(g.c); } }}>
            <td>{isOpen ? "\u25be " : "\u25b8 "}{g.c}</td>
            <td className={`num${g.t.net < 0 ? " neg" : ""}`}><b>{money(g.t.net)}</b></td></tr>
          {isOpen && <tr className="inv-detail"><td colSpan={2}><TopSkus xs={g.xs} /></td></tr>}
        </Fragment>; })}
          <tr className="total"><td><b>Total</b></td><td className="num"><b>{money(t.net)}</b></td></tr>
        </tbody>
      </table></div>}
    </Panel>
  );
  if (view === "charts") return chartsView;
  if (view === "table") return tableView;
  return <>{chartsView}{tableView}</>;
}

// The SKUs under an opened category: biggest value first, with where they are.
function TopSkus({ xs }: { xs: P[] }) {
  const m = new Map<string, P[]>();
  xs.forEach((x) => m.set(x.itemId, [...(m.get(x.itemId) || []), x]));
  const rows = [...m.values()].map((ys) => ({ x: ys[0], ys, t: tot(ys) })).sort((a, b) => Math.abs(b.t.net) - Math.abs(a.t.net));
  const shown = rows.slice(0, 25);
  return <div className="inv-break one">
    <div>
      <h3>Biggest SKUs{rows.length > shown.length ? ` (top ${shown.length} of ${rows.length})` : ""}</h3>
      <table className="table"><thead><tr><th>Item</th><th className="num">Net units</th><th className="num">Net value</th></tr></thead>
        <tbody>{shown.map((r) => <tr key={r.x.itemId}>
          <td><a href={ZOHO_ITEM + r.x.itemId} target="_blank" rel="noopener noreferrer">{r.x.item}</a>
            <div className="wh">{r.x.sku} · {r.ys.slice().sort((a, b) => b.qty - a.qty).map((y) => `${short(y.wh)} ${int(y.qty)}`).join(", ")}</div></td>
          <td className={`num${r.t.netQty < 0 ? " neg" : ""}`}>{int(r.t.netQty)}</td>
          <td className={`num${r.t.net < 0 ? " neg" : ""}`}>{money(r.t.net)}</td></tr>)}</tbody></table>
    </div>
  </div>;
}

// Total inventory value at cost: finished products (sc_stock) plus spare parts (sc_parts),
// for the same 6 warehouses (France 3PL left out at Shayan's request, 16 Dec).
export const WH6 = ["Canada Envo Drive Systems BC", "Canada 3PL BC", "Canada 3PL Toronto", "USA 3PL LA", "USA 3PL Detroit", "Poland 3PL"];
type DS = { status: string; error?: string; rows: Row[] };
// Inventory value in thousands, e.g. $1,722k.
export const kMoney = (v: number) => `${v < 0 ? "−" : ""}$${Math.round(Math.abs(v) / 1000).toLocaleString("en-US")}k`;
export function inventoryTotals(stock: DS, parts: DS) {
  const rows = WH6.map((w) => {
    const finished = stock.rows.filter((r) => r.Warehouse === w).reduce((s, r) => s + (num(r.StockValue) || 0), 0);
    const sp = parts.rows.filter((r) => r.Warehouse === w).reduce((s, r) => s + (num(r.Value) || 0), 0);
    return { w, finished, sp, total: finished + sp };
  }).filter((r) => r.finished || r.sp).sort((a, b) => b.total - a.total);
  // Rounded to the nearest $1k first, so finished + spare parts always add up to the total shown.
  const finished = Math.round(rows.reduce((s, r) => s + r.finished, 0) / 1000) * 1000, parts_ = Math.round(rows.reduce((s, r) => s + r.sp, 0) / 1000) * 1000;
  return { rows, finished, parts: parts_, total: finished + parts_, ready: stock.status === "ok" && parts.status === "ok" };
}
export function InventoryTotal({ stock, parts }: { stock: DS; parts: DS }) {
  const { rows, finished: f, parts: p, total: t, ready } = inventoryTotals(stock, parts);
  return (
    <Panel id="inventory-total" title="Inventory value by warehouse: finished products and spare parts"
      sub="Zoho Inventory stock at unit cost in Envo (1610), 3PL BC, Toronto, LA, Detroit and Poland. Lines below zero are netted in.">
      <ChartState status={stock.status !== "ok" ? stock.status : parts.status} error={stock.error || parts.error} />
      {ready && <div className="scroll"><table className="table">
        <thead><tr><th>Warehouse</th><th className="num">Finished products</th><th className="num">Spare parts</th><th className="num">Total</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.w}><td>{short(r.w)}</td><td className="num">{kMoney(r.finished)}</td>
          <td className={`num${r.sp < 0 ? " neg" : ""}`}>{kMoney(r.sp)}</td><td className="num">{kMoney(r.total)}</td></tr>)}
          <tr className="total"><td><b>Total</b></td><td className="num"><b>{kMoney(f)}</b></td><td className="num"><b>{kMoney(p)}</b></td><td className="num"><b>{kMoney(t)}</b></td></tr>
        </tbody>
      </table></div>}
    </Panel>
  );
}
