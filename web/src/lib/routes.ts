/**
 * Every screen of the design and its URL. When porting a design link such as
 * `href="Invoice.dc.html"`, use the matching route here.
 */
export const routes = {
  overview: "/overview", // Main.dc.html · hidden from the sidebar; "/" opens the inbox
  inbox: "/inbox", // Queue.dc.html
  invoice: (id: string) => `/invoices/${id}`, // Invoice.dc.html
  vendors: "/vendors", // Vendors.dc.html
  audit: "/audit", // Audit.dc.html
  accuracy: "/accuracy", // Evaluation.dc.html
  settings: "/settings", // Settings.dc.html
} as const;
