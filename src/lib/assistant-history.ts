import "server-only";
import { withSchool } from "./db";

// 30 Nov: the Assistant's chat history: each person's own conversations (admin and teacher kept apart), newest first.
// Chats not touched for 6 months are cleared when the list is opened.
export type ChatArea = "admin" | "teacher";
export type ChatSummary = { id: string; title: string; updated_at: string; n: number };
const UUID = /^[0-9a-f-]{36}$/i;

export async function listChats(userId: string, area: ChatArea): Promise<ChatSummary[]> {
  return withSchool(async (q) => {
    await q(`delete from assistant_chats where user_id = $1 and updated_at < now() - interval '180 days'`, [userId]).catch(() => null);
    return q<ChatSummary>(`select id, title, updated_at::text, jsonb_array_length(messages)::int as n from assistant_chats where user_id = $1 and area = $2 order by updated_at desc limit 40`, [userId, area]);
  });
}
export async function getChat(userId: string, area: ChatArea, id: string) {
  if (!UUID.test(id)) return null;
  return (await withSchool((q) => q<{ id: string; title: string; messages: unknown[]; proposals: unknown[] }>(`select id, title, messages, proposals from assistant_chats where id = $1 and user_id = $2 and area = $3`, [id, userId, area])))[0] ?? null;
}
/** Save the conversation (new or existing). The title is the first question. */
export async function saveChat(userId: string, area: ChatArea, id: string | null, messages: unknown, proposals: unknown): Promise<string | null> {
  const msgs = (Array.isArray(messages) ? messages : []).slice(-80).map((m) => { const x = (m ?? {}) as Record<string, unknown>;
    return { role: ["user", "assistant", "tool"].includes(String(x.role)) ? String(x.role) : "tool", text: String(x.text ?? "").slice(0, 12000) }; });
  if (!msgs.some((m) => m.role === "user")) return id;
  const props = (Array.isArray(proposals) ? proposals : []).slice(-30);
  const title = (msgs.find((m) => m.role === "user")?.text ?? "Chat").replace(/\s+/g, " ").trim().slice(0, 90);
  const body = JSON.stringify(msgs), pj = JSON.stringify(props).slice(0, 200000);
  return withSchool(async (q) => {
    if (id && UUID.test(id)) { const r = await q<{ id: string }>(`update assistant_chats set messages = $3, proposals = $4, updated_at = now() where id = $1 and user_id = $2 returning id`, [id, userId, body, pj]); if (r.length) return r[0].id; }
    return (await q<{ id: string }>(`insert into assistant_chats (school_id, user_id, area, title, messages, proposals) values (current_school(), $1, $2, $3, $4, $5) returning id`, [userId, area, title || "Chat", body, pj]))[0].id;
  });
}
export async function deleteChat(userId: string, id: string) {
  if (UUID.test(id)) await withSchool((q) => q(`delete from assistant_chats where id = $1 and user_id = $2`, [id, userId]));
}
/** The history actions both Assistant APIs share (?action=history|load|save|delete). */
export async function historyAction(action: string, userId: string, area: ChatArea, b: Record<string, unknown>) {
  if (action === "history") return { chats: await listChats(userId, area) };
  if (action === "load") { const c = await getChat(userId, area, String(b.id ?? "")); return c ? { chat: c } : { error: "That chat wasn’t found." }; }
  if (action === "save") return { id: await saveChat(userId, area, typeof b.id === "string" ? b.id : null, b.messages, b.proposals) };
  if (action === "delete") { await deleteChat(userId, String(b.id ?? "")); return { ok: true }; }
  return null;
}
