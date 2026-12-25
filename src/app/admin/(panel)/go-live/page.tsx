import { requireStaff } from "@/lib/auth";
import { goLive, daysTo, PHASES } from "@/lib/golive";
import { goLiveAction } from "../../actions";
import { GoLiveList } from "./GoLiveList";

export const dynamic = "force-dynamic";
const long = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** 24 Dec (Alfonso): Countdown to moving ohsoed.co.uk from TechSaga to the new site and its dashboards. */
export default async function GoLive() {
  await requireStaff();
  const { date, saved, rows } = await goLive();
  const n = daysTo(date), done = rows.filter((r) => r.status === "done" || r.check === true).length, pct = rows.length ? Math.round((done / rows.length) * 100) : 0;
  return <>
    <div className="top"><div><h1>Countdown</h1><div className="sub">Moving ohsoed.co.uk from TechSaga to the new website and dashboards</div></div></div>
    <section className="card gl-hero">
      <div className="gl-days"><b>{n > 0 ? n : n === 0 ? "Today" : "Live"}</b><span>{n > 1 ? "days to go" : n === 1 ? "day to go" : n === 0 ? "is the switch day" : `since the switch (${-n} day${n === -1 ? "" : "s"})`}</span></div>
      <div className="gl-sum">
        <p className="gl-date">Switch day: <b>{long(date)}</b>{!saved && <span className="muted"> (the start of next term, until you set a date)</span>}</p>
        <div className="gl-bar" role="img" aria-label={`${done} of ${rows.length} done`}><i style={{ width: `${pct}%` }} /></div>
        <p className="cs" style={{ margin: "6px 0 0" }}>{done} of {rows.length} done · {rows.filter((r) => r.status === "help").length} with assistance asked</p>
        <form action={goLiveAction} className="eform" style={{ marginTop: 10 }}><input type="hidden" name="op" value="date" />
          <label className="fld">Change the switch day<input type="date" name="date" defaultValue={date} required /></label><button className="abtn sm" type="submit">Save</button></form>
      </div>
    </section>
    <GoLiveList rows={rows} phases={PHASES} date={long(date)} iso={date} />
  </>;
}
