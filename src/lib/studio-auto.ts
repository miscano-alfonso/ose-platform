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
  const W = 1200, H = 1200, palette = paletteFor(subject), seed = Math.floor(Math.random() * 1e6);
  const spec = await claudeSpec(what, W, H);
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
