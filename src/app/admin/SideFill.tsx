"use client";
import { useEffect, useState } from "react";

/** 30 Dec (Alfonso): "spread the menu": the side menu's items share out the menu's height evenly, and their text and
 *  icons grow or shrink to fit (bigger on a tall wide screen, smaller on a laptop). Remembered in this browser, as each
 *  screen is different. Computers only; not while the menu is collapsed to icons. */
export function SideFill() {
  const [on, setOn] = useState(false);
  useEffect(() => { try { setOn(localStorage.getItem("ose-side-fill") === "on"); } catch { /* private browsing */ } }, []);
  useEffect(() => {
    document.querySelector(".adm .app")?.classList.toggle("side-fill", on);
    try { localStorage.setItem("ose-side-fill", on ? "on" : "off"); } catch { /* */ }
  }, [on]);
  return <button type="button" className="side-toggle side-fill-btn" onClick={() => setOn(!on)} aria-pressed={on}
    aria-label={on ? "Menu: back to normal spacing" : "Menu: spread to fill the height"} title={on ? "Menu: back to normal spacing" : "Menu: spread to fill the height"}>
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {on ? <path d="M10 2.5v4M7.5 4.5L10 7l2.5-2.5M10 17.5v-4M7.5 15.5L10 13l2.5 2.5M5 10h10" /> : <path d="M10 2.5v15M7.5 5L10 2.5 12.5 5M7.5 15l2.5 2.5 2.5-2.5M5 10h10" />}</svg></button>;
}
