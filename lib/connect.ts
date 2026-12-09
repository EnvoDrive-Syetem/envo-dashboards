// Employee productivity straight from Zoho Connect (the team boards), so the
// Productivity page no longer depends on a manual upload into Zoho Analytics.
//
// The hourly job reads every card on the boards below, works out the same flags as
// the "EP Card Metrics" table in Zoho Analytics (on time, late, overdue buckets,
// stale, this week, last 4 weeks), and returns the two tables lib/epDerive.ts
// already turns into every employee and board view.
//
// Needs ZOHO_CONNECT_REFRESH_TOKEN: a Self Client refresh token (same client id and
// secret as ZOHO_REFRESH_TOKEN) with the scope ZohoPulse.tasks.READ. The token only
// sees boards its owner is a member of; boards it can't see are reported as missing.

const ACCOUNTS = process.env.ZOHO_ACCOUNTS_URL || "https://accounts.zoho.com";
const CONNECT = process.env.ZOHO_CONNECT_API_URL || "https://connect.zoho.com";
const SCOPE_ID = process.env.ZOHO_CONNECT_SCOPE_ID || "205165000000002002"; // Envo Drive Systems network
const TZ = "America/Vancouver";

/** The team boards counted on the Productivity page (names as shown there). */
export const EP_BOARDS = [
  "Customer and Technical Services",
  "Engineering and Product Development",
  "Finance and Accounting",
  "Management and Administration",
  "Marketing and Communications",
  "Product Management and Quality",
  "Sales and Business Development",
  "Supply Chain and Logistics",
  "Systems and IT",
];

const DAY = 86_400_000;
const VERY_OLD_DAYS = 180; // overdue longer than this counts as "very old", not as overdue
const STALE_DAYS = 14;     // open longer than this counts as stale

type Row = Record<string, string | number | null>;
type Task = Record<string, unknown> & { id: string };

// ---- access -------------------------------------------------------------
let token: { value: string; expires: number } | null = null;
async function accessToken(): Promise<string> {
  if (token && token.expires > Date.now() + 60_000) return token.value;
  const body = new URLSearchParams({
    refresh_token: process.env.ZOHO_CONNECT_REFRESH_TOKEN || "",
    client_id: process.env.ZOHO_CLIENT_ID || "",
    client_secret: process.env.ZOHO_CLIENT_SECRET || "",
    grant_type: "refresh_token",
  });
  const json = await (await fetch(`${ACCOUNTS}/oauth/v2/token`, { method: "POST", body })).json();
  if (!json.access_token) throw new Error(`Zoho Connect token refresh failed: ${json.error || "no token"}`);
  token = { value: json.access_token, expires: Date.now() + (json.expires_in || 3600) * 1000 };
  return token.value;
}

let nextCall = 0;
async function call(method: string, params: Record<string, string | number>): Promise<Record<string, unknown>> {
  const at = Math.max(Date.now(), nextCall);
  nextCall = at + 400; // gentle on Zoho: at most 2-3 calls a second
  if (at > Date.now()) await new Promise((r) => setTimeout(r, at - Date.now()));
  const qs = new URLSearchParams({ scopeID: SCOPE_ID, ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) });
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${CONNECT}/pulse/api/${method}?${qs}`, { headers: { Authorization: `Zoho-oauthtoken ${await accessToken()}` } });
    const text = await res.text();
    let json: Record<string, unknown> | null = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    const out = json?.[method] as Record<string, unknown> | undefined;
    if (res.ok && out && typeof out === "object") return out;
    if (attempt >= 3) throw new Error(`Zoho Connect ${method}: HTTP ${res.status} ${text.slice(0, 160)}`);
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
}

// ---- names and dates --------------------------------------------------------
const decode = (s: unknown) => String(s ?? "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"')
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
/** "Management &amp; Administration" -> "Management and Administration" (the names used in Zoho Analytics). */
export const boardName = (s: unknown) => decode(s).replace(/\s*&\s*/g, " and ");

const ymdFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
/** Calendar date in Vancouver, as YYYY-MM-DD. */
const ymd = (ms: number) => ymdFmt.format(new Date(ms));
/** Whole days from date a to date b (both YYYY-MM-DD). */
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
const monday = (d: string) => addDays(d, -((new Date(d).getUTCDay() + 6) % 7));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Same text Zoho Analytics returns for "Week Starting", e.g. "17 Mar, 2025 00:00:00". */
const zohoDay = (d: string) => `${d.slice(8, 10)} ${MONTHS[Number(d.slice(5, 7)) - 1]}, ${d.slice(0, 4)} 00:00:00`;

/** Vancouver's offset from UTC (ms) at a given moment. */
function tzOffset(ms: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "numeric",
    day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}

/** Connect gives the completion time as "03 Dec, 11:30 AM" (this year) or "04 Nov 2025, 02:36 PM". */
export function completedAt(text: unknown, todayYmd: string): number | null {
  const m = /^(\d{1,2}) ([A-Za-z]{3})(?: (\d{4}))?, (\d{1,2}):(\d{2}) ?(AM|PM)$/i.exec(String(text ?? "").trim());
  if (!m) return null;
  const mon = MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
  if (mon < 0) return null;
  let year = m[3] ? Number(m[3]) : Number(todayYmd.slice(0, 4));
  const hour = Number(m[4]) % 12 + (m[6].toUpperCase() === "PM" ? 12 : 0);
  const local = (y: number) => Date.UTC(y, mon, Number(m[1]), hour, Number(m[5]));
  if (!m[3] && ymd(local(year)) > todayYmd) year -= 1; // no year shown and in the future: it was last year
  const guess = local(year);
  return guess - tzOffset(guess);
}

// ---- reading the boards -----------------------------------------------------
export type Card = {
  id: string; board: string; title: string; priority: string; assignees: string[];
  created: number; due: number | null; completed: number | null; state: "Open" | "Completed";
};

function toCard(t: Task, todayYmd: string, done: boolean): Card | null {
  const assignees = ((t.assignees as { name?: string }[]) || []).map((a) => decode(a.name)).filter(Boolean);
  const created = Number(t.createdTime);
  if (!assignees.length || !created) return null; // unassigned cards belong to nobody's numbers
  const due = t.endDateLong ? Number(t.endDateLong) : null;
  const completed = done ? completedAt(t.completedTime, todayYmd) ?? created : null;
  return {
    id: String(t.id), board: boardName((t.partition as { name?: string })?.name), title: decode(t.title),
    priority: decode((t.taskPriority as { name?: string })?.name || t.priority || "None"), assignees,
    created, due, completed, state: done ? "Completed" : "Open",
  };
}

/** Every open and completed card on the productivity boards the token can see. */
export async function readCards(now = Date.now()): Promise<{ cards: Card[]; boards: string[]; missing: string[]; calls: number }> {
  const todayYmd = ymd(now);
  let calls = 0;
  const my = await call("myBoards", {}); calls++;
  const found = new Map<string, string>(); // board name -> id
  const walk = (list: unknown) => {
    for (const b of (list as Record<string, unknown>[]) || []) {
      if (b.type === "PROJECT" && b.status !== "INACTIVE") found.set(boardName(b.name), String(b.id));
      walk(b.subPartition);
    }
  };
  walk(my.boards);
  const boards = EP_BOARDS.filter((n) => found.has(n)), missing = EP_BOARDS.filter((n) => !found.has(n));

  const cards = new Map<string, Card>();
  for (const name of boards) {
    const boardId = found.get(name)!;
    // Open cards (every section), 500 per page.
    for (let page = 1; page <= 50; page++) {
      const r = await call("sectionTasks", { boardId, limit: 500, pageIndex: page }); calls++;
      for (const t of (r.tasks as Task[]) || []) { const c = toCard(t, todayYmd, false); if (c && c.board === name) cards.set(c.id, c); }
      if (String(r.fetchMore) !== "true") break;
    }
    // Completed cards, 30 per page until a page comes back empty.
    for (let page = 1; page <= 200; page++) {
      const r = await call("boardCompletedTasks", { boardId, pageIndex: page }); calls++;
      const list = (r.tasks as Task[]) || [];
      for (const t of list) { const c = toCard(t, todayYmd, true); if (c && c.board === name) cards.set(c.id, c); }
      if (!list.length) break;
    }
  }
  return { cards: [...cards.values()], boards, missing, calls };
}

// ---- the same flags as "EP Card Metrics" ---------------------------------------
/** One row per card per assignee, with the EP Card Metrics columns. */
export function cardMetrics(cards: Card[], now = Date.now()): Row[] {
  const today = ymd(now), thisMon = monday(today), l4wFrom = addDays(thisMon, -28);
  const rows: Row[] = [];
  for (const c of cards) {
    const recv = ymd(c.created), due = c.due ? ymd(c.due) : null, done = c.completed ? ymd(c.completed) : null;
    const isDone = c.state === "Completed", isOpen = c.state === "Open";
    const scored = isDone && !!due;
    const onTime = scored && done! <= due!, late = scored && done! > due!;
    const od = isOpen && due && due < today ? days(due, today) : 0;
    const veryOld = od > VERY_OLD_DAYS, overdue = od > 0 && !veryOld, over7 = od > 7 && !veryOld;
    const thisWeek = isDone && done! >= thisMon, l4w = isDone && done! >= l4wFrom && done! < thisMon;
    // On time / late in the last 4 weeks only score cards that were also due in that window.
    const l4wScored = l4w && !!due && due >= l4wFrom;
    const b = (x: boolean) => (x ? 1 : 0);
    for (const emp of c.assignees) rows.push({
      Employee: emp, Board: c.board, "Card Id": c.id, Priority: c.priority,
      "Received Date": recv, "Due Date": due, "Completed Date": done, "Overdue Days": od > 0 ? String(od) : null,
      Completed: b(isDone), "On Time": b(onTime), Late: b(late), "Scored On Time": b(scored), "No Due Date": b(isDone && !scored),
      Open: b(isOpen), Overdue: b(overdue), "Overdue Up To 7 Days": b(overdue && !over7), "Overdue Over 7 Days": b(over7),
      "Very Old Overdue": b(veryOld), "All Overdue": b(od > 0), "Not Overdue": b(isOpen && od === 0),
      Stale: b(isOpen && days(recv, today) > STALE_DAYS),
      "Completed This Week": b(thisWeek), "Completed Last 4 Weeks": b(l4w),
      "On Time Last 4 Weeks": b(onTime && l4wScored), "Late Last 4 Weeks": b(late && l4wScored),
      "Days To Close": isDone ? Math.round(((c.completed! - c.created) / DAY) * 100) / 100 : null,
      "Data As Of": today, "Week Starting": isDone ? zohoDay(monday(done!)) : null,
    });
  }
  return rows;
}

const SUMS = ["Completed", "Completed Last 4 Weeks", "Completed This Week", "On Time", "Late", "No Due Date", "Scored On Time",
  "On Time Last 4 Weeks", "Late Last 4 Weeks", "Open", "Not Overdue", "Overdue Up To 7 Days", "Overdue Over 7 Days",
  "Very Old Overdue", "All Overdue", "Stale"];

/** The two tables epDerive works from, shaped exactly like EP_BASE_SQL and EP_BASE_WEEK_SQL return them. */
export function epTables(metrics: Row[], now = Date.now()): { base: Row[]; weeks: Row[] } {
  const base = new Map<string, Row>(), weeks = new Map<string, Row>();
  const since = addDays(ymd(now), -84); // last 12 weeks
  for (const r of metrics) {
    const k = `${r.Employee}\u0000${r.Board}`;
    let g = base.get(k);
    if (!g) { g = { Employee: r.Employee, Board: r.Board, Cards: 0, DaysSum: 0, DaysN: 0, AsOf: r["Data As Of"] }; for (const s of SUMS) g[s] = 0; base.set(k, g); }
    (g.Cards as number)++;
    for (const s of SUMS) (g[s] as number) += Number(r[s]) || 0;
    if (r["Days To Close"] !== null) { (g.DaysSum as number) += Number(r["Days To Close"]); (g.DaysN as number)++; }
    if (r.Completed === 1 && monday(String(r["Completed Date"])) >= since) {
      const wk = String(r["Week Starting"]);
      const wkKey = `${k}\u0000${wk}`;
      let w = weeks.get(wkKey);
      if (!w) { w = { Employee: r.Employee, Board: r.Board, Week: wk, OnTime: 0, Late: 0, NoDue: 0, Completed: 0 }; weeks.set(wkKey, w); }
      (w.OnTime as number) += Number(r["On Time"]); (w.Late as number) += Number(r.Late);
      (w.NoDue as number) += Number(r["No Due Date"]); (w.Completed as number) += 1;
    }
  }
  for (const g of base.values()) g.DaysSum = Math.round((g.DaysSum as number) * 100) / 100;
  return { base: [...base.values()], weeks: [...weeks.values()] };
}

/** Read Connect and return everything the Productivity views need. */
export async function connectProductivity(now = Date.now()) {
  const { cards, boards, missing, calls } = await readCards(now);
  if (!cards.length) throw new Error("Zoho Connect returned no cards on the productivity boards");
  const metrics = cardMetrics(cards, now);
  return { ...epTables(metrics, now), cards: cards.length, rows: metrics.length, boards, missing, calls };
}
