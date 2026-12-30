import "server-only";
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { withSchool, activeSchool, siteSchool } from "./db";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;

export const SESSION_COOKIE = "ose_admin";
/** Each school has its own staff sign-in, so switching to the demo school doesn't sign you out of your own. */
export async function sessionCookie(): Promise<string> { const s = await activeSchool(); return s === siteSchool() ? SESSION_COOKIE : `${SESSION_COOKIE}_${s.replace(/[^a-z0-9]/g, "_")}`; }
const SESSION_HOURS = 12;          // the demo school's admin entry
const TEACHER_SESSION_HOURS = 30 * 24;   // 26 Nov: teachers stay signed in for 30 days on their device, like families
// 2 Dec (Alfonso: "I'm having to sign in every day"): admin accounts too stay signed in for 30 days on their device
// (Sign out ends it; a password reset or Remove access ends every session for that person).
const sessionHours = (_role: string) => TEACHER_SESSION_HOURS;
const MAX_FAILS_PER_EMAIL = 5;     // in 15 minutes
const MAX_FAILS_PER_IP = 20;       // in 15 minutes
export const MIN_PASSWORD = 12;

// ---------- passwords: scrypt, random salt, constant-time compare ----------
const N = 16384, R = 8, P = 1, LEN = 64;
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw.normalize("NFKC"), salt, LEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}
export async function checkPassword(pw: string, stored: string | null): Promise<boolean> {
  // always do the work, so a missing account takes as long as a wrong password
  const parts = (stored || "").split("$");
  const ok = parts.length === 6 && parts[0] === "scrypt";
  const salt = ok ? Buffer.from(parts[4], "base64") : randomBytes(16);
  const want = ok ? Buffer.from(parts[5], "base64") : randomBytes(LEN);
  const got = await scrypt(pw.normalize("NFKC"), salt, want.length, ok ? { N: +parts[1], r: +parts[2], p: +parts[3] } : { N, r: R, p: P });
  return ok && timingSafeEqual(got, want);
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
async function clientInfo() {
  const h = await headers();
  return { ip: (h.get("x-forwarded-for") || "").split(",")[0].trim() || null, ua: (h.get("user-agent") || "").slice(0, 300) };
}

export type Staff = { id: string; name: string; email: string; role: string };

/** Signs a member of staff in. Returns an error message for the form, or null on success. */
export async function signIn(email: string, password: string): Promise<string | null> {
  const { ip, ua } = await clientInfo();
  const result = await withSchool(async (q) => {
    const fails = await q<{ by_email: number; by_ip: number }>(`
      select count(*) filter (where email = $1)::int as by_email, count(*) filter (where ip = $2)::int as by_ip
      from sign_in_attempts where not ok and created_at > now() - interval '15 minutes'`, [email, ip]);
    if (fails[0].by_email >= MAX_FAILS_PER_EMAIL || fails[0].by_ip >= MAX_FAILS_PER_IP) return "locked";
    const u = await q<{ id: string; password_hash: string | null; role: string }>(
      `select id, password_hash, role::text from users where email = $1 and role in ('school_admin', 'teacher') and disabled_at is null`, [email]);
    const ok = await checkPassword(password, u[0]?.password_hash ?? null);
    await q(`insert into sign_in_attempts (school_id, email, ip, ok) values (current_school(), $1, $2, $3)`, [email, ip, ok]);
    if (!ok) return "bad";
    const token = randomBytes(32).toString("base64url");
    await q(`insert into staff_sessions (school_id, user_id, token_hash, expires_at, ip, user_agent)
             values (current_school(), $1, $2, now() + make_interval(hours => $3), $4, $5)`, [u[0].id, sha256(token), sessionHours(u[0].role), ip, ua]);
    await q(`update users set last_sign_in_at = now() where id = $1`, [u[0].id]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, 'sign_in', 'user', $1)`, [u[0].id]);
    return { token, hours: sessionHours(u[0].role) };
  });
  if (result === "locked") return "Too many attempts. Please wait 15 minutes and try again.";
  if (result === "bad") return "That email and password don’t match.";
  (await cookies()).set(await sessionCookie(), result.token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin", maxAge: result.hours * 3600,
  });
  return null;
}

// ---------- teachers sign in with an emailed link (26 Nov, db/098); admin accounts keep their password ----------
const LINK_MINUTES = 30, RESET_MINUTES = 60;
/** Staff sign in → "Email me a sign-in link". A teacher gets a link; an admin gets a note to use their password; anyone
 *  else gets nothing. The page answers the same way every time, so it can't be used to find out who has an account. */
export async function sendStaffLink(email: string, base: string): Promise<string | null> {
  email = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return "Enter your email address.";
  const { ip } = await clientInfo();
  const r = await withSchool(async (q) => {
    const [n] = await q<{ e: number; i: number }>(`select count(*) filter (where email = $1)::int as e, count(*) filter (where ip = $2)::int as i
      from staff_link_requests where created_at > now() - interval '15 minutes'`, [email, ip]);
    if (n.e >= 5 || n.i >= 20) return "busy" as const;
    await q(`insert into staff_link_requests (school_id, email, ip) values (current_school(), $1, $2)`, [email, ip]);
    const u = (await q<{ id: string; name: string; role: string }>(`select id, name, role::text from users
      where lower(email::text) = $1 and role in ('school_admin', 'teacher') and disabled_at is null limit 1`, [email]))[0];
    if (!u) return null;
    const school = (await q<{ name: string }>(`select name from schools where id = current_school()`))[0]?.name ?? "OH-SO ED";
    // 27 Nov (Alfonso: Leanne's link only said "use your password"): an admin also gets a link to set a new password
    if (u.role !== "teacher") { const token = randomBytes(32).toString("base64url");
      await q(`insert into staff_links (school_id, user_id, token_hash, ip, expires_at, purpose) values (current_school(), $1, $2, $3, now() + make_interval(mins => $4), 'reset')`, [u.id, sha256(token), ip, RESET_MINUTES]);
      return { admin: true as const, name: u.name, school, token }; }
    const token = randomBytes(32).toString("base64url");
    await q(`insert into staff_links (school_id, user_id, token_hash, ip, expires_at) values (current_school(), $1, $2, $3, now() + make_interval(mins => $4))`,
      [u.id, sha256(token), ip, LINK_MINUTES]);
    return { admin: false as const, name: u.name, school, token };
  });
  if (r === "busy") return "Too many tries. Please wait 15 minutes and try again.";
  if (!r) return null;
  const first = (r.name || "").split(" ")[0] || "there";
  const { sendOne } = await import("./email");
  const res = r.admin ? await sendOne([{ name: r.name, email }], `Signing in to ${r.school}`,
    `Hello ${first},\n\nSomeone asked for a sign-in link for your ${r.school} account. Admin accounts sign in with a password:\n\n${base}/admin/login?pw=1\n\nDon’t know your password, or never set one? Use this link to choose a new one and sign in. It works once, for the next hour:\n\n${base}/admin/reset/new?t=${r.token}\n\nIf it wasn’t you, you can ignore this email: nothing has changed.\n\n${r.school}`, { tag: "staff-sign-in-link" })
    : await sendOne([{ name: r.name, email }], `Your ${r.school} sign-in link`,
    `Hello ${first},\n\nUse this link to sign in to your ${r.school} teacher dashboard. It works once, for the next ${LINK_MINUTES} minutes:\n\n${base}/admin/login/link?t=${r.token}\n\nIf you didn’t ask for it, you can ignore this email.\n\n${r.school}`, { tag: "staff-sign-in-link" });
  // 27 Nov: what happened to the email, shown on Staff & access (it was invisible before)
  await withSchool((q) => q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), null, 'staff_link_email', 'user', null, $1)`,
    [JSON.stringify({ email, admin: r.admin, ok: res.ok, held: !!(res as { held?: boolean }).held, error: res.error ?? null })])).catch(() => null);
  return null;
}

/** 30 Dec (Alfonso): staff sign in → "Email me a sign-in code". A teacher gets a 6-digit code (once, 10 minutes); an admin
 *  gets the usual note to use their password (with a link to set a new one); anyone else gets nothing. Same answer every time. */
/** opts.office: sent by the office from Staff & teachers: lasts an hour, says where to type it, and leaves the office's own browser alone. */
export async function sendStaffCode(email: string, base: string, opts: { office?: boolean } = {}): Promise<string | null> {
  const C = await import("./sign-in-code");
  email = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return "Enter your email address.";
  const role = (await withSchool((q) => q<{ role: string }>(`select role::text from users where lower(email::text) = $1 and role in ('school_admin', 'teacher') and disabled_at is null limit 1`, [email])))[0]?.role;
  if (role && role !== "teacher") { const err = await sendStaffLink(email, base); if (!err && !opts.office) await C.setPending("staff", email); return err; }
  const { ip } = await clientInfo();
  const r = await withSchool(async (q) => {
    const [n] = await q<{ e: number; i: number }>(`select count(*) filter (where email = $1)::int as e, count(*) filter (where ip = $2)::int as i
      from staff_link_requests where created_at > now() - interval '15 minutes'`, [email, ip]);
    if (n.e >= 5 || n.i >= 20) return "busy" as const;
    await q(`insert into staff_link_requests (school_id, email, ip) values (current_school(), $1, $2)`, [email, ip]);
    const u = (await q<{ id: string; name: string }>(`select id, name from users where lower(email::text) = $1 and role = 'teacher' and disabled_at is null limit 1`, [email]))[0];
    if (!u) return null;
    const id = globalThis.crypto.randomUUID(), code = C.newCode();
    await q(`update sign_in_codes set used_at = now() where email = $1 and kind = 'staff' and used_at is null`, [email]);
    await q(`insert into sign_in_codes (id, school_id, email, kind, user_id, code_hash, expires_at) values ($1, current_school(), $2, 'staff', $3, $4, now() + make_interval(mins => $5))`,
      [id, email, u.id, C.hashCode(id, code), opts.office ? 60 : C.CODE_MINUTES]);
    const school = (await q<{ name: string }>(`select name from schools where id = current_school()`))[0]?.name ?? "OH-SO ED";
    return { name: u.name, school, code };
  });
  if (r === "busy") return "Too many tries. Please wait 15 minutes and try again.";
  if (!opts.office) await C.setPending("staff", email);
  if (!r) return null;
  const first = (r.name || "").split(" ")[0] || "there";
  const how = opts.office ? `Go to ${base}/admin/login?code=1, enter your email address and this code. It works once, for the next hour.` : `Type it on the sign-in page. It works once, for the next ${C.CODE_MINUTES} minutes.`;
  const { sendOne } = await import("./email");
  const res = await sendOne([{ name: r.name, email }], `Your ${r.school} sign-in code: ${C.spaced(r.code)}`,
    `Hello ${first},\n\nYour ${r.school} teacher sign-in code is:\n\n${C.spaced(r.code)}\n\n${how}\n\nNever share this code: ${r.school} will never ask you for it.\n\nIf you didn’t ask for it, you can ignore this email.\n\n${r.school}`, { tag: "staff-sign-in-code" });
  await withSchool((q) => q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), null, 'staff_link_email', 'user', null, $1)`,
    [JSON.stringify({ email, admin: false, code: true, ok: res.ok, held: !!(res as { held?: boolean }).held, error: res.error ?? null })])).catch(() => null);
  return null;
}
/** The code typed on the staff sign-in page. */
export async function redeemStaffCode(typed: string, keep: boolean, typedEmail?: string): Promise<string | null> {
  const C = await import("./sign-in-code");
  const te = (typedEmail ?? "").trim().toLowerCase();
  // the address typed beside the code (a code the office sent), else the one this browser asked a code for
  const email = (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(te) && te.length <= 200 ? te : null) ?? await C.getPending("staff"), code = C.cleanCode(typed);
  if (!email) return "Enter your email address first.";
  if (code.length !== 6) return "Type the 6-digit code from the email.";
  const { ip, ua } = await clientInfo();
  const r = await withSchool(async (q) => {
    const c = (await q<{ id: string; code_hash: string; attempts: number; user_id: string }>(`select c.id, c.code_hash, c.attempts, c.user_id from sign_in_codes c join users u on u.id = c.user_id
      where c.email = $1 and c.kind = 'staff' and c.used_at is null and c.expires_at > now() and u.role = 'teacher' and u.disabled_at is null order by c.created_at desc limit 1`, [email]))[0];
    if (!c || c.attempts >= C.MAX_TRIES) return { error: "That code has expired. Send a new one below." };
    if (!C.sameHash(c.code_hash, C.hashCode(c.id, code))) {
      await q(`update sign_in_codes set attempts = attempts + 1, used_at = case when attempts + 1 >= $2 then now() else used_at end where id = $1`, [c.id, C.MAX_TRIES]);
      const left = C.MAX_TRIES - c.attempts - 1;
      return { error: left > 0 ? `That code isn’t right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Send a new one below." };
    }
    await q(`update sign_in_codes set used_at = now() where id = $1`, [c.id]);
    const token = randomBytes(32).toString("base64url");
    await q(`insert into staff_sessions (school_id, user_id, token_hash, expires_at, ip, user_agent)
             values (current_school(), $1, $2, now() + make_interval(hours => $3), $4, $5)`, [c.user_id, sha256(token), keep ? TEACHER_SESSION_HOURS : 12, ip, ua]);
    await q(`update users set last_sign_in_at = now() where id = $1`, [c.user_id]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'sign_in', 'user', $1, '{"by":"email code"}')`, [c.user_id]);
    return { token };
  });
  if ("error" in r) return r.error ?? "That didn’t work.";
  (await cookies()).set(await sessionCookie(), r.token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin", ...(keep ? { maxAge: TEACHER_SESSION_HOURS * 3600 } : {}) });
  await C.clearPending("staff");
  return null;
}

/** The button on the emailed link's page: signs the teacher in on this device. False when the link is used up or too old. */
/** 27 Nov: the office makes a sign-in link for a teacher (to send another way, e.g. WhatsApp, when the email doesn't arrive).
 *  Works once, for 24 hours. Teachers only (admins sign in with their password). */
export async function makeStaffLinkFor(adminId: string, userId: string, base: string): Promise<{ url?: string; error?: string }> {
  const token = randomBytes(32).toString("base64url");
  return withSchool(async (q) => {
    const u = (await q<{ id: string; role: string; name: string }>(`select id, role::text, name from users where id = $1 and disabled_at is null`, [userId]))[0];
    if (!u) return { error: "That person wasn’t found." };
    if (u.role !== "teacher") return { error: "Admins sign in with their password." };
    await q(`insert into staff_links (school_id, user_id, token_hash, ip, expires_at) values (current_school(), $1, $2, 'office', now() + interval '24 hours')`, [u.id, sha256(token)]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'staff_link_made', 'user', null, $2)`, [adminId, JSON.stringify({ for: u.name })]);
    return { url: `${base}/admin/login/link?t=${token}` };
  });
}

export async function redeemStaffLink(token: string): Promise<boolean> {
  if (!token || token.length > 100) return false;
  const { ip, ua } = await clientInfo();
  const t = await withSchool(async (q) => {
    const l = (await q<{ user_id: string }>(`update staff_links k set used_at = now() from users u
      where k.token_hash = $1 and k.purpose = 'sign_in' and k.used_at is null and k.expires_at > now() and u.id = k.user_id and u.role = 'teacher' and u.disabled_at is null
      returning k.user_id`, [sha256(token)]))[0];
    if (!l) return null;
    const token2 = randomBytes(32).toString("base64url");
    await q(`insert into staff_sessions (school_id, user_id, token_hash, expires_at, ip, user_agent)
             values (current_school(), $1, $2, now() + make_interval(hours => $3), $4, $5)`, [l.user_id, sha256(token2), TEACHER_SESSION_HOURS, ip, ua]);
    await q(`update users set last_sign_in_at = now() where id = $1`, [l.user_id]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), $1, 'sign_in', 'user', $1, '{"by":"email link"}')`, [l.user_id]);
    return token2;
  });
  if (!t) return false;
  (await cookies()).set(await sessionCookie(), t, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin", maxAge: TEACHER_SESSION_HOURS * 3600 });
  return true;
}

/** The signed-in member of staff, or null. */
export async function currentStaff(): Promise<Staff | null> {
  const token = (await cookies()).get(await sessionCookie())?.value;
  if (!token || token.length > 100) return null;
  const rows = await withSchool((q) => q<Staff>(`
    with s as (update staff_sessions set last_seen_at = now() where token_hash = $1 and expires_at > now() returning user_id)
    select u.id, u.name, u.email::text, u.role::text from s join users u on u.id = s.user_id
    where u.role in ('school_admin', 'teacher') and u.disabled_at is null`, [sha256(token)]));
  return rows[0] ?? null;
}

/** For admin pages and actions: the signed-in admin, or a redirect (teachers go to their own page). */
export async function requireStaff(): Promise<Staff> {
  const s = await currentStaff();
  if (!s) redirect("/admin/login");
  if (s.role !== "school_admin") redirect("/admin/teacher");
  return s;
}
/** Any signed-in member of staff (admin or teacher). */
export async function requireSignedIn(): Promise<Staff> {
  const s = await currentStaff();
  if (!s) redirect("/admin/login");
  return s;
}

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(await sessionCookie())?.value;
  if (token) await withSchool((q) => q(`delete from staff_sessions where token_hash = $1`, [sha256(token)]));
  jar.delete({ name: await sessionCookie(), path: "/admin" });
}

/** True until the school's first admin password has been set. */
export async function needsSetup(): Promise<boolean> {
  const r = await withSchool((q) => q<{ n: number }>(`select count(*)::int as n from users where role = 'school_admin' and password_hash is not null`));
  return r[0].n === 0;
}

/** First-time setup: creates (or claims) the school admin account. Needs the ADMIN_SETUP_KEY set in Vercel. */
export async function setUpFirstAdmin(key: string, name: string, email: string, password: string): Promise<string | null> {
  const want = process.env.ADMIN_SETUP_KEY || "";
  if (want.length < 16) return "Setup is switched off. Add an ADMIN_SETUP_KEY (16 characters or more) in Vercel first.";
  const a = Buffer.from(sha256(key)), b = Buffer.from(sha256(want));
  if (!timingSafeEqual(a, b)) return "That setup key isn’t right.";
  if (password.length < MIN_PASSWORD) return `Use a password of at least ${MIN_PASSWORD} characters.`;
  const hash = await hashPassword(password);
  return withSchool(async (q) => {
    const done = await q<{ n: number }>(`select count(*)::int as n from users where role = 'school_admin' and password_hash is not null`);
    if (done[0].n > 0) return "An admin account already exists. Sign in instead.";
    const claimed = await q<{ id: string }>(`
      update users set name = $1, email = $2, password_hash = $3
      where id = (select id from users where role = 'school_admin' order by created_at limit 1) returning id`, [name, email, hash]);
    const id = claimed[0]?.id ?? (await q<{ id: string }>(`insert into users (school_id, email, name, role, password_hash)
      values (current_school(), $2, $1, 'school_admin', $3) returning id`, [name, email, hash]))[0].id;
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, 'admin_setup', 'user', $1)`, [id]);
    return null;
  });
}

/** Forgotten password: a school admin sets a new one with the ADMIN_SETUP_KEY from Vercel (no email needed). Signs out every session. */
export async function resetAdminWithKey(key: string, email: string, password: string): Promise<string | null> {
  const want = process.env.ADMIN_SETUP_KEY || "";
  if (want.length < 16) return "Password reset is switched off. Add an ADMIN_SETUP_KEY (16 characters or more) in Vercel → Settings → Environment Variables, redeploy, then try again.";
  if (!timingSafeEqual(Buffer.from(sha256(key)), Buffer.from(sha256(want)))) return "That setup key isn’t right.";
  if (password.length < MIN_PASSWORD) return `Use a password of at least ${MIN_PASSWORD} characters.`;
  const hash = await hashPassword(password);
  return withSchool(async (q) => {
    const u = await q<{ id: string }>(`update users set password_hash = $2 where lower(email::text) = lower($1) and role = 'school_admin' and disabled_at is null returning id`, [email, hash]);
    if (!u[0]) return "There’s no school admin with that email.";
    await q(`delete from staff_sessions where user_id = $1`, [u[0].id]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, 'password_reset_with_key', 'user', $1)`, [u[0].id]);
    return null;
  });
}

// ---------- 27 Nov: forgotten password, by email (Alfonso: Leanne's "Forgotten your password?" showed the setup-key page) ----------
/** "Forgotten your password?": an admin is emailed a link to set a new password (works once, for an hour); a teacher,
 *  who has no password, gets their usual sign-in link. The page answers the same way whatever the email. */
export async function sendPasswordReset(email: string, base: string): Promise<string | null> {
  email = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return "Enter your email address.";
  const role = (await withSchool((q) => q<{ role: string }>(`select role::text from users where lower(email::text) = $1 and role in ('school_admin', 'teacher') and disabled_at is null limit 1`, [email])))[0]?.role;
  if (role === "teacher") return sendStaffLink(email, base);
  const { ip } = await clientInfo();
  const r = await withSchool(async (q) => {
    const [n] = await q<{ e: number; i: number }>(`select count(*) filter (where email = $1)::int as e, count(*) filter (where ip = $2)::int as i
      from staff_link_requests where created_at > now() - interval '15 minutes'`, [email, ip]);
    if (n.e >= 5 || n.i >= 20) return "busy" as const;
    await q(`insert into staff_link_requests (school_id, email, ip) values (current_school(), $1, $2)`, [email, ip]);
    const u = (await q<{ id: string; name: string }>(`select id, name from users where lower(email::text) = $1 and role = 'school_admin' and disabled_at is null limit 1`, [email]))[0];
    if (!u) return null;
    const token = randomBytes(32).toString("base64url");
    await q(`insert into staff_links (school_id, user_id, token_hash, ip, expires_at, purpose) values (current_school(), $1, $2, $3, now() + make_interval(mins => $4), 'reset')`,
      [u.id, sha256(token), ip, RESET_MINUTES]);
    const school = (await q<{ name: string }>(`select name from schools where id = current_school()`))[0]?.name ?? "OH-SO ED";
    return { name: u.name, school, token };
  });
  if (r === "busy") return "Too many tries. Please wait 15 minutes and try again.";
  if (!r) return null;
  const first = (r.name || "").split(" ")[0] || "there";
  const { sendOne } = await import("./email");
  const res = await sendOne([{ name: r.name, email }], `Set a new password for ${r.school}`,
    `Hello ${first},\n\nSomeone asked to reset the password for your ${r.school} admin account. Use this link to choose a new one. It works once, for the next hour:\n\n${base}/admin/reset/new?t=${r.token}\n\nIf it wasn’t you, you can ignore this email: your password hasn’t changed.\n\n${r.school}`, { tag: "staff-password-reset" });
  await withSchool((q) => q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id, detail) values (current_school(), null, 'password_reset_email', 'user', null, $1)`,
    [JSON.stringify({ email, ok: res.ok, held: !!(res as { held?: boolean }).held, error: res.error ?? null })])).catch(() => null);
  return null;
}
/** Is this reset link still usable? (For the page, before the form is filled in.) */
export async function resetLinkOk(token: string): Promise<boolean> {
  if (!token || token.length > 100) return false;
  return (await withSchool((q) => q<{ ok: boolean }>(`select exists (select 1 from staff_links k join users u on u.id = k.user_id where k.token_hash = $1 and k.purpose = 'reset'
    and k.used_at is null and k.expires_at > now() and u.role = 'school_admin' and u.disabled_at is null) as ok`, [sha256(token)])).catch(() => [{ ok: false }]))[0]?.ok ?? false;
}
/** Set the new password from an emailed reset link. Uses the link up and signs out every device. Returns the account's email. */
export async function resetWithLink(token: string, password: string): Promise<{ email?: string; error?: string }> {
  if (password.length < MIN_PASSWORD) return { error: `Use a password of at least ${MIN_PASSWORD} characters.` };
  if (!token || token.length > 100) return { error: "That link isn’t right. Ask for a new one." };
  const hash = await hashPassword(password);
  return withSchool(async (q) => {
    const l = (await q<{ user_id: string; email: string }>(`update staff_links k set used_at = now() from users u
      where k.token_hash = $1 and k.purpose = 'reset' and k.used_at is null and k.expires_at > now() and u.id = k.user_id and u.role = 'school_admin' and u.disabled_at is null
      returning k.user_id, u.email::text as email`, [sha256(token)]))[0];
    if (!l) return { error: "That link has expired or was already used. Ask for a new one." };
    await q(`update users set password_hash = $2 where id = $1`, [l.user_id, hash]);
    await q(`delete from staff_sessions where user_id = $1`, [l.user_id]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, 'password_reset_by_email', 'user', $1)`, [l.user_id]);
    return { email: l.email };
  });
}

/** Changing your own password signs out every other session. */
export async function changePassword(userId: string, current: string, next: string): Promise<string | null> {
  if (next.length < MIN_PASSWORD) return `Use a password of at least ${MIN_PASSWORD} characters.`;
  const hash = await hashPassword(next);
  const token = (await cookies()).get(await sessionCookie())?.value || "";
  return withSchool(async (q) => {
    const u = await q<{ password_hash: string }>(`select password_hash from users where id = $1`, [userId]);
    if (!(await checkPassword(current, u[0]?.password_hash ?? null))) return "Your current password isn’t right.";
    await q(`update users set password_hash = $2 where id = $1`, [userId, hash]);
    await q(`delete from staff_sessions where user_id = $1 and token_hash <> $2`, [userId, sha256(token)]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, 'password_changed', 'user', $1)`, [userId]);
    return null;
  });
}

// ---------- invitations ----------
const INVITE_DAYS = 7;
export type InviteInfo = { id: string; name: string; email: string; role: string; expired: boolean; used: boolean };

/** Creates an invite and returns the one-time token for the link (shown to the inviting admin once). */
export async function createInvite(by: string, name: string, email: string, role: "school_admin" | "teacher", teacherId: string | null): Promise<{ token?: string; error?: string }> {
  return withSchool(async (q) => {
    const existing = await q<{ role: string; has_pw: boolean; disabled: boolean }>(
      `select role::text, password_hash is not null as has_pw, disabled_at is not null as disabled from users where email = $1`, [email]);
    if (existing[0]?.has_pw && !existing[0].disabled && (existing[0].role === role || existing[0].role === "school_admin"))
      return { error: "That person already has an account with this access." };
    await q(`update staff_invites set revoked_at = now() where email = $1 and accepted_at is null and revoked_at is null`, [email]);
    const token = randomBytes(32).toString("base64url");
    await q(`insert into staff_invites (school_id, email, name, role, teacher_id, token_hash, invited_by, expires_at)
             values (current_school(), $1, $2, $3::user_role, $4, $5, $6, now() + make_interval(days => $7))`,
      [email, name, role, teacherId, sha256(token), by, INVITE_DAYS]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, detail) values (current_school(), $1, 'invite', 'user', $2)`,
      [by, JSON.stringify({ email, role })]);
    return { token };
  });
}

export async function getInvite(token: string): Promise<InviteInfo | null> {
  if (!token || token.length > 100) return null;
  const r = await withSchool((q) => q<InviteInfo>(`select id, name, email::text, role::text, expires_at < now() as expired,
      (accepted_at is not null or revoked_at is not null) as used from staff_invites where token_hash = $1`, [sha256(token)]));
  return r[0] ?? null;
}

/** Accepting an invite: sets the password on the person's account (creating it if needed). */
export async function acceptInvite(token: string, password: string): Promise<{ email?: string; error?: string }> {
  if (password.length < MIN_PASSWORD) return { error: `Use a password of at least ${MIN_PASSWORD} characters.` };
  const hash = await hashPassword(password);
  return withSchool(async (q) => {
    const inv = (await q<{ id: string; name: string; email: string; role: string; teacher_id: string | null; ok: boolean }>(
      `select id, name, email::text, role::text, teacher_id, (expires_at > now() and accepted_at is null and revoked_at is null) as ok
       from staff_invites where token_hash = $1 for update`, [sha256(token)]))[0];
    if (!inv || !inv.ok) return { error: "This invitation link has expired or has already been used. Ask for a new one." };
    let userId: string | undefined;
    if (inv.teacher_id) {   // an existing teacher record: give its user account this email and password
      userId = (await q<{ id: string }>(`update users u set email = $2, name = $3, password_hash = $4, disabled_at = null,
          role = case when u.role = 'school_admin' then u.role else $5::user_role end
        from teachers t where t.id = $1 and u.id = t.user_id returning u.id`, [inv.teacher_id, inv.email, inv.name, hash, inv.role]))[0]?.id;
    }
    if (!userId) {
      userId = (await q<{ id: string }>(`update users set password_hash = $2, disabled_at = null, name = $3,
          role = case when role = 'school_admin' then role else $4::user_role end where email = $1 returning id`, [inv.email, hash, inv.name, inv.role]))[0]?.id;
    }
    if (!userId) {
      userId = (await q<{ id: string }>(`insert into users (school_id, email, name, role, password_hash) values (current_school(), $1, $2, $3::user_role, $4) returning id`,
        [inv.email, inv.name, inv.role, hash]))[0].id;
    }
    if (inv.role === "teacher" && !inv.teacher_id) {
      await q(`insert into teachers (school_id, user_id) select current_school(), $1 where not exists (select 1 from teachers where user_id = $1)`, [userId]);
    }
    await q(`update staff_invites set accepted_at = now() where id = $1`, [inv.id]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, entity_id) values (current_school(), $1, 'invite_accepted', 'user', $1)`, [userId]);
    return { email: inv.email };
  });
}

// ---------- "Viewing as": an admin can see the teacher area exactly as one teacher sees it ----------
export const VIEWAS_COOKIE = "ose_viewas";
export type Viewer = Staff & { viewing?: boolean; realName?: string; realEmail?: string };
/** For teacher-area pages: the signed-in teacher, or the teacher an admin is viewing as. */
export async function requireViewer(): Promise<Viewer> {
  const me = await requireSignedIn();
  if (me.role !== "school_admin") return me;
  const pv = (await headers()).get("x-ose-preview") ?? "";   // 26 Nov: Page styles' preview of the teacher dashboard
  const v = pv.startsWith("t:") ? pv : (await cookies()).get(VIEWAS_COOKIE)?.value ?? "";
  const id = v.startsWith("t:") ? v.slice(2) : "";
  if (!/^[0-9a-f-]{36}$/.test(id)) return me;
  const t = (await withSchool((q) => q<Staff>(`select u.id, u.name, u.email::text, 'teacher' as role from users u join teachers t on t.user_id = u.id
    where u.id = $1 and u.disabled_at is null and t.archived_at is null`, [id])))[0];
  return t ? { ...t, viewing: true, realName: me.name, realEmail: me.email } : me;
}

/** The demo school: an admin of the real school goes straight in (a matching demo admin and session are made). Only for schools marked is_demo. */
export async function enterDemo(me: Staff): Promise<boolean> {
  const { ip, ua } = await clientInfo();
  const token = randomBytes(32).toString("base64url");
  const ok = await withSchool(async (q) => {
    const [s] = await q<{ is_demo: boolean }>(`select is_demo from schools where id = current_school()`);
    if (!s?.is_demo) return false;
    const u = (await q<{ id: string }>(`select id from users where lower(email::text) = lower($1)`, [me.email]))[0]
      ?? (await q<{ id: string }>(`insert into users (school_id, email, name, role) values (current_school(), $1, $2, 'school_admin') returning id`, [me.email, me.name]))[0];
    await q(`update users set role = 'school_admin', disabled_at = null where id = $1`, [u.id]);
    await q(`insert into staff_sessions (school_id, user_id, token_hash, expires_at, ip, user_agent) values (current_school(), $1, $2, now() + make_interval(hours => $3), $4, $5)`, [u.id, sha256(token), SESSION_HOURS, ip, ua]);
    return true;
  });
  if (ok) (await cookies()).set(await sessionCookie(), token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin", maxAge: SESSION_HOURS * 3600 });
  return ok;
}

/** OH-SO EdTech's public demo: anyone can look round the demo school as "Demo visitor", with no password.
 *  Only ever for the demo school (checked here), which never emails, charges or posts. */
export const DEMO_VISITOR = { email: "visitor@demo.ohsoedtech.com", name: "Demo visitor" };
export const isDemoVisitor = (email: string | null | undefined) => (email ?? "").toLowerCase() === DEMO_VISITOR.email;
export async function startVisitorSession(): Promise<boolean> {
  const { ip, ua } = await clientInfo();
  const token = randomBytes(32).toString("base64url");
  const ok = await withSchool(async (q) => {
    const [s] = await q<{ is_demo: boolean }>(`select is_demo from schools where id = current_school()`);
    if (!s?.is_demo) return false;
    const u = (await q<{ id: string }>(`select id from users where lower(email::text) = $1`, [DEMO_VISITOR.email]))[0]
      ?? (await q<{ id: string }>(`insert into users (school_id, email, name, role) values (current_school(), $1, $2, 'school_admin') returning id`, [DEMO_VISITOR.email, DEMO_VISITOR.name]))[0];
    await q(`update users set role = 'school_admin', disabled_at = null where id = $1`, [u.id]);
    await q(`insert into staff_sessions (school_id, user_id, token_hash, expires_at, ip, user_agent) values (current_school(), $1, $2, now() + make_interval(hours => 4), $3, $4)`, [u.id, sha256(token), ip, ua]);
    return true;
  });
  if (ok) (await cookies()).set(await sessionCookie(), token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin", maxAge: 4 * 3600 });
  return ok;
}
