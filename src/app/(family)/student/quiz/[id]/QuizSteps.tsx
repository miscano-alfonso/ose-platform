"use client";
import { useEffect, useState } from "react";

// 30 Nov (Alfonso: "is it a slideshow?"): one question at a time, like slides: a progress bar, Back and Next, then a page to
// check every answer before handing in. It works on the quiz form as the page drew it, so without scripts the quiz is
// simply all on one page.
export function QuizSteps({ form }: { form: string }) {
  const [i, setI] = useState(0), [n, setN] = useState(0), [answered, setAnswered] = useState<boolean[]>([]);
  const parts = () => { const f = document.getElementById(form) as HTMLFormElement | null;
    return { f, qs: f ? [...f.querySelectorAll<HTMLElement>(".qz-q")] : [], sub: f?.querySelector<HTMLElement>(".qz-submit") ?? null }; };
  useEffect(() => {
    const { f, qs } = parts(); if (!f || !qs.length) return;
    setN(qs.length); f.classList.add("qz-stepping");
    const upd = () => setAnswered(qs.map((q) => [...q.querySelectorAll<HTMLInputElement>("input")].some((x) => x.type === "radio" || x.type === "checkbox" ? x.checked : x.value.trim() !== "")));
    // Enter in a typed answer goes to the next question instead of handing in
    const key = (e: KeyboardEvent) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && f.dataset.review !== "1") { e.preventDefault(); setI((k) => k + 1); } };
    upd(); f.addEventListener("input", upd); f.addEventListener("change", upd); f.addEventListener("keydown", key);
    return () => { f.removeEventListener("input", upd); f.removeEventListener("change", upd); f.removeEventListener("keydown", key); };
  }, [form]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const { f, qs, sub } = parts(); if (!f || !n) return;
    const review = i >= n;
    qs.forEach((q, k) => { q.hidden = !review && k !== i; });
    if (sub) sub.hidden = !review;
    f.dataset.review = review ? "1" : "";
    if (!review) setTimeout(() => qs[i]?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true }), 30);
    f.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [i, n]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!n) return null;
  const review = i >= n, missing = answered.map((a, k) => a ? -1 : k).filter((k) => k >= 0), done = answered.filter(Boolean).length;
  return <div className="qz-steps">
    <div className="qz-prog" aria-hidden="true"><i style={{ width: `${Math.round((review ? n : i) / n * 100)}%` }} /></div>
    {review ? <div className="qz-rev"><b>Check your answers</b><span>{missing.length ? `${missing.length} not answered yet: ` : `All ${n} answered. Look them over, then hand it in.`}
        {missing.map((k) => <button key={k} type="button" className="qz-jump" onClick={() => setI(k)}>Question {k + 1}</button>)}</span>
      <button type="button" className="abtn" onClick={() => setI(n - 1)}>← Back to the questions</button></div>
    : <div className="qz-nav"><button type="button" className="abtn" onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0}>← Back</button>
      <span className="qz-pos">Question {i + 1} of {n}<small>{done} answered</small></span>
      <button type="button" className="abtn pri" onClick={() => setI(i + 1)}>{i === n - 1 ? "Check answers →" : "Next →"}</button></div>}
    <div className="qz-dots" role="group" aria-label="Questions">{answered.map((a, k) => <button key={k} type="button" aria-label={`Question ${k + 1}${a ? ", answered" : ""}`} aria-current={k === i ? "step" : undefined}
      className={`${a ? "a" : ""}${k === i ? " on" : ""}`} onClick={() => setI(k)}>{k + 1}</button>)}</div>
  </div>;
}
