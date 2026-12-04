/**
 * Every screen of the design and its URL. When porting a design link such as
 * `href="Invoice.dc.html"`, use the matching route here.
 */
export const routes = {
  overview: "/", // Main.dc.html
  inbox: "/inbox", // Queue.dc.html
  invoice: (id: string) => `/invoices/${id}`, // Invoice.dc.html
  evidence: (id: string) => `/invoices/${id}/evidence`, // Evidence.dc.html
  compare: (id: string) => `/invoices/${id}/compare`, // Compare.dc.html
  upload: "/upload", // Upload.dc.html
  paymentRun: "/payment-run", // PaymentRun.dc.html
  vendors: "/vendors", // Vendors.dc.html
  audit: "/audit", // Audit.dc.html
  accuracy: "/accuracy", // Evaluation.dc.html
  settings: "/settings", // Settings.dc.html
  documents: "/documents", // OtherDocs.dc.html
  approve: "/approve", // Mobile.dc.html (phone, no sidebar)
  demo: "/demo", // Demo.dc.html
} as const;
