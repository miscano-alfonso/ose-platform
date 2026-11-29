import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/family-auth";
import { studentQuiz } from "@/lib/quizzes";
import { withSchool } from "@/lib/db";
import { roundelSrc, subjectColour } from "../../../../(site)/CourseCard";
import { submitQuizAction } from "../../../actions";
import { QuizView } from "./QuizView";

export const dynamic = "force-dynamic";

// 30 Nov: a quiz from the student's teacher, in OH-SO ED's look: the subject's roundel and colour. It marks itself.
export default async function StudentQuizPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const [{ id }, sp, f] = await Promise.all([params, searchParams, requireStudent()]);
  const d = await studentQuiz(f.id, id);
  if (!d) notFound();
  const demo = (await withSchool((q) => q<{ is_demo: boolean }>(`select is_demo from schools where id = current_school()`)))[0]?.is_demo ?? false;
  return <QuizView d={d} roundel={roundelSrc(d.cls.subject, demo)} colour={subjectColour(d.cls.subject, d.cls.colour)} action={submitQuizAction} viewing={!!f.viewer} ok={sp.ok} err={sp.err} />;
}
