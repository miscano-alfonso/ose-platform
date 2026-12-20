// 20 Dec 2026: the subject roundels (public/roundels; the same list as CourseCard.tsx), and their white versions
// (public/roundels/white: a white disc with the subject's words cut out, so the colour behind shows through).
// Used where a moment has no drawing yet, in place of a teacher's photo.
export const ROUNDELS: [RegExp, string][] = [
  [/english|literature/i, "OSE English Roundel.png"],
  [/french|spanish|german|italian|latin|language/i, "OSE Language Roundel.png"],
  [/math/i, "OSE Maths Roundel.png"],
  [/science|biology|chemistry|physics/i, "OSE Science Roundel.png"],
  [/geography/i, "OSE Geography Roundel.png"],
  [/history/i, "OSE History Roundel.png"],
  [/business/i, "OSE Business Roundel.png"],
  [/economics/i, "OSE Economics Roundel.png"],
  [/media/i, "OSE Media Roundel.png"],
  [/religio/i, "OSE Religion Roundel.png"],
  [/computing|computer|\bict\b/i, "OSE Computing Roundel.png"],
];
export const roundelFile = (subject: string) => (ROUNDELS.find(([re]) => re.test(subject || "")) || [, "OSE Roundel.png"])[1]!;
export const whiteRoundel = (subject: string) => "/roundels/white/" + encodeURIComponent(roundelFile(subject));
