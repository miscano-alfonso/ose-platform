import "server-only";
import { randomInt, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/** 30 Dec (Alfonso): sign-in by a 6-digit emailed code (parents, students, teachers). Works once, for 10 minutes; 5 wrong tries
 *  and it's dropped. Only a keyed hash of the code is stored. The address waiting for its code is kept in a short cookie, so it
 *  never goes in the page address. */
export const CODE_MINUTES = 10;
export const MAX_TRIES = 5;
export const PENDING_COOKIE = "ose_code_for";
const key = () => process.env.JOIN_SECRET || process.env.DATABASE_URL || "ose-sign-in";
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const hashCode = (id: string, code: string) => createHmac("sha256", key()).update(`${id}:${code}`).digest("hex");
export const sameHash = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** "123456" from what was typed ("123 456", "123-456"). */
export const cleanCode = (s: string) => s.replace(/\D/g, "").slice(0, 6);
/** The code spaced for reading in the email: "123 456". */
export const spaced = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`;

export async function setPending(kind: "family" | "staff", email: string) {
  (await cookies()).set(`${PENDING_COOKIE}_${kind}`, email, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 30 * 60 });
}
export async function getPending(kind: "family" | "staff"): Promise<string | null> {
  const v = (await cookies()).get(`${PENDING_COOKIE}_${kind}`)?.value ?? "";
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) && v.length <= 200 ? v : null;
}
export async function clearPending(kind: "family" | "staff") { (await cookies()).delete(`${PENDING_COOKIE}_${kind}`); }
/** "a•••@gmail.com" for the page. */
export const masked = (e: string) => { const [u, d] = e.split("@"); return `${u.slice(0, 1)}${"•".repeat(Math.max(2, Math.min(6, u.length - 1)))}@${d}`; };
