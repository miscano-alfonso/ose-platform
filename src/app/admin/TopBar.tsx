import { ThemeToggle } from "./ThemeToggle";
import { SideToggle } from "./SideToggle";
import { SideFill } from "./SideFill";

/** The bar along the top of the admin and teacher dashboards: notes such as "Test mode is on" (the menu's hide button is now at the bottom of the menu). */
export function TopBar({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return <div className="topbar"><div className="tb-note">{children}</div></div>;
}

/** The bottom of the side menu, always in view: the School / Viewing as switchers (admins), then Sign out on the left and,
 *  on the right, the light/dark switch (as on the website) and the button that hides the menu. The website link sits above
 *  it as a menu item. */
export function SideFoot({ theme, signOut, switchers, site, preview, inline, toggle, note, settings, mode, home }: { home?: { href: string; label: string }; mode?: "admin" | "teacher"; settings?: string; theme?: string; signOut?: (f: FormData) => Promise<void>; switchers?: React.ReactNode; site?: { href: string; label: string }[]; preview?: boolean; inline?: boolean; toggle?: boolean; note?: React.ReactNode }) {
  // 5 Dec (Alfonso): the website link is a menu item (opens in a new tab), and Sign out, Settings, light/dark and the
  // hide-menu button sit together on one row at the very bottom
  const ext = "M11 4h5v5 M16 4l-7 7 M14 11.5V15a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 4 15V7.5A1.5 1.5 0 0 1 5.5 6H9";
  return <>
    {site && site.length > 0 && <nav className="nav sf-site" aria-label="Website"><div className="ngrp-list">{site.map((l) => <a key={l.href} href={l.href} target="_blank" rel="noopener">
      <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ext} /></svg>
      <span>{l.label}</span><span className="sr-only"> (opens in a new tab)</span></a>)}</div></nav>}
    <div className={`side-foot${inline ? " inline" : ""}`}>
    {switchers}
    {mode && <div className="mode-seg" role="group" aria-label="Dashboard mode">
      <a href="/admin/mode?to=admin" aria-current={mode === "admin" ? "true" : undefined}>Admin</a>
      <a href="/admin/mode?to=teacher" aria-current={mode === "teacher" ? "true" : undefined}>Teacher</a></div>}
    {note && <div className="sf-row sf-note">{note}</div>}
    <div className="sf-row sf-one">{signOut && <form action={signOut} className="sf-out"><button className="abtn sm" type="submit" aria-label="Sign out" title="Sign out"><svg className="sf-out-i" viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><path d="M8 4H5a1.5 1.5 0 0 0-1.5 1.5v9A1.5 1.5 0 0 0 5 16h3 M12.5 6.5L16 10l-3.5 3.5 M16 10H8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg><span>Sign out</span></button></form>}{!signOut && preview && <button className="abtn sm" type="button" disabled title="The parent or student sees Sign out here. You’re only viewing.">Sign out</button>}
      {settings && <a className="sf-icon" href={settings} title="Settings" aria-label="Settings"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"/><path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z"/></svg></a>}
      <span className="sf-grow" /><ThemeToggle initial={theme ?? "auto"} />{toggle && <SideFill />}{toggle && <SideToggle home={home} />}</div>
  </div></>;
}
