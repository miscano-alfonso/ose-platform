"use client";
import { useEffect, useRef } from "react";
import Link from "@/app/(site)/HoverLink";

// The public timetable as a week calendar (Option B): Monday to Friday, every level, each lesson placed at its time;
// lessons at the same time sit side by side. The level buttons sit in the page title panel (page.tsx).
export type Lesson = { d: number; t: string; mins: number; subject: string; short?: string; level: string; colour: string; href: string; teacher: string | null };
const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const PX = 1.75;   // pixels per minute
/** Dark or light text on a subject colour (#rrggbb), for the hover. */
const ink = (hex: string) => { const n = parseInt(hex.replace("#", ""), 16); if (Number.isNaN(n)) return "#ffffff"; const l = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; return l > 0.6 ? "#050f2d" : "#ffffff"; };
const m = (t: string) => { const [h, mm] = t.split(":").map(Number); return h * 60 + mm; };
// Name on the block: the subject's short name (Settings → Course labels → Short subject names, e.g. English,
// Literature, Science); when two lessons share a time and the name is still long, it's shortened further.
const tight = (s: string) => s.replace("English Language", "English").replace("English Literature", "Literature").replace("Business Studies", "Business").replace("Science Double Award", "Science").replace("Maths Foundation", "Maths Found.");
const label = (l: Lesson, shared: boolean) => { const n = l.short || l.subject; return shared ? tight(n) : n; };

export function WeekCalendar({ lessons, levels, initial }: { lessons: Lesson[]; levels: string[]; initial: string | null }) {
  // phones: the week scrolls sideways, so the day names live in their own strip that sticks under the level buttons and follows the sideways scroll
  const wk = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const w = wk.current, h = inner.current; if (!w || !h) return;
    const size = () => { const first = w.querySelector<HTMLElement>(".wk-day"); const last = w.querySelectorAll<HTMLElement>(".wk-day"); if (!first || !last.length) return;
      const l = last[last.length - 1]; h.style.width = `${l.offsetLeft + l.offsetWidth - first.offsetLeft}px`; h.style.gridTemplateColumns = [...last].map((d) => `${d.offsetWidth}px`).join(" "); };
    const move = () => { h.style.transform = `translateX(${-w.scrollLeft}px)`; };
    size(); move(); w.addEventListener("scroll", move, { passive: true }); addEventListener("resize", size);
    return () => { w.removeEventListener("scroll", move); removeEventListener("resize", size); };
  });
  const lv = initial;   // the level chosen with the buttons in the title panel (?level=)
  const shown = lessons.filter((l) => !lv || l.level === lv);
  if (!lessons.length) return <p className="empty">No lesson times published yet.</p>;
  const start = Math.min(...lessons.map((l) => m(l.t)));
  const end = Math.max(...lessons.map((l) => m(l.t) + l.mins));
  const days = [...new Set([1, 2, 3, 4, 5, ...lessons.map((l) => l.d)])].sort();
  const hours = [...new Set(lessons.map((l) => m(l.t)))].sort((a, b) => a - b);   // a line and label at each lesson start
  const H = (end - start) * PX;
  return <>
    <div className="wk-head" aria-hidden="true"><span className="wk-head-t" /><div className="wk-head-v"><div className="wk-head-in" ref={inner}>{days.map((d) => <b key={d}>{DAYS[d]}</b>)}</div></div></div>
    <div className="wk" ref={wk} style={{ ["--days" as string]: days.length }}>
      <div className="wk-times" style={{ height: H }} aria-hidden="true">{hours.map((h) => <span key={h} style={{ top: (h - start) * PX }}>{String(Math.floor(h / 60)).padStart(2, "0")}:{String(h % 60).padStart(2, "0")}</span>)}</div>
      {days.map((d) => {
        const mine = shown.filter((l) => l.d === d);
        const bySlot = new Map<string, Lesson[]>(); mine.forEach((l) => bySlot.set(l.t, [...(bySlot.get(l.t) ?? []), l]));
        return <div className="wk-day" key={d}><h3>{DAYS[d]}</h3>
          <div className="wk-col" style={{ height: H }}>
            {hours.map((h) => <i key={h} className="wk-line" style={{ top: (h - start) * PX }} />)}
            {[...bySlot.values()].flatMap((g) => g.map((l, k) => <Link key={`${l.href}${l.t}${k}`} href={l.href} className="wk-blk"
              title={`${l.level} ${l.subject} · ${DAYS[l.d]} ${l.t}${l.teacher ? ` · ${l.teacher}` : ""}`}
              style={{ ["--c" as string]: l.colour, ["--ct" as string]: ink(l.colour), top: (m(l.t) - start) * PX, height: l.mins * PX - 3, left: `calc(${k} * 100% / ${g.length})`, width: `calc(100% / ${g.length} - 3px)` }}>
              <b>{label(l, g.length > 1)}</b><span>{l.t}{lv ? "" : ` · ${l.level}`}</span></Link>))}
          </div></div>;
      })}
    </div>
  </>;
}
