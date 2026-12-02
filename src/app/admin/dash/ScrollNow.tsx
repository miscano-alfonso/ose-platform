"use client";
import { useCallback, useEffect, useRef, useState } from "react";

// 2 Dec (Alfonso, option 2 "Scroll to now"): the Today list keeps its time order but opens scrolled so the live (or next)
// lesson is at the top. "↑ N earlier lessons" scrolls up to the finished ones; once you've scrolled away, "↓ Back to now"
// brings it back. It returns to now by itself when the page opens, and when a lesson starts or ends (checked every 30s,
// unless you've scrolled in the last 2 minutes). Rows carry data-s / data-e (HH:MM) and data-x (cancelled).
const hhmm = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London" });

export function ScrollNow({ today, label, className, children }: { today: boolean; label: string; className: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [st, setSt] = useState({ above: 0, away: false });
  const target = useRef<HTMLElement | null>(null), touched = useRef(0), auto = useRef(false);
  const rows = () => [...(box.current?.querySelectorAll<HTMLElement>("[data-s]") ?? [])];
  const find = useCallback(() => {
    const all = rows(); if (!all.length) return null;
    if (!today) return all[0];
    const now = hhmm();
    return all.find((r) => r.dataset.x !== "1" && (r.dataset.e ?? "") > now) ?? null;   // the live one, or else the next
  }, [today]);
  const topOf = (el: HTMLElement) => el.offsetTop - (box.current?.firstElementChild instanceof HTMLElement ? box.current.firstElementChild.offsetTop : 0);
  const update = useCallback(() => {
    const b = box.current, t = target.current; if (!b) return;
    if (!t || b.scrollHeight <= b.clientHeight + 2) { setSt({ above: 0, away: false }); return; }
    const want = Math.min(topOf(t), b.scrollHeight - b.clientHeight);
    const above = rows().indexOf(t);
    setSt({ above, away: b.scrollTop < want - 12 });
  }, []);
  const goNow = useCallback((smooth: boolean) => {
    const b = box.current, t = target.current; if (!b) return;
    auto.current = true;
    b.scrollTo({ top: t ? topOf(t) : 0, behavior: smooth ? "smooth" : "auto" });
    setTimeout(() => { auto.current = false; update(); }, smooth ? 450 : 0);
  }, [update]);
  useEffect(() => {
    target.current = find(); goNow(false);
    const b = box.current;
    const onScroll = () => { if (!auto.current) touched.current = Date.now(); update(); };
    b?.addEventListener("scroll", onScroll, { passive: true });
    const iv = setInterval(() => {
      const t = find();
      if (t !== target.current) { target.current = t; if (Date.now() - touched.current > 120e3) goNow(true); else update(); }
    }, 30e3);
    return () => { b?.removeEventListener("scroll", onScroll); clearInterval(iv); };
  }, [find, goNow, update]);
  return <div className="sn-wrap">
    {st.above > 0 && !st.away && <button type="button" className="sn-btn sn-up" onClick={() => { touched.current = Date.now(); auto.current = true; box.current?.scrollTo({ top: 0, behavior: "smooth" }); setTimeout(() => { auto.current = false; update(); }, 450); }}>↑ {st.above} earlier lesson{st.above === 1 ? "" : "s"}</button>}
    <div className="sn-frame">
      <div ref={box} className={className} tabIndex={0} role="region" aria-label={label} style={{ position: "relative" }}>{children}</div>
      {st.away && <button type="button" className="sn-btn sn-now" onClick={() => goNow(true)}>↓ Back to now</button>}
    </div>
  </div>;
}
