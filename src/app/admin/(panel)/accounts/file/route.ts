import { type NextRequest } from "next/server";
import { currentStaff } from "@/lib/auth";
import { financeCsv } from "@/lib/finance";

export const dynamic = "force-dynamic";

// Finance → Accounts: the year as a spreadsheet (admins only).
export async function GET(req: NextRequest) {
  const me = await currentStaff().catch(() => null);
  if (!me || me.role !== "school_admin") return new Response("Not allowed.", { status: 403 });
  const y = Number(req.nextUrl.searchParams.get("y"));
  if (!Number.isInteger(y) || y < 2000 || y > 2100) return new Response("Choose a year.", { status: 400 });
  const f = await financeCsv(y);
  return new Response(f.body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${f.name}"`, "cache-control": "no-store" } });
}
