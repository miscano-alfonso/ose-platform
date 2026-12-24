import "server-only";
import { withSchool } from "./db";
import { dayMonth } from "./format";

/** 24 Dec (Alfonso): "an attention module that lists anything". What the admin dashboard's Needs attention adds to its own
 *  list (to-dos, families, reports, marking), and the morning email of all of it for the staff who ask for it. */
export type AttItem = { kind: string; title: string; detail: string; href: string };
const DIGEST = "attention_digest";

export async function moreAttention(): Promise<AttItem[]> {
  const [{ getTodos }, { familyList }, { getCycles }, { markingOverview }] = await Promise.all([import("./family-todos"), import("./families"), import("./reports"), import("./marking")]);
  const [todos, fams, cyc, mk] = await Promise.all([getTodos().catch(() => []), familyList().catch(() => []), getCycles().catch(() => ({ cycles: [] as Awaited<ReturnType<typeof getCycles>>["cycles"] })), markingOverview().catch(() => null)]);
  const out: AttItem[] = [], name = (id: string | null) => (id ? fams.find((f) => f.id === id)?.name ?? "" : "");
  for (const t of todos.filter((x) => x.status !== "done" && !x.id.startsWith("fam:")))
    out.push({ kind: "check", title: `${name(t.family) ? name(t.family) + ": " : ""}${t.title}`, detail: `${t.status === "help" ? "Assistance asked · " : ""}${t.detail.length > 90 ? t.detail.slice(0, 90) + "…" : t.detail}`, href: t.family ? `/admin/families/${t.family}` : "/admin/families?show=attention" });
  const resolved = new Set(todos.filter((x) => x.status === "done").map((x) => x.id));
  const LBL: [string, string][] = [["overdue", "past term not recorded as paid"], ["unscheduled", "no payment schedule"], ["check", "need a check"]];
  for (const [s, l] of LBL) {
    const L = fams.filter((f) => f.state === s && !resolved.has(`fam:${f.id}:${s}`));
    if (L.length) out.push({ kind: "family", title: `${L.length} ${L.length === 1 ? "family" : "families"}: ${l}`, detail: L.slice(0, 4).map((f) => f.name).join(", ") + (L.length > 4 ? ` and ${L.length - 4} more` : ""), href: "/admin/families?show=attention" });
  }
  const today = new Date().toISOString().slice(0, 10);
  for (const c of cyc.cycles.filter((x) => x.status !== "published")) {
    const left = c.total - c.submitted - c.approved;
    if (left > 0 && c.comments_due < today) out.push({ kind: "report", title: `${left} report${left === 1 ? "" : "s"} still to write`, detail: `${c.name} · teachers were due to submit by ${dayMonth(c.comments_due)}`, href: `/admin/reports/${c.id}?tab=teachers` });
    if (c.submitted > 0) out.push({ kind: "report", title: `${c.submitted} report${c.submitted === 1 ? "" : "s"} waiting for your review`, detail: `${c.name} · reports go to parents ${dayMonth(c.publish_on)}`, href: `/admin/reports/${c.id}` });
  }
  const over = mk ? mk.queue.filter((x) => x.daysLeft < 0).reduce((a, x) => a + x.toMark, 0) : 0;
  if (over) out.push({ kind: "marking", title: `${over} hand-in${over === 1 ? "" : "s"} overdue for marking`, detail: "past the marking deadline", href: "/admin/marking" });
  return out;
}

/** Everything the dashboard's Needs attention lists, for the morning email. */
export async function allAttention(): Promise<AttItem[]> {
  const [{ getDashboard, getDashboardMore }, { openFlags }, lc] = await Promise.all([import("./admin-data"), import("./chat-safety"), import("./lesson-changes")]);
  const [d, m, flags, reqs, more] = await Promise.all([getDashboard().catch(() => null), getDashboardMore(50).catch(() => null), openFlags().catch(() => []), lc.changeRequests("pending").catch(() => []), moreAttention()]);
  const out: AttItem[] = [];
  if (flags.length) out.push({ kind: "chat", title: `${flags.length} student chat alert${flags.length === 1 ? "" : "s"}`, detail: "messages that matched the safety rules", href: "/admin/student-chat#alerts" });
  out.push(...(d?.attention ?? []).filter((a) => a.kind === "failed"));
  for (const r of reqs) out.push({ kind: "lesson", title: `${r.requester ?? r.teacher ?? "A teacher"}: ${r.kind === "move" ? "move" : "cancel"} ${r.cls}`, detail: `${dayMonth(r.date)} ${r.start}`, href: "/admin/lesson-changes" });
  out.push(...more);
  const low = m?.att.low ?? [];
  if (low.length) out.push({ kind: "low", title: `${low.length} student${low.length === 1 ? "" : "s"} below 50% attendance`, detail: low.slice(0, 4).map((x) => `${x.name} ${x.pct}%`).join(" · "), href: "/admin/attendance" });
  out.push(...(d?.attention ?? []).filter((a) => a.kind !== "failed"));
  return out;
}

export async function digestUsers(): Promise<string[]> {
  const r = await withSchool((q) => q<{ value: { users?: string[] } }>(`select value from meet_kv where key = $1`, [DIGEST])).catch(() => []);
  return r[0]?.value?.users ?? [];
}
export async function setDigest(userId: string, on: boolean) {
  const cur = await digestUsers(), users = on ? [...new Set([...cur, userId])] : cur.filter((u) => u !== userId);
  await withSchool((q) => q(`insert into meet_kv (school_id, key, value) values (current_school(), $1, $2) on conflict (school_id, key) do update set value = excluded.value, updated_at = now()`, [DIGEST, JSON.stringify({ users })]));
}
const KIND: Record<string, string> = { chat: "Chat alert", failed: "Payment failed", lesson: "Lesson change", check: "To check", family: "Payments", report: "Reports", marking: "Marking", low: "Low attendance",
  full: "Class full", almost: "Almost full", enquiry: "New enquiry", waitlist: "Waiting list", clash: "Timetable clash", access: "Lesson access" };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
/** The morning email: everything that needs attention, to each member of staff who asked for it (Dashboard › Needs attention). */
export async function sendDigests(): Promise<{ sent: number; items: number; error?: string }> {
  const ids = await digestUsers(); if (!ids.length) return { sent: 0, items: 0 };
  const staff = await withSchool((q) => q<{ email: string; name: string }>(`select email::text, name from users where id = any($1::uuid[])`, [ids]));
  if (!staff.length) return { sent: 0, items: 0 };
  const items = await allAttention(), base = (process.env.SITE_URL || "").replace(/\/$/, "");
  const day = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/London" });
  const list = items.length ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${items.map((a) => `<tr><td style="padding:10px 0;border-bottom:1px solid #e2e4ee"><span style="display:inline-block;font-size:12px;font-weight:600;color:#0f1747;background:#e9f56a;border-radius:999px;padding:2px 8px">${esc(KIND[a.kind] ?? a.kind)}</span><br><a href="${base}${a.href}" style="color:#0f1747;font-weight:600;text-decoration:none">${esc(a.title)}</a><br><span style="color:#4b5274;font-size:14px">${esc(a.detail)}</span></td></tr>`).join("")}</table>`
    : `<p>Nothing needs you today.</p>`;
  const { sendHtml } = await import("./email");
  let sent = 0, error: string | undefined;
  for (const s of staff) {
    const html = `<div style="font-family:Arial,sans-serif;color:#0f1747;max-width:640px"><p>Good morning ${esc(s.name.split(" ")[0] || "")},</p><p>Here’s what needs attention on ${esc(day)} (${items.length} thing${items.length === 1 ? "" : "s"}).</p>${list}
      <p style="margin-top:18px"><a href="${base}/admin" style="color:#0f1747">Open the dashboard</a> · To stop this email, press “Stop the morning email” in Needs attention on the dashboard.</p></div>`;
    const r = await sendHtml(`Needs attention: ${items.length} thing${items.length === 1 ? "" : "s"} · ${day}`, html, [s.email], "attention-digest", { account: true });
    if (r.ok) sent++; else error = r.error;
  }
  return { sent, items: items.length, error };
}
