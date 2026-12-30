"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

type Box = HTMLInputElement | HTMLTextAreaElement;

/**
 * 30 Dec (Website editor, option A): a page's text form with a save bar that counts unsaved changes,
 * a Discard button, and a warning before leaving the page with changes not saved.
 */
export function DirtyForm({ action, children, hidden }: { action: (f: FormData) => Promise<void>; children: ReactNode; hidden?: Record<string, string> }) {
  const form = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(0);
  const [saving, setSaving] = useState(false);

  const count = () => {
    const el = form.current;
    if (!el) return;
    const boxes = [...el.querySelectorAll<Box>("input[name]:not([type=hidden]),textarea[name]")];
    setDirty(boxes.filter((b) => b.value !== b.defaultValue).length);
  };
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty && !saving) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving]);

  return <form ref={form} action={action} className="we-form" onInput={count} onSubmit={() => setSaving(true)}>
    {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    {children}
    <div className={`we-bar${dirty ? " on" : ""}`}>
      {/* buttons on the left, so the Assistant button (bottom right) never covers Save */}
      <button className="abtn pri" type="submit" disabled={!dirty || saving}>{saving ? "Saving…" : "Save"}</button>
      <button className="abtn" type="button" disabled={!dirty} onClick={() => { form.current?.reset(); setDirty(0); }}>Discard</button>
      <span className="we-dirty" aria-live="polite">{dirty ? <><span className="dot" aria-hidden="true">●</span> {dirty} unsaved change{dirty === 1 ? "" : "s"}</> : "No changes yet. Clear a box to go back to the original text."}</span>
    </div>
  </form>;
}
