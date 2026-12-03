import { requireViewer } from "@/lib/auth";
import { WbDashboard } from "@/app/whiteboard/WbDashboard";

export const dynamic = "force-dynamic";

// 3 Dec (Alfonso): the teacher's whiteboards: boards in subject folders and their own folders, shared by link.
export default async function Whiteboards() {
  await requireViewer();
  return <>
    <div className="top"><div><h1>Whiteboards</h1><div className="sub">Boards for your lessons. Put them in a subject or your own folders, and share a link so students can look or join in.</div></div></div>
    <WbDashboard home="teacher" />
  </>;
}
