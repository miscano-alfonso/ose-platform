import type { MetadataRoute } from "next";
import { siteInfo, isPlatformSchool } from "@/lib/db";

// 2 Dec (Alfonso: "save the dashboard as a webapp on desktop"): lets Chrome and Edge install the site as an app
// (Install button in the address bar) and Safari "Add to Dock". The app opens /dashboard, which sends each person to their own
// dashboard (or the sign-in page).
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const site = await siteInfo().catch(() => ({ name: "OH-SO ED", demo: false }));
  const own = await isPlatformSchool().catch(() => true);
  const name = own ? "OH-SO ED" : site.name;
  return {
    name, short_name: name, description: `${name} dashboard`,
    id: "/dashboard", start_url: "/dashboard", scope: "/", display: "standalone",
    background_color: "#050f2d", theme_color: "#0f1747",
    icons: [{ src: "/ose-icon.png", sizes: "512x512", type: "image/png", purpose: "any" }, { src: "/ose-icon.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
  };
}
