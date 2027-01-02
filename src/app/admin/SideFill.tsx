"use client";
import { useEffect } from "react";

/** 2 Jan (Alfonso): no button any more. When the side menu's links are too long for the panel (it would have to scroll),
 *  the menu fits itself automatically: the open section's links share the height evenly, each on one line, at the size
 *  that fits (30 Dec "spread the menu" styles, class side-fill). When everything fits, the menu stays as Page styles set it.
 *  Computers only; not while the menu is collapsed to icons. */
export function SideFill() {
  useEffect(() => {
    const app = document.querySelector<HTMLElement>(".adm .app");
    const side = app?.querySelector<HTMLElement>(".side");
    if (!app || !side) return;
    try { localStorage.removeItem("ose-side-fill"); } catch { /* private browsing */ }
    const wide = window.matchMedia("(min-width:821px)");
    let busy = false;
    const fit = () => {
      if (busy) return;
      busy = true;
      app.classList.remove("side-fill");
      // measured without the fit styles, in the same frame, so nothing flickers
      const tooLong = wide.matches && !app.classList.contains("side-mini") && side.scrollHeight > side.clientHeight + 1;
      if (tooLong) app.classList.add("side-fill");
      busy = false;
    };
    let frame = 0;
    const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); };
    fit();
    const ro = new ResizeObserver(soon);
    ro.observe(side);   // the panel follows the window's height and width
    const nav = side.querySelector(".nav");
    const mo = new MutationObserver((list) => {
      // the menu's own class change (side-fill) isn't a reason to measure again; collapsing, or a new section, is
      if (list.some((m) => m.type === "childList" || (m.type === "attributes" && m.target === app && (m.oldValue ?? "").replace(/\bside-fill\b/, "").trim().split(/\s+/).sort().join(" ") !== app.className.replace(/\bside-fill\b/, "").trim().split(/\s+/).sort().join(" ")))) soon();
    });
    mo.observe(app, { attributes: true, attributeFilter: ["class"], attributeOldValue: true });
    if (nav) mo.observe(nav, { childList: true, subtree: true });
    wide.addEventListener("change", soon);
    return () => { ro.disconnect(); mo.disconnect(); wide.removeEventListener("change", soon); cancelAnimationFrame(frame); };
  }, []);
  return null;
}
