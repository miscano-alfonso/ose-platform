import { requireStudent } from "@/lib/family-auth";
import { assignments } from "@/lib/family";
import { Head } from "../../fmt";
import { WorkPill, dueText } from "../WorkPill";

export const dynamic = "force-dynamic";
// 5 Dec (Alfonso: "students need an assignments nav item and dashboard module"): all the student's Classroom work in one
// list: To do (soonest due first), Handed in, Too late. Each row opens the work in Google Classroom.
const TABS: [string, string][] = [["todo", "To do"], ["submitted", "Handed in"], ["late", "Too late"]];
export default async function StudentAssignments({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [sp, f] = await Promise.all([searchParams, requireStudent()]);
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "todo";
  const all = await assignments([f.id]).catch(() => []);
  const which = (w: (typeof all)[number]) => w.status === "submitted" ? "submitted" : w.status === "overdue" && !w.sent_back && w.content !== "none" ? "late" : "todo";
  const list = all.filter((w) => which(w) === tab);
  if (tab === "todo") list.sort((a, b) => (a.due_at ?? "9999").localeCompare(b.due_at ?? "9999"));
  else list.sort((a, b) => (b.due_at ?? "").localeCompare(a.due_at ?? ""));
  return <>
    <Head title="Assignments" sub="Your work from Google Classroom, in every class" />
    <div className="segl" style={{ marginBottom: 12 }}>{TABS.map(([k, l]) => <a key={k} href={`/student/assignments?tab=${k}`} aria-current={tab === k ? "true" : undefined}>{l} ({all.filter((w) => which(w) === k).length})</a>)}</div>
    <section className="card">{list.length === 0 ? <p className="empty">{all.length === 0 ? "Your work shows here once your classes are linked to Google Classroom." : tab === "todo" ? "Nothing to do right now. Well done!" : "Nothing here."}</p>
      : list.map((w, i) => { const Row = w.link ? "a" : "div";
        return <Row key={i} className={`li${w.link ? " li-link" : ""}`} {...(w.link ? { href: w.link, target: "_blank", rel: "noopener" } : {})}>
          <span className="dot" style={{ background: w.colour }} /><div className="t"><b>{w.title}</b><span>{w.class} · {w.status === "submitted" ? `Handed in${w.late ? " late" : ""}` : dueText(w.due_at)}</span></div>
          <WorkPill w={w} /></Row>; })}</section>
    <p className="note">You do and hand in your work in Google Classroom with your school account. Open a piece of work to go straight to it.</p>
  </>;
}
