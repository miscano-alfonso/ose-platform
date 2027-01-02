"use client";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { addToCart } from "./cart/actions";

/** "Add to cart" on course cards and course pages: adds the class to the basket without leaving the page,
 *  then a pop-up confirms it (View basket / Keep browsing) and the button becomes "In basket". */
export function AddToCart({ code, label, className = "btn sm btn-line", icon = false }: { code: string; label: string; className?: string; icon?: boolean }) {
  const [inCart, setIn] = useState(false), [pending, start] = useTransition(), [toast, setToast] = useState<number | null>(null), [note, setNote] = useState<string | null>(null);
  const router = useRouter();
  useEffect(() => { setIn(decodeURIComponent(document.cookie.match(/(?:^|; )ose_cart=([^;]*)/)?.[1] ?? "").split(".").includes(code)); }, [code]);
  useEffect(() => { if (toast === null) return; const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t); }, [toast]);
  const pop = toast !== null && typeof document !== "undefined" && createPortal(
    <div className="cart-toast" role="status" aria-live="polite">
      <span className="ct-tick" aria-hidden="true">✓</span>
      <div className="ct-txt"><b>Added to your basket</b><span>{label}{toast > 1 ? ` · ${toast} courses in your basket` : ""}</span></div>
      <div className="ct-acts"><button type="button" className="ct-go" onClick={() => router.push("/cart")}>View basket</button>
        <button type="button" className="ct-close" onClick={() => setToast(null)}>Keep browsing</button></div>
    </div>, document.body);
  useEffect(() => { if (note === null) return; const t = setTimeout(() => setNote(null), 12000); return () => clearTimeout(t); }, [note]);
  const held = note !== null && typeof document !== "undefined" && createPortal(
    <div className="cart-toast" role="alert">
      <span className="ct-tick" aria-hidden="true">!</span>
      <div className="ct-txt"><b>Not open to everyone yet</b><span>{note}</span></div>
      <div className="ct-acts"><button type="button" className="ct-close" onClick={() => setNote(null)}>OK</button></div>
    </div>, document.body);
  // 2 Jan: course cards show a round cart icon (a tick once it's in the basket)
  const cart = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4h2.2l2.3 11h10.4l2-7.5H6.4" /><circle cx="9.5" cy="19.5" r="1.4" /><circle cx="17" cy="19.5" r="1.4" /></svg>;
  const tick = <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
  if (icon && inCart) return <><button type="button" className="cc-ico in-cart" onClick={() => router.push("/cart")} aria-label={`${label} is in your basket: view basket`} title="In your basket">{tick}</button>{pop}</>;
  if (icon) return <><button type="button" className="cc-ico" disabled={pending} aria-busy={pending} aria-label={`Add ${label} to your basket`} title="Add to cart"
    onClick={() => start(async () => { const n = await addToCart(code); if (typeof n === "string") { setNote(n); return; } setIn(true); setToast(n); router.refresh(); })}>{cart}</button>{pop}{held}</>;
  if (inCart) return <><button type="button" className={`${className} in-cart`} onClick={() => router.push("/cart")}>In basket ✓</button>{pop}</>;
  return <><button type="button" className={className} disabled={pending} aria-busy={pending}
    onClick={() => start(async () => { const n = await addToCart(code); if (typeof n === "string") { setNote(n); return; } setIn(true); setToast(n); router.refresh(); })}>{pending ? "Adding…" : "Add to cart"}</button>{pop}{held}</>;
}
