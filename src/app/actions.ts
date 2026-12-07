"use server";

import { redirect } from "next/navigation";
import { signInSchema, signUpSchema } from "@/lib/validation";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; success?: string };

export async function signIn(_previousState: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisá los datos." };

  const supabase = await createClient();
  if (!supabase) return { error: "La aplicación todavía no está configurada." };
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "No pudimos iniciar sesión. Revisá tu email y contraseña." };
  redirect("/inicio");
}

export async function signUp(_previousState: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = signUpSchema.safeParse({
    fullName: formData.get("fullName"),
    phone: formData.get("phone") || undefined,
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Revisá los datos." };

  const supabase = await createClient();
  if (!supabase) return { error: "La aplicación todavía no está configurada." };
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName, phone: parsed.data.phone || null } },
  });
  if (error) return { error: "No pudimos crear la cuenta. Revisá el email o probá iniciar sesión." };
  return { success: "Cuenta creada. Si está activa la confirmación por email, revisá tu bandeja de entrada." };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase?.auth.signOut();
  redirect("/ingresar");
}
