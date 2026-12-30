import Link from "next/link";
import { siteText, getFaqs, listCoursePages } from "@/lib/site-content";
import { DirtyForm } from "./DirtyForm";
import { saveSiteTextAction, saveFaqAction, deleteFaqAction, saveBrandAction, resetBrandAction } from "../../actions";
import { brandSrc } from "@/lib/brand";

type Fld = { k: string; label: string; hint?: string; rows?: number; max: number; url?: boolean };
type Sec = { name: string; fields?: Fld[]; note?: React.ReactNode };
type Pg = { id: string; name: string; group: "Pages" | "Lists"; url: string; sub?: string; count?: number; sections?: Sec[] };

// 30 Dec (Alfonso chose option A): pick a page on the left, edit it on the right; logo and icon at the bottom.
export default async function Website({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; p?: string }> }) {
  const sp = await searchParams;
  const [txt, faqs, pages, brand] = await Promise.all([siteText(), getFaqs(true), listCoursePages(), brandSrc()]);
  const PAGES: Pg[] = [
    { id: "home", name: "Homepage", group: "Pages", url: "/", sections: [
      { name: "Top of the page", fields: [
        { k: "home_eyebrow", label: "Small heading", max: 120 },
        { k: "home_title", label: "Main heading", hint: "each line is a line on the homepage", rows: 3, max: 160 },
        { k: "home_lead", label: "Introduction", rows: 4, max: 800 }] },
      { name: "Yellow ticker", fields: [{ k: "ticker", label: "Messages", hint: "one per line", rows: 4, max: 600 }] },
      { name: txt.head_title || "Meet the Principal", fields: [
        { k: "head_title", label: "Heading", max: 80 },
        { k: "head_text", label: "Text", hint: "each line is a paragraph", rows: 7, max: 1000 }] },
      { name: "Facebook reviews", fields: [
        { k: "reviews_url", label: "Facebook reviews link", max: 300, url: true },
        { k: "reviews_widget", label: "Elfsight widget ID", max: 60 }],
        note: <>The star rating, the number of reviews and the reviews themselves come from Facebook through the Elfsight widget, so they update on their own when a family leaves a review. There’s nothing to type in for them.</> }] },
    { id: "account", name: "My Account (sign in)", group: "Pages", url: "/account", sections: [
      { name: "Top of the page", fields: [{ k: "account_title", label: "Page title", max: 60 }] },
      { name: "Sign-in box", fields: [
        { k: "account_intro", label: "Text above the email box", hint: "one line each; “Parents: …” shows Parents in yellow, with the words on the line under it", rows: 3, max: 400 },
        { k: "account_button", label: "Button", max: 60 },
        { k: "account_note", label: "Note under the button", rows: 2, max: 300 }],
        note: <>The note always ends with “New here? Register your family. Questions? Contact us.”, linked to those pages. The size of this text is in <Link href="/admin/styles">Page styles</Link> → “Sign-in and form text”.</> }] },
    { id: "teachers", name: "Teachers", group: "Pages", url: "/teachers", sections: [
      { name: "Introduction", fields: [{ k: "teachers_intro", label: "Introduction", max: 300 }] },
      { name: "Teach with us", fields: [
        { k: "teach_title", label: "Heading (under the teachers)", max: 120 },
        { k: "teach_text", label: "Text", rows: 3, max: 600 },
        { k: "teach_button", label: "Button (goes to Jobs)", max: 60 }] }] },
    { id: "about", name: "About", group: "Pages", url: "/about", sections: [
      { name: "About us", fields: [
        { k: "about_title", label: "Heading", max: 80 },
        { k: "about_text", label: "Text", hint: "each line is a paragraph", rows: 12, max: 4000 }] }] },
    { id: "ppm", name: "Past Paper Marking", group: "Lists", url: "/other-services/past-paper-marking", sub: "In Workshops" },
    { id: "faqs", name: "FAQs", group: "Lists", url: "/faq", count: faqs.length },
    { id: "courses", name: "Course pages", group: "Lists", url: "/courses", count: pages.length },
  ];
  for (const x of PAGES) if (x.sections && !x.sub) x.sub = `${x.sections.length} section${x.sections.length === 1 ? "" : "s"}`;
  const page = PAGES.find((x) => x.id === sp.p) ?? PAGES[0];

  return <>
    <div className="top"><div><h1>Website</h1><div className="sub">Pick a page, edit it on the right. Saved changes show straight away.</div></div><span className="grow" />
      <a className="abtn sm" href="#brand">Logo &amp; icon ↓</a>
      <a className="abtn sm" href="/" target="_blank" rel="noreferrer">View the website ↗</a></div>
    {sp.ok && <p className="note msg">{sp.ok}</p>}
    {sp.err && <p className="note msg err">{sp.err}</p>}

    <div className="we-grid">
      <nav className="card we-pages" aria-label="Website pages">
        {(["Pages", "Lists"] as const).map((g) => <div key={g} className="we-grp">
          <div className="we-gname">{g}</div>
          {PAGES.filter((x) => x.group === g).map((x) =>
            // plain links (not client navigation), so the browser warns about unsaved changes
            <a key={x.id} href={`/admin/website?p=${x.id}`} className="we-pg" aria-current={x.id === page.id ? "page" : undefined}>
              <span className="we-pn">{x.name}{x.sub && <small>{x.sub}</small>}</span>
              {x.count !== undefined && <span className="cnt">{x.count}</span>}
            </a>)}
        </div>)}
      </nav>

      <div className="card we-edit">
        <div className="we-head"><div><h2>{page.name}</h2><span className="muted">ohsoed.co.uk{page.url}</span></div><span className="grow" />
          <a className="abtn sm" href={page.url} target="_blank" rel="noreferrer">View this page ↗</a></div>

        {page.sections && <DirtyForm action={saveSiteTextAction} hidden={{ p: page.id }}>
          {page.sections.map((s) => <section key={s.name} className="we-sec">
            <h3 className="we-sub">{s.name}</h3>
            {s.fields?.map((f) => <label key={f.k} className="fld">
              <span>{f.label}{f.hint && <span className="muted"> ({f.hint})</span>}</span>
              {f.rows ? <textarea name={f.k} rows={f.rows} maxLength={f.max} defaultValue={txt[f.k] ?? ""} />
                : <input name={f.k} type={f.url ? "url" : "text"} maxLength={f.max} defaultValue={txt[f.k] ?? ""} />}
            </label>)}
            {s.note && <p className="note we-note">{s.note}</p>}
          </section>)}
        </DirtyForm>}

        {page.id === "ppm" && <section className="we-sec"><h3 className="we-sub">Past Paper Marking</h3>
          <p>Subjects, the teacher for each and the Pay now link are kept with the workshops.</p>
          <p><Link className="abtn" href="/admin/workshops?tab=papers#settings">Open Workshops › Past paper marking →</Link></p></section>}

        {page.id === "courses" && <section className="we-sec"><h3 className="we-sub">Course pages</h3>
          <p>Each course has its own page with its introduction, topics, exam board and sample lesson.</p>
          <p><Link className="abtn" href="/admin/website/courses">Open Course pages ({pages.length}) →</Link></p></section>}

        {page.id === "faqs" && <>
          <section className="we-sec"><h3 className="we-sub">Questions</h3>
            <p className="note" style={{ marginTop: 0 }}>Open a question to edit it. Lines starting with “- ” show as bullet points. Lower numbers come first.</p>
            {faqs.map((f) => <details className="we-faq" key={f.id}><summary>{f.question}{!f.published && <> <span className="pill mute">Hidden</span></>}<span className="we-ed">Edit ›</span></summary>
              <FaqForm id={f.id} q={f.question} a={f.answer} sort={f.sort_order} published={f.published} />
              <form action={deleteFaqAction} style={{ marginTop: 8 }}><input type="hidden" name="id" value={f.id} /><button className="abtn sm" type="submit">Delete this question</button></form></details>)}
          </section>
          <section className="we-sec"><h3 className="we-sub">Add a question</h3><FaqForm id="" q="" a="" sort={(faqs.at(-1)?.sort_order ?? 0) + 10} published /></section>
        </>}
      </div>
    </div>

    <section className="card" id="brand" style={{ marginTop: 22 }}><h2>Logo and browser icon</h2>
      <div className="brand-grid">
        <div className="brand-box">
          <div className="brand-prev"><img src={brand.logo} alt="Current logo" /></div>
          <p className="muted">Shown in the website menu, the admin and the login page, always on navy, so a white or light logo with a transparent background works best. PNG, SVG, WebP or JPG, up to 1 MB.</p>
          <form action={saveBrandAction} className="eform"><input type="hidden" name="kind" value="logo" />
            <input type="file" name="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" required />
            <button className="abtn pri" type="submit">Upload logo</button></form>
          {brand.custom.logo && <form action={resetBrandAction}><input type="hidden" name="kind" value="logo" /><button className="abtn sm" type="submit">Go back to the original logo</button></form>}
        </div>
        <div className="brand-box">
          <div className="brand-icons"><span className="tabmock"><img src={brand.icon} alt="Current browser icon" width={16} height={16} />OH-SO ED</span><img src={brand.icon} alt="" width={64} height={64} className="brand-big" /></div>
          <p className="muted">The small picture in the browser tab and on phone home screens. Use a square image, at least 180 × 180 pixels. PNG or SVG, up to 512 KB.</p>
          <form action={saveBrandAction} className="eform"><input type="hidden" name="kind" value="icon" />
            <input type="file" name="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" required />
            <button className="abtn pri" type="submit">Upload icon</button></form>
          {brand.custom.icon && <form action={resetBrandAction}><input type="hidden" name="kind" value="icon" /><button className="abtn sm" type="submit">Go back to the original icon</button></form>}
        </div>
        {/* 20 Dec (Social upgrade §2): an optional logo for light backgrounds, used on social pictures with "Your uploaded logos" */}
        <div className="brand-box">
          <div className="brand-prev brand-prev-light">{brand.logo_dark ? <img src={brand.logo_dark} alt="Current logo for light backgrounds" /> : <span className="muted">None yet</span>}</div>
          <p className="muted">Optional: a dark version of the logo for light backgrounds. Social pictures use it when the logo colour is “Your uploaded logos” (on dark backgrounds they use the logo above). PNG, SVG, WebP or JPG, up to 1 MB.</p>
          <form action={saveBrandAction} className="eform"><input type="hidden" name="kind" value="logo_dark" />
            <input type="file" name="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" required />
            <button className="abtn pri" type="submit">Upload logo for light backgrounds</button></form>
          {brand.custom.logo_dark && <form action={resetBrandAction}><input type="hidden" name="kind" value="logo_dark" /><button className="abtn sm" type="submit">Remove it</button></form>}
        </div>
      </div>
    </section>
  </>;
}
function FaqForm({ id, q, a, sort, published }: { id: string; q: string; a: string; sort: number; published: boolean }) {
  return <form action={saveFaqAction} style={{ display: "grid", gap: 10, marginTop: 10 }}>
    <input type="hidden" name="id" value={id} />
    <label className="fld">Question<input name="question" required maxLength={300} defaultValue={q} style={{ maxWidth: 720 }} /></label>
    <label className="fld">Answer<textarea name="answer" required rows={5} maxLength={5000} defaultValue={a} className="mini" style={{ width: "100%" }} /></label>
    <div className="eform"><label className="fld">Order<input name="sort" type="number" defaultValue={sort} style={{ width: 90 }} /></label>
      <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" name="published" defaultChecked={published} /> Show on the website</label>
      <button className="abtn" type="submit">{id ? "Save" : "Add"}</button></div>
  </form>;
}
