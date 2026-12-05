import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

/** The app opens directly on Invoices, sorted overdue-first. */
export default function Home() {
  redirect(routes.inbox);
}
