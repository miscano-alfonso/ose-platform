import "server-only";
import { withSchool } from "./db";

/** 24 Dec (Alfonso): Families › Needs attention › To check: things for the office to look into (e.g. a payment that doesn't
 *  match the payment sheets), each marked resolved or sent to the Assistant for help. Kept in meet_kv "family_todos". */
export type FamilyTodo = { id: string; title: string; detail: string; family: string | null; status: "open" | "help" | "done"; at: string; by: string; doneAt?: string; doneBy?: string; helpAt?: string };
const KEY = "family_todos";
export async function getTodos(): Promise<FamilyTodo[]> {
  const r = await withSchool((q) => q<{ value: { items?: FamilyTodo[] } }>(`select value from meet_kv where key = $1`, [KEY])).catch(() => []);
  return r[0]?.value?.items ?? [];
}
export async function changeTodos(actorId: string, op: string, fn: (L: FamilyTodo[]) => FamilyTodo[]) {
  await withSchool(async (q) => {
    const cur = (await q<{ value: { items?: FamilyTodo[] } }>(`select value from meet_kv where key = $1`, [KEY]))[0]?.value?.items ?? [];
    const next = fn(cur).slice(-300);
    await q(`insert into meet_kv (school_id, key, value) values (current_school(), $1, $2) on conflict (school_id, key) do update set value = excluded.value, updated_at = now()`, [KEY, JSON.stringify({ items: next })]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, detail) values (current_school(), $1, 'family_todo', 'family', $2)`, [actorId, JSON.stringify({ op })]);
  });
}
