import "server-only";
import { STUDIO_HTML } from "./studio-page";
import { ask, getPalettes } from "./studio";
import { withSchool } from "./db";

// 20 Dec 2026: Sketch Studio drawings made on the server, for the week's post ideas on Social. The Studio itself runs in the
// browser; here we reuse its own instructions to Claude (GUIDE) and its own renderer (Chalk), both read from the Studio page,
// so the drawings look the same and open in the Studio like any other. These are first drafts (no checking round): the Studio
// draws each one again from its shapes when it next opens, and the team can check, change or redraw it there.

type Built = { svg: string; width: number; height: number; bg: string };
type ChalkT = { build: (spec: unknown, o: Record<string, unknown>) => Built; raster: (b: Built, c: unknown, seed: number) => Promise<unknown>; setPalettes: (p: unknown) => void };
let SRC: string | null = null, GUIDE: string | null = null;
function studioParts() {
  if (SRC === null) { const a = STUDIO_HTML.indexOf("<script>/* Chalk renderer"), b = STUDIO_HTML.indexOf("</script>", a); SRC = a >= 0 && b > a ? STUDIO_HTML.slice(a + 8, b) : ""; }
  if (GUIDE === null) { const m = STUDIO_HTML.match(/const GUIDE = ("(?:[^"\\]|\\.)*");/); GUIDE = m ? (JSON.parse(m[1]) as string) : ""; }
  if (!SRC || !GUIDE) throw new Error("Sketch Studio's drawing kit couldn't be read.");
  return { src: SRC, guide: GUIDE };
}
const PAL: [RegExp, string][] = [[/english/i, "english"], [/math/i, "maths"], [/geograph/i, "geography"], [/histor/i, "history"], [/science|biolog|chemist|physic/i, "science"], [/business/i, "business"], [/media|film/i, "media"], [/econom/i, "economics"], [/comput|technolog|\bict\b/i, "technology"]];
export const paletteFor = (subject: string) => (PAL.find(([re]) => re.test(subject || "")) ?? [0, "house"])[1] as string;

function parseJsonReply(text: string): Record<string, unknown> {
  try { return JSON.parse(text); } catch { /* try the fenced or embedded JSON */ }
  const f = text.match(/```(?:json)?\s*([\s\S]*?)```/); if (f) { try { return JSON.parse(f[1]); } catch { /* next */ } }
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(text.slice(a, b + 1)); } catch { /* fall through */ } }
  throw new Error("Claude's drawing couldn't be read.");
}

/** Claude draws the shapes (the Studio's own instructions, its most capable model). */
async function claudeSpec(what: string, w: number, h: number): Promise<Record<string, unknown>> {
  const { guide } = studioParts();
  const st = await ask(`${guide}\n\nNOW DRAW: ${what}\nCanvas: width ${w}, height ${h}.`, [], false);
  const rd = st.getReader(), dec = new TextDecoder(); let t = "";
  for (;;) { const { done, value } = await rd.read(); if (done) break; t += dec.decode(value, { stream: true }); }
  const k = t.indexOf("\u0000"); if (k >= 0) throw new Error(t.slice(k + 1).trim() || "Claude stopped part-way.");
  const s = parseJsonReply(t);
  if (!Array.isArray(s.parts) || !s.parts.length) throw new Error("Claude's drawing had no shapes.");
  if (typeof s.width !== "number") s.width = w; if (typeof s.height !== "number") s.height = h; if (typeof s.title !== "string") s.title = "Drawing";
  delete s.notes;
  return s;
}

/** 20 Dec: the surface the subject stands on, as rough pencil strokes along floorY: broken runs of uneven strokes, different on the
 *  left and right, the longest running off both edges. Added first, so the subject covers them where it stands. */
// the lowest point the drawing's own shapes reach (a rough reading of each part type; groups moved and scaled as a whole)
function partsBottom(parts: unknown[]): number {
  let b = -Infinity; const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : NaN);
  for (const raw of parts ?? []) {
    const p = raw as Record<string, any>; if (!p || typeof p !== "object") continue; // eslint-disable-line @typescript-eslint/no-explicit-any
    const t = String(p.type ?? ""); let y = NaN;
    if (t === "group") { const inner = partsBottom(p.parts ?? []); if (isFinite(inner)) y = inner * (num(p.scale) || 1) + (Array.isArray(p.translate) ? num(p.translate[1]) || 0 : 0); }
    else if (t === "rect" || t === "box") y = num(p.y) + num(p.h);
    else if (t === "ellipse" || t === "sector" || t === "ring" || t === "arc") y = num(p.cy) + (num(p.ry) || num(p.r) || 0);
    else if (t === "cylinder") y = p.axis === "horizontal" ? num(p.cy) + num(p.r) : num(p.bottom) + (num(p.ry) || num(p.r) * 0.26 || 0);
    else if (t === "tube") y = Math.max(num(p.from?.[1]), num(p.to?.[1])) + (num(p.width) || 0) / 2;
    else if (t === "glint") y = num(p.at?.[1]) + (num(p.ry) || 0);
    else if (t === "scribble") y = num(p.y) + (num(p.size) || 0) / 2;
    else if (Array.isArray(p.points)) y = Math.max(...(p.points as number[][]).map((q) => num(q?.[1])).filter((v) => isFinite(v)));
    if (isFinite(y) && y > b) b = y;
  }
  return b;
}
const isOurFloor = (p: unknown, fy: number) => { const q = p as { type?: string; tone?: string; smooth?: boolean; floor?: boolean; points?: number[][] }; if (q?.floor) return true; return q?.type === "line" && q.tone === "ink" && q.smooth === false && Array.isArray(q.points) && q.points.length > 1 && q.points.every((z) => Math.abs(z[1] - fy) < 32); };
function roughFloor(spec: Record<string, unknown>, seed: number) {
  const W = Number(spec.width) || 1200, H = Number(spec.height) || 900, floorY = typeof spec.floorY === "number" ? spec.floorY : Math.round(H * 0.88); spec.floorY = floorY;
  let r0 = (seed % 2147483646) + 1; const r0n = () => (r0 = (r0 * 16807) % 2147483647) / 2147483647;
  // 20 Dec: the strokes are the far edge of the surface, a little higher than where the things stand, so they sit in front of it, never on the edge
  const kept = (spec.parts as unknown[]).filter((p) => !isOurFloor(p, floorY)), base = Math.max(floorY, partsBottom(kept));
  const fy = Math.round(base - H * (0.08 + r0n() * 0.04));
  let r = (seed % 2147483646) + 1; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, R = (a: number, b: number) => a + rnd() * (b - a);
  const stroke = (x0: number, x1: number, dy: number, w: number, j: number) => {
    const pts: number[][] = [], tilt = R(-0.012, 0.012); let drift = 0;
    for (let x = x0; ; x += R(18, 46)) { const xx = Math.min(x, x1); drift += R(-1.6, 1.6); pts.push([Math.round(xx), Math.round(fy + dy + drift + (xx - x0) * tilt + R(-j, j))]); if (xx >= x1) break; }
    return { type: "line", points: pts, width: +w.toFixed(1), tone: "ink", smooth: false, floor: true };
  };
  const run = (a: number, b: number, dy: number, w: number, j: number) => { const out: unknown[] = []; let x = a; while (x < b) { const e = Math.min(b, x + R(W * 0.12, W * 0.3)); out.push(stroke(x, e, dy + R(-3, 3), w * R(0.8, 1.15), j)); x = e + R(-W * 0.02, W * 0.035); } return out; };
  const mid = W * R(0.45, 0.55);
  const left = [...run(-40, mid + W * 0.05, 0, 3, 4), ...run(-40, W * R(0.18, 0.3), R(6, 11), 1.8, 5), stroke(W * R(0.04, 0.12), W * R(0.16, 0.26), R(-9, -5), 1.4, 3)];
  const right = [...run(mid - W * 0.05, W + 40, R(-1, 2), 2.8, 5), ...run(W * R(0.68, 0.78), W + 40, R(7, 12), 2, 5), stroke(W * R(0.56, 0.62), W * R(0.7, 0.8), R(-8, -4), 1.4, 3), stroke(W * R(0.86, 0.92), W + 40, R(15, 19), 1.2, 3)];
  const isFloor = (p: unknown) => { const q = p as { type?: string; points?: number[][] }; if (q?.type !== "line" || !Array.isArray(q.points) || q.points.length < 2) return false; const xs = q.points.map((z) => z[0]); return Math.max(...xs) - Math.min(...xs) > W * 0.5 && q.points.every((z) => Math.abs(z[1] - floorY) < 25); }; // Claude's own floor line, if it drew one
  spec.parts = [...left, ...right, ...kept.filter((p) => !isFloor(p))];
}
/** The Studio's renderer, run here: Chalk builds the SVG, sharp draws it, then Chalk's own pencil-and-grain pass runs on the pixels. */
async function renderSpec(spec: Record<string, unknown>, palette: string, seed: number) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Sharp = (input?: any, opts?: any) => any;
  const sm = (await import("sharp")) as unknown as { default?: Sharp }; const sharp = sm.default ?? (sm as unknown as Sharp);
  const { src } = studioParts();
  const root: { Chalk?: ChalkT } = {};
  const px0: { in: Uint8ClampedArray; out: Uint8ClampedArray | null } = { in: new Uint8ClampedArray(0), out: null };
  class Img { src = ""; decoding = ""; async decode() { /* drawn by sharp beforehand */ } }
  class Bl { constructor(public parts: unknown[], public o?: unknown) {} }
  const U = { createObjectURL: () => "blob:studio", revokeObjectURL: () => undefined };
  new Function("window", "Image", "Blob", "URL", src)(root, Img, Bl, U);
  const C = root.Chalk!; const pals = await getPalettes().catch(() => ({})); if (pals && Object.keys(pals).length) C.setPalettes(pals);
  const built = C.build(spec, { bg: "navy", seed, palette, highlight: "glow", contrast: Number(spec.contrast) || 0 });
  const W = built.width, H = built.height;
  const raw = await sharp(Buffer.from(built.svg)).resize(W, H).ensureAlpha().raw().toBuffer();
  px0.in = new Uint8ClampedArray(raw.buffer, raw.byteOffset, raw.length);
  const ctx = { drawImage: () => undefined, getImageData: () => ({ data: px0.in, width: W, height: H }), putImageData: (d: { data: Uint8ClampedArray }) => { px0.out = d.data; } };
  try { await C.raster(built, { width: W, height: H, getContext: () => ctx }, seed); } catch { /* keep the plain render */ }
  const fin = px0.out ?? px0.in, px = Buffer.from(fin.buffer, fin.byteOffset, fin.byteLength);
  const img = () => sharp(px, { raw: { width: W, height: H, channels: 4 } }).flatten({ background: built.bg });
  return { jpg: await img().jpeg({ quality: 88 }).toBuffer(), small: await img().resize(320).jpeg({ quality: 78 }).toBuffer(), w: W, h: H };
}

/** Draw one picture and keep it as a Sketch Studio drawing. Returns the drawing's id. */
export async function studioDraft(title: string, what: string, subject: string): Promise<string> {
  const W = 1200, H = 900, palette = paletteFor(subject), seed = Math.floor(Math.random() * 1e6);
  const spec = await claudeSpec(what, W, H); roughFloor(spec, seed);
  spec.title = title.slice(0, 120) || String(spec.title);
  const pic = await renderSpec(spec, palette, seed);
  return withSchool(async (q) => {
    const r = await q<{ id: string }>(`insert into studio_drawings (school_id, created_by, title, prompt, bg, palette, hl, seed, spec) values (current_school(), null, $1, $2, 'navy', $3, 'glow', $4, $5::jsonb) returning id`,
      [String(spec.title).slice(0, 120), what.slice(0, 2000), palette, seed, JSON.stringify(spec)]);
    // the picture counts as a little older than the drawing, so the Studio draws it again in the browser when it next opens
    await q(`update studio_drawings set pic = $2, pic_small = $3, pic_w = $4, pic_h = $5, pic_at = updated_at - interval '1 second' where id = $1`, [r[0].id, pic.jpg, pic.small, pic.w, pic.h]);
    return r[0].id;
  });
}

/** 20 Dec: lay a drawing's floor strokes again (the far edge of the surface) and draw its picture again. No call to Claude. */
export async function refloorDrawing(id: string): Promise<boolean> {
  const row = (await withSchool((q) => q<{ spec: Record<string, unknown>; palette: string; seed: number }>(`select spec, palette, seed from studio_drawings where id = $1`, [id])))[0];
  if (!row || !Array.isArray(row.spec?.parts)) return false;
  const spec = row.spec; roughFloor(spec, row.seed + 1);
  const pic = await renderSpec(spec, row.palette, row.seed);
  await withSchool(async (q) => {
    await q(`update studio_drawings set spec = $2::jsonb, updated_at = now() where id = $1`, [id, JSON.stringify(spec)]);
    await q(`update studio_drawings set pic = $2, pic_small = $3, pic_w = $4, pic_h = $5, pic_at = updated_at - interval '1 second' where id = $1`, [id, pic.jpg, pic.small, pic.w, pic.h]);
  });
  return true;
}
