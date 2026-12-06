import "server-only";
import { withSchool } from "./db";
import { RATE, RUNNING } from "./payroll";

// 29 Nov (Alfonso): Finance → Accounts, for the accountant. Month by month across the company's financial year:
//  - Income: money actually received. Card payments come from Stripe (the read-only copy in stripe_charges), less
//    refunds; payments recorded here some other way (an instalment marked paid by hand, a 1:1 or workshop paid outside
//    Stripe) are added so nothing is missed and nothing counts twice.
//  - Teacher costs: pay for the work done in that month (lessons at each teacher's rate, 1:1s and workshops), the same
//    rates Payroll uses, plus pay-run adjustments in the month the term ends, plus employer costs if set.
//  - Other costs: entered by hand on the page, once or monthly.
//  - Profit, and estimated Corporation Tax on the year's profit (19% / marginal relief / 25%).
// Months still to come show what's expected: instalments due, lessons timetabled, monthly costs.
// It's an estimate to help the accountant, not a tax return.

export type FinanceCfg = { yearEnd: number; vat: boolean; associated: number; employerPct: number };
export const DEFAULT_FINANCE: FinanceCfg = { yearEnd: 9, vat: false, associated: 0, employerPct: 0 };
export const COST_CATEGORIES = ["Software & subscriptions", "Card & bank fees", "Marketing & advertising", "Accountant & legal", "Insurance", "Equipment", "Office, phone & internet",
  "Other staff", "Training", "Travel", "Other"] as const;
export const VAT_THRESHOLD = 9_000_000; // £90,000 of taxable turnover in any rolling 12 months (since April 2024)

type Q = <T = Record<string, unknown>>(s: string, p?: unknown[]) => Promise<T[]>;

export async function financeCfg(q?: Q): Promise<FinanceCfg> {
  const run = async (qq: Q) => (await qq<{ value: Partial<FinanceCfg> }>(`select value from meet_kv where key = 'finance'`))[0]?.value ?? {};
  const v = await (q ? run(q) : withSchool(run)).catch(() => ({} as Partial<FinanceCfg>));
  const n = (x: unknown, lo: number, hi: number, d: number) => { const k = Number(x); return Number.isFinite(k) && k >= lo && k <= hi ? k : d; };
  return { yearEnd: Math.round(n(v.yearEnd, 1, 12, 9)), vat: !!v.vat, associated: Math.round(n(v.associated, 0, 50, 0)), employerPct: n(v.employerPct, 0, 50, 0) };
}
export async function saveFinanceCfg(c: FinanceCfg) {
  await withSchool((q) => q(`insert into meet_kv (school_id, key, value) values (current_school(), 'finance', $1) on conflict (school_id, key) do update set value = excluded.value, updated_at = now()`, [JSON.stringify(c)]));
}

/** Corporation Tax on a year's taxable profit (pence): 19% up to the lower limit, 25% from the upper limit, marginal relief
 *  between ((upper − profit) × 3/200 off the 25%). Limits are £50k / £250k for a 12-month year, divided between
 *  associated companies and cut pro rata for a shorter accounting period. */
export function corporationTax(profit: number, assoc = 0, months = 12) {
  if (profit <= 0) return { tax: 0, band: "none" as const, rate: 0 };
  const share = (months / 12) / (1 + assoc), lower = 5_000_000 * share, upper = 25_000_000 * share;
  const tax = profit <= lower ? profit * 0.19 : profit >= upper ? profit * 0.25 : profit * 0.25 - (upper - profit) * 3 / 200;
  return { tax: Math.round(tax), band: profit <= lower ? "small" as const : profit >= upper ? "main" as const : "marginal" as const, rate: tax / profit, lower, upper };
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** 30 Sep 2027 (en-GB in some places writes "Sept"; keep it to three letters) */
export const ukDay = (d: string) => `${Number(d.slice(8, 10))} ${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export type FinYear = { end: number; label: string; from: string; to: string; months: { key: string; label: string; short: string }[] };
/** The financial year that ends in `endYear` (e.g. 2027 = 1 Oct 2026 – 30 Sep 2027 for a September year end). */
export function finYear(endYear: number, yearEnd: number): FinYear {
  const months: FinYear["months"] = [];
  for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(endYear, yearEnd - 1 - i, 1)), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    months.push({ key: ym(y, m), label: d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }), short: `${MON[m - 1]} ${String(y).slice(2)}` }); }
  const to = `${ym(endYear, yearEnd)}-${String(lastDay(endYear, yearEnd)).padStart(2, "0")}`;
  return { end: endYear, from: `${months[0].key}-01`, to, months,
    label: `Year to ${ukDay(to)}` };
}
/** The financial year today falls in. */
export function currentYearEnd(yearEnd: number, today = new Date().toISOString().slice(0, 10)) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  return m > yearEnd ? y + 1 : y;
}

export type MonthRow = {
  key: string; label: string; short: string; state: "past" | "now" | "future";
  income: { courses: number; ones: number; workshops: number; other: number; refunds: number; byHand: number; total: number };
  expected: number;                              // income still due this month (instalments not yet paid)
  teachers: { lessons: number; ones: number; workshops: number; adjustments: number; employer: number; total: number; lessonsCount: number };
  teachersExpected: number;                      // lessons timetabled later this month (not yet taught)
  other: number; profit: number; rolling12: number;
};
export type TeacherYear = { id: string; name: string; months: Record<string, number>; total: number; lessons: number };
export type CostRow = { id: string; spent_on: string; category: string; description: string; amount_pence: number; repeats: "once" | "monthly"; ends_on: string | null };
export type FinanceYear = {
  cfg: FinanceCfg; year: FinYear; years: number[]; rows: MonthRow[]; teachers: TeacherYear[]; costs: CostRow[]; costsByCat: Record<string, Record<string, number>>;
  totals: { income: number; teachers: number; other: number; profit: number; forecastIncome: number; forecastTeachers: number; forecastOther: number; forecastProfit: number };
  tax: ReturnType<typeof corporationTax>; forecastTax: ReturnType<typeof corporationTax>;
  dueBy: { tax: string; accounts: string; ct600: string }; stripeConnected: boolean; rolling12: number; rollingPeak: { key: string; value: number };
};

export async function financeYear(endYear: number | null): Promise<FinanceYear> {
  return withSchool(async (q) => {
    const cfg = await financeCfg(q);
    const today = (await q<{ d: string }>(`select (now() at time zone coalesce((select timezone from schools where id = current_school()), 'Europe/London'))::date::text as d`))[0].d;
    const cur = currentYearEnd(cfg.yearEnd, today);
    const first = (await q<{ y: string | null }>(`select to_char(least(
        (select min(created_at) from stripe_charges), (select min(paid_at) from instalments), (select min(lesson_date)::timestamptz from lesson_events),
        (select min(spent_on)::timestamptz from finance_costs)), 'YYYY-MM-DD') as y`))[0]?.y ?? today;
    const firstEnd = currentYearEnd(cfg.yearEnd, first);
    const years: number[] = []; for (let y = Math.max(firstEnd, cur - 5); y <= cur; y++) years.push(y);
    const end = endYear && years.includes(endYear) ? endYear : cur;
    const year = finYear(end, cfg.yearEnd);
    // a year earlier too, for the rolling 12 months (VAT watch)
    const from = finYear(end - 1, cfg.yearEnd).from, to = year.to;
    const TZ = `coalesce((select timezone from schools where id = current_school()), 'Europe/London')`;
    const M = (col: string) => `to_char((${col}) at time zone ${TZ}, 'YYYY-MM')`;

    // card payments (Stripe), sorted by what they paid for
    const card = await q<{ m: string; kind: string; amount: number; refunded: number }>(`
      select ${M("c.created_at")} as m,
        case when cardinality(coalesce(c.instalment_ids, '{}')) > 0 or exists (select 1 from instalments i where i.stripe_payment_intent_id in (c.id, c.payment_intent)) then 'courses'
             when exists (select 1 from tutoring_bookings b where b.stripe_payment_intent_id in (c.id, c.payment_intent)) then 'ones'
             when exists (select 1 from workshop_bookings b where b.stripe_payment_intent_id in (c.id, c.payment_intent)) then 'workshops'
             else 'other' end as kind,
        sum(c.amount_pence)::int as amount, sum(c.refunded_pence)::int as refunded
      from stripe_charges c where c.status = 'succeeded' and coalesce(c.currency, 'gbp') = 'gbp' and c.created_at >= $1::date and c.created_at < $2::date + 1 group by 1, 2`, [from, to]).catch(() => []);
    const stripeConnected = !!(await q<{ n: number }>(`select count(*)::int as n from stripe_charges`).catch(() => [{ n: 0 }]))[0]?.n;
    // recorded as paid here without a Stripe card payment we can see (marked paid by hand, or paid on this site before Stripe was connected)
    const notCard = (ref: string, extra = "") => `not exists (select 1 from stripe_charges c where c.id = ${ref} or c.payment_intent = ${ref}${extra})`;
    const byHand = await q<{ m: string; kind: string; amount: number }>(`
      select ${M("i.paid_at")} as m, 'courses' as kind, sum(i.amount_pence - coalesce(i.refunded_pence, 0))::int as amount from instalments i
        where i.status in ('paid', 'part_refunded', 'refunded') and i.paid_at >= $1::date and i.paid_at < $2::date + 1
          and (i.stripe_payment_intent_id is null or split_part(i.stripe_payment_intent_id, ':', 1) = '' or ${notCard("split_part(i.stripe_payment_intent_id, ':', 1)", " or i.id = any(c.instalment_ids)")}) group by 1
      union all
      select ${M("b.created_at")}, 'ones', sum(b.price_pence)::int from tutoring_bookings b
        where b.status in ('booked', 'completed', 'no_show') and b.price_pence > 0 and b.created_at >= $1::date and b.created_at < $2::date + 1 and (b.stripe_payment_intent_id is null or ${notCard("b.stripe_payment_intent_id")}) group by 1
      union all
      select ${M("b.created_at")}, 'workshops', sum(b.price_pence)::int from workshop_bookings b
        where b.status in ('booked', 'attended', 'absent') and b.price_pence > 0 and b.created_at >= $1::date and b.created_at < $2::date + 1 and (b.stripe_payment_intent_id is null or ${notCard("b.stripe_payment_intent_id")}) group by 1`, [from, to]);
    // still to come in: instalments due but not yet paid
    const due = await q<{ m: string; amount: number }>(`select to_char(due_on, 'YYYY-MM') as m, sum(amount_pence)::int as amount from instalments
      where status in ('scheduled', 'processing', 'failed') and due_on >= greatest($1::date, $3::date) and due_on <= $2::date group by 1`, [year.from, year.to, today]);

    // teacher pay for the work done each month (rates as Payroll), split by teacher
    const lessons = await q<{ m: string; tid: string; name: string; done: boolean; n: number; pay: number }>(`
      select to_char(e.lesson_date, 'YYYY-MM') as m, e.teacher_id as tid, u.name, e.lesson_date <= $3::date as done, count(*)::int as n, sum(${RATE("g.level_id", "e.teacher_id", "e.lesson_date")})::int as pay
      from lesson_events e join course_groups g on g.id = e.group_id join teachers t on t.id = e.teacher_id join users u on u.id = t.user_id
      where e.status <> 'cancelled' and ${RUNNING} and e.lesson_date between $1::date and $2::date group by 1, 2, 3, 4`, [year.from, year.to, today]);
    const extras = await q<{ m: string; tid: string; name: string; kind: string; done: boolean; pay: number }>(`
      select ${M("x.starts_at")} as m, x.teacher_id as tid, u.name, x.kind, x.done, sum(x.pay)::int as pay from (
        select teacher_id, starts_at, '1:1' as kind, status in ('completed', 'no_show') as done, coalesce(teacher_pay_pence, 0) as pay from tutoring_bookings where status in ('booked', 'completed', 'no_show')
        union all select teacher_id, starts_at, 'workshop', status = 'completed', coalesce(teacher_pay_pence, 0) from workshops where status in ('published', 'completed') and teacher_id is not null
      ) x join teachers t on t.id = x.teacher_id join users u on u.id = t.user_id
      where x.starts_at >= $1::date and x.starts_at < $2::date + 1 and x.pay > 0 group by 1, 2, 3, 4, 5`, [year.from, year.to]);
    const adj = await q<{ m: string; tid: string; name: string; pay: number }>(`select to_char(t.ends_on, 'YYYY-MM') as m, l.teacher_id as tid, u.name, sum(l.adjustments_pence)::int as pay
      from pay_run_lines l join pay_runs r on r.id = l.pay_run_id join terms t on t.id = r.term_id join teachers te on te.id = l.teacher_id join users u on u.id = te.user_id
      where l.adjustments_pence <> 0 and t.ends_on between $1::date and $2::date group by 1, 2, 3`, [year.from, year.to]).catch(() => []);

    // other costs, entered by hand (monthly ones repeat from their start until they end)
    const costs = await q<CostRow>(`select id, spent_on::text, category, description, amount_pence, repeats, ends_on::text from finance_costs
      where spent_on <= $2::date and (case when repeats = 'monthly' then coalesce(ends_on, 'infinity'::date) >= $1::date else spent_on >= $1::date end) order by spent_on desc, created_at desc`, [from, year.to]);
    const costMonths = (c: CostRow) => { if (c.repeats === "once") return [c.spent_on.slice(0, 7)];
      const out: string[] = []; let [y, m] = c.spent_on.slice(0, 7).split("-").map(Number); const stop = (c.ends_on ?? year.to).slice(0, 7);
      for (let i = 0; i < 400; i++) { const k = ym(y, m); if (k > stop || k > year.months[11].key) break; out.push(k); m++; if (m > 12) { m = 1; y++; } } return out; };

    const nowKey = today.slice(0, 7);
    const rows: MonthRow[] = year.months.map((mo) => ({ ...mo, state: mo.key < nowKey ? "past" : mo.key === nowKey ? "now" : "future",
      income: { courses: 0, ones: 0, workshops: 0, other: 0, refunds: 0, byHand: 0, total: 0 }, expected: 0,
      teachers: { lessons: 0, ones: 0, workshops: 0, adjustments: 0, employer: 0, total: 0, lessonsCount: 0 }, teachersExpected: 0, other: 0, profit: 0, rolling12: 0 }));
    const at = new Map(rows.map((r) => [r.key, r]));
    // income for the rolling 12 months reaches back a year, so keep it by month separately
    const incomeBy = new Map<string, number>();
    const addInc = (m: string, v: number) => incomeBy.set(m, (incomeBy.get(m) ?? 0) + v);
    for (const c of card) { addInc(c.m, c.amount - c.refunded); const r = at.get(c.m); if (!r) continue;
      r.income[c.kind as "courses" | "ones" | "workshops" | "other"] += c.amount; r.income.refunds += c.refunded; }
    for (const b of byHand) { addInc(b.m, b.amount); const r = at.get(b.m); if (!r) continue; r.income[b.kind as "courses" | "ones" | "workshops"] += b.amount; r.income.byHand += b.amount; }
    for (const d of due) { const r = at.get(d.m); if (r) r.expected += d.amount; }

    const tmap = new Map<string, TeacherYear>();
    const tch = (id: string, name: string) => tmap.get(id) ?? (tmap.set(id, { id, name, months: {}, total: 0, lessons: 0 }), tmap.get(id)!);
    const emp = cfg.employerPct / 100;
    for (const l of lessons) { const r = at.get(l.m); if (!r) continue;
      if (l.done) { r.teachers.lessons += l.pay; r.teachers.lessonsCount += l.n; const t = tch(l.tid, l.name); t.months[l.m] = (t.months[l.m] ?? 0) + l.pay; t.total += l.pay; t.lessons += l.n; }
      else r.teachersExpected += l.pay; }
    for (const x of extras) { const r = at.get(x.m); if (!r) continue;
      if (x.done) { if (x.kind === "1:1") r.teachers.ones += x.pay; else r.teachers.workshops += x.pay; const t = tch(x.tid, x.name); t.months[x.m] = (t.months[x.m] ?? 0) + x.pay; t.total += x.pay; }
      else r.teachersExpected += x.pay; }
    for (const a of adj) { const r = at.get(a.m); if (!r) continue; r.teachers.adjustments += a.pay; const t = tch(a.tid, a.name); t.months[a.m] = (t.months[a.m] ?? 0) + a.pay; t.total += a.pay; }

    const costsByCat: Record<string, Record<string, number>> = {};
    for (const c of costs) for (const k of costMonths(c)) { const r = at.get(k); if (!r) continue; r.other += c.amount_pence;
      (costsByCat[c.category] ??= {})[k] = (costsByCat[c.category]?.[k] ?? 0) + c.amount_pence; }

    for (const r of rows) {
      const i = r.income; i.total = i.courses + i.ones + i.workshops + i.other - i.refunds;
      const t = r.teachers; const base = t.lessons + t.ones + t.workshops + t.adjustments; t.employer = Math.round(base * emp); t.total = base + t.employer;
      r.teachersExpected = Math.round(r.teachersExpected * (1 + emp));
      // months to come: what's due in less what's timetabled and the monthly costs
      r.profit = r.state === "future" ? r.expected - r.teachersExpected - r.other : i.total - t.total - r.other;
      // the 12 months up to and including this one
      const [y, m] = r.key.split("-").map(Number); let s = 0;
      for (let k = 0; k < 12; k++) { const d = new Date(Date.UTC(y, m - 1 - k, 1)); s += incomeBy.get(ym(d.getUTCFullYear(), d.getUTCMonth() + 1)) ?? 0; }
      r.rolling12 = s;
    }
    const sum = (f: (r: MonthRow) => number) => rows.reduce((a, r) => a + f(r), 0);
    const totals = { income: sum((r) => r.income.total), teachers: sum((r) => r.teachers.total), other: sum((r) => r.state === "future" ? 0 : r.other), profit: 0,
      forecastIncome: sum((r) => r.income.total + r.expected), forecastTeachers: sum((r) => r.teachers.total + r.teachersExpected), forecastOther: sum((r) => r.other), forecastProfit: 0 };
    totals.profit = totals.income - totals.teachers - totals.other;
    totals.forecastProfit = totals.forecastIncome - totals.forecastTeachers - totals.forecastOther;
    const reached = rows.filter((r) => r.state !== "future");
    const rolling12 = reached.length ? reached[reached.length - 1].rolling12 : 0;
    const peak = reached.reduce((a, r) => r.rolling12 > a.value ? { key: r.label, value: r.rolling12 } : a, { key: "", value: 0 });
    // deadlines: tax 9 months and a day after the year end; accounts 9 months; CT600 return 12 months
    const ye = new Date(year.to + "T12:00:00Z");
    const plus = (months: number, days = 0) => { const d = new Date(Date.UTC(ye.getUTCFullYear(), ye.getUTCMonth() + 1 + months, 0)); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
    return { cfg, year, years, rows, teachers: [...tmap.values()].sort((a, b) => b.total - a.total), costs, costsByCat, totals,
      tax: corporationTax(totals.profit, cfg.associated), forecastTax: corporationTax(totals.forecastProfit, cfg.associated),
      dueBy: { tax: plus(9, 1), accounts: plus(9), ct600: plus(12) }, stripeConnected, rolling12, rollingPeak: peak };
  });
}

export async function addCost(actorId: string, c: { spent_on: string; category: string; description: string; amount_pence: number; repeats: "once" | "monthly"; ends_on: string | null }) {
  await withSchool((q) => q(`insert into finance_costs (school_id, spent_on, category, description, amount_pence, repeats, ends_on, created_by) values (current_school(), $1, $2, $3, $4, $5, $6, $7)`,
    [c.spent_on, c.category, c.description, c.amount_pence, c.repeats, c.repeats === "monthly" ? c.ends_on : null, actorId]));
}
export async function deleteCost(id: string) { await withSchool((q) => q(`delete from finance_costs where id = $1`, [id])); }
/** Stop a monthly cost from a month on (keeps the months already counted). */
export async function endCost(id: string, endsOn: string) { await withSchool((q) => q(`update finance_costs set ends_on = $2 where id = $1 and repeats = 'monthly'`, [id, endsOn])); }

const cell = (v: string | number | null | undefined) => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (rows: (string | number | null)[][]) => "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
const gbp = (p: number) => (p / 100).toFixed(2);
/** The year as one spreadsheet: month by month, teacher by teacher, and the other costs. */
export async function financeCsv(endYear: number): Promise<{ name: string; body: string }> {
  const d = await financeYear(endYear);
  const out: (string | number | null)[][] = [[`Accounts · ${d.year.label}`], [`Estimate from the school platform, ${new Date().toLocaleDateString("en-GB")}. Months to come show what's expected.`], [],
    ["Month", "Status", "Courses", "1:1 tutoring", "Workshops", "Other card payments", "Refunds", "Income received", "Still due", "Teacher pay: lessons", "1:1s", "Workshops", "Adjustments", "Employer costs",
      "Teacher costs", "Teacher pay still to come", "Other costs", "Profit", "Income, last 12 months"]];
  for (const r of d.rows) out.push([r.label, r.state === "future" ? "To come" : r.state === "now" ? "This month" : "Done", gbp(r.income.courses), gbp(r.income.ones), gbp(r.income.workshops), gbp(r.income.other),
    gbp(-r.income.refunds), gbp(r.income.total), gbp(r.expected), gbp(r.teachers.lessons), gbp(r.teachers.ones), gbp(r.teachers.workshops), gbp(r.teachers.adjustments), gbp(r.teachers.employer),
    gbp(r.teachers.total), gbp(r.teachersExpected), gbp(r.other), gbp(r.profit), gbp(r.rolling12)]);
  out.push(["Year so far", "", "", "", "", "", "", gbp(d.totals.income), "", "", "", "", "", "", gbp(d.totals.teachers), "", gbp(d.totals.other), gbp(d.totals.profit)]);
  out.push(["Full year forecast", "", "", "", "", "", "", gbp(d.totals.forecastIncome), "", "", "", "", "", "", gbp(d.totals.forecastTeachers), "", gbp(d.totals.forecastOther), gbp(d.totals.forecastProfit)]);
  out.push([], ["Estimated Corporation Tax", "Year so far", gbp(d.tax.tax), "Full year forecast", gbp(d.forecastTax.tax), "Due by", d.dueBy.tax]);
  out.push([], ["Teacher pay (work done)", ...d.year.months.map((m) => m.short), "Total", "Lessons"]);
  for (const t of d.teachers) out.push([t.name, ...d.year.months.map((m) => gbp(t.months[m.key] ?? 0)), gbp(t.total), t.lessons]);
  out.push([], ["Other costs", "Date", "Category", "Description", "Amount", "Repeats", "Until"]);
  for (const c of d.costs) out.push(["", c.spent_on, c.category, c.description, gbp(c.amount_pence), c.repeats === "monthly" ? "Monthly" : "Once", c.ends_on ?? ""]);
  return { name: `accounts-${d.year.from}-to-${d.year.to}.csv`, body: csv(out) };
}
