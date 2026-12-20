import { ImageResponse } from "next/og";
import { whiteRoundel } from "@/lib/roundels";
import { momentPicData, momentPicPath } from "@/lib/social";

// 20 Dec 2026 (Social upgrade §7): a moment's post picture for the weekly email, drawn on the server in the
// "picture + text" style: the course picture, "27 DEC · EVENT", the course title (with *italics*), a second line,
// the logo bottom left and the web address bottom right. The address carries a hash of what it shows, so it's cached for good.
export const runtime = "nodejs";

const fonts = new Map<string, Promise<ArrayBuffer | null>>();
function jost(weight: number, italic: boolean) { // the TTF from Google Fonts, once per server
  const k = `${weight}${italic ? "i" : ""}`;
  if (!fonts.has(k)) fonts.set(k, (async () => {
    try {
      const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Jost:ital,wght@${italic ? 1 : 0},${weight}`)).text();
      const u = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1]; if (!u) return null;
      return await (await fetch(u)).arrayBuffer();
    } catch { return null; }
  })());
  return fonts.get(k)!;
}
// sharp comes with Next.js (image optimisation); typed loosely so its ESM/CJS shapes both work
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sharp = (input?: any, opts?: any) => any;
async function sharpLib(): Promise<Sharp | null> { try { const m = (await import("sharp")) as unknown as { default?: Sharp }; return m.default ?? (m as unknown as Sharp); } catch { return null; } }
/** A picture as a PNG data address (cropped to w × h if given), or tinted one colour (for the logo on a light background). */
async function png(url: string, o: { w?: number; h?: number; tint?: string } = {}): Promise<{ src: string; w: number; h: number } | null> {
  try {
    const r = await fetch(url); if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer()); const sharp = await sharpLib(); if (!sharp) return null;
    if (o.w && o.h) return { src: `data:image/png;base64,${(await sharp(buf).resize(o.w, o.h, { fit: "cover", position: "attention" }).png().toBuffer()).toString("base64")}`, w: o.w, h: o.h };
    const im = sharp(buf, { density: 300 }); const meta = await im.metadata(); const W = meta.width || 800, H = meta.height || 240;
    let out = await im.png().toBuffer();
    if (o.tint) out = await sharp({ create: { width: W, height: H, channels: 4, background: o.tint } }).composite([{ input: out, blend: "dest-in" }]).png().toBuffer();
    return { src: `data:image/png;base64,${out.toString("base64")}`, w: W, h: H };
  } catch { return null; }
}
const lum = (hex: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return 0; const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((v) => v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4)); return .2126 * r + .7152 * g + .0722 * b; };

export async function GET(_req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const id = /^([0-9a-f]{6,20})-[0-9a-f]{10}\.png$/.exec(key)?.[1];
  if (!id) return new Response("Not found", { status: 404 });
  const d = await momentPicData(id).catch(() => null);
  if (!d || !d.it) return new Response("Not found", { status: 404 });
  const { x, it, base } = d;
  if (momentPicPath(x, it) !== `/moment-pic/${key}`) return Response.redirect(new URL(momentPicPath(x, it), base || "https://dev.ohsoed.co.uk"), 302);
  const bg = /^#[0-9a-f]{6}$/i.test(it.tileColor) ? it.tileColor : "#0F1747", dark = lum(bg) < .32;
  const ink = dark ? "#FFFFFF" : "#1E2828", muted = dark ? "rgba(255,255,255,.78)" : "rgba(30,40,40,.72)";
  const [cover, logo, f4, f6, f6i] = await Promise.all([
    png(base + whiteRoundel(it.subject || it.title)), // 20 Dec: the subject roundel in white, never a teacher's photo
    png(base + "/brand/logo", dark ? {} : { tint: "#0F1747" }),
    jost(400, false), jost(600, false), jost(600, true),
  ]);
  const label = [x.date ? new Date(x.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "", ({ fact: "Fact", birthday: "Birthday", anniversary: "Anniversary", news: "News", exhibition: "Exhibition", event: "Event" } as Record<string, string>)[x.kind] || x.kind].filter(Boolean).join(" · ").toUpperCase();
  const words: { w: string; i: boolean }[] = []; String(it.title).split("*").forEach((part, k) => part.split(/\s+/).filter(Boolean).forEach((w) => words.push({ w, i: k % 2 === 1 })));
  const len = String(it.title).replace(/\*/g, "").length, fs = len <= 22 ? 86 : len <= 40 ? 70 : 58;
  const second = it.partner ? `Taught by ${it.partner}` : it.subtitle || "";
  const domain = (base || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const lh = 62, lw = logo ? Math.round(lh * logo.w / logo.h) : 0;
  const fontList = [f4 && { name: "Jost", data: f4, weight: 400 as const, style: "normal" as const }, f6 && { name: "Jost", data: f6, weight: 600 as const, style: "normal" as const }, f6i && { name: "Jost", data: f6i, weight: 600 as const, style: "italic" as const }].filter(Boolean) as { name: string; data: ArrayBuffer; weight: 400 | 600; style: "normal" | "italic" }[];
  return new ImageResponse(
    <div style={{ width: 1080, height: 1080, display: "flex", flexDirection: "column", background: bg, padding: 60, fontFamily: "Jost" }}>
      {cover ? <div style={{ width: 960, height: 500, display: "flex", alignItems: "center", justifyContent: "flex-end", paddingRight: 40 }}><img src={cover.src} width={400} height={400} /></div> : <div style={{ height: 120, display: "flex" }} />}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 44, flexGrow: 1 }}>
        <div style={{ fontSize: 25, fontWeight: 600, letterSpacing: 3, color: muted }}>{label}</div>
        <div style={{ display: "flex", flexWrap: "wrap", fontSize: fs, fontWeight: 600, color: ink, marginTop: 14, lineHeight: 1.06 }}>
          {words.map((t, n) => <span key={n} style={{ fontStyle: t.i ? "italic" : "normal", marginRight: fs * .26 }}>{t.w}</span>)}
        </div>
        {second ? <div style={{ fontSize: 32, fontWeight: 400, color: ink, marginTop: 16 }}>{second}</div> : null}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
        {logo ? <img src={logo.src} width={lw} height={lh} /> : <div style={{ display: "flex" }} />}
        <div style={{ fontSize: 25, fontWeight: 400, color: muted }}>{domain}</div>
      </div>
    </div>,
    { width: 1080, height: 1080, fonts: fontList.length ? fontList : undefined, headers: { "cache-control": "public, max-age=31536000, immutable" } },
  );
}
