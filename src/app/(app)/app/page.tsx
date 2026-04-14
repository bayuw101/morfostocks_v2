import { redirect } from "next/navigation";
import { appRoutes } from "@/config/routes";

export default function AppHomePage() {
  redirect(appRoutes.collectors);
}
