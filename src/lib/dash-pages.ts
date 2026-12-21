// The modules each customisable admin page offers (5 Nov). A saved layout keeps only ids listed here, so a new module
// must be added to its page's list. The admin dashboard's own list is in actions.ts (DASH_MODULES).
export type Item = { id: string; size: "s" | "q" | "m" | "l" | "xl" | "full"; h?: "s" | "m" | "l" };
export const PAGE_MODULES: Record<string, string[]> = {
  "admin-payments": ["k-collected", "k-next", "k-failed", "k-students", "failed", "upcoming", "byterm", "families"],
  // 20 Dec: Marketing and Social combined (a new page name, so everyone starts from the new layout)
  "admin-marketing-board": ["m-newpost", "m-drafts", "m-enquiries", "m-moments", "m-social", "m-week", "funnel", "campaigns", "audiences", "m-best", "m-tasters", "m-waiting", "m-conversion", "heard", "m-suggested"],
  "admin-marketing": ["m-enquiries", "m-tasters", "m-conversion", "m-waiting", "m-social", "m-suggested", "funnel", "campaigns", "audiences", "heard"],
};
export const PAGE_DEFAULTS: Record<string, Item[]> = {
  "admin-payments": [{ id: "k-collected", size: "q" }, { id: "k-next", size: "q" }, { id: "failed", size: "l" }, { id: "byterm", size: "l" }, { id: "upcoming", size: "l" }, { id: "families", size: "full" }],
  "admin-marketing-board": [{ id: "m-newpost", size: "q" }, { id: "m-drafts", size: "q" }, { id: "m-enquiries", size: "q" }, { id: "m-moments", size: "q" },
    { id: "m-social", size: "m" }, { id: "m-week", size: "xl" }, { id: "funnel", size: "l" }, { id: "campaigns", size: "q" }, { id: "audiences", size: "q" },
    { id: "m-best", size: "l" }, { id: "m-tasters", size: "q" }, { id: "m-waiting", size: "q" }, { id: "m-conversion", size: "q" }, { id: "heard", size: "l" }],
  "admin-marketing": [{ id: "m-enquiries", size: "q" }, { id: "m-tasters", size: "q" }, { id: "m-conversion", size: "q" }, { id: "m-waiting", size: "q" },
    { id: "m-social", size: "l" }, { id: "m-suggested", size: "l" }, { id: "funnel", size: "l" }, { id: "audiences", size: "l" }, { id: "campaigns", size: "l" }, { id: "heard", size: "l" }],
};
