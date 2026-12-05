"use client";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";

// 5 Dec (Alfonso: "on hover, display the students who handed in late, and how many days late"): the "N late" count on a
// piece of work, with a list that opens on hover (or keyboard focus). Placed on the page itself (position: fixed, in the dashboard root), so a
// scrolling dashboard box doesn't cut it off.
export function LateTip({ list, n }: { list: { n: string; d: number | null }[]; n: number }) {
  const ref = useRef<HTMLSpanElement>(null), [at, setAt] = useState<{ x: number; y: number; up: boolean } | null>(null);
  const open = () => { const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const h = 40 + list.length * 24, up = r.bottom + 8 + h > window.innerHeight && r.top > h + 8;
    setAt({ x: Math.max(8, Math.min(r.left, window.innerWidth - 330)), y: up ? r.top - 6 : r.bottom + 6, up }); };
  const days = (d: number | null) => d ? `${d} day${d === 1 ? "" : "s"} late` : "late";
  return <span ref={ref} className="late-tip" tabIndex={0} onMouseEnter={open} onMouseLeave={() => setAt(null)} onFocus={open} onBlur={() => setAt(null)}
    onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (at) setAt(null); else open(); }} aria-label={`${n} late: ${list.map((x) => `${x.n}, ${days(x.d)}`).join("; ")}`}>
    <b className="mk-late">{n} late</b>
    {/* drawn in the dashboard's root, so a moving or scrolling card around it can't shift or cut it off */}
    {at && list.length > 0 && createPortal(<span className="late-pop" role="tooltip" style={{ left: at.x, top: at.y, transform: at.up ? "translateY(-100%)" : undefined }}>
      <span className="lt-h">Handed in late</span>
      {list.map((x, i) => <span key={i} className="lt-r"><span>{x.n}</span><span>{days(x.d)}</span></span>)}</span>, ref.current?.closest(".adm") ?? document.body)}
  </span>;
}
