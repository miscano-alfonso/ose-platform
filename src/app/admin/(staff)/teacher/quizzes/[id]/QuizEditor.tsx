"use client";
import { useRef, useState } from "react";

// 30 Nov: the quiz editor. Each question: its type, the question, the options and which are right (or the accepted
// answers / the number), marks and an optional explanation shown after students finish. Saved as one JSON field.
type QType = "choice" | "multi" | "short" | "number";
type Q = { id: string; type: QType; text: string; options?: string[]; answer: unknown; marks: number; explain?: string };
const TYPES: [QType, string][] = [["choice", "Multiple choice (one answer)"], ["multi", "Multiple choice (several answers)"], ["short", "Short answer"], ["number", "Number"]];
const rid = () => Math.random().toString(36).slice(2, 10);
const blank = (type: QType = "choice"): Q => ({ id: rid(), type, text: "", marks: 1, ...(type === "choice" ? { options: ["", ""], answer: 0 } : type === "multi" ? { options: ["", "", ""], answer: [] } : type === "number" ? { answer: { value: 0, within: 0 } } : { answer: [] }) });

export function QuizEditor({ id, title0, intro0, due0, show0, steps0, questions0, locked, action }: { id: string; title0: string; intro0: string; due0: string; show0: boolean; steps0: boolean; questions0: Q[]; locked: boolean; action: (f: FormData) => Promise<void> }) {
  const [qs, setQs] = useState<Q[]>(questions0.length ? questions0 : [blank()]);
  const then = useRef<HTMLInputElement>(null);   // which button was pressed (set before the form is read)
  const set = (i: number, p: Partial<Q>) => setQs((all) => all.map((q, k) => k === i ? { ...q, ...p } : q));
  const move = (i: number, d: number) => setQs((all) => { const n = [...all]; const j = i + d; if (j < 0 || j >= n.length) return n; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const changeType = (i: number, type: QType) => setQs((all) => all.map((q, k) => k !== i ? q : { ...blank(type), id: q.id, text: q.text, marks: q.marks, explain: q.explain,
    ...((type === "choice" || type === "multi") && q.options ? { options: q.options, answer: type === "multi" ? [] : 0 } : {}) }));
  const total = qs.reduce((a, q) => a + (Number(q.marks) || 0), 0);
  return <form action={action} className="qe">
    <input type="hidden" name="id" value={id} /><input type="hidden" name="questions" value={JSON.stringify(qs)} /><input type="hidden" name="then" ref={then} defaultValue="save" />
    <div className="eform">
      <label className="fld" style={{ flex: "1 1 320px" }}>Title<input name="title" defaultValue={title0} maxLength={200} required /></label>
      <label className="fld">Due (optional)<input type="date" name="due_on" defaultValue={due0} /></label>
      <label className="chk" style={{ alignSelf: "center" }}><input type="checkbox" name="show_answers" defaultChecked={show0} /> Show the answers once a student finishes</label>
      <label className="chk" style={{ alignSelf: "center" }}><input type="checkbox" name="one_at_a_time" defaultChecked={steps0} /> One question at a time, like slides</label>
    </div>
    <label className="fld" style={{ display: "block", margin: "10px 0 14px" }}>Introduction (optional)<textarea name="intro" rows={2} defaultValue={intro0} maxLength={2000} placeholder="e.g. 10 minutes. Show your working on paper." style={{ width: "100%" }} /></label>
    {locked && <p className="note">Students can take this quiz now, so its questions and answers are locked. You can still change the title, introduction, due date and explanations.</p>}
    <ol className="qe-list">{qs.map((q, i) => <li key={q.id} className="qe-q">
      <div className="qe-top"><span className="qe-n">{i + 1}</span>
        <select value={q.type} onChange={(e) => changeType(i, e.target.value as QType)} disabled={locked} aria-label="Question type">{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <label className="qe-marks">Marks<input type="number" min={0} max={50} value={q.marks} disabled={locked} onChange={(e) => set(i, { marks: Number(e.target.value) })} /></label>
        <span className="grow" />
        <button type="button" className="abtn sm" onClick={() => move(i, -1)} disabled={i === 0 || locked} aria-label="Move up">↑</button>
        <button type="button" className="abtn sm" onClick={() => move(i, 1)} disabled={i === qs.length - 1 || locked} aria-label="Move down">↓</button>
        <button type="button" className="abtn sm" onClick={() => setQs((all) => all.filter((_, k) => k !== i))} disabled={locked || qs.length === 1}>Remove</button></div>
      <textarea className="qe-text" rows={2} value={q.text} placeholder="The question" onChange={(e) => set(i, { text: e.target.value })} maxLength={2000} />
      {(q.type === "choice" || q.type === "multi") && <div className="qe-opts">
        {(q.options ?? []).map((o, k) => { const right = q.type === "multi" ? (q.answer as number[]).includes(k) : q.answer === k;
          return <div key={k} className={`qe-opt${right ? " right" : ""}`}>
            <label title="The right answer"><input type={q.type === "multi" ? "checkbox" : "radio"} name={`r_${q.id}`} checked={right} disabled={locked}
              onChange={() => set(i, { answer: q.type === "multi" ? (right ? (q.answer as number[]).filter((x) => x !== k) : [...(q.answer as number[]), k].sort()) : k })} /> Right</label>
            <input value={o} placeholder={`Option ${k + 1}`} maxLength={400} disabled={locked} onChange={(e) => set(i, { options: q.options!.map((x, j) => j === k ? e.target.value : x) })} />
            <button type="button" className="abtn sm" disabled={locked || (q.options?.length ?? 0) <= 2} aria-label="Remove option"
              onClick={() => set(i, { options: q.options!.filter((_, j) => j !== k), answer: q.type === "multi" ? (q.answer as number[]).filter((x) => x !== k).map((x) => x > k ? x - 1 : x) : (q.answer as number) === k ? 0 : (q.answer as number) > k ? (q.answer as number) - 1 : q.answer })}>✕</button></div>; })}
        {!locked && (q.options?.length ?? 0) < 10 && <button type="button" className="abtn sm" onClick={() => set(i, { options: [...(q.options ?? []), ""] })}>+ Option</button>}</div>}
      {q.type === "short" && <label className="fld qe-wide">Accepted answers, one per line (capitals and full stops don’t matter)
        <textarea rows={2} disabled={locked} value={(q.answer as string[]).join("\n")} onChange={(e) => set(i, { answer: e.target.value.split("\n") })} /></label>}
      {q.type === "number" && <div className="eform"><label className="fld">Answer<input type="number" step="any" disabled={locked} value={(q.answer as { value: number }).value} onChange={(e) => set(i, { answer: { ...(q.answer as object), value: Number(e.target.value) } })} /></label>
        <label className="fld">Allow ±<input type="number" step="any" min={0} disabled={locked} value={(q.answer as { within: number }).within} onChange={(e) => set(i, { answer: { ...(q.answer as object), within: Number(e.target.value) } })} /></label></div>}
      <label className="fld qe-wide">Explanation shown after they finish (optional)<textarea rows={1} value={q.explain ?? ""} maxLength={1000} onChange={(e) => set(i, { explain: e.target.value })} /></label>
    </li>)}</ol>
    {!locked && <div className="qe-add">{TYPES.map(([v, l]) => <button key={v} type="button" className="abtn sm" onClick={() => setQs((all) => [...all, blank(v)])}>+ {l}</button>)}</div>}
    <div className="qe-save"><span className="muted">{qs.length} question{qs.length === 1 ? "" : "s"} · {total} mark{total === 1 ? "" : "s"}</span>
      <button className="abtn" type="submit" onClick={() => { if (then.current) then.current.value = "save"; }}>Save</button>
      {!locked && <button className="abtn pri" type="submit" onClick={() => { if (then.current) then.current.value = "open"; }}>Save and open to students</button>}</div>
  </form>;
}
