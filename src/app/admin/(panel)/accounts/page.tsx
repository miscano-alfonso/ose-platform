import Link from "next/link";
import { financeYear, finYear, ukDay, COST_CATEGORIES, VAT_THRESHOLD, type MonthRow } from "@/lib/finance";
import { money } from "@/lib/format";
import { ExpandRow } from "../../ExpandRow";
import { addCostAction, costAction, financeCfgAction } from "../../actions";

export const dynamic = "force-dynamic";

// 29 Nov (Alfonso: "in the finance section, can you add a nav page for our accountant to work out costs to teachers,
// income and estimated tax, with month and year overview"). OH-SO EDUCATE LTD is a limited company (Companies House
// 14366673) with a 30 September year end, so the year runs October to September and the tax is Corporation Tax.
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const day = ukDay;
const signed = (p: number) => p < 0 ? `−${money(-p)}` : money(p);
const pct = (r: number) => `${(r * 100).toFixed(r * 100 % 1 ? 1 : 0)}%`;

function Chart({ rows }: { rows: MonthRow[] }) {
  const W = 760, H = 220, P = 34, bw = (W - P) / rows.length;
  const vals = rows.flatMap((r) => [r.income.total + (r.state === "future" ? r.expected : r.state === "now" ? r.expected : 0), r.teachers.total + r.teachersExpected + r.other]);
  const max = Math.max(1, ...vals), step = niceStep(max), top = Math.ceil(max / step) * step;
  const y = (v: number) => H - 22 - (v / top) * (H - 36);
  return <svg className="acc-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Income and costs by month">
    {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => <g key={v}><line x1={P} x2={W} y1={y(v)} y2={y(v)} className="grid" /><text x={P - 6} y={y(v) + 4} textAnchor="end">{v >= 100_000 ? `£${Math.round(v / 100_000)}k` : `£${Math.round(v / 100)}`}</text></g>)}
    {rows.map((r, i) => { const x = P + i * bw + bw * 0.14, w = bw * 0.34;
      const inc = r.income.total, incX = r.expected, cost = r.teachers.total + r.other, costX = r.teachersExpected;
      return <g key={r.key}>
        <title>{`${r.label}: income ${money(inc)}${incX ? ` (+${money(incX)} due)` : ""} · costs ${money(cost)}${costX ? ` (+${money(costX)} to come)` : ""}`}</title>
        <rect x={x} width={w} y={y(Math.max(0, inc))} height={Math.max(0, y(0) - y(Math.max(0, inc)))} className="inc" rx={2} />
        {incX > 0 && <rect x={x} width={w} y={y(Math.max(0, inc) + incX)} height={y(0) - y(incX)} className="inc due" rx={2} />}
        <rect x={x + w + 2} width={w} y={y(cost)} height={y(0) - y(cost)} className="cost" rx={2} />
        {costX > 0 && <rect x={x + w + 2} width={w} y={y(cost + costX)} height={y(0) - y(costX)} className="cost due" rx={2} />}
        <text x={P + i * bw + bw / 2} y={H - 6} textAnchor="middle" className={r.state === "now" ? "now" : undefined}>{r.short.split(" ")[0]}</text>
      </g>; })}
  </svg>;
}
function niceStep(max: number) { const raw = max / 4, mag = 10 ** Math.floor(Math.log10(raw)), n = raw / mag; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag; }

export default async function Accounts({ searchParams }: { searchParams: Promise<{ y?: string; ok?: string; err?: string }> }) {
  const sp = await searchParams;
  const d = await financeYear(Number(sp.y) || null);
  const { year, rows, totals, tax, forecastTax, cfg } = d;
  const ys = String(year.end), today = new Date().toISOString().slice(0, 10);
  const yearDone = year.to < today;
  const rate = forecastTax.rate || 0.19;  // what to put aside from each month's profit
  const vatPct = Math.min(100, Math.round((d.rolling12 / VAT_THRESHOLD) * 100));
  const band = (t: typeof tax) => t.band === "small" ? "small profits rate, 19%" : t.band === "marginal" ? `between £50,000 and £250,000 profit, so marginal relief applies (works out at ${pct(t.rate)})` : t.band === "main" ? "main rate, 25%" : "no profit, so no tax";
  return <>
    <div className="top"><div><h1>Accounts</h1><div className="sub">For your accountant: money in, what teachers cost, other costs, profit and an estimate of Corporation Tax, month by month across the company’s financial year (to {day(year.to).replace(/ \d{4}$/, "")}).</div></div>
      <div className="acts"><a className="abtn" href={`/admin/accounts/file?y=${ys}`} download>Download spreadsheet (CSV)</a></div></div>
    {sp.ok && <p className="note msg">{sp.ok}</p>}{sp.err && <p className="note msg bad">{sp.err}</p>}
    <div className="segl" role="tablist" aria-label="Financial year" style={{ marginBottom: 14 }}>
      {d.years.map((y) => { const fy = finYear(y, cfg.yearEnd).label; return <Link key={y} href={`/admin/accounts?y=${y}`} aria-current={y === year.end ? "true" : undefined}>{fy}</Link>; })}
    </div>

    <div className="tiles acc-tiles">
      <div className="tile"><span className="k">Income received</span><span className="v">{money(totals.income)}</span><span className="h">{yearDone ? "for the year" : `so far · ${money(totals.forecastIncome)} expected for the year`}</span></div>
      <div className="tile"><span className="k">Teacher costs</span><span className="v">{money(totals.teachers)}</span><span className="h">{yearDone ? "for the year" : `so far · ${money(totals.forecastTeachers)} for the year`}</span></div>
      <div className="tile"><span className="k">Other costs</span><span className="v">{money(totals.other)}</span><span className="h">{d.costs.length ? (yearDone ? "for the year" : `so far · ${money(totals.forecastOther)} for the year`) : <a href="#costs">None entered yet</a>}</span></div>
      <div className={`tile${totals.profit < 0 ? " alert" : ""}`}><span className="k">Profit</span><span className="v">{signed(totals.profit)}</span><span className="h">{yearDone ? "for the year" : `so far · ${signed(totals.forecastProfit)} forecast`}</span></div>
      <div className="tile"><span className="k">Estimated Corporation Tax</span><span className="v">{money(tax.tax)}</span><span className="h">{yearDone ? `pay by ${day(d.dueBy.tax)}` : `on profit so far · ${money(forecastTax.tax)} on the forecast`}</span></div>
    </div>

    <section className="card">
      <div className="acc-head"><h2>Month by month</h2><span className="acc-key"><i className="inc" /> Income <i className="cost" /> Costs (teachers and other) <i className="due" /> Still to come</span></div>
      <Chart rows={rows} />
      <div className="tw" style={{ marginBottom: 0 }}><table className="acc-table"><thead><tr><th>Month</th><th className="n">Income</th><th className="n">Teacher costs</th><th className="n">Other costs</th><th className="n">Profit</th><th className="n" title={`Each month's profit × ${pct(rate)}, the rate the year's forecast profit is taxed at`}>Put aside for tax</th><th className="n" title="Income in the 12 months up to the end of this month (for the VAT threshold)">Last 12 months</th></tr></thead>
        {rows.map((r) => { const fut = r.state === "future";
          return <tbody key={r.key} className={`cls-row acc-${r.state}`}>
            <ExpandRow target={`ed-${r.key}`} label={`What made up ${r.label}`}>
              <td><b>{r.label}</b>{r.state === "now" && <span className="pill info" style={{ marginLeft: 8 }}>This month</span>}</td>
              <td className="n">{fut ? <span className="muted">{r.expected ? `${money(r.expected)} due` : "—"}</span> : <>{money(r.income.total)}{r.expected > 0 && <div className="muted acc-sm">+{money(r.expected)} due</div>}</>}</td>
              <td className="n">{fut ? <span className="muted">{r.teachersExpected ? `${money(r.teachersExpected)} timetabled` : "—"}</span> : <>{money(r.teachers.total)}{r.teachersExpected > 0 && <div className="muted acc-sm">+{money(r.teachersExpected)} to come</div>}</>}</td>
              <td className="n">{r.other ? (fut ? <span className="muted">{money(r.other)}</span> : money(r.other)) : <span className="muted">—</span>}</td>
              <td className={`n${r.profit < 0 && !fut ? " acc-neg" : ""}`}>{fut ? <span className="muted">{signed(r.profit)}</span> : <b>{signed(r.profit)}</b>}</td>
              <td className="n">{!fut && r.profit > 0 ? money(Math.round(r.profit * rate)) : <span className="muted">—</span>}</td>
              <td className="n">{fut ? <span className="muted">—</span> : money(r.rolling12)}</td>
            </ExpandRow>
            <tr className="editrow"><td colSpan={7}><details className="edit" id={`ed-${r.key}`}><summary className="sr-only">What made up {r.label}</summary>
              <div className="acc-break">
                <div><h3>Income</h3><dl>
                  <dt>Courses (term fees)</dt><dd>{money(r.income.courses)}</dd><dt>1:1 tutoring</dt><dd>{money(r.income.ones)}</dd><dt>Workshops</dt><dd>{money(r.income.workshops)}</dd>
                  <dt>Other card payments</dt><dd>{money(r.income.other)}</dd><dt>Refunds</dt><dd>{r.income.refunds ? `−${money(r.income.refunds)}` : money(0)}</dd>
                  <dt><b>Received</b></dt><dd><b>{money(r.income.total)}</b></dd>{r.expected > 0 && <><dt>Still due this month</dt><dd>{money(r.expected)}</dd></>}</dl>
                  {r.income.byHand > 0 && <p className="muted acc-sm">{money(r.income.byHand)} of this was marked paid here rather than seen in Stripe (e.g. a bank transfer).</p>}</div>
                <div><h3>Teachers</h3><dl>
                  <dt>Lessons taught ({r.teachers.lessonsCount})</dt><dd>{money(r.teachers.lessons)}</dd><dt>1:1s</dt><dd>{money(r.teachers.ones)}</dd><dt>Workshops</dt><dd>{money(r.teachers.workshops)}</dd>
                  {r.teachers.adjustments !== 0 && <><dt>Pay run adjustments</dt><dd>{signed(r.teachers.adjustments)}</dd></>}
                  {cfg.employerPct > 0 && <><dt>Employer costs ({cfg.employerPct}%)</dt><dd>{money(r.teachers.employer)}</dd></>}
                  <dt><b>Total</b></dt><dd><b>{money(r.teachers.total)}</b></dd>{r.teachersExpected > 0 && <><dt>Still to teach this month</dt><dd>{money(r.teachersExpected)}</dd></>}</dl></div>
                <div><h3>Other costs</h3>{Object.entries(d.costsByCat).filter(([, m]) => m[r.key]).length ? <dl>
                  {Object.entries(d.costsByCat).filter(([, m]) => m[r.key]).flatMap(([c, m]) => [<dt key={c}>{c}</dt>, <dd key={c + "v"}>{money(m[r.key])}</dd>])}</dl> : <p className="muted">None entered for this month.</p>}</div>
              </div></details></td></tr>
          </tbody>; })}
        <tfoot><tr><th>Year so far</th><th className="n">{money(totals.income)}</th><th className="n">{money(totals.teachers)}</th><th className="n">{money(totals.other)}</th><th className="n">{signed(totals.profit)}</th><th className="n">{money(tax.tax)}</th><th /></tr>
          {!yearDone && <tr className="muted"><th>Full year forecast</th><th className="n">{money(totals.forecastIncome)}</th><th className="n">{money(totals.forecastTeachers)}</th><th className="n">{money(totals.forecastOther)}</th><th className="n">{signed(totals.forecastProfit)}</th><th className="n">{money(forecastTax.tax)}</th><th /></tr>}</tfoot>
      </table></div>
      <p className="muted acc-sm" style={{ marginTop: 8 }}>Click a month to see what made it up. Months still to come show instalments due, lessons timetabled and monthly costs, so the forecast firms up as the year goes on.</p>
    </section>

    <div className="acc-two">
      <section className="card"><h2>Corporation Tax (estimate)</h2>
        <dl className="acc-dl">
          <dt>Profit so far</dt><dd>{signed(totals.profit)}</dd><dt>Tax on that</dt><dd><b>{money(tax.tax)}</b></dd><dd className="acc-note">{band(tax)}</dd>
          {!yearDone && <><dt>Forecast profit for the year</dt><dd>{signed(totals.forecastProfit)}</dd><dt>Tax on the forecast</dt><dd><b>{money(forecastTax.tax)}</b></dd><dd className="acc-note">{band(forecastTax)}</dd></>}
          <dt>Pay HMRC by</dt><dd>{day(d.dueBy.tax)}</dd><dt>Accounts to Companies House by</dt><dd>{day(d.dueBy.accounts)}</dd><dt>Company Tax Return (CT600) by</dt><dd>{day(d.dueBy.ct600)}</dd>
        </dl>
        <p className="muted acc-sm">19% on profits up to £50,000, 25% over £250,000, with marginal relief in between{cfg.associated ? `; limits shared with ${cfg.associated} associated compan${cfg.associated === 1 ? "y" : "ies"}` : ""}. Worked out on the figures here only: your accountant will add things this page can’t see (e.g. bank interest, capital allowances, director’s pay, adjustments for tax), so treat it as a guide for how much to put aside, not the tax bill.</p>
      </section>
      <section className="card"><h2>VAT</h2>
        {cfg.vat ? <p>The company is VAT registered (set below). Income here is what families paid; your accountant will work out the VAT due from it.</p> : <>
          <p>A business must register for VAT when its taxable income in any 12 months goes over <b>£90,000</b>. Income in the last 12 months:</p>
          <div className="fill acc-vat"><div className="track"><i className={vatPct >= 90 ? "full" : ""} style={{ width: `${vatPct}%` }} /></div><span>{money(d.rolling12)} · {vatPct}%</span></div>
          {d.rollingPeak.value > VAT_THRESHOLD ? <p className="note msg bad">Income went over £90,000 in the 12 months to the end of {d.rollingPeak.key}. If your lessons are taxable for VAT, the company has 30 days from the end of that month to register: check with your accountant now.</p>
            : d.rolling12 >= VAT_THRESHOLD * 0.8 && <p className="note">Getting close to the £90,000 threshold: worth asking your accountant about VAT now.</p>}
          {d.rollingPeak.value > 0 && <p className="muted acc-sm">Highest 12-month total this year: {money(d.rollingPeak.value)} (to the end of {d.rollingPeak.key}). Shown as a watch only: ask your accountant whether your lessons count as taxable or exempt for VAT.</p>}</>}
        {!d.stripeConnected && <p className="note">Stripe isn’t connected, so card payments can’t be seen here and income only includes payments marked paid on this site. Connect it in <Link href="/admin/payments/stripe">Payments → Stripe</Link>.</p>}
      </section>
    </div>

    <section className="card"><h2>Teacher costs by teacher</h2>
      <p className="cs">Pay for the work done each month (lessons taught at each teacher’s rate, 1:1s, workshops and pay run adjustments), as in <Link href="/admin/payroll">Payroll</Link>. Teachers are paid at the end of each term, so this shows when the cost was earned rather than paid out.{cfg.employerPct > 0 && ` Pay before employer costs (${cfg.employerPct}% on top in the totals above).`}</p>
      {d.teachers.length ? <div className="tw" style={{ marginBottom: 0 }}><table className="acc-wide"><thead><tr><th>Teacher</th>{year.months.map((m) => <th key={m.key} className="n">{m.short}</th>)}<th className="n">Total</th><th className="n">Lessons</th></tr></thead><tbody>
        {d.teachers.map((t) => <tr key={t.id}><td><b>{t.name}</b></td>{year.months.map((m) => <td key={m.key} className="n">{t.months[m.key] ? money(t.months[m.key]) : <span className="muted">—</span>}</td>)}<td className="n"><b>{money(t.total)}</b></td><td className="n">{t.lessons}</td></tr>)}
      </tbody><tfoot><tr><th>All teachers</th>{year.months.map((m) => { const v = d.teachers.reduce((a, t) => a + (t.months[m.key] ?? 0), 0); return <th key={m.key} className="n">{v ? money(v) : <span className="muted">—</span>}</th>; })}<th className="n">{money(d.teachers.reduce((a, t) => a + t.total, 0))}</th><th className="n">{d.teachers.reduce((a, t) => a + t.lessons, 0)}</th></tr></tfoot></table></div>
        : <p className="empty">No lessons taught yet this year.</p>}
    </section>

    <section className="card" id="costs"><h2>Other costs</h2>
      <p className="cs">Everything else the company pays for, so the profit and tax come out right: software, card fees, advertising, insurance, the accountant. A monthly cost counts every month from its start until you stop it.</p>
      <form action={addCostAction} className="eform acc-add">
        <input type="hidden" name="y" value={ys} />
        <label className="fld">Date<input type="date" name="spent_on" required defaultValue={today} /></label>
        <label className="fld">Category<select name="category" defaultValue="Software & subscriptions">{COST_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="fld" style={{ flex: "1 1 220px" }}>What for<input name="description" required maxLength={200} placeholder="e.g. Google Workspace" /></label>
        <label className="fld">Amount (£)<input name="amount" required inputMode="decimal" placeholder="0.00" style={{ width: 110 }} /></label>
        <label className="fld">How often<select name="repeats" defaultValue="once"><option value="once">Once</option><option value="monthly">Every month</option></select></label>
        <label className="fld">Until (monthly, optional)<input type="date" name="ends_on" /></label>
        <button className="abtn pri" type="submit">Add cost</button>
      </form>
      {d.costs.length ? <div className="tw" style={{ marginBottom: 0 }}><table><thead><tr><th>Date</th><th>Category</th><th>What for</th><th className="n">Amount</th><th>How often</th><th /></tr></thead><tbody>
        {d.costs.map((c) => <tr key={c.id}><td>{day(c.spent_on)}</td><td>{c.category}</td><td>{c.description}</td><td className="n">{money(c.amount_pence)}</td>
          <td>{c.repeats === "monthly" ? <>Every month{c.ends_on ? ` until ${day(c.ends_on)}` : ""}</> : "Once"}</td>
          <td className="acc-row-acts">
            {c.repeats === "monthly" && !c.ends_on && <form action={costAction}><input type="hidden" name="y" value={ys} /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="op" value="end" /><input type="hidden" name="ends_on" value={today} /><button className="abtn sm" type="submit" title="Stop counting it from this month on">Stop</button></form>}
            <form action={costAction}><input type="hidden" name="y" value={ys} /><input type="hidden" name="id" value={c.id} /><input type="hidden" name="op" value="delete" /><button className="abtn sm" type="submit">Delete</button></form></td></tr>)}
      </tbody></table></div> : <p className="empty">No other costs entered yet.</p>}
    </section>

    <section className="card" id="settings"><h2>Settings</h2>
      <form action={financeCfgAction} className="eform">
        <input type="hidden" name="y" value={ys} />
        <label className="fld">Financial year ends<select name="yearEnd" defaultValue={cfg.yearEnd}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>end of {m}</option>)}</select><small>From Companies House (the “accounting reference date”)</small></label>
        <label className="fld">Associated companies<input type="number" name="associated" min={0} max={50} defaultValue={cfg.associated} style={{ width: 80 }} /><small>Other companies under the same control (shares the £50k/£250k limits)</small></label>
        <label className="fld">Employer costs on teacher pay (%)<input type="number" name="employerPct" min={0} max={50} step={0.1} defaultValue={cfg.employerPct} style={{ width: 90 }} /><small>Employer National Insurance and pension, if teachers are on payroll. 0 if they invoice you.</small></label>
        <label className="chk" style={{ alignSelf: "center" }}><input type="checkbox" name="vat" defaultChecked={cfg.vat} /> VAT registered</label>
        <button className="abtn" type="submit">Save</button>
      </form>
    </section>
    <p className="note">Where the figures come from: income is money received (card payments in Stripe, less refunds, plus anything marked paid here); teacher costs use the same rates as Payroll; other costs are the ones entered above. Accountants usually work on what was earned in the year rather than received, so term fees paid in advance may move between years in the final accounts. This page is an estimate to help, not tax advice.</p>
  </>;
}
