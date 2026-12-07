import { loadEnvConfig } from "@next/env";
import { z } from "zod";
import { cwd } from "node:process";

loadEnvConfig(cwd());
import { createAdminClient } from "../src/lib/supabase/admin";

async function main() {
  const profileId = z.string().uuid().safeParse(process.env.ADMIN_USER_ID);
  if (!profileId.success) {
    throw new Error("Definí ADMIN_USER_ID con el UUID de una cuenta ya registrada.");
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ role: "admin", active: true })
    .eq("id", profileId.data)
    .select("id, full_name, role")
    .single();

  if (error) throw new Error(`No se pudo habilitar el admin: ${error.message}`);
  console.log(`Cuenta administradora habilitada: ${data.full_name} (${data.id}).`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
