import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

/** The app opens on the Start screen of the opening film, laid over the Inbox it ends on. */
export default function Home() {
  redirect(`${routes.inbox}?intro`);
}
