import type { Metadata } from "next";
import { requireStudent } from "@/lib/family-auth";
import { withSchool } from "@/lib/db";
import { Shell } from "../Shell";
import { menuFor } from "@/lib/menu-config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My classes", robots: { index: false, follow: false } };

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const f = await requireStudent();
  const classes = await withSchool((q) => q<{ id: string; subject: string; colour: string }>(`select g.id, coalesce(sj.short_name, sj.name) as subject, coalesce(sj.colour, '#8494c2') as colour from enrolments x join course_groups g on g.id = x.group_id join subjects sj on sj.id = g.subject_id
    join levels l on l.id = g.level_id where x.student_id = $1 and x.status = 'active' and not x.is_taster order by l.sort_order, coalesce(sj.short_name, sj.name)`, [f.id]));
  return <Shell f={f} root="/student" groups={await menuFor("student", classes.map((c) => ({ label: c.subject, href: `/student/class/${c.id}`, icon: "cls", colour: c.colour })))}>{children}</Shell>;
}
