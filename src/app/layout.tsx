import type { Metadata } from "next";
import "./globals.css";
import { brandSrc } from "@/lib/brand";
import { siteInfo } from "@/lib/db";
import { cookies } from "next/headers";
import { AppBar } from "./AppBar";

export async function generateMetadata(): Promise<Metadata> {
  const [{ icon }, site] = await Promise.all([brandSrc(), siteInfo()]);
  const { isPlatformSchool } = await import("@/lib/db");
  if (!site.demo && !(await isPlatformSchool())) return { title: { default: site.name, template: `%s | ${site.name}` }, robots: { index: false, follow: false }, icons: { icon, apple: icon } };   // an OH-SO EdTech customer's dashboard
  if (site.demo) return { title: { default: `${site.name} | A made-up school on OH-SO EdTech`, template: `%s | ${site.name}` }, robots: { index: false, follow: false }, icons: { icon, apple: icon } };
  return {
  title: { default: "OH-SO ED | Online school for home-educated students", template: "%s | OH-SO ED" },
  description: "Outstanding live online lessons for home-educated students: KS3, pre-GCSE and GCSE courses taught by experienced secondary subject specialists.",
  robots: process.env.SITE_PASSWORD ? { index: false, follow: false } : undefined,
  icons: { icon: icon, apple: icon },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // light or dark, if the person picked one (website and dashboards share it); otherwise the device decides
  const tv = (await cookies()).get("ose_theme")?.value, theme = tv === "light" || tv === "dark" ? tv : undefined;
  const tips = (await cookies()).get("ose_tips")?.value === "off" ? "off" : undefined;   // 27 Nov: Settings → Show tips
  return (
    <html lang="en-GB" data-theme={theme} data-tips={tips}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jost:wght@300;400;500;600&family=Space+Grotesk:wght@400;500;600;700&display=swap" />
      </head>
      <body>{children}<AppBar /></body>
    </html>
  );
}
