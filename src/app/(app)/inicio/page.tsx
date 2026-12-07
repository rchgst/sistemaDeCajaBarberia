import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";

export default async function DashboardRedirectPage() {
  const session = await getCurrentProfile();
  if (!session) redirect("/ingresar");
  if (!session.profile || !session.profile.active) redirect("/acceso-pendiente");
  redirect(`/${session.profile.role === "client" ? "cliente" : session.profile.role}`);
}
