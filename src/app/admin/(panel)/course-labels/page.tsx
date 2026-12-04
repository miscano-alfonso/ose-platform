import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { LABEL_KEYS, labelWords } from "@/lib/course-labels";
import { courseLabelsAction, shortNamesAction, labelRulesAction, cardTextsAction } from "./actions";
import { cardTexts, CARD_TEXT_KEYS, DEFAULT_CARD_TEXTS } from "@/lib/course-labels";
import { withSchool } from "@/lib/db";

export const dynamic = "force-dynamic";

// Settings → Course labels: the wording of the stickers on course cards ("Few spaces left", "Launching Soon!"…).
export default async function CourseLabels({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const [sp] = await Promise.all([searchParams, requireStaff()]);
  const [w, ct] = await Promise.all([labelWords(), cardTexts()]);
  const subjects = await withSchool((q) => q<{ id: string; name: string; short_name: string | null; used: boolean }>(`select s.id, s.name, s.short_name,
    exists (select 1 from course_groups g where g.subject_id = s.id) as used from subjects s order by s.name`)).catch(() => []);
  const rules = (await withSchool((q) => q<{ few: number; almost: number }>(`select few_places_at::int as few, almost_full_at::int as almost from schools where id = current_school()`)).catch(() => []))[0] ?? { few: 5, almost: 2 };
  return <>
    <div className="top"><div><h1>Course labels</h1><div className="sub">The stickers on course cards on the website, and short subject names for the dashboards. Change the wording here; which label each class shows is set in <Link href="/admin/classes">Classes</Link> (Website label), or chosen automatically.</div></div></div>
    {sp.ok && <p className="note msg">{sp.ok}</p>}
    <form action={courseLabelsAction} className="card" style={{ display: "grid", gap: 14, maxWidth: 720 }}>
      {LABEL_KEYS.map((k) => <label className="fld" key={k.key}>{k.hint}
        <input name={k.key} defaultValue={w[k.key]} maxLength={40} required /></label>)}
      <div><button className="abtn pri" type="submit">Save</button></div>
    </form>
    {/* 4 Dec (Alfonso): the wording on waiting-list courses */}
    <h2 id="card-text" style={{ marginTop: 28 }}>Waiting-list course wording</h2>
    <p className="muted" style={{ maxWidth: 720 }}>What families read on the website under a waiting-list course’s day and time (on its card and its course page). Leave a box empty to use the standard wording.</p>
    <form action={cardTextsAction} className="card" style={{ display: "grid", gap: 14, maxWidth: 720 }}>
      {CARD_TEXT_KEYS.map((k) => <label className="fld" key={k.key}>{k.name}
        <textarea name={k.key} defaultValue={ct[k.key]} maxLength={k.max} rows={2} placeholder={DEFAULT_CARD_TEXTS[k.key]} style={{ font: "inherit", border: "1px solid var(--line)", background: "var(--panel)", color: "var(--ink)", borderRadius: 8, padding: "7px 9px" }} /><small>{k.hint}</small></label>)}
      <div><button className="abtn pri" type="submit">Save</button></div>
    </form>
    {/* 28 Nov (Alfonso): the rules behind "Automatic" */}
    <h2 id="auto" style={{ marginTop: 28 }}>Automatic labels</h2>
    <p className="muted" style={{ maxWidth: 720 }}>Every class set to <b>Automatic</b> (the default, in Classes → Edit → Website label) picks its label from the facts, checked in this order. Choose a label for a class there to override it.</p>
    <form action={labelRulesAction} className="card lbl-rules" style={{ maxWidth: 720 }}>
      <ol>
        <li><b>{w.launching_soon}</b> while the class is on a waiting list (not open yet).</li>
        <li>No label once it’s full or closed.</li>
        <li><b>{w.almost_full}</b> when <input type="number" name="almost" min={0} max={50} defaultValue={rules.almost} aria-label="Almost full at" /> or fewer places are left.</li>
        <li><b>{w.few_spaces}</b> when <input type="number" name="few" min={0} max={50} defaultValue={rules.few} aria-label="Few spaces left at" /> or fewer places are left.</li>
        <li><b>{w.new_group}</b> while nobody has booked yet.</li>
        <li>Otherwise no label.</li>
      </ol>
      <div><button className="abtn pri" type="submit">Save the rules</button></div>
    </form>
    {/* 26 Nov (Alfonso): short names for subjects, used on the dashboards */}
    <h2 id="short" style={{ marginTop: 28 }}>Short subject names</h2>
    <p className="muted" style={{ maxWidth: 720 }}>Used on the teacher, parent and student dashboards, so class names and the student menu read simpler (e.g. “KS3 English” instead of “KS3 English Language”). The website, reports and emails keep the full name. Leave a box empty to use the full name.</p>
    <form action={shortNamesAction} className="card" style={{ display: "grid", gap: 10, maxWidth: 720 }}>
      {subjects.filter((s) => s.used || s.short_name).map((s) => <label key={s.id} className="fld" style={{ display: "grid", gridTemplateColumns: "minmax(180px, 1fr) minmax(160px, 1fr)", alignItems: "center", gap: 12 }}>
        <span>{s.name}</span><input type="hidden" name="sid" value={s.id} />
        <input name={`short_${s.id}`} defaultValue={s.short_name ?? ""} placeholder={s.name} maxLength={40} aria-label={`Short name for ${s.name}`} /></label>)}
      <div><button className="abtn pri" type="submit">Save short names</button></div>
    </form>
  </>;
}
