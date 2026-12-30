import Link from "next/link";
import { redirect } from "next/navigation";
import { currentStaff, needsSetup } from "@/lib/auth";
import { LoginForm } from "../../forms";
import { staffCodeAction, staffRedeemCodeAction, staffResendCodeAction } from "../../actions";
import { getPending, masked } from "@/lib/sign-in-code";

import { SchoolNote } from "../../SchoolNote";
import { siteInfo, isPlatformSchool } from "@/lib/db";

export const dynamic = "force-dynamic";

// Staff sign in. 26 Nov: teachers sign in with an emailed link (one box, like families); admin accounts use their
// password (?pw=1, also for the OH-SO EdTech editor, ?cms=1). An admin who asks for a link is emailed a note to use their password.
export default async function AdminLogin({ searchParams }: { searchParams: Promise<{ cms?: string; pw?: string; sent?: string; err?: string; expired?: string; code?: string; again?: string }> }) {
  const sp = await searchParams;
  const cms = sp.cms === "1", pw = cms || sp.pw === "1";
  if (await currentStaff()) redirect(cms ? "/admin/cms" : "/admin");
  const setup = await needsSetup();
  const [site, own, pending] = await Promise.all([siteInfo(), isPlatformSchool(), getPending("staff")]);
  const school = own ? "OH-SO ED" : site.name;
  if (setup) return <><SchoolNote /><h1>Staff sign in</h1><p className="ok">No admin account has been set up yet. <Link href="/admin/setup">Set one up</Link>.</p></>;
  if (pw) return <>
    <SchoolNote />
    <h1>Admin sign in</h1>
    <p>For {school} office staff, with your password.</p>
    <LoginForm cms={cms} />
    <p style={{ marginTop: 4 }}><Link href={own ? "/admin/reset" : "/osedtech/login/forgot"}>Forgotten your password?</Link></p>
    <p>Teacher? <Link href="/admin/login">Email me a sign-in code instead</Link></p>
  </>;
  return <>
    <SchoolNote />
    <h1>Staff sign in</h1>
    {sp.code ? <>
      {pending ? <p className="ok" role="status"><b>Check your email.</b> If {masked(pending)} is a {school} teacher’s address, we’ve {sp.again ? "sent a new" : "sent a"} 6-digit code. It works for 10 minutes.</p>
        : <p>Type your email address and the 6-digit code from your sign-in email.</p>}
      {sp.err && <p className="err" role="alert">{sp.err}</p>}
      <form action={staffRedeemCodeAction} style={{ display: "grid", gap: 14 }}>
        {!pending && <label>Email<input type="email" name="email" autoComplete="username" required /></label>}
        <label>Sign-in code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 \-]{6,8}" maxLength={8} required autoFocus={!!pending} placeholder="123 456" style={{ letterSpacing: ".2em", fontSize: 22 }} /></label>
        <label style={{ display: "flex", gap: 10, alignItems: "center", fontWeight: 500 }}><input type="checkbox" name="keep" value="1" defaultChecked style={{ width: 18, height: 18, margin: 0 }} /> Keep me signed in on this device for 30 days</label>
        <button type="submit">Sign in</button>
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>Using a shared computer? Untick the box, and you’ll be signed out when the browser closes.</p>
        <p style={{ margin: 0 }}>{pending && <><button type="submit" formAction={staffResendCodeAction} formNoValidate style={{ background: "none", border: 0, padding: 0, color: "inherit", textDecoration: "underline", cursor: "pointer", font: "inherit" }}>Send a new code</button> · </>}<Link href="/admin/login">{pending ? "Use a different email" : "Get a new code"}</Link></p>
      </form>
    </> : sp.sent ? <>
      <p className="ok" role="status"><b>Check your email.</b> If that’s a {school} teacher’s address, we’ve sent a sign-in link. It works once, for the next 30 minutes.</p>
      <p>Nothing there after a few minutes? Check your spam folder, or <Link href="/admin/login">try again</Link>.</p>
    </> : <>
      <p>For {school} teachers: enter your email and we’ll send you a 6-digit code to sign in.</p>
      {sp.expired && <p className="err" role="alert">That sign-in link has expired or was already used. Ask for a code below.</p>}
      {sp.err && <p className="err" role="alert">{sp.err}</p>}
      <form action={staffCodeAction} style={{ display: "grid", gap: 14 }}>
        <label>Email<input type="email" name="email" autoComplete="username" required autoFocus /></label>
        <button type="submit">Email me a sign-in code</button>
      </form>
      <p style={{ margin: 0 }}><Link href="/admin/login?code=1">I already have a code</Link></p>
    </>}
    <p style={{ marginTop: 4 }}>Office staff: <Link href="/admin/login?pw=1">sign in with your password</Link></p>
  </>;
}
