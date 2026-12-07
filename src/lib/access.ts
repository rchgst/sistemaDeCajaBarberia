import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentProfile, type UserRole } from "@/lib/auth";

export async function requireUserRole(roles: UserRole[]) {
  const session = await getCurrentProfile();
  if (!session) redirect("/ingresar");
  if (!session.profile || !session.profile.active) redirect("/acceso-pendiente");
  if (!roles.includes(session.profile.role)) redirect("/inicio");
  const supabase = await createClient();
  if (!supabase) redirect("/ingresar?error=configuracion");
  return { supabase, profile: session.profile };
}
