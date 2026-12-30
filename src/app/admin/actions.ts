"use server";
import { threadFields } from "@/lib/chat-threads";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { withSchool } from "@/lib/db";
import { headers } from "next/headers";
import { parseImport, runImport, type ImportReport } from "@/lib/import";
import { buildSchedules, setFamilyTerm } from "@/lib/payments";
import { setLevelRate, buildPayRun, setAdjustment, setRunStatus } from "@/lib/payroll";
import { setTutorRate, addAvailability, removeAvailability, bookTutoring, setTutoringStatus } from "@/lib/tutoring";
import { addTeacher, saveTeacher, setTeacherArchived } from "@/lib/teachers-admin";
import { saveWorkshop } from "@/lib/workshops-admin";
import { audiences, recipients, sendBatch, logCampaign } from "@/lib/email";
import { replyThread, setThreadStatus, startThread, setHidden, dismissReport, officePost, setWords, setPrizes, confirmWinners, markWinner, givePoints } from "@/lib/community";
import { saveSiteText, saveFaq, deleteFaq, DEFAULTS, saveCoursePage, saveStyles } from "@/lib/site-content";
import { cleanStyles } from "@/lib/styles";
import { saveHubSection, addHubSection, deleteHubSection, saveHubLink, deleteHubLink } from "@/lib/hub";
import { saveBrandAsset, sniff, BRAND_TYPES } from "@/lib/brand";
import { createJob, saveJob, deleteJob, setApplication, deleteApplication, setAlertEmail, APP_STATUSES } from "@/lib/jobs";
import { saveRules, applyRules, copyRules, saveBundles, ensureSubject, addClass, saveNotice, saveCoupon, setCouponActive } from "@/lib/rules";
import { addYear, saveTerms, addHoliday, removeHoliday } from "@/lib/terms-admin";
import { createCycle, createEntries, reviewEntry, approveAllSubmitted, publishCycle, saveWriteSheet, type WriteInput } from "@/lib/reports";
import { ensureLessonDates, addSlot, removeSlot, setClassTeacher, makeLessonDates, saveRegister, cancelLesson, bookTaster, setTasterStatus } from "@/lib/ops";
import { markOneTaught, undoPoints, addMyHours, removeMyHours, teacherPost } from "@/lib/teacher-area";
import { requireViewer } from "@/lib/auth";
import { requireStaff, requireSignedIn, signIn, signOut, setUpFirstAdmin, changePassword, createInvite, acceptInvite, VIEWAS_COOKIE } from "@/lib/auth";
import { cookies } from "next/headers";
import { SCHOOL_COOKIE, siteSchool, schoolsFor, activeSchool } from "@/lib/db";

const str = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signInAction(_: unknown, f: FormData): Promise<{ error?: string; email?: string }> {
  const email = str(f, "email").toLowerCase(), password = String(f.get("password") ?? "").slice(0, 200);
  if (!EMAIL.test(email) || !password) return { error: "Enter your email and password.", email };
  const err = await signIn(email, password);
  if (err) return { error: err, email };
  const teacherMode = await import("@/lib/staff-mode").then((m) => m.staffMode()).catch(() => "admin") === "teacher";   // 27 Nov: back to the mode she last used
  redirect(f.get("cms") === "1" ? "/admin/cms" : teacherMode ? "/admin/teacher" : "/admin");   // from "Admin" on the OH-SO EdTech site: straight into its editor
}

// Staff sign in (26 Nov): teachers ask for an emailed link; the link's page signs them in.
/** 27 Nov: Staff & teachers → "Email sign-in link": sends the teacher the same one-time link as the sign-in page. */
export async function emailStaffLinkAction(_: unknown, f: FormData): Promise<{ ok?: string; error?: string }> {
  await requireStaff();
  const email = str(f, "email").toLowerCase();
  if (!EMAIL.test(email) || /\.example$/.test(email)) return { error: "Add their real email address on their profile first." };
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "dev.ohsoed.co.uk";
  const base = (process.env.SITE_URL && host === new URL(process.env.SITE_URL).host ? process.env.SITE_URL : `${h.get("x-forwarded-proto") || "https"}://${host}`).replace(/\/$/, "");
  // 30 Dec (Alfonso): the office's button sends a sign-in code too (it lasts an hour)
  const { sendStaffCode } = await import("@/lib/auth");
  const err = await sendStaffCode(email, base, { office: true });
  if (err) return { error: err };
  const [m] = await withSchool((q) => q<{ ok: boolean; held: boolean; error: string | null }>(`select coalesce((detail->>'ok')::boolean, false) as ok, coalesce((detail->>'held')::boolean, false) as held, detail->>'error' as error
    from audit_log where action = 'staff_link_email' and lower(detail->>'email') = $1 order by created_at desc limit 1`, [email]));
  revalidatePath("/admin/teachers");
  return m?.held ? { error: "Held by test mode (switch on Beta in Test mode), so use Copy sign-in link instead." } : m && !m.ok ? { error: `It didn’t send: ${m.error ?? "unknown error"}. Use Copy sign-in link instead.` } : { ok: "Sign-in code emailed (works once, for an hour). They type it at Staff sign in." };
}
/** 27 Nov: Staff & access → "Sign-in link": a link the office can send a teacher another way (24 hours, works once). */
export async function staffSignInLinkAction(_: unknown, f: FormData): Promise<{ url?: string; error?: string }> {
  const me = await requireStaff();
  const { makeStaffLinkFor } = await import("@/lib/auth");
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "dev.ohsoed.co.uk";
  const base = (process.env.SITE_URL && host === new URL(process.env.SITE_URL).host ? process.env.SITE_URL : `${h.get("x-forwarded-proto") || "https"}://${host}`).replace(/\/$/, "");
  return makeStaffLinkFor(me.id, str(f, "id", 40), base);
}
export async function staffLinkAction(f: FormData): Promise<void> {
  const { sendStaffLink } = await import("@/lib/auth");
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "dev.ohsoed.co.uk";
  const base = (process.env.SITE_URL && host === new URL(process.env.SITE_URL).host ? process.env.SITE_URL : `${h.get("x-forwarded-proto") || "https"}://${host}`).replace(/\/$/, "");
  const err = await sendStaffLink(str(f, "email"), base);
  redirect(err ? `/admin/login?err=${encodeURIComponent(err)}` : "/admin/login?sent=1");
}
/** 30 Dec (Alfonso): teachers sign in with a 6-digit emailed code. */
export async function staffCodeAction(f: FormData): Promise<void> {
  const { sendStaffCode } = await import("@/lib/auth");
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "dev.ohsoed.co.uk";
  const base = (process.env.SITE_URL && host === new URL(process.env.SITE_URL).host ? process.env.SITE_URL : `${h.get("x-forwarded-proto") || "https"}://${host}`).replace(/\/$/, "");
  const err = await sendStaffCode(str(f, "email"), base);
  redirect(err ? `/admin/login?err=${encodeURIComponent(err)}` : "/admin/login?code=1");
}
export async function staffResendCodeAction(): Promise<void> {
  const { getPending } = await import("@/lib/sign-in-code");
  const email = await getPending("staff");
  if (!email) redirect("/admin/login");
  const fd = new FormData(); fd.set("email", email);
  const { sendStaffCode } = await import("@/lib/auth");
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "dev.ohsoed.co.uk";
  const base = (process.env.SITE_URL && host === new URL(process.env.SITE_URL).host ? process.env.SITE_URL : `${h.get("x-forwarded-proto") || "https"}://${host}`).replace(/\/$/, "");
  const err = await sendStaffCode(email, base);
  redirect(err ? `/admin/login?code=1&err=${encodeURIComponent(err)}` : "/admin/login?code=1&again=1");
}
export async function staffRedeemCodeAction(f: FormData): Promise<void> {
  const { redeemStaffCode } = await import("@/lib/auth");
  const err = await redeemStaffCode(str(f, "code", 20), f.get("keep") === "1", str(f, "email", 200) || undefined);
  redirect(err ? `/admin/login?code=1&err=${encodeURIComponent(err)}` : "/admin");
}
/** 27 Nov: "Forgotten your password?": email a reset link (admins) or a sign-in link (teachers). */
export async function passwordResetRequestAction(f: FormData): Promise<void> {
  const { sendPasswordReset } = await import("@/lib/auth");
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "dev.ohsoed.co.uk";
  const base = (process.env.SITE_URL && host === new URL(process.env.SITE_URL).host ? process.env.SITE_URL : `${h.get("x-forwarded-proto") || "https"}://${host}`).replace(/\/$/, "");
  const err = await sendPasswordReset(str(f, "email"), base);
  redirect(err ? `/admin/reset?err=${encodeURIComponent(err)}` : "/admin/reset?sent=1");
}
export async function resetWithLinkAction(_: unknown, f: FormData): Promise<{ error?: string }> {
  const password = String(f.get("password") ?? "").slice(0, 200), confirm = String(f.get("confirm") ?? "").slice(0, 200);
  if (password !== confirm) return { error: "The two passwords don’t match." };
  const { resetWithLink } = await import("@/lib/auth");
  const r = await resetWithLink(String(f.get("t") ?? "").slice(0, 100), password);
  if (r.error || !r.email) return { error: r.error ?? "Something went wrong. Ask for a new link." };
  const signErr = await signIn(r.email, password);
  if (signErr) return { error: signErr };
  redirect("/admin");
}
export async function redeemStaffLinkAction(f: FormData): Promise<void> {
  const { redeemStaffLink } = await import("@/lib/auth");
  redirect(await redeemStaffLink(String(f.get("t") ?? "").slice(0, 100)) ? "/admin" : "/admin/login?expired=1");
}

export async function setupAction(_: unknown, f: FormData): Promise<{ error?: string; name?: string; email?: string }> {
  const name = str(f, "name", 120), email = str(f, "email").toLowerCase();
  const password = String(f.get("password") ?? "").slice(0, 200), confirm = String(f.get("confirm") ?? "").slice(0, 200);
  if (!name || !EMAIL.test(email)) return { error: "Enter your name and a valid email address.", name, email };
  if (password !== confirm) return { error: "The two passwords don’t match.", name, email };
  const err = await setUpFirstAdmin(String(f.get("key") ?? "").slice(0, 200), name, email, password);
  if (err) return { error: err, name, email };
  const signErr = await signIn(email, password);
  if (signErr) return { error: signErr, name, email };
  redirect("/admin");
}

export async function resetPasswordAction(_: unknown, f: FormData): Promise<{ error?: string; email?: string }> {
  const email = str(f, "email").toLowerCase();
  const password = String(f.get("password") ?? "").slice(0, 200), confirm = String(f.get("confirm") ?? "").slice(0, 200);
  if (!EMAIL.test(email)) return { error: "Enter your admin email address.", email };
  if (password !== confirm) return { error: "The two passwords don’t match.", email };
  const { resetAdminWithKey } = await import("@/lib/auth");
  const err = await resetAdminWithKey(String(f.get("key") ?? "").slice(0, 200), email, password);
  if (err) return { error: err, email };
  const signErr = await signIn(email, password);
  if (signErr) return { error: signErr, email };
  redirect("/admin");
}

export async function signOutAction() {
  await signOut();
  redirect("/admin/login");
}

export async function changePasswordAction(_: unknown, f: FormData): Promise<{ error?: string; ok?: boolean }> {
  const me = await requireSignedIn();
  const next = String(f.get("next") ?? "").slice(0, 200);
  if (next !== String(f.get("confirm") ?? "").slice(0, 200)) return { error: "The two new passwords don’t match." };
  const err = await changePassword(me.id, String(f.get("current") ?? "").slice(0, 200), next);
  return err ? { error: err } : { ok: true };
}

// ---------- classes ----------
const MODES = ["auto", "keep_open", "full"], LABELS = ["auto", "off", "few_spaces", "almost_full", "new_group", "launching_soon"],
  STATUSES = ["open", "waitlist", "priority", "closed", "hidden"], HOMEPAGE = ["auto", "show", "hide"];

export async function updateGroupAction(f: FormData) {
  const me = await requireStaff();
  const id = str(f, "id", 40), capRaw = str(f, "capacity", 4);
  // 28 Nov: an empty Capacity / Sign-ups box follows the school's default; a number different from it is the class's own
  const def = await import("@/lib/admin-data").then((m) => m.classDefaults());
  const capTyped = capRaw === "" ? null : Math.max(1, Math.min(200, parseInt(capRaw, 10) || 0));
  const capacity = capTyped ?? def.capacity, capCustom = capTyped != null && capTyped !== def.capacity;
  const mode = str(f, "capacity_mode"), label = str(f, "sticky_label"), status = str(f, "status"), homepage = str(f, "homepage") || "auto";
  const orderRaw = str(f, "homepage_order", 3), homepageOrder = orderRaw === "" ? null : Math.max(1, Math.min(99, parseInt(orderRaw, 10) || 1));
  if (!MODES.includes(mode) || !LABELS.includes(label) || !STATUSES.includes(status) || !HOMEPAGE.includes(homepage)) return;
  const { cleanLessonLink } = await import("@/lib/video");
  const meet = cleanLessonLink(str(f, "meet_url", 500)); // Google Meet, Zoom, Teams, Whereby, Jitsi or any https link
  await withSchool(async (q) => {
    if (meet !== undefined) await q(`update course_groups set meet_url = $2 where id = $1`, [id, meet]);
    // 26 Nov: a trial / taster class (everyone in its Classroom is trying it)
    if (f.has("waitlist_threshold")) { const raw = str(f, "waitlist_threshold", 3), n = raw === "" ? def.threshold : Number(raw);
      if (Number.isInteger(n) && n >= 1 && n <= 99) { await q(`update course_groups set waitlist_threshold = $2, threshold_custom = $3 where id = $1`, [id, n, raw !== "" && n !== def.threshold]); await q(`select waitlist_recheck($1)`, [id]); } }
    if (f.has("trial_on_form") && f.get("trial") !== "1") await q(`select waitlist_recheck($1, true)`, [id]);   // unticking Trial opens it now: the waiting list gets its head start first
    // 6 Dec: a class taught as a 1:1 (one student): its teacher is paid the 1:1 rate for the level (db/149)
    // 6 Dec: the class's own pay per lesson (£, empty = the usual rate); wins over the teacher's and level's rates and 1:1
    if (f.has("pay_rate")) { const raw = str(f, "pay_rate", 10).replace(/[£,\s]/g, ""); const n = raw === "" ? null : Math.round(Number(raw) * 100);
      if (n === null || (Number.isFinite(n) && n >= 0 && n <= 100000)) await q(`update course_groups set pay_rate_pence = $2 where id = $1`, [id, n]); }
    if (f.has("one_on_form")) await q(`update course_groups set pay_as_one = $2 where id = $1`, [id, f.get("pay_as_one") === "1"]);
    if (f.has("trial_on_form")) await q(`update course_groups set trial = $2, trial_ended_at = case when trial and not $2 then now() when $2 then null else trial_ended_at end where id = $1`, [id, f.get("trial") === "1"]);
    // 26 Nov: the class's Google Classroom: a classroom.google.com link (its /c/<id> part is the course id in base64) or the number
    if (f.has("classroom")) {
      const raw = str(f, "classroom", 300).trim();
      let cid: string | null = null;
      const m = /classroom\.google\.com\/(?:u\/\d+\/)?[cr]\/([A-Za-z0-9_-]+)/.exec(raw);
      if (m) { try { const d = Buffer.from(m[1], "base64").toString("utf8"); cid = /^\d{6,20}$/.test(d) ? d : null; } catch { cid = null; } }
      else if (/^\d{6,20}$/.test(raw)) cid = raw;
      if (raw === "" || cid) await q(`update course_groups set google_course_id = $2 where id = $1`, [id, cid]);
    }
    const before = await q(`select capacity, capacity_mode, sticky_label, status, homepage, homepage_order from course_groups where id = $1`, [id]);
    if (!before[0]) return;
    await q(`update course_groups set capacity = $2, capacity_mode = $3::capacity_mode, sticky_label = $4::sticky_label, status = $5::group_status, homepage = $6, homepage_order = $7, capacity_custom = $8 where id = $1`,
      [id, capacity, mode, label, status, homepage, homepageOrder, capCustom]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'update', 'course_group', $2, $3)`,
      [me.id, id, JSON.stringify({ before: before[0], after: { capacity, capacity_mode: mode, sticky_label: label, status, homepage, homepage_order: homepageOrder } })]);
  });
  // 4 Dec (Alfonso): the teacher can be changed here too (same as Timetable setup: weekly lessons and future lessons move)
  let teacherErr: string | null = null;
  if (f.has("teacher")) {
    const want = str(f, "teacher", 40) || null;
    const [cur] = await withSchool((q) => q<{ teacher_id: string | null; lesson_minutes: number | null }>(`select teacher_id, lesson_minutes from course_groups where id = $1`, [id]));
    if (cur && (cur.teacher_id ?? null) !== want && (!want || /^[0-9a-f-]{36}$/.test(want))) teacherErr = await setClassTeacher(me.id, id, want, cur.lesson_minutes ?? 45);
  }
  // 2 Dec: on or off the waiting list (or trial changed): its lessons come off / go back on the timetable straight away
  await import("@/lib/ops").then((o) => o.ensureLessonDates()).catch(() => 0);
  revalidatePath("/admin/timetable"); revalidatePath("/admin/timetable-setup");
  revalidatePath("/admin/classes"); revalidatePath("/admin"); revalidatePath("/courses"); revalidatePath("/");
  revalidatePath("/teachers"); revalidatePath("/admin/teacher/timetable");
  if (teacherErr) redirect(`/admin/classes?err=${encodeURIComponent(teacherErr)}#g-${id}`);
}

// ---------- workshops ----------
export async function setWorkshopStatusAction(f: FormData) {
  const me = await requireStaff();
  const id = str(f, "id", 40), status = str(f, "status");
  if (!["draft", "published", "cancelled", "completed"].includes(status)) return;
  await withSchool(async (q) => {
    await q(`update workshops set status = $2::workshop_status where id = $1`, [id, status]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'status', 'workshop', $2, $3)`,
      [me.id, id, JSON.stringify({ status })]);
  });
  revalidatePath("/admin/workshops"); revalidatePath("/other-services");
}

// ---------- enquiries ----------
export async function setEnquiryHandledAction(f: FormData) {
  const me = await requireStaff();
  const id = str(f, "id", 40), handled = str(f, "handled") === "1";
  await withSchool(async (q) => {
    await q(`update enquiries set handled_at = case when $2 then now() else null end where id = $1`, [id, handled]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, $2, 'enquiry', $3)`,
      [me.id, handled ? "handled" : "reopened", id]);
  });
  revalidatePath("/admin/enquiries"); revalidatePath("/admin"); revalidatePath("/admin/tasters");
}

// ---------- staff ----------
export async function inviteAction(_: unknown, f: FormData): Promise<{ error?: string; link?: string; name?: string }> {
  const me = await requireStaff();
  const name = str(f, "name", 120), email = str(f, "email").toLowerCase(), role = str(f, "role");
  const teacherId = str(f, "teacher_id", 40) || null;
  if (!name || !EMAIL.test(email)) return { error: "Enter their name and a valid email address." };
  if (role !== "school_admin" && role !== "teacher") return { error: "Choose Admin or Teacher." };
  if (role === "teacher" && !teacherId) {   // a new teacher counts towards the plan's teachers
    const { schoolPlan, TEACHER_LIMIT, PLAN_NAME } = await import("@/lib/plan");
    const pl = await schoolPlan();
    if (pl.plan && pl.teachers >= TEACHER_LIMIT[pl.plan]) return { error: `The ${PLAN_NAME[pl.plan]} plan has up to ${TEACHER_LIMIT[pl.plan]} teachers. Choose a bigger plan to add more.` };
  }
  const r = await createInvite(me.id, name, email, role, teacherId);   // 5 Nov: an admin invite can take over a teacher profile too (e.g. the principal)
  if (r.error) return { error: r.error };
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "dev.ohsoed.co.uk";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  revalidatePath("/admin/staff"); revalidatePath("/admin/teachers");
  // in an OH-SO EdTech customer school the link first picks that school (and gets past the private-preview password)
  const slug = await activeSchool();
  if (slug !== siteSchool()) return { link: `${proto}://${host}/osedtech/join?s=${slug}&t=${r.token}`, name };
  return { link: `${proto}://${host}/admin/invite/${r.token}`, name };
}

/** Admin → Teachers: invite (or invite again) a teacher to sign in, emailing them the link; or, when the email is an admin's, link the profile to that admin. */
export async function inviteTeacherAction(_: unknown, f: FormData): Promise<{ error?: string; ok?: string; link?: string }> {
  const me = await requireStaff();
  const teacherId = str(f, "teacher_id", 40), email = str(f, "email").toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(teacherId)) return { error: "That teacher wasn’t found." };
  if (!EMAIL.test(email) || /\.example$/.test(email)) return { error: "Enter the teacher’s real email address." };
  const t = (await withSchool((q) => q<{ name: string }>(`select u.name from teachers t join users u on u.id = t.user_id where t.id = $1`, [teacherId])))[0];
  if (!t) return { error: "That teacher wasn’t found." };
  const admin = (await withSchool((q) => q(`select 1 from users where email = $1::citext and role = 'school_admin' and disabled_at is null`, [email])))[0];
  if (admin) {
    const { linkTeacherToAdmin } = await import("@/lib/teachers-admin");
    const err = await linkTeacherToAdmin(me.id, teacherId, email);
    revalidatePath("/admin/teachers");
    return err ? { error: err } : { ok: `${t.name}’s teacher profile is now on the admin account ${email}. Open it from Viewing as → Teacher: ${t.name} (bottom of the menu).` };
  }
  const r = await createInvite(me.id, t.name, email, "teacher", teacherId);
  if (r.error) return { error: r.error };
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "dev.ohsoed.co.uk";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  const slug = await activeSchool();
  const link = slug !== siteSchool() ? `${proto}://${host}/osedtech/join?s=${slug}&t=${r.token}` : `${proto}://${host}/admin/invite/${r.token}`;
  const { sendOne, senderName } = await import("@/lib/email");
  const school = await senderName();
  const sent = await sendOne([{ name: t.name, email }], `Your ${school} teacher sign-in`,
    `Hello ${t.name.split(" ")[0]},\n\nYou’re invited to sign in to the ${school} teacher dashboard: your lessons and registers, Google Meet links, reports to write, messages and pay.\n\nSet your password here (the link works once, for 7 days):\n\n${link}\n\n${school}`, { tag: "staff-invite" });
  revalidatePath("/admin/teachers"); revalidatePath("/admin/staff");
  return { ok: sent.ok && !sent.held ? `Invitation emailed to ${email}.` : sent.held ? `Invitation created. Test mode held the email, so send ${t.name.split(" ")[0]} this link yourself:` : `Invitation created, but the email didn’t send (${sent.error ?? "email isn’t set up"}). Send this link yourself:`, link: sent.ok && !sent.held ? undefined : link };
}

export async function acceptInviteAction(_: unknown, f: FormData): Promise<{ error?: string }> {
  const token = String(f.get("token") ?? "").slice(0, 100), password = String(f.get("password") ?? "").slice(0, 200);
  if (password !== String(f.get("confirm") ?? "").slice(0, 200)) return { error: "The two passwords don’t match." };
  const r = await acceptInvite(token, password);
  if (r.error) return { error: r.error };
  const err = await signIn(r.email!, password);
  if (err) return { error: err };
  redirect("/admin");
}

export async function revokeInviteAction(f: FormData) {
  const me = await requireStaff();
  const id = str(f, "id", 40);
  await withSchool(async (q) => {
    await q(`update staff_invites set revoked_at = now() where id = $1 and accepted_at is null`, [id]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, 'invite_revoked', 'staff_invite', $2)`, [me.id, id]);
  });
  revalidatePath("/admin/staff"); revalidatePath("/admin/teachers");
}

/** Staff & access (5 Nov): make a teacher an admin (they keep their classes) or an admin a teacher. Never yourself. */
export async function setStaffRoleAction(f: FormData) {
  const me = await requireStaff();
  const id = str(f, "id", 40), role = str(f, "role") === "school_admin" ? "school_admin" : "teacher";
  if (id === me.id || !/^[0-9a-f-]{36}$/.test(id)) return;
  await withSchool(async (q) => {
    await q(`update users set role = $2::user_role where id = $1 and role in ('school_admin','teacher')`, [id, role]);
    if (role === "teacher") await q(`insert into teachers (school_id, user_id) select current_school(), $1 where not exists (select 1 from teachers where user_id = $1)`, [id]);
    // a new admin also goes on the list teachers can message (Settings → Email), when the school has saved its own list
    if (role === "school_admin") await q(`update meet_kv set value = value || jsonb_build_array(jsonb_build_object('user_id', $1::text, 'label', 'Admin')), updated_at = now()
      where key = 'teacher_contacts' and jsonb_typeof(value) = 'array' and not exists (select 1 from jsonb_array_elements(value) x where x->>'user_id' = $1::text)`, [id]);
    await q(`delete from staff_sessions where user_id = $1`, [id]);   // signs them in again with the new access
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'role_changed', 'user', $2, $3)`, [me.id, id, JSON.stringify({ role })]);
  });
  revalidatePath("/admin/staff"); revalidatePath("/admin/teachers");
}
export async function setStaffAccessAction(f: FormData) {
  const me = await requireStaff();
  const id = str(f, "id", 40), on = str(f, "on") === "1";
  if (id === me.id) return;   // you can't switch off your own access
  await withSchool(async (q) => {
    await q(`update users set disabled_at = case when $2 then null else now() end where id = $1 and role in ('school_admin','teacher')`, [id, on]);
    if (!on) await q(`delete from staff_sessions where user_id = $1`, [id]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, $2, 'user', $3)`, [me.id, on ? "access_restored" : "access_removed", id]);
  });
  revalidatePath("/admin/staff"); revalidatePath("/admin/teachers");
}

// ---------- import ----------
export async function importAction(_: unknown, f: FormData): Promise<{ errors?: string[]; report?: ImportReport }> {
  const me = await requireStaff();
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) return { errors: ["Choose the import file first."] };
  if (file.size > 2_000_000) return { errors: ["That file is too big (2 MB limit)."] };
  const parsed = parseImport(await file.text());
  if (parsed.errors) return { errors: parsed.errors };
  try {
    const report = await runImport(parsed.data!, me.id);
    revalidatePath("/admin", "layout");
    return { report };
  } catch (e) {
    return { errors: [`Nothing was imported: ${(e as Error).message}`] };
  }
}

export async function setCheckAction(f: FormData) {
  const me = await requireStaff();
  const id = str(f, "id", 40);
  await withSchool(async (q) => {
    await q(`update enrolments set needs_check = false where id = $1`, [id]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, 'checked', 'enrolment', $2)`, [me.id, id]);
  });
  revalidatePath("/admin/families"); revalidatePath("/admin");
}

// ---------- payments ----------
export async function buildSchedulesAction(): Promise<void> {
  const me = await requireStaff();
  const rep = await buildSchedules(me.id);
  revalidatePath("/admin/payments");
  redirect(`/admin/payments?built=${rep.places}-${rep.instalments}-${rep.markedPaid}`);
}

export async function setFamilyTermAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const to = str(f, "to"), n = parseInt(str(f, "term", 2), 10);
  if (!["paid", "waived", "scheduled"].includes(to) || !(n >= 1 && n <= 6)) return;
  await setFamilyTerm(me.id, str(f, "parent", 40), n, to as "paid" | "waived" | "scheduled");
  revalidatePath("/admin/payments");
}

// ---------- timetable ----------
const back = (path: string, err: string | null, ok: string) => redirect(`${path}?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent(ok)}`);
/** 28 Nov: Timetable setup's forms can come back to the layout they were sent from (?layout=…). */
const ttBackTo = (f: FormData) => { const r = str(f, "ret", 200); return /^\/admin\/timetable-setup(\?[A-Za-z0-9=&%_.+-]*)?$/.test(r) ? r : "/admin/timetable-setup"; };
const ttBack = (f: FormData, err: string | null, ok: string) => { const r = ttBackTo(f), [path, qs] = r.split("?"), p = new URLSearchParams(qs ?? ""); p.delete("ok"); p.delete("err");
  p.set(err ? "err" : "ok", err ?? ok); redirect(`${path}?${p}`); };
export async function addSlotAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const day = parseInt(str(f, "weekday", 1), 10), start = str(f, "start", 5), mins = parseInt(str(f, "minutes", 3), 10) || 45;
  if (!(day >= 1 && day <= 7) || !/^\d{2}:\d{2}$/.test(start) || mins < 15 || mins > 180) return ttBack(f, "Pick a day, a start time and a length.", "");
  const err = await addSlot(me.id, str(f, "group", 40), day, start, mins, str(f, "teacher", 40) || null);
  if (!err) await ensureLessonDates().catch(() => 0);
  revalidatePath("/admin/timetable"); revalidatePath("/admin/timetable-setup"); revalidatePath("/timetable"); revalidatePath("/courses");
  ttBack(f, err, "Lesson time added.");
}
export async function removeSlotAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const note = await removeSlot(me.id, str(f, "id", 40));
  revalidatePath("/admin/timetable"); revalidatePath("/admin/timetable-setup"); revalidatePath("/timetable"); revalidatePath("/courses");
  ttBack(f, note, "Lesson time removed.");
}
/** 28 Nov: move a lesson time: the new time is added, then the old one removed (kept in the records if it has been taught). */
export async function moveSlotAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const day = parseInt(str(f, "weekday", 1), 10), start = str(f, "start", 5), mins = parseInt(str(f, "minutes", 3), 10) || 45;
  if (!(day >= 1 && day <= 7) || !/^\d{2}:\d{2}$/.test(start) || mins < 15 || mins > 180) return ttBack(f, "Pick a day, a start time and a length.", "");
  const err = await addSlot(me.id, str(f, "group", 40), day, start, mins, str(f, "teacher", 40) || null);
  if (err) return ttBack(f, err, "");
  const note = await removeSlot(me.id, str(f, "id", 40));
  await ensureLessonDates().catch(() => 0);
  revalidatePath("/admin/timetable"); revalidatePath("/admin/timetable-setup"); revalidatePath("/timetable"); revalidatePath("/courses");
  ttBack(f, null, note ? `Moved. ${note}` : "Lesson moved.");
}
export async function setClassTeacherAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const mins = Math.max(15, Math.min(180, parseInt(str(f, "minutes", 3), 10) || 45));
  const err = await setClassTeacher(me.id, str(f, "group", 40), str(f, "teacher", 40) || null, mins);
  revalidatePath("/admin/timetable"); revalidatePath("/admin/timetable-setup"); revalidatePath("/teachers"); revalidatePath("/people"); revalidatePath("/courses");
  ttBack(f, err, "Class updated.");
}

// ---------- attendance ----------
export async function makeLessonDatesAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const term = str(f, "term", 40);
  const n = await makeLessonDates(me.id, term);
  revalidatePath("/admin/attendance");
  redirect(`/admin/attendance?term=${term}&ok=${encodeURIComponent(n ? `${n} lesson dates added.` : "Lesson dates are up to date.")}`);
}
/** The register page's "back" address, carried through its forms. */
const regBack = (f: FormData) => { const b = String(f.get("back") ?? ""); return /^\/admin\/[A-Za-z0-9/_-]*(\?[A-Za-z0-9=&_%.-]*)?$/.test(b) ? "&back=" + encodeURIComponent(b) : ""; };
export async function saveRegisterAction(f: FormData): Promise<void> {
  const me = await requireSignedIn();
  const id = str(f, "id", 40), marks: Record<string, string> = {}, tasters: Record<string, string> = {};
  for (const [k, v] of f.entries()) {
    if (typeof v !== "string") continue;
    if (k.startsWith("m_")) marks[k.slice(2)] = v; else if (k.startsWith("t_")) tasters[k.slice(2)] = v;
  }
  const err = await saveRegister(me, id, marks, tasters, f.get("taught") === "on", str(f, "note", 300) || null);
  revalidatePath("/admin/attendance");
  redirect(`/admin/register/${id}?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Register saved.")}${regBack(f)}`);
}
/** 2 Nov: correct a mark Meet got wrong (now and then, with a reason). */
export async function correctMarksAction(f: FormData): Promise<void> {
  const me = await requireSignedIn();
  const id = str(f, "id", 40), marks: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (typeof v === "string" && k.startsWith("m_") && f.get("o" + k.slice(1)) !== v) marks[k.slice(2)] = v;   // only the rows changed
  const { correctMarks } = await import("@/lib/ops");
  const r = await correctMarks(me, id, marks, str(f, "reason", 300));
  revalidatePath("/admin/attendance");
  if (r.error) redirect(`/admin/register/${id}?fix=1&err=${encodeURIComponent(r.error)}${regBack(f)}`);
  redirect(`/admin/register/${id}?ok=${encodeURIComponent(r.changed ? `${r.changed} mark${r.changed === 1 ? "" : "s"} corrected.` : "Nothing changed.")}${regBack(f)}`);
}
export async function cancelLessonAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40), note = str(f, "note", 200);
  const L = await import("@/lib/lesson-changes");
  const b = await L.lessonBrief(id);
  const err = await L.cancelOne(me.id, id, note);
  if (err) redirect(`/admin/register/${id}?err=${encodeURIComponent(err)}${regBack(f)}`);
  const mail = f.get("email") === "1" && b ? await L.emailFamilies(b, "cancel", note) : null;
  revalidatePath("/admin/attendance");
  redirect(`/admin/register/${id}?ok=${encodeURIComponent("Lesson cancelled. Any tasters booked into it were cancelled too." + L.mailNote(mail))}${regBack(f)}`);
}
// 26 Nov: move a lesson to a free time (the office); teachers ask the office to cancel or move one of their lessons
export async function moveLessonAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40), note = str(f, "note", 200), [date, start] = str(f, "to", 20).split("|");
  const L = await import("@/lib/lesson-changes");
  const b = await L.lessonBrief(id);
  const m = await L.moveOne(me.id, id, date ?? "", start ?? "", note);
  if (m.error || !m.id) redirect(`/admin/register/${id}?err=${encodeURIComponent(m.error ?? "Couldn't move the lesson.")}${regBack(f)}#change`);
  const mail = f.get("email") === "1" && b ? await L.emailFamilies(b, "move", note, { date: date!, start: start! }) : null;
  revalidatePath("/admin/timetable");
  redirect(`/admin/register/${m.id}?ok=${encodeURIComponent(`Lesson moved to ${L.whenText(date!, start!)}. This is the new lesson; the old one shows as cancelled.` + L.mailNote(mail))}${regBack(f)}`);
}
export async function requestLessonChangeAction(f: FormData): Promise<void> {
  const me = await requireViewer();
  const id = str(f, "id", 40), kind = str(f, "kind", 10) === "move" ? "move" : "cancel", [date, start] = str(f, "to", 20).split("|");
  const L = await import("@/lib/lesson-changes");
  const b = await L.lessonBrief(id);
  if (!b || b.teacher_user !== me.id) redirect("/admin/teacher");
  const err = await L.requestChange(me.id, id, kind, str(f, "reason", 300), date, start);
  redirect(`/admin/register/${id}?${err ? `err=${encodeURIComponent(err)}` : `ok=${encodeURIComponent("Sent to the office. You'll get an email when they've dealt with it.")}`}${regBack(f)}#change`);
}
export async function withdrawLessonRequestAction(f: FormData): Promise<void> {
  const me = await requireViewer();
  const id = str(f, "id", 40);
  const L = await import("@/lib/lesson-changes");
  const b = await L.lessonBrief(id);
  if (!b || (b.teacher_user !== me.id && me.role !== "school_admin")) redirect("/admin/teacher");
  await L.withdrawRequest(me.id, str(f, "request", 40));
  redirect(`/admin/register/${id}?ok=${encodeURIComponent("Request withdrawn.")}${regBack(f)}#change`);
}
export async function decideLessonRequestAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const rid = str(f, "request", 40), ev = str(f, "id", 40), from = str(f, "from", 20) === "list" ? "/admin/lesson-changes" : `/admin/register/${ev}`;
  const L = await import("@/lib/lesson-changes");
  const sep = from.includes("?") ? "&" : "?";
  if (str(f, "decision", 10) === "decline") {
    const err = await L.declineRequest(me.id, rid, str(f, "note", 300));
    redirect(`${from}${sep}${err ? `err=${encodeURIComponent(err)}` : `ok=${encodeURIComponent("Declined. The teacher has been emailed.")}`}`);
  }
  const r = await L.approveRequest(me.id, rid, f.get("email") === "1");
  revalidatePath("/admin/timetable");
  redirect(`${from}${sep}${r.error ? `err=${encodeURIComponent(r.error)}` : `ok=${encodeURIComponent("Approved and done. The teacher has been emailed." + (r.note ?? ""))}`}`);
}

// ---------- tasters ----------
export async function bookTasterAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const email = (k: string) => { const v = str(f, k, 120).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : ""; };
  const d = { parentFirst: str(f, "pfirst", 60), parentLast: str(f, "plast", 60), parentEmail: email("pemail"), childName: str(f, "child", 80),
    childEmail: email("child_email"), message: str(f, "message", 300) || null, lessonId: str(f, "lesson", 40) };
  const group = str(f, "group", 40);
  if (!d.parentFirst || !d.parentLast || !d.parentEmail || !d.childName || !d.childEmail || !d.lessonId)
    redirect(`/admin/tasters?group=${group}&err=${encodeURIComponent("Fill in every field with valid emails.")}`);
  const err = await bookTaster(me.id, d);
  if (!err) await import("@/lib/automations").then((a) => a.runAutomations(20)).catch(() => null);
  revalidatePath("/admin/tasters");
  redirect(`/admin/tasters?${err ? `group=${group}&err=${encodeURIComponent(err)}` : "ok=" + encodeURIComponent(`Taster booked for ${d.childName}.`)}`);
}
export async function setTasterStatusAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  await setTasterStatus(me.id, str(f, "id", 40), str(f, "status", 20));
  revalidatePath("/admin/tasters");
}

/** 28 Nov: Admin → Tasters, the "Places per lesson" tile's − and + (0 stops new taster bookings). */
export async function setTasterPlacesAction(f: FormData): Promise<void> {
  await requireStaff();
  const n = Number(str(f, "n", 3));
  await import("@/lib/taster-journey").then((m) => m.setTasterPlaces(n));
  revalidatePath("/admin/tasters");
}

// ---------- payroll ----------
const pounds = (v: string) => { const n = Number(v.replace(/[£,\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const payBack = (err: string | null, ok: string) => redirect(`/admin/payroll?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent(ok)}`);
export async function setLevelRateAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const p = pounds(str(f, "rate", 12));
  if (!(p >= 0 && p <= 100000)) return payBack("Enter a rate in pounds, e.g. 45.", "");
  await setLevelRate(me.id, str(f, "level", 40), p);
  revalidatePath("/admin/payroll"); payBack(null, "Rate saved.");
}
export async function setTeacherRatesAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { setTeacherRate, teacherRates } = await import("@/lib/payroll");
  const teacher = str(f, "teacher", 40);
  const cur = (await teacherRates()).find((t) => t.id === teacher);
  if (!cur) return payBack("That teacher wasn’t found.", "");
  for (const [k, v] of f.entries()) {
    if (!k.startsWith("rate_")) continue;
    const level = k.slice(5), raw = String(v).trim();
    const pence = raw === "" ? null : pounds(raw.slice(0, 12));
    if (pence != null && !(pence >= 0 && pence <= 100000)) return payBack("Enter rates in pounds, e.g. 45, or leave a box empty for the standard rate.", "");
    if (pence !== (cur.rates[level] ?? null)) await setTeacherRate(me.id, teacher, level, pence);
  }
  revalidatePath("/admin/payroll"); payBack(null, `${cur.name}’s rates saved.`);
}
export async function buildPayRunAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const err = await buildPayRun(me.id, str(f, "term", 40));
  revalidatePath("/admin/payroll"); payBack(err, "Pay run updated from the lessons taught.");
}
export async function setAdjustmentAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const raw = str(f, "amount", 12), p = raw === "" ? 0 : pounds(raw);
  if (!Number.isFinite(p) || Math.abs(p) > 1000000) return payBack("Enter the adjustment in pounds.", "");
  const err = await setAdjustment(me.id, str(f, "id", 40), p, str(f, "note", 120) || null);
  revalidatePath("/admin/payroll"); payBack(err, "Adjustment saved.");
}
export async function setRunStatusAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const to = str(f, "to", 10);
  if (!["approved", "paid", "draft"].includes(to)) return;
  await setRunStatus(me.id, str(f, "id", 40), to as "approved" | "paid" | "draft");
  revalidatePath("/admin/payroll"); payBack(null, to === "approved" ? "Pay run approved." : to === "paid" ? "Marked as paid." : "Back to draft.");
}

// ---------- reports ----------
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export async function createCycleAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const d = { name: str(f, "name", 80), termId: str(f, "term", 40) || null, from: str(f, "from", 10), to: str(f, "to", 10), due: str(f, "due", 10), publish: str(f, "publish", 10), prev: f.get("assess_prev") === "on", cur: f.get("assess_this") === "on" };
  if (!d.prev && !d.cur) d.cur = true;
  if (!d.name || ![d.from, d.to, d.due, d.publish].every((x) => DATE.test(x)) || d.from > d.to) redirect(`/admin/reports?err=${encodeURIComponent("Give the report a name and all four dates (marks from must be before marks to).")}`);
  const err = await createCycle(me.id, d);
  revalidatePath("/admin/reports");
  redirect(`/admin/reports${err ? "?err=" + encodeURIComponent(err) : ""}`);
}
/** 27 Nov: which term's assessment a report round uses (previous term, this term, or both). */
export async function cycleDatesAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40);
  const { setCycleDates } = await import("@/lib/reports");
  const err = await setCycleDates(me.id, id, { from: str(f, "from", 10), to: str(f, "to", 10), opens: str(f, "opens", 10), due: str(f, "due", 10), publish: str(f, "publish", 10) });
  revalidatePath(`/admin/reports/${id}`);
  redirect(`/admin/reports/${id}?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Dates saved. Teachers see the new dates on their Reports page.")}`);
}
export async function assessTermsAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40);
  const { setAssessTerms } = await import("@/lib/reports");
  const err = await setAssessTerms(me.id, id, f.get("assess_prev") === "on", f.get("assess_this") === "on");
  revalidatePath(`/admin/reports/${id}`);
  redirect(`/admin/reports/${id}?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Saved. Teachers now see the chosen assessments on their reports.")}`);
}
export async function createEntriesAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40), { added: n, removed } = await createEntries(me.id, id);
  revalidatePath(`/admin/reports/${id}`);
  const msg = [n ? `${n} report${n === 1 ? "" : "s"} created. Teachers can start writing from their dashboard.` : "Everyone already has a report.",
    removed ? `${removed} unwritten report${removed === 1 ? "" : "s"} removed for children who have left a class.` : ""].filter(Boolean).join(" ");
  redirect(`/admin/reports/${id}?ok=${encodeURIComponent(msg)}`);
}
/** 26 Nov: delete a report round that has no reports in it yet (e.g. one set up by mistake). */
export async function deleteCycleAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40);
  const done = await withSchool(async (q) => {
    const r = await q<{ name: string }>(`delete from report_cycles c where c.id = $1 and c.status <> 'published' and not exists (select 1 from report_entries e where e.cycle_id = c.id) returning c.name`, [id]);
    if (r[0]) await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'delete', 'report_cycle', $2, $3)`, [me.id, id, JSON.stringify({ name: r[0].name })]);
    return r[0]?.name ?? null;
  });
  revalidatePath("/admin/reports");
  redirect(done ? `/admin/reports?all=1&ok=${encodeURIComponent(`“${done}” deleted.`)}` : `/admin/reports/${id}?err=${encodeURIComponent("Only a report round with no reports in it can be deleted.")}`);
}
export async function reviewEntryAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const cycle = str(f, "cycle", 40);
  await reviewEntry(me.id, str(f, "id", 40), str(f, "approve", 1) === "1", str(f, "note", 300) || null);
  revalidatePath(`/admin/reports/${cycle}`);
}
export async function approveAllAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40), n = await approveAllSubmitted(me.id, id);
  revalidatePath(`/admin/reports/${id}`);
  redirect(`/admin/reports/${id}?ok=${encodeURIComponent(`${n} approved.`)}`);
}
export async function publishCycleAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40), err = await publishCycle(me.id, id);
  revalidatePath(`/admin/reports/${id}`); revalidatePath("/admin/reports");
  redirect(`/admin/reports/${id}?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Published. It will show in each family’s account once the parent area is live.")}`);
}
// 26 Nov: Reports → Email the reports to parents (the whole report in the email), or a test to yourself first
export async function emailReportsAction(f: FormData): Promise<void> {
  const me = await requireStaff(); const id = str(f, "id", 40);
  const back = (k: "ok" | "err", m: string) => redirect(`/admin/reports/${id}?${k}=${encodeURIComponent(m)}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) back("err", "Unknown report round.");
  const { emailReports } = await import("@/lib/report-email");
  if (f.get("test") === "1") {
    const r = await emailReports(me.id, id, { email: me.email, name: me.name }, me.name.split(" ")[0] || "OH-SO ED");
    back(r.error ? "err" : "ok", r.error ?? `Test sent to ${me.email}. Check it, then email the parents.`);
  }
  if (f.get("confirm") !== "on") back("err", "Tick the box to confirm the reports should go to parents.");
  const r = await emailReports(me.id, id, undefined, me.name.split(" ")[0] || "OH-SO ED");
  revalidatePath(`/admin/reports/${id}`);
  back(r.error || r.failed ? "err" : "ok", r.error ?? (r.failed ? `${r.sent} sent, ${r.failed} didn’t go. Press the button again to retry the ones that didn’t.` : `${r.sent} report${r.sent === 1 ? "" : "s"} emailed to parents.`));
}
export async function saveWriteSheetAction(f: FormData): Promise<void> {
  const me = await requireSignedIn();
  const cycle = str(f, "cycle", 40), group = str(f, "group", 40);
  const n = (k: string, max: number) => { const v = parseInt(str(f, k, 2), 10); return v >= 1 && v <= max ? v : null; };
  const rows: WriteInput[] = f.getAll("ids").map(String).slice(0, 200).map((id) => ({ id, progress: n(`progress_${id}`, 5), effort: n(`effort_${id}`, 5),
    working: n(`working_${id}`, 9), predicted: n(`predicted_${id}`, 9), comment: str(f, `comment_${id}`, 2000), noAssessment: f.has(`noassess_${id}`) ? str(f, `noassess_${id}`, 200) : undefined }));
  // 31 Oct: each report has its own Save draft / Submit buttons (name="one", value "<id>:0|1"): only that report is saved
  const [oneId, oneSubmit] = str(f, "one", 60).split(":");
  const one = /^[0-9a-f-]{36}$/.test(oneId ?? "") ? rows.filter((r) => r.id === oneId) : null;
  const submit = one ? oneSubmit === "1" : str(f, "submit", 1) === "1";
  // 27 Nov (Alfonso): saving one report also keeps the other reports' unsaved changes (as drafts), so nothing is lost
  const dirty = new Set(str(f, "dirty", 8000).split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x) && x !== oneId));
  // 27 Nov: Save all drafts: every report with unsaved changes, as drafts
  if (f.get("saveall") === "1") {
    const pick = rows.filter((r) => dirty.has(r.id));
    const e2 = pick.length ? await saveWriteSheet(me, cycle, group, pick, false) : null;
    revalidatePath(`/admin/reports/${cycle}`);
    redirect(`/admin/write/${cycle}/${group}?${e2 ? "err=" + encodeURIComponent(e2) : "ok=" + encodeURIComponent(pick.length ? `${pick.length} draft${pick.length === 1 ? "" : "s"} saved.` : "Nothing new to save.")}`);
  }
  if (one && dirty.size) await saveWriteSheet(me, cycle, group, rows.filter((r) => dirty.has(r.id)), false);
  const err = await saveWriteSheet(me, cycle, group, one ?? rows, submit);
  revalidatePath(`/admin/reports/${cycle}`);
  const ok = one ? (submit ? "Report submitted for approval." : "Draft saved.") : submit ? "Submitted for approval." : "Drafts saved.";
  redirect(`/admin/write/${cycle}/${group}?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent(ok)}${one ? `&r=${oneId}#r-${oneId}` : ""}`);
}

// ---------- 1:1 tutoring ----------
const tutBack = (err: string | null, ok: string, page = "/admin/tutoring") => redirect(`${page}?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent(ok)}`);
const TSET = "/admin/tutoring-setup"; // prices and teachers' 1:1 times live in Settings
export async function setTutorRateAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const price = pounds(str(f, "price", 12)), pay = pounds(str(f, "pay", 12)), aud = str(f, "audience", 10);
  if (!(price >= 0 && pay >= 0) || !["public", "enrolled"].includes(aud)) return tutBack("Enter both amounts in pounds.", "", TSET);
  await setTutorRate(me.id, str(f, "level", 40), aud, price, pay);
  revalidatePath("/admin/tutoring"); revalidatePath(TSET); tutBack(null, "Price saved.", TSET);
}
export async function addAvailabilityAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const day = parseInt(str(f, "weekday", 1), 10), a = str(f, "start", 5), b = str(f, "end", 5);
  if (!(day >= 1 && day <= 7) || !/^\d{2}:\d{2}$/.test(a) || !/^\d{2}:\d{2}$/.test(b) || b <= a) return tutBack("The end time must be after the start time.", "", TSET);
  await addAvailability(me.id, str(f, "teacher", 40), day, a, b);
  revalidatePath("/admin/tutoring"); revalidatePath(TSET); tutBack(null, "Availability added.", TSET);
}
export async function removeAvailabilityAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  await removeAvailability(me.id, str(f, "id", 40));
  revalidatePath("/admin/tutoring"); revalidatePath(TSET); tutBack(null, "Availability removed.", TSET);
}
export async function bookTutoringAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const [teacherId, startsAt] = str(f, "slot", 120).split("|");
  const email = str(f, "student_email", 120).toLowerCase();
  const d = { parentId: str(f, "parent", 40), levelId: str(f, "level", 40), subjectId: str(f, "subject", 40), teacherId, startsAt, student: str(f, "student", 80),
    studentEmail: EMAIL.test(email) ? email : null, focus: str(f, "focus", 300) || null };
  if (!d.parentId || !d.student || !teacherId || !startsAt) return tutBack("Choose a time, a family and the student’s name.", "");
  const err = await bookTutoring(me.id, d);
  if (!err) await import("@/lib/one-meets").then((m) => m.syncOneMeets()).catch(() => null);   // its Meet link straight away
  revalidatePath("/admin/tutoring"); tutBack(err, `1:1 booked for ${d.student}.`);
}
export async function setTutoringStatusAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  await setTutoringStatus(me.id, str(f, "id", 40), str(f, "status", 12));
  await import("@/lib/one-meets").then((m) => m.syncOneMeets([str(f, "id", 40)])).catch(() => null);   // a cancelled 1:1 loses its event
  revalidatePath("/admin/tutoring"); revalidatePath("/admin/payroll");
}

// ---------- 1:1 Classrooms (2 Nov): link each 1:1 student's Classroom course so its work shows on the dashboards ----------
export async function linkOneCourseAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const back = (k: string, m: string) => redirect(`/admin/tutoring-setup?${k}=${encodeURIComponent(m)}#one-courses`);
  if (me.role !== "school_admin") return back("err", "Only a school admin can change this.");
  const { linkOneCourse } = await import("@/lib/one-courses");
  const err = await linkOneCourse(me.id, { student: str(f, "student", 40), teacher: str(f, "teacher", 40), subject: str(f, "subject", 40), course: str(f, "course", 300) });
  if (!err) { const { syncClassroom } = await import("@/lib/classroom"); await syncClassroom(me.email).catch(() => null); }   // its work straight away
  revalidatePath("/admin/tutoring-setup"); revalidatePath("/admin/teacher/ones");
  back(err ? "err" : "ok", err ?? "Linked. Its work now shows on the teacher’s 1:1s page and the student’s and parent’s dashboards.");
}
export async function unlinkOneCourseAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  if (me.role === "school_admin") { const id = str(f, "id", 40); if (/^[0-9a-f-]{36}$/.test(id)) { const { unlinkOneCourse } = await import("@/lib/one-courses"); await unlinkOneCourse(me.id, id); } }
  revalidatePath("/admin/tutoring-setup");
  redirect("/admin/tutoring-setup?ok=Unlinked.#one-courses");
}

// ---------- teachers ----------
export async function addTeacherAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const name = str(f, "name", 80), email = str(f, "email", 120).toLowerCase();
  if (!name || !EMAIL.test(email)) redirect(`/admin/teachers?err=${encodeURIComponent("Enter the teacher’s name and email.")}`);
  const { schoolPlan, TEACHER_LIMIT, PLAN_NAME } = await import("@/lib/plan");
  const pl = await schoolPlan();
  if (pl.plan && pl.teachers >= TEACHER_LIMIT[pl.plan]) redirect(`/admin/teachers?err=${encodeURIComponent(`The ${PLAN_NAME[pl.plan]} plan has ${TEACHER_LIMIT[pl.plan] === 1 ? "one teacher" : `up to ${TEACHER_LIMIT[pl.plan]} teachers`}. Choose a bigger plan to add more.`)}`);
  const r = await addTeacher(me.id, name, email);
  revalidatePath("/admin/teachers");
  redirect(r.id ? `/admin/teachers/${r.id}?ok=${encodeURIComponent("Teacher added. Now fill in their profile.")}` : `/admin/teachers?err=${encodeURIComponent(r.error!)}`);
}
export async function saveTeacherAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40), back = (k: string, m: string) => redirect(`/admin/teachers/${id}?${k}=${encodeURIComponent(m)}`);
  const file = f.get("photo");
  let photo: { data: Buffer; type: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return back("err", "The photo must be a JPG, PNG or WebP.");
    if (file.size > 3 * 1024 * 1024) return back("err", "The photo must be under 3 MB.");
    photo = { data: Buffer.from(await file.arrayBuffer()), type: file.type };
  }
  const name = str(f, "name", 80), email = str(f, "email", 120).toLowerCase();
  if (!name) return back("err", "The teacher needs a name.");
  if (email && !EMAIL.test(email)) return back("err", "Check the email address.");
  const err = await saveTeacher(me.id, id, { name, designation: str(f, "designation", 80), bio: String(f.get("bio") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 6000),
    qualifications: String(f.get("qualifications") ?? "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 30).map((x) => x.slice(0, 150)),
    slug: str(f, "slug", 60), sortOrder: Math.max(0, Math.min(99, parseInt(str(f, "sort", 2), 10) || 0)),
    subjects: f.getAll("subjects").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x)), photo, removePhoto: f.get("remove_photo") === "on", email: email || undefined });
  // the email belongs to an admin (e.g. the principal, who also teaches): the profile joins that admin's account
  let linked = false;
  if (!err && email && (await withSchool((q) => q(`select 1 from users u where u.email = $1::citext and u.role = 'school_admin' and u.disabled_at is null
      and not exists (select 1 from teachers t where t.user_id = u.id and t.id = $2)`, [email, id]))).length) {
    const { linkTeacherToAdmin } = await import("@/lib/teachers-admin");
    const e2 = await linkTeacherToAdmin(me.id, id, email);
    if (e2) return back("err", e2);
    linked = true;
  }
  revalidatePath("/admin/teachers"); revalidatePath("/teachers", "layout"); revalidatePath("/people");
  back(err ? "err" : "ok", err ?? (linked ? `Profile saved and joined to the admin account ${email}. Open it from Viewing as → Teacher: ${name} (bottom of the menu).` : "Profile saved."));
}
export async function archiveTeacherAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40);
  await setTeacherArchived(me.id, id, str(f, "archive", 1) === "1");
  revalidatePath("/admin/teachers"); revalidatePath("/teachers", "layout"); revalidatePath("/people");
  redirect(`/admin/teachers/${id}`);
}

// ---------- the People page: people who aren't teachers (1 Nov) ----------
export async function savePersonAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const back = (k: string, m: string) => redirect(`/admin/teachers?${k}=${encodeURIComponent(m)}#people`);
  if (me.role !== "school_admin") return back("err", "Only a school admin can change this.");
  const file = f.get("photo");
  let photo: { data: Buffer; type: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return back("err", "The photo must be a JPG, PNG or WebP.");
    if (file.size > 3 * 1024 * 1024) return back("err", "The photo must be under 3 MB.");
    photo = { data: Buffer.from(await file.arrayBuffer()), type: file.type };
  }
  const id = str(f, "id", 40);
  const { savePerson } = await import("@/lib/people");
  const err = await savePerson(me.id, { id: /^[0-9a-f-]{36}$/.test(id) ? id : undefined, name: str(f, "name", 80), role: str(f, "role", 80),
    sortOrder: Math.max(-1, Math.min(99, parseInt(str(f, "sort", 3), 10) || 0)), hidden: f.get("hidden") === "on", photo, removePhoto: f.get("remove_photo") === "on" });
  revalidatePath("/admin/teachers"); revalidatePath("/people");
  back(err ? "err" : "ok", err ?? "Saved. It shows on the People page.");
}
export async function removePersonAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  if (me.role === "school_admin") { const id = str(f, "id", 40); if (/^[0-9a-f-]{36}$/.test(id)) { const { removePerson } = await import("@/lib/people"); await removePerson(me.id, id); } }
  revalidatePath("/admin/teachers"); revalidatePath("/people");
  redirect("/admin/teachers?ok=Removed.#people");
}

// ---------- Guides: presentations for teachers, parents and students (2 Nov) ----------
export async function saveGuideAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const back = (k: string, m: string) => redirect(`/admin/guides?${k}=${encodeURIComponent(m)}`);
  if (me.role !== "school_admin") return back("err", "Only a school admin can change this.");
  const id = str(f, "id", 40);
  const { saveGuide } = await import("@/lib/guides");
  const err = await saveGuide(me.id, { id: /^[0-9a-f-]{36}$/.test(id) ? id : undefined, audience: str(f, "audience", 12), title: str(f, "title", 120),
    description: str(f, "description", 400), url: str(f, "url", 600), kind: str(f, "kind", 10), sortOrder: Math.max(0, Math.min(99, parseInt(str(f, "sort", 2), 10) || 0)), hidden: f.get("hidden") === "on" });
  revalidatePath("/guides"); revalidatePath("/admin/guides");
  back(err ? "err" : "ok", err ?? "Saved. It shows on the Guides page.");
}
export async function deleteGuideAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  if (me.role === "school_admin") { const id = str(f, "id", 40); if (/^[0-9a-f-]{36}$/.test(id)) { const { deleteGuide } = await import("@/lib/guides"); await deleteGuide(me.id, id); } }
  revalidatePath("/guides"); revalidatePath("/admin/guides");
  redirect("/admin/guides?ok=Removed.");
}

// ---------- workshops: create and edit ----------
export async function saveWorkshopAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const idea = str(f, "idea", 40);   // 27 Nov: made from a teacher's workshop idea
  const id = str(f, "id", 40) || null, back = (m: string) => redirect(`/admin/workshops/${id ?? "new"}?err=${encodeURIComponent(m)}${!id && idea ? `&idea=${idea}` : ""}`);
  const date = str(f, "date", 10), time = str(f, "time", 5), price = pounds(str(f, "price", 12) || "0"), pay = pounds(str(f, "pay", 12) || "0");
  const ep = str(f, "enrolled_price", 12), enrolledPrice = ep ? pounds(ep) : null;
  const cap = parseInt(str(f, "capacity", 4), 10);
  if (!str(f, "title", 120) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return back("Give the workshop a title, a date and a start time.");
  if (!(price >= 0) || !(pay >= 0) || (enrolledPrice != null && !(enrolledPrice >= 0))) return back("Enter prices in pounds, e.g. 15 or 0 for free.");
  const file = f.get("image");
  let image: { data: Buffer; type: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return back("The picture must be a JPG, PNG or WebP.");
    if (file.size > 3 * 1024 * 1024) return back("The picture must be under 3 MB.");
    image = { data: Buffer.from(await file.arrayBuffer()), type: file.type };
  }
  // 26 Nov: or a Sketch Studio drawing's picture
  const studio = str(f, "studio", 40);
  if (!image && /^[0-9a-f-]{36}$/.test(studio)) {
    const { drawingPicture } = await import("@/lib/studio");
    const pic = await drawingPicture(studio);
    if (!pic) return back("That Sketch Studio drawing has no picture yet. Open it in the Studio once, then try again.");
    image = { data: Buffer.from(pic), type: "image/jpeg" };
  }
  const r = await saveWorkshop(me.id, id, { title: str(f, "title", 120), levelId: str(f, "level", 40) || null, subjectId: str(f, "subject", 40) || null,
    teacherId: str(f, "teacher", 40) || null, date, time, minutes: Math.max(15, Math.min(240, parseInt(str(f, "minutes", 3), 10) || 45)),
    capacity: cap > 0 ? Math.min(cap, 500) : null, price, enrolledPrice, teacherPay: pay, summary: str(f, "summary", 1000) || null, publish: f.get("publish") === "on",
    size: str(f, "size") === "double" ? "double" : "single", image, removeImage: f.get("remove_image") === "on" });
  revalidatePath("/admin/workshops"); revalidatePath("/other-services"); revalidatePath("/more");
  if (r.error) return back(r.error);
  if (idea && r.id) await import("@/lib/workshop-ideas").then((m) => m.linkIdea(idea, r.id!));
  redirect(`/admin/workshops/${r.id}?ok=${encodeURIComponent("Workshop saved.")}`);
}

// ---------- email (Brevo) ----------
export async function sendEmailAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const kind = str(f, "kind", 12) === "marketing" ? "marketing" : "message", page = kind === "marketing" ? "/admin/marketing" : "/admin/email";
  const audience = kind === "marketing" ? "marketing" : str(f, "audience", 60), subject = str(f, "subject", 200), body = String(f.get("body") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 20000);
  if (!subject || !body || f.get("confirm") !== "on") redirect(`${page}?err=${encodeURIComponent("Add a subject and message, and tick the box to confirm.")}`);
  const label = kind === "marketing" ? "Marketing list" : (await audiences()).find((a) => a.value === audience)?.label;
  if (!label) redirect(`${page}?err=${encodeURIComponent("Choose who to send to.")}`);
  const to = await recipients(audience);
  const r = await sendBatch(subject, body, to, kind === "marketing");
  await logCampaign(me.id, { kind, audience, label: label!, subject, body, recipients: to.length, sent: r.sent, failed: r.failed, error: r.held ? `Test mode: ${r.held} held${r.error ? `. ${r.error}` : ""}` : r.error });
  revalidatePath(page);
  const heldNote = r.held ? ` Test mode is on: ${r.held} ${r.held === 1 ? "email was" : "emails were"} held, not sent (Settings → Test mode).` : "";
  redirect(`${page}?${r.failed ? "err=" + encodeURIComponent(`${r.sent} sent, ${r.failed} failed. ${r.error ?? ""}${heldNote}`) : "ok=" + encodeURIComponent(r.sent ? `Sent to ${r.sent} ${r.sent === 1 ? "person" : "people"}.${heldNote}` : `Nothing was sent.${heldNote}`)}`);
}
export async function sendTestEmailAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const kind = str(f, "kind", 12) === "marketing" ? "marketing" : "message", page = kind === "marketing" ? "/admin/marketing" : "/admin/email";
  const subject = str(f, "subject", 200) || "(no subject)", body = String(f.get("body") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 20000) || "(empty message)";
  const r = await sendBatch(`[Test] ${subject}`, body, [{ name: me.name, email: me.email }], kind === "marketing");
  redirect(`${page}?${r.sent ? "ok=" + encodeURIComponent(`Test sent to ${me.email}.`) : "err=" + encodeURIComponent(r.error ?? "The test didn’t send.")}`);
}

// ---------- messages ----------
export async function replyThreadAction(f: FormData): Promise<void> {
  const me = await requireSignedIn();
  const id = str(f, "id", 40), body = String(f.get("body") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 5000);
  const T = await import("@/lib/test-mode"), paused = me.role === "teacher" && await T.betaOn();   // Beta (26 Nov): teachers' messages to families
  const err = paused ? T.BETA.familyMsg : body ? await replyThread(me, id, body, false) : "Write a message first.";
  revalidatePath("/admin/messages");
  if (f.get("back") === "teacher") redirect(`/admin/teacher/messages?family=${id}${err ? "&err=" + encodeURIComponent(err) : ""}`);   // 26 Nov: the teacher's inbox
  if (f.get("back") === "inbox") redirect(`/admin/messages?family=${id}${err ? "&err=" + encodeURIComponent(err) : ""}`);   // 26 Nov: the admin's inbox
  redirect(`/admin/messages/${id}${err ? "?err=" + encodeURIComponent(err) : ""}`);
}
export async function setThreadStatusAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40);
  await setThreadStatus(me.id, id, str(f, "status", 6) === "closed" ? "closed" : "open");
  revalidatePath("/admin/messages"); redirect(f.get("back") === "inbox" ? `/admin/messages?family=${id}` : `/admin/messages/${id}`);
}
export async function startThreadAction(f: FormData): Promise<void> {
  const me = await requireSignedIn();
  const subject = str(f, "subject", 120), body = String(f.get("body") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 5000);
  if (!subject || !body) redirect(`/admin/messages/new?err=${encodeURIComponent("Add a subject and a message.")}`);
  { const T = await import("@/lib/test-mode"); if (me.role === "teacher" && await T.betaOn()) redirect(`/admin/messages/new?err=${encodeURIComponent(T.BETA.familyMsg)}`); }   // Beta (26 Nov)
  const r = await startThread(me.id, str(f, "student", 40), subject, body);
  redirect(r.id ? `/admin/messages/${r.id}` : `/admin/messages/new?err=${encodeURIComponent(r.error!)}`);
}

// ---------- messages the office starts (5 Nov) ----------
async function baseUrl() {
  const h = await headers(); const { siteBase } = await import("@/lib/social");
  return siteBase(`${h.get("x-forwarded-proto") || "https"}://${h.get("x-forwarded-host") || h.get("host")}`);
}
const msgBody = (f: FormData) => String(f.get("body") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 4500);
export async function sendOfficeMessageAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { sendOfficeMessage } = await import("@/lib/office-messages");
  const aud = str(f, "aud", 30) as import("@/lib/office-messages").Audience, target = str(f, "target", 40);
  const r = await sendOfficeMessage(me.id, { aud, target, subject: str(f, "subject", 160), body: msgBody(f), email: f.get("email") === "1", base: await baseUrl() });
  if (r.error) redirect(`/admin/messages/write?aud=${encodeURIComponent(aud)}&target=${encodeURIComponent(target)}&err=${encodeURIComponent(r.error)}`);
  const n = r.count ?? 0, parts = [`Sent to ${n === 1 ? "1 person" : `${n} people, each privately`}.`];
  if (f.get("email") === "1") {
    if (r.held) parts.push(`Test mode held ${r.held} email${r.held === 1 ? "" : "s"}.`); else if (r.emailed) parts.push(`${r.emailed} email cop${r.emailed === 1 ? "y" : "ies"} sent.`);
    if (r.noEmail) parts.push(`${r.noEmail} ha${r.noEmail === 1 ? "s" : "ve"} no email address, so ${r.noEmail === 1 ? "it’s" : "they’re"} only on the platform.`);
    if (r.emailError) parts.push(`Some emails didn’t send: ${r.emailError}`);
  }
  revalidatePath("/admin/messages");
  const ok = encodeURIComponent(parts.join(" "));
  redirect(n === 1 ? `/admin/messages/office/${r.threads![0]}?ok=${ok}` : `/admin/messages?view=office&batch=${r.batch}&ok=${ok}`);
}
export async function officeReplyAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { officeReply } = await import("@/lib/office-messages");
  const id = str(f, "id", 40), r = await officeReply(me.id, id, msgBody(f), f.get("email") === "1", await baseUrl());
  revalidatePath("/admin/messages");
  const msg = r.error ? "err=" + encodeURIComponent(r.error) : "ok=" + encodeURIComponent(r.held ? "Sent. They get messages by email, but test mode held it." : r.emailed ? "Sent, and emailed (they chose to get messages by email)." : "Sent.");
  if (f.get("back") === "inbox") redirect(`/admin/messages?office=${id}&${msg}`);   // 26 Nov: the admin's one inbox
  redirect(`/admin/messages/office/${id}?${msg}`);
}
export async function officeStatusAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { setOfficeStatus } = await import("@/lib/office-messages");
  const id = str(f, "id", 40); await setOfficeStatus(me.id, id, str(f, "status", 6) === "closed" ? "closed" : "open");
  revalidatePath("/admin/messages"); redirect(f.get("back") === "inbox" ? `/admin/messages?office=${id}` : `/admin/messages/office/${id}`);
}
/** A teacher replying on their Messages page to a message from the office. */
export async function teacherOfficeReplyAction(f: FormData): Promise<void> {
  const me = await requireSignedIn(), v = await requireViewer();
  const id = str(f, "id", 40), back = `/admin/teacher/messages?office=${encodeURIComponent(id)}`;
  if (v.viewing) redirect(`${back}&err=${encodeURIComponent("You’re viewing as this teacher, so you can’t send as them.")}`);
  const { myOfficeReply } = await import("@/lib/office-messages");
  const err = await myOfficeReply("teacher", me.id, id, msgBody(f));
  redirect(`${back}&${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Sent to the office.")}`);
}

// ---------- student chat ----------
export async function hideChatMessageAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  await setHidden(me.id, str(f, "id", 40), str(f, "hide", 1) === "1");
  const t = str(f, "t", 40);
  revalidatePath("/admin/student-chat"); redirect(`/admin/student-chat?chat=${str(f, "chat", 40)}${/^[0-9a-f-]{36}$/.test(t) ? `&t=${t}` : ""}`);
}
export async function dismissReportAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  await dismissReport(me.id, str(f, "id", 40)); revalidatePath("/admin/student-chat");
}
export async function officePostAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const chat = str(f, "chat", 40), th = threadFields(f), err = await officePost(me.id, chat, str(f, "body", 1000), th);
  revalidatePath("/admin/student-chat"); redirect(`/admin/student-chat?chat=${chat}${th.parent ? `&t=${th.parent}` : ""}${err ? "&err=" + encodeURIComponent(err) : ""}`);
}
export async function setWordsAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const words = [...new Set(String(f.get("words") ?? "").split(/\r?\n/).map((w) => w.trim().toLowerCase()).filter(Boolean).map((w) => w.slice(0, 40)))].slice(0, 500);
  await setWords(me.id, words); revalidatePath("/admin/student-chat");
  redirect(`/admin/student-chat?ok=${encodeURIComponent(`${words.length} blocked words saved.`)}`);
}

// ---------- rewards ----------
export async function setPrizesAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  await setPrizes(me.id, [str(f, "p1", 120), str(f, "p2", 120), str(f, "p3", 120)]);
  revalidatePath("/admin/rewards"); redirect(`/admin/rewards?ok=${encodeURIComponent("Prizes saved.")}`);
}
export async function confirmWinnersAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const term = str(f, "term", 40), err = await confirmWinners(me.id, term);
  revalidatePath("/admin/rewards"); redirect(`/admin/rewards?term=${term}&${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Winners confirmed.")}`);
}
export async function markWinnerAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const field = str(f, "field", 20);
  if (field !== "parent_emailed_at" && field !== "gift_sent_at") return;
  await markWinner(me.id, str(f, "id", 40), field); revalidatePath("/admin/rewards");
}
export async function givePointsAction(f: FormData): Promise<void> {
  const me = await requireSignedIn();
  const pts = parseInt(str(f, "points", 2), 10), reason = str(f, "reason", 80);
  const err = !(pts >= 1 && pts <= 10) || !reason ? "Choose 1–10 points and give a reason." : await givePoints(me, str(f, "group", 40), str(f, "student", 40), pts, reason);
  revalidatePath("/admin/rewards"); revalidatePath("/admin/points");
  redirect(`/admin/points?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent(`+${pts} given.`)}`);
}

// ---------- website text ----------
export async function saveSiteTextAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const vals: Record<string, string> = {};   // 26 Nov: only the boxes on the form (past paper marking moved to Workshops)
  for (const k of Object.keys(DEFAULTS)) if (f.has(k)) vals[k] = String(f.get(k) ?? "").replace(/\r\n/g, "\n").slice(0, k === "about_text" ? 4000 : 1000);
  await saveSiteText(me.id, vals);
  const p = str(f, "p", 20).replace(/[^a-z]/g, "");   // 30 Dec: back to the page being edited (Website editor, option A)
  revalidatePath("/", "layout"); redirect(`/admin/website?${p ? `p=${p}&` : ""}ok=${encodeURIComponent("Saved. The website shows the new text now.")}`);
}
export async function saveFaqAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40) || null, question = str(f, "question", 300), answer = String(f.get("answer") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 5000);
  if (!question || !answer) redirect("/admin/website?p=faqs");
  await saveFaq(me.id, id, { question, answer, sort: parseInt(str(f, "sort", 6), 10) || 0, published: f.get("published") === "on" });
  revalidatePath("/faq"); revalidatePath("/admin/website"); redirect(`/admin/website?p=faqs&ok=${encodeURIComponent(id ? "Question saved." : "Question added.")}`);
}
export async function deleteFaqAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  await deleteFaq(me.id, str(f, "id", 40));
  revalidatePath("/faq"); revalidatePath("/admin/website"); redirect(`/admin/website?p=faqs&ok=${encodeURIComponent("Question deleted.")}`);
}

export async function saveCoursePageAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40), raw = String(f.get("topics") ?? "").replace(/\r\n/g, "\n");
  const topics: { title: string; text: string }[] = [];
  for (const block of raw.split(/^## /m).map((b) => b.trim()).filter(Boolean)) {
    const [title, ...rest] = block.split("\n");
    topics.push({ title: title.trim().slice(0, 200), text: rest.join("\n").trim().slice(0, 4000) });
  }
  const video = str(f, "video", 500);
  await saveCoursePage(me.id, id, { board: str(f, "board", 60) || null, intro: str(f, "intro", 2000) || null, topics: topics.slice(0, 30), published: f.get("published") === "on",
    video: /^https:\/\/\S+$/.test(video) ? video : null, videoTitle: str(f, "video_title", 120) || null });
  revalidatePath("/courses", "layout"); revalidatePath("/admin/website"); revalidatePath("/admin/website/courses");
  redirect(`/admin/website/courses/${id}?ok=${encodeURIComponent("Saved.")}`);
}

// ---------- prices & rules ----------
const priceBack = (year: string, k: string, m: string) => redirect(`/admin/prices?year=${year}&${k}=${encodeURIComponent(m)}`);
export async function saveRulesAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const year = str(f, "year", 40);
  const int = (k: string, lo: number, hi: number, d: number) => { const v = parseInt(str(f, k, 3), 10); return v >= lo && v <= hi ? v : d; };
  const levels = f.getAll("level").map(String).map((id) => {
    const c = str(f, `cost_${id}`, 12), fee = pounds(str(f, `fee_${id}`, 12) || "0");
    return { level_id: id, cost: c === "" ? null : pounds(c), fee: fee >= 0 ? fee : 0, tpy: int(`tpy_${id}`, 1, 6, 6), fyt: int(`fyt_${id}`, 1, 6, 6) };
  });
  if (levels.some((l) => l.cost != null && !(l.cost >= 0 && l.cost < 100000))) return priceBack(year, "err", "Enter each price per lesson in pounds, e.g. 8 or 12.50.");
  const subjects = f.getAll("rule").map(String).map((k) => { const [level_id, subject_id] = k.split("_");
    return { level_id, subject_id, lpw: int(`lpw_${k}`, 1, 5, 1), years: int(`yrs_${k}`, 1, 3, 1), remove: f.get(`del_${k}`) === "on" }; });
  const nl = str(f, "new_level", 40), nn = str(f, "new_subject_name", 60).replace(/\s+/g, " ");
  const ns = nn ? await ensureSubject(me.id, nn) : str(f, "new_subject", 40);
  if (nn && !nl) return priceBack(year, "err", "Choose the level for the new subject.");
  if (nl && ns) subjects.push({ level_id: nl, subject_id: ns, lpw: int("new_lpw", 1, 5, 1), years: int("new_yrs", 1, 3, 1), remove: false });
  await saveRules(me.id, year, levels, subjects);
  revalidatePath("/admin/prices"); priceBack(year, "ok", "Rules saved. Check the prices below, then press Apply.");
}
export async function applyRulesAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const year = str(f, "year", 40);
  if (f.get("confirm") !== "on") return priceBack(year, "err", "Tick the box to confirm.");
  const n = await applyRules(me.id, year);
  revalidatePath("/", "layout"); priceBack(year, "ok", `Prices updated${n ? ` and ${n} class${n === 1 ? "" : "es"} moved to the right price plan` : ""}.`);
}
export async function copyRulesAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const to = str(f, "to", 40);
  await copyRules(me.id, str(f, "from", 40), to);
  revalidatePath("/admin/prices"); priceBack(to, "ok", "Rules copied. Adjust them, save, then Apply.");
}
export async function saveBundlesAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const year = str(f, "year", 40), rows: { min: number; pct: number }[] = [];
  for (const i of [0, 1, 2]) { const m = parseInt(str(f, `min_${i}`, 2), 10), p = Number(str(f, `pct_${i}`, 6)); if (m >= 2 && p > 0 && p < 100) rows.push({ min: m, pct: p }); }
  if (new Set(rows.map((r) => r.min)).size !== rows.length) return priceBack(year, "err", "Each discount needs a different number of courses.");
  await saveBundles(me.id, year, rows);
  revalidatePath("/", "layout"); priceBack(year, "ok", "Discounts saved.");
}

export async function saveNoticeAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const year = str(f, "year", 40);
  const rows = f.getAll("level").map((v) => String(v)).filter((id) => /^[0-9a-f-]{36}$/.test(id)).map((id) => ({ level_id: id, terms: parseInt(str(f, `notice_${id}`, 1), 10) || 0 }));
  await saveNotice(me.id, rows);
  priceBack(year, "ok", "Notice periods saved. New bookings use them; existing bookings keep theirs.");
}
export async function saveCouponAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const year = str(f, "year", 40);
  const pct = str(f, "pct", 6) ? Number(str(f, "pct", 6)) : null, amt = str(f, "amount", 8) ? Math.round(Number(str(f, "amount", 8)) * 100) : null;
  const date = (k: string) => /^\d{4}-\d{2}-\d{2}$/.test(str(f, k, 10)) ? str(f, k, 10) : null;
  const err = await saveCoupon(me.id, { code: str(f, "code", 30).toUpperCase().replace(/\s+/g, ""), pct: pct && pct > 0 ? pct : null, amount: amt && amt > 0 ? amt : null, from: date("from"), to: date("to"), max: parseInt(str(f, "max", 5), 10) || null });
  priceBack(year, err ? "err" : "ok", err ?? "Coupon added. Parents can use it at checkout.");
}
export async function toggleCouponAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  await setCouponActive(me.id, str(f, "id", 40), str(f, "active", 5) === "1");
  priceBack(str(f, "year", 40), "ok", "Coupon updated.");
}

/** 28 Nov: Payments → Family discount check: move a family's (or every listed family's) payments still to come to the
 *  family-wide discount. Only scheduled payments not yet due change. */
export async function applyFamilyDiscountAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const back = (k: "ok" | "err", m: string) => redirect(`/admin/payments/discounts?${k}=${encodeURIComponent(m)}`);
  if (f.get("confirm") !== "on") back("err", "Tick the box to confirm.");
  const { applyFamilyDiscount, familyDiscountCheck } = await import("@/lib/payments");
  const ids = f.get("all") === "1" ? (await familyDiscountCheck()).map((x) => x.parent_id) : [str(f, "parent", 40)].filter((x) => /^[0-9a-f-]{36}$/.test(x));
  let n = 0; for (const id of ids) n += await applyFamilyDiscount(me.id, id);
  revalidatePath("/admin/payments"); revalidatePath("/admin/payments/discounts");
  back("ok", `${ids.length} famil${ids.length === 1 ? "y" : "ies"} updated: ${n} payment${n === 1 ? "" : "s"} still to come now include the family discount.`);
}

/** 28 Nov: Marketing → Fill a class: invite the ticked families to a free taster of a class (or send the admin a test). */
export async function sendPushAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const g = str(f, "group", 40), test = f.get("test") === "1";
  const back = (k: "ok" | "err", m: string) => redirect(`/admin/fill-classes?g=${encodeURIComponent(g)}&${k}=${encodeURIComponent(m)}`);
  const subject = str(f, "subject", 200).trim(), body = String(f.get("body") ?? "").slice(0, 5000).trim();
  if (!subject || !body) back("err", "Write a subject and a message.");
  const keys = f.getAll("pick").map(String).filter((k) => /^[sw]:[0-9a-f-]{36}$/.test(k));
  if (!test && f.get("confirm") !== "on") back("err", "Tick the box to confirm you’ve checked the list and the email.");
  const { sendPush } = await import("@/lib/class-push");
  const r = await sendPush(me.id, g, keys, subject, body, test ? { email: me.email, name: me.name } : undefined);
  revalidatePath("/admin/fill-classes");
  if (r.error) back("err", r.error);
  back("ok", test ? `Test sent to ${me.email}.` : `Invitations: ${r.sent} sent${r.held ? `, ${r.held} held by test mode` : ""}${r.failed ? `, ${r.failed} didn’t send` : ""}.`);
}

/** 28 Nov: Admin → Classes → Connect Classroom: the school's Google Classrooms to choose from, then link one and pull its links. */
export async function classroomCoursesAction() {
  await requireStaff();
  return (await import("@/lib/classroom-connect")).listCourses();
}
export async function connectClassroomAction(groupId: string, courseId: string, replaceMeet = false) {
  const me = await requireStaff();
  const r = await (await import("@/lib/classroom-connect")).connectCourse(me.id, String(groupId).slice(0, 40), String(courseId).slice(0, 30), !!replaceMeet);
  if (r.ok) { revalidatePath("/admin/classes"); revalidatePath("/admin/timetable"); }
  return r;
}

/** 28 Nov (Alfonso): Admin → Classes → Defaults: Capacity and Sign-ups needed for every class that doesn't have its own. */
export async function saveClassDefaultsAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const cap = parseInt(str(f, "capacity", 3), 10), thr = parseInt(str(f, "threshold", 2), 10);
  if (!(cap >= 1 && cap <= 200) || !(thr >= 1 && thr <= 99)) redirect(`/admin/classes?err=${encodeURIComponent("Capacity is 1–200 and sign-ups 1–99.")}`);
  const { moved } = await import("@/lib/admin-data").then((m) => m.saveClassDefaults(me.id, cap, thr));
  revalidatePath("/admin/classes"); revalidatePath("/courses", "layout"); revalidatePath("/");
  redirect(`/admin/classes?ok=${encodeURIComponent(`Defaults saved: ${cap} places, ${thr} sign-ups to open. ${moved} class${moved === 1 ? "" : "es"} updated; classes with their own numbers kept them.`)}`);
}

export async function addClassAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const [yearId, levelId, subjectId] = str(f, "course", 120).split("|");
  const status = ["hidden", "open", "waitlist"].includes(str(f, "status", 10)) ? str(f, "status", 10) : "hidden";
  const capacity = Math.max(1, Math.min(200, parseInt(str(f, "capacity", 3), 10) || (await import("@/lib/admin-data").then((m) => m.classDefaults())).capacity));
  if (!yearId || !levelId || !subjectId) redirect(`/admin/classes?err=${encodeURIComponent("Choose a course.")}`);
  const r = await addClass(me.id, { yearId, levelId, subjectId, capacity, status });
  revalidatePath("/admin/classes"); revalidatePath("/courses", "layout");
  redirect(`/admin/classes?${r.error ? "err=" + encodeURIComponent(r.error) : "ok=" + encodeURIComponent(`Class ${r.code} added. Add its lesson times and teacher under Timetable.`)}`);
}

// ---------- term dates ----------
const termBack = (year: string | null, k: string, m: string) => redirect(`/admin/term-dates?${year ? `year=${year}&` : ""}${k}=${encodeURIComponent(m)}`);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export async function addYearAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const d = { label: str(f, "label", 7), starts: str(f, "starts", 10), ends: str(f, "ends", 10), sales: str(f, "sales", 10) };
  if (!/^\d{4}\/\d{2}$/.test(d.label) || ![d.starts, d.ends, d.sales].every((x) => ISO.test(x)) || d.ends <= d.starts) return termBack(null, "err", "Give the year a name like 2027/28 and valid dates.");
  const r = await addYear(me.id, d);
  revalidatePath("/admin/term-dates");
  termBack(r.id ?? null, r.error ? "err" : "ok", r.error ?? "Year added. Now add its six terms.");
}
export async function saveTermsAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const year = str(f, "year", 40), rows = [1, 2, 3, 4, 5, 6].map((n) => ({ number: n, starts: str(f, `s_${n}`, 10), ends: str(f, `e_${n}`, 10), bills: str(f, `b_${n}`, 10) }));
  if (rows.some((r) => !ISO.test(r.starts) || !ISO.test(r.ends) || !ISO.test(r.bills) || r.ends < r.starts)) return termBack(year, "err", "Every term needs a first and last day (last after first) and a payment date.");
  if (rows.some((r, i) => i > 0 && r.starts <= rows[i - 1].ends)) return termBack(year, "err", "Each term must start after the previous one ends.");
  const r = await saveTerms(me.id, year, rows);
  if (!r.error) await ensureLessonDates().catch(() => 0);
  revalidatePath("/", "layout");
  termBack(year, r.error ? "err" : "ok", r.error ?? `Term dates saved and this year’s prices updated${r.moved ? ` (${r.moved} classes moved plan)` : ""}.`);
}
export async function addHolidayAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const year = str(f, "year", 40) || null, s1 = str(f, "starts", 10), e1 = str(f, "ends", 10);
  if (!ISO.test(s1) || !ISO.test(e1) || e1 < s1) return termBack(year, "err", "Check the holiday dates.");
  await addHoliday(me.id, str(f, "name", 80), s1, e1); await ensureLessonDates().catch(() => 0); revalidatePath("/admin/term-dates"); termBack(year, "ok", "Holiday added.");
}
export async function removeHolidayAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  await removeHoliday(me.id, str(f, "id", 40)); await ensureLessonDates().catch(() => 0); revalidatePath("/admin/term-dates"); termBack(str(f, "year", 40) || null, "ok", "Holiday removed.");
}

export async function saveStylesAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  let raw: unknown = null;
  try { raw = JSON.parse(String(f.get("styles") ?? "")); } catch { /* treated as empty */ }
  const kind = f.get("kind") === "dash" ? "dash" : "site";
  const who = String(f.get("who") ?? "admin");
  if (kind === "dash" && ["teacher", "parent", "student"].includes(who)) {   // 26 Nov: a dashboard's own styles
    const { saveDashStyles } = await import("@/lib/site-content");
    await saveDashStyles(me.id, f.get("reset") === "1" ? null : cleanStyles(raw, "dash"), who as "teacher" | "parent" | "student");
    revalidatePath("/", "layout");
    redirect(`/admin/styles?tab=dash&who=${who}&ok=${encodeURIComponent(f.get("reset") === "1" ? `The ${who} dashboard uses the admin styles again.` : `Saved. The ${who} dashboard uses the new styles now.`)}`);
  }
  await saveStyles(me.id, cleanStyles(raw, kind), kind);
  revalidatePath("/", "layout");
  redirect(`/admin/styles?${kind === "dash" ? "tab=dash&" : ""}ok=${encodeURIComponent(kind === "dash" ? "Saved. The dashboards use the new styles now." : "Saved. The website uses the new sizes now.")}`);
}

// ---- 'New to Home Ed?' hub ----
const hubBack = (msg: string, section?: string, err = false) =>
  redirect(`/admin/home-ed?${err ? "err" : "ok"}=${encodeURIComponent(msg)}${section ? `&s=${section}#s-${section}` : ""}`);
const hubDone = () => { revalidatePath("/home-ed"); revalidatePath("/admin/home-ed"); };

export async function saveHubSectionAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40), title = str(f, "title", 120);
  if (!title) hubBack("A section needs a heading.", id, true);
  await saveHubSection(me.id, id, { title, intro: String(f.get("intro") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 2000), sort: parseInt(str(f, "sort", 6), 10) || 0, published: f.get("published") === "on" });
  hubDone(); hubBack("Section saved.", id);
}
export async function addHubSectionAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const title = str(f, "title", 120); if (!title) hubBack("A section needs a heading.", undefined, true);
  const id = await addHubSection(me.id, title);
  hubDone(); hubBack("Section added. Now add its links.", id);
}
export async function deleteHubSectionAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  if (f.get("confirm") !== "on") hubBack("Tick the box to confirm.", undefined, true);
  await deleteHubSection(me.id, str(f, "id", 40));
  hubDone(); hubBack("Section deleted.");
}
export async function saveHubLinkAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40) || null, section = str(f, "section", 40);
  const kind = (["link", "video", "date"] as const).find((k) => k === str(f, "kind", 10)) ?? "link";
  const title = str(f, "title", 200), url = str(f, "url", 1000);
  if (!title) hubBack("A link needs a title.", section, true);
  if (url && !/^https:\/\/[^\s]+\.[^\s]+$/.test(url)) hubBack("Links must start with https://", section, true);
  if (!url && kind !== "date") hubBack("Add the web address, or choose the Date type.", section, true);
  await saveHubLink(me.id, id, section, { kind, title, url, grp: str(f, "grp", 80), description: String(f.get("description") ?? "").replace(/\s+/g, " ").trim().slice(0, 1000),
    sort: parseInt(str(f, "sort", 6), 10), published: f.get("published") === "on" });
  hubDone(); hubBack(id ? "Link saved." : "Link added.", section);
}
export async function deleteHubLinkAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  await deleteHubLink(me.id, str(f, "id", 40));
  hubDone(); hubBack("Link deleted.", str(f, "section", 40));
}

// ---- Logo and browser icon ----
export async function saveBrandAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const kr = str(f, "kind", 10), kind = kr === "icon" ? "icon" : kr === "logo_dark" ? "logo_dark" : "logo";
  const back = (k: "ok" | "err", m: string) => redirect(`/admin/website?${k}=${encodeURIComponent(m)}#brand`);
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) back("err", "Choose an image file first.");
  const fl = file as File;
  const max = kind === "icon" ? 512 * 1024 : 1024 * 1024;
  if (fl.size > max) back("err", `The ${kind === "icon" ? "icon must be under 512 KB" : "logo must be under 1 MB"}.`);
  const data = Buffer.from(await fl.arrayBuffer());
  const mime = sniff(data);
  if (!mime || !BRAND_TYPES.includes(mime)) back("err", "That file isn't a PNG, SVG, WebP or JPG image.");
  await saveBrandAsset(me.id, kind, { mime: mime!, data });
  revalidatePath("/", "layout");
  back("ok", kind === "logo" ? "New logo saved. It's on the website and admin now." : kind === "logo_dark" ? "Logo for light backgrounds saved. Social pictures use it with “Your uploaded logos”." : "New browser icon saved. Browsers can take a few minutes to show it.");
}
export async function resetBrandAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const kr = str(f, "kind", 10), kind = kr === "icon" ? "icon" : kr === "logo_dark" ? "logo_dark" : "logo";
  await saveBrandAsset(me.id, kind, null);
  revalidatePath("/", "layout");
  redirect(`/admin/website?ok=${encodeURIComponent(kind === "logo" ? "Back to the original logo." : kind === "logo_dark" ? "Logo for light backgrounds removed." : "Back to the original icon.")}#brand`);
}

// ---- Jobs ----
const jobsBack = (path: string, k: "ok" | "err", m: string) => redirect(`${path}?${k}=${encodeURIComponent(m)}`);
const jobsDone = () => { revalidatePath("/jobs", "layout"); revalidatePath("/admin/jobs", "layout"); };
export async function createJobAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const title = str(f, "title", 160); if (!title) jobsBack("/admin/jobs", "err", "Give the vacancy a title.");
  const id = await createJob(me.id, title);
  jobsDone(); jobsBack(`/admin/jobs/${id}`, "ok", "Vacancy added as a draft. Fill in the details, then set it to Open.");
}
export async function saveJobAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40), path = `/admin/jobs/${id}`;
  const title = str(f, "title", 160); if (!title) jobsBack(path, "err", "The vacancy needs a title.");
  const status = (["draft", "open", "closed"] as const).find((s) => s === str(f, "status", 10)) ?? "draft";
  const closes = str(f, "closes_on", 10);
  if (closes && !/^\d{4}-\d{2}-\d{2}$/.test(closes)) jobsBack(path, "err", "The closing date isn't a valid date.");
  const text = (k: string, max: number) => String(f.get(k) ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
  await saveJob(me.id, id, { title, status, closes_on: closes || null, subjects: str(f, "subjects", 200), location: str(f, "location", 120) || "Remote (online)",
    hours: str(f, "hours", 120), pay: str(f, "pay", 120), summary: text("summary", 400), description: text("description", 12000) });
  jobsDone(); jobsBack(path, "ok", status === "open" ? "Saved. The vacancy is on the website." : "Saved.");
}
export async function deleteJobAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  if (f.get("confirm") !== "on") jobsBack("/admin/jobs", "err", "Tick the box to confirm.");
  await deleteJob(me.id, str(f, "id", 40));
  jobsDone(); jobsBack("/admin/jobs", "ok", "Vacancy deleted.");
}
export async function saveApplicationAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const id = str(f, "id", 40), status = APP_STATUSES.find(([k]) => k === str(f, "status", 20))?.[0] ?? "new";
  await setApplication(me.id, id, status, String(f.get("notes") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 4000));
  jobsDone(); jobsBack(`/admin/jobs/application/${id}`, "ok", "Saved.");
}
export async function deleteApplicationAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const job = str(f, "job", 40);
  if (f.get("confirm") !== "on") jobsBack(`/admin/jobs/${job}`, "err", "Tick the box to confirm.");
  await deleteApplication(me.id, str(f, "id", 40));
  jobsDone(); jobsBack(`/admin/jobs/${job}`, "ok", "Application deleted.");
}
export async function saveAlertEmailAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const email = str(f, "email", 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) jobsBack("/admin/jobs", "err", "That email address doesn't look right.");
  await setAlertEmail(me.id, email);
  jobsBack("/admin/jobs", "ok", email ? `Alerts will go to ${email}.` : "Application alerts turned off.");
}

// ---------- the School and "Viewing as" switchers in the admin sidebar ----------
export async function setSchoolAction(f: FormData): Promise<void> {
  const me = await requireSignedIn();
  const slug = str(f, "school", 40);
  if (!(await schoolsFor(me.email)).some((x) => x.slug === slug)) redirect("/admin");
  const jar = await cookies();
  jar.delete({ name: VIEWAS_COOKIE, path: "/admin" });
  if (slug === siteSchool()) { jar.delete({ name: SCHOOL_COOKIE, path: "/admin" }); jar.delete({ name: SCHOOL_COOKIE + "_p", path: "/parent" }); jar.delete({ name: SCHOOL_COOKIE + "_s", path: "/student" }); }
  else jar.set(SCHOOL_COOKIE, slug, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin", maxAge: 30 * 86400 });
  // the demo school needs no separate sign-in: an admin of this school goes straight in
  if (slug !== siteSchool()) { const { enterDemo } = await import("@/lib/auth"); const { runAsSchool } = await import("@/lib/db"); await runAsSchool(slug, () => enterDemo(me)); }
  redirect("/admin"); // each school has its own staff accounts: sign in there if you aren't already
}
export async function setViewAsAction(f: FormData): Promise<void> {
  await requireStaff();
  const v = str(f, "as", 60), jar = await cookies();
  if (v === "p" || v === "s") redirect(`/admin/view-as?kind=${v}`);
  if (v.startsWith("t:") && /^t:[0-9a-f-]{36}$/.test(v)) {
    jar.set(VIEWAS_COOKIE, v, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin", maxAge: 8 * 3600 });
    redirect("/admin/teacher");
  }
  jar.delete({ name: VIEWAS_COOKIE, path: "/admin" });
  redirect("/admin");
}
export async function stopViewingAction(): Promise<void> {
  (await cookies()).delete({ name: VIEWAS_COOKIE, path: "/admin" });
  redirect("/admin");
}
export async function saveSchoolAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const name = str(f, "name", 80), legal = str(f, "legal", 120), hex = (k: string, d: string) => /^#[0-9a-f]{6}$/i.test(str(f, k, 7)) ? str(f, k, 7) : d;
  if (!name) redirect(`/admin/school?err=${encodeURIComponent("The school needs a name.")}`);
  await withSchool(async (q) => {
    await q(`update schools set name = $1, legal_name = nullif($2, ''), brand = brand || jsonb_build_object('primary', $3::text, 'accent', $4::text) where id = current_school()`, [name, legal, hex("primary", "#0f1747"), hex("accent", "#e3cd4b")]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, detail) values (current_school(), $1, 'update', 'school', $2)`, [me.id, JSON.stringify({ name })]);
  });
  revalidatePath("/admin", "layout"); redirect(`/admin/school?ok=${encodeURIComponent("Saved.")}`);
}

// ---------- the teacher's own area (also used by an admin viewing as that teacher; the audit records the admin) ----------
const tback = (path: string, ok?: string | null, err?: string | null) => redirect(path + (err ? `?err=${encodeURIComponent(err)}` : ok ? `?ok=${encodeURIComponent(ok)}` : ""));
export async function markOneTaughtAction(f: FormData): Promise<void> {
  const [me, real] = await Promise.all([requireViewer(), requireSignedIn()]);
  const err = await markOneTaught(me.id, str(f, "id", 40), real.id);
  tback("/admin/teacher/ones", "Marked as taught. It’s paid with your lessons.", err);
}
export async function addMyHoursAction(f: FormData): Promise<void> {
  const [me, real] = await Promise.all([requireViewer(), requireSignedIn()]);
  const err = await addMyHours(me.id, Number(str(f, "weekday", 2)), str(f, "from", 5), str(f, "to", 5), real.id);
  tback("/admin/teacher/ones", "1:1 hours updated.", err);
}
// 27 Nov (Alfonso): teachers suggest workshops (subject, overview, slides later); the office reviews them on Workshops
export async function saveIdeaAction(f: FormData): Promise<void> {
  const [me, real] = await Promise.all([requireViewer(), requireSignedIn()]);
  const id = str(f, "id", 40);
  const { saveIdea } = await import("@/lib/workshop-ideas");
  const dates = [1, 2, 3].map((n) => ({ d: str(f, `d${n}`, 10), t: str(f, `t${n}`, 5) })).filter((x) => x.d && x.t);
  const err = await saveIdea(me.id, /^[0-9a-f-]{36}$/.test(id) ? id : null, { title: str(f, "title", 120), subject: str(f, "subject", 80), overview: String(f.get("overview") ?? "").slice(0, 3000), slides: str(f, "slides", 500),
    level: str(f, "level", 40), minutes: Number(str(f, "minutes", 3)) || 60, dates }, real.id);
  tback("/admin/teacher/ones", id ? "Idea updated." : "Thank you! Your idea has gone to the office. You’ll see here what they think.", err);
}
/** 27 Nov: the teacher's idea form checks each suggested date as it's chosen. Returns a warning list per date. */
export async function checkIdeaDatesAction(level: string, minutes: number, dates: { d: string; t: string }[]): Promise<string[][]> {
  const me = await requireViewer();
  const { teacherIdOf, dateClashes, clashText } = await import("@/lib/workshop-ideas");
  const tid = await teacherIdOf(me.id);
  return Promise.all(dates.slice(0, 3).map(async (d) => (await dateClashes(tid, level || null, minutes, d)).map((c) => clashText(c))));
}
export async function deleteIdeaAction(f: FormData): Promise<void> {
  const me = await requireViewer();
  const { deleteIdea } = await import("@/lib/workshop-ideas");
  await deleteIdea(me.id, str(f, "id", 40));
  tback("/admin/teacher/ones", "Idea removed.");
}
export async function ideaStatusAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { setIdeaStatus } = await import("@/lib/workshop-ideas");
  const err = await setIdeaStatus(me.id, str(f, "id", 40), str(f, "status", 20), str(f, "note", 500));
  revalidatePath("/admin/workshops");
  redirect(`/admin/workshops?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Saved. The teacher sees this on their 1:1s & workshops page.")}#ideas`);
}
export async function removeMyHoursAction(f: FormData): Promise<void> {
  const [me, real] = await Promise.all([requireViewer(), requireSignedIn()]);
  await removeMyHours(me.id, str(f, "id", 40), real.id);
  tback("/admin/teacher/ones", "1:1 hours updated.");
}
export async function teacherPostAction(f: FormData): Promise<void> {
  const me = await requireViewer();
  const chat = str(f, "chat", 40), body = str(f, "body", 1000), th = threadFields(f);
  const T = await import("@/lib/test-mode"), paused = await T.betaOn();   // Beta (26 Nov)
  const err = me.viewing ? "While viewing as a teacher you can read their chats but not post as them." : paused ? T.BETA.chat : body ? await teacherPost(me.id, chat, body, th) : "Write a message first.";
  redirect(`/admin/teacher/chats?c=${chat}${th.parent ? `&t=${th.parent}` : ""}${err ? `&err=${encodeURIComponent(err)}` : ""}`);
}
export async function undoPointsAction(f: FormData): Promise<void> {
  const [me, real] = await Promise.all([requireViewer(), requireSignedIn()]);
  const err = await undoPoints(me.id, str(f, "id", 40), real.id);
  tback("/admin/points", "Points taken back.", err);
}

// ---------- attendance from Google Meet ----------
const attBack = (tab: string, ok?: string | null, err?: string | null) => redirect(`/admin/attendance?tab=${tab}` + (err ? `&err=${encodeURIComponent(err)}` : ok ? `&ok=${encodeURIComponent(ok)}` : ""));
export async function saveGoogleAppAction(f: FormData): Promise<void> {
  await requireStaff();
  const { saveApp, MeetError } = await import("@/lib/meet");
  let err: string | null = null;
  try { await saveApp(str(f, "client_id", 200), str(f, "client_secret", 200)); } catch (e) { err = e instanceof MeetError ? e.message : "Couldn’t save that."; }
  attBack("google", "Saved. Now press Connect Google.", err);
}
export async function disconnectGoogleAction(f: FormData): Promise<void> {
  await requireStaff();
  const { disconnect } = await import("@/lib/meet");
  await disconnect(str(f, "forget", 3) === "1");
  attBack("google", "Google disconnected. Attendance already taken is kept.");
}
export async function syncMeetAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { syncMeet, MeetError } = await import("@/lib/meet");
  const from = str(f, "from", 10);
  let ok: string | null = null, err: string | null = null;
  try {
    const r = await syncMeet(me.name, /^\d{4}-\d\d-\d\d$/.test(from) ? from : undefined);
    if (r.error) err = r.error; else ok = `Synced: Google reported ${r.fetched ?? 0} Meet join${r.fetched === 1 ? "" : "s"}, ${r.placed ?? 0} fitted a lesson, ${r.joins} new${r.unmatched ? `; ${r.unmatched} to check` : ""}.${(r.fetched ?? 0) > (r.placed ?? 0) ? " See “Meet calls not matched to a class” below." : ""}`;
  } catch (e) { err = e instanceof MeetError ? e.message : "Couldn’t sync with Google. Try again."; console.error("meet sync", e); }
  attBack(str(f, "tab", 20) || "students", ok, err);
}
export async function saveAlertAction(f: FormData): Promise<void> {
  await requireStaff();
  const { saveAlert } = await import("@/lib/meet");
  await saveAlert(f.get("on") === "on", Number(str(f, "pct", 3)));
  attBack(str(f, "tab", 20) || "students", "Weekly alert saved.");
}
export async function matchJoinAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { matchJoin } = await import("@/lib/meet");
  const sid = str(f, "student", 40);
  const err = await matchJoin(me.id, str(f, "id", 40), f.get("ignore") ? null : sid || null);
  attBack("joins", f.get("ignore") ? "Marked as not a student." : "Matched. Their attendance is updated.", err);
}

// ---------- families (the prototype's family drawer, as a page) ----------
export async function addCourseAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { addCourse } = await import("@/lib/families");
  const joined = /^\d{4}-\d{2}-\d{2}$/.test(str(f, "joined", 10)) ? str(f, "joined", 10) : null;
  const terms = new Set(f.getAll("paidterm").map((v) => Number(v))), paidTerms = [1, 2, 3, 4, 5, 6].map((n) => (terms.has(n) ? "1" : "0")).join("");
  const from = Math.min(6, Math.max(1, parseInt(str(f, "from", 2), 10) || 1));
  const err = await addCourse(me.id, str(f, "student", 40), str(f, "group", 40), joined, f.get("paid") === "1", str(f, "note", 200) || null, paidTerms, from);
  revalidatePath("/admin/payments"); revalidatePath("/admin/students");
  const nPaid = terms.size;
  famBack(str(f, "family", 40), f.get("paid") === "1" ? "Course added, with every term marked paid." : nPaid ? `Course added: ${nPaid === 1 ? "1 term" : nPaid + " terms"} marked paid, the rest as termly payments.` : "Course added, with its termly payments.", err);
}
/** 24 Dec (Alfonso): Dashboard › Needs attention: the morning email on or off for me; "test" sends it now. */
export async function attentionDigestAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { setDigest, sendDigests } = await import("@/lib/attention");
  const op = str(f, "op", 10);
  if (op === "on" || op === "off") await setDigest(me.id, op === "on");
  if (op === "on") await sendDigests().catch(() => null);   // the first one straight away, so you see what it looks like
  revalidatePath("/admin");
}
/** 24 Dec (Alfonso): Families › Needs attention › To check: add an item, mark it resolved, ask the Assistant for help, reopen it. */
/** 24 Dec (Alfonso): Countdown to the move from TechSaga: resolve / reopen / ask for assistance, the office's own items, the date. */
export async function goLiveAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { changeGoLive, PHASES, ITEMS, DEFAULT_OPTS } = await import("@/lib/golive");
  const op = str(f, "op", 10), id = str(f, "id", 40), now = new Date().toISOString();
  if (!["done", "open", "help", "add", "del", "date", "answer"].includes(op)) return;
  await changeGoLive(me.id, op, (s) => {
    if (op === "answer") {
      // 25 Dec: an item's own answer (e.g. "Keep it at GoDaddy"): recorded, and resolves it unless the answer says otherwise
      const it = [...ITEMS, ...s.custom].find((x) => x.id === id), o = (it?.options ?? DEFAULT_OPTS).find((x) => x.v === str(f, "v", 30));
      if (!it || !o) return s;
      const answers = { ...s.answers, [id]: { v: o.v, label: o.label, at: now, by: me.name } };
      let { done, help } = s; let date = s.date;
      if (o.date) { const d = str(f, "date", 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return s; date = d; answers[id] = { ...answers[id], label: `${o.label}: ${d}` }; }
      if (o.help) help = { ...help, [id]: now };
      if (o.done !== false) { done = { ...done, [id]: { at: now, by: me.name } }; const { [id]: _h, ...rest } = help; void _h; help = rest; }
      else { const { [id]: _d, ...rest } = done; void _d; done = rest; }
      for (const k of o.skip ?? []) if (!done[k]) { done = { ...done, [k]: { at: now, by: me.name, via: id } }; answers[k] = { v: "na", label: `Not needed (${o.label})`, at: now, by: me.name, via: id }; }
      return { ...s, date, done, help, answers };
    }
    if (op === "date") { const d = str(f, "date", 10); return /^\d{4}-\d{2}-\d{2}$/.test(d) ? { ...s, date: d } : s; }
    if (op === "add") {
      const title = str(f, "title", 200), phase = str(f, "phase", 20);
      if (!title) return s;
      return { ...s, custom: [...s.custom, { id: `c-${globalThis.crypto.randomUUID().slice(0, 8)}`, phase: PHASES.some((p) => p.id === phase) ? phase : "data", title, detail: str(f, "detail", 1500), who: "Alfonso" as const, custom: true }].slice(-60) };
    }
    if (op === "del") { const { [id]: _d, ...done } = s.done; const { [id]: _h, ...help } = s.help; const { [id]: _a, ...answers } = s.answers; void _d; void _h; void _a; return { ...s, done, help, answers, custom: s.custom.filter((c) => c.id !== id) }; }
    if (op === "done") { const { [id]: _h, ...help } = s.help; void _h; return { ...s, help, done: { ...s.done, [id]: { at: now, by: me.name } } }; }
    if (op === "help") return { ...s, help: { ...s.help, [id]: now } };
    // open: also reopens anything this item's answer marked not needed
    const linked = Object.keys(s.answers).filter((k) => s.answers[k].via === id);
    const done = Object.fromEntries(Object.entries(s.done).filter(([k]) => k !== id && !linked.includes(k)));
    const answers = Object.fromEntries(Object.entries(s.answers).filter(([k]) => k !== id && !linked.includes(k)));
    const { [id]: _h, ...help } = s.help; void _h; return { ...s, done, help, answers };
  });
  revalidatePath("/admin/go-live"); revalidatePath("/admin");
  if (f.get("stay") !== "1") redirect("/admin/go-live");
}
export async function familyTodoAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { changeTodos } = await import("@/lib/family-todos");
  const op = str(f, "op", 10), id = str(f, "id", 40), now = new Date().toISOString();
  if (!["add", "done", "help", "open", "del", "famdone", "famhelp"].includes(op)) return;
  // a family row in Needs attention: resolved (hidden from the list until its state changes) or assistance asked
  const fid = str(f, "fid", 40), fstate = str(f, "fstate", 20);
  if ((op === "famdone" || op === "famhelp") && (!/^[0-9a-f-]{36}$/.test(fid) || !["failed", "overdue", "unscheduled", "check"].includes(fstate))) return;
  await changeTodos(me.id, op, (L) => {
    if (op === "famdone" || op === "famhelp") {
      const key = `fam:${fid}:${fstate}`, rest = L.filter((x) => x.id !== key);
      return [...rest, { id: key, title: `${str(f, "name", 120)}: ${str(f, "label", 120)}`, detail: "", family: fid, status: op === "famdone" ? "done" as const : "help" as const, at: now, by: me.name,
        ...(op === "famdone" ? { doneAt: now, doneBy: me.name } : { helpAt: now }) }];
    }
    if (op === "add") {
      const title = str(f, "title", 200), fam = str(f, "family", 40);
      return title ? [...L, { id: globalThis.crypto.randomUUID(), title, detail: str(f, "detail", 1500), family: /^[0-9a-f-]{36}$/.test(fam) ? fam : null, status: "open" as const, at: now, by: me.name }] : L;
    }
    if (op === "del") return L.filter((x) => x.id !== id);
    return L.map((x) => x.id !== id ? x : op === "done" ? { ...x, status: "done" as const, doneAt: now, doneBy: me.name }
      : op === "help" ? { ...x, status: "help" as const, helpAt: now } : { ...x, status: "open" as const, doneAt: undefined, doneBy: undefined });
  });
  revalidatePath("/admin/families", "layout");
  if (f.get("stay") === "1") return;
  const back = str(f, "back", 80);
  redirect(/^\/admin\/families(\/[0-9a-f-]{36})?$/.test(back) ? back : "/admin/families?show=attention");
}
/** 24 Dec (Alfonso): a family's page › Re-price with the family discount. */
export async function repriceFamilyAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { repriceFamily } = await import("@/lib/payments");
  const fam = str(f, "family", 40), from = Math.min(6, Math.max(1, parseInt(str(f, "from", 2), 10) || 1));
  const r = await repriceFamily(me.id, fam, from, f.get("paid") === "1");
  revalidatePath("/admin/payments");
  famBack(fam, r.error ? null : r.changed ? `Re-priced ${r.changed} term${r.changed === 1 ? "" : "s"} with the family discount.` : "Nothing to change: the terms already have the family discount.", r.error);
}
export async function familyDetailsAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { updateFamilyDetails } = await import("@/lib/families");
  const fam = str(f, "family", 40);
  const kids = f.getAll("kid").map(String).filter((k) => /^[0-9a-f-]{36}$/.test(k)).slice(0, 12)
    .map((k) => ({ id: k, first: str(f, `kf_${k}`, 60), last: str(f, `kl_${k}`, 60), email: str(f, `ke_${k}`, 120) || null }));
  const err = await updateFamilyDetails(me.id, fam, { pFirst: str(f, "pfirst", 60), pLast: str(f, "plast", 60), email: str(f, "email", 120), phone: str(f, "phone", 30) || null, kids });
  revalidatePath("/admin/families");
  famBack(fam, "Details saved.", err);
}
export async function setAgreedPriceAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { setAgreedPrice } = await import("@/lib/payments");
  const pounds = Number(str(f, "price", 12).replace(/[£,\s]/g, ""));
  const r = await setAgreedPrice(me.id, str(f, "id", 40), Math.round(pounds * 100));
  revalidatePath("/admin/payments");
  famBack(str(f, "family", 40), r.error ? null : `Course price saved${r.changed ? `; ${r.changed} term${r.changed === 1 ? "" : "s"} re-priced` : ""}.`, r.error);
}
/** 24 Dec (Alfonso): Families › Add a family (booked outside this site): then its page, to add the courses. */
export async function addFamilyAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { addFamily } = await import("@/lib/families");
  const r = await addFamily(me.id, { pFirst: str(f, "pfirst", 60), pLast: str(f, "plast", 60), email: str(f, "email", 120), phone: str(f, "phone", 30) || null,
    cFirst: str(f, "cfirst", 60), cLast: str(f, "clast", 60), cEmail: str(f, "cemail", 120) || null });
  revalidatePath("/admin/families");
  if (!r.id) redirect(`/admin/families?err=${encodeURIComponent(r.error ?? "Couldn’t add the family.")}`);
  famBack(r.id!, "Family added. Now add the child’s courses with “Add a course”.");
}
export async function setInstalmentAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const to = str(f, "to", 10);
  const { setInstalment } = await import("@/lib/payments");
  const err = ["paid", "waived", "scheduled"].includes(to) ? await setInstalment(me.id, str(f, "id", 40), to as "paid" | "waived" | "scheduled") : "Choose what to do.";
  revalidatePath("/admin/payments");
  famBack(str(f, "family", 40), to === "paid" ? "Marked paid for this course." : to === "waived" ? "This course’s term won’t be charged." : "This course’s term is due again.", err);
}
export async function setJoinedAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { setJoined } = await import("@/lib/payments");
  const err = await setJoined(me.id, str(f, "id", 40), str(f, "on", 10));
  famBack(str(f, "family", 40), "Join date changed.", err);
}
export async function waiveNoticeAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { waiveNotice } = await import("@/lib/families");
  const err = await waiveNotice(me.id, str(f, "id", 40));
  revalidatePath("/admin/payments");
  famBack(str(f, "family", 40), "Ended now and the rest of the notice waived: no more payments.", err);
}
const famBack = (id: string, ok?: string | null, err?: string | null) => redirect(`/admin/families/${id}` + (err ? `?err=${encodeURIComponent(err)}` : ok ? `?ok=${encodeURIComponent(ok)}` : ""));
export async function cancelCourseAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { cancelCourse } = await import("@/lib/families");
  const waive = f.get("waive") === "1";
  const err = await cancelCourse(me.id, str(f, "id", 40), waive, str(f, "reason", 200) || null);
  revalidatePath("/admin/payments");
  famBack(str(f, "family", 40), waive ? "Cancelled and notice waived: no more payments." : "Cancelled. Notice given: lessons and payments run to the end of the notice period.", err);
}
export async function swapCourseAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { swapCourse } = await import("@/lib/families");
  const start = str(f, "start", 8) === "next" ? "next" : "current";
  const err = await swapCourse(me.id, str(f, "id", 40), str(f, "to", 40), start);
  revalidatePath("/admin/payments");
  // 8 Dec: from a student's page, back to that page
  const back = str(f, "back", 80);
  if (/^\/admin\/students\/[0-9a-f-]{36}$/.test(back)) { const ok = start === "next" ? "Swap booked: the new class starts next term." : "Swapped: the child moves now."; redirect(back + (err ? `?err=${encodeURIComponent(err)}` : `?ok=${encodeURIComponent(ok)}`)); }
  famBack(str(f, "family", 40), start === "next" ? "Swap booked: the new class starts next term." : "Swapped: the child moves now. The new course is charged for its lessons from the start of this term, less what was already paid for this term.", err);
}
export async function familyTermAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const to = str(f, "to"), n = parseInt(str(f, "term", 2), 10), fam = str(f, "parent", 40);
  if (["paid", "waived", "scheduled"].includes(to) && n >= 1 && n <= 6) await setFamilyTerm(me.id, fam, n, to as "paid" | "waived" | "scheduled");
  revalidatePath("/admin/payments");
  famBack(fam, `Term ${n} updated.`);
}
export async function saveStudentSendAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { saveStudentSend } = await import("@/lib/families");
  const { NEEDS } = await import("@/lib/send");
  const has = str(f, "has", 10), fam = str(f, "family", 40);
  const err = await saveStudentSend(me.id, str(f, "student", 40), { has: has === "yes" || has === "discuss" ? has : "no",
    needs: f.getAll("needs").map(String).filter((n) => NEEDS.includes(n)), details: str(f, "details", 2000), adjustments: str(f, "adjustments", 2000),
    share: f.get("share") === "1", ehcp: f.get("ehcp") === "1" });
  famBack(fam, err ? null : "SEND details saved.", err);
}
export async function familyCheckAction(f: FormData): Promise<void> {
  await setCheckAction(f);
  famBack(str(f, "family", 40), "Marked as checked.");
}
export async function stopContactAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { stopContact } = await import("@/lib/families");
  await stopContact(me.id, str(f, "id", 40));
  redirect("/admin/families?ok=" + encodeURIComponent("Sharing stopped."));
}
export async function tasterFollowUpAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { tasterFollowUp } = await import("@/lib/ops");
  const err = await tasterFollowUp(me.id, str(f, "id", 40));
  redirect(`/admin/tasters?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Follow-up email sent.")}`);
}
export async function remindInviteAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { remindInvite } = await import("@/lib/admin-data");
  const err = await remindInvite(me.id, str(f, "id", 40));
  redirect(`/admin/classes?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Reminder sent to the student and parent.")}`);
}
export async function runInvitesAction(): Promise<void> {
  const me = await requireStaff();
  const { runInvites } = await import("@/lib/classroom-invites");
  const r = await runInvites(me.name);
  const ok = `Classroom: ${r.invited ?? 0} invitation${r.invited === 1 ? "" : "s"} sent, ${r.removed ?? 0} taken out.${r.problems?.length ? ` ${r.problems.length} couldn’t be done (see below).` : ""}`;
  redirect(`/admin/classes?${r.error ? "err=" + encodeURIComponent(r.error) : "ok=" + encodeURIComponent(ok)}`);
}
export async function saveInviteCfgAction(f: FormData): Promise<void> {
  await requireStaff();
  const { saveInviteCfg } = await import("@/lib/classroom-invites");
  const auto = f.get("auto") === "on";
  await saveInviteCfg(auto);
  redirect(`/admin/classes?ok=${encodeURIComponent(auto ? "Classroom invitations now go out automatically, about every hour." : "Automatic Classroom invitations are off. Use Send now when you’re ready.")}`);
}
export async function saveBandAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { saveBand } = await import("@/lib/reports");
  const err = await saveBand(me.id, Number(str(f, "score", 1)), Number(str(f, "min", 5)));
  const c = str(f, "cycle", 40);
  redirect(`/admin/reports${c ? `/${c}` : ""}?tab=key&${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Grading key saved.")}`);
}
export async function remindTeachersAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { remindTeachers } = await import("@/lib/reports");
  const c = str(f, "cycle", 40), r = await remindTeachers(me.id, c);
  redirect(`/admin/reports/${c}?tab=classes&${r.sent ? "ok=" + encodeURIComponent(`Reminder sent to ${r.sent} teacher${r.sent === 1 ? "" : "s"}.`) : "err=" + encodeURIComponent(r.error ?? "Nobody has comments left to write.")}`);
}

// ---------- data protection ----------
const dpBack = (tab: string, ok?: string | null, err?: string | null) => redirect(`/admin/privacy?tab=${tab}` + (err ? `&err=${encodeURIComponent(err)}` : ok ? `&ok=${encodeURIComponent(ok)}` : ""));
export async function addPrivReqAction(f: FormData): Promise<void> {
  const me = await requireStaff(); const P = await import("@/lib/privacy");
  const fam = str(f, "family", 40);
  const err = await P.addRequest(me.id, /^[0-9a-f-]{36}$/.test(fam) ? fam : null, str(f, "email", 200), str(f, "kind", 20), str(f, "detail", 500) || null);
  dpBack("requests", "Request recorded. Reply within one month.", err);
}
export async function closePrivReqAction(f: FormData): Promise<void> {
  const me = await requireStaff(); const P = await import("@/lib/privacy");
  await P.closeRequest(me.id, str(f, "id", 40), str(f, "status", 10) === "refused" ? "refused" : "done", str(f, "outcome", 300) || null);
  dpBack("requests", "Request closed.");
}
export async function eraseFamilyAction(f: FormData): Promise<void> {
  const me = await requireStaff(); const P = await import("@/lib/privacy");
  if (str(f, "confirm", 10) !== "ERASE") dpBack("requests", null, "Type ERASE to confirm.");
  const err = await P.eraseFamily(me.id, str(f, "id", 40));
  dpBack("requests", "Family erased. Payment records are kept without names for six years.", err);
}
export async function runRetentionAction(): Promise<void> {
  const me = await requireStaff(); const P = await import("@/lib/privacy");
  const n = await P.runRetentionNow(me.id);
  dpBack("retention", n ? `Clean-up done: ${n} record${n === 1 ? "" : "s"} past their retention period removed.` : "Clean-up done: nothing past its retention period.");
}
export async function setRetentionAction(f: FormData): Promise<void> {
  const me = await requireStaff(); const P = await import("@/lib/privacy");
  await P.setRetention(me.id, str(f, "kind", 40), Number(str(f, "months", 4)));
  dpBack("retention", "Retention saved.");
}
export async function addBreachAction(f: FormData): Promise<void> {
  const me = await requireStaff(); const P = await import("@/lib/privacy");
  const risk = str(f, "risk", 12), n = parseInt(str(f, "people", 6), 10);
  const err = await P.addBreach(me.id, str(f, "what", 500), str(f, "data", 300), risk, Number.isFinite(n) ? n : null);
  dpBack("breaches", risk === "unlikely" ? "Recorded." : "Recorded. Report it to the ICO within 72 hours of finding it (ico.org.uk/report).", err);
}
export async function breachStepAction(f: FormData): Promise<void> {
  const me = await requireStaff(); const P = await import("@/lib/privacy");
  const s = str(f, "step", 8); if (s === "ico" || s === "told" || s === "closed") await P.breachStep(me.id, str(f, "id", 40), s);
  dpBack("breaches", "Updated.");
}
export async function addProcessorAction(f: FormData): Promise<void> {
  const me = await requireStaff(); const P = await import("@/lib/privacy");
  if (f.get("usual")) await P.addProcessor(me.id, "usual");
  else { const name = str(f, "name", 80); if (!name) dpBack("processors", null, "Give the supplier a name.");
    await P.addProcessor(me.id, { name, purpose: str(f, "purpose", 200), data: str(f, "data", 200), location: str(f, "location", 80), safeguard: str(f, "safeguard", 120) || null, dpa: /^\d{4}-\d\d-\d\d$/.test(str(f, "dpa", 10)) ? str(f, "dpa", 10) : null }); }
  dpBack("processors", "Supplier added.");
}
export async function setDpaAction(f: FormData): Promise<void> {
  const me = await requireStaff(); const P = await import("@/lib/privacy");
  const d = str(f, "on", 10); await P.setDpa(me.id, str(f, "id", 40), /^\d{4}-\d\d-\d\d$/.test(d) ? d : null);
  dpBack("processors", "Saved.");
}

// ---------- automations ----------
export async function sendAllTestsAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const email = str(f, "email", 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect(`/admin/automations?err=${encodeURIComponent("Enter the email address to send the tests to.")}#tests`);
  const { sendAllTests } = await import("@/lib/email-tests");
  const r = await sendAllTests({ name: me.name, email });
  if (r.error) redirect(`/admin/automations?err=${encodeURIComponent(r.error)}#tests`);
  redirect(`/admin/automations?${r.failed.length ? "err=" + encodeURIComponent(`${r.sent.length} sent to ${email}; these didn’t send: ${r.failed.join(", ")}.`) : "ok=" + encodeURIComponent(`${r.sent.length} test emails sent to ${email}.`)}#tests`);
}
export async function saveAutomationAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const A = await import("@/lib/automations");
  const key = str(f, "key", 40), m = str(f, "minutes", 6);
  const d = { enabled: f.get("enabled") === "on", subject: str(f, "subject", 200), body: String(f.get("body") ?? "").slice(0, 5000), minutes: m === "" ? null : Number(m), to_parent: f.get("to_parent") === "on", to_student: f.get("to_student") === "on", footer: f.getAll("foot").map(String) };
  if (f.get("test")) {
    const r = await A.testAutomation(key, { name: me.name, email: me.email }, d);
    redirect(`/admin/automations?open=${key}&${r.ok ? "ok=" + encodeURIComponent(`Test sent to ${me.email}.`) : "err=" + encodeURIComponent(r.error ?? "Couldn’t send the test.")}#${key}`);
  }
  const err = await A.saveAutomation(me.id, key, d);
  if (!err && d.enabled) await A.runAutomations(60).catch(() => null);
  redirect(`/admin/automations?${err ? `open=${key}&err=` + encodeURIComponent(err) : "ok=" + encodeURIComponent(d.enabled ? "Saved and switched on." : "Saved. It’s switched off.")}#${key}`);
}
/** 27 Nov: Automations → Review & approve: approve an email as it reads now, ask for changes (with a note), or undo. */
export async function approveAutomationAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const key = String(f.get("key") ?? ""), what = String(f.get("what") ?? ""), note = String(f.get("note") ?? "").trim().slice(0, 1000);
  const A = await import("@/lib/automations"), R = await import("@/lib/automation-review");
  const row = (await A.automations()).rows.find((r) => r.key === key);
  const back = (m: string) => redirect(`/admin/automations/review?show=${encodeURIComponent(String(f.get("show") ?? "all"))}&ok=${encodeURIComponent(m)}#${key}`);
  if (!row) return back("That email wasn’t found.");
  const hash = R.wordingHash(row);
  if (what === "approve") await R.setApproval(key, { status: "approved", hash, by: me.name, at: new Date().toISOString() }, me.id);
  else if (what === "changes") { if (!note) return back("Write what needs changing, then press Ask for changes."); await R.setApproval(key, { status: "changes", hash, by: me.name, at: new Date().toISOString(), note }, me.id); }
  else await R.setApproval(key, null, me.id);
  revalidatePath("/admin/automations");
  back(what === "approve" ? `Approved: ${row.name}.` : what === "changes" ? `Changes asked for: ${row.name}.` : `Approval removed: ${row.name}.`);
}
export async function runAutomationsAction(): Promise<void> {
  await requireStaff();
  const A = await import("@/lib/automations");
  const r = await A.runAutomations(300);
  redirect(`/admin/automations?ok=${encodeURIComponent(r.sent ? `${r.sent} email${r.sent === 1 ? "" : "s"} sent or booked.` : "Nothing due right now.")}`);
}

export async function viewAsFamilyAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const kind = str(f, "kind", 1) === "s" ? "s" : "p", id = str(f, "id", 40);
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/admin/view-as?kind=" + kind);
  const { viewAsFamily } = await import("@/lib/family-auth");
  await viewAsFamily(me.id, kind, id);
  await withSchool((q) => q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, 'view_as', $2, $3)`, [me.id, kind === "p" ? "parent" : "student", id]));
  redirect(kind === "p" ? "/parent" : "/student");
}
export async function assignMeetCodeAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { assignCode } = await import("@/lib/meet");
  const err = await assignCode(me.id, str(f, "code", 12), str(f, "group", 40));
  attBack("google", "Linked. Press Re-read with the first day of term to place this class’s joins.", err);
}
export async function timesFromMeetAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { timesFromMeet } = await import("@/lib/meet");
  const codes = f.getAll("code").map(String).filter((c) => /^[a-z]{10}$/.test(c));
  const r = await timesFromMeet(me.id, codes);
  const ok = r.done.length ? `Timetable set from Google Meet: ${r.done.join(" · ")}. Now press Re-read.` : null;
  attBack("google", ok, r.problems.length ? r.problems.join(" · ") : ok ? null : "Nothing to change.");
}
export async function matchPersonAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { matchPerson } = await import("@/lib/meet");
  const ignore = !!f.get("ignore");
  const err = await matchPerson(me.id, str(f, "key", 300), ignore ? null : str(f, "student", 40) || null);
  attBack("joins", ignore ? "Marked as not a student." : "Matched. Every lesson they joined is updated, and their email is remembered.", err);
}
export async function notALessonAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { notALesson } = await import("@/lib/meet");
  await notALesson(me.id, str(f, "code", 12));
  attBack("google", "Hidden. Calls on that Meet code are ignored from now on.");
}
// ---------- Google Classroom and the school inbox ----------
export async function syncClassroomAction(): Promise<void> {
  const me = await requireStaff();
  const { syncClassroom } = await import("@/lib/classroom");
  const r = await syncClassroom(me.name);
  attBack("google", r.error ? null : `Classroom read: ${r.classes ?? 0} class${r.classes === 1 ? "" : "es"}, ${r.work ?? 0} pieces of work, ${r.submissions ?? 0} hand-ins${r.joined ? `, ${r.joined} invitation${r.joined === 1 ? "" : "s"} now accepted` : ""}.${r.problems?.length ? ` ${r.problems.length} class${r.problems.length === 1 ? "" : "es"} couldn’t be read (see below).` : ""}`, r.error ?? null);
}
/** "Read Classroom now" on the Students page and the dashboard's Students module (5 Nov): back to where it was pressed. */
export async function readClassroomAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const back = /^\/admin(\/[a-z0-9-]+)*$/.test(str(f, "back", 80)) ? str(f, "back", 80) : "/admin/students";
  const { syncClassroom } = await import("@/lib/classroom");
  const r = await syncClassroom(me.name);
  revalidatePath(back);
  redirect(`${back}?${r.error ? "err=" + encodeURIComponent(`Classroom couldn’t be read: ${r.error}`) : "ok=" + encodeURIComponent(`Classroom read: ${r.work ?? 0} pieces of work, ${r.submissions ?? 0} hand-ins.`)}`);
}
/** Students → "Classroom accounts to match" (26 Nov): take an account off the list (someone not at the school, e.g. a sibling
 *  or a pupil who has left); "Bring them back" (all=1) clears the list of removed accounts. */
export async function removeClassroomAccountAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const user = str(f, "user", 60), all = f.get("all") === "1";
  if (!all && !/^[\w-]{1,80}$/.test(user)) redirect("/admin/students");
  await withSchool(async (q) => {
    const cur = ((await q<{ value: { ids?: string[] } }>(`select value from meet_kv where key = 'classroom_removed'`))[0]?.value?.ids ?? []);
    const ids = all ? [] : [...new Set([...cur, user])].slice(-500);
    await q(`insert into meet_kv (school_id, key, value) values (current_school(), 'classroom_removed', $1) on conflict (school_id, key) do update set value = excluded.value, updated_at = now()`, [JSON.stringify({ ids })]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, detail) values (current_school(), $1, 'classroom_account_removed', 'classroom', $2)`, [me.id, JSON.stringify({ user: all ? null : user, all, name: str(f, "name", 200) || null })]);
  });
  revalidatePath("/admin/students");
  redirect(`/admin/students?ok=${encodeURIComponent(all ? "Removed accounts are back on the list." : "Removed from the list. Their work isn’t counted for anyone.")}`);
}
/** Students → "Classroom accounts to match" (5 Nov): this Classroom account is this student; then Classroom is read again. */
export async function linkClassroomAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { linkClassroomUser, syncClassroom } = await import("@/lib/classroom");
  const err = await linkClassroomUser(me.id, str(f, "user", 60), str(f, "student", 40), str(f, "name", 200) || null, str(f, "email", 200) || null);
  if (err) redirect(`/admin/students?err=${encodeURIComponent(err)}`);
  const r = await syncClassroom(me.name);
  revalidatePath("/admin/students");
  redirect(`/admin/students?${r.error ? "err=" + encodeURIComponent(`Matched, but Classroom couldn’t be read: ${r.error}`) : "ok=" + encodeURIComponent(`Matched, and Classroom read again: ${r.submissions ?? 0} hand-ins.`)}`);
}
const setBack = (ok?: string | null, err?: string | null) => redirect(`/admin/email-settings` + (err ? `?err=${encodeURIComponent(err)}` : ok ? `?ok=${encodeURIComponent(ok)}` : ""));
const mailBack = (ok?: string | null, err?: string | null, show?: string) => redirect(`/admin/email?tab=inbox${show === "all" ? "&show=all" : ""}` + (err ? `&err=${encodeURIComponent(err)}` : ok ? `&ok=${encodeURIComponent(ok)}` : ""));
export async function syncInboxAction(): Promise<void> {
  await requireStaff();
  const { syncInbox } = await import("@/lib/inbox");
  const r = await syncInbox();
  mailBack(r.error ? null : `Inbox read: ${r.added ?? 0} new email${r.added === 1 ? "" : "s"}.`, r.error ?? null);
}
export async function markInboxAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { markInbox } = await import("@/lib/inbox");
  const all = f.get("all") === "1", id = str(f, "id", 40);
  await markInbox(me.id, all ? "all" : [id], f.get("read") !== "0");
  mailBack(null, null, str(f, "show", 5));
}
export async function disconnectInboxAction(f?: FormData): Promise<void> {
  const me = await requireStaff();
  if (me.role !== "school_admin") setBack(null, "Only a school admin can disconnect the inbox.");
  const { disconnectInbox } = await import("@/lib/inbox");
  const box = f ? String(f.get("mailbox") ?? "").slice(0, 200) : "";
  await disconnectInbox(box || undefined);
  setBack(`${box || "The school inbox"} is disconnected. Emails already shown here stay until they’re a year old.`);
}
export async function inboxEveryoneAction(f: FormData): Promise<void> {
  const me = await requireStaff(); if (me.role !== "school_admin") setBack(null, "Only a school admin can change this.");
  const { setInboxEveryone, syncInbox } = await import("@/lib/inbox");
  const on = f.get("on") === "1"; await setInboxEveryone(on);
  if (on) await syncInbox().catch(() => null);
  setBack(on ? "Emails from everyone now show in the inbox (checked just now)." : "Only emails from families, enquiries, the waiting list, tasters and teachers show now.");
}
export async function inboxEveryAction(f: FormData): Promise<void> {
  await requireStaff();
  const { setInboxEvery } = await import("@/lib/inbox");
  await setInboxEvery(Number(f.get("every")));
  setBack("Saved.");
}
export async function replyFromAction(f: FormData): Promise<void> {
  await requireStaff();
  const { setReplyFrom } = await import("@/lib/inbox");
  await setReplyFrom(String(f.get("from") ?? "").trim().slice(0, 200));
  setBack("Saved. Reply buttons now open Gmail as that address.");
}
export async function signatureAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { saveSignature } = await import("@/lib/inbox");
  await saveSignature(me.id, { title: String(f.get("title") ?? ""), email: String(f.get("email") ?? ""), web: String(f.get("web") ?? "") });
  setBack("Your signature is saved. It goes under every reply you send from here.");
}
// ---------- Post designs: Canva connection and the picture library ----------
const dsBack = (ok?: string | null, err?: string | null) => redirect(`/admin/social?view=pictures` + (err ? `&err=${encodeURIComponent(err)}` : ok ? `&ok=${encodeURIComponent(ok)}` : ""));
async function dsAdmin() { const me = await requireStaff(); if (me.role !== "school_admin") dsBack(null, "Only a school admin can change this."); return me; }
export async function canvaAppAction(f: FormData): Promise<void> {
  await dsAdmin(); const D = await import("@/lib/designs");
  let err: string | null = null;
  try { await D.canvaSaveApp(str(f, "client_id", 100), str(f, "client_secret", 300)); } catch (e) { err = e instanceof D.DesignError ? e.message : "Couldn’t save that."; }
  dsBack(err ? null : "Saved. Now press Connect Canva.", err);
}
export async function canvaFolderAction(f: FormData): Promise<void> {
  await dsAdmin(); const D = await import("@/lib/designs");
  let err: string | null = null;
  try { await D.canvaFolder(str(f, "folder", 300)); } catch (e) { err = e instanceof D.DesignError ? e.message : "Couldn’t save that."; }
  dsBack(err ? null : "Folder saved. “From Canva” now opens that folder.", err);
}
export async function canvaDisconnectAction(f: FormData): Promise<void> {
  await dsAdmin(); const D = await import("@/lib/designs");
  await D.canvaDisconnect(f.get("forget") === "1"); dsBack("Canva is disconnected. Pictures already brought in stay in the library.");
}
export async function deleteDesignAssetAction(f: FormData): Promise<void> {
  await dsAdmin(); const D = await import("@/lib/designs");
  await D.deleteAsset(str(f, "id", 40)); dsBack("Picture removed from the library.");
}
// ---------- Recordings (the Meet recordings tracker) ----------
const recBack = (tab: string, ok?: string | null, err?: string | null, extra = "") => redirect(`/admin/recordings?tab=${tab}${extra}` + (err ? `&err=${encodeURIComponent(err)}` : ok ? `&ok=${encodeURIComponent(ok)}` : ""));
async function recAdmin(tab: string) { const me = await requireStaff(); if (me.role !== "school_admin") recBack(tab, null, "Only a school admin can do that."); return me; }
export async function runRecordingsAction(): Promise<void> {
  const me = await recAdmin("week"); const R = await import("@/lib/recordings");
  const r = await R.runRecordings(me.name);
  const { recCfg } = R; const live = (await recCfg()).mode === "live";
  if (!live) recBack("week", r.error ? null : `Read Drive and Classroom: ${r.filed} new recording${r.filed === 1 ? "" : "s"} found. Watch only: nothing was changed.`, r.error ?? null);
  recBack("week", r.error ? null : `Done: ${r.filed} recording${r.filed === 1 ? "" : "s"} filed, ${r.flagged} flagged as too short, ${r.posted} posted to Classroom, ${r.cards} title card${r.cards === 1 ? "" : "s"} started.${r.problems?.length ? ` ${r.problems.length} problem${r.problems.length === 1 ? "" : "s"}: see Needs a look.` : ""}`, r.error ?? null);
}
export async function recCfgAction(f: FormData): Promise<void> {
  await recAdmin("settings"); const R = await import("@/lib/recordings");
  const id = (k: string) => { const v = str(f, k, 300).replace(/^.*\/folders\//, "").replace(/[?#].*$/, ""); return /^[\w-]{10,80}$/.test(v) ? v : undefined; };
  const url = str(f, "cardUrl", 300), secret = str(f, "cardSecret", 300);
  if (url && !/^https:\/\/[\w.-]+(:\d+)?(\/[\w./-]*)?$/.test(url)) recBack("settings", null, "The title-card service URL should start with https://.");
  await R.saveRecCfg({ meetFolder: id("meetFolder"), transcriptsFolder: id("transcriptsFolder"), flaggedFolder: id("flaggedFolder"), oneToOneFolder: id("oneToOneFolder"),
    ...(url ? { cardUrl: url } : {}), ...(secret ? { cardSecret: secret } : {}), autoCards: f.get("autoCards") === "1",
    mode: f.get("mode") === "live" ? "live" : "watch",
    minBytes: Math.max(256 * 1024, Math.round(Number(str(f, "minMb", 6) || 5) * 1024 * 1024)) });
  recBack("settings", "Settings saved.");
}
// Year-end clear-out of lesson chat records and transcripts (1 Nov)
export async function yearClearAction(f: FormData): Promise<void> {
  const me = await recAdmin("privacy"); const R = await import("@/lib/retention");
  const what = str(f, "do", 10);
  if (what === "on" || what === "off") { await R.setClearOn(what === "on", me.email); recBack("privacy", what === "on" ? "Switched on. It runs once a day and only acts once an academic year has ended." : "Switched off."); }
  if (what === "check") recBack("privacy", null, null, "&check=1");
  if (what === "now") { const r = await R.runClear(me.email, true); recBack("privacy", r.problems.length ? null : r.moved ? `Moved ${r.moved} file${r.moved === 1 ? "" : "s"} to the bin. Each is listed below.` : "Nothing to clear.", r.problems.length ? `${r.moved} moved; ${r.problems.length} couldn’t be: ${r.problems[0]}` : null); }
  recBack("privacy");
}
export async function recLessonAction(f: FormData): Promise<void> {
  await recAdmin("settings"); const R = await import("@/lib/recordings");
  const err = await R.saveLesson({ id: str(f, "id", 40) || undefined, kind: str(f, "kind", 6), meet_code: str(f, "meet_code", 80), name: str(f, "name", 120), course_id: str(f, "course_id", 30),
    folder_id: str(f, "folder_id", 300), per_week: str(f, "per_week", 2), year_suffix: str(f, "year_suffix", 3), active: f.get("active") !== "0" });
  recBack("settings", err ? null : "Saved.", err);
}
export async function editCardAction(f: FormData): Promise<void> {
  await recAdmin("cards"); const R = await import("@/lib/recordings");
  await R.editCard(str(f, "id", 40), str(f, "title", 160), str(f, "teacher", 80));
  recBack("cards", "Updated. Check the new preview.");
}
export async function approveCardsAction(f: FormData): Promise<void> {
  await recAdmin("cards"); const R = await import("@/lib/recordings");
  await R.approveCards(f.getAll("id").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x)));
  recBack("cards", "Approved. The cards are added on the next run (or press Run now).");
}
export async function postAnywayAction(f: FormData): Promise<void> {
  await recAdmin("look"); const R = await import("@/lib/recordings");
  const res = await R.postNow(str(f, "id", 40)); recBack("look", res.ok ? res.note : null, res.ok ? undefined : res.note);
}
export async function disconnectRecAction(): Promise<void> {
  await recAdmin("settings"); const R = await import("@/lib/recordings");
  await R.disconnectRec(); recBack("settings", "The recordings account is disconnected.");
}
export async function importRecordingsAction(): Promise<void> {
  await recAdmin("settings"); const R = await import("@/lib/recordings");
  const r = await R.importNow();
  recBack("week", r.error ? null : `Read the subject folders: ${r.added} earlier recording${r.added === 1 ? "" : "s"} added.`, r.error ?? null);
}

// ---------- Demo school ----------
export async function resetDemoAction(): Promise<void> {
  const me = await requireStaff();
  if (await activeSchool() !== siteSchool()) redirect("/admin");   // only from OH-SO ED's own school
  const { resetDemo } = await import("@/lib/demo");
  const err = await resetDemo(me);
  redirect("/admin?" + (err ? `err=${encodeURIComponent(err)}` : `ok=${encodeURIComponent("The demo school has been made again with fresh example data. Pick “Demo Academy” in the School switcher.")}`));
}

// ---------- OH-SO EdTech trial requests ----------
/** Settings → EdTech trials: move a self-serve trial's end date (OH-SO ED's own admins only). */
export async function trialEndAction(f: FormData): Promise<void> {
  const me = await requireStaff(); if (me.role !== "school_admin" || await activeSchool() !== siteSchool()) redirect("/admin");
  const { setTrialEnd } = await import("@/lib/edtech-account");
  const slug = str(f, "slug", 40), days = Number(str(f, "days", 3)) || 0;
  await setTrialEnd(slug, days);
  redirect("/admin/edtech?ok=" + encodeURIComponent(days ? `${slug} now ends in ${days} days.` : `${slug}’s trial has ended. Its dashboard now asks them to choose a plan.`));
}
export async function edtechTrialAction(f: FormData): Promise<void> {
  const me = await requireStaff(); if (me.role !== "school_admin") redirect("/admin/edtech");
  const { updateTrial } = await import("@/lib/edtech");
  await updateTrial(String(f.get("id") ?? "").slice(0, 40), String(f.get("status") ?? ""), String(f.get("note") ?? ""));
  redirect("/admin/edtech?ok=" + encodeURIComponent("Saved."));
}
// ---------- the dashboard greeting's quick links (5 Nov) ----------
export async function saveQuickLinksAction(hrefs: string[] | null): Promise<void> {
  const me = await requireStaff();
  const { linkOptions, saveMyLinks } = await import("@/lib/hero-links"), { schoolPlan, notInPlan } = await import("@/lib/plan");
  const { plan } = await schoolPlan();
  await saveMyLinks(me.id, Array.isArray(hrefs) ? hrefs.map(String) : null, await linkOptions((h) => !notInPlan(plan, h)));
  revalidatePath("/admin");
}
// ---------- customisable dashboard ----------
const DASH_MODULES: Record<string, string[]> = { "admin-home": ["hero", "countdown", "k-students", "k-places", "k-attendance", "k-collected", "k-next", "k-failed", "today", "attention", "collections", "bookings", "coming", "fullest", "tasters", "quick", "email", "messages", "marking", "students"] };   // every module adminModules() offers; one missing here is dropped when the layout is saved
export async function saveDashLayoutAction(page: string, layout: { id: string; size: string }[] | null): Promise<void> {
  const me = await requireStaff();
  const { PAGE_MODULES } = await import("@/lib/dash-pages");
  const known = DASH_MODULES[page] ?? PAGE_MODULES[page]; if (!known) return;
  const { saveLayout } = await import("@/lib/dashboard-layout");
  await saveLayout(me.id, page, layout as never, known);
  revalidatePath(page === "admin-home" ? "/admin" : `/admin/${page.slice(6).replace(/-board$/, "")}`);
}
// ---------- dashboard menus (Admin → Menus) ----------
export async function saveMenuAction(area: string, cfg: { groups: { title: string; items: string[] }[]; hidden: string[] } | null): Promise<{ ok: boolean; error?: string }> {
  await requireStaff();
  const { MENU_AREAS } = await import("@/lib/menus");
  if (!MENU_AREAS.some((a) => a.id === area)) return { ok: false, error: "Unknown menu." };
  if (cfg && (!Array.isArray(cfg.groups) || !cfg.groups.length)) return { ok: false, error: "Keep at least one group." };
  const { saveMenuConfig } = await import("@/lib/menu-config");
  await saveMenuConfig(area as never, cfg as never);
  revalidatePath("/", "layout");
  return { ok: true };
}
// ---------- live lessons: video tool and check-ins (School settings) ----------
export async function saveVideoAction(f: FormData): Promise<void> {
  await requireStaff();
  const { VIDEO_TOOLS } = await import("@/lib/video");
  const tool = String(f.get("tool") ?? "");
  if (!VIDEO_TOOLS.some((t) => t.id === tool)) redirect("/admin/school?err=" + encodeURIComponent("Choose a video tool."));
  const { saveVideoSettings } = await import("@/lib/checkins");
  await saveVideoSettings({ tool: tool as never, checkins: f.get("checkins") === "on" });
  redirect("/admin/school?ok=" + encodeURIComponent("Live lesson settings saved.") + "#live");
}
// ---------- Zoom (School settings → Live lessons) ----------
const zoomBack = (key: "ok" | "err", msg: string): never => redirect(`/admin/school?${key}=${encodeURIComponent(msg)}#zoom`);
export async function saveZoomAppAction(f: FormData): Promise<void> {
  await requireStaff();
  const { saveZoomApp, ZoomError } = await import("@/lib/zoom");
  try { await saveZoomApp(String(f.get("client_id") ?? ""), String(f.get("client_secret") ?? "")); }
  catch (e) { zoomBack("err", e instanceof ZoomError ? e.message : "Couldn’t save."); }
  zoomBack("ok", "Saved. Now press Connect Zoom.");
}
export async function zoomOptionsAction(f: FormData): Promise<void> {
  await requireStaff();
  const z = await import("@/lib/zoom");
  const what = String(f.get("what") ?? "");
  if (what === "disconnect") { await z.disconnectZoom(); zoomBack("ok", "Zoom is disconnected. Marks already taken stay."); }
  if (what === "recordings") { await z.setZoomRecordings(f.get("on") === "on"); zoomBack("ok", f.get("on") === "on" ? "New Zoom cloud recordings will be posted to each class’s Google Classroom." : "Zoom recordings won’t be posted."); }
  if (what === "sync") {
    const me = await requireStaff(); const r = await z.syncZoom(me.name, 14);
    zoomBack(r.error ? "err" : "ok", r.error ?? `Zoom synced: ${r.joins} new join${r.joins === 1 ? "" : "s"} in ${r.lessons} lesson${r.lessons === 1 ? "" : "s"}${r.posted ? `, ${r.posted} recordings posted` : ""}.`);
  }
}
// ---------- chat safety rules and alerts (Student chat) ----------
export async function saveChatSafetyAction(f: FormData): Promise<void> {
  await requireStaff();
  const { RULES, saveSafetyCfg } = await import("@/lib/chat-safety");
  const modes = Object.fromEntries(RULES.map((r) => { const m = String(f.get(`mode_${r.id}`) ?? "alert"); return [r.id, m === "off" || (m === "block" && r.canBlock) ? m : "alert"]; }));
  const email = String(f.get("email") ?? "").split(/[\s,;]+/).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)).slice(0, 5).join(", ");
  const rules = String(f.get("rules") ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 20).map((x) => x.slice(0, 200));
  if (!rules.length) redirect("/admin/student-chat?err=" + encodeURIComponent("Keep at least one chat rule for families.") + "#safety");
  await saveSafetyCfg({ modes: modes as never, email, rules });
  redirect("/admin/student-chat?ok=" + encodeURIComponent("Chat safety rules saved.") + "#safety");
}
export async function resolveChatFlagAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { resolveFlag } = await import("@/lib/chat-safety");
  await resolveFlag(me.id, String(f.get("id") ?? "").slice(0, 40), f.get("hide") === "1");
  revalidatePath("/admin");
  redirect("/admin/student-chat?ok=" + encodeURIComponent(f.get("hide") === "1" ? "Message hidden and alert closed." : "Alert closed."));
}
// ---------- Inbox: read the whole email and reply from the admin ----------
export async function markInboxReadAction(id: string, read: boolean): Promise<void> {
  const me = await requireStaff();
  const { markInbox } = await import("@/lib/inbox");
  await markInbox(me.id, [String(id).slice(0, 40)], !!read);
}
export async function inboxMessageAction(id: string) {
  await requireStaff();
  const { inboxMessage } = await import("@/lib/inbox");
  return inboxMessage(String(id).slice(0, 40));
}
export async function replyInboxAction(id: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const me = await requireStaff();
  const { replyInbox } = await import("@/lib/inbox");
  const err = await replyInbox({ id: me.id, name: me.name, email: me.email }, String(id).slice(0, 40), String(text).slice(0, 20000));
  if (!err) revalidatePath("/admin/email");
  return err ? { ok: false, error: err } : { ok: true };
}
// ---------- Email design (logo, colour, footer of every email) ----------
export async function saveEmailDesignAction(f: FormData): Promise<void> {
  await requireStaff();
  const { saveEmailDesign } = await import("@/lib/email");
  await saveEmailDesign({ logo: f.get("logo") === "on", color: String(f.get("color") ?? ""), footer: String(f.get("footer") ?? "").replace(/\r\n/g, "\n") });
  redirect("/admin/email?tab=design&ok=" + encodeURIComponent("Email design saved. Every email from now on uses it."));
}
// ---------- Register: read the latest Google Meet joins now ----------
export async function refreshJoinsAction(f: FormData): Promise<void> {
  const me = await requireSignedIn();
  const id = String(f.get("id") ?? "").slice(0, 40);
  const { syncMeet } = await import("@/lib/meet");
  const r = await syncMeet(me.name).catch(() => null);
  redirect(`/admin/register/${id}?` + (r && !("error" in r && r.error) ? "ok=" + encodeURIComponent("Checked Google Meet for new joins.") : "err=" + encodeURIComponent((r as { error?: string } | null)?.error ?? "Couldn’t reach Google Meet.")) + regBack(f));
}
// ---------- Stripe, read only (Payments → Stripe payments) ----------
const stBack = (key: "ok" | "err", msg: string): never => redirect(`/admin/payments/stripe?${key}=${encodeURIComponent(msg)}`);
async function stripeAdmin() { const me = await requireStaff(); if (me.role !== "school_admin") stBack("err", "Only a school admin can change this."); return me; }
export async function connectStripeAction(f: FormData): Promise<void> {
  const me = await stripeAdmin();
  const { connectStripe, syncStripe } = await import("@/lib/stripe-read");
  const err = await connectStripe(me.name, String(f.get("key") ?? ""), String(f.get("whsec") ?? ""));
  if (err) stBack("err", err);
  const r = String(f.get("key") ?? "").trim() ? await syncStripe() : null;
  stBack(r?.error ? "err" : "ok", r ? (r.error ?? `Connected (read only). Copied ${r.added} payment${r.added === 1 ? "" : "s"} from Stripe; check the matches below.`) : "Saved.");
}
export async function stripeOptionsAction(f: FormData): Promise<void> {
  await stripeAdmin();
  const s = await import("@/lib/stripe-read"), what = String(f.get("what") ?? "");
  if (what === "sync") { const r = await s.syncStripe(); stBack(r.error ? "err" : "ok", r.error ?? `Copied ${r.added} new payment${r.added === 1 ? "" : "s"} from Stripe.`); }
  if (what === "auto") { await s.setStripeAuto(f.get("on") === "on"); stBack("ok", "Saved."); }
  if (what === "disconnect") { await s.disconnectStripe(); stBack("ok", "Stripe disconnected. Payments already matched stay matched."); }
}
export async function confirmStripeAction(f: FormData): Promise<void> {
  const me = await stripeAdmin();
  const { confirmMatches } = await import("@/lib/stripe-read");
  const picks: { charge: string; terms: string[] }[] = [], ignore: string[] = [];
  for (const [k, v] of f.entries()) {
    if (k.startsWith("use_") && v === "on") { const id = k.slice(4), terms = String(f.get(`terms_${id}`) ?? "").split(",").filter(Boolean); if (terms.length) picks.push({ charge: id, terms }); }
    if (k.startsWith("ignore_") && v === "on") ignore.push(k.slice(7));
  }
  const r = await confirmMatches(me.name, picks.slice(0, 500), ignore.slice(0, 500));
  revalidatePath("/admin/families"); revalidatePath("/admin/payments");
  stBack("ok", `Recorded ${r.payments} payment${r.payments === 1 ? "" : "s"} against ${r.terms} course term${r.terms === 1 ? "" : "s"}${r.linked ? `; linked ${r.linked} to terms already recorded as paid` : ""}${ignore.length ? `; ${ignore.length} set aside` : ""}. Nothing was sent to Stripe or to families.`);
}
export async function undoStripeMatchAction(f: FormData): Promise<void> {
  const me = await stripeAdmin();
  const { undoMatch } = await import("@/lib/stripe-read");
  const ok = await undoMatch(String(f.get("id") ?? "").slice(0, 80), me.name);
  revalidatePath("/admin/families"); revalidatePath("/admin/payments");
  stBack(ok ? "ok" : "err", ok ? "Undone: that payment is back in the list to record, and the terms it marked paid are unpaid again." : "That payment wasn’t recorded.");
}

// ---------- Test mode (nothing goes to families, students or teachers) ----------
export async function setBetaAction(f: FormData): Promise<void> {
  const me = await requireStaff(); if (me.role !== "school_admin") redirect("/admin");
  const on = f.get("beta") === "1";
  const { setBeta } = await import("@/lib/test-mode");
  await setBeta(me.email, on);
  await withSchool((q) => q(`insert into audit_log (school_id, actor_user_id, action, entity, detail) values (current_school(), $1, 'beta_mode', 'setting', $2)`, [me.id, JSON.stringify({ on })]));
  revalidatePath("/admin/test-mode");
  redirect(`/admin/test-mode?ok=${encodeURIComponent(on ? "Beta is on: sign-in emails now go out to anyone who asks for one. Everything else is still held." : "Beta is off: sign-in emails are held again.")}`);
}
export async function setTestModeAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { setTestMode } = await import("@/lib/test-mode");
  const on = f.get("on") === "1";
  const allow = String(f.get("allow") ?? "").split(/[\s,;]+/).filter(Boolean);
  if (!on && f.get("confirm") !== "on") redirect("/admin/test-mode?err=" + encodeURIComponent("Tick the box to confirm before going live."));
  const r = await setTestMode(me.email, on, allow, String(f.get("monitor") ?? "").trim());
  revalidatePath("/admin", "layout");
  redirect("/admin/test-mode?ok=" + encodeURIComponent(on
    ? `Test mode is on.${r.held ? ` ${r.held} lesson reminder${r.held === 1 ? "" : "s"} already booked with Brevo ${r.held === 1 ? "was" : "were"} taken back.` : ""}`
    : `The site is live: emails, Classroom invitations and posts go out again.${r.released ? ` ${r.released} held reminder${r.released === 1 ? "" : "s"} for lessons still to come will be booked again.` : ""}`));
}
export async function clearHeldAction(): Promise<void> {
  await requireStaff();
  const { clearHeld } = await import("@/lib/test-mode");
  await clearHeld();
  redirect("/admin/test-mode?ok=" + encodeURIComponent("The list of held messages is cleared."));
}
/** While the Inbox is open: a quick check with Gmail (new emails, and read/unread both ways), at most once a minute. */
export async function inboxTickAction(): Promise<{ changed: boolean }> {
  await requireStaff();
  const { inboxStatus, syncInbox, inboxEvery } = await import("@/lib/inbox");
  const { googleKvSet } = await import("@/lib/meet");
  const s = await inboxStatus(); if (!s.connected || !(await inboxEvery())) return { changed: false };
  if (s.info.at && Date.now() - Date.parse(s.info.at) < 55e3) return { changed: false };
  await googleKvSet("inbox", { ...s.info, at: new Date().toISOString() });
  const r = await syncInbox().catch(() => null);
  return { changed: !!r };
}

// ---------- 5 Nov: Students → Lesson access ----------
export async function saveLessonAccessAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { saveAccessSettings } = await import("@/lib/lesson-access");
  const on = f.get("dash") === "on";
  await saveAccessSettings(me.id, { viaDashboard: on });
  revalidatePath("/admin/students/access");
  redirect(`/admin/students/access?ok=${encodeURIComponent(on ? "Lessons now go through the student’s dashboard." : "Join links work as before (no sign-in needed).")}`);
}
export async function checkMeetAccessAction(): Promise<void> {
  await requireStaff();
  const { meetAccess } = await import("@/lib/lesson-access");
  const r = await meetAccess(true);
  revalidatePath("/admin/students/access");
  redirect(`/admin/students/access?${r.can !== "ok" ? "err=" + encodeURIComponent("The school account (ose@) needs connecting again before the site can read Meet settings.") : "ok=" + encodeURIComponent("Meet settings checked with Google.")}#meet`);
}

// ---------- 11 Nov: Payments → Termly payments (Stripe, test key only for now) ----------
const collectBack = (ok?: string | null, err?: string | null): never => redirect(`/admin/payments/collect?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent(ok ?? "Saved.")}`);
export async function connectPayAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { connectPay } = await import("@/lib/stripe-pay");
  const err = await connectPay(me.name, String(f.get("key") ?? "").slice(0, 300), String(f.get("secret") ?? "").slice(0, 300));
  collectBack("Connected to Stripe (test mode).", err);
}
export async function disconnectPayAction(): Promise<void> {
  await requireStaff();
  await (await import("@/lib/stripe-pay")).disconnectPay();
  collectBack("The test key was removed and taking payments is switched off.");
}
export async function paySwitchAction(f: FormData): Promise<void> {
  await requireStaff();
  const on = f.get("on") === "on";
  await (await import("@/lib/stripe-pay")).setPaySwitch("collect", on);
  collectBack(on ? "Termly payments will be collected each day from 8am (test families only)." : "Taking termly payments is switched off.");
}
export async function allowCardAction(f: FormData): Promise<void> {
  await requireStaff();
  const id = str(f, "parent", 40); if (!/^[0-9a-f-]{36}$/.test(id)) collectBack(null, "Family not found.");
  await (await import("@/lib/stripe-pay")).allowCard(id, f.get("on") === "1");
  collectBack(f.get("on") === "1" ? "This family can now choose card instead of Direct Debit." : "This family pays by Direct Debit only.");
}
export async function runCollectionAction(): Promise<void> {
  await requireStaff();
  const r = await (await import("@/lib/stripe-pay")).collectDue(true);
  collectBack(r.off ? null : `Asked Stripe for ${r.made} payment${r.made === 1 ? "" : "s"}${r.skipped ? ` (${r.skipped} skipped: not on the test list, or no Direct Debit set up)` : ""}.`, r.off ?? null);
}

// ---------- 11 Nov: Payments → Accounting export settings ----------
export async function saveExportCfgAction(f: FormData): Promise<void> {
  await requireStaff();
  const { saveExportCfg } = await import("@/lib/accounting-export");
  await saveExportCfg({ salesAccount: str(f, "salesAccount", 10), taxType: str(f, "taxType", 40), prefix: str(f, "prefix", 8) });
  redirect(`/admin/payments/export?ok=${encodeURIComponent("Saved. New downloads use these settings.")}`);
}

// ---------- Resources: useful resources for each subject on the website's /resources page (21 Nov) ----------
export async function saveResourceAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const back = (k: string, m: string) => redirect(`/admin/resources?${k}=${encodeURIComponent(m)}`);
  if (me.role !== "school_admin") return back("err", "Only a school admin can change this.");
  const id = str(f, "id", 40);
  const { saveResource } = await import("@/lib/resources");
  const err = await saveResource(me.id, { id: /^[0-9a-f-]{36}$/.test(id) ? id : undefined, subject: str(f, "subject", 60), title: str(f, "title", 120),
    description: str(f, "description", 400), url: str(f, "url", 600), kind: str(f, "kind", 10), sortOrder: Math.max(0, Math.min(99, parseInt(str(f, "sort", 2), 10) || 0)), hidden: f.get("hidden") === "on" });
  revalidatePath("/resources"); revalidatePath("/admin/resources");
  back(err ? "err" : "ok", err ?? "Saved. It shows on the Resources page.");
}
export async function deleteResourceAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  if (me.role === "school_admin") { const id = str(f, "id", 40); if (/^[0-9a-f-]{36}$/.test(id)) { const { deleteResource } = await import("@/lib/resources"); await deleteResource(me.id, id); } }
  revalidatePath("/resources"); revalidatePath("/admin/resources");
  redirect("/admin/resources?ok=Removed.");
}

/** 26 Nov: "Mark as unread" on the admin's Messages inbox. */
export async function adminMarkUnreadAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { adminMarkUnread } = await import("@/lib/admin-inbox");
  const kind = str(f, "kind", 10), id = str(f, "id", 40), tab = str(f, "f", 12);
  if (kind === "office" || kind === "family") await adminMarkUnread(me.id, kind, id);
  redirect(`/admin/messages${/^(unread|office|families)$/.test(tab) ? `?f=${tab}` : ""}`);
}

/** 27 Nov: Admin → a student → Gender (for he / she / they in report drafts). */
export async function studentGenderAction(f: FormData): Promise<void> {
  await requireStaff();
  const id = str(f, "id", 40);
  const { setStudentGender } = await import("@/lib/student-overview");
  await setStudentGender(id, str(f, "gender", 30));
  revalidatePath(`/admin/students/${id}`);
  redirect(`/admin/students/${id}`);
}

/** 27 Nov (Alfonso): Visitors → Every visit → Hide (all visits from that browser) / Show again. */
export async function hideVisitorAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { hideBrowser } = await import("@/lib/visitors");
  await hideBrowser(me.id, str(f, "code", 6), f.get("hide") === "1");
  revalidatePath("/admin/visitors");
  redirect(`/admin/visitors?${str(f, "q", 200).replace(/^\?/, "")}#log`);
}

// ---------- 27 Nov (Alfonso): teachers suggest resources for their subjects; the office adds them on Resources ----------
export async function suggestResourceAction(f: FormData): Promise<void> {
  const [me, real] = await Promise.all([requireViewer(), requireSignedIn()]);
  const { suggestResource } = await import("@/lib/resources");
  const err = await suggestResource(me.id, { subject: str(f, "subject", 60), title: str(f, "title", 120), description: str(f, "description", 400), url: str(f, "url", 600), kind: str(f, "kind", 10) }, real.id);
  tback("/admin/teacher/resources", "Thank you! Your suggestion has gone to the office. You’ll see below when it’s added.", err);
}
export async function withdrawSuggestionAction(f: FormData): Promise<void> {
  const me = await requireViewer();
  const { withdrawSuggestion } = await import("@/lib/resources");
  await withdrawSuggestion(me.id, str(f, "id", 40));
  tback("/admin/teacher/resources", "Suggestion withdrawn.");
}
export async function addSuggestionAction(f: FormData): Promise<void> { return decideSuggestionAction(f, true); }
export async function notNowSuggestionAction(f: FormData): Promise<void> { return decideSuggestionAction(f, false); }
async function decideSuggestionAction(f: FormData, add: boolean): Promise<void> {
  const me = await requireStaff();
  const { decideSuggestion } = await import("@/lib/resources");
  const err = await decideSuggestion(me.id, str(f, "id", 40), add, { subject: str(f, "subject", 60), title: str(f, "title", 120), description: str(f, "description", 400),
    url: str(f, "url", 600), kind: str(f, "kind", 10), sortOrder: Number(str(f, "sort", 3)) || 0, hidden: false }, str(f, "note", 500));
  revalidatePath("/admin/resources");
  redirect(`/admin/resources?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent(add ? "Added to the Resources page. The teacher can see it’s been added." : "Saved. The teacher sees “Not for now” with your note.")}#suggested`);
}

// ---------- 27 Nov (Alfonso): Important dates and the exam partner (Admin → Website → Resources) ----------
export async function saveImportantDateAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { saveImportantDate } = await import("@/lib/important-dates");
  const id = str(f, "id", 40);
  const err = await saveImportantDate(me.id, { id: /^[0-9a-f-]{36}$/.test(id) ? id : undefined, title: str(f, "title", 160), when_text: str(f, "when_text", 60), starts_on: str(f, "starts_on", 10),
    ends_on: str(f, "ends_on", 10), details: str(f, "details", 600), link: str(f, "link", 600), kind: str(f, "kind", 10), remind: f.get("remind") === "on", published: f.get("hidden") !== "on" });
  revalidatePath("/admin/resources");
  redirect(`/admin/resources?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Saved. Parents and students see it under Resources → Important dates.")}#dates`);
}
export async function deleteImportantDateAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { deleteImportantDate } = await import("@/lib/important-dates");
  await deleteImportantDate(me.id, str(f, "id", 40));
  revalidatePath("/admin/resources");
  redirect(`/admin/resources?ok=${encodeURIComponent("Date removed.")}#dates`);
}
export async function saveExamPartnerAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { saveExamPartner } = await import("@/lib/important-dates");
  const err = await saveExamPartner(me.id, { name: str(f, "name", 80), booking: str(f, "booking", 600), code: str(f, "code", 60), note: str(f, "note", 300) });
  revalidatePath("/admin/resources");
  redirect(`/admin/resources?${err ? "err=" + encodeURIComponent(err) : "ok=" + encodeURIComponent("Exam partner saved.")}#dates`);
}

// 29 Nov (Alfonso): Finance → Accounts: other costs entered by hand, and the page's settings.
const accBack = (y: string, msg: string, bad = false) => redirect(`/admin/accounts?${new URLSearchParams({ ...(/^\d{4}$/.test(y) ? { y } : {}), [bad ? "err" : "ok"]: msg })}#costs`);
export async function addCostAction(f: FormData): Promise<void> {
  const me = await requireStaff();
  const { addCost, COST_CATEGORIES } = await import("@/lib/finance");
  const y = str(f, "y", 4), day = str(f, "spent_on", 10), cat = str(f, "category", 60), desc = str(f, "description", 200), repeats = str(f, "repeats") === "monthly" ? "monthly" : "once";
  const amount = Math.round(Number(str(f, "amount", 12).replace(/[£,\s]/g, "")) * 100), ends = str(f, "ends_on", 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) accBack(y, "Choose the date of the cost.", true);
  if (!desc) accBack(y, "Say what the cost was for.", true);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) accBack(y, "Enter the amount in pounds, e.g. 49.99.", true);
  if (ends && (!/^\d{4}-\d{2}-\d{2}$/.test(ends) || ends < day)) accBack(y, "The end date must be after the start.", true);
  await addCost(me.id, { spent_on: day, category: (COST_CATEGORIES as readonly string[]).includes(cat) ? cat : "Other", description: desc, amount_pence: amount, repeats, ends_on: ends || null });
  accBack(y, repeats === "monthly" ? `Added: ${desc}, every month.` : `Added: ${desc}.`);
}
export async function costAction(f: FormData): Promise<void> {
  await requireStaff();
  const { deleteCost, endCost } = await import("@/lib/finance");
  const y = str(f, "y", 4), id = str(f, "id", 40), op = str(f, "op", 10);
  if (!/^[0-9a-f-]{36}$/i.test(id)) accBack(y, "That cost wasn’t found.", true);
  if (op === "delete") { await deleteCost(id); accBack(y, "Cost deleted."); }
  const ends = str(f, "ends_on", 10);
  if (op === "end" && /^\d{4}-\d{2}-\d{2}$/.test(ends)) { await endCost(id, ends); accBack(y, "Monthly cost stopped."); }
  accBack(y, "Nothing changed.", true);
}
export async function financeCfgAction(f: FormData): Promise<void> {
  await requireStaff();
  const { saveFinanceCfg } = await import("@/lib/finance");
  const y = str(f, "y", 4);
  const n = (k: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number(str(f, k, 6)) || 0));
  await saveFinanceCfg({ yearEnd: Math.round(n("yearEnd", 1, 12)) || 9, vat: f.get("vat") === "on", associated: Math.round(n("associated", 0, 50)), employerPct: Math.round(n("employerPct", 0, 50) * 10) / 10 });
  redirect(`/admin/accounts?${new URLSearchParams({ ...(/^\d{4}$/.test(y) ? { y } : {}), ok: "Settings saved." })}#settings`);
}

// 30 Nov: teachers' quizzes (My quizzes): make one, edit it, open it to students (and Classroom), close it, see results.
const quizBack = (id: string | null, msg: string, bad = false, hash = ""): never => redirect(`/admin/teacher/quizzes${id ? `/${id}` : ""}?${bad ? "err" : "ok"}=${encodeURIComponent(msg)}${hash}`);
async function quizTeacher(id: string | null) {
  const me = await requireViewer();
  if (me.viewing) quizBack(id, `You’re viewing as ${me.name}, so changes are off.`, true);
  return me;
}
export async function createQuizAction(f: FormData): Promise<void> {
  const me = await quizTeacher(null);
  const { createQuiz } = await import("@/lib/quizzes");
  let id: string;
  try { id = await createQuiz(me.id, { groupId: str(f, "group", 40), title: str(f, "title", 200) || "Quiz" }); } catch (e) { return quizBack(null, (e as Error).message, true); }
  redirect(`/admin/teacher/quizzes/${id}`);
}
export async function saveQuizAction(f: FormData): Promise<void> {
  const id = str(f, "id", 40); const me = await quizTeacher(id);
  const { saveQuiz, openQuiz } = await import("@/lib/quizzes");
  let qs: unknown = []; try { qs = JSON.parse(String(f.get("questions") ?? "[]")); } catch { quizBack(id, "The questions couldn’t be read. Try again.", true); }
  const err = await saveQuiz(me.id, id, { title: str(f, "title", 200), intro: String(f.get("intro") ?? "").slice(0, 2000) || null, questions: qs, due_on: str(f, "due_on", 10) || null, show_answers: f.get("show_answers") === "on", one_at_a_time: f.get("one_at_a_time") === "on" });
  if (err) quizBack(id, err, true);
  if (str(f, "then") === "open") {
    const h = await headers(); const { siteBase } = await import("@/lib/social");
    const r = await openQuiz(me.id, id, await siteBase(`${h.get("x-forwarded-proto") || "https"}://${h.get("x-forwarded-host") || h.get("host")}`));
    if (r.error) quizBack(id, r.error, true);
    quizBack(id, `Saved and open to students.${r.note ? " " + r.note : ""}`);
  }
  quizBack(id, "Saved.");
}
export async function quizOpAction(f: FormData): Promise<void> {
  const id = str(f, "id", 40), op = str(f, "op", 12); const me = await quizTeacher(id);
  const Z = await import("@/lib/quizzes");
  if (op === "close" || op === "reopen") { const e = await Z.setQuizStatus(me.id, id, op === "close" ? "closed" : "open"); quizBack(id, e ?? (op === "close" ? "Closed: students can see their marks but can’t hand it in now." : "Open again."), !!e); }
  if (op === "copy") { const n = await Z.copyQuiz(me.id, id); if (n) redirect(`/admin/teacher/quizzes/${n}?ok=${encodeURIComponent("Copied. Change it and open it when you’re ready.")}`); quizBack(id, "Couldn’t copy it.", true); }
  if (op === "delete") { const e = await Z.deleteQuiz(me.id, id); if (e) quizBack(id, e, true); quizBack(null, "Quiz deleted."); }
  if (op === "reset") { const e = await Z.resetAttempt(me.id, id, str(f, "attempt", 40)); quizBack(id, e ?? "Done: the student can take it again.", !!e, "#results"); }
  if (op === "resync") { const n = await Z.resyncQuiz(me.id, id); quizBack(id, n ? `${n} mark${n === 1 ? "" : "s"} sent to Classroom.` : "No marks could be sent: see the notes beside each student.", !n, "#results"); }
  quizBack(id, "Nothing changed.", true);
}
/** 30 Nov: the teacher tries the quiz as a student: it's marked, nothing is saved, and the result shows in Preview. */
export async function tryQuizAction(f: FormData): Promise<void> {
  await requireViewer();
  const id = str(f, "quiz", 40), answers: Record<string, unknown> = {};
  for (const k of new Set([...f.keys()].filter((k) => k.startsWith("q_")))) {
    if (k.endsWith("[]")) answers[k.slice(2, -2)] = f.getAll(k).map((x) => String(x).slice(0, 10)); else answers[k.slice(2)] = String(f.get(k) ?? "").slice(0, 200); }
  redirect(`/admin/teacher/quizzes/${id}?tab=preview&mode=try&t=${Buffer.from(JSON.stringify(answers)).toString("base64url")}`);
}
/** 1 Dec: Automations → Send now: the chosen people get the email straight away (test mode still holds it). */
export async function sendNowAction(f: FormData): Promise<void> {
  await requireStaff();
  const key = str(f, "key", 40), ids = f.getAll("pick").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x));
  const back = (m: string, bad = false) => redirect(`/admin/automations?${bad ? "err" : "ok"}=${encodeURIComponent(m)}&open=${key}#${key}`);
  if (f.get("confirm") !== "on") back("Tick “I’ve checked who it goes to” first.", true);
  const r = await (await import("@/lib/automations")).sendNow(key, ids);
  if (r.error) back(r.error, true);
  back([r.sent ? `${r.sent} sent` : "", r.held ? `${r.held} held by test mode (see Test mode → Held)` : "", r.failed ? `${r.failed} didn’t send` : ""].filter(Boolean).join(" · ") || "Nothing sent.", !!r.failed && !r.sent);
}

/** 2 Dec: how often the dashboards reload their information (School settings). */
export async function dashRefreshAction(f: FormData): Promise<void> {
  const me = await requireStaff(); if (me.role !== "school_admin") redirect("/admin");
  const { setRefreshMinutes } = await import("@/lib/dash-refresh");
  await setRefreshMinutes(parseInt(str(f, "minutes", 3), 10));
  revalidatePath("/admin", "layout");
  redirect("/admin/school?ok=" + encodeURIComponent("Saved: dashboards refresh setting.") + "#refresh");
}
