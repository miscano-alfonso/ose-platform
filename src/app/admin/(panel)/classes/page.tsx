import { labelWords } from "@/lib/course-labels";
import { ClassroomPicker } from "../../ClassroomPicker";
import { ExpandRow } from "../../ExpandRow";
import Link from "next/link";
import { getGroups, pendingInvites, classDefaults } from "@/lib/admin-data";
import { classFormOptions } from "@/lib/rules";
import { updateGroupAction, addClassAction, remindInviteAction, runInvitesAction, saveInviteCfgAction, saveClassDefaultsAction } from "../../actions";
import { invitePlan, inviteStatus } from "@/lib/classroom-invites";
import { yearLabel } from "@/lib/format";
import { videoSettings } from "@/lib/checkins";
import { toolById } from "@/lib/video";

const MODE: Record<string, string> = { auto: "Close when full", keep_open: "Keep open past capacity", full: "Mark as full now" };
const LABEL: Record<string, string> = { auto: "Automatic", off: "No label", few_spaces: "Few spaces left", almost_full: "Almost full", new_group: "New Group!", launching_soon: "New Group Launching Soon!" };
const STATUS: Record<string, string> = { open: "Open", waitlist: "Waiting list", priority: "Waiting-list priority", closed: "Closed", hidden: "Hidden" };
const HOME: Record<string, string> = { auto: "Automatic (when places are free)", show: "Always show", hide: "Never show" };
const onHome = (g: { homepage: string; bookable: boolean; status: string }) => g.status !== "hidden" && g.status !== "closed" && (g.homepage === "show" || (g.homepage === "auto" && g.bookable));
const statusPill = (s: string, full: boolean) => full && (s === "open" || s === "priority") ? <span className="pill warn">Full</span>
  : s === "open" ? <span className="pill good">Open</span> : s === "waitlist" || s === "priority" ? <span className="pill info">{STATUS[s]}</span> : <span className="pill mute">{STATUS[s]}</span>;

export default async function Classes({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; level?: string; sort?: string }> }) {
  const sp = await searchParams;
  const [all, opts, pend, plan, inv, vid, def] = await Promise.all([getGroups(), classFormOptions(), pendingInvites(), invitePlan(), inviteStatus(), videoSettings(), classDefaults()]);
  const words = await labelWords();
  const tool = toolById(vid.tool);
  const nIn = plan.invite.length + plan.tasterInvite.length, nOut = plan.remove.length + plan.tasterRemove.length;
  const levels = [...new Set(all.map((g) => g.level))];
  const level = levels.includes(sp.level ?? "") ? sp.level! : "All";
  // 28 Nov (Alfonso: "sort functionality, so i can see what classes could do with a sales push"): sort by any column
  const SORTS: Record<string, (a: (typeof all)[number], b: (typeof all)[number]) => number> = {
    class: (a, b) => `${a.level} ${a.subject}`.localeCompare(`${b.level} ${b.subject}`),
    teacher: (a, b) => (a.teacher ?? "~").localeCompare(b.teacher ?? "~"),
    lessons: (a, b) => (a.slots ?? "~").localeCompare(b.slots ?? "~"),
    places: (a, b) => (a.capacity ? a.taken / a.capacity : 1) - (b.capacity ? b.taken / b.capacity : 1) || a.taken - b.taken,
    places_desc: (a, b) => (b.capacity ? b.taken / b.capacity : 1) - (a.capacity ? a.taken / a.capacity : 1) || b.taken - a.taken,
    status: (a, b) => a.status.localeCompare(b.status),
  };
  const sort = sp.sort && SORTS[sp.sort] ? sp.sort : "";
  const groups = all.filter((g) => level === "All" || g.level === level).sort(sort ? SORTS[sort] : () => 0);
  const sortHref = (k: string) => { const p = new URLSearchParams({ ...(level !== "All" ? { level } : {}), ...(k ? { sort: k } : {}) }); return `/admin/classes${p.size ? "?" + p : ""}`; };
  const Th = ({ k, label }: { k: string; label: string }) => { const on = sort === k || (k === "places" && sort === "places_desc");
    const next = k === "places" ? (sort === "places" ? "places_desc" : sort === "places_desc" ? "" : "places") : sort === k ? "" : k;
    return <th aria-sort={on ? (sort === "places_desc" ? "descending" : "ascending") : undefined}><Link className="th-sort" href={sortHref(next)} title={k === "places" ? "Emptiest first, then fullest first" : `Sort by ${label.toLowerCase()}`}>{label}{on ? (sort === "places_desc" ? " ↓" : " ↑") : ""}</Link></th>; };
  const years = [...new Set(groups.map((g) => g.year_label))];
  return <>
    <div className="top"><div><h1>Classes</h1><div className="sub">{groups.length} classes. Edit a row to change its capacity, override, website label, status or whether it shows under Space Available on the homepage.</div></div></div>
    {sp.ok && <p className="note msg">{sp.ok}</p>}{sp.err && <p className="note msg bad">{sp.err}</p>}
    <section className="card"><h2>Google Classroom invitations</h2>
      <p className="cs">When a place is confirmed, the student is invited to the class’s Google Classroom at the Google account the parent gave for them, and Google emails them the invitation. When a place is cancelled, moved to another class, or a taster doesn’t go on to book, they’re taken out of the Classroom. Tasters booked on the website are invited straight away and taken out 3 days after their taster lesson unless they book the course. Students who finish a course keep their work. Invitations come from ose@.</p>
      {inv.ready !== "ok" && <p className="note msg bad">{inv.ready === "none" ? "Connect the recordings account (ose@) first" : "Connect ose@ again so the site may send Classroom invitations (Google will ask for one more permission)"}: <Link href="/admin/recordings?tab=settings">Recordings → Settings</Link>.</p>}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", margin: "6px 0 10px" }}>
        <form action={runInvitesAction}><button className="abtn pri" type="submit" disabled={inv.ready !== "ok" || (nIn + nOut === 0)}>Send now{nIn + nOut ? ` (${nIn} to invite, ${nOut} to take out)` : ""}</button></form>
        <form action={saveInviteCfgAction} style={{ display: "flex", gap: 8, alignItems: "center" }}><label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" name="auto" defaultChecked={inv.cfg.auto} /> Do this automatically, about every hour</label><button className="abtn sm" type="submit">Save</button></form>
      </div>
      {inv.last.at && <p className="muted" style={{ fontSize: 14, margin: "0 0 8px" }}>Last run {new Date(inv.last.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}{inv.last.by && inv.last.by !== "auto" ? ` by ${inv.last.by}` : " (automatic)"}: {inv.last.error ?? `${inv.last.invited ?? 0} invited, ${inv.last.removed ?? 0} taken out.`}</p>}
      {!!inv.last.problems?.length && <ul className="note" style={{ margin: "0 0 10px", paddingLeft: 18 }}>{inv.last.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      {(nIn + nOut > 0) && <div className="tw" style={{ border: 0, marginBottom: 0 }}><table><thead><tr><th>Student</th><th>Class</th><th>What happens</th></tr></thead><tbody>
        {plan.invite.map((x) => <tr key={"i" + x.student_id + x.group_id}><td><b>{x.student}</b><br /><span className="muted">{x.email}</span></td><td>{x.class}<div className="muted" style={{ fontSize: 13 }}>{x.code}</div></td><td><span className="pill good">Invite</span>{x.old_invite || x.membership_id ? <span className="muted" style={{ fontSize: 13 }}> {x.old_invite ? "new address" : "again"}</span> : null}</td></tr>)}
        {plan.tasterInvite.map((x) => <tr key={"ti" + x.booking_id}><td><b>{x.child}</b> <span className="pill info">Taster</span><br /><span className="muted">{x.email}</span></td><td>{x.class}<div className="muted" style={{ fontSize: 13 }}>{x.code}</div></td><td><span className="pill good">Invite</span> <span className="muted" style={{ fontSize: 13 }}>until {new Date(x.until + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></td></tr>)}
        {plan.tasterRemove.map((x) => <tr key={"tr" + x.booking_id}><td><b>{x.child}</b> <span className="pill info">Taster</span><br /><span className="muted">{x.email}</span></td><td>{x.class}<div className="muted" style={{ fontSize: 13 }}>{x.code}</div></td><td><span className="pill warn">Take out</span> <span className="muted" style={{ fontSize: 13 }}>{x.why}</span></td></tr>)}
        {plan.remove.map((x) => <tr key={"r" + x.membership_id}><td><b>{x.student}</b><br /><span className="muted">{x.email ?? "no Google account"}</span></td><td>{x.class}<div className="muted" style={{ fontSize: 13 }}>{x.code}</div></td><td><span className="pill warn">{x.state === "joined" ? "Take out" : "Withdraw invitation"}</span> <span className="muted" style={{ fontSize: 13 }}>{x.why}</span></td></tr>)}
      </tbody></table></div>}
      {nIn + nOut === 0 && <p className="muted" style={{ margin: 0 }}>Nothing to send: everyone with a confirmed place has been invited.</p>}
      {plan.noEmail.length > 0 && <p className="note" style={{ marginTop: 10 }}><b>No Google account given yet ({plan.noEmail.length}):</b> {plan.noEmail.map((x) => `${x.student} (${x.class}, parent ${x.parent})`).join("; ")}. Parents add it under Your details.</p>}
      {plan.noClassroom.length > 0 && <p className="note" style={{ marginTop: 6 }}><b>Booked classes not linked to a Classroom:</b> {plan.noClassroom.join(", ")}. Add the Classroom link with Edit below.</p>}
    </section>
    {pend.length > 0 && <section className="card"><h2>Google Classroom invitations not accepted ({pend.length})</h2>
      <p className="cs">Students join a class’s Google Classroom by accepting the invitation sent to their school account. Until they do, they can’t join the lesson’s Google Meet.</p>
      <div className="tw" style={{ border: 0, marginBottom: 0 }}><table><thead><tr><th>Student</th><th>Class</th><th>Invited</th><th>Next lesson</th><th /></tr></thead><tbody>
        {pend.map((p) => <tr key={p.id}><td><b>{p.student}</b><br /><span className="muted">{p.email ?? "no Google account yet"}</span></td><td>{p.class}</td>
          <td>{new Date(p.invited_at + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}{p.reminded ? ` · reminded ${new Date(p.reminded + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}</td>
          <td>{p.next ?? "—"}</td><td><form action={remindInviteAction}><input type="hidden" name="id" value={p.id} /><button className="abtn sm" type="submit">Send a reminder</button></form></td></tr>)}
      </tbody></table></div></section>}
    <div className="segl" role="group" aria-label="Level" style={{ marginBottom: 12 }}>{["All", ...levels].map((l) => <Link key={l} href={`/admin/classes${l === "All" && !sort ? "" : "?" + new URLSearchParams({ ...(l !== "All" ? { level: l } : {}), ...(sort ? { sort } : {}) })}`} aria-current={l === level ? "true" : undefined}>{l}</Link>)}</div>
    {/* 28 Nov (Alfonso): one Capacity and Sign-ups for every class, which a class can override under Edit */}
    <form action={saveClassDefaultsAction} className="card cls-defs">
      <b>Defaults for every class</b>
      <label className="fld">Capacity<input type="number" name="capacity" min={1} max={200} defaultValue={def.capacity} required style={{ width: 90 }} /></label>
      <label className="fld">Sign-ups needed to open (waiting list)<input type="number" name="threshold" min={1} max={99} defaultValue={def.threshold} required style={{ width: 90 }} /></label>
      <button className="abtn sm" type="submit">Save</button>
      <span className="muted">Every class uses these unless you give it its own number under Edit. {all.filter((g) => g.capacity_custom || g.threshold_custom).length ? `${all.filter((g) => g.capacity_custom || g.threshold_custom).length} class${all.filter((g) => g.capacity_custom || g.threshold_custom).length === 1 ? " has" : "es have"} their own.` : ""}</span>
    </form>
    <details className="card" open={!!sp.err}><summary style={{ cursor: "pointer", fontWeight: 600 }}>Add a class</summary>
      <form action={addClassAction} className="eform" style={{ marginTop: 12 }}>
        <label className="fld">Course<select name="course" required defaultValue=""><option value="" disabled>Choose</option>
          {opts.years.map((y) => <optgroup key={y.id} label={y.label}>{opts.rules.filter((r) => r.year_id === y.id).map((r) => <option key={r.level_id + r.subject_id} value={`${y.id}|${r.level_id}|${r.subject_id}`}>{r.level} {r.subject}</option>)}</optgroup>)}</select></label>
        <label className="fld">Places<input name="capacity" type="number" min={1} max={200} defaultValue={def.capacity} style={{ width: 90 }} /></label>
        <label className="fld">Status<select name="status" defaultValue="hidden"><option value="hidden">Hidden (add times first)</option><option value="open">Open</option><option value="waitlist">Waiting list</option></select></label>
        <button className="abtn pri" type="submit">Add class</button></form>
      <p className="cs" style={{ marginTop: 8 }}>The list shows the subjects set up in Prices &amp; rules, which also sets the price. Then add lesson times and the teacher under Timetable.</p></details>
    {years.map((y) => <div key={y}>
      {years.length > 1 && <h2 style={{ font: "600 20px Jost", margin: "8px 0 10px" }}>{yearLabel(y)}</h2>}
      <div className="tw cls-tw"><table className="cls-table">
        <thead><tr><Th k="class" label="Class" /><Th k="teacher" label="Teacher" /><Th k="lessons" label="Lessons" /><Th k="places" label="Places" /><Th k="status" label="Status" /><th>Website label</th><th>Homepage</th><th>Google Classroom</th></tr></thead>
        {groups.filter((g) => g.year_label === y).map((g) => {
          const pct = g.capacity ? Math.min(100, Math.round((g.taken / g.capacity) * 100)) : 0;
          return <tbody key={g.id} id={`g-${g.id}`} className="cls-row">
            <ExpandRow target={`ed-${g.id}`} label={`Edit ${g.code}`}>
              <td><span className="dot" style={{ background: g.colour }} /><b title={g.subject !== g.subject_full ? `${g.level} ${g.subject_full}` : undefined}>{g.level} {g.subject}</b><div className="muted" style={{ fontSize: 15.5, marginLeft: 18 }}>{g.code}</div></td>
              <td>{g.teacher ?? <span className="muted">Not set</span>}</td>
              <td>{g.slots ? <span className="cls-times">{g.slots.split(", ").map((x) => <span key={x}>{x}</span>)}</span> : <span className="muted">No lessons yet</span>}</td>
              <td><div className="fill"><div className="track"><i className={g.is_full ? "full" : ""} style={{ width: `${pct}%` }} /></div><span>{g.taken}/{g.capacity ?? "∞"}</span></div>{g.capacity_custom && <div className="muted" style={{ fontSize: 13 }}>own capacity</div>}
                {g.capacity_mode !== "auto" && <div className="muted" style={{ fontSize: 13.5 }}>{MODE[g.capacity_mode]}</div>}
                {g.waiting > 0 && <div className="muted" style={{ fontSize: 13.5 }}>{g.waiting} waiting</div>}</td>
              <td>{g.trial ? <span className="pill info" title="A trial class: it opens for booking by itself once this many families join its waiting list">Trial · {g.waiting} of {g.waitlist_threshold}</span> : g.status === "waitlist" || g.status === "priority" ? <span className="pill info" title={`${g.waiting} on the waiting list; it opens at ${g.waitlist_threshold}`}>{STATUS[g.status]} · {g.waiting} of {g.waitlist_threshold}</span> : statusPill(g.status, g.is_full)}</td>
              <td>{g.label ?? <span className="muted">None</span>}{g.sticky_label !== "auto" && <div className="muted" style={{ fontSize: 13.5 }}>set by hand</div>}</td>
              <td>{onHome(g) ? <span className="pill good">Space Available</span> : <span className="muted">Not shown</span>}
                {g.homepage !== "auto" && <div className="muted" style={{ fontSize: 13.5 }}>set by hand{g.homepage_order ? ` · position ${g.homepage_order}` : ""}</div>}</td>
              <td className="cls-gc">{g.classroom ? <span className="pill good">Linked</span> : <span className="pill mute">Not linked</span>} <ClassroomPicker groupId={g.id} cls={`${g.level} ${g.subject}`} level={g.level} code={g.code} linked={g.classroom} /></td>
            </ExpandRow>
            <tr className="editrow"><td colSpan={8}>
              <details className="edit" id={`ed-${g.id}`}><summary className="sr-only">Edit {g.code}</summary>
                <form action={updateGroupAction} className="eform">
                  <input type="hidden" name="id" value={g.id} />
                  <label className="fld">Teacher<select name="teacher" defaultValue={g.teacher_id ?? ""}><option value="">Not set</option>{opts.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select><small>Moves its weekly lessons and future lessons to them</small></label>
                  <label className="fld">Capacity<input type="number" name="capacity" min={1} max={200} placeholder={`${def.capacity}`} defaultValue={g.capacity_custom ? g.capacity ?? "" : ""} style={{ width: 90 }} /><small>{g.capacity_custom ? `Own number (default ${def.capacity}). Empty: use the default` : `Default (${def.capacity})`}</small></label>
                  <label className="fld">When full<select name="capacity_mode" defaultValue={g.capacity_mode}>{Object.entries(MODE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                  <label className="fld">Website label<select name="sticky_label" defaultValue={g.sticky_label}>{Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{(words as Record<string, string>)[k] ?? v}</option>)}</select></label>
                  <label className="fld">Status<select name="status" defaultValue={g.status}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                  <label className="fld">Space Available on homepage<select name="homepage" defaultValue={g.homepage}>{Object.entries(HOME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                  <label className="fld">Position<input type="number" name="homepage_order" min={1} max={99} placeholder="Auto" defaultValue={g.homepage_order ?? ""} style={{ width: 80 }} /></label>
                  <label className="fld">Lesson link ({tool.id === "other" ? "any video tool" : tool.name}, or any https link)<input type="url" name="meet_url" placeholder={tool.example} defaultValue={g.meet_url ?? ""} style={{ width: 340 }} /></label>
                  <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="hidden" name="trial_on_form" value="1" /><input type="checkbox" name="trial" value="1" defaultChecked={g.trial} /> Trial / taster class (everyone in its Classroom is trying it: never counted as a student or listed to match)</label>
                  <label className="fld">Teacher's pay per lesson (£)<input name="pay_rate" inputMode="decimal" placeholder="Usual rate" defaultValue={g.pay_rate_pence != null ? (g.pay_rate_pence / 100).toFixed(2) : ""} style={{ width: 100 }} /><small>{g.pay_rate_pence != null ? "This class's own rate. Empty: the usual rate" : "Empty: the teacher's or level's rate"}</small></label>
                  <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="hidden" name="one_on_form" value="1" /><input type="checkbox" name="pay_as_one" value="1" defaultChecked={g.pay_as_one} /> Taught as a 1:1 (one student: the teacher is paid the 1:1 rate for this level, set in 1:1 tutoring setup)</label>
                  <label className="fld">Sign-ups needed to open (waiting list)<input type="number" name="waitlist_threshold" min={1} max={99} placeholder={`${def.threshold}`} defaultValue={g.threshold_custom ? g.waitlist_threshold : ""} style={{ width: 80 }} /><small>{g.threshold_custom ? `Own number (default ${def.threshold}). Empty: use the default` : `Default (${def.threshold})`}</small></label>
                  {g.classroom_code && g.course_id && <label className="fld">Invitation link (class code {g.classroom_code})<input readOnly value={`https://classroom.google.com/c/${Buffer.from(g.course_id).toString("base64").replace(/=+$/, "")}?cjc=${g.classroom_code}`} style={{ width: 340 }} /></label>}
                  <label className="fld">Google Classroom (or press Connect above; or paste the Classroom link)<input name="classroom" placeholder="https://classroom.google.com/c/…" defaultValue={g.course_id ? `https://classroom.google.com/c/${Buffer.from(g.course_id).toString("base64")}` : ""} style={{ width: 340 }} /></label>
                  <button className="abtn pri" type="submit">Save</button> <Link className="abtn sm" href={`/admin/fill-classes?g=${g.id}#invite`}>Find families to try it</Link>
                </form></details></td></tr>
          </tbody>;
        })}
      </table></div>
    </div>)}
    <p className="note">“Keep open past capacity” lets families keep booking a full class. “Mark as full now” closes booking and shows the waiting list. “Space Available” on the homepage shows open classes with places left automatically; choose “Always show” or “Never show” to set it by hand, and a position to change the order (1 comes first). Every change is recorded in the audit log.</p>
  </>;
}
