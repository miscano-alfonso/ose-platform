import "server-only";
import { withSchool } from "./db";

// 2 Dec (Alfonso): every dashboard (admin, teacher, parent, student) reloads its information every few minutes.
// Set on Settings → School settings; 0 = off. Stored in meet_kv 'dash_refresh'.
export const REFRESH_CHOICES = [0, 1, 2, 5, 10, 15, 30];
export async function refreshMinutes(): Promise<number> {
  const v = await withSchool((q) => q<{ value: { minutes?: number } }>(`select value from meet_kv where key = 'dash_refresh'`)).then((r) => r[0]?.value?.minutes).catch(() => undefined);
  return typeof v === "number" && REFRESH_CHOICES.includes(v) ? v : 5;
}
export async function setRefreshMinutes(minutes: number) {
  if (!REFRESH_CHOICES.includes(minutes)) return;
  await withSchool((q) => q(`insert into meet_kv (school_id, key, value) values (current_school(), 'dash_refresh', $1) on conflict (school_id, key) do update set value = excluded.value, updated_at = now()`, [JSON.stringify({ minutes })]));
}
