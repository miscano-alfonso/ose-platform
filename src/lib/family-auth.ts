import "server-only";
import { randomBytes, createHash } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { withSchool } from "./db";
import { sendOne } from "./email";

// Parent and student sign-in by emailed link. The link works once, for 30 minutes; the session lasts 30 days.
export const FAMILY_COOKIE = "ose_family";
const DAYS = 30;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export type Family = { kind: "parent" | "student"; id: string; parentId: string; first: string; last: string; email: string; viewer: string | null; viewerName: string | null };

/** Email a sign-in link if the address belongs to a parent or a student. Always answers the same way (no account fishing). */
export async function sendSignInLink(email: string, base: string): Promise<string | null> {
  email = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return "Enter your email address.";
  const ip = ((await headers()).get("x-forwarded-for") || "").split(",")[0].trim() || null;
  const r = await withSchool(async (q) => {
    const [f] = await q<{ n: number; m: number }>(`select count(*) filter (where email = $1)::int as n, count(*) filter (where ip = $2)::int as m from sign_in_attempts where created_at > now() - interval '15 minutes'`, [email, ip]);
    if (f.n >= 5 || f.m >= 20) return "busy";
    await q(`insert into sign_in_attempts (school_id, email, ip, ok) values (current_school(), $1, $2, false)`, [email, ip]);
    const p = (await q<{ id: string; first: string }>(`select id, first_name as first from parents where email = $1`, [email]))[0];
    const s = p ? null : (await q<{ id: string; first: string }>(`select id, first_name as first from students where lower(email::text) = $1
      and exists (select 1 from enrolments e where e.student_id = students.id and e.status = 'active')`, [email]))[0];
    if (!p && !s) return null;
    const token = randomBytes(32).toString("base64url");
    await q(`insert into family_links (school_id, parent_id, student_id, token_hash) values (current_school(), $1, $2, $3)`, [p?.id ?? null, s?.id ?? null, sha256(token)]);
    const school = (await q<{ name: string }>(`select name from schools where id = current_school()`))[0]?.name ?? "OH-SO ED";
    return { token, first: (p ?? s)!.first, school };
  });
  if (r === "busy") return "Too many tries. Please wait 15 minutes and try again.";
  if (r) await sendOne([{ name: r.first, email }], `Your ${r.school} sign-in link`,
    `Hello ${r.first},\n\nUse this link to sign in to your ${r.school} account. It works once, for the next 30 minutes:\n\n${base}/account/sign-in?t=${r.token}\n\nIf you didn’t ask for it, you can ignore this email.\n\n${r.school}`, { tag: "sign-in-link" });
  return null;
}

async function startSession(parentId: string | null, studentId: string | null, viewer: string | null, hours: number, keep = true) {
  const token = randomBytes(32).toString("base64url");
  await withSchool((q) => q(`insert into family_sessions (school_id, parent_id, student_id, viewer_user_id, token_hash, expires_at) values (current_school(), $1, $2, $3, $4, now() + make_interval(hours => $5))`,
    [parentId, studentId, viewer, sha256(token), hours]));
  // 30 Dec: "Keep me signed in" unticked: the sign-in ends when the browser closes (no maxAge), and within 12 hours at most
  (await cookies()).set(FAMILY_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", ...(keep ? { maxAge: hours * 3600 } : {}) });
}

/** 30 Dec (Alfonso): email a 6-digit sign-in code if the address belongs to a parent or a student. Answers the same way
 *  whether or not it does (no account fishing); the page then asks for the code. */
export async function sendSignInCode(email: string): Promise<string | null> {
  const C = await import("./sign-in-code");
  email = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return "Enter your email address.";
  const ip = ((await headers()).get("x-forwarded-for") || "").split(",")[0].trim() || null;
  const r = await withSchool(async (q) => {
    const [f] = await q<{ n: number; m: number }>(`select count(*) filter (where email = $1)::int as n, count(*) filter (where ip = $2)::int as m from sign_in_attempts where created_at > now() - interval '15 minutes'`, [email, ip]);
    if (f.n >= 5 || f.m >= 20) return "busy";
    await q(`insert into sign_in_attempts (school_id, email, ip, ok) values (current_school(), $1, $2, false)`, [email, ip]);
    const p = (await q<{ id: string; first: string }>(`select id, first_name as first from parents where email = $1`, [email]))[0];
    const s = p ? null : (await q<{ id: string; first: string }>(`select id, first_name as first from students where lower(email::text) = $1
      and exists (select 1 from enrolments e where e.student_id = students.id and e.status = 'active')`, [email]))[0];
    if (!p && !s) return null;
    const id = globalThis.crypto.randomUUID(), code = C.newCode();
    // a new code replaces any earlier one still waiting
    await q(`update sign_in_codes set used_at = now() where email = $1 and kind = 'family' and used_at is null`, [email]);
    await q(`insert into sign_in_codes (id, school_id, email, kind, parent_id, student_id, code_hash, expires_at) values ($1, current_school(), $2, 'family', $3, $4, $5, now() + make_interval(mins => $6))`,
      [id, email, p?.id ?? null, s?.id ?? null, C.hashCode(id, code), C.CODE_MINUTES]);
    const school = (await q<{ name: string }>(`select name from schools where id = current_school()`))[0]?.name ?? "OH-SO ED";
    return { code, first: (p ?? s)!.first, school };
  });
  if (r === "busy") return "Too many tries. Please wait 15 minutes and try again.";
  await C.setPending("family", email);
  if (r) await sendOne([{ name: r.first, email }], `Your ${r.school} sign-in code: ${C.spaced(r.code)}`,
    `Hello ${r.first},\n\nYour ${r.school} sign-in code is:\n\n${C.spaced(r.code)}\n\nType it on the sign-in page. It works once, for the next ${C.CODE_MINUTES} minutes.\n\nNever share this code: ${r.school} will never ask you for it.\n\nIf you didn’t ask for it, you can ignore this email.\n\n${r.school}`, { tag: "sign-in-code" });
  return null;
}

/** The code typed on the sign-in page: start a session and say who signed in. */
export async function redeemSignInCode(typed: string, keep: boolean): Promise<{ kind?: "parent" | "student"; error?: string }> {
  const C = await import("./sign-in-code");
  const email = await C.getPending("family"), code = C.cleanCode(typed);
  if (!email) return { error: "Enter your email address first." };
  if (code.length !== 6) return { error: "Type the 6-digit code from the email." };
  const r = await withSchool(async (q) => {
    const c = (await q<{ id: string; code_hash: string; attempts: number; parent_id: string | null; student_id: string | null }>(`select id, code_hash, attempts, parent_id, student_id from sign_in_codes
      where email = $1 and kind = 'family' and used_at is null and expires_at > now() order by created_at desc limit 1`, [email]))[0];
    if (!c || c.attempts >= C.MAX_TRIES) return { error: "That code has expired. Send a new one below." };
    if (!C.sameHash(c.code_hash, C.hashCode(c.id, code))) {
      await q(`update sign_in_codes set attempts = attempts + 1, used_at = case when attempts + 1 >= $2 then now() else used_at end where id = $1`, [c.id, C.MAX_TRIES]);
      const left = C.MAX_TRIES - c.attempts - 1;
      return { error: left > 0 ? `That code isn’t right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Send a new one below." };
    }
    await q(`update sign_in_codes set used_at = now() where id = $1`, [c.id]);
    return { parent: c.parent_id, student: c.student_id };
  });
  if ("error" in r) return { error: r.error };
  await startSession(r.parent, r.student, null, keep ? DAYS * 24 : 12, keep);
  if (r.parent) await withSchool((q) => q(`update parents set email_verified_at = coalesce(email_verified_at, now()) where id = $1`, [r.parent]));
  await C.clearPending("family");
  return { kind: r.parent ? "parent" : "student" };
}

/** A parent who has just registered on the website: email a link to confirm the address. Pressing it signs them in (and marks the email
 *  as confirmed), so nobody can use an account made with someone else's email. The link works once, for 24 hours. */
export async function sendVerifyLink(parentId: string, base: string, forTaster = false): Promise<{ ok: boolean; error?: string }> {
  const r = await withSchool(async (q) => {
    const p = (await q<{ first: string; email: string }>(`select first_name as first, email::text from parents where id = $1`, [parentId]))[0];
    if (!p) return null;
    const token = randomBytes(32).toString("base64url");
    await q(`insert into family_links (school_id, parent_id, token_hash, expires_at) values (current_school(), $1, $2, now() + interval '24 hours')`, [parentId, sha256(token)]);
    const school = (await q<{ name: string }>(`select name from schools where id = current_school()`))[0]?.name ?? "OH-SO ED";
    return { ...p, token, school };
  });
  if (!r) return { ok: false, error: "That account wasn’t found." };
  return sendOne([{ name: r.first, email: r.email }], `Confirm your email to finish registering with ${r.school}`,
    `Hello ${r.first},\n\nThank you for registering with ${r.school}. Please confirm your email address to finish setting up your account:\n\n${base}/account/sign-in?t=${r.token}\n\nThe link works once, for the next 24 hours, and signs you in. ${forTaster ? "You’ll go straight back to booking your taster." : "Your basket will be waiting for you."}\n\nIf you didn’t register, you can ignore this email and the account won’t be used.\n\n${r.school}`,
    { tag: "register-verify" });
}

/** The emailed link: use it once, start a session, and say where to go. */
export async function redeemSignInLink(token: string): Promise<"parent" | "student" | null> {
  if (!token || token.length > 100) return null;
  const l = (await withSchool((q) => q<{ parent_id: string | null; student_id: string | null }>(`update family_links set used_at = now() where token_hash = $1 and used_at is null and expires_at > now()
    returning parent_id, student_id`, [sha256(token)])))[0];
  if (!l) return null;
  await startSession(l.parent_id, l.student_id, null, DAYS * 24);
  if (l.parent_id) await withSchool((q) => q(`update parents set email_verified_at = coalesce(email_verified_at, now()) where id = $1`, [l.parent_id]));
  return l.parent_id ? "parent" : "student";
}

/** An admin opening the parent or student dashboard as that family (read-only, 8 hours). */
export async function viewAsFamily(adminId: string, kind: "p" | "s", id: string) {
  // viewing a family in another school (the demo school): the family pages need to know which school, too
  const { activeSchool, siteSchool, SCHOOL_COOKIE } = await import("./db");
  const school = await activeSchool(), jar = await cookies();
  for (const [k, path] of [["_p", "/parent"], ["_s", "/student"]]) {
    if (school !== siteSchool()) jar.set(SCHOOL_COOKIE + k, school, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path, maxAge: 8 * 3600 });
    else jar.delete({ name: SCHOOL_COOKIE + k, path });
  }
  await startSession(kind === "p" ? id : null, kind === "s" ? id : null, adminId, 8);
}

export async function currentFamily(): Promise<Family | null> {
  // 26 Nov: Page styles' preview of the parent/student dashboard (?ose_preview=f:<token>): a 2-hour read-only "Viewing as"
  // session the admin's styles page made. Only admin viewing sessions count this way, never a family's own sign-in.
  const pv = (await headers()).get("x-ose-preview") ?? "";
  const fromUrl = /^f:[A-Za-z0-9_-]{40,60}$/.test(pv) ? pv.slice(2) : "";
  const token = fromUrl || (await cookies()).get(FAMILY_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  return (await withSchool((q) => q<Family>(`with s as (update family_sessions set last_seen_at = now() where token_hash = $1 and expires_at > now() and ($2 = false or viewer_user_id is not null) returning parent_id, student_id, viewer_user_id)
    select case when s.parent_id is not null then 'parent' else 'student' end as kind, coalesce(s.parent_id, s.student_id) as id, coalesce(p.id, st.parent_id) as "parentId",
      coalesce(p.first_name, st.first_name) as first, coalesce(p.last_name, st.last_name) as last, coalesce(p.email, st.email)::text as email,
      s.viewer_user_id as viewer, u.name as "viewerName"
    from s left join parents p on p.id = s.parent_id left join students st on st.id = s.student_id left join users u on u.id = s.viewer_user_id`, [sha256(token), !!fromUrl])))[0] ?? null;
}
/** 26 Nov: a read-only session for Page styles' preview of a parent's or student's dashboard (2 hours, no cookie). */
export async function previewFamilyToken(adminId: string, kind: "p" | "s", id: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await withSchool((q) => q(`insert into family_sessions (school_id, parent_id, student_id, viewer_user_id, token_hash, expires_at) values (current_school(), $1, $2, $3, $4, now() + interval '2 hours')`,
    [kind === "p" ? id : null, kind === "s" ? id : null, adminId, sha256(token)]));
  return token;
}
export async function requireParent(): Promise<Family> {
  const f = await currentFamily();
  if (!f) redirect("/account");
  if (f.kind !== "parent") redirect("/student");
  return f;
}
export async function requireStudent(): Promise<Family> {
  const f = await currentFamily();
  // 30 Nov: a quiz link from Classroom comes back to the quiz after signing in
  if (!f) { const p = (await headers()).get("x-ose-path") ?? ""; redirect(/^\/student\/quiz\/[0-9a-f-]{36}$/i.test(p) ? `/account?next=${encodeURIComponent(p)}` : "/account"); }
  if (f.kind !== "student") redirect("/parent");
  return f;
}
/** For family actions: the signed-in parent, refusing an admin who is only viewing. */
export async function actingParent(): Promise<Family> {
  const f = await requireParent();
  if (f.viewer) throw new Error("viewing");
  return f;
}
export async function actingStudent(): Promise<Family> {
  const f = await requireStudent();
  if (f.viewer) throw new Error("viewing");
  return f;
}
export async function familySignOut() {
  const jar = await cookies(), token = jar.get(FAMILY_COOKIE)?.value;
  if (token) await withSchool((q) => q(`delete from family_sessions where token_hash = $1`, [sha256(token)]));
  jar.delete({ name: FAMILY_COOKIE, path: "/" });
  const { SCHOOL_COOKIE } = await import("./db");
  jar.delete({ name: SCHOOL_COOKIE + "_p", path: "/parent" }); jar.delete({ name: SCHOOL_COOKIE + "_s", path: "/student" });
}
