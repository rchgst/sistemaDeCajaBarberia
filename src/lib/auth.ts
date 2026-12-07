import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export type UserRole = "client" | "barber" | "admin";

export type Profile = {
  id: string;
  full_name: string;
  role: UserRole;
  active: boolean;
};

export async function getCurrentProfile(): Promise<{
  user: User;
  profile: Profile | null;
} | null> {
  const supabase = await createClient();
  if (!supabase) return null;

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, role, active")
    .eq("id", user.id)
    .maybeSingle();

  return { user, profile: data as Profile | null };
}
