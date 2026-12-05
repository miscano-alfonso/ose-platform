// 5 Dec (Alfonso): a student's label for a piece of work, the same on the class page, Assignments and the dashboard:
// gentle words and colours (no red), "Too late to hand in" in grey, "To do" in green.
export type StudentWork = { status: string; points: number | null; max: number | null; content: string | null; photo_check: string | null; not_marked_late: boolean; sent_back?: boolean; due_at?: string | null };
export function WorkPill({ w }: { w: StudentWork }) {
  if (w.status === "submitted") return w.points != null && w.max ? <span className="pill good">{Math.round(w.points / w.max * 100)}%</span>
    : w.not_marked_late ? <span className="pill mute" title="You handed it in after the deadline, so your teacher isn’t marking it">Not marked: handed in late</span>
    : w.content === "none" ? <span className="pill warn" title="You handed it in, but nothing was attached. Open it in Classroom, add your work and hand it in again.">Handed in, nothing attached</span>
    : w.photo_check === "sideways" || w.photo_check === "upside_down" ? <span className="pill warn" title="Your photo looks the wrong way round. In Classroom: Unsubmit, turn the photo the right way up, add it again and hand in.">Photo {w.photo_check === "sideways" ? "sideways" : "upside down"}: hand in again</span>
    : <span className="pill info">Handed in</span>;
  if (w.sent_back) return <span className="pill warn" title="Your teacher returned it for you to do again">Sent back to redo</span>;
  if (w.status === "overdue") return w.content === "none"
    ? <span className="pill warn" title="You handed it in with nothing attached. Open it in Classroom, add your work and hand it in again.">Nothing attached: hand in again</span>
    : <span className="pill mute">Too late to hand in</span>;
  return <span className="pill good">To do</span>;
}
/** "Due today", "Due tomorrow", "Due Thu 10 Dec" (London dates). */
export function dueText(due: string | null | undefined): string {
  if (!due) return "No due date";
  const day = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const d = Math.round((Date.parse(day(Date.parse(due)) + "T12:00:00Z") - Date.parse(day(Date.now()) + "T12:00:00Z")) / 864e5);
  return d === 0 ? "Due today" : d === 1 ? "Due tomorrow" : `Due ${new Date(due).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" })}`;
}
