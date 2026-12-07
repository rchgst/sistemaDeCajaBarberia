import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getCurrentProfile();
  if (!session) redirect("/ingresar");
  if (!session.profile || !session.profile.active) redirect("/acceso-pendiente");
  redirect("/inicio");
}
