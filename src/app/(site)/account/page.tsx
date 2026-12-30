import type { Metadata } from "next";
import Link from "@/app/(site)/HoverLink";
import { redirect } from "next/navigation";
import { currentFamily } from "@/lib/family-auth";
import { safeTaster } from "@/lib/taster-link";
import { sendCodeAction, redeemCodeAction, resendCodeAction } from "../../(family)/actions";
import { getPending, masked } from "@/lib/sign-in-code";
import { siteText } from "@/lib/site-content";

export const metadata: Metadata = { title: "My account", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

// Parents and students sign in with a 6-digit code emailed to them (30 Dec; links already sent still work).
export default async function Account({ searchParams }: { searchParams: Promise<{ sent?: string; err?: string; expired?: string; out?: string; next?: string; code?: string; again?: string }> }) {
  const sp = await searchParams;
  const [f, pending, txt] = await Promise.all([currentFamily(), getPending("family"), siteText()]);
  const join = /^\/(join|student\/quiz)\/[0-9a-f-]{36}$/i.test(sp.next ?? "") ? sp.next! : null;   // 5 Nov: sent here by a lesson's Join link (30 Nov: or a quiz)
  if (f && join) redirect(f.kind === "student" ? join : `/lesson-join?why=parent`);
  const taster = safeTaster(sp.next);   // 21 Nov: back to the taster form, course already chosen
  if (f && !sp.out) redirect(f.kind === "parent" ? (sp.next === "cart" ? "/cart" : taster ?? "/parent") : "/student");
  return (<>
    <section className="s-phead"><div className="wrap"><h1>{txt.account_title}</h1></div></section>
    <section className="s-sec"><div className="wrap">
      {sp.code && pending ? <form className="login" action={redeemCodeAction}>
        <h2 style={{ marginTop: 0 }}>Check your email</h2>
        <p>If {masked(pending)} is on our records, we’ve {sp.again ? "sent a new" : "sent a"} 6-digit code. It works for 10 minutes. It can take a minute to arrive; check your spam folder too.</p>
        {sp.err && <p className="note" role="alert">{sp.err}</p>}
        <label>Sign-in code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 \-]{6,8}" maxLength={8} required autoFocus placeholder="123 456" style={{ letterSpacing: ".2em", fontSize: 22 }} /></label>
        <label className="keep"><input type="checkbox" name="keep" value="1" defaultChecked /> Keep me signed in on this device for 30 days</label>
        <button className="btn btn-brand" type="submit">Sign in</button>
        <p className="note">Using a shared computer? Untick the box, and you’ll be signed out when the browser closes.</p>
        <p className="note"><button className="lnk" type="submit" formAction={resendCodeAction} formNoValidate>Send a new code</button> · <Link href="/account?change=1">Use a different email</Link></p>
      </form>
      : <form className="login" action={sendCodeAction}>
        {sp.expired && <p className="note" role="alert">That sign-in link has expired or was already used. Ask for a code below.</p>}
        {sp.out && <p className="note">You’re signed out.</p>}
        {sp.err && <p className="note" role="alert">{sp.err}</p>}
        {join?.startsWith("/student/quiz/") ? <div className="note" style={{ marginBottom: 12 }}><b>Sign in to do your quiz.</b> Use your own email address (the Google account we have for you), not a parent’s. We’ll email you a code; once you’re signed in, you’ll go straight to the quiz.</div> : join && <div className="note" style={{ marginBottom: 12 }}><b>Sign in to join your lesson.</b> Use your own email address (the Google account we have for you), not a parent’s. We’ll email you a code; once you’re signed in, the Join button takes you straight in for 30 days. Staff: open lessons from your register.</div>}
        {sp.next && <input type="hidden" name="next" value={join ?? taster ?? sp.next.slice(0, 20)} />}
        {/* 30 Dec (Alfonso): what the account is for, just above the email box (was under the page heading) */}
        {txt.account_intro.trim() && <div className="login-intro">{txt.account_intro.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => {
          const m = l.match(/^([^:]{1,30}):\s*(.+)$/);   // "Parents: Your children’s…" → Parents in yellow, the words on the line under it
          return <p key={i}>{m ? <><b className="login-who">{m[1]}</b>{m[2]}</> : l}</p>;
        })}</div>}
        <label>Email<input type="email" name="email" autoComplete="email" required /></label>
        <button className="btn btn-brand" type="submit">{txt.account_button}</button>
        <p className="note">{txt.account_note} New here? <Link href="/register">Register your family</Link>. Questions? <Link href="/contact">Contact us</Link>.</p>
      </form>}
    </div></section>
  </>);
}
