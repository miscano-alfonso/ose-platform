"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { familyTodoAction } from "../../actions";

/** 24 Dec (Alfonso): Families › Needs attention: on each row, Mark as resolved (it leaves the list until its state changes) or
 *  Ask for assistance (the ✦ Assistant looks into the family with you). Resolving changes no payments. */
export function FamRowActions({ fid, name, state, label, asked }: { fid: string; name: string; state: string; label: string; asked?: boolean }) {
  const router = useRouter(), [pending, start] = useTransition();
  const act = (op: string) => start(async () => { const fd = new FormData(); fd.set("op", op); fd.set("fid", fid); fd.set("fstate", state); fd.set("name", name); fd.set("label", label); fd.set("stay", "1"); await familyTodoAction(fd); router.refresh(); });
  const help = () => { window.dispatchEvent(new CustomEvent("ose-assistant-ask", { detail: { q: `Please help me check the ${name} family. Families shows “${label}”. Look up their courses and termly payments, tell me what is wrong and what you think is right, and suggest any change for me to approve.` } })); act("famhelp"); };
  return <span className="fr-acts">{asked && <span className="pill info">Assistance asked</span>}
    <button type="button" className="abtn sm pri" disabled={pending} onClick={() => act("famdone")}>Mark as resolved</button>
    <button type="button" className="abtn sm" disabled={pending} onClick={help}>✦ Ask for assistance</button></span>;
}
