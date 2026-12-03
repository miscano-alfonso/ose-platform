import "server-only";
import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { withSchool } from "./db";
import { currentStaff } from "./auth";

// 3 Dec (Alfonso): whiteboards. A signed-in teacher (or admin) owns boards in subject folders and their own folders; a guest
// (no account) owns boards through a browser cookie, deleted 30 days after the last change. Shared links: "can view" and
// "can edit", each switched on and off by the owner. Saves carry the board's version so two people can't overwrite each
// other unseen (the later save is refused and that person reloads).
export const GUEST_COOKIE = "ose_wb_guest";
export const GUEST_DAYS = 30;
const MAX_BYTES = 1_500_000;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export type Owner = { kind: "user"; id: string; name: string; role: string } | { kind: "guest"; key: string };
export type Folder = { id: string; name: string; boards: number };
export type Subject = { id: string; name: string; colour: string };
export type BoardRow = { id: string; title: string; folder_id: string | null; subject_id: string | null; updated_at: string; created_at: string; deleted_at: string | null;
  view_on: boolean; edit_on: boolean; data: unknown };
export type Access = { id: string; title: string; data: unknown; version: number; role: "owner" | "edit" | "view"; view_on: boolean; edit_on: boolean;
  view_token: string | null; edit_token: string | null; owner_kind: "user" | "guest"; subject: string | null };

/** Who is asking: the signed-in staff member, else the guest cookie (made when `create` is true). */
export async function whoAmI(create = false): Promise<Owner | null> {
  const me = await currentStaff().catch(() => null);
  if (me) return { kind: "user", id: me.id, name: me.name, role: me.role };
  const jar = await cookies();
  let g = jar.get(GUEST_COOKIE)?.value;
  if (!g && create) { g = randomBytes(24).toString("base64url"); jar.set(GUEST_COOKIE, g, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 365 * 86400 }); }
  return g && /^[A-Za-z0-9_-]{20,60}$/.test(g) ? { kind: "guest", key: sha(g) } : null;
}
const own = (o: Owner) => o.kind === "user" ? { col: "owner_user_id", val: o.id } : { col: "owner_guest", val: o.key };

/** Guests' boards (and empty guest folders) go 30 days after their last change; boards in the bin go after 30 days. */
async function tidy() {
  await withSchool(async (q) => {
    await q(`delete from whiteboards where (owner_guest is not null and updated_at < now() - make_interval(days => $1)) or (deleted_at is not null and deleted_at < now() - interval '30 days')`, [GUEST_DAYS]);
    await q(`delete from wb_folders f where owner_guest is not null and created_at < now() - make_interval(days => $1) and not exists (select 1 from whiteboards b where b.folder_id = f.id)`, [GUEST_DAYS]);
  }).catch(() => null);
}

/** The teacher's subjects (from the classes they teach); an admin who teaches nothing gets every subject with classes. */
async function subjectsFor(o: Owner): Promise<Subject[]> {
  if (o.kind !== "user") return [];
  return withSchool(async (q) => {
    const mine = await q<Subject>(`select distinct sj.id, coalesce(sj.short_name, sj.name) as name, coalesce(sj.colour, '#8494c2') as colour from course_groups g
      join subjects sj on sj.id = g.subject_id join teachers t on t.id = g.teacher_id where t.user_id = $1 order by 2`, [o.id]);
    if (mine.length || o.role !== "school_admin") return mine;
    return q<Subject>(`select distinct sj.id, coalesce(sj.short_name, sj.name) as name, coalesce(sj.colour, '#8494c2') as colour from course_groups g join subjects sj on sj.id = g.subject_id order by 2`);
  });
}

export async function listAll(o: Owner) {
  await tidy();
  const { col, val } = own(o);
  const [boards, folders] = await withSchool(async (q) => [
    await q<BoardRow>(`select id, title, folder_id, subject_id, updated_at::text, created_at::text, deleted_at::text, view_on, edit_on,
        jsonb_build_object('els', coalesce(data->'els', '[]'::jsonb), 'frames', coalesce(data->'frames', '[]'::jsonb)) as data
      from whiteboards where ${col} = $1 order by updated_at desc limit 500`, [val]),
    await q<Folder>(`select f.id, f.name, (select count(*)::int from whiteboards b where b.folder_id = f.id and b.deleted_at is null) as boards from wb_folders f where ${col} = $1 order by lower(f.name)`, [val]),
  ] as const);
  return { boards, folders, subjects: await subjectsFor(o), owner: o.kind === "user" ? { kind: "user" as const, name: o.name } : { kind: "guest" as const, days: GUEST_DAYS } };
}

const clean = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
async function ownsFolder(o: Owner, id: string | null) {
  if (!id) return true; const { col, val } = own(o);
  return (await withSchool((q) => q(`select 1 from wb_folders where id = $1 and ${col} = $2`, [id, val]))).length > 0;
}
async function ownsSubject(o: Owner, id: string | null) { return !id || (await subjectsFor(o)).some((s) => s.id === id); }
const uuid = (x: unknown) => typeof x === "string" && /^[0-9a-f-]{36}$/.test(x) ? x : null;

/** The owner's actions on boards and folders. Returns an error message, or the result. */
export async function act(o: Owner, b: Record<string, unknown>): Promise<{ error?: string; id?: string }> {
  const { col, val } = own(o), id = uuid(b.id), a = String(b.action ?? "");
  const mine = async () => !!id && (await withSchool((q) => q(`select 1 from whiteboards where id = $1 and ${col} = $2`, [id, val]))).length > 0;
  if (a === "create" || a === "duplicate") {
    const folder = uuid(b.folder), subject = uuid(b.subject);
    if (!(await ownsFolder(o, folder)) || !(await ownsSubject(o, subject))) return { error: "That folder isn’t yours." };
    if (a === "duplicate" && !(await mine())) return { error: "That board wasn’t found." };
    if (JSON.stringify(b.template ?? {}).length > MAX_BYTES) return { error: "That template is too big." };
    const n = (await withSchool((q) => q<{ n: number }>(`select count(*)::int as n from whiteboards where ${col} = $1 and deleted_at is null`, [val])))[0].n;
    if (n >= (o.kind === "guest" ? 50 : 1000)) return { error: "You’ve reached the number of boards you can keep. Delete some first." };
    const [r] = await withSchool((q) => a === "duplicate"
      ? q<{ id: string }>(`insert into whiteboards (school_id, ${col}, folder_id, subject_id, title, data) select school_id, ${col}, folder_id, subject_id, left('Copy of ' || title, 120), data from whiteboards where id = $1 returning id`, [id])
      : q<{ id: string }>(`insert into whiteboards (school_id, ${col}, folder_id, subject_id, title, data) values (current_school(), $1, $2, $3, $4, $5) returning id`,
        [val, folder, subject, clean(b.title, 120) || "Untitled board", JSON.stringify(cleanData((b.template ?? {}) as { els?: unknown; frames?: unknown }))]));
    return { id: r.id };
  }
  if (a === "rename" || a === "move" || a === "delete" || a === "restore" || a === "purge" || a === "share") {
    if (!(await mine())) return { error: "That board wasn’t found." };
    if (a === "rename") { const t = clean(b.title, 120); if (!t) return { error: "Give the board a name." }; await withSchool((q) => q(`update whiteboards set title = $2, updated_at = now() where id = $1`, [id, t])); }
    if (a === "move") { const folder = uuid(b.folder), subject = uuid(b.subject);
      if (!(await ownsFolder(o, folder)) || !(await ownsSubject(o, subject))) return { error: "That folder isn’t yours." };
      await withSchool((q) => q(`update whiteboards set folder_id = $2, subject_id = $3 where id = $1`, [id, folder, subject])); }
    if (a === "delete") await withSchool((q) => q(`update whiteboards set deleted_at = now() where id = $1`, [id]));
    if (a === "restore") await withSchool((q) => q(`update whiteboards set deleted_at = null, updated_at = now() where id = $1`, [id]));
    if (a === "purge") await withSchool((q) => q(`delete from whiteboards where id = $1 and deleted_at is not null`, [id]));
    if (a === "share") await withSchool((q) => q(`update whiteboards set view_on = coalesce($2, view_on), edit_on = coalesce($3, edit_on) where id = $1`,
      [id, typeof b.view === "boolean" ? b.view : null, typeof b.edit === "boolean" ? b.edit : null]));
    if (a === "share" && b.reset) await withSchool((q) => q(`update whiteboards set view_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), edit_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') where id = $1`, [id]));
    return { id: id! };
  }
  if (a === "folder_create") { const name = clean(b.name, 80); if (!name) return { error: "Give the folder a name." };
    const [r] = await withSchool((q) => q<{ id: string }>(`insert into wb_folders (school_id, ${col}, name) values (current_school(), $1, $2) returning id`, [val, name])); return { id: r.id }; }
  if (a === "folder_rename" || a === "folder_delete") {
    const fid = uuid(b.folder); if (!fid || !(await ownsFolder(o, fid))) return { error: "That folder wasn’t found." };
    if (a === "folder_rename") { const name = clean(b.name, 80); if (!name) return { error: "Give the folder a name." }; await withSchool((q) => q(`update wb_folders set name = $2 where id = $1`, [fid, name])); }
    else await withSchool((q) => q(`delete from wb_folders where id = $1`, [fid]));   // its boards stay, out of the folder
    return { id: fid };
  }
  return { error: "Unknown action." };
}

/** Open a board: by id (the owner) or by a shared link's token. */
export async function openBoard(o: Owner | null, ref: { id?: string | null; token?: string | null }): Promise<Access | null> {
  const r = (await withSchool((q) => q<Access & { owner_user_id: string | null; owner_guest: string | null; vt: string; et: string; deleted_at: string | null }>(`
    select b.id, b.title, b.data, b.version, b.view_on, b.edit_on, b.view_token as vt, b.edit_token as et, b.owner_user_id, b.owner_guest, b.deleted_at,
      (select coalesce(sj.short_name, sj.name) from subjects sj where sj.id = b.subject_id) as subject
    from whiteboards b where ${ref.token ? "(b.view_token = $1 or b.edit_token = $1)" : "b.id = $1"}`, [ref.token ?? uuid(ref.id) ?? "00000000-0000-0000-0000-000000000000"])))[0];
  if (!r || r.deleted_at) return null;
  const isOwner = !!o && (o.kind === "user" ? r.owner_user_id === o.id : r.owner_guest === o.key);
  const role: Access["role"] | null = isOwner ? "owner" : ref.token && r.et === ref.token && r.edit_on ? "edit" : ref.token && r.vt === ref.token && (r.view_on || r.edit_on) ? "view" : null;
  if (!role) return null;
  return { id: r.id, title: r.title, data: r.data, version: r.version, role, view_on: r.view_on, edit_on: r.edit_on, view_token: isOwner ? r.vt : null, edit_token: isOwner ? r.et : null,
    owner_kind: r.owner_user_id ? "user" : "guest", subject: r.subject };
}

// Only what the editor draws, with safe values: a shared "can edit" link can send anything.
const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? Math.max(-1e6, Math.min(1e6, Math.round(n * 10) / 10)) : d; };
const col = (c: unknown, d = "ink") => typeof c === "string" && (c === "ink" || /^#[0-9a-f]{3,8}$/i.test(c)) ? c : d;
const txt = (v: unknown, n: number) => String(v ?? "").slice(0, n);
export function cleanData(d: { els?: unknown; frames?: unknown }) {
  const els: Record<string, unknown>[] = [];
  for (const e of (Array.isArray(d.els) ? d.els : []).slice(0, 5000) as Record<string, unknown>[]) {
    if (!e || typeof e !== "object") continue;
    if (e.t === "path" && Array.isArray(e.p)) els.push({ t: "path", c: col(e.c), w: Math.min(40, Math.max(1, num(e.w, 4))), ...(e.hl ? { hl: true } : {}),
      p: (e.p as unknown[]).slice(0, 4000).filter(Array.isArray).map((q) => [num((q as unknown[])[0]), num((q as unknown[])[1])]) });
    else if (e.t === "rect" || e.t === "ellipse" || e.t === "arrow") els.push({ t: e.t, x: num(e.x), y: num(e.y), w: num(e.w), h: num(e.h), c: col(e.c) });
    else if (e.t === "note") els.push({ t: "note", x: num(e.x), y: num(e.y), w: Math.max(60, num(e.w, 160)), h: Math.max(40, num(e.h, 110)), c: col(e.c, "#f7e27a") === "ink" ? "#f7e27a" : col(e.c, "#f7e27a"), s: txt(e.s, 2000), ...(e.by ? { by: txt(e.by, 60) } : {}) });
    else if (e.t === "text") els.push({ t: "text", x: num(e.x), y: num(e.y), s: txt(e.s, 500) });
  }
  const frames = ((Array.isArray(d.frames) ? d.frames : []).slice(0, 200) as Record<string, unknown>[]).filter((f) => f && typeof f === "object")
    .map((f) => ({ name: txt(f.name, 80) || "Frame", x: num(f.x), y: num(f.y), w: Math.max(40, num(f.w, 400)), h: Math.max(40, num(f.h, 300)) }));
  return { els, frames };
}

/** Save a board's content (owner or "can edit" link). Refused with the latest if someone else saved since `version`. */
export async function saveBoard(o: Owner | null, ref: { id?: string | null; token?: string | null }, data: unknown, version: number, title?: string):
  Promise<{ ok: true; version: number } | { ok: false; error: string; latest?: Access }> {
  const acc = await openBoard(o, ref);
  if (!acc || acc.role === "view") return { ok: false, error: "You can’t change this board." };
  const d = data as { els?: unknown; frames?: unknown };
  if (!d || !Array.isArray(d.els) || !Array.isArray(d.frames ?? [])) return { ok: false, error: "That board couldn’t be read." };
  const json = JSON.stringify(cleanData(d));
  if (json.length > MAX_BYTES) return { ok: false, error: "This board is too big to save. Remove some pictures or drawings." };
  const t = acc.role === "owner" && title ? clean(title, 120) : "";
  const r = await withSchool((q) => q<{ version: number }>(`update whiteboards set data = $2, version = version + 1, updated_at = now()${t ? ", title = $4" : ""} where id = $1 and version = $3 returning version`,
    t ? [acc.id, json, version, t] : [acc.id, json, version]));
  if (!r.length) return { ok: false, error: "Someone else changed this board.", latest: (await openBoard(o, ref)) ?? undefined };
  return { ok: true, version: r[0].version };
}
