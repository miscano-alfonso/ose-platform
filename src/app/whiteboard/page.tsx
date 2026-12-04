import type { Metadata } from "next";
import { cookies } from "next/headers";
import { WbDashboard } from "./WbDashboard";
import { ThemeToggle } from "../admin/ThemeToggle";
import "../admin/admin.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Whiteboards", robots: { index: false, follow: false } };

// 3 Dec (Alfonso): the whiteboards for anyone, without signing up. A guest's boards are kept on their browser (a cookie)
// and deleted 30 days after their last change. Teachers sign in to keep theirs in the dashboard.
export default async function GuestWhiteboards() {
  const tv = (await cookies()).get("ose_theme")?.value, theme = tv === "light" || tv === "dark" ? tv : undefined;
  return <div className="adm wb-shell" data-theme={theme}>
    <header className="wb-bar"><a href="/" aria-label="OH-SO ED home"><img src="/ose-logo-white.png" alt="OH-SO ED" /></a><b>Whiteboards</b><span className="grow" /><ThemeToggle initial={theme ?? ""} /><a href="/admin/teacher/whiteboards">Teacher sign in</a></header>
    <main className="wb-page"><WbDashboard home="guest" /></main>
  </div>;
}
