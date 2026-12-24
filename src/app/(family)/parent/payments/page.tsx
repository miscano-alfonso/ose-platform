import { GuideSlides } from "../../../admin/GuideSlides";
import { FAMILY_GUIDES } from "../../../admin/guides";
import { requireParent } from "@/lib/family-auth";
import { familyDetail, cancelPreview, swapOptions } from "@/lib/families";
import { parentCancelAction, parentSwapAction, startPayMethodAction } from "../../actions";
import { payAccess, payMethod } from "@/lib/stripe-pay";
import { Head, Flash, gbp, dm } from "../../fmt";
import { paymentHistory, latePayments } from "@/lib/family";
import { PrintButton } from "../../PrintButton";
import { SwapCancel } from "./SwapCancel";

const CELL: Record<string, [string, string]> = { paid: ["good", "Paid"], scheduled: ["mute", "Due"], processing: ["info", "Processing"], failed: ["bad", "Failed"], refunded: ["info", "Refunded"],
  part_refunded: ["info", "Part refund"], cancelled: ["mute", "Not charged"], waived: ["mute", "Waived"] };
export default async function Payments({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const [sp, f] = await Promise.all([searchParams, requireParent()]);
  const [d, hist] = await Promise.all([familyDetail(f.id), paymentHistory(f.id)]);
  if (!d) return null;
  // 24 Dec (Alfonso): cancelled, swapped and finished courses move to "Past courses" under each child, out of the term table
  const ARCH = ["cancelled", "swapped", "completed"];
  const past = new Map(d.children.map((c) => [c.id, c.courses.filter((x) => ARCH.includes(x.status))]));
  for (const c of d.children) c.courses = c.courses.filter((x) => !ARCH.includes(x.status));
  const live = d.children.flatMap((c) => c.courses).filter((c) => c.status === "active" && !c.notice_given_on);
  const [pre, sw] = await Promise.all([Promise.all(live.map((c) => cancelPreview(c.id))), Promise.all(live.map((c) => swapOptions(c.id)))]);
  const X = Object.fromEntries(live.map((c, i) => [c.id, { pre: pre[i], sw: sw[i] }]));
  // 11 Nov: how the family pays each term: Direct Debit (or card, when the school allows it), set up on Stripe's secure page
  const online = await payAccess(f.email).catch(() => false);
  const pm = online ? await payMethod(f.id) : null;
  const setUp = pm && pm.status !== "none" && pm.status !== "inactive";
  // 27 Nov (Alfonso): late payments (declined or rejected; or, where we collect, past their date) are listed first
  const collects = online && (await import("@/lib/stripe-pay").then((m) => m.payStatus()).then((x) => x.collect).catch(() => false));
  const late = await latePayments(f.id, collects);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const lateCell = (c: { status: string; due_on: string }) => c.status === "failed" || (collects && c.status === "scheduled" && c.due_on < today);
  const counts = (c: { status: string } | null) => !!c && c.status !== "cancelled" && c.status !== "waived";
  const termSum = (courses: { cells: ({ status: string; amount: number; refunded: number } | null)[] }[], i: number) => courses.reduce((a, c) => a + (counts(c.cells[i]) ? c.cells[i]!.amount - c.cells[i]!.refunded : 0), 0);
  const allCourses = d ? d.children.flatMap((c) => c.courses) : [];
  // a later course year is priced at its own plan with this year's discount (an estimate until it's booked)
  const laterOf = (c: { later_list?: number; list: number; discount: number; status: string }) => c.status === "active" && c.later_list ? Math.round(c.later_list * (c.list > 0 ? 1 - c.discount / c.list : 1)) : 0;
  const courseTotal = (c: { net: number; later_list?: number; list: number; discount: number; status: string }) => c.net + laterOf(c);
  return <>
    <Head title="Payments" sub={online ? "Each term’s payment for all your children’s courses is collected automatically, by Direct Debit" : "Each course is paid in one payment per term, taken from your saved card"}><GuideSlides slides={[...FAMILY_GUIDES["p-payments"].slides]} title={FAMILY_GUIDES["p-payments"].title} /></Head>
    <Flash sp={sp} />
    {pm && <section className="card pm-how" id="how">
      <div><h3 style={{ margin: "0 0 4px", font: "600 18px Jost, sans-serif" }}>How you pay each term</h3>
        {setUp ? <p style={{ margin: 0 }}><b>{pm.method === "bacs" ? "Direct Debit" : "Card"}</b> · {pm.label}{pm.status === "pending" ? <> · <span className="pill info">Being set up by your bank</span></> : <> · <span className="pill good">Active</span></>}
          <span className="muted" style={{ display: "block", fontSize: 14, marginTop: 4 }}>{pm.method === "bacs" ? "Each term’s payment is collected on its payment date and takes about 3 working days to reach us. Stripe, who handle payments for us, email you before each collection." : "Each term’s payment is taken from this card on its payment date."}</span></p>
        : <p style={{ margin: 0 }}>{pm.status === "inactive" ? <><span className="pill bad">Direct Debit cancelled</span> Your Direct Debit was cancelled at your bank. Please set it up again so your termly payments can be collected.</> : "Please set up a Direct Debit so each term’s payment is collected automatically. It takes a couple of minutes on Stripe’s secure page; your bank details never come to us."}</p>}
        {!setUp && <p className="muted" style={{ fontSize: 13.5, margin: "8px 0 0" }}>Your payments are protected by the <a href="https://www.directdebit.co.uk/direct-debit-explained/direct-debit-guarantee/" target="_blank" rel="noopener">Direct Debit Guarantee</a>.</p>}</div>
      <div className="pm-btns">
        <form action={startPayMethodAction}><input type="hidden" name="kind" value="bacs" /><button className="abtn pri" type="submit">{setUp && pm.method === "bacs" ? "Change bank account" : "Set up Direct Debit"}</button></form>
        {pm.card_allowed && <form action={startPayMethodAction}><input type="hidden" name="kind" value="card" /><button className="abtn" type="submit">{setUp && pm.method === "card" ? "Change card" : "Pay by card instead"}</button></form>}
      </div></section>}
    {late.length > 0 && <section className="card pay-late" id="late"><h2 style={{ margin: "0 0 4px" }}>Overdue</h2>
      {late.map((l) => <div key={l.due} className="pay-late-row">
        <div><b>{l.term} payment of {gbp(l.amount)}</b> <span className="muted">· due {dm(l.due)}</span>
          <p style={{ margin: "4px 0 0" }}>{l.failed ? <>Your bank or card declined it{l.reason ? ` (${l.reason.replace(/\.$/, "")})` : ""}.{l.retry ? <> We’ll try again on <b>{dm(l.retry)}</b>.</> : ""}</> : "We haven’t been able to take this payment yet."}</p>
          <ul className="pay-lines">{l.lines.map((x, k) => <li key={k}><span>{x.who}: {x.what}</span><span>{gbp(x.amount)}</span></li>)}</ul></div>
      </div>)}
      <div className="pay-late-acts">{pm && <a className="abtn pri sm" href="#how">Update how you pay</a>}<a className="abtn sm" href="/parent/messages?new=1">Message us</a></div></section>}
    <div className="tiles"><div className="tile"><span className="k">Paid this year</span><span className="v" style={{ fontSize: 26 }}>{gbp(d.paid)}</span></div>
      {/* 27 Nov (Alfonso): "Remaining": everything still to pay for all the children's courses, the whole course (a 2-year course's
          second year too), less what's been paid: this year's unpaid terms plus the later years */}
      <div className="tile"><span className="k">Remaining</span><span className="v" style={{ fontSize: 26 }}>{gbp(d.toPay + d.failed + allCourses.reduce((a, c) => a + laterOf(c), 0))}</span>
        {allCourses.some((c) => laterOf(c) > 0) && <span className="muted" style={{ fontSize: 13.5 }}>for the whole of each course, including next year</span>}</div>
      {d.failed > 0 && late.length === 0 && <div className="tile alert"><span className="k">Didn’t go through</span><span className="v" style={{ fontSize: 26 }}>{gbp(d.failed)}</span><span className="h">we’ll try again in 3 days</span></div>}</div>
    {d.children.map((st, si) => <section key={st.id} style={{ marginBottom: 16 }}><div className="pay-kid"><h3 style={{ margin: 0, font: "600 18px Jost, sans-serif" }}>{st.first}</h3>
      {/* 27 Nov (Alfonso): a key instead of a word in every cell; each payment's date sits in a colour-coded tab */}
      {si === 0 && <div className="pc-key" aria-label="Key"><span className="pc-tab paid">Paid</span><span className="pc-tab due">Due</span><span className="pc-tab late">Late</span></div>}</div>
      <div className="tw" style={{ marginBottom: 0 }}><table className="pay-tbl">{payCols(d.terms.length)}<thead>
        {/* 27 Nov (Alfonso): the school year over the term numbers (it moves on with the year, listing that year's courses) */}
        <tr className="pay-yr"><th></th><th></th><th colSpan={d.terms.length} className="pay-yr-l">{d.yearLabel ?? "This school year"}</th></tr>
        <tr><th>Course</th><th className="n">Totals</th>{d.terms.map((t) => <th key={t.id} className="n">T{t.number}</th>)}</tr></thead><tbody>
        {st.courses.length === 0 ? <tr><td colSpan={d.terms.length + 2} className="muted">No courses this year.</td></tr> : st.courses.map((c) => { return <tr key={c.id}>
          <td><span className="dot" style={{ background: c.colour }} /> <b>{c.subject}</b> <span className="muted">{c.level}</span>{c.years_of && c.years_of > 1 && c.year_of ? <> <span className="pay-yof">Year {c.year_of} of {c.years_of}</span></> : null}
            {c.cpl && c.list > 0 && <span className="muted" style={{ display: "block", fontSize: 13.5 }}>{Math.round(c.list / c.cpl)} lessons × {gbp(c.cpl)}{c.discount > 0 ? `, less ${Math.round((c.discount / c.list) * 100)}% multi-course discount` : ""}</span>}
            {c.status !== "active" && <> <span className="pill mute">{c.status === "swapped" ? "Swapped" : "Cancelled"}</span></>}
            {c.notice_given_on && c.status === "active" && <> <span className="pill warn">Notice given {dm(c.notice_given_on)}</span></>}
            </td>
          {/* 27 Nov (Alfonso): Totals is the whole course: a 2-year course includes its later year (this year's amount under it) */}
          <td className="n">{gbp(courseTotal(c))}{laterOf(c) > 0 && <span className="pay-thisyr">{gbp(c.net)} this year</span>}</td>
          {c.cells.map((cell, i) => <td key={i} className="n">{cell ? <PayCell cell={cell} late={lateCell(cell)} /> : <span className="muted">—</span>}</td>)}</tr>; })}
      </tbody>
      {/* 27 Nov (Alfonso): what each term comes to, for this child */}
      {st.courses.length > 1 && <tfoot><tr className="pay-tot"><td><b>Totals</b></td><td className="n"><b>{gbp(st.courses.reduce((a, c) => a + courseTotal(c), 0))}</b></td>
        {d.terms.map((t, i) => { const v = termSum(st.courses, i); return <td key={t.id} className="n">{v ? <b>{gbp(v)}</b> : <span className="muted">—</span>}</td>; })}</tr></tfoot>}
      </table></div>
      {(past.get(st.id) ?? []).length > 0 && <details className="send-edit arch-courses"><summary>Past courses ({past.get(st.id)!.length})</summary>
        <ul className="arch-list">{past.get(st.id)!.map((c) => <li key={c.id}><span className="dot" style={{ background: c.colour }} /> <b>{c.subject}</b> <span className="muted">{c.level}</span>
          <span className="pill mute">{c.status === "swapped" ? "Swapped" : c.status === "completed" ? "Finished" : "Cancelled"}</span>
          <span className="muted">{c.net > 0 ? `${gbp(c.net)} charged` : "nothing charged"}</span></li>)}</ul></details>}
      </section>)}
    {d.children.filter((c) => c.courses.length).length > 1 && <div className="tw"><table className="pay-tbl pay-all">{payCols(d.terms.length)}<tbody><tr className="pay-tot"><td><b>All children: totals</b></td><td className="n"><b>{gbp(allCourses.reduce((a, c) => a + courseTotal(c), 0))}</b></td>
      {d.terms.map((t, i) => { const v = termSum(allCourses, i); return <td key={t.id} className="n">{v ? <b>{gbp(v)}</b> : <span className="muted">—</span>}</td>; })}</tr></tbody></table></div>}
    <section className="card pay-hist" id="history"><div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}><h2 style={{ margin: 0 }}>Payment history</h2><span className="grow" style={{ flex: 1 }} /><PrintButton /></div>
      {hist.length === 0 ? <p className="empty">No payments yet.</p> : <div className="tw"><table><thead><tr><th>Date paid</th><th>Payment</th><th className="n">Amount</th><th>Receipt</th></tr></thead><tbody>
        {hist.map((h) => <tr key={h.key} id={`pay-${h.key}`}><td style={{ whiteSpace: "nowrap", verticalAlign: "top" }}>{dm(h.day)} {h.day.slice(0, 4)}</td>
          <td><b>{h.title}</b>{(h.lines.length > 1 || h.lines[0]?.what !== h.title) && <ul className="pay-lines">{h.lines.map((l, k) => <li key={k}><span>{l.who ? `${l.who}: ` : ""}{l.what}</span><span>{gbp(l.amount)}</span></li>)}</ul>}</td>
          <td className="n" style={{ verticalAlign: "top" }}><b>{gbp(h.total)}</b>{h.refunded > 0 && <div className="muted" style={{ fontSize: 13 }}>−{gbp(h.refunded)} refunded</div>}</td>
          <td style={{ verticalAlign: "top" }}>{h.ref ? <a className="abtn sm" href={`/parent/payments/receipt?ref=${encodeURIComponent(h.ref)}`} target="_blank" rel="noopener">Receipt</a> : <span className="muted" style={{ fontSize: 13.5 }}>Ask us</span>}</td></tr>)}
      </tbody></table></div>}
      <p className="cs" style={{ marginTop: 8 }}>Receipts open on Stripe, who handle our payments. No receipt link? Message us and we’ll send one.</p></section>
    <p className="note">Each course costs its lessons × its price per lesson, paid in equal termly payments. Swapping charges the new course for its lessons from the start of the term you move in, less what you’ve already paid for that term. Cancelling needs one full term’s notice for KS3 and Pre-GCSE courses and two full terms’ notice for GCSE courses, as agreed when you booked. Within 14 days of the first lesson, before the Classroom is used, you can cancel for a full refund.{online ? null : " To update your card, message us for now: card payments online are coming."}</p>
    {/* 27 Nov (Alfonso): Swap or cancel at the bottom, under how swapping and cancelling work */}
    <div className="sc-bottom">
      {live.length > 0 && <SwapCancel>{d.children.flatMap((st) => st.courses.filter((c) => X[c.id]).map((c) => { const x = X[c.id];
        return <section key={c.id} className="sc-course"><h3><span className="dot" style={{ background: c.colour }} /> {st.first}: {c.level} {c.subject}</h3>
          <div style={{ display: "grid", gap: 10, background: "var(--soft)", borderRadius: 10, padding: 12, marginTop: 8, maxWidth: "none" }}>
                {x.sw.length > 0 && <form action={parentSwapAction} style={{ display: "grid", gap: 8 }}><input type="hidden" name="id" value={c.id} /><b>Swap to another class</b>
                  <select name="to" className="mini">{x.sw.map((o) => <option key={o.id} value={o.id}>{o.name}{o.slots ? ` · ${o.slots}` : ""}</option>)}</select>
                  <select name="start" className="mini"><option value="current">Move now: the new course’s lessons from the start of this term</option><option value="next">From next term (nothing to pay now)</option></select>
                  <div><button className="abtn sm" type="submit">Swap</button></div></form>}
                {x.pre && <form action={parentCancelAction} style={{ display: "grid", gap: 8, borderTop: x.sw.length ? "1px solid var(--line)" : 0, paddingTop: x.sw.length ? 10 : 0 }}><input type="hidden" name="id" value={c.id} />
                  <b>Cancel {c.subject}</b><span>{x.pre.cooling ? <>You’re within the 14-day cooling-off period: everything is cancelled{x.pre.refund ? <> and {gbp(x.pre.refund)} is refunded</> : null}.</>
                    : <>{x.pre.notice} term{x.pre.notice > 1 ? "s’" : "’s"} notice: lessons and payments continue{x.pre.lastTerm ? ` to the end of ${x.pre.lastTerm}` : ""} ({gbp(x.pre.stillDue)} still to pay){x.pre.notCharged ? <>, then nothing more ({gbp(x.pre.notCharged)} not charged)</> : null}.</>}</span>
                  <div><button className="abtn sm danger" type="submit">{x.pre.cooling ? "Cancel and refund" : "Cancel with notice"}</button></div></form>}
              </div></section>; }))}</SwapCancel>}
    </div>
  </>;
}

// 27 Nov (Alfonso): one payment in the table: the amount, and its date in a colour-coded tab (key above the table).
// Paid (green, opens the payment history), due (grey), late: declined or overdue (red, opens Overdue).
function PayCell({ cell, late }: { cell: { status: string; amount: number; due_on: string; paid_on?: string | null }; late: boolean }) {
  const date = dm(cell.status === "paid" && cell.paid_on ? cell.paid_on : cell.due_on);
  const tab = late ? <a href="#late" className="pc-tab late" title={cell.status === "failed" ? "Declined: see Overdue at the top" : "Overdue: see the top of the page"}>{date}</a>
    : cell.status === "paid" ? <a href="#history" className="pc-tab paid" title={`Paid ${date}: see your payment history`}>{date}</a>
    : cell.status === "scheduled" ? <span className="pc-tab due" title={`Due ${date}`}>{date}</span>
    : cell.status === "processing" ? <span className="pc-tab info" title="Being collected">{date}</span>
    : cell.status === "refunded" || cell.status === "part_refunded" ? <a href="#history" className="pc-tab info">{cell.status === "refunded" ? "Refunded" : "Part refund"}</a>
    : <span className="pc-tab none">{cell.status === "waived" ? "Waived" : "Not charged"}</span>;
  return <div className="pc"><span>{gbp(cell.amount)}</span>{tab}</div>;
}

/** 27 Nov (Alfonso: "can all children totals line up accurately with the term totals"): every payments table has the same
 *  column widths (course, totals, then the terms sharing the rest), so the All children row lines up with each child's. */
function payCols(terms: number) {
  return <colgroup><col style={{ width: "30%" }} /><col style={{ width: "13%" }} />{Array.from({ length: terms }, (_, i) => <col key={i} style={{ width: `${57 / Math.max(1, terms)}%` }} />)}</colgroup>;
}
