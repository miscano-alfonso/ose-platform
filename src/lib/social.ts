import "server-only";
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { withSchool } from "./db";
import { whiteRoundel } from "./roundels";
import { emailReady, sendHtml } from "./email";
import { getCourses, type Course } from "./data";

// Admin → Social: drafts for every platform, pictures, the content calendar, posting to the Facebook Page and Instagram,
// and "Upcoming moments" found on the web by Claude. A port of the Giles CMS social section to this site:
// Giles "books" are our courses and workshops; the cover is the teacher's photo (or the workshop picture);
// the museum partner is the teacher.

type Q = <R = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<R[]>;
export class SocialError extends Error { constructor(msg: string, public status = 400) { super(msg); } }
const fail = (msg: string, status = 400): never => { throw new SocialError(msg, status); };

// ---------- the items to post about ----------
export type SocialItem = {
  id: string; kind: "course" | "workshop"; title: string; subtitle: string; summary: string; partner: string; cover: string; tileColor: string;
  status: "space" | "next" | "full" | "workshop"; pubDate: string; category: string; subject: string; specs: string; topics: string[]; link: string; places: number | null; price: string; level?: string; times?: string;
};
const plain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/[*_#>`]/g, "").replace(/\s+/g, " ").trim();
const list = (a: string[]) => a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];

export async function socialItems(): Promise<SocialItem[]> {
  const [courses, pages, workshops] = await Promise.all([
    getCourses().catch((): Course[] => []),
    withSchool((q) => q<{ slug: string; intro: string | null; topics: { title: string; text: string }[]; exam_board: string | null }>(`select slug, intro, topics, exam_board from course_pages where published`)).catch(() => []),
    withSchool((q) => q<{ slug: string; title: string; summary: string | null; starts_at: string; minutes: number; price_pence: number; level: string | null; subject: string | null; colour: string | null;
      teacher: string | null; photo: string | null; image_url: string | null; places_left: number | null }>(`
      select w.slug, w.title, w.summary, to_char(w.starts_at at time zone 'Europe/London', 'YYYY-MM-DD"T"HH24:MI') as starts_at, w.minutes, w.price_pence,
             l.name as level, sj.name as subject, sj.colour, u.name as teacher,
             case when t.photo is not null then '/teacher-photo/' || t.slug else t.photo_asset end as photo, w.image_url,
             case when w.capacity is null then null else greatest(w.capacity - (select count(*) from workshop_bookings b where b.workshop_id = w.id and b.status <> 'cancelled'), 0)::int end as places_left
      from workshops w left join levels l on l.id = w.level_id left join subjects sj on sj.id = w.subject_id
      left join teachers t on t.id = w.teacher_id left join users u on u.id = t.user_id
      where w.status = 'published' and w.starts_at > now() order by w.starts_at`)).catch(() => []),
  ]);
  const page = new Map(pages.map((p) => [p.slug, p]));
  const bySlug = new Map<string, Course[]>();
  for (const c of courses) { if (!bySlug.has(c.page_slug)) bySlug.set(c.page_slug, []); bySlug.get(c.page_slug)!.push(c); }
  const out: SocialItem[] = [];
  for (const [slug, gs] of bySlug) {
    const now = gs.filter((g) => !g.is_next), next = gs.filter((g) => g.is_next);
    const space = now.filter((g) => g.bookable && !g.is_full);
    const status: SocialItem["status"] = space.length ? "space" : next.length ? "next" : "full";
    const lead = (status === "space" ? space : status === "next" ? next : gs).find((g) => g.teacher) ?? gs[0];
    const p = page.get(slug);
    const topics = (p?.topics ?? []).map((t) => plain(t.title)).filter(Boolean).slice(0, 14); // all of them, so Moments can judge the link (20 Dec)
    const intro = plain(p?.intro ?? "");
    const summary = (intro ? intro.split(/(?<=[.!?])\s+/).slice(0, 3).join(" ") : `Live online ${lead.level} ${lead.short_subject || lead.subject} lessons for home-educated students, in small classes with a qualified subject specialist.`)
      + (topics.length ? ` Topics include ${list(topics.slice(0, 4))}.` : "");
    const lessons = lead.lessons_per_week === 1 ? "1 lesson a week" : `${lead.lessons_per_week} lessons a week`;
    const DAYS = ["", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
    const tg = status === "space" ? space : status === "next" ? next : gs;
    const times = list([...new Set(tg.flatMap((g) => (g.slots ?? []).map((x) => `${DAYS[x.d] ?? ""} ${String(x.t).slice(0, 5)}`.trim())))].slice(0, 6));
    const places = space.length ? Math.min(...space.map((g) => g.places_left ?? 99)) : null;
    out.push({
      id: slug.replace("/", "."), kind: "course", title: `${lead.level} ${lead.short_subject || lead.subject}`, subtitle: p?.exam_board ? `${p.exam_board}` : "", summary: summary.slice(0, 700),
      partner: lead.teacher ?? "", cover: lead.teacher_photo ?? "", tileColor: lead.colour || "#8494c2", status,
      pubDate: status === "next" ? next[0].year_start : "", category: lead.level, subject: lead.subject,
      specs: [lessons, `${lead.course_years}-year course`, p?.exam_board ?? ""].filter(Boolean).join(" · "), topics, link: `/courses/${slug}`, places: places === 99 ? null : places,
      price: lead.course_total_pence ? `£${(lead.course_total_pence / 100).toFixed(2).replace(/\.00$/, "")}${lead.course_years > 1 ? ` for ${lead.course_years} years` : " a year"}` : "",
      level: lead.level, times,
    });
  }
  for (const w of workshops) {
    out.push({
      id: "w." + w.slug, kind: "workshop", title: w.title, subtitle: [w.level, w.subject].filter(Boolean).join(" "), summary: plain(w.summary ?? "").slice(0, 700),
      partner: w.teacher ?? "", cover: w.image_url || w.photo || "", tileColor: w.colour || "#0f1747", status: "workshop", pubDate: w.starts_at.slice(0, 10),
      category: "Workshop", subject: w.subject ?? "", specs: [`${w.minutes} minutes`, w.price_pence ? `£${(w.price_pence / 100).toFixed(2).replace(/\.00$/, "")}` : "Free"].join(" · "),
      topics: [], link: "/other-services#workshops", places: w.places_left, price: w.price_pence ? `£${(w.price_pence / 100).toFixed(2).replace(/\.00$/, "")}` : "Free",
    });
  }
  return out;
}
export const validItemId = (s: unknown): s is string => typeof s === "string" && /^[a-z0-9][a-z0-9._-]{0,118}$/.test(s);

// ---------- small settings (social_kv) ----------
async function kvGet<T>(key: string, q?: Q): Promise<T | null> {
  const run = async (qq: Q) => (await qq<{ value: T }>(`select value from social_kv where key = $1`, [key]))[0]?.value ?? null;
  return q ? run(q) : withSchool(run);
}
async function kvSet(key: string, value: unknown, q?: Q) {
  const run = (qq: Q) => value === null ? qq(`delete from social_kv where key = $1`, [key])
    : qq(`insert into social_kv (school_id, key, value) values (current_school(), $1, $2::jsonb) on conflict (school_id, key) do update set value = excluded.value, updated_at = now()`, [key, JSON.stringify(value)]);
  if (q) await run(q); else await withSchool(run);
}

/** The site's own address, for links in posts and emails (remembered from the last admin visit, for the weekly job). */
export async function siteBase(origin?: string): Promise<string> {
  const env = (process.env.SITE_URL || "").replace(/\/$/, "");
  if (env) return env;
  if (origin) { const prev = await kvGet<string>("base").catch(() => null); if (prev !== origin) await kvSet("base", origin).catch(() => {}); return origin; }
  return (await kvGet<string>("base").catch(() => null)) || "";
}
export const siteGated = () => !!process.env.SITE_PASSWORD;

// ---------- Meta (Facebook Page and Instagram) ----------
const GRAPH_VER = "v25.0";
const GRAPH = () => (process.env.SOCIAL_GRAPH_URL || `https://graph.facebook.com/${GRAPH_VER}/`).replace(/\/?$/, "/");
const META_SCOPES = "pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management";
type MetaPage = { id: string; name: string; token: string; picture: string; ig: { id: string; username: string; picture: string } | null };
type MetaCfg = { appId?: string; appSecret?: string; configId?: string; pages?: MetaPage[]; pageId?: string; userToken?: string; by?: string; at?: string; pending?: { state: string; email: string; exp: number } };
export const metaCfg = async () => (await kvGet<MetaCfg>("meta")) ?? {};
const saveMeta = (c: MetaCfg) => kvSet("meta", c);
const metaPage = (c: MetaCfg) => (c.pages ?? []).find((p) => p.id === c.pageId && p.token) ?? null;
export const metaRedirect = (base: string) => `${base}/admin/social-api?action=metacallback`;

type GraphRes = Record<string, unknown> & { __error?: string; __code?: number };
async function graph(method: string, path: string, params: Record<string, unknown> = {}, token?: string, secret?: string): Promise<GraphRes> {
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) p[k] = Array.isArray(v) ? JSON.stringify(v) : String(v);
  if (token) { p.access_token = token; if (secret) p.appsecret_proof = createHmac("sha256", secret).update(token).digest("hex"); }
  let url = GRAPH() + path.replace(/^\//, "");
  const body = new URLSearchParams();
  if (method === "GET" || method === "DELETE") url += (url.includes("?") ? "&" : "?") + new URLSearchParams(p).toString();
  else for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach((x, i) => body.append(`${k}[${i}]`, String(x))); else if (v !== undefined && v !== null) body.append(k, String(v));
  }
  if (method !== "GET" && method !== "DELETE") { if (p.access_token) body.set("access_token", p.access_token); if (p.appsecret_proof) body.set("appsecret_proof", p.appsecret_proof); }
  let res: Response;
  try { res = await fetch(url, { method, body: method === "GET" || method === "DELETE" ? undefined : body, signal: AbortSignal.timeout(60000) }); }
  catch (e) { return { __error: "Couldn’t reach Facebook: " + String((e as Error).message || e) }; }
  const j = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (res.status >= 400 || j.error) {
    const e = (j.error ?? {}) as { error_user_msg?: string; message?: string; code?: number };
    let msg = e.error_user_msg || e.message || `unexpected reply (${res.status})`;
    if (e.code === 190) msg = "The Facebook connection has expired or was removed. Reconnect under Connect to Social. (" + msg + ")";
    return { __error: msg, __code: e.code ?? res.status };
  }
  return j;
}

export async function metaStatus(base: string) {
  const c = await metaCfg(); const pg = metaPage(c);
  return {
    hasApp: !!(c.appId && c.appSecret), appId: c.appId ?? "", configId: c.configId ?? "", connected: !!pg,
    page: pg ? { id: pg.id, name: pg.name, picture: pg.picture } : null,
    ig: pg?.ig ? { username: pg.ig.username, picture: pg.ig.picture } : null,
    pages: (c.pages ?? []).map((p) => ({ id: p.id, name: p.name, ig: p.ig?.username ?? "" })),
    by: c.by ?? "", at: c.at ?? "", redirectUri: metaRedirect(base), canEdit: true, gated: siteGated(),
  };
}
export async function metaConfigSave(b: Record<string, unknown>) {
  const c = await metaCfg();
  if (b.forget) { await kvSet("meta", null); return; }
  if (b.disconnect) { delete c.pages; delete c.pageId; delete c.userToken; delete c.by; delete c.at; await saveMeta(c); return; }
  if (b.pageId !== undefined) {
    if (!(c.pages ?? []).some((p) => p.id === String(b.pageId))) fail("Choose one of your Pages.");
    c.pageId = String(b.pageId); await saveMeta(c); return;
  }
  const id = String(b.appId ?? "").replace(/\D/g, ""), sec = String(b.appSecret ?? "").trim();
  if (id.length < 8) fail("Paste the App ID from your Meta app (numbers only).");
  if (!sec && (c.appId !== id || !c.appSecret)) fail("Paste the App Secret too.");
  if (sec && !/^[a-f0-9]{32}$/i.test(sec)) fail("That doesn’t look like an App Secret. It’s 32 letters and numbers, under App settings › Basic.");
  if (sec) {
    const t = await graph("GET", "oauth/access_token", { client_id: id, client_secret: sec, grant_type: "client_credentials" });
    if (t.__error) fail("Meta didn’t accept that App ID and Secret: " + t.__error);
  }
  const n: MetaCfg = c.appId === id ? c : {};
  n.appId = id; if (sec) n.appSecret = sec;
  n.configId = String(b.configId ?? "").replace(/\D/g, "");
  await saveMeta(n);
}
export async function metaLoginUrl(base: string, email: string): Promise<string> {
  const c = await metaCfg();
  if (!c.appId || !c.appSecret) fail("Add the App ID and App Secret under Connect to Social first.");
  const state = randomBytes(16).toString("hex");
  c.pending = { state, email, exp: Date.now() + 15 * 60000 }; await saveMeta(c);
  const q = new URLSearchParams({ client_id: c.appId!, redirect_uri: metaRedirect(base), state, response_type: "code" });
  if (c.configId) q.set("config_id", c.configId); else q.set("scope", META_SCOPES);
  return `${process.env.SOCIAL_DIALOG_URL || `https://www.facebook.com/${GRAPH_VER}/dialog/oauth`}?${q}`;
}
/** Facebook sends the browser back here: swap the code for a long-lived token and keep the Page tokens. Returns an error message or null. */
export async function metaCallback(base: string, sp: URLSearchParams): Promise<string | null> {
  const c = await metaCfg(); const pend = c.pending; delete c.pending;
  const given = sp.get("state") || "";
  if (!pend || given.length !== pend.state.length || !timingSafeEqual(Buffer.from(given), Buffer.from(pend.state)) || Date.now() > pend.exp) { await saveMeta(c); return "That link has expired. Go back to Social and press Connect again."; }
  if (sp.get("error")) { await saveMeta(c); return "Facebook said: " + (sp.get("error_description") || sp.get("error") || "").slice(0, 200) + ". Nothing was changed."; }
  const t = await graph("GET", "oauth/access_token", { client_id: c.appId, client_secret: c.appSecret, redirect_uri: metaRedirect(base), code: sp.get("code") || "" });
  if (!t.access_token) { await saveMeta(c); return "Facebook didn’t complete the sign-in: " + (t.__error ?? "no token") + "."; }
  const l = await graph("GET", "oauth/access_token", { grant_type: "fb_exchange_token", client_id: c.appId, client_secret: c.appSecret, fb_exchange_token: String(t.access_token) });
  const ut = String(l.access_token ?? t.access_token);
  const acc = await graph("GET", "me/accounts", { fields: "id,name,access_token,tasks,picture{url},instagram_business_account{id,username,profile_picture_url}", limit: 100 }, ut, c.appSecret);
  if (acc.__error) { await saveMeta(c); return "Couldn’t list your Facebook Pages: " + acc.__error; }
  const pages: MetaPage[] = [];
  for (const p of (acc.data as Record<string, any>[] | undefined) ?? []) { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!p.access_token) continue;
    const ig = p.instagram_business_account;
    pages.push({ id: String(p.id), name: String(p.name ?? ""), token: String(p.access_token), picture: String(p.picture?.data?.url ?? ""),
      ig: ig ? { id: String(ig.id), username: String(ig.username ?? ""), picture: String(ig.profile_picture_url ?? "") } : null });
  }
  if (!pages.length) { await saveMeta(c); return "Facebook didn’t share any Pages. Press Connect again and, when Facebook asks, tick the OH-SO ED Page (and its Instagram account)."; }
  c.pages = pages; c.userToken = ut; c.by = pend.email; c.at = new Date().toISOString();
  if (!pages.some((p) => p.id === c.pageId)) c.pageId = (pages.find((p) => p.ig) ?? pages[0]).id;
  await saveMeta(c);
  return null;
}

// ---------- pictures for posting ----------
export async function saveImage(buf: Buffer): Promise<string> {
  if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) fail("Pictures for posting must be JPEGs.");
  if (buf.length > 8 * 1024 * 1024) fail("That picture is over 8MB.");
  return (await withSchool((q) => q<{ id: string }>(`insert into social_images (school_id, data) values (current_school(), $1) returning id`, [buf])))[0].id;
}
export async function getImage(id: string): Promise<Buffer | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return (await withSchool((q) => q<{ data: Buffer }>(`select data from social_images where id = $1`, [id])))[0]?.data ?? null;
}
const imgId = (p: string) => (p.match(/^\/social-img\/([0-9a-f-]{36})\.jpg$/) || [])[1] ?? null;

// ---------- posts made from here ----------
type Channel = { status: "posted" | "scheduled" | "processing" | "failed" | "cancelled"; postId?: string; photoId?: string; container?: string; url?: string; at?: string; error?: string };
export type SocialPost = { id: string; created: string; by: string; text: string; igText: string; link: string; image: string; images: string[]; bookId: string; at: string | null;
  channels: Record<string, Channel>; stats: Record<string, Record<string, number>> | null; statsAt: string | null };
const POST_COLS = `id, created_at::text as created, created_by as by, text, ig_text as "igText", link, image, images, item_id as "bookId", post_at::text as at, channels, stats, stats_at::text as "statsAt"`;
export const listPosts = () => withSchool((q) => q<SocialPost>(`select ${POST_COLS} from social_posts order by created_at desc limit 200`));

async function igFinish(ig: Channel, page: MetaPage, secret: string | undefined, wait = 20) {
  const igid = page.ig?.id ?? "";
  for (let t = 0; t <= wait; t += 3) {
    const s = await graph("GET", ig.container!, { fields: "status_code,status" }, page.token, secret);
    if (s.__error) { ig.status = "failed"; ig.error = s.__error; return; }
    const sc = String(s.status_code ?? "");
    if (sc === "FINISHED") break;
    if (sc === "ERROR" || sc === "EXPIRED") { ig.status = "failed"; ig.error = `Instagram couldn’t use the picture (${s.status ?? sc}).`; return; }
    if (t + 3 > wait) { ig.status = "processing"; return; }
    await new Promise((r) => setTimeout(r, 3000));
  }
  const p = await graph("POST", `${igid}/media_publish`, { creation_id: ig.container }, page.token, secret);
  if (p.__error) { ig.status = "failed"; ig.error = p.__error; return; }
  ig.postId = String(p.id); ig.status = "posted"; ig.at = new Date().toISOString(); delete ig.error;
  const m = await graph("GET", ig.postId, { fields: "permalink" }, page.token, secret);
  if (m.permalink) ig.url = String(m.permalink);
}
async function igStart(ig: Channel, post: { igText: string; image: string; images: string[] }, page: MetaPage, secret: string | undefined, base: string) {
  const igid = page.ig?.id ?? ""; let c: GraphRes;
  if (post.images.length > 1) {
    const kids: string[] = [];
    for (const im of post.images) {
      const k = await graph("POST", `${igid}/media`, { image_url: base + im, is_carousel_item: "true" }, page.token, secret);
      if (k.__error) { ig.status = "failed"; ig.error = k.__error; return; }
      kids.push(String(k.id));
    }
    await new Promise((r) => setTimeout(r, 2000));
    c = await graph("POST", `${igid}/media`, { media_type: "CAROUSEL", children: kids.join(","), caption: post.igText }, page.token, secret);
  } else c = await graph("POST", `${igid}/media`, { image_url: base + post.image, caption: post.igText }, page.token, secret);
  if (c.__error) { ig.status = "failed"; ig.error = c.__error; return; }
  ig.container = String(c.id);
  await igFinish(ig, page, secret);
}

export async function createPost(b: Record<string, unknown>, by: string, base: string) {
  const c = await metaCfg(); const pg = metaPage(c); if (!pg) fail("Connect Facebook first (Connect to Social, top right).");
  const page = pg!;
  const text = String(b.text ?? "").replace(/\r/g, "").trim(), igText = String(b.igText ?? text).replace(/\r/g, "").trim(), link = String(b.link ?? "").trim();
  if (link && !/^https?:\/\/\S+$/i.test(link)) fail("The link should start with https://");
  const toFb = !!b.facebook, toIg = !!b.instagram;
  if (!toFb && !toIg) fail("Choose Facebook, Instagram or both.");
  if (toIg && !page.ig?.id) fail("This Page has no Instagram business account linked to it.");
  const imgs = (Array.isArray(b.images) ? b.images : []).map((x) => String(x).trim()).filter(Boolean);
  if (imgs.length > 10) fail("Up to 10 pictures in a carousel.");
  const img = imgs[0] ?? String(b.image ?? "").trim();
  for (const x of [...imgs, img].filter(Boolean)) if (!imgId(x)) fail("That picture wasn’t prepared for posting. Choose it again.");
  const multi = imgs.length > 1;
  if (toIg && !img) fail("Instagram needs a picture.");
  if (!text && !img && !link) fail("Write something first.");
  if (toIg && [...igText].length > 2200) fail("The Instagram caption is over 2,200 characters.");
  if (toIg && (igText.match(/(^|\s)#\w/gu) ?? []).length > 30) fail("Instagram allows up to 30 hashtags.");
  if (text.length > 20000) fail("That’s too long for a post.");
  let at: string | null = null;
  if (b.when && b.when !== "now") {
    const ts = Date.parse(String(b.when)); if (!ts) fail("Choose the date and time.");
    const now = Date.now();
    if (toFb && (ts < now + 600000 || ts > now + 29 * 86400000)) fail("Facebook schedules posts from 10 minutes to 29 days ahead.");
    if (ts < now + 120000) fail("Choose a time at least a few minutes ahead.");
    if (ts > now + 180 * 86400000) fail("Choose a date in the next six months.");
    at = new Date(ts).toISOString();
  }
  const post = { text, igText, link, image: img, images: multi ? imgs : [], bookId: validItemId(b.bookId) ? b.bookId : "", at, channels: {} as Record<string, Channel> };
  const sec = c.appSecret;
  if (toFb) {
    let fb: Channel = { status: "failed" };
    const sched = at ? { published: "false", scheduled_publish_time: String(Math.floor(Date.parse(at) / 1000)) } : {};
    const cap = text + (link && !text.includes(link) ? "\n\n" + link : "");
    if (multi) {
      const att: string[] = []; let err = "";
      for (const x of imgs) {
        const r = await graph("POST", `${page.id}/photos`, { url: base + x, published: "false", ...(at ? { temporary: "true" } : {}) }, page.token, sec);
        if (r.__error) { err = r.__error; break; } att.push(JSON.stringify({ media_fbid: String(r.id) }));
      }
      if (!err) { const r = await graph("POST", `${page.id}/feed`, { message: cap, attached_media: att, ...sched }, page.token, sec); if (!r.__error) fb = { status: at ? "scheduled" : "posted", postId: String(r.id) }; else fb.error = r.__error; }
      else fb.error = err;
    } else if (img) {
      const r = await graph("POST", `${page.id}/photos`, { url: base + img, caption: cap, ...sched }, page.token, sec);
      if (!r.__error) fb = { status: at ? "scheduled" : "posted", postId: String(r.post_id ?? r.id), photoId: String(r.id) }; else fb.error = r.__error;
    } else {
      const r = await graph("POST", `${page.id}/feed`, { message: text || undefined, link: link || undefined, ...sched }, page.token, sec);
      if (!r.__error) fb = { status: at ? "scheduled" : "posted", postId: String(r.id) }; else fb.error = r.__error;
    }
    if (fb.status === "posted") { fb.at = new Date().toISOString(); const u = await graph("GET", fb.postId!, { fields: "permalink_url" }, page.token, sec); if (u.permalink_url) fb.url = String(u.permalink_url); }
    post.channels.facebook = fb;
  }
  if (toIg) { const ig: Channel = { status: "scheduled" }; if (!at) await igStart(ig, post, page, sec, base); post.channels.instagram = ig; }
  const okAny = Object.values(post.channels).some((x) => x.status !== "failed");
  let saved: SocialPost | null = null;
  if (okAny) saved = (await withSchool((q) => q<SocialPost>(`insert into social_posts (school_id, created_by, text, ig_text, link, image, images, item_id, post_at, channels)
    values (current_school(), $1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb) returning ${POST_COLS}`, [by, text, igText, link, img, post.images, post.bookId, at, JSON.stringify(post.channels)])))[0];
  return { post: saved ?? { ...post, id: "", created: new Date().toISOString(), by, stats: null, statsAt: null }, saved: okAny };
}

/** Scheduled Instagram posts (Instagram has no scheduling of its own) and Facebook ones whose time has come. */
export async function runDue(budget = 1): Promise<boolean> {
  const c = await metaCfg(); const page = metaPage(c); if (!page) return false;
  const base = await siteBase(); if (!base) return false;
  const posts = await withSchool((q) => q<SocialPost>(`select ${POST_COLS} from social_posts where channels::text ~ '"(scheduled|processing)"' order by post_at`));
  let done = 0, changed = false;
  for (const p of posts) {
    const ig = p.channels.instagram, fb = p.channels.facebook; let did = false;
    if (ig && done < budget && ((ig.status === "scheduled" && p.at && Date.parse(p.at) <= Date.now()) || ig.status === "processing")) {
      if (ig.status === "processing" && ig.container) await igFinish(ig, page, c.appSecret, 6); else await igStart(ig, p, page, c.appSecret, base);
      done++; did = true;
    }
    if (fb && fb.status === "scheduled" && p.at && Date.parse(p.at) <= Date.now() - 60000) {
      const r = await graph("GET", fb.postId!, { fields: "is_published,permalink_url" }, page.token, c.appSecret);
      if (r.is_published) { fb.status = "posted"; fb.at = p.at; if (r.permalink_url) fb.url = String(r.permalink_url); did = true; }
      else if (r.__error && Date.parse(p.at) < Date.now() - 3600000) { fb.status = "failed"; fb.error = r.__error; did = true; }
    }
    if (did) { changed = true; await withSchool((q) => q(`update social_posts set channels = $2::jsonb where id = $1`, [p.id, JSON.stringify(p.channels)])); }
  }
  return changed;
}
/** Likes, comments and shares, at most every 10 minutes per post. */
export async function refreshStats() {
  const c = await metaCfg(); const page = metaPage(c); if (!page) return;
  const posts = await withSchool((q) => q<SocialPost>(`select ${POST_COLS} from social_posts where stats_at is null or stats_at < now() - interval '10 minutes' order by created_at desc limit 25`));
  for (const p of posts) {
    const fb = p.channels.facebook, ig = p.channels.instagram; const stats = { ...(p.stats ?? {}) }; let did = false;
    if (fb?.status === "posted" && fb.postId) {
      const r = await graph("GET", fb.postId, { fields: "permalink_url,shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)" }, page.token, c.appSecret) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
      if (!r.__error) { stats.facebook = { reactions: +(r.reactions?.summary?.total_count ?? 0), comments: +(r.comments?.summary?.total_count ?? 0), shares: +(r.shares?.count ?? 0) }; if (r.permalink_url) fb.url = r.permalink_url; did = true; }
    }
    if (ig?.status === "posted" && ig.postId) {
      const r = await graph("GET", ig.postId, { fields: "permalink,like_count,comments_count" }, page.token, c.appSecret);
      if (!r.__error) { stats.instagram = { likes: +(r.like_count ?? 0), comments: +(r.comments_count ?? 0) }; did = true; }
    }
    if (did) await withSchool((q) => q(`update social_posts set stats = $2::jsonb, stats_at = now(), channels = $3::jsonb where id = $1`, [p.id, JSON.stringify(stats), JSON.stringify(p.channels)]));
  }
}
export async function cancelPost(id: string) {
  const c = await metaCfg(); const page = metaPage(c);
  const p = (await withSchool((q) => q<SocialPost>(`select ${POST_COLS} from social_posts where id::text = $1`, [id])))[0];
  if (!p) fail("That post wasn’t found.");
  for (const ch of ["facebook", "instagram"]) {
    const x = p.channels[ch]; if (x?.status !== "scheduled") continue;
    if (ch === "facebook" && page) { const r = await graph("DELETE", x.photoId ?? x.postId!, {}, page.token, c.appSecret); if (r.__error) fail("Facebook wouldn’t cancel it: " + r.__error); }
    x.status = "cancelled";
  }
  await withSchool((q) => q(`update social_posts set channels = $2::jsonb where id = $1`, [p.id, JSON.stringify(p.channels)]));
  return p;
}
export async function removePost(id: string) {
  const p = (await withSchool((q) => q<SocialPost>(`select ${POST_COLS} from social_posts where id::text = $1`, [id])))[0];
  if (p && Object.values(p.channels).some((x) => x.status === "scheduled" || x.status === "processing")) fail("Cancel the scheduled post first.");
  await withSchool((q) => q(`delete from social_posts where id::text = $1`, [id]));
}

// ---------- the content calendar ----------
const PLATFORMS = ["instagram", "facebook", "linkedin", "x", "threads", "bluesky"];
const PLAN_COLS = `id, created_at::text as created, created_by as by, status, platform, to_char(plan_date, 'YYYY-MM-DD') as date, item_id as "bookId", text, link, size, posted_at::text as "postedAt", url`;
export const listPlan = () => withSchool((q) => q(`select ${PLAN_COLS} from social_plan order by plan_date`));
export async function savePlan(b: Record<string, unknown>, by: string) {
  return withSchool(async (q) => {
    const id = typeof b.id === "string" && /^[0-9a-f-]{36}$/.test(b.id) ? b.id : null;
    const cur = id ? (await q<Record<string, unknown>>(`select ${PLAN_COLS} from social_plan where id = $1`, [id]))[0] : null;
    if (id && !cur) fail("That planned post wasn’t found.");
    const p: Record<string, unknown> = cur ? { ...cur } : { status: "planned" };
    if (b.platform !== undefined) { if (!PLATFORMS.includes(String(b.platform))) fail("Choose a platform."); p.platform = b.platform; }
    if (b.date !== undefined) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date))) fail("Choose a date."); p.date = b.date; }
    if (b.bookId !== undefined) p.bookId = validItemId(b.bookId) ? b.bookId : "";
    if (b.text !== undefined) p.text = String(b.text).replace(/\r/g, "").slice(0, 5000);
    if (b.link !== undefined) p.link = String(b.link).trim().slice(0, 500);
    if (b.size !== undefined) p.size = ["square", "portrait", "story", "landscape"].includes(String(b.size)) ? b.size : "square";
    let postedAt: string | null = (p.postedAt as string) ?? null;
    if (b.status !== undefined) {
      p.status = b.status === "posted" ? "posted" : "planned";
      if (p.status === "posted") { postedAt = new Date().toISOString(); const u = String(b.url ?? "").trim(); p.url = /^https?:\/\/\S+$/i.test(u) ? u.slice(0, 500) : ""; }
      else { postedAt = null; p.url = ""; }
    }
    if (!p.platform || !p.date) fail("Choose a platform and a date.");
    const vals = [p.status, p.platform, p.date, p.bookId ?? "", p.text ?? "", p.link ?? "", p.size ?? "square", postedAt, p.url ?? ""];
    const r = id ? await q(`update social_plan set status=$2, platform=$3, plan_date=$4, item_id=$5, text=$6, link=$7, size=$8, posted_at=$9, url=$10 where id = $1 returning ${PLAN_COLS}`, [id, ...vals])
      : await q(`insert into social_plan (school_id, created_by, status, platform, plan_date, item_id, text, link, size, posted_at, url) values (current_school(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning ${PLAN_COLS}`, [by, ...vals]);
    return r[0];
  });
}
export const deletePlan = (id: string) => withSchool((q) => q(`delete from social_plan where id::text = $1`, [id]));

// ---------- the fun layer (21 Dec, post builder handover §7) ----------
const FUN_D = ["oval", "underline", "curly", "arrow", "rays", "sparkle", "burst", "bang", "squiggle", "wave", "heart", "tick", "star", "bubble", "flower", "swirl"];
const FUN_K = ["burst", "pill", "circle", "tag", "rosette", "ribbon", "stamp", "note"];
function cleanFun(L: unknown) {
  const n = (v: unknown, lo: number, hi: number, d: number) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d; };
  return (Array.isArray(L) ? L : []).slice(0, 12).flatMap((v) => {
    const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, ty = String(o.t);
    if (!["s", "d", "k"].includes(ty)) return [];
    const it: Record<string, unknown> = { t: ty, c: ["0", "1", "2", "w", "k"].includes(String(o.c)) ? String(o.c) : "0", x: n(o.x, 0, 1, .5), y: n(o.y, 0, 1, .5), s: n(o.s, .02, .8, .2), r: n(o.r, -180, 180, 0) };
    if (ty === "d") { if (!FUN_D.includes(String(o.k))) return []; it.k = String(o.k); if ([.6, 1, 1.8].includes(Number(o.w))) it.w = Number(o.w); }
    if (ty === "k") { if (!FUN_K.includes(String(o.k))) return []; it.k = String(o.k); }
    if (ty !== "d") it.txt = String(o.txt ?? "").replace(/[\x00-\x1F]/g, "").slice(0, 60);
    return [it];
  });
}
/** Six short phrases to hand-write on a post picture, in OH-SO ED's voice (Suggest words in the Fun layer panel). */
export async function funWords(context: string): Promise<string[]> {
  const c = await aiCfg(); if (!c.key) fail("Add the Anthropic API key first (Social › Connect to Social › AI searches).");
  const task = `Suggest 6 short phrases to hand-write over a social media picture for this post by OH-SO ED, a UK online school. Each 1 to 4 words and at most 22 characters, warm and encouraging, British English, no hashtags or emojis.\n\nThe post:\n${context.slice(0, 1500)}\n\nReply with JSON only: {"phrases": ["...", "..."]}`;
  const res = await callClaude({ model: c.model || "claude-sonnet-5-5", max_tokens: 400, system: "You write short, friendly copy for a school's social media and reply with JSON only.", messages: [{ role: "user", content: task }] }, c.key!);
  let txt = ""; for (const blk of res.content ?? []) if (blk.type === "text") txt += blk.text;
  let j: { phrases?: unknown } = {}; try { j = JSON.parse((txt.match(/\{[\s\S]*\}/) ?? ["{}"])[0]); } catch { /* none */ }
  return (Array.isArray(j.phrases) ? j.phrases : []).map((p) => String(p).replace(/[\x00-\x1F]/g, "").trim()).filter((p) => p && p.length <= 22 && p.split(/\s+/).length <= 4).slice(0, 6);
}

// ---------- picture template, handles ----------
export async function getTemplate() { return kvGet<Record<string, unknown>>("template"); }
export async function saveTemplate(inp: Record<string, unknown>) {
  const t: Record<string, unknown> = {};
  const en: Record<string, string[]> = { titleCase: ["typed", "sentence", "caps"], bg: ["book", "custom"], tone: ["auto", "dark", "light"], coverAlign: ["left", "center"], textAlign: ["top", "middle"], logo: ["auto", "white", "black", "brand", "uploaded", "none"], pos: ["top", "bottom"], side: ["left", "right"], logoSide: ["right", "left"] };
  for (const [k, ok] of Object.entries(en)) t[k] = ok.includes(String(inp[k])) ? inp[k] : ok[0];
  t.bgColor = /^#[0-9a-f]{6}$/i.test(String(inp.bgColor ?? "")) ? inp.bgColor : "#F3F4FA";
  for (const [k, lo, hi] of [["coverSize", 80, 115], ["titleSize", 70, 150], ["logoSize", 70, 180], ["v", 0, 9]] as const) t[k] = Math.max(lo, Math.min(hi, Math.round(Number(inp[k] ?? 100)) || 100));
  for (const k of ["shadow", "eyebrow", "subtitle", "partner", "url"]) t[k] = !!inp[k] && inp[k] !== "false";
  t.hang = inp.hang === undefined ? true : !!inp.hang && inp.hang !== "false";
  t.urlText = String(inp.urlText ?? "").replace(/[\x00-\x1F]/g, "").trim().slice(0, 60);
  // 21 Dec: the fun layer's font and three colours
  t.funFont = ["Caveat Brush", "Permanent Marker", "Kalam", "Yellowtail", "Pacifico", "Rock Salt", "Shadows Into Light", "@head"].includes(String(inp.funFont)) ? inp.funFont : "Caveat Brush";
  for (const [k, d] of [["fun1", "#CF65A6"], ["fun2", "#E3CD4B"], ["fun3", "#09A6FF"]] as const) t[k] = /^#[0-9a-f]{6}$/i.test(String(inp[k] ?? "")) ? inp[k] : d;
  t.funDefault = cleanFun(inp.funDefault); // the starting set for every new post: at most 12 elements, every value in range
  // 20 Dec (Social upgrade §1, §3): sizes for each format, and the "Title on the picture" template
  const FMTS = ["square", "portrait", "story", "landscape"];
  const num = (v: unknown, lo: number, hi: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : undefined; };
  const sizes = (raw: unknown, keys: [string, number, number][]) => {
    if (!raw || typeof raw !== "object") return null;
    const out: Record<string, Record<string, number>> = {};
    for (const f of FMTS) { const r = (raw as Record<string, Record<string, unknown>>)[f]; if (!r || typeof r !== "object") continue;
      const o: Record<string, number> = {}; for (const [k, lo, hi] of keys) { const n = num(r[k], lo, hi); if (n !== undefined) o[k] = n; } if (Object.keys(o).length) out[f] = o; }
    return Object.keys(out).length ? out : null;
  };
  t.sizes = sizes(inp.sizes, [["pic", 60, 140], ["title", 40, 400], ["label", 40, 400], ["slide", 40, 400]]);
  const ov = inp.over && typeof inp.over === "object" ? (inp.over as Record<string, unknown>) : null;
  if (ov) {
    const oen: Record<string, string[]> = { pos: ["bottom", "top"], align: ["auto", "left", "center", "right"], shade: ["soft", "strong", "none"], corner: ["logo", "icon", "none"], cpos: ["br", "bl", "tr", "tl"], logo: ["white", "auto", "black", "brand", "uploaded"] };
    const o: Record<string, unknown> = {};
    for (const [k, ok] of Object.entries(oen)) o[k] = ok.includes(String(ov[k])) ? ov[k] : ok[0];
    for (const k of ["eyebrow", "subtitle"]) o[k] = ov[k] === undefined ? true : !!ov[k] && ov[k] !== "false";
    o.logoSize = num(ov.logoSize, 70, 180) ?? 100;
    o.sizes = sizes(ov.sizes, [["title", 40, 300], ["label", 40, 300], ["sub", 40, 300]]);
    t.over = o;
  } else t.over = null;
  await kvSet("template", t);
  return t;
}
export async function getHandles() { return (await kvGet<Record<string, string>>("handles")) ?? {}; }
export async function saveHandle(partner: string, handles: string) {
  const p = partner.trim().slice(0, 160); if (!p) fail("No teacher.");
  const h = handles.replace(/[^@A-Za-z0-9._ ,]/g, "").split(/[\s,]+/).filter((x) => x && (x.indexOf("@") <= 0)).join(" "); // handles only, never an email address
  const all = await getHandles();
  if (!h) delete all[p]; else all[p] = h.slice(0, 200);
  await kvSet("handles", all);
}

// ---------- Claude: AI searches and Upcoming moments ----------
type AiCfg = { key?: string; model?: string };
const aiCfg = async () => (await kvGet<AiCfg>("ai")) ?? {};
export const aiReady = async () => !!(await aiCfg()).key;
export async function aiStatus() { const c = await aiCfg(); return { hasKey: !!c.key, keyEnd: c.key ? c.key.slice(-4) : "", model: c.model ?? "" }; }
export async function aiSave(b: Record<string, unknown>) {
  const c = await aiCfg();
  if (b.forget) { await kvSet("ai", null); return; }
  const key = String(b.key ?? "").trim();
  if (key) { if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key)) fail("That doesn’t look like an Anthropic API key. It starts sk-ant-."); c.key = key; }
  if (!c.key) fail("Paste the API key.");
  const m = String(b.model ?? "").trim(); c.model = /^[a-z0-9.-]{3,60}$/.test(m) ? m : undefined;
  await kvSet("ai", c);
}
const SYS = "You help the marketing team of OH-SO ED, a UK online school for home-educated secondary students (KS3, pre-GCSE, GCSE and A-Level courses taught live online by qualified subject specialists; Facebook /ohsoedonline). They post timely things: birthdays and anniversaries of authors, scientists, mathematicians, historical figures and events on the courses they teach, awareness days and weeks (World Book Day, British Science Week, Maths Week England and so on), exam-season dates (JCQ exam timetables, results days, private candidate entry deadlines), and home-education events, always leading back to a course or workshop.\n\nRules: use web search to check every fact and date; never invent or guess. Only include things you found a reliable source for, and give that source URL. Write openers in a warm, encouraging teacher's voice for parents and students, British spelling, 1-3 sentences, no hashtags, no emoji, no links in the text. Dates as YYYY-MM-DD. Reply with ONLY a JSON object, no other text.";
async function callClaude(body: Record<string, unknown>, key: string) {
  const res = await fetch(process.env.ANTHROPIC_API_URL || "https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(280000),
  }).catch((e) => fail("Couldn’t reach Claude: " + String((e as Error).message || e), 502));
  const j = await (res as Response).json().catch(() => ({})) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!(res as Response).ok) fail("Claude said: " + String(j?.error?.message ?? (res as Response).status), 502);
  return j;
}
async function socialAi(task: string, searches = 8): Promise<Record<string, unknown>> {
  const c = await aiCfg(); if (!c.key) fail("Add the Anthropic API key first (Connect to Social › AI searches).");
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
  const msgs: unknown[] = [{ role: "user", content: `Today is ${today}.\n\n${task}` }];
  const tools = [{ type: "web_search_20250305", name: "web_search", max_uses: searches }];
  let text = "";
  for (let i = 0; i < 4; i++) { // the API can pause a long search turn: send it back unchanged to continue
    const res = await callClaude({ model: c.model || "claude-sonnet-5-5", max_tokens: 6000, system: SYS, messages: msgs, tools }, c.key!);
    for (const blk of res.content ?? []) if (blk.type === "text") text += blk.text;
    if (res.stop_reason !== "pause_turn") break;
    msgs.push({ role: "assistant", content: res.content }); text = "";
  }
  const m = text.match(/\{[\s\S]*\}/); if (!m) fail("Claude didn’t return any suggestions. Try again.", 502);
  try { return JSON.parse(m![0]); } catch { return fail("Claude’s answer couldn’t be read. Try again.", 502); }
}
// ---------- Claude: first drafts for New post (Post designs → Build the post) ----------
const DRAFT_SYS = "You write social media posts for OH-SO ED, a UK online school for home-educated secondary students (KS3, pre-GCSE, GCSE and A-Level courses taught live online by qualified subject specialists). Voice: warm, upbeat, encouraging, like a friendly teacher talking to parents and students. British spelling. Use only the facts in the brief: never invent dates, names, prices, pay, deadlines or contact details. Where a needed detail is missing, write a short placeholder in square brackets, e.g. [closing date]. Reply with ONLY a JSON object, no other text.";
export async function draftPost(b: Record<string, unknown>) {
  const c = await aiCfg(); if (!c.key) fail("Add the Anthropic API key first (Social › Connect to Social › AI searches).");
  const s = (v: unknown, n: number) => String(v ?? "").replace(/[\x00-\x08\x0B-\x1F]/g, " ").trim().slice(0, n);
  const fields = (Array.isArray(b.fields) ? b.fields : []).slice(0, 12).map((f) => f as Record<string, unknown>)
    .map((f) => ({ k: s(f.k, 20), label: s(f.label, 60), example: s(f.def ?? f.hint, 160) })).filter((f) => /^[a-z0-9]+$/i.test(f.k));
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
  const task = `Today is ${today}.
Purpose of the post: ${s(b.purpose, 60)}
Picture design: ${s(b.template, 80)}
${s(b.context, 3000)}
Brief from the team:
${s(b.notes, 2000) || "(none: write a sensible general post for this purpose)"}

1. Words for the picture. Fill these fields, keeping each about as short as its example (they are drawn large on a square graphic; a few words each). Words in *stars* are drawn in a highlight colour: star one or two key words where the example does.
${fields.map((f) => `- "${f.k}" (${f.label})${f.example ? `, e.g. ${JSON.stringify(f.example)}` : ""}`).join("\n")}
2. "facebook": the Facebook post, 2-4 short paragraphs, ending with a clear next step (e.g. book, apply, get in touch). At most 2 emoji. No hashtags.
3. "instagram": the Instagram caption: the same message, a little shorter, then a blank line and 5-8 hashtags including #OHSOED #HomeEducation #HomeEd. Links can't be clicked on Instagram, so say "link in bio" instead of a URL.

Reply as {"fields": {${fields.map((f) => `"${f.k}": "…"`).join(", ")}}, "facebook": "…", "instagram": "…"}`;
  const res = await callClaude({ model: c.model || "claude-sonnet-5-5", max_tokens: 2000, system: DRAFT_SYS, messages: [{ role: "user", content: task }] }, c.key!);
  let text = ""; for (const blk of res.content ?? []) if (blk.type === "text") text += blk.text;
  const m = text.match(/\{[\s\S]*\}/); if (!m) fail("Claude didn’t return a draft. Try again.", 502);
  let j: Record<string, unknown>; try { j = JSON.parse(m![0]); } catch { return fail("Claude’s draft couldn’t be read. Try again.", 502); }
  const out: Record<string, string> = {}, fv = (j.fields ?? {}) as Record<string, unknown>;
  for (const f of fields) if (typeof fv[f.k] === "string") out[f.k] = s(fv[f.k], 300).replace(/\\n/g, "\n");
  return { fields: out, facebook: String(j.facebook ?? "").trim().slice(0, 3000), instagram: String(j.instagram ?? "").trim().slice(0, 2200) };
}
// ---------- Claude: drawings (SVG) for Build the post ----------
const DRAW_STYLES: Record<string, string> = {
  line: "a clean single-weight line drawing: strokes only (fill=\"none\"), stroke-width 5 to 7, round line caps and joins, no shading, no fills, generous white space, like a modern editorial line illustration",
  sketch: "a hand-drawn pencil sketch: loose, slightly wobbly strokes drawn two or three times with small offsets, light hatching for shade, stroke widths 1.5 to 4, no solid fills, like a sketchbook drawing",
  flat: "a flat vector illustration: simple shapes in 3 to 5 solid colours from the palette, no outlines, no gradients, no text, friendly and modern",
  icon: "one bold, simple icon: thick rounded strokes (stroke-width 14 to 18) and at most two flat colours from the palette, centred, instantly recognisable at small sizes",
};
export async function drawPicture(b: Record<string, unknown>) {
  const c = await aiCfg(); if (!c.key) fail("Add the Anthropic API key first (Social › Connect to Social › AI searches).");
  const what = String(b.prompt ?? "").replace(/[\x00-\x1F]/g, " ").trim().slice(0, 400);
  const post = String(b.post ?? "").replace(/[\x00-\x08\x0B-\x1F]/g, " ").trim().slice(0, 2500);
  if (!what && !post) fail("Say what to draw, or write the post first so Claude can pick a picture for it.");
  const style = DRAW_STYLES[String(b.style)] ? String(b.style) : "line";
  const ink = /^#[0-9a-f]{6}$/i.test(String(b.ink ?? "")) ? String(b.ink) : "#141a5c";
  const square = b.shape === "square", W = 1000, H = square ? 1000 : 750;
  const task = `${post ? `This picture goes with a social media post for OH-SO ED. Read the post and make the picture fit its message and audience (home-educating families and their teenagers):
"""
${post}
"""

` : ""}${what ? `Draw: ${what}` : "Choose one clear, simple subject that illustrates this post best (an object, scene or symbol, not people’s faces), and draw it."}
Style: ${DRAW_STYLES[style]}.
Colours: main ink ${ink}; palette for any fills: ${ink}, #e8338c (pink), #f2df4c (yellow), #63b3ea (sky blue), #ffffff. Plain white background (no background rectangle needed).
Canvas: an SVG with viewBox="0 0 ${W} ${H}", width="${W}" height="${H}". Keep everything inside the canvas with a margin of at least 60.
Rules: no text, letters or numbers anywhere in the picture; no <image>, <script>, <foreignObject>, external links or CSS imports; paths, lines, circles, ellipses, rects, polygons, polylines and groups only (filters and gradients are allowed if the style needs them). Draw real recognisable shapes with care, with enough detail to look professional.
Reply with ONLY the SVG, starting <svg and ending </svg>.`;
  const res = await callClaude({ model: c.model || "claude-sonnet-5-5", max_tokens: 16000, system: "You are an illustrator who draws in SVG for OH-SO ED, a UK online school. You reply with SVG code only.", messages: [{ role: "user", content: task }] }, c.key!);
  let text = ""; for (const blk of res.content ?? []) if (blk.type === "text") text += blk.text;
  const m = text.match(/<svg[\s\S]*<\/svg>/i); if (!m) fail("Claude didn’t return a drawing. Try again, or describe it a little differently.", 502);
  let svg = m![0];
  if (/<\s*(script|foreignObject|image|iframe|audio|video|use\b[^>]*href\s*=\s*["']?https?)/i.test(svg) || /\bon[a-z]+\s*=/i.test(svg) || /(href|src)\s*=\s*["']?\s*(https?:|javascript:|data:)/i.test(svg) || /@import|url\(\s*["']?(https?:|data:)/i.test(svg))
    fail("That drawing included something that isn’t allowed in a picture. Try again.", 502);
  if (!/xmlns=/.test(svg)) svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  if (svg.length > 400000) fail("That drawing was too big. Try a simpler description.", 502);
  return { svg, w: W, h: H };
}
export type Moment = { id: string; kind: string; date: string; title: string; opener: string; person: string; venue: string; city: string; starts: string; ends: string; url: string; bookId: string; addedAt?: string; why?: string; pic?: string; picAt?: string; picTry?: string; picErr?: string };
type Moments = { items: Moment[]; auto: boolean; emails: string[]; pages?: string[]; whyV?: number; dismissedItems?: Moment[]; scannedAt?: string; lastAuto?: string; by?: string; dismissed?: string[] };
const KINDS = ["fact", "birthday", "anniversary", "news", "exhibition", "event"];
function cleanSuggestion(x: Record<string, unknown>, ids: string[]): Moment | null {
  const s = (k: string, n = 300) => String(x[k] ?? "").replace(/[\x00-\x1F]/g, " ").trim().slice(0, n);
  const d = (k: string) => /^\d{4}-\d{2}-\d{2}$/.test(String(x[k] ?? "")) ? String(x[k]) : "";
  let url = s("url", 500); if (url && !/^https?:\/\/\S+$/i.test(url)) url = "";
  const out: Moment = { id: createHmac("md5", "m").update(JSON.stringify(x)).digest("hex").slice(0, 10), kind: KINDS.includes(String(x.kind)) ? String(x.kind) : "fact", date: d("date"),
    title: s("title", 140), opener: s("opener", 700), person: s("person", 120), venue: s("venue", 140), city: s("city", 80), starts: d("starts"), ends: d("ends"), url,
    bookId: ids.includes(String(x.bookId)) ? String(x.bookId) : "" };
  const why = s("why", 220); if (why) out.why = why;
  return out.opener || out.title ? out : null;
}
export async function findForItem(itemId: string, kind: string) {
  const it = (await socialItems()).find((x) => x.id === itemId); if (!it) fail("Choose a course or workshop.");
  const item = it!;
  const what = kind === "exhibition" ? "events and key dates: upcoming awareness days or weeks, exam dates and deadlines, competitions, webinars and events linked to this subject, with dates"
    : kind === "fact" ? "facts: upcoming or recent birthdays and death anniversaries (roughly the past 2 weeks to the next 10 weeks) of authors, scientists, mathematicians or historical figures this course covers, anniversaries of key works, discoveries or events, and recent news or new research about the subject"
    : "facts (birthdays, anniversaries, news about the subject) and events or key dates linked to it";
  const info = `Course: ${item.title}${item.subtitle ? `\nExam board / level: ${item.subtitle}` : ""}${item.partner ? `\nTeacher: ${item.partner}` : ""}\nSubject: ${item.subject}\nAbout: ${item.summary}${item.topics.length ? `\nTopics: ${item.topics.join("; ")}` : ""}`;
  const j = await socialAi(`Find timely hooks for an Instagram or Facebook post about this OH-SO ED ${item.kind}. Look for ${what}. Prefer things that are coming up soon or happened very recently.\n\nThe ${item.kind}:\n${info}\n\nReturn {"suggestions": [up to 5 items: {"kind": "birthday"|"anniversary"|"fact"|"news"|"exhibition"|"event", "date": the day it happens or starts (YYYY-MM-DD or ""), "title": short label, "person": person or subject, "opener": the opening text for the post, "venue": "", "city": "", "starts": "", "ends": "", "url": source, "why": one short sentence saying which topic or part of the course it links to}]}. Use "exhibition" or "event" for dated events. If you find nothing reliable, return {"suggestions": []}.`, 6);
  const out: Moment[] = [];
  for (const x of (j.suggestions as Record<string, unknown>[] | undefined) ?? []) { const c = x && typeof x === "object" ? cleanSuggestion({ ...x, bookId: item.id }, [item.id]) : null; if (c) out.push(c); }
  return out.slice(0, 6);
}
// ---------- 20 Dec (Social upgrade §9): more sources for Moments: PDFs (read in the browser, summarised here) and other pages to read ----------
export type Source = { id: string; name: string; title: string; summary: string; about: string; dates: string[]; pages: number; words: number; cover: string; added: string; by: string };
export async function sourcesList(): Promise<Source[]> { return (await kvGet<Source[]>("sources")) ?? []; }
function sampleText(t: string, room = 120000) { // the start, then evenly spaced passages, so a long document is covered end to end
  if (t.length <= room) return t;
  let o = t.slice(0, Math.floor(room * 0.4)); const n = 12, len = Math.floor(room * 0.6 / n), N = t.length;
  for (let i = 1; i <= n; i++) { const a = Math.floor(N * i / (n + 1)); o += "\n[…]\n" + t.slice(a, a + len); }
  return o;
}
export async function sourceAdd(b: Record<string, unknown>, by: string) {
  const name = String(b.name ?? "").replace(/[\\/<>]/g, "").trim().slice(0, 160) || "document.pdf";
  const text = String(b.text ?? "").replace(/\r/g, "").replace(/[ \t]+/g, " ").trim().slice(0, 400000);
  if (text.length < 200) fail("No text could be read from that PDF. If it’s a scan, it needs text recognition (OCR) first.");
  const pages = Math.max(1, Math.min(5000, Math.round(Number(b.pages) || 1))), words = text.split(/\s+/).filter(Boolean).length;
  const cover = /^\/social-img\/[0-9a-f-]{36}\.jpg$/.test(String(b.cover ?? "")) ? String(b.cover) : "";
  const guess = String(b.title ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ");
  let info: Record<string, unknown> = { title: guess };
  const c = await aiCfg();
  if (c.key) {
    try {
      const res = await callClaude({ model: c.model || "claude-sonnet-5-5", max_tokens: 2500, system: "You read documents for a school's social media team and reply with JSON only. Use only what the document says; never invent.",
        messages: [{ role: "user", content: `Here is the text of a PDF called “${name}” (${pages} pages), given by OH-SO ED, a UK online school for home-educated secondary students, as a source for their social media posts.\n\n${sampleText(text)}\n\nReply with one JSON object: {"title": its title, "summary": 60 to 120 words on what it is and why it matters to OH-SO ED's families, "about": up to 12 people, works, events, subjects and exam boards in it, comma separated, "dates": up to 15 dated things in it worth a post (exam and results days, deadlines, term dates, open days, events, anniversaries), each "YYYY-MM-DD or YYYY: what happens"}` }] }, c.key);
      let t = ""; for (const blk of res.content ?? []) if (blk.type === "text") t += blk.text;
      const m = t.match(/\{[\s\S]*\}/); if (m) info = { ...info, ...JSON.parse(m[0]) };
    } catch { /* keep the title we have */ }
  }
  const str = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  const list = await sourcesList(); const old = list.find((x) => x.name === name);
  const src: Source = { id: old?.id ?? [...randomBytes(10)].map((x) => String.fromCharCode(97 + (x % 26))).join(""), name, title: str(info.title, 200) || guess, summary: str(info.summary, 900), about: str(info.about, 300),
    dates: (Array.isArray(info.dates) ? info.dates : []).map((d) => str(d, 200)).filter(Boolean).slice(0, 15), pages, words, cover: cover || old?.cover || "", added: new Date().toISOString(), by };
  await kvSet("src_" + src.id, sampleText(text, 60000)); // social_kv keys are lower-case letters and _ only
  const next = [src, ...list.filter((x) => x.name !== name)].slice(0, 30);
  await kvSet("sources", next);
  return { sources: next, source: src };
}
export async function sourceRemove(id: string) {
  const list = await sourcesList(); const next = list.filter((x) => x.id !== id);
  if (next.length !== list.length) { await kvSet("sources", next); if (/^[a-z]{1,30}$/.test(id)) await kvSet("src_" + id, null); }
  return { sources: next };
}
function pageUrl(raw: string): string { // only ordinary public web pages
  let u: URL; try { u = new URL(raw); } catch { return fail(`“${raw.slice(0, 80)}” isn’t a web address.`); }
  const h = u.hostname.toLowerCase();
  if (!/^https?:$/.test(u.protocol) || !h.includes(".") || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/.test(h) || h.endsWith(".local") || h.endsWith(".internal")) fail(`“${raw.slice(0, 80)}” can’t be read: use a public web page.`);
  return u.toString();
}
async function scanSources(m: Moments): Promise<string> {
  const parts: string[] = [];
  const src = await sourcesList();
  if (src.length) parts.push("Documents the school has given you. Use the dated things in them too, and check each with web search:\n" + src.map((s) => `- “${s.title}” (${s.name}): ${s.summary}${s.about ? `\n  About: ${s.about}` : ""}${s.dates.length ? `\n  Dates: ${s.dates.join("; ")}` : ""}`).join("\n"));
  const got = await Promise.all((m.pages ?? []).slice(0, 10).map(async (u) => {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(10000), redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (compatible; OH-SO ED Moments)" } });
      if (!r.ok) return "";
      const t = (await r.text()).slice(0, 600000).replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "’").replace(/\s+/g, " ").trim().slice(0, 8000);
      return t ? `Page ${u}:\n${t}` : "";
    } catch { return ""; }
  }));
  const pg = got.filter(Boolean);
  if (pg.length) parts.push("Pages the school asked you to read (key dates may be in them; use the page as the source):\n\n" + pg.join("\n\n"));
  return parts.length ? "\n\n" + parts.join("\n\n") : "";
}
// 20 Dec: a short reason why each moment fits its course ("Links to the War Poetry topic"), so the team can judge the link at a glance
async function momentsWhy(m: Moments, items?: SocialItem[]): Promise<number> {
  if (m.whyV !== 2) { m.items.forEach((x) => { delete x.why; }); m.whyV = 2; } // reasons written before every topic was passed are written again, once
  const todo = m.items.filter((x) => !x.why && x.bookId).slice(0, 40); if (!todo.length) return 0;
  const c = await aiCfg(); if (!c.key) return 0;
  const all = items ?? await socialItems(); const by = new Map(all.map((x) => [x.id, x]));
  const lines = todo.map((x) => { const it = by.get(x.bookId); return it ? `${x.id} | ${x.date} ${x.title} | ${x.opener.slice(0, 240)} | course: ${it.title}${it.subtitle ? " (" + it.subtitle + ")" : ""}${it.topics.length ? " | topics: " + it.topics.join("; ") : ""}` : ""; }).filter(Boolean);
  if (!lines.length) return 0;
  const res = await callClaude({ model: c.model || "claude-sonnet-5-5", max_tokens: 3000, system: "You help a school's social media team. Reply with JSON only.",
    messages: [{ role: "user", content: `Each line is a timely moment suggested for a post, and the course it was matched to (id | moment | opening text | course and its topics).\n\n${lines.join("\n")}\n\nFor each, write one short sentence (under 15 words) saying which topic or part of the course it links to, e.g. "Links to the War Poetry topic". If the link is weak or unclear, say so plainly, e.g. "Weak link: the course doesn't cover this period". Reply {"reasons": [{"id": the id, "why": the sentence}]}.` }] }, c.key);
  let t = ""; for (const blk of res.content ?? []) if (blk.type === "text") t += blk.text;
  const j = t.match(/\{[\s\S]*\}/); if (!j) return 0;
  let n = 0;
  for (const r of ((JSON.parse(j[0]).reasons ?? []) as { id?: string; why?: string }[])) {
    const x = m.items.find((y) => y.id === r.id); const w = String(r.why ?? "").replace(/\s+/g, " ").trim().slice(0, 220);
    if (x && w && !x.why) { x.why = w; n++; }
  }
  return n;
}
/** Reasons for the moments on the list that don't have one yet (once, when the Moments page or panel opens). */
export async function explainMoments() {
  const m = await momentsLoad(); const n = await momentsWhy(m);
  if (n) { const fresh = await momentsLoad(); if (fresh.whyV !== 2) { fresh.items.forEach((x) => { delete x.why; }); fresh.whyV = 2; } for (const x of fresh.items) { const y = m.items.find((z) => z.id === x.id); if (y?.why && !x.why) x.why = y.why; } await momentsSave(fresh); }
  return { added: n, moments: await momentsForClient() };
}
const momentsLoad = async (): Promise<Moments> => ({ items: [], auto: true, emails: [], ...((await kvGet<Moments>("moments")) ?? {}) });
const momentsSave = (m: Moments) => kvSet("moments", m);
async function scanRun(by: string): Promise<[Moments, Moment[]]> {
  const items = await socialItems(); const ids = items.map((x) => x.id);
  const lines = items.map((x) => `${x.id} | ${x.title}${x.subtitle ? ": " + x.subtitle : ""}${x.topics.length ? " | topics: " + x.topics.join("; ") : ""}${x.kind === "workshop" ? " | workshop on " + x.pubDate : ""}`).join("\n");
  let m = await momentsLoad();
  const known = m.items.map((x) => `- ${x.date} ${x.title}`).join("\n");
  const extra = await scanSources(m);
  const j = await socialAi(`Here is the OH-SO ED list of courses and workshops (id | title | topics).\n\n${lines}\n\nFind up to 12 timely hooks in the next 8 weeks. Look especially for things that matter to a school: exam and results days; exam board deadlines (entries, private-candidate entries, coursework); term and half-term dates; open days and taster lessons; birthdays and anniversaries (birth, death, a famous work, discovery or event) of people and things these courses teach; awareness days or weeks; and home-education events that relate to a course or workshop. Start with what you already know has dates in that window, then check each with web search.${known ? `\n\nAlready on the team's list (don't repeat these):\n${known}` : ""}${extra}\n\nReturn {"suggestions": [{"bookId": an id from the list, "kind": "birthday"|"anniversary"|"fact"|"news"|"exhibition"|"event", "date": YYYY-MM-DD, "title": short label, "person": "", "opener": the opening text for the post, "venue": "", "city": "", "starts": "", "ends": "", "url": source, "why": one short sentence saying which topic or part of that course it links to, e.g. "Links to the War Poetry topic"}]}, sorted by date. Only suggest a moment that links clearly to a topic or the subject of its course; leave out anything with a weak link. Books, poems, plays, novelists, poets and playwrights go with a Literature course (at that level, or the nearest level that has one); English courses are for language, non-fiction, writing and speaking.`, 12);
  const fresh: Moment[] = [];
  for (const x of (j.suggestions as Record<string, unknown>[] | undefined) ?? []) { const c = x && typeof x === "object" ? cleanSuggestion(x, ids) : null; if (c && c.bookId) fresh.push(c); }
  m = await momentsLoad(); // read again: someone may have dismissed one meanwhile
  const cut = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  const keep = m.items.filter((x) => !x.date || x.date >= cut || (x.ends && x.ends >= cut));
  const key = (x: Moment) => `${x.bookId}|${x.date}|${x.kind}`;
  const have = new Set(keep.map(key)), gone = new Set(m.dismissed ?? []);
  const added: Moment[] = [];
  for (const c of fresh) { if (have.has(key(c)) || gone.has(c.id)) continue; c.addedAt = new Date().toISOString(); keep.push(c); added.push(c); have.add(key(c)); }
  keep.sort((a, b) => (a.date || "9").localeCompare(b.date || "9"));
  m.items = keep; m.scannedAt = new Date().toISOString(); m.by = by;
  await momentsWhy(m, items).catch(() => 0);
  await momentsSave(m);
  return [m, added];
}
async function momentsRecipients(m: Moments): Promise<string[]> {
  const to = (m.emails ?? []).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  if (to.length) return [...new Set(to)];
  const admins = await withSchool((q) => q<{ email: string }>(`select email::text from users where role = 'school_admin' and disabled_at is null`));
  return [...new Set(admins.map((a) => a.email.toLowerCase()))];
}
export async function momentsForClient() {
  const m = await kvGet<Moments>("moments"); if (!m) return null;
  const { dismissed, ...rest } = { ...({ items: [], auto: true, emails: [] } as Moments), ...m }; void dismissed;
  // 20 Dec: a picture changed in Sketch Studio shows straight away: the cards' picture address follows the drawing's own last change
  const ids = (rest.items ?? []).map((x) => x.pic).filter((v): v is string => !!v && /^[0-9a-f-]{36}$/.test(v));
  if (ids.length) {
    const at = new Map((await withSchool((q) => q<{ id: string; at: string }>(`select id::text, coalesce(pic_at, updated_at)::text as at from studio_drawings where id = any($1::uuid[])`, [ids])).catch(() => [])).map((r) => [r.id, r.at]));
    rest.items = rest.items.map((x) => (x.pic && at.has(x.pic) ? { ...x, picAt: at.get(x.pic)! } : x));
  }
  return { ...rest, week: weekIds(rest as Moments), recipients: await momentsRecipients(m) };
}
export async function scanNow(by: string) { const [m, added] = await scanRun(by); const { dismissed, ...rest } = m; void dismissed; return { ...rest, recipients: await momentsRecipients(m), added: added.length }; }
export async function momentSettings(b: Record<string, unknown>) {
  const m = await momentsLoad();
  if (b.auto !== undefined) m.auto = !!b.auto;
  if (b.pages !== undefined) { const l = [...new Set(String(b.pages).split(/\s+/).filter(Boolean))]; if (l.length > 10) fail("Up to 10 pages, please."); m.pages = l.map(pageUrl); }
  if (b.emails !== undefined) {
    const l = String(b.emails).split(/[\s,;]+/).filter(Boolean);
    for (const x of l) if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) fail(`“${x.slice(0, 60)}” isn’t an email address.`);
    m.emails = [...new Set(l.map((x) => x.toLowerCase()))];
  }
  await momentsSave(m);
  const { dismissed, ...rest } = m; void dismissed;
  return { ...rest, recipients: await momentsRecipients(m) };
}
export async function dismissMoment(id: string) {
  const m = await momentsLoad();
  const gone = m.items.find((x) => x.id === id);
  m.items = m.items.filter((x) => x.id !== id);
  m.dismissed = [...new Set([...(m.dismissed ?? []), id])].slice(-300);
  if (gone) m.dismissedItems = [gone, ...(m.dismissedItems ?? []).filter((x) => x.id !== id)].slice(0, 60); // kept, so it can be brought back (20 Dec)
  await momentsSave(m);
  return momentsForClient();
}
/** 20 Dec: bring a dismissed moment back to the list. */
export async function restoreMoment(id: string) {
  const m = await momentsLoad();
  const x = (m.dismissedItems ?? []).find((y) => y.id === id); if (!x) fail("That moment can’t be brought back.");
  m.dismissedItems = (m.dismissedItems ?? []).filter((y) => y.id !== id);
  m.dismissed = (m.dismissed ?? []).filter((y) => y !== id);
  if (!m.items.some((y) => y.id === id)) m.items.push(x!);
  m.items.sort((a, b) => (a.date || "9").localeCompare(b.date || "9"));
  await momentsSave(m);
  return momentsForClient();
}
/** 20 Dec (Social upgrade §7): the address of a moment's post picture (drawn by /moment-pic), changing whenever what it shows changes. */
export function momentPicPath(x: Moment, it: SocialItem | undefined) {
  const h = createHmac("md5", "pic").update(JSON.stringify([x.id, x.date, x.kind, it?.title, it?.subtitle, it?.partner, it?.subject, it?.tileColor, 4])).digest("hex").slice(0, 10);
  return `/moment-pic/${x.id}-${h}.png`;
}
/** What /moment-pic draws: the moment, its course and the site's address. */
export async function momentPicData(id: string) {
  const m = await momentsLoad(); const x = m.items.find((y) => y.id === id); if (!x) return null;
  const it = (await socialItems()).find((y) => y.id === x.bookId);
  return { x, it: it ?? null, base: await siteBase() };
}
function momentsEmail(m: Moments, added: Moment[], items: SocialItem[], base: string, test = false) {
  const e = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
  const plain = (s: unknown) => String(s ?? "").replace(/\*([^*\n]+)\*/g, "$1");
  const byId = new Map(items.map((x) => [x.id, x]));
  const today = new Date().toISOString().slice(0, 10);
  const days = (d: string) => Math.round((Date.parse(d + "T12:00:00Z") - Date.parse(today + "T12:00:00Z")) / 86400000);
  const when = (d: string) => { const n = days(d); return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n > 1 ? `In ${n} days` : n === -1 ? "Yesterday" : `${-n} days ago`; };
  const long = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  const shown = m.items.filter((x) => byId.has(x.bookId));
  const addedIds = new Set(added.map((x) => x.id));
  const isNew = shown.filter((x) => addedIds.has(x.id)), rest = shown.filter((x) => !addedIds.has(x.id) && (!x.date || x.date >= today)).slice(0, 10);
  const next = shown.filter((x) => x.date && x.date >= today).sort((a, c) => a.date.localeCompare(c.date))[0];
  const nextLine = next ? ` The next one is ${days(next.date) === 0 ? "today" : days(next.date) === 1 ? "tomorrow" : `on ${long(next.date)}, in ${days(next.date)} days`}.` : "";
  const KIND: Record<string, string> = { fact: "Fact", birthday: "Birthday", anniversary: "Anniversary", news: "News", exhibition: "Exhibition", event: "Event" };
  const F = "Arial,Helvetica,sans-serif";
  const row = (x: Moment) => {
    const it = byId.get(x.bookId)!; const pic = base + momentPicPath(x, it);
    const go = `${base}/admin/moments?social=moments&m=${encodeURIComponent(x.id)}`;
    const op = plain(x.opener); const opener = op.length > 260 ? op.slice(0, 257).replace(/\s+\S*$/, "") + "…" : op;
    return `<tr><td style="padding:0 0 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #dfe2ea;border-radius:12px"><tr>`
      + `<td class="mcol mpic" width="34%" valign="top" style="width:34%;padding:16px 0 16px 16px"><a href="${e(go)}"><img src="${e(pic)}" width="320" alt="${e(plain(it.title))}" style="display:block;width:100%;max-width:340px;height:auto;border:0;border-radius:8px"></a></td>`
      + `<td class="mcol" valign="top" style="padding:18px 20px;font:400 15px/1.55 ${F};color:#171b2b">`
      + `<div><span style="display:inline-block;background:#111111;color:#ffffff;font:700 11px/1 ${F};letter-spacing:.08em;padding:6px 8px;border-radius:5px">${e((KIND[x.kind] || x.kind).toUpperCase())}</span>`
      + `${x.date ? ` <span style="font:600 13px/1 ${F};color:#5c6378;padding-left:8px">${e(long(x.date))} &middot; ${e(when(x.date))}</span>` : ""}</div>`
      + `<div style="font:700 19px/1.3 ${F};color:#0f1747;margin:12px 0 8px">${e(plain(x.title))}</div>`
      + `<div style="margin:0 0 10px">${e(opener)}</div>`
      + `<div style="font-size:13.5px;color:#5c6378;margin:0 0 14px">Course: ${e(plain(it.title))}${x.why ? `<br><span style="color:#2b3146">Why: ${e(x.why)}</span>` : ""}</div>`
      + `<a href="${e(go)}" style="display:inline-block;background:#e3cd4b;color:#0f1747;text-decoration:none;font:700 14px/1 ${F};padding:12px 18px;border-radius:999px">Make this post</a>`
      + `${x.url ? ` &nbsp; <a href="${e(x.url)}" style="font:600 13.5px/1 ${F};color:#2c4fb8">Source</a>` : ""}</td></tr></table></td></tr>`;
  };
  const sec = (label: string) => `<tr><td style="padding:8px 2px 12px;font:700 13px/1 ${F};color:#5c6378;letter-spacing:.12em">${label}</td></tr>`;
  const wk = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Europe/London" }).toUpperCase();
  const big = isNew.length ? `${isNew.length} new moment${isNew.length === 1 ? "" : "s"} worth posting` : "No new moments this week";
  const sub = (isNew.length ? "Found on the web and checked by Claude." : "Here’s what’s still coming up.") + nextLine;
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Moments</title>`
    + `<style>@media (max-width:600px){.mcol{display:block!important;width:100%!important;box-sizing:border-box}.mpic{padding:16px 16px 0!important}.mpic img{max-width:100%!important}.mlogo{height:26px!important}.mbig{font-size:26px!important}}</style></head>`
    + `<body style="margin:0;padding:0;background:#f3f4f8"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f8"><tr><td align="center" style="padding:24px 12px">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:1080px">`
    + `<tr><td style="background:#0f1747;border-radius:14px;padding:24px 28px 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>`
    + `<td valign="top" style="font:700 12.5px/1.4 ${F};color:#c9cde4;letter-spacing:.1em">MOMENTS &middot; WEEK OF ${e(wk)}</td>`
    + `<td valign="top" align="right"><img class="mlogo" src="${e(base + "/brand/logo")}" height="33" alt="OH-SO ED" style="display:block;height:33px;width:auto;border:0"></td></tr></table>`
    + `<div class="mbig" style="font:700 32px/1.2 ${F};color:#ffffff;margin:18px 0 8px">${e(big)}</div>`
    + `<div style="font:400 15.5px/1.5 ${F};color:#dfe2f2">${e(sub)}</div></td></tr>`
    + (test ? `<tr><td style="padding:14px 0 0"><div style="background:#fff3b0;border:1px solid #e3cd4b;border-radius:8px;padding:10px 14px;font:600 13.5px/1.4 ${F};color:#3d3500">This is a test of the weekly email.</div></td></tr>` : "")
    + `<tr><td style="padding:22px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">`
    + (isNew.length ? sec("NEW THIS WEEK") + isNew.map(row).join("") : "")
    + (rest.length ? sec("STILL TO COME") + rest.map(row).join("") : "")
    + `</table></td></tr>`
    + `<tr><td style="padding:6px 4px 30px;font:400 13px/1.6 ${F};color:#5c6378">Check each moment’s source before you post: Claude checks them, but dates and facts can change. `
    + `To change who gets this email, open <a href="${e(base + "/admin/moments")}" style="color:#2c4fb8">Marketing › Moments</a> and scroll to “The weekly email”.</td></tr>`
    + `</table></td></tr></table></body></html>`;
}
export async function sendTestReport(to: string) {
  if (!(await emailReady())) fail("Email isn’t connected yet (Brevo), so the report can’t be sent.");
  const m = await momentsLoad(); const base = await siteBase();
  const recent = m.items.filter((x) => x.addedAt && Date.parse(x.addedAt) > Date.now() - 7 * 86400000);
  const r = await sendHtml("Test: " + (recent.length ? `${recent.length} new moment${recent.length === 1 ? "" : "s"} worth posting` : "Moments: what’s coming up"), momentsEmail(m, recent, await socialItems(), base, true), [to]);
  if (!r.ok) fail("The email couldn’t be sent: " + r.error, 500);
}
/** Once a week (on the first admin visit after it's due): update the list and email the report. Starts only after the team's first look. */
export async function weeklyMaybe() {
  const m = await momentsLoad();
  if (!m.auto || !m.scannedAt || !(await aiReady())) return;
  const week = 7 * 86400000;
  if (m.lastAuto && Date.parse(m.lastAuto) > Date.now() - week + 3600000) return;
  if (!m.lastAuto && Date.parse(m.scannedAt) > Date.now() - week) return; // a recent manual look counts as this week's
  // a lock so two visits don't both run it
  const got = await withSchool((q) => q(`insert into social_kv (school_id, key, value) values (current_school(), 'moments_lock', to_jsonb(now()))
    on conflict (school_id, key) do update set value = excluded.value, updated_at = now() where social_kv.updated_at < now() - interval '15 minutes' returning key`));
  if (!got.length) return;
  try {
    const [mm, added] = await scanRun("weekly");
    mm.lastAuto = new Date().toISOString(); await momentsSave(mm);
    if (await emailReady()) {
      const base = await siteBase();
      const subj = added.length ? `${added.length} new moment${added.length === 1 ? "" : "s"} worth posting` : "Moments: what’s coming up";
      await sendHtml(subj, momentsEmail(mm, added, await socialItems(), base), await momentsRecipients(mm));
    }
  } catch { /* tried again next week */ } finally { await kvSet("moments_lock", null).catch(() => {}); }
}

/** Background jobs run after an admin page has been sent (so nobody waits). */
export async function socialBackground() {
  try { await runDue(2); } catch { /* next visit */ }
  try { await weeklyMaybe(); } catch { /* next visit */ }
  try { await drawWeek(1); } catch { /* next visit */ }
}
export const getAiConfig = () => aiCfg();

// ---------- 20 Dec (Social upgrade §10): for the Marketing overview: today's scheduled posts, posts to make by hand, the next moments ----------
export async function overviewSocial() {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const [posts, plan, m, items] = await Promise.all([
    withSchool((q) => q<SocialPost>(`select ${POST_COLS} from social_posts where post_at is not null and post_at > now() - interval '2 days' and post_at < now() + interval '2 days' order by post_at`)),
    withSchool((q) => q<{ id: string; platform: string; date: string; bookId: string; text: string }>(`select ${PLAN_COLS} from social_plan where status = 'planned' and plan_date <= $1::date order by plan_date desc limit 8`, [today])),
    kvGet<Moments>("moments"), socialItems(),
  ]);
  const titles = new Map(items.map((x) => [x.id, x.title]));
  const scheduled = posts.filter((p) => p.at && day(p.at) === today && Object.values(p.channels ?? {}).some((c) => c.status !== "cancelled"))
    .map((p) => ({ id: p.id, at: p.at!, text: String(p.text || p.igText || "").replace(/\s+/g, " ").slice(0, 140), course: titles.get(p.bookId) ?? "", channels: Object.entries(p.channels ?? {}).filter(([, c]) => c.status !== "cancelled").map(([k, c]) => ({ k, status: c.status })) }));
  const byHand = plan.map((x) => ({ id: x.id, platform: x.platform, date: x.date, course: titles.get(x.bookId) ?? "", text: String(x.text || "").replace(/\s+/g, " ").slice(0, 120) }));
  const next = (m?.items ?? []).filter((x) => (x.date || "9") >= today && titles.has(x.bookId)).sort((a, b) => (a.date || "9").localeCompare(b.date || "9")).slice(0, 4)
    .map((x) => ({ id: x.id, date: x.date, title: x.title, kind: x.kind, course: titles.get(x.bookId) ?? "" }));
  return { today, scheduled, byHand, next };
}

// ---------- 20 Dec: this week's post ideas, each with a picture drawn ahead as a Sketch Studio drawing (first drafts) ----------
const londonDay = (plus = 0) => new Date(Date.now() + plus * 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/London" });
/** The moments for the week ahead (up to 6); if there are fewer than 4, the next fortnight's. */
export function weekIds(m: Moments): string[] {
  const today = londonDay(), d7 = londonDay(7), d14 = londonDay(14);
  const up = (m.items ?? []).filter((x) => x.bookId && x.date && x.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  let L = up.filter((x) => x.date <= d7); if (L.length < 4) L = up.filter((x) => x.date <= d14).slice(0, Math.max(4, L.length));
  return L.slice(0, 6).map((x) => x.id);
}
/** Draw the pictures still missing for the week's ideas, a few at a time (each takes a minute or two). */
/** 20 Dec: with all, every upcoming moment (the Moments page's "Draw all the pictures", and the weekly overnight run), not just this week's. */
export async function drawWeek(max = 2, force = false, only = "", all = false): Promise<{ drawn: number; busy: number; left: number }> {
  const c = await aiCfg(); if (!c.key) return { drawn: 0, busy: 0, left: 0 };
  const today = new Date().toISOString().slice(0, 10);
  let m = await momentsLoad(); const ids = all ? m.items.filter((x) => !x.date || x.date >= today).map((x) => x.id) : weekIds(m), now = Date.now();
  const age = (x: Moment) => (x.picTry ? now - Date.parse(x.picTry) : Infinity);
  if (only) { const x = m.items.find((y) => y.id === only); if (!x) fail("That moment is no longer on the list."); if (x!.picTry && !x!.pic && !x!.picErr && age(x!) < 12 * 60000) return { drawn: 0, busy: 1, left: 1 }; delete x!.pic; delete x!.picAt; delete x!.picErr; delete x!.picTry; } // draw this one again (the old drawing stays in the Studio)
  const due = m.items.filter((x) => (only ? x.id === only : ids.includes(x.id)) && !x.pic);
  const busy = due.filter((x) => !x.picErr && age(x) < 12 * 60000).length;
  const todo = due.filter((x) => (x.picErr ? force || age(x) > 6 * 3600000 : age(x) >= 12 * 60000)).slice(0, max);
  if (!todo.length) return { drawn: 0, busy, left: due.length };
  for (const x of todo) { x.picTry = new Date().toISOString(); delete x.picErr; }
  await momentsSave(m);
  const { studioDraft } = await import("./studio-auto");
  const items = await socialItems(); const by = new Map(items.map((i) => [i.id, i]));
  const res = await Promise.all(todo.map(async (x) => {
    const it = by.get(x.bookId);
    const what = [`Topic: ${x.person || x.title}`, "A picture for an OH-SO ED social media post (OH-SO ED is an online school for home-educated secondary students).",
      `The post is about:\n${x.title}\n${x.opener}`, it ? `It is linked to the course ${it.title}.` : "", "Draw one object or a simple scene that sums this up. No words, letters or logos in the picture.", "Set floorY to where the subject stands (about 85 to 90 percent of the way down). Do not draw the floor or a surface line yourself: rough pencil strokes are added along floorY afterwards. Make the subject big: it should fill most of the space above floorY."].filter(Boolean).join("\n\n");
    try { return { id: x.id, pic: await studioDraft(x.title, what, it?.subject || it?.title || ""), err: "" }; }
    catch (e) { console.error("social: week picture failed", e); return { id: x.id, pic: "", err: e instanceof Error ? e.message : "The drawing failed." }; }
  }));
  m = await momentsLoad(); let drawn = 0;
  for (const r of res) {
    const x = m.items.find((y) => y.id === r.id); if (!x) continue;
    if (r.pic) { x.pic = r.pic; x.picAt = new Date().toISOString(); delete x.picErr; drawn++; } else x.picErr = r.err.slice(0, 200);
  }
  await momentsSave(m);
  return { drawn, busy, left: only ? 0 : m.items.filter((x) => ids.includes(x.id) && !x.pic).length };
}

/** 20 Dec: the week's pictures with their floor strokes laid again as the far edge of the surface (no call to Claude). */
export async function refloorWeek(): Promise<number> {
  const { refloorDrawing } = await import("./studio-auto");
  const m = await momentsLoad(); let n = 0;
  for (const x of m.items) if (x.pic) { try { if (await refloorDrawing(x.pic)) { x.picAt = new Date().toISOString(); n++; } } catch (e) { console.error("social: refloor", e); } }
  if (n) { const fresh = await momentsLoad(); for (const x of fresh.items) { const y = m.items.find((z) => z.id === x.id); if (y?.picAt && x.pic === y.pic) x.picAt = y.picAt; } await momentsSave(fresh); }
  return n;
}

// ---------- 20 Dec: the Social overview (after Attimo's Dashboard) ----------
/** Plan my week: Claude writes a draft post for each of this week's ideas (moments), for the platforms the team posts to.
 *  The drafts wait on the Social overview to be approved (they go on the calendar), opened in the post editor, or dismissed. */
export type WeekDraft = { id: string; momentId: string; bookId: string; date: string; time: string; platforms: string[]; title: string; why: string; pic: string; picAt: string;
  text: { facebook: string; instagram: string; short: string }; status: "draft" | "approved" | "dismissed"; at: string };
const WD_KEY = "week_drafts";
export async function weekDrafts(): Promise<WeekDraft[]> {
  const from = londonDay(-1), all = (await kvGet<WeekDraft[]>(WD_KEY)) ?? [], m = await momentsLoad(), byM = new Map(m.items.map((x) => [x.id, x]));
  return all.filter((d) => d.date >= from).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .map((d) => { const x = byM.get(d.momentId); return x?.pic ? { ...d, pic: x.pic, picAt: x.picAt ?? "" } : d; }); // a drawing that arrived later
}
export async function planWeek(platforms: unknown) {
  const c = await aiCfg(); if (!c.key) fail("Add the Anthropic API key first (Social › Connect to Social › AI searches).");
  const pl = (Array.isArray(platforms) ? platforms : []).map(String).filter((p) => PLATFORMS.includes(p));
  if (!pl.length) fail("Choose where to post first: in a post's step 1, tick the platforms and “Make this my default”.");
  const m = await momentsLoad(), ids = weekIds(m), have = new Set(((await kvGet<WeekDraft[]>(WD_KEY)) ?? []).map((d) => d.momentId));
  const todo = m.items.filter((x) => ids.includes(x.id) && !have.has(x.id)).slice(0, 6);
  if (!todo.length) return { drafts: await weekDrafts(), added: 0, failed: 0 };
  const [items, base] = await Promise.all([socialItems(), siteBase()]); const by = new Map(items.map((i) => [i.id, i]));
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
  const s = (v: unknown, n: number) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
  const made = await Promise.all(todo.map(async (x): Promise<WeekDraft | null> => {
    const it = by.get(x.bookId); if (!it) return null;
    const task = `Today is ${today}. Write one social media post for OH-SO ED.
It goes out on ${x.date || "a day this week"}, about: ${x.title}
${x.opener}
${x.why ? `Why it fits the course: ${x.why}` : ""}
It links to the course "${it.title}"${it.subtitle ? ` (${it.subtitle})` : ""}${it.partner ? `, taught by ${it.partner}` : ""}.${it.summary ? ` About the course: ${s(it.summary, 600)}` : ""}
The course page: ${base}/s/${it.id}

Reply as {"facebook": "…", "instagram": "…", "short": "…"}:
- "facebook": 2-4 short paragraphs. Open with the moment, link it to the course, and end with a clear next step and the course page link. At most 2 emoji. No hashtags.
- "instagram": the same message, a little shorter. Links can't be clicked on Instagram, so say "link in bio" instead of a link. Then a blank line and 5-8 hashtags including #OHSOED #HomeEducation #HomeEd.
- "short": for X, Threads and Bluesky: under 250 characters including the course page link, with at most 2 hashtags.
British English.`;
    try {
      const res = await callClaude({ model: c.model || "claude-sonnet-5-5", max_tokens: 1800, system: DRAFT_SYS, messages: [{ role: "user", content: task }] }, c.key!);
      let t = ""; for (const blk of res.content ?? []) if (blk.type === "text") t += blk.text;
      const j = JSON.parse((t.match(/\{[\s\S]*\}/) ?? ["{}"])[0]) as Record<string, unknown>;
      const text = { facebook: s(j.facebook, 3000), instagram: s(j.instagram, 2200), short: s(j.short, 300) };
      if (!text.facebook && !text.instagram) return null;
      return { id: randomUUID(), momentId: x.id, bookId: x.bookId, date: x.date || londonDay(1), time: "18:30", platforms: pl, title: x.title, why: x.why ?? "", pic: x.pic ?? "", picAt: x.picAt ?? "", text, status: "draft", at: new Date().toISOString() };
    } catch (e) { console.error("social: plan my week", e); return null; }
  }));
  const fresh = made.filter((d): d is WeekDraft => !!d);
  const cur = ((await kvGet<WeekDraft[]>(WD_KEY)) ?? []).filter((d) => d.date >= londonDay(-14)); // read again; old ones go
  await kvSet(WD_KEY, [...cur, ...fresh.filter((d) => !cur.some((y) => y.momentId === d.momentId))]);
  return { drafts: await weekDrafts(), added: fresh.length, failed: todo.length - fresh.length };
}
export async function setDraft(id: string, status: string) {
  if (!["draft", "approved", "dismissed"].includes(status)) fail("That isn’t a draft status.");
  const cur = (await kvGet<WeekDraft[]>(WD_KEY)) ?? [], d = cur.find((x) => x.id === id); if (!d) fail("That draft is no longer there.");
  d!.status = status as WeekDraft["status"]; await kvSet(WD_KEY, cur); return weekDrafts();
}
/** What's left to set up for Social (the overview's "Finish setting up" bar; Facebook/Instagram and the AI key come from metaconfig). */
export async function setupStatus() { return { template: !!(await kvGet<Record<string, unknown>>("template")) }; }

/** 20 Dec: the Marketing overview (Marketing + Social combined): this week's drafts with their course, the numbers, what did best. */
export async function marketingSocial() {
  const today = londonDay(), d7 = londonDay(7);
  const [drafts, posts, plan7, m, items, meta, ai, setup, base] = await Promise.all([
    weekDrafts(), listPosts(),
    withSchool((q) => q<{ n: number }>(`select count(*)::int as n from social_plan where status = 'planned' and plan_date between $1::date and $2::date`, [today, d7])),
    momentsLoad(), socialItems(), metaCfg(), aiReady(), setupStatus(), siteBase()]);
  const pg = metaPage(meta), by = new Map(items.map((i) => [i.id, i]));
  const open = drafts.filter((d) => d.status === "draft");
  const scheduled = posts.filter((p) => Object.entries(p.channels ?? {}).some(([k, c]) => (k === "facebook" || k === "instagram") && (c.status === "scheduled" || c.status === "processing"))).length;
  const upcoming = m.items.filter((x) => !x.date || x.date >= today).length;
  const score = (p: SocialPost) => { const s = p.stats ?? {}, f = s.facebook ?? {}, i = s.instagram ?? {}; return (f.reactions ?? 0) + (f.comments ?? 0) + (i.likes ?? 0) + (i.comments ?? 0); };
  const since = Date.now() - 120 * 86400000;
  const past = posts.filter((p) => { const t = Date.parse(p.at || p.created); return t > since && t < Date.now(); });
  const vals = past.map(score).sort((a, b) => a - b), med = vals.length ? Math.max(1, vals[Math.floor(vals.length / 2)]) : 1;
  const best = past.map((p) => ({ p, s: score(p) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 3)
    .map(({ p, s }) => ({ id: p.id, title: by.get(p.bookId)?.title || String(p.text || "").replace(/\s+/g, " ").slice(0, 60), score: s, times: Math.round((s / med) * 10) / 10 }));
  let bestTimes = "";
  if (past.length >= 10) {
    const B = new Map<string, number[]>();
    for (const p of past) { const d = new Date(p.at || p.created); const k = d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "Europe/London" }) + " " + d.toLocaleTimeString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/London" }).slice(0, 2) + ":00"; B.set(k, [...(B.get(k) ?? []), score(p)]); }
    bestTimes = [...B].map(([k, v]) => [k, v.reduce((a, c) => a + c, 0) / v.length] as const).sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]).join(", ");
  }
  const courses: Record<string, { t: string; c: string; r: string }> = {};
  for (const i of items) courses[i.id] = { t: i.title, c: /^#[0-9a-f]{6}$/i.test(i.tileColor) ? i.tileColor : "#0F1747", r: whiteRoundel(i.subject || i.title) };
  return { drafts: open, anyDrafts: drafts.length > 0, planned7: plan7[0]?.n ?? 0, scheduled, upcoming, connected: !!pg, ig: !!pg?.ig, ai, template: setup.template, best, bestTimes, pastCount: past.length, base, courses };
}
