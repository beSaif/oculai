import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

/** The Overview is hidden for now (still at /overview); the app opens on the inbox. */
export default function Home() {
  redirect(routes.inbox);
}
