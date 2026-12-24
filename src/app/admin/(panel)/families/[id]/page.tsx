import { sendLabels, NEEDS } from "@/lib/send";
import Link from "next/link";
import { notFound } from "next/navigation";
import { familyDetail, cancelPreview, swapOptions, addCourseOptions, type Cell } from "@/lib/families";
import { addCourseAction, repriceFamilyAction, setAgreedPriceAction, familyDetailsAction, cancelCourseAction, waiveNoticeAction, setInstalmentAction, setJoinedAction, swapCourseAction, familyTermAction, familyCheckAction, viewAsFamilyAction, saveStudentSendAction } from "../../../actions";
import { money } from "@/lib/format";
import { getTodos } from "@/lib/family-todos";
import { FamilyTodos } from "../FamilyTodos";

export const dynamic = "force-dynamic";
const day = (d: string) => new Date(d.slice(0, 10) + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const CELL: Record<string, [string, string]> = { paid: ["good", "Paid"], scheduled: ["mute", "Due"], processing: ["info", "Processing"], failed: ["bad", "Failed"],
  refunded: ["info", "Refunded"], part_refunded: ["info", "Part refund"], cancelled: ["mute", "Not charged"], waived: ["mute", "Waived"] };
function age(dob: string | null) {
  if (!dob) return null; const b = new Date(dob), n = new Date(); let a = n.getFullYear() - b.getFullYear(); if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
  const sy = n.getMonth() >= 8 ? n.getFullYear() : n.getFullYear() - 1, yr = sy - b.getFullYear() - (b.getMonth() >= 8 ? 1 : 0) - 4;
  return `Age ${a} · Year ${yr}`;
}
function CellView({ c, term, family }: { c: Cell; term: number; family: string }) {
  if (!c) return <span className="muted">—</span>;
  const [tone, label] = CELL[c.status] ?? ["mute", c.status];
  return <div style={{ display: "grid", gap: 2, justifyItems: "end" }}><span>{money(c.amount)}</span><span className={`pill ${tone}`} style={{ fontSize: 12.5 }}>{label}</span>
    {(c.status === "scheduled" || c.status === "failed") && <form action={familyTermAction}><input type="hidden" name="parent" value={family} /><input type="hidden" name="term" value={term} /><input type="hidden" name="to" value="paid" />
      <button className="lnk" type="submit" title={`Mark term ${term} paid for the whole family`}>Mark paid</button></form>}
    {/* 26 Nov: change this course's term on its own (the line above changes the whole family's term) */}
    {!["processing", "refunded", "part_refunded"].includes(c.status) && <details className="cell-more"><summary className="lnk" title="Change this course’s term only">This course…</summary>
      <div className="cell-menu">{([["paid", "Paid"], ["scheduled", "Due"], ["waived", "Not charged"]] as const).filter(([k]) => k !== c.status && !(k === "waived" && c.status === "cancelled")).map(([k, l]) =>
        <form key={k} action={setInstalmentAction}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="family" value={family} /><input type="hidden" name="to" value={k} />
          <button className="lnk" type="submit">{l}</button></form>)}</div></details>}</div>;
}

const ARCHIVED = (c: { status: string }) => ["cancelled", "swapped", "completed"].includes(c.status);

export default async function Family({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const f = await familyDetail(id);
  if (!f) notFound();
  const live = f.children.flatMap((c) => c.courses).filter((c) => c.status === "active" && !c.notice_given_on);
  const [previews, swaps] = await Promise.all([Promise.all(live.map((c) => cancelPreview(c.id))), Promise.all(live.map((c) => swapOptions(c.id, true)))]);
  const P = Object.fromEntries(live.map((c, i) => [c.id, { pre: previews[i], swaps: swaps[i] }]));
  const todos = (await getTodos()).filter((t) => t.family === f.id);
  // 24 Dec: the classes each child could be added to (the office's "Add a course")
  const ADD = Object.fromEntries(await Promise.all(f.children.map(async (ch) => [ch.id, await addCourseOptions(ch.id)] as const)));
  return <>
    <p className="backlink"><Link className="abtn sm" href="/admin/families">← Families</Link></p>
    <div className="top"><div><h1>{f.first} {f.last}</h1><div className="sub"><a href={`mailto:${f.email}`}>{f.email}</a>{f.phone ? ` · ${f.phone}` : ""}{f.heard ? ` · found us by ${f.heard.toLowerCase()}` : ""} · courses booked online by the parent</div></div>
      <span className="grow" /><form action={viewAsFamilyAction}><input type="hidden" name="kind" value="p" /><input type="hidden" name="id" value={f.id} /><button className="abtn sm" type="submit">View as this family</button></form></div>
    {sp.ok && <p className="note msg">{sp.ok}</p>}{sp.err && <p className="note msg bad">{sp.err}</p>}
    {/* 24 Dec (Alfonso): edit the parent's and children's names and emails */}
    <details className="send-edit" style={{ marginBottom: 14 }}><summary>Edit details</summary>
      <form action={familyDetailsAction} className="fam-details" style={{ marginTop: 10 }}><input type="hidden" name="family" value={f.id} />
        <div className="eform">
          <label className="fld">Parent’s first name<input name="pfirst" required maxLength={60} defaultValue={f.first} /></label>
          <label className="fld">Parent’s last name<input name="plast" required maxLength={60} defaultValue={f.last} /></label>
          <label className="fld">Parent’s email<input name="email" type="email" required maxLength={120} defaultValue={f.email} /><small>They sign in with this</small></label>
          <label className="fld">Phone<input name="phone" maxLength={30} defaultValue={f.phone ?? ""} /></label></div>
        {f.children.map((c) => <div className="eform" key={c.id} style={{ marginTop: 10 }}><input type="hidden" name="kid" value={c.id} />
          <label className="fld">Child’s first name<input name={`kf_${c.id}`} required maxLength={60} defaultValue={c.first} /></label>
          <label className="fld">Child’s last name<input name={`kl_${c.id}`} required maxLength={60} defaultValue={c.last} /></label>
          <label className="fld">{c.first}’s Google account<input name={`ke_${c.id}`} type="email" maxLength={120} defaultValue={c.email ?? ""} placeholder="None yet" /><small>Used for Classroom and Meet attendance</small></label></div>)}
        <p className="muted" style={{ fontSize: 14, margin: "10px 0" }}>Nothing is emailed. Stripe keeps the email it already has for card payments.</p>
        <button className="abtn pri sm" type="submit">Save details</button></form></details>
    {f.note && <p className="note msg">{f.note}</p>}
    <div className="card" style={{ background: "var(--soft)" }}><b>Invoices and receipts go to:</b> {f.invoiceTo.join(", ")}
      {f.guardian && <> · {f.guardian.name} ({f.guardian.relationship.toLowerCase()}) {f.guardian.reports ? "also gets reports" : "doesn’t get reports"}</>}
      {" "}· Marketing: {f.first} {f.marketing ? "yes" : "no"}{f.guardian && `, ${f.guardian.name.split(" ")[0]} ${f.guardian.marketing}`}{f.address ? ` · ${f.address}` : ""}
      {" "}· Other parents can {f.contact ? "" : "not "}ask to swap contact details</div>
    <div className="tiles">
      <div className="tile"><span className="k">Paid this year</span><span className="v" style={{ fontSize: 26 }}>{money(f.paid)}</span></div>
      <div className="tile"><span className="k">Still to pay</span><span className="v" style={{ fontSize: 26 }}>{money(f.toPay)}</span></div>
      <div className={`tile${f.failed ? " alert" : ""}`}><span className="k">Failed</span><span className="v" style={{ fontSize: 26 }}>{money(f.failed)}</span></div>
      <div className="tile"><span className="k">Customer since</span><span className="v" style={{ fontSize: 22 }}>{day(f.since)}</span></div>
    </div>

    <FamilyTodos items={todos} names={{}} back={`/admin/families/${f.id}`} compact />
    {f.children.map((st) => { const disc = st.courses.find((c) => c.status === "active" && c.discount > 0); return <section className="card" key={st.id}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>{st.first} {st.last}</h2>{st.level && <span className="pill mute">{st.level}</span>}{age(st.dob) && <span className="pill mute">{age(st.dob)}</span>}
        {st.send === "yes" && sendLabels(st.needs, st.send_details).map((n) => <span key={n} className="pill warn" style={{ marginLeft: 4 }} title={`${st.send_details ?? ""}${st.adjustments ? ` · What helps: ${st.adjustments}` : ""}`}>{n}</span>)}
        {disc && disc.list > 0 && Math.round(disc.discount / disc.list * 100) >= 1 && <span className="pill info">{Math.round(disc.discount / disc.list * 100)}% bundle discount</span>}
        {st.att != null && <span className={`pill ${st.att < 50 ? "bad" : st.att < 80 ? "warn" : "good"}`}>Attendance {st.att}%</span>}
        {st.email && <span className="muted" style={{ fontSize: 14.5 }}>{st.email}</span>}</div>
      {(() => { const cur = st.courses.filter((c) => !ARCHIVED(c)), old = st.courses.filter(ARCHIVED);
        const rowOf = (c: (typeof st.courses)[number]) => { const x = P[c.id]; return <tr key={c.id}>
          <td><span className="dot" style={{ background: c.colour }} /> <b>{c.subject}</b> <span className="muted">{c.level} · {c.code}</span>
            {c.status !== "active" && <> <span className="pill mute">{c.status === "cancelled" ? "Cancelled" : c.status === "swapped" ? "Swapped" : c.status}</span></>}
            {c.notice_given_on && c.status === "active" && <> <span className="pill warn">Notice given {day(c.notice_given_on)}</span>
              <form action={waiveNoticeAction} style={{ display: "inline" }}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="family" value={f.id} />
                <button className="abtn sm" type="submit" title="Leaves the class today; the payments still to come aren’t charged">End now, waive the rest of the notice</button></form></>}
            {c.needs_check && <> <span className="pill warn">Needs a check</span></>}
            <div className="muted" style={{ fontSize: 14 }}><details className="joined-edit"><summary className="lnk" title="Change the join date">joined {day(c.enrolled_on)}</summary>
              <form action={setJoinedAction} className="joined-form"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="family" value={f.id} />
                <input type="date" name="on" className="mini" defaultValue={c.enrolled_on.slice(0, 10)} required /><button className="abtn sm" type="submit">Save</button></form></details> · {c.notice_terms ?? 1} term{(c.notice_terms ?? 1) > 1 ? "s’" : "’s"} notice{" · "}<details className="joined-edit"><summary className="lnk" title="Change the price agreed for this course">{c.discount ? `was ${money(c.list)}` : `price ${money(c.list)}`}</summary>
                <form action={setAgreedPriceAction} className="joined-form"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="family" value={f.id} />
                  <label className="muted">Whole course, before the family discount £<input name="price" className="mini" inputMode="decimal" style={{ width: 90 }} defaultValue={((c.agreed ?? c.list) / 100).toFixed(2)} required /></label>
                  <button className="abtn sm" type="submit" title="Re-prices every term of this course at the family discount, including terms marked paid here (not Stripe payments). Nothing is charged or emailed">Save and re-price</button></form></details>{c.end_reason ? ` · ${c.end_reason}` : ""}{c.note ? ` · ${c.note}` : ""}</div>
            {x && <details className="edit" style={{ marginTop: 6 }}><summary className="abtn sm">Cancel or swap</summary>
              <div style={{ display: "grid", gap: 10, background: "var(--soft)", borderRadius: 10, padding: 12, marginTop: 8, maxWidth: 560 }}>
                {x.pre && <form action={cancelCourseAction} style={{ display: "grid", gap: 8 }}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="family" value={f.id} />
                  <b>Cancel {c.subject} for {st.first}?</b>
                  <span>{x.pre.cooling ? <>Within the 14-day cooling-off period: everything is cancelled{x.pre.refund ? <> and {money(x.pre.refund)} is refunded</> : null}.</>
                    : <>{x.pre.notice} term{x.pre.notice > 1 ? "s’" : "’s"} notice: lessons and payments continue{x.pre.lastTerm ? ` to the end of ${x.pre.lastTerm}` : ""} ({money(x.pre.stillDue)} still due){x.pre.notCharged ? <>, then {money(x.pre.notCharged)} isn’t charged</> : null}.</>}</span>
                  <input name="reason" className="mini" maxLength={200} placeholder="Reason (optional)" />
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}><button className="abtn sm danger" type="submit">{x.pre.cooling ? "Cancel and refund" : "Cancel with notice"}</button>
                    {!x.pre.cooling && <button className="abtn sm" type="submit" name="waive" value="1">Cancel now, waive the notice</button>}</div></form>}
                {x.swaps.length > 0 ? <form action={swapCourseAction} style={{ display: "grid", gap: 8, borderTop: "1px solid var(--line)", paddingTop: 10 }}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="family" value={f.id} />
                  <b>Or swap to another class</b>
                  <select name="to" className="mini" required>{x.swaps.map((o) => <option key={o.id} value={o.id}>{o.name}{o.slots ? ` · ${o.slots}` : ""}{o.full ? " · full" : o.places != null ? ` · ${o.places} places` : ""}</option>)}</select>
                  <select name="start" className="mini"><option value="current">Move now: the new course’s lessons from the start of this term</option><option value="next">From next term (nothing to pay now)</option></select>
                  <div><button className="abtn sm" type="submit">Swap</button></div></form> : <span className="muted">No other class this year to swap to.</span>}
              </div></details>}
            {c.needs_check && <form action={familyCheckAction} style={{ marginTop: 6 }}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="family" value={f.id} /><button className="abtn sm" type="submit">Mark checked</button></form>}
          </td>
          <td className="n">{money(c.net)}</td>
          {c.cells.map((cell, i) => <td key={i} className="n"><CellView c={cell} term={f.terms[i].number} family={f.id} /></td>)}<td /></tr>; };
        return <><div className="tw" style={{ marginBottom: 0 }}><table><thead><tr><th>Course</th><th className="n">Year</th>{f.terms.map((t) => <th key={t.id} className="n">T{t.number}</th>)}<th /></tr></thead><tbody>
        {cur.length === 0 ? <tr><td colSpan={f.terms.length + 3} className="muted">{old.length ? "No current courses." : "No courses this year."}</td></tr> : cur.map(rowOf)}
      </tbody></table></div>
      {/* 24 Dec (Alfonso): cancelled, swapped and finished courses fold away here */}
      {old.length > 0 && <details className="send-edit arch-courses"><summary>Archived courses ({old.length})</summary>
        <div className="tw" style={{ marginBottom: 0, marginTop: 8 }}><table><thead><tr><th>Course</th><th className="n">Year</th>{f.terms.map((t) => <th key={t.id} className="n">T{t.number}</th>)}<th /></tr></thead><tbody>{old.map(rowOf)}</tbody></table></div></details>}</>; })()}
      {st.send === "yes" && <p className="note" style={{ margin: "8px 0 0" }}><b>Support needs:</b> {st.send_details}{st.adjustments ? ` · What helps: ${st.adjustments}` : ""}{st.share ? " · shared with teachers" : " · not shared with teachers"}</p>}
      {/* 24 Dec (Alfonso): add a course the child is booked on that isn't here yet, with any terms already paid */}
      {(ADD[st.id] ?? []).length > 0 && <details className="send-edit"><summary>Add a course</summary>
        <form action={addCourseAction} className="eform" style={{ marginTop: 10 }}><input type="hidden" name="family" value={f.id} /><input type="hidden" name="student" value={st.id} />
          <label className="fld">Class<select name="group" required defaultValue=""><option value="" disabled>Choose a class…</option>{ADD[st.id].map((o) => <option key={o.id} value={o.id}>{o.name}{o.places != null ? ` · ${o.places} place${o.places === 1 ? "" : "s"} left` : ""}</option>)}</select></label>
          <label className="fld">Joined<input type="date" name="joined" /></label>
          <label className="fld">Joins from<select name="from" defaultValue="1">{f.terms.map((t) => <option key={t.number} value={t.number}>Term {t.number}{t.number > 1 ? ` (Terms 1–${t.number - 1} not charged)` : ""}</option>)}</select></label>
          <fieldset className="fld" style={{ border: 0, padding: 0, margin: 0 }}><legend>Terms already paid</legend><div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {f.terms.map((t) => <label key={t.number} style={{ display: "flex", gap: 5, alignItems: "center" }}><input type="checkbox" name="paidterm" value={t.number} /> T{t.number}</label>)}</div></fieldset>
          <label className="fld">Note<input name="note" maxLength={200} placeholder="Optional, e.g. paid by invoice" /></label>
          <button className="abtn pri sm" type="submit">Add the course</button></form>
        <p className="cs" style={{ margin: "8px 0 0" }}>Terms before “Joins from” aren’t charged. Ticked terms are marked paid (paid outside the platform). The others become termly payments at the family’s discount, charged on each term’s bill date. Nothing is emailed. Joined is left as today if empty.</p></details>}
      <details className="send-edit"><summary>{st.send === "yes" || st.send === "discuss" ? "Edit SEND details" : "Add SEND details"}</summary>
        <form action={saveStudentSendAction} className="send-form"><input type="hidden" name="family" value={f.id} /><input type="hidden" name="student" value={st.id} />
          <fieldset><legend>Special educational needs or disabilities?</legend><div className="ct-pills">
            {[["no", "No"], ["yes", "Yes"], ["discuss", "Parent would like to talk"]].map(([v, l]) => <label key={v}><input type="radio" name="has" value={v} defaultChecked={(st.send ?? "no") === v} /><span>{l}</span></label>)}</div></fieldset>
          <fieldset><legend>Needs</legend><div className="ct-pills">{NEEDS.map((n) => <label key={n}><input type="checkbox" name="needs" value={n} defaultChecked={!!st.needs?.includes(n)} /><span>{n}</span></label>)}</div></fieldset>
          <label className="fld">Description<textarea name="details" rows={2} maxLength={2000} defaultValue={st.send_details ?? ""} placeholder="e.g. Diagnosed with ADHD in Year 5" /></label>
          <label className="fld">What helps in lessons<textarea name="adjustments" rows={2} maxLength={2000} defaultValue={st.adjustments ?? ""} placeholder="e.g. Short tasks with clear steps" /></label>
          <label className="send-tick"><input type="checkbox" name="share" value="1" defaultChecked={st.share ?? true} /> Share with the student’s teachers</label>
          <label className="send-tick"><input type="checkbox" name="ehcp" value="1" defaultChecked={!!st.ehcp} /> Has an EHCP</label>
          <div><button className="abtn sm pri" type="submit">Save SEND details</button></div>
        </form></details>
      {!!st.files?.length && <p className="note" style={{ margin: "6px 0 0" }}><b>Reports from the parent:</b> {st.files.map((f, i) => <span key={f.id}>{i ? " · " : ""}<a href={`/admin/student-file/${f.id}`}>{f.name}</a></span>)}</p>}
    </section>; })}

    <div className="card" style={{ background: "var(--soft)" }}>{f.agreed ? <><b>Terms & Conditions</b> (version {f.agreed.version}) agreed at checkout by {f.first} {f.last} on {day(f.agreed.at)}, including the notice period for each course. <span className="muted">Stored with the order: version, time and browser.</span></>
      : <><b>Terms & Conditions:</b> agreed with TechSaga before the move; new bookings record the version, time and browser.</>}</div>
    {/* 24 Dec (Alfonso): re-price after a course is added, so every course has the family's course-count discount */}
    <details className="send-edit" style={{ margin: "0 0 12px" }}><summary>Re-price with the family discount</summary>
      <form action={repriceFamilyAction} className="eform" style={{ marginTop: 10 }}><input type="hidden" name="family" value={f.id} />
        <label className="fld">From<select name="from" defaultValue="1">{f.terms.map((t) => <option key={t.number} value={t.number}>Term {t.number}</option>)}</select></label>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" name="paid" value="1" /> Also correct terms marked paid here (not ones taken through Stripe)</label>
        <button className="abtn sm" type="submit">Re-price</button></form>
      <p className="cs" style={{ margin: "8px 0 0" }}>Each course’s terms from the chosen term get the discount for the family’s number of courses now. Nothing is charged or emailed.</p></details>
    <p className="note">Each course’s yearly price is split into equal termly instalments, charged on each term’s bill date. Paid instalments are never changed when a course is cancelled. When a course is swapped in the current term, the difference is charged or refunded; swapping from next term costs nothing now. “Mark paid” marks that term paid for the whole family (for example, paid to TechSaga).</p>
  </>;
}
