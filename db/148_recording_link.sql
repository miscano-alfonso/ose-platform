-- 5 Dec 2026 (Alfonso: "the attendance list to go to the recording Classroom post"): the link to each recording's
-- "🎥 T<n> Lesson <n>" post in Google Classroom, so a student's attendance row opens that lesson's recording.
alter table recordings add column if not exists classroom_link text;
