"use client";
import Link from "next/link";
import { useState } from "react";
import { MoreList } from "../MoreList";

/** 24 Dec (Alfonso): Dashboard › Needs attention: the chips filter the list (click again, or "All", to show everything). */
export function AttentionList({ items, pill }: { items: { kind: string; title: string; detail: string; href: string }[]; pill: Record<string, [string, string]> }) {
  const [on, setOn] = useState<string | null>(null);
  const counts = items.reduce<Record<string, number>>((a, x) => ({ ...a, [x.kind]: (a[x.kind] ?? 0) + 1 }), {});
  const shown = on ? items.filter((x) => x.kind === on) : items;
  const P = (k: string) => pill[k] ?? ["mute", k];
  return <>
    <div className="dx-chips" role="group" aria-label="Show only">
      {on && <button type="button" className="pill mute dx-chip" onClick={() => setOn(null)}>All {items.length}</button>}
      {Object.entries(counts).map(([k, n]) => <button type="button" key={k} className={`pill ${P(k)[0]} dx-chip${on === k ? " on" : ""}`} aria-pressed={on === k} onClick={() => setOn(on === k ? null : k)}>{n} · {P(k)[1].toLowerCase()}</button>)}
    </div>
    <MoreList key={on ?? "all"} className="dx-list" limit={4}>{shown.map((a, i) => <Link className={`dx-item ${P(a.kind)[0]}`} key={i} href={a.href}>
      <span className="t"><span className={`pill ${P(a.kind)[0]}`}>{P(a.kind)[1]}</span><b>{a.title}</b><span>{a.detail}</span></span><span className="go" aria-hidden="true">→</span></Link>)}</MoreList>
  </>;
}
