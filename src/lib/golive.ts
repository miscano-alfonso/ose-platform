import "server-only";
import { withSchool } from "./db";

/** 24 Dec (Alfonso): Countdown to moving ohsoed.co.uk from TechSaga to the new site: the switch date, a to-do list grouped by
 *  phase (each item Mark as resolved, Reopen or Ask for assistance), the office's own items, and live checks where the site
 *  can tell for itself (e.g. CRON_SECRET set, test mode off). Kept in meet_kv "golive". */
export type GoWho = "Alfonso" | "Claude" | "Alfonso and Leanne" | "Alfonso and Claude";
export type GoItem = { id: string; phase: string; title: string; detail: string; who: GoWho; href?: string; auto?: AutoKey; custom?: boolean };
export type AutoKey = "cron" | "brevo" | "invites" | "stripe" | "test" | "domain" | "front" | "rec";
export type GoState = { date?: string; done: Record<string, { at: string; by: string }>; help: Record<string, string>; custom: GoItem[] };
export type GoRow = GoItem & { status: "open" | "help" | "done"; doneAt?: string; doneBy?: string; check: boolean | null };

export const PHASES: { id: string; title: string; note: string }[] = [
  { id: "decide", title: "Decide", note: "Choices to make first, as they change what happens on the day." },
  { id: "build", title: "Finish the new site", note: "What the website still needs before it can take over. Claude builds these; you check them." },
  { id: "keys", title: "Accounts and keys", note: "Settings only you can change. Claude never sees passwords or keys: you paste them in yourself." },
  { id: "data", title: "Families and teachers", note: "Make sure everyone's records are right before the site starts emailing and collecting." },
  { id: "domain", title: "Domain and email (the switch day)", note: "Moving ohsoed.co.uk from TechSaga's hosting to the new site, without losing email." },
  { id: "after", title: "After the switch", note: "Checks for the first weeks, then closing TechSaga down." },
];

export const ITEMS: GoItem[] = [
  // Decide
  { id: "d-date", phase: "decide", who: "Alfonso and Leanne", title: "Set the switch date", detail: "The day ohsoed.co.uk moves to the new site. A quiet day works best, such as a weekend before lessons. Change it at the top of this page." },
  { id: "d-billing", phase: "decide", who: "Alfonso", title: "Decide who bills the next term", detail: "Either TechSaga invoices one last time, or the new site collects by Direct Debit. Only one of them may bill, so no family is charged twice.", href: "/admin/payments/collect" },
  { id: "d-dns", phase: "decide", who: "Alfonso", title: "Decide where ohsoed.co.uk's DNS is managed", detail: "It's at GoDaddy now (that's where dev.ohsoed.co.uk was added). You can keep it there, or move it to IONOS alongside miscano.co.uk. Moving is optional; if you move, every record is copied first (see Domain and email)." },
  { id: "d-messages", phase: "decide", who: "Alfonso and Leanne", title: "Teacher–family messages: on or off", detail: "They're off at the moment, so parents can only message the office. Decide for the switch.", href: "/admin/messages" },
  { id: "d-oneoffs", phase: "decide", who: "Alfonso and Leanne", title: "1:1s, paid workshops and Past Paper Marking", detail: "These are paid outside the site today. Decide whether they take payment online from the switch." },
  // Finish the new site
  { id: "b-checkout", phase: "build", who: "Claude", title: "Booking takes the first payment", detail: "Checkout still sends the booking to Enquiries. Needed: Stripe Checkout at booking, the place and its termly payments made, the Classroom invitation and a confirmation email." },
  { id: "b-waitlist", phase: "build", who: "Claude", title: "The waiting list can be joined", detail: "“Join waiting list” on course pages is only a label. It needs to take names and start the 5-families rule." },
  { id: "b-redirects", phase: "build", who: "Claude", title: "Old TechSaga addresses go to the new pages", detail: "Links families and Google have saved (such as /time_table, /terms, /calculator and the course pages) should open the matching new page, not “Page not found”." },
  { id: "b-search", phase: "build", who: "Claude", title: "Search engines can find ohsoed.co.uk", detail: "The dev site is hidden from Google. On the main address it must be visible, with a sitemap." },
  { id: "b-live", phase: "build", who: "Alfonso and Claude", title: "Switch the site to live Stripe", detail: "A small code change made on the day, together with the live key, so the site can collect real payments." },
  // Accounts and keys
  { id: "k-vercel", phase: "keys", who: "Alfonso", title: "Vercel Pro and two-factor sign-in", detail: "Vercel’s Hobby plan is for non-commercial use. Upgrade the OSE-Dev team to Pro and turn on two-factor sign-in." },
  { id: "k-neon", phase: "keys", who: "Alfonso", title: "Check Neon’s plan for live use", detail: "Make sure the database plan keeps backups (point-in-time restore) for long enough and won’t pause." },
  { id: "k-cron", phase: "keys", who: "Alfonso", auto: "cron", title: "Daily background job (CRON_SECRET)", detail: "Add CRON_SECRET in Vercel → Settings → Environment Variables, so reminders, collections and the morning email run on their own.", href: "/admin/test-mode" },
  { id: "k-stripe", phase: "keys", who: "Alfonso", auto: "stripe", title: "Stripe live key and webhook", detail: "In Stripe’s live mode, make a restricted key with the permissions in the Direct Debit plan and a webhook to https://ohsoed.co.uk/api/stripe/webhook. Paste them in Payments → Termly payments yourself, then switch collecting on.", href: "/admin/payments/collect" },
  { id: "k-brevo", phase: "keys", who: "Alfonso", auto: "brevo", title: "Brevo sends from ohsoed.co.uk", detail: "Connect Brevo and authenticate the ohsoed.co.uk domain there (it gives DKIM and DMARC records for the DNS), so emails from ose@ don’t land in spam.", href: "/admin/newsletter" },
  { id: "k-google", phase: "keys", who: "Alfonso", title: "Google sign-in works on the new address", detail: "In Google Cloud (project OH-SO ED) add https://ohsoed.co.uk to the OAuth client’s authorised redirect addresses, next to dev.ohsoed.co.uk. Do the same for Canva or Meta if they’re connected." },
  { id: "k-invites", phase: "keys", who: "Alfonso", auto: "invites", title: "Classroom invitations allowed and automatic", detail: "Connect ose@ again in Recordings → Settings, check the list on Classes, then switch automatic invitations on (taster removals need it too).", href: "/admin/classes" },
  { id: "k-rec", phase: "keys", who: "Alfonso", auto: "rec", title: "Recordings: retire the Apps Script", detail: "Delete the Apps Script triggers, paste the title-card address and secret, then set Mode to Do the work.", href: "/admin/recordings" },
  { id: "k-chat", phase: "keys", who: "Alfonso and Leanne", title: "Student chat safeguarding", detail: "Add the safeguarding lead’s email under Student chat → Safety rules, and check the chat rules wording.", href: "/admin/student-chat" },
  // Families and teachers
  { id: "f-payments", phase: "data", who: "Alfonso", title: "Every payment recorded", detail: "Families › Needs attention should only list families who really owe money, with Stripe and TechSaga payments all matched.", href: "/admin/families?show=attention" },
  { id: "f-checks", phase: "data", who: "Alfonso", title: "Clear the “Needs a check” flags", detail: "Families still flagged from the TechSaga import.", href: "/admin/families?show=attention" },
  { id: "f-classroom", phase: "data", who: "Alfonso", title: "Classroom accounts matched to students", detail: "So every child’s work and attendance count.", href: "/admin/students" },
  { id: "f-teachers", phase: "data", who: "Alfonso", title: "Teachers ready", detail: "Every teacher has signed in, and the teachers’ dashboard has the modules they need (such as Marking).", href: "/admin/teachers" },
  { id: "f-export", phase: "data", who: "Alfonso", title: "Download a final copy from TechSaga", detail: "Before their hosting stops: export parents, orders and invoices (Parent Management, Order Management) and keep the files in Drive. Read only: nothing is changed or sent there." },
  { id: "f-letter", phase: "data", who: "Alfonso and Claude", title: "Tell families about the move", detail: "An email about a week before: the website and sign-in change, they sign in with an emailed link, and how the next term is paid. Claude can draft it for you to check.", href: "/admin/email" },
  // Domain and email
  { id: "n-records", phase: "domain", who: "Alfonso", title: "Write down every DNS record for ohsoed.co.uk", detail: "Export or screenshot them all before changing anything, especially MX (Google Workspace email), TXT (SPF, DKIM, DMARC, Google verification) and the dev CNAME. If the MX records are lost, email stops." },
  { id: "n-ionos", phase: "domain", who: "Alfonso", title: "Moving the DNS to IONOS? Copy every record first", detail: "Add ohsoed.co.uk to IONOS, recreate every record from your list and check them, and only then change the domain’s nameservers to IONOS’s. Allow up to 48 hours. Skip this if the DNS stays at GoDaddy." },
  { id: "n-ttl", phase: "domain", who: "Alfonso", title: "Lower the TTL the day before", detail: "Set the website records (@ and www) to 5 minutes (300 seconds), so the switch, or going back, happens quickly." },
  { id: "n-vercel", phase: "domain", who: "Alfonso", title: "Add ohsoed.co.uk and www in Vercel", detail: "Vercel → project ose-platform → Domains → add both. Vercel then shows the exact records to use." },
  { id: "n-point", phase: "domain", who: "Alfonso", title: "Point the website records at Vercel", detail: "Replace the @ and www records that point at TechSaga’s hosting with the values Vercel shows. Leave the MX and TXT records exactly as they are." },
  { id: "n-siteurl", phase: "domain", who: "Alfonso", auto: "domain", title: "SITE_URL set to https://ohsoed.co.uk", detail: "Vercel → Environment Variables, then redeploy, so links in emails and sign-in links use the main address." },
  { id: "n-email", phase: "domain", who: "Alfonso", title: "Check email still arrives", detail: "From an outside address, send a test to ose@ and leanne@, and check Brevo still shows the domain as authenticated." },
  { id: "n-front", phase: "domain", who: "Alfonso", auto: "front", title: "No front-door password", detail: "FRONT_PASSWORD is removed in Vercel, so anyone can open the website." },
  { id: "n-test", phase: "domain", who: "Alfonso", auto: "test", title: "Turn test mode off", detail: "From then on, emails go to families, students and teachers.", href: "/admin/test-mode" },
  { id: "n-walk", phase: "domain", who: "Alfonso and Claude", title: "Walk through the live site", detail: "On ohsoed.co.uk, on a phone and a computer: open the course pages and timetable, book a taster, and sign in as a parent." },
  // After
  { id: "a-dd", phase: "after", who: "Alfonso", title: "Families set up how they pay", detail: "Each family confirms Direct Debit (or card if allowed) once; cards saved by TechSaga can’t be reused. Payments → Termly payments shows who hasn’t yet.", href: "/admin/payments/collect" },
  { id: "a-firstday", phase: "after", who: "Alfonso and Claude", title: "First lesson day check", detail: "Attendance read from Meet, lesson reminders sent, and the morning Needs attention email arrived." },
  { id: "a-revoke", phase: "after", who: "Alfonso", title: "Take TechSaga’s access away", detail: "Once everything works: in Stripe, roll the API keys TechSaga used and delete their webhooks, and remove TechSaga from the domain, Google Workspace and any shared logins." },
  { id: "a-cancel", phase: "after", who: "Alfonso", title: "Cancel TechSaga’s hosting", detail: "After a few weeks without problems, and only after the final download." },
  { id: "a-dev", phase: "after", who: "Alfonso", title: "Decide what dev.ohsoed.co.uk becomes", detail: "Keep it as the test address, or send it to ohsoed.co.uk." },
];

const KEY = "golive";
async function read(): Promise<GoState> {
  const r = await withSchool((q) => q<{ value: Partial<GoState> }>(`select value from meet_kv where key = $1`, [KEY])).catch(() => []);
  const v = r[0]?.value ?? {};
  return { date: v.date, done: v.done ?? {}, help: v.help ?? {}, custom: v.custom ?? [] };
}
export async function changeGoLive(actorId: string, op: string, fn: (s: GoState) => GoState) {
  await withSchool(async (q) => {
    const v = (await q<{ value: Partial<GoState> }>(`select value from meet_kv where key = $1`, [KEY]))[0]?.value ?? {};
    const next = fn({ date: v.date, done: v.done ?? {}, help: v.help ?? {}, custom: v.custom ?? [] });
    await q(`insert into meet_kv (school_id, key, value) values (current_school(), $1, $2) on conflict (school_id, key) do update set value = excluded.value, updated_at = now()`, [KEY, JSON.stringify(next)]);
    await q(`insert into audit_log (school_id, actor_user_id, action, entity, detail) values (current_school(), $1, 'golive', 'school', $2)`, [actorId, JSON.stringify({ op })]);
  });
}

/** What the site can tell for itself. null = can't tell. */
async function autoChecks(): Promise<Record<AutoKey, boolean | null>> {
  const [{ emailReady }, { recCanInvite }, { inviteCfg }, { payStatus }, { testMode }, { recStatus }] = await Promise.all([
    import("./email"), import("./meet"), import("./classroom-invites"), import("./stripe-pay"), import("./test-mode"), import("./recordings")]);
  const [brevo, can, inv, pay, t, rec] = await Promise.all([emailReady().catch(() => null), recCanInvite().catch(() => null), inviteCfg().catch(() => null),
    payStatus().catch(() => null), testMode().catch(() => null), recStatus().catch(() => null)]);
  const site = (process.env.SITE_URL ?? "").replace(/\/+$/, "");
  return {
    cron: !!process.env.CRON_SECRET,
    brevo,
    invites: can == null || inv == null ? null : can === "ok" && !!inv.auto,
    stripe: pay == null ? null : pay.connected && !pay.test && pay.collect,
    test: t == null ? null : !t.on,
    domain: site === "https://ohsoed.co.uk" || site === "https://www.ohsoed.co.uk",
    front: !process.env.FRONT_PASSWORD,
    rec: rec == null ? null : !!rec.connected && rec.cfg?.mode === "live",
  };
}

/** The switch date (as saved, else the first day of the next term) and every item with its state. */
export async function goLive(): Promise<{ date: string; saved: boolean; rows: GoRow[] }> {
  const [s, checks, next] = await Promise.all([read(), autoChecks().catch(() => null),
    withSchool((q) => q<{ d: string }>(`select starts_on::text as d from terms where starts_on > current_date order by starts_on limit 1`)).catch(() => [])]);
  const date = s.date ?? next[0]?.d ?? new Date().toISOString().slice(0, 10);
  const rows = [...ITEMS, ...s.custom].map((it): GoRow => {
    const d = s.done[it.id], check = it.auto && checks ? checks[it.auto] : null;
    return { ...it, status: d ? "done" : s.help[it.id] ? "help" : "open", doneAt: d?.at, doneBy: d?.by, check: check ?? null };
  });
  return { date, saved: !!s.date, rows };
}

/** Days from today (London) to the switch date: 0 on the day, negative after it. */
export function daysTo(date: string): number {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  return Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000);
}
