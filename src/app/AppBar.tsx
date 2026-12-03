"use client";
import { useEffect } from "react";

// 3 Dec (Alfonso): the installed app's title bar takes the page's own background colour (light or dark, the school's brand),
// via <meta name="theme-color"> and --app-bar (globals.css draws the bar when the browser's title bar is hidden).
export function AppBar() {
  useEffect(() => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])');
    if (!meta) { meta = document.createElement("meta"); meta.name = "theme-color"; document.head.appendChild(meta); }
    const set = () => {
      const el = document.querySelector<HTMLElement>(".adm") ?? document.body;
      let c = getComputedStyle(el).backgroundColor;
      if (!c || c === "transparent" || c === "rgba(0, 0, 0, 0)") c = getComputedStyle(document.body).backgroundColor;
      if (!c || c === "rgba(0, 0, 0, 0)") return;
      // Chrome wants a plain colour; color-mix() results come back as "color(srgb r g b)"
      const m = c.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/);
      if (m) c = `rgb(${m.slice(1, 4).map((v) => Math.round(+v * 255)).join(",")})`;
      meta!.content = c; document.documentElement.style.setProperty("--app-bar", c);
    };
    set();
    const mo = new MutationObserver(() => requestAnimationFrame(set));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"], subtree: true });
    const mq = matchMedia("(prefers-color-scheme: dark)"); mq.addEventListener("change", set);
    const t = setInterval(set, 2000);   // page changes inside the app (another dashboard, another school's brand)
    return () => { mo.disconnect(); mq.removeEventListener("change", set); clearInterval(t); };
  }, []);
  return null;
}
