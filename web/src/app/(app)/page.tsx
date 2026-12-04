import { redirect } from "next/navigation";
import { routes } from "@/lib/routes";

/** The app opens on the Overview, the first item of the sidebar. */
export default function Home() {
  redirect(routes.overview);
}
