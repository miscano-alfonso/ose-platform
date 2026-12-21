"use client";
import { useEffect, useState } from "react";

/** Collapses the side menu to a narrow strip of icons, and expands it again (remembered in this browser).
 *  21 Dec (post builder handover §6): this replaces hiding the menu altogether. The round arrow button sits at the
 *  bottom of the menu. Collapsed, each item shows its icon with its name as a hover title; section headings and the
 *  footer text are hidden. Not on phone widths, where the menu sits across the top. */
export function SideToggle({ home }: { home?: { href: string; label: string } }) {
  void home;
  const [mini, setMini] = useState(false);
  useEffect(() => { try { setMini(localStorage.getItem("ose-side") === "closed"); } catch { /* private browsing */ } }, []);
  useEffect(() => {
    const app = document.querySelector(".adm .app");
    app?.classList.toggle("side-mini", mini); app?.classList.remove("side-closed");
    try { localStorage.setItem("ose-side", mini ? "closed" : "open"); } catch { /* */ }
    // names as hover titles while collapsed
    document.querySelectorAll<HTMLAnchorElement>(".adm .side .nav a").forEach((a) => {
      if (mini) { if (!a.title) { a.title = (a.querySelector("span")?.textContent ?? a.textContent ?? "").trim(); a.dataset.mt = "1"; } }
      else if (a.dataset.mt) { a.removeAttribute("title"); delete a.dataset.mt; }
    });
    // a roughly square logo can stand for itself in the strip (width up to 1.6 times its height)
    const img = document.querySelector<HTMLImageElement>(".adm .side .logo-i img"), logo = img?.closest(".logo");
    if (img && logo) { const f = () => { if (img.naturalWidth && img.naturalWidth <= 1.6 * img.naturalHeight) logo.classList.add("logo-sq"); }; if (img.complete) f(); else img.addEventListener("load", f, { once: true }); }
  }, [mini]);
  return <button type="button" className="side-toggle" onClick={() => setMini(!mini)} aria-expanded={!mini}
    aria-label={mini ? "Expand the menu" : "Collapse the menu"} title={mini ? "Expand the menu" : "Collapse the menu"}>
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d={mini ? "M7.5 4.5L13 10l-5.5 5.5" : "M12.5 4.5L7 10l5.5 5.5"} /></svg></button>;
}
