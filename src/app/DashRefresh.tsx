"use client";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

// 2 Dec: reloads the dashboard's information every few minutes (School settings), without reloading the page.
// It waits while someone is typing or has unsaved changes in a form, and while the tab is hidden (then refreshes as
// soon as it's looked at again, if a refresh was due).
export function DashRefresh({ minutes }: { minutes: number }) {
  const router = useRouter(), path = usePathname();
  const dirty = useRef(false), due = useRef(false);
  useEffect(() => { dirty.current = false; }, [path]);
  useEffect(() => {
    if (!minutes) return;
    const busy = () => { const a = document.activeElement as HTMLElement | null;
      return dirty.current || !!(a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) || !!document.querySelector("dialog[open], aside.ag"); };
    const go = () => { if (document.visibilityState !== "visible" || busy()) { due.current = true; return; } due.current = false; router.refresh(); };
    const onInput = (e: Event) => { if ((e.target as HTMLElement)?.closest?.("form")) dirty.current = true; };
    const onSubmit = () => { dirty.current = false; };
    const onVis = () => { if (document.visibilityState === "visible" && due.current) go(); };
    document.addEventListener("input", onInput, true); document.addEventListener("submit", onSubmit, true); document.addEventListener("visibilitychange", onVis);
    const t = setInterval(go, minutes * 60e3);
    return () => { clearInterval(t); document.removeEventListener("input", onInput, true); document.removeEventListener("submit", onSubmit, true); document.removeEventListener("visibilitychange", onVis); };
  }, [minutes, router]);
  return null;
}
