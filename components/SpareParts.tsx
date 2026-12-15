"use client";
// Spare parts by category: value of the spare parts in Zoho Inventory, per short category
// (batteries, motors, controllers, accessories...). The category is set in Zoho Analytics
// ("Spare Parts by Warehouse Qry"); Snowkart, Veemo and UPT parts (held at MXUS) and all
// vehicles are left out there. Click a category to see its biggest SKUs.
import { Fragment, useMemo, useState } from "react";
import { Panel, Select, Tile } from "./ui";
import { HBars, ChartState } from "./charts";
import { money, int, num, type Row } from "@/lib/format";

const ZOHO_ITEM = "https://inventory.zoho.com/app/695288197#/inventory/items/";
// Display order; anything new from Zoho goes after these.
const ORDER = ["Batteries & chargers", "Motors", "Controllers & electrical", "Wheels, tires & tubes", "Brakes & drivetrain",
  "Frame, fork & body", "Accessories", "Moonbike parts", "Conversion kits", "Other parts"];
const short = (w: string) => w.replace("Canada Envo Drive Systems BC", "1610 Envo BC").replace(/^Canada /, "").replace(/^USA /, "US ");

type P = { cat: string; itemId: string; sku: string; item: string; wh: string; qty: number; value: number };
type T = { skus: number; qty: number; onHand: number; below: number; belowLines: number; net: number };
function tot(xs: P[]): T {
  const t = { skus: new Set(xs.filter((x) => x.qty > 0).map((x) => x.itemId)).size, qty: 0, onHand: 0, below: 0, belowLines: 0, net: 0 };
  for (const x of xs) {
    t.net += x.value;
    if (x.qty > 0) { t.qty += x.qty; t.onHand += x.value; } else if (x.value < 0) { t.below += x.value; t.belowLines++; }
  }
  return t;
}

export function SpareParts({ data }: { data: { status: string; error?: string; rows: Row[] } }) {
  const all = useMemo<P[]>(() => data.rows.map((r) => ({
    cat: String(r.Category ?? "Other parts"), itemId: String(r.ItemID ?? ""), sku: String(r.SKU ?? ""), item: String(r.Item ?? "").replace(/&amp;/g, "&"),
    wh: String(r.Warehouse ?? ""), qty: num(r.OnHand) || 0, value: num(r.Value) || 0,
  })), [data.rows]);
  const [wh, setWh] = useState("");
  const [open, setOpen] = useState<string[]>([]);
  const toggle = (c: string) => setOpen((o) => (o.includes(c) ? o.filter((x) => x !== c) : [...o, c]));

  const warehouses = useMemo(() => [...new Set(all.map((x) => x.wh))].sort(), [all]);
  const sel = all.filter((x) => !wh || x.wh === wh);
  const cats = [...new Set(sel.map((x) => x.cat))].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
  const byCat = cats.map((c) => ({ c, xs: sel.filter((x) => x.cat === c), t: tot(sel.filter((x) => x.cat === c)) }))
    .filter((g) => g.t.onHand !== 0 || g.t.below !== 0);
  const t = tot(sel);
  const bars = byCat.filter((g) => g.t.onHand > 0).sort((a, b) => b.t.onHand - a.t.onHand);

  return (
    <Panel id="spare-parts" title="Spare parts by category: value at cost"
      sub="Spare parts in Zoho Inventory at Envo (1610), 3PL BC, Toronto, LA, Detroit, Poland and France, valued at unit cost. Vehicles are left out, and so are Snowkart, Veemo and UPT parts, which are held at MXUS. Moonbike parts are their own category. Click a category to see its biggest SKUs.">
      <div className="filters">
        <Select label="Warehouse" value={wh} onChange={setWh} options={[{ value: "", label: "All warehouses" }, ...warehouses.map((w) => ({ value: w, label: w }))]} />
        {wh && <button type="button" className="inv-pick" onClick={() => setWh("")}>Clear filter</button>}
      </div>
      <ChartState status={data.status} error={data.error} empty={data.status === "ok" && !sel.length} />
      {data.status === "ok" && sel.length > 0 && <>
        <div className="tiles">
          <Tile label="Spare parts value, net" big={money(t.net)} note={wh ? `In ${short(wh)}` : "All 7 warehouses, stock on hand minus lines below zero"} />
          <Tile label="Stock on hand at cost" big={money(t.onHand)} note={<><b>{int(t.qty)}</b> units, <b>{int(t.skus)}</b> SKUs</>} />
          <Tile label="Lines below zero" big={money(t.below)} tone={t.belowLines ? "warn" : ""}
            note={<><b>{int(t.belowLines)}</b> item and warehouse lines sold or moved without stock booked</>} />
        </div>

        <Panel title="Stock on hand at cost, by category" sub="Click a bar to open that category in the table below.">
          <HBars label="Spare parts stock on hand at cost by category" fmt={money} onPick={(c) => setOpen((o) => (o.includes(c) ? o : [...o, c]))}
            parts={[{ name: "Stock on hand", color: "var(--c1)" }]} rows={bars.map((g) => ({ label: g.c, values: [g.t.onHand] }))} />
        </Panel>

        <div className="scroll"><table className="table">
          <thead><tr><th>Category</th><th className="num">SKUs</th><th className="num">Units</th><th className="num">On hand at cost</th><th className="num">Below zero</th><th className="num">Net value</th></tr></thead>
          <tbody>{byCat.map((g) => { const isOpen = open.includes(g.c); return <Fragment key={g.c}>
            <tr className={`clickable${isOpen ? " is-picked" : ""}`} onClick={() => toggle(g.c)} tabIndex={0} aria-expanded={isOpen}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(g.c); } }}>
              <td>{isOpen ? "▾ " : "▸ "}{g.c}</td><td className="num">{int(g.t.skus)}</td><td className="num">{int(g.t.qty)}</td>
              <td className="num">{money(g.t.onHand)}</td><td className={`num${g.t.below < 0 ? " neg" : ""}`}>{g.t.belowLines ? money(g.t.below) : "—"}</td>
              <td className={`num${g.t.net < 0 ? " neg" : ""}`}><b>{money(g.t.net)}</b></td></tr>
            {isOpen && <tr className="inv-detail"><td colSpan={6}><TopSkus xs={g.xs} /></td></tr>}
          </Fragment>; })}
            <tr className="total"><td><b>Total</b></td><td className="num">{int(t.skus)}</td><td className="num">{int(t.qty)}</td>
              <td className="num"><b>{money(t.onHand)}</b></td><td className="num neg">{money(t.below)}</td><td className="num"><b>{money(t.net)}</b></td></tr>
          </tbody>
        </table></div>
      </>}
    </Panel>
  );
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
      <table className="table"><thead><tr><th>Item</th><th className="num">Units</th><th className="num">Below zero</th><th className="num">Net value</th></tr></thead>
        <tbody>{shown.map((r) => <tr key={r.x.itemId}>
          <td><a href={ZOHO_ITEM + r.x.itemId} target="_blank" rel="noopener noreferrer">{r.x.item}</a>
            <div className="wh">{r.x.sku} · {r.ys.slice().sort((a, b) => b.qty - a.qty).map((y) => `${short(y.wh)} ${int(y.qty)}`).join(", ")}</div></td>
          <td className="num">{int(r.t.qty)}</td><td className={`num${r.t.below < 0 ? " neg" : ""}`}>{r.t.belowLines ? money(r.t.below) : "—"}</td>
          <td className={`num${r.t.net < 0 ? " neg" : ""}`}>{money(r.t.net)}</td></tr>)}</tbody></table>
    </div>
  </div>;
}

// Total inventory value at cost: finished products (sc_stock) plus spare parts (sc_parts),
// for the same 7 warehouses, side by side and by warehouse.
export const WH7 = ["Canada Envo Drive Systems BC", "Canada 3PL BC", "Canada 3PL Toronto", "USA 3PL LA", "USA 3PL Detroit", "Poland 3PL", "France 3PL"];
export function InventoryTotal({ stock, parts }: { stock: { status: string; error?: string; rows: Row[] }; parts: { status: string; error?: string; rows: Row[] } }) {
  const rows = WH7.map((w) => {
    const finished = stock.rows.filter((r) => r.Warehouse === w).reduce((s, r) => s + (num(r.StockValue) || 0), 0);
    const sp = parts.rows.filter((r) => r.Warehouse === w).reduce((s, r) => s + (num(r.Value) || 0), 0);
    return { w, finished, sp, total: finished + sp };
  }).filter((r) => r.finished || r.sp).sort((a, b) => b.total - a.total);
  const f = rows.reduce((s, r) => s + r.finished, 0), p = rows.reduce((s, r) => s + r.sp, 0), t = f + p;
  const pct = (v: number) => (t ? `${Math.round((100 * v) / t)}%` : "—");
  const ready = stock.status === "ok" && parts.status === "ok";
  return (
    <Panel id="inventory-total" title="Total inventory value at cost: finished products and spare parts"
      sub="Zoho Inventory stock at unit cost in Envo (1610), 3PL BC, Toronto, LA, Detroit, Poland and France. Lines below zero are netted in.">
      <ChartState status={stock.status !== "ok" ? stock.status : parts.status} error={stock.error || parts.error} />
      {ready && <>
        <div className="tiles">
          <Tile label="Total inventory value" big={money(t)} note="Finished products plus spare parts" />
          <Tile label="Finished products" big={money(f)} note={<><b>{pct(f)}</b> of the total</>} />
          <Tile label="Spare parts" big={money(p)} note={<><b>{pct(p)}</b> of the total</>} />
        </div>
        <div className="scroll"><table className="table">
          <thead><tr><th>Warehouse</th><th className="num">Finished products</th><th className="num">Spare parts</th><th className="num">Total</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.w}><td>{short(r.w)}</td><td className="num">{money(r.finished)}</td>
            <td className={`num${r.sp < 0 ? " neg" : ""}`}>{money(r.sp)}</td><td className="num">{money(r.total)}</td></tr>)}
            <tr className="total"><td><b>Total</b></td><td className="num"><b>{money(f)}</b></td><td className="num"><b>{money(p)}</b></td><td className="num"><b>{money(t)}</b></td></tr>
          </tbody>
        </table></div>
      </>}
    </Panel>
  );
}
