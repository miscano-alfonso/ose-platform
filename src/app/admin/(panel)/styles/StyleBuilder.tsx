"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { STYLE_GROUPS, FONTS, WEIGHTS, scheme, stylesCss, fontsHref, type Device, type SiteStyles, type FontChoice, type StyleKind } from "@/lib/styles";
import { saveStylesAction } from "../../actions";

const SITE_PAGES: [string, string][] = [["Homepage", "/"], ["Courses", "/courses"], ["Other services", "/other-services"], ["Term dates", "/term-dates"],
  ["People", "/people"], ["Prices", "/pricing"], ["Calculator", "/calculator"], ["Timetable", "/timetable"], ["FAQs", "/faq"], ["Contact", "/contact"], ["My Account (sign in)", "/account"]];
const WIDTH: Record<Device, number> = { desktop: 1440, phone: 390 };
const DASH_PAGES: [string, string][] = [["Admin dashboard", "/admin"], ["Families", "/admin/families"], ["Payments", "/admin/payments"], ["Classes", "/admin/classes"],
  ["Timetable", "/admin/timetable"], ["Jobs", "/admin/jobs"], ["Registers", "/admin/attendance"], ["Messages", "/admin/messages"]];
// 26 Nov: each dashboard has its own preview pages
const WHO_PAGES: Record<string, [string, string][]> = {
  teacher: [["My day", "/admin/teacher"], ["My classes", "/admin/teacher/classes"], ["Marking", "/admin/teacher/marking"], ["Messages", "/admin/teacher/messages"], ["Reports", "/admin/teacher/reports"], ["My timetable", "/admin/teacher/timetable"]],
  parent: [["Home", "/parent"], ["Messages", "/parent/messages"], ["Reports", "/parent/reports"], ["Payments", "/parent/payments"], ["Timetable", "/parent/attendance"], ["Workshops", "/parent/workshops"]],
  student: [["Home", "/student"], ["Messages", "/student/messages"], ["Chat", "/student/chat"], ["Rewards", "/student/rewards"], ["Resources", "/student/resources"]],
};
const HEAD_IDS = /^(hero_h1|page_h1|sec_h2|card_h3|d_h1|d_h2|d_tile)$/;

export function StyleBuilder({ saved, kind = "site", who = "admin", own = false, previewAs = "" }: { saved: SiteStyles; kind?: StyleKind; who?: string; own?: boolean; previewAs?: string }) {
  const { tokens: TOKENS, scopes: SCOPES } = scheme(kind);
  const PAGES = kind === "dash" ? WHO_PAGES[who] ?? DASH_PAGES : SITE_PAGES;
  const PROBES = useMemo(() => TOKENS.map(({ id, sel, prop }) => ({ id, sel, prop })), [TOKENS]);
  const noun = kind === "dash" ? "dashboard" : "website";
  const [styles, setStyles] = useState<SiteStyles>(saved);
  const [device, setDevice] = useState<Device>("desktop");
  const [page, setPage] = useState(PAGES[0][1]);
  const [sizes, setSizes] = useState<Record<string, number | null>>({});
  const [box, setBox] = useState({ w: 800, h: 700 });
  const frame = useRef<HTMLIFrameElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const css = useMemo(() => stylesCss(styles, kind), [styles, kind]);
  const dirty = JSON.stringify(styles) !== JSON.stringify(saved);

  const fonts = useMemo(() => fontsHref(styles), [styles]);
  // on the phone preview, the website menu list is shown open while the menu settings are open, so changes to it can be seen
  const [navOpen, setNavOpen] = useState(false);
  const menu = kind === "site" && device === "phone" && navOpen;
  const send = useCallback(() => frame.current?.contentWindow?.postMessage({ type: "ose-styles", css, fonts, probes: PROBES, menu }, location.origin), [css, fonts, PROBES, menu]);
  useEffect(() => { send(); }, [send, device]);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.type === "ose-ready") send();
      if (e.data?.type === "ose-sizes") setSizes(e.data.sizes ?? {});
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [send]);
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (id: string, v: number | null) => setStyles((s) => {
    const d = { ...s[device] }; if (v == null) delete d[id]; else d[id] = v;
    return { ...s, [device]: d };
  });
  const setFont = (id: string, patch: FontChoice) => setStyles((s) => {
    const all = { ...(s.fonts ?? {}) }; const next = { ...all[id], ...patch };
    if (!next.family) delete next.family; if (!next.weight) delete next.weight;
    if (next.family || next.weight) all[id] = next; else delete all[id];
    return { ...s, fonts: all };
  });
  const fontCount = Object.keys(styles.fonts ?? {}).length;
  const FontPick = ({ id, def }: { id: string; def: string }) => { // called as a function so the selects keep focus
    const f = styles.fonts?.[id] ?? {};
    return <div className={`sb-font${f.family || f.weight ? " set" : ""}`}>
      <select aria-label="Font" value={f.family ?? ""} onChange={(e) => setFont(id, { family: e.target.value || undefined })}>
        <option value="">{def}</option>{FONTS.map((o) => <option key={o.name} value={o.name}>{o.name}</option>)}</select>
      <select aria-label="Weight" value={f.weight ?? ""} onChange={(e) => setFont(id, { weight: Number(e.target.value) || undefined })}>
        <option value="">Default weight</option>{WEIGHTS.map(([n, l]) => <option key={n} value={n}>{l} ({n})</option>)}</select>
    </div>;
  };
  const w = WIDTH[device];
  const scale = Math.min(1, box.w / w);
  const changed = Object.keys(styles[device]).length;

  return <div className="sb">
    <div className="sb-side">
      <div className="sb-bar">
        <div className="seg" role="group" aria-label="Device">
          {(["desktop", "phone"] as Device[]).map((d) => <button key={d} type="button" className={device === d ? "on" : ""} aria-pressed={device === d} onClick={() => setDevice(d)}>{d === "desktop" ? "Desktop" : "Phone"}</button>)}
        </div>
        <label className="fld sb-page">Preview page<select value={page} onChange={(e) => setPage(e.target.value)}>{PAGES.map(([l, h]) => <option key={h} value={h}>{l}</option>)}</select></label>
      </div>
      <p className="muted sb-note">{device === "desktop" ? `Desktop sizes apply to screens wider than 820px${kind === "site" ? " (the menu: wider than 1080px)" : ""}.` : `Phone sizes apply to screens 820px wide or less${kind === "site" ? " (the menu: 1080px or less, where it becomes a list)" : ""}.`} {changed ? `${changed} changed for ${device}.` : "Nothing changed yet; everything uses the default."}</p>
      <details className="sb-grp" open>
        <summary>Fonts</summary>
        <p className="muted sb-note">Fonts and weights apply on every screen size. Each text item below can also have its own.</p>
        {SCOPES.map((sc) => <div key={sc.id} className="sb-row sb-frow">
          <div className="sb-lab"><label>{sc.label}</label><small>{sc.hint}</small></div>
          {FontPick({ id: sc.id, def: sc.id === "site" ? "Jost (current)" : `Same as ${noun} font` })}
        </div>)}
        {fontCount > 0 && <button type="button" className="abtn sm" style={{ justifySelf: "start", marginTop: 6 }} onClick={() => setStyles((s) => ({ ...s, fonts: {} }))}>Reset all fonts</button>}
      </details>
      {STYLE_GROUPS.map((g) => <details key={g} className="sb-grp" open={g === "Headings"} onToggle={g === "Navigation & buttons" ? (e) => setNavOpen(e.currentTarget.open) : undefined}>
        <summary>{g}</summary>
        {TOKENS.filter((t) => t.group === g && (!t.only || t.only === device)).map((t) => {
          const v = styles[device][t.id]; const seen = t.choices || t.noCss ? t.dflt : t.upTo ? (styles.desktop.nav ?? sizes.nav) != null ? Math.round((styles.desktop.nav ?? sizes.nav)! * 0.85 * 2) / 2 : undefined : sizes[t.id]; const shown = v ?? seen ?? Math.round((t.min + t.max) / 2);
          const off = v == null && seen == null;
          return <div key={t.id} className={`sb-row${v != null ? " set" : ""}`}>
            <div className="sb-lab"><label htmlFor={`sb-${t.id}`}>{t.label}</label>{t.hint && <small>{t.hint}</small>}{off && <small>Not on this preview page</small>}</div>
            {t.choices ? <select id={`sb-${t.id}`} className="mini" value={shown} onChange={(e) => set(t.id, Number(e.target.value))} style={{ gridColumn: "span 2" }}>{t.choices.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}</select>
            : <><input id={`sb-${t.id}`} type="range" min={t.min} max={t.max} step={t.step} value={shown} onChange={(e) => set(t.id, Number(e.target.value))} />
            <span className="sb-val">{off ? "–" : t.unit ? `${Math.round(shown * 10) / 10}px` : Math.round(shown * 100) / 100}</span></>}
            {v != null ? <button type="button" className="abtn sm" onClick={() => set(t.id, null)} title="Back to the default">Reset</button> : <span className="sb-def">Default</span>}
            {t.prop === "font-size" && !t.upTo && FontPick({ id: t.id, def: HEAD_IDS.test(t.id) ? "Same as headings font" : `Same as ${noun} font` })}
          </div>;
        })}
      </details>)}
      <form action={saveStylesAction} className="sb-save">
        <input type="hidden" name="styles" value={JSON.stringify(styles)} /><input type="hidden" name="kind" value={kind} /><input type="hidden" name="who" value={who} />
        <button className="abtn pri" type="submit" disabled={!dirty}>{dirty ? "Save and publish" : "Saved"}</button>
        <button className="abtn" type="button" disabled={!dirty} onClick={() => setStyles(saved)}>Undo changes</button>
        <button className="abtn" type="button" onClick={() => setStyles((s) => ({ ...s, [device]: {} }))} disabled={!changed}>Reset all {device}</button>
        {kind === "dash" && who !== "admin" && own && <button className="abtn" type="submit" name="reset" value="1" title={`Forget the ${who} dashboard's own styles`}>Use the admin styles</button>}
      </form>
    </div>
    <div className="sb-view" ref={wrap}>
      <div className="sb-frame" style={{ width: w * scale, height: box.h - 30 }}>
        <iframe ref={frame} title="Website preview" src={previewAs ? `${page}${page.includes("?") ? "&" : "?"}ose_preview=${encodeURIComponent(previewAs)}` : page} onLoad={send}
          style={{ width: w, height: (box.h - 30) / scale, transform: `scale(${scale})`, transformOrigin: "0 0" }} />
      </div>
      <p className="muted sb-cap">{device === "desktop" ? `Desktop, ${w}px wide${scale < 1 ? ` (shown at ${Math.round(scale * 100)}%)` : ""}` : `Phone, ${w}px wide`}. Links inside the preview work, so you can click through the site.</p>
    </div>
  </div>;
}
