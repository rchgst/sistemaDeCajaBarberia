import { loadEnvConfig } from "@next/env";
import { cwd } from "node:process";
import { z } from "zod";

loadEnvConfig(cwd());
import { createAdminClient } from "../src/lib/supabase/admin";

async function main() {
  const supabase = createAdminClient();
  const sampleServices = [
    { name: "Corte clásico", price: 0, duration_min: 30, active: true },
    { name: "Corte + barba", price: 0, duration_min: 60, active: true },
    { name: "Arreglo de barba", price: 0, duration_min: 30, active: true },
    { name: "Rapado", price: 0, duration_min: 20, active: true },
    { name: "Corte infantil", price: 0, duration_min: 30, active: true },
    { name: "Coloración", price: 0, duration_min: 60, active: true },
  ];
  const { error: seedError } = await supabase.from("services").upsert(sampleServices, { onConflict: "name", ignoreDuplicates: true });
  if (seedError) throw new Error(`No se pudo cargar el catálogo: ${seedError.message}`);

  const barberSchema = z.object({
    profileId: z.string().uuid(),
    displayName: z.string().trim().min(2).max(100),
    commission: z.coerce.number().min(0).max(100).default(0),
  });
  const barberInputs = [1, 2, 3].map((number) => ({
    profileId: process.env[`SEED_BARBER_${number}_PROFILE_ID`],
    displayName: process.env[`SEED_BARBER_${number}_NAME`],
    commission: process.env[`SEED_BARBER_${number}_COMMISSION`] ?? "0",
  }));
  const configuredCount = barberInputs.filter((barber) => barber.profileId || barber.displayName).length;

  if (configuredCount === 0) {
    console.log("Catálogo cargado. No se cargaron barberos: definí los tres perfiles SEED_BARBER_1..3 para hacerlo.");
    return;
  }
  if (configuredCount !== 3) throw new Error("Configurá los datos de los tres barberos, o dejalos todos vacíos.");

  for (const [index, input] of barberInputs.entries()) {
    const parsed = barberSchema.safeParse(input);
    if (!parsed.success) throw new Error(`Datos inválidos para el barbero ${index + 1}: ${parsed.error.issues[0]?.message}`);
    const { profileId, displayName, commission } = parsed.data;
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .update({ role: "barber", active: true })
      .eq("id", profileId)
      .select("id")
      .single();
    if (profileError || !profile) throw new Error(`No se encontró el perfil ${profileId}; registralo primero desde la app.`);

    const { error } = await supabase.from("barbers").upsert({
      profile_id: profileId,
      display_name: displayName,
      commission_pct: commission,
      active: true,
    }, { onConflict: "profile_id" });
    if (error) throw new Error(`No se pudo cargar el barbero ${index + 1}: ${error.message}`);
  }

  console.log("Catálogo de demostración y tres barberos cargados.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
