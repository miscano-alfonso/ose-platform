import Link from "next/link";
import { marketingOverview, discountTiers } from "@/lib/funnel";
import { requireStaff } from "@/lib/auth";
import { getLayout, mirrorOf } from "@/lib/dashboard-layout";
import { PAGE_MODULES, PAGE_DEFAULTS } from "@/lib/dash-pages";
import { BentoBoard, type BoardModule } from "../../BentoBoard";
import { overviewSocial } from "@/lib/social";
import { overviewNewsletter } from "@/lib/newsletter";

export const dynamic = "force-dynamic";
const pc = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

// Marketing overview, as in the prototype: where families drop out between enquiry and booking, ready-made audiences, and how families found the school.
export default async function Marketing() {
  const me = await requireStaff();
  const PAGE = "admin-marketing";
  const [m, saved, mirror, tiers, so, nl] = await Promise.all([marketingOverview(), getLayout(me.id, PAGE, PAGE_MODULES[PAGE]), mirrorOf(), discountTiers(),
    overviewSocial().catch(() => null), overviewNewsletter().catch(() => null)]);
  // 20 Dec (Social upgrade §10): today's posts, suggested posts and the newsletter's figures
  const PLN: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn", x: "X", threads: "Threads", bluesky: "Bluesky", tiktok: "TikTok", pinterest: "Pinterest", youtube: "YouTube" };
  const KND: Record<string, string> = { fact: "Fact", birthday: "Birthday", anniversary: "Anniversary", news: "News", exhibition: "Exhibition", event: "Event" };
  const dShort = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const hm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  const h3 = { fontSize: 14.5, margin: "14px 0 6px" } as const;
  const ord = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
  const f0 = m.stages[0].n || 1, hmax = Math.max(1, ...m.heard.map((h) => h.n));
  const worst = m.stages.slice(1).map((s, i) => ({ from: m.stages[i], to: s, rate: pc(s.n, m.stages[i].n) })).filter((x) => x.from.n > 0).sort((a, b) => a.rate - b.rate)[0];
  const tip = !worst ? null : worst.to.k === "Taster booked" ? "The biggest drop is between enquiring and booking a taster: a friendly follow-up two days after an enquiry is the quickest win."
    : worst.to.k === "Taster attended" ? "The biggest drop is tasters booked but missed: turn on the taster joining-link email under Automations."
    : "The biggest drop is after the taster: turn on the after-taster invitation under Automations, and phone families who loved it.";
  const auds: [string, string, number, string][] = [
    ["enquiries", "Enquired, not booked", m.enquiries - m.courses, "Contact and taster enquiries this school year"],
    ["waiting", "Waiting list", m.waiting, "Ready for an offer when a place opens"],
    ["twocourses", "One course away from a family discount", m.two, tiers.length ? `Families (all their children together) on ${tiers.map((t) => `${t.min - 1} courses (a ${ord(t.min)} gives ${t.pct}% off)`).join(" or ")}` : "Families one course short of a discount"],
    ["families", "All enrolled families", m.families, "For term news and re-booking for next year"]];
  const modules: BoardModule[] = [
    { id: "m-enquiries", title: "Enquiries this year", size: "q", node: <div className="tile"><span className="k">Enquiries this year</span><span className="v">{m.enquiries}</span><span className="h">contact and taster forms</span></div> },
    { id: "m-tasters", title: "Tasters booked", size: "q", node: <div className="tile"><span className="k">Tasters booked</span><span className="v">{m.booked}</span><span className="h">{pc(m.booked, m.enquiries)}% of enquiries</span></div> },
    { id: "m-conversion", title: "Enquiry to booking", size: "q", node: <div className="tile"><span className="k">Enquiry to booking</span><span className="v">{pc(m.courses, m.enquiries)}%</span><span className="h">{m.courses} famil{m.courses === 1 ? "y" : "ies"} booked</span></div> },
    { id: "m-waiting", title: "Waiting list", size: "q", node: <div className="tile"><span className="k">Waiting list</span><span className="v">{m.waiting}</span><span className="h">families waiting</span></div> },
    { id: "funnel", title: "From enquiry to booking", size: "l", node: <section className="card"><h2>From enquiry to booking</h2><p className="cs">Where families drop out. Each family is counted once, by email.</p>
        <div className="bars">{m.stages.map((x, i) => <div key={x.k} className="brow" style={{ gridTemplateColumns: "140px minmax(0,1fr) 90px" }}><span className="lbl">{x.k}</span>
          <div className="track" style={{ height: 18 }}><i style={{ width: `${(x.n / f0) * 100}%` }} /></div><span className="num">{x.n}{i ? ` · ${pc(x.n, m.stages[i - 1].n)}%` : ""}</span></div>)}</div>
        {m.enquiries > 0 && tip && <p className="note" style={{ marginTop: 8 }}>{tip}</p>}
        {m.enquiries === 0 && <p className="note" style={{ marginTop: 8 }}>Fills in as enquiries and taster bookings come through the website.</p>}</section> },
    { id: "m-social", title: "Social today", size: "l", node: <section className="card"><h2>Social today</h2><p className="cs">Posts going out today, and the ones to post by hand.</p>
        <h3 style={h3}>Scheduled <span className="muted">· they go out automatically</span></h3>
        {!so || so.scheduled.length === 0 ? <p className="muted">Nothing scheduled for today.</p> : <div className="list">{so.scheduled.map((p) => <div key={p.id} className="li"><div className="t"><b>{hm(p.at)} · {p.channels.map((c) => (PLN[c.k] ?? c.k) + (c.status === "posted" ? " (posted)" : c.status === "failed" ? " (failed)" : "")).join(", ")}</b><span>{p.course ? p.course + ": " : ""}{p.text}</span></div></div>)}</div>}
        <h3 style={h3}>To post by hand</h3>
        {!so || so.byHand.length === 0 ? <p className="muted">Nothing waiting.</p> : <div className="list">{so.byHand.map((p) => <div key={p.id} className="li"><div className="t"><b>{PLN[p.platform] ?? p.platform} · {p.date === so.today ? "today" : "since " + dShort(p.date)}</b><span>{[p.course, p.text].filter(Boolean).join(" · ")}</span></div><Link className="abtn sm" href="/admin/social">Open</Link></div>)}</div>}
      </section> },
    { id: "m-suggested", title: "Suggested posts", size: "l", node: <section className="card"><h2>Suggested posts</h2><p className="cs">The next moments worth posting about, found by Claude.</p>
        {!so || so.next.length === 0 ? <p className="muted">None coming up yet.</p> : <div className="list">{so.next.map((x) => <div key={x.id} className="li"><div className="t"><b>{x.date ? dShort(x.date) + " · " : ""}{x.title}</b><span>{KND[x.kind] ?? x.kind}{x.course ? " · " + x.course : ""}</span></div><Link className="abtn sm" href={`/admin/moments?social=moments&m=${encodeURIComponent(x.id)}`}>Make a post</Link></div>)}</div>}
        <div style={{ marginTop: 10 }}><Link className="abtn" href="/admin/moments">All moments</Link></div></section> },
    { id: "campaigns", title: "Campaigns", size: "l", node: <section className="card"><h2>Campaigns</h2><p className="cs">Newsletters and marketing emails, with opens and clicks.</p>
        {nl && <p style={{ margin: "0 0 8px" }}><b>{nl.subscribers}</b> newsletter subscriber{nl.subscribers === 1 ? "" : "s"}</p>}
        {nl && nl.recent.length > 0 && <div className="list" style={{ marginBottom: 10 }}>{nl.recent.map((c) => <div key={c.id} className="li"><div className="t"><b>{c.subject}</b><span>{new Date(c.last).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} · {c.sent ? `${pc(c.opens, c.sent)}% opened · ${pc(c.clicks, c.sent)}% clicked` : `${c.opens} opened · ${c.clicks} clicked`}</span></div><Link className="abtn sm" href="/admin/email-stats">Open</Link></div>)}</div>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><Link className="abtn pri" href="/admin/newsletter">New newsletter</Link><Link className="abtn" href="/admin/email-stats">Email stats</Link><Link className="abtn" href="/admin/subscribers">Subscribers</Link></div></section> },
    { id: "audiences", title: "Audiences", size: "l", node: <section className="card"><h2>Audiences</h2><p className="cs">Ready-made lists that keep themselves up to date.</p><div className="list">
        {auds.map(([k, n, c, d]) => <div key={n} className="li"><div className="t"><b>{n} · {c}</b><span>{d}</span></div><Link className="abtn sm" href={`/admin/email?tab=compose&audience=${k}`}>Email</Link></div>)}</div></section> },
    { id: "heard", title: "How families found you", size: "l", node: <section className="card"><h2>How families found you</h2><p className="cs">From the booking and contact forms.</p>
        {m.heard.length === 0 ? <p className="muted">No data yet.</p> : <div className="bars">{m.heard.map((h) => <div key={h.k} className="brow"><span className="lbl">{h.k}</span>
          <div className="track"><i style={{ width: `${(h.n / hmax) * 100}%` }} /></div><span className="num">{h.n}</span></div>)}</div>}</section> },
  ];
  return <>
    <div className="top"><div><h1>Marketing</h1><div className="sub">Find new families and bring back the ones you’ve met · since {new Date(m.start + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</div></div>
      <span className="grow" /><Link className="abtn" href="/admin/newsletter">Newsletter</Link></div>
    <BentoBoard page={PAGE} modules={modules} layout={saved ?? PAGE_DEFAULTS[PAGE]} defaults={PAGE_DEFAULTS[PAGE]} saved={!!saved} locked={!!mirror} />
  </>;
}
