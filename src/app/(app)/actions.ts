"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { localDateTimeToIso } from "@/lib/business";
import { getCurrentProfile, type UserRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

async function requireRole(roles: UserRole[]) {
  const session = await getCurrentProfile();
  if (!session) redirect("/ingresar");
  if (!session.profile || !session.profile.active) redirect("/acceso-pendiente");
  if (!roles.includes(session.profile.role)) redirect("/inicio");
  const supabase = await createClient();
  if (!supabase) redirect("/ingresar?error=configuracion");
  return { supabase, profile: session.profile };
}

function routeError(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

export async function bookAppointment(formData: FormData) {
  const { supabase, profile } = await requireRole(["client"]);
  const schema = z.object({
    serviceId: z.string().uuid(),
    barberId: z.string().uuid(),
    date: z.iso.date(),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    notes: z.string().trim().max(500).optional(),
  });
  const input = schema.safeParse({
    serviceId: formData.get("serviceId"),
    barberId: formData.get("barberId"),
    date: formData.get("date"),
    time: formData.get("time"),
    notes: formData.get("notes") || undefined,
  });
  if (!input.success) routeError("/turnos/nuevo", "Revisá el servicio, el barbero y el horario.");

  const { data: service, error: serviceError } = await supabase.from("services")
    .select("duration_min").eq("id", input.data.serviceId).eq("active", true).single();
  if (serviceError || !service) routeError("/turnos/nuevo", "El servicio ya no está disponible.");

  const startsAt = localDateTimeToIso(input.data.date, input.data.time);
  const endsAt = new Date(Date.parse(startsAt) + service.duration_min * 60_000).toISOString();
  const { error } = await supabase.from("appointments").insert({
    client_id: profile.id,
    barber_id: input.data.barberId,
    service_id: input.data.serviceId,
    starts_at: startsAt,
    ends_at: endsAt,
    status: "pending",
    notes: input.data.notes || null,
  });
  if (error) routeError("/turnos/nuevo", error.code === "23P01" ? "Ese horario se acaba de ocupar. Elegí otro." : "No se pudo pedir el turno. Volvé a elegir un horario.");
  revalidatePath("/turnos");
  redirect("/turnos?mensaje=solicitado");
}

export async function cancelAppointment(formData: FormData) {
  const { supabase, profile } = await requireRole(["client"]);
  const id = z.string().uuid().safeParse(formData.get("appointmentId"));
  if (!id.success) routeError("/turnos", "No encontramos ese turno.");
  const { error } = await supabase.from("appointments").update({ status: "cancelled" })
    .eq("id", id.data).eq("client_id", profile.id);
  if (error) routeError("/turnos", error.message.includes("anticipación") ? "Solo podés cancelar turnos pendientes o confirmados antes de su hora de inicio." : "No se pudo cancelar el turno. Actualizá la página e intentá de nuevo.");
  revalidatePath("/turnos");
}

export async function updateAppointmentStatus(formData: FormData) {
  const { supabase } = await requireRole(["barber"]);
  const parsed = z.object({ id: z.string().uuid(), status: z.enum(["confirmed", "rejected", "no_show"]) }).safeParse({
    id: formData.get("appointmentId"), status: formData.get("status"),
  });
  if (!parsed.success) routeError("/barbero", "La acción del turno no es válida.");
  const { error } = await supabase.from("appointments").update({ status: parsed.data.status })
    .eq("id", parsed.data.id).in("status", ["pending", "confirmed"]);
  if (error) routeError("/barbero", "No se pudo actualizar el turno.");
  revalidatePath("/barbero");
}

type PaymentActionState = { error?: string; success?: string };

export async function recordPayment(_previousState: PaymentActionState, formData: FormData): Promise<PaymentActionState> {
  const { supabase, profile } = await requireRole(["barber", "admin"]);
  const parsed = z.object({
    method: z.enum(["cash", "transfer", "debit", "qr"]),
    tip: z.coerce.number().finite().min(0).max(1_000_000),
    appointmentId: z.string().uuid().optional(),
    barberId: z.string().uuid().optional(),
  }).safeParse({
    method: formData.get("method"),
    tip: formData.get("tip") || "0",
    appointmentId: formData.get("appointmentId") || undefined,
    barberId: formData.get("barberId") || undefined,
  });
  if (!parsed.success) return { error: "Revisá la forma de pago y la propina." };
  const items = formData.getAll("serviceIds").filter((id): id is string => typeof id === "string")
    .map((id) => ({ type: "service", id, quantity: 1 }));
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("product_")) continue;
    const productId = key.slice("product_".length);
    const quantity = z.coerce.number().int().min(0).max(99).safeParse(value);
    if (!quantity.success) return { error: "La cantidad de productos debe ser un número entero entre 0 y 99." };
    if (quantity.data > 0) items.push({ type: "product", id: productId, quantity: quantity.data });
  }
  const { data: paymentId, error } = await supabase.rpc("record_payment", {
    p_method: parsed.data.method,
    p_tip: parsed.data.tip,
    p_items: items,
    p_appointment_id: parsed.data.appointmentId ?? null,
    p_barber_id: profile.role === "admin" ? parsed.data.barberId ?? null : null,
  });
  if (error) {
    const message = error.message.includes("cerrada") ? "La caja del día está cerrada." : error.message.includes("stock") || error.message.includes("stock suficiente") ? "No hay stock suficiente de uno de los productos." : "No se pudo registrar el cobro. Revisá los artículos y el turno.";
    return { error: message };
  }
  revalidatePath("/cobrar");
  revalidatePath("/cobros");
  revalidatePath("/caja");
  revalidatePath("/productos");
  if (parsed.data.appointmentId) revalidatePath("/barbero");
  return { success: `Cobro ${String(paymentId).slice(0, 8)} registrado.` };
}

export async function voidPayment(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const parsed = z.object({ id: z.string().uuid(), reason: z.string().trim().min(3).max(300) }).safeParse({
    id: formData.get("paymentId"), reason: formData.get("reason"),
  });
  if (!parsed.success) routeError("/cobros", "Indicá un motivo de al menos tres caracteres.");
  const { error } = await supabase.rpc("void_payment", { p_payment_id: parsed.data.id, p_reason: parsed.data.reason });
  if (error) routeError("/cobros", error.message.includes("Reabrí") ? error.message : "No se pudo anular el cobro.");
  revalidatePath("/cobros");
  revalidatePath("/caja");
  revalidatePath("/productos");
}

export async function createCashMovement(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const parsed = z.object({
    type: z.enum(["expense", "withdrawal", "advance"]),
    amount: z.coerce.number().finite().positive().max(10_000_000),
    description: z.string().trim().min(2).max(300),
    barberId: z.string().uuid().optional(),
  }).safeParse({
    type: formData.get("type"), amount: formData.get("amount"),
    description: formData.get("description"), barberId: formData.get("barberId") || undefined,
  });
  if (!parsed.success) routeError("/caja", "Revisá el tipo, el monto y la descripción.");
  const { error } = await supabase.rpc("record_cash_movement", {
    p_type: parsed.data.type,
    p_amount: parsed.data.amount,
    p_description: parsed.data.description,
    p_barber_id: parsed.data.barberId ?? null,
  });
  if (error) routeError("/caja", error.message.includes("cerrada") ? "La caja de hoy ya está cerrada." : "No se pudo registrar el movimiento.");
  revalidatePath("/caja");
}

export async function closeCashDay(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const parsed = z.object({
    date: z.iso.date(),
    openingFloat: z.coerce.number().finite().min(0),
    countedCash: z.coerce.number().finite().min(0),
    notes: z.string().trim().max(500).optional(),
  }).safeParse({
    date: formData.get("date"), openingFloat: formData.get("openingFloat"),
    countedCash: formData.get("countedCash"), notes: formData.get("notes") || undefined,
  });
  if (!parsed.success) routeError("/caja", "Revisá la fecha y los montos del cierre.");
  const { error } = await supabase.rpc("close_cash_day", {
    p_date: parsed.data.date,
    p_opening_float: parsed.data.openingFloat,
    p_counted_cash: parsed.data.countedCash,
    p_notes: parsed.data.notes ?? null,
  });
  if (error) routeError("/caja", error.message.includes("hoy") ? "Solo podés cerrar la caja de hoy." : error.message.includes("ya está cerrada") ? error.message : "No se pudo cerrar la caja.");
  revalidatePath("/caja");
}

export async function reopenCashDay(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const parsed = z.object({ date: z.iso.date(), reason: z.string().trim().min(3).max(300) }).safeParse({
    date: formData.get("date"), reason: formData.get("reason"),
  });
  if (!parsed.success) routeError("/caja", "Indicá el motivo de la reapertura.");
  const { error } = await supabase.rpc("reopen_cash_day", { p_date: parsed.data.date, p_reason: parsed.data.reason });
  if (error) routeError("/caja", "No se pudo reabrir el cierre.");
  revalidatePath("/caja");
}

export async function saveService(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const parsed = z.object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(2).max(100),
    price: z.coerce.number().finite().min(0).max(10_000_000),
    duration: z.coerce.number().int().min(5).max(480),
    active: z.enum(["true", "false"]),
  }).safeParse({
    id: formData.get("id") || undefined, name: formData.get("name"), price: formData.get("price"),
    duration: formData.get("duration"), active: formData.get("active"),
  });
  if (!parsed.success) routeError("/admin/servicios", "Revisá nombre, precio y duración.");
  const values = { name: parsed.data.name, price: parsed.data.price, duration_min: parsed.data.duration, active: parsed.data.active === "true" };
  const query = parsed.data.id
    ? await supabase.from("services").update(values).eq("id", parsed.data.id)
    : await supabase.from("services").insert(values);
  if (query.error) routeError("/admin/servicios", "No se pudo guardar el servicio. Verificá que el nombre no esté repetido.");
  revalidatePath("/admin/servicios");
  revalidatePath("/turnos/nuevo");
  revalidatePath("/cobrar");
}

export async function deleteService(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const id = z.string().uuid().safeParse(formData.get("serviceId"));
  if (!id.success) routeError("/admin/servicios", "No encontramos ese servicio.");

  const [{ count: appointmentCount, error: appointmentsError }, { count: paymentItemCount, error: paymentItemsError }] = await Promise.all([
    supabase.from("appointments").select("id", { count: "exact", head: true }).eq("service_id", id.data),
    supabase.from("payment_items").select("id", { count: "exact", head: true }).eq("service_id", id.data),
  ]);
  if (appointmentsError || paymentItemsError) routeError("/admin/servicios", "No se pudo comprobar el historial del servicio.");
  if ((appointmentCount ?? 0) > 0 || (paymentItemCount ?? 0) > 0) {
    routeError("/admin/servicios", "No se puede eliminar un servicio con turnos o cobros asociados; desactivalo para conservar el historial.");
  }

  const { error } = await supabase.from("services").delete().eq("id", id.data);
  if (error) {
    if (error.message.includes("no se puede borrar") || error.message.includes("permission denied") || error.code === "42501") {
      routeError("/admin/servicios", "La base de datos todavía bloquea la eliminación de servicios. Aplicá las migraciones pendientes de Supabase y volvé a intentar.");
    }
    routeError("/admin/servicios", "No se pudo eliminar el servicio. Si tiene historial asociado, desactivalo para conservarlo.");
  }
  revalidatePath("/admin/servicios");
  revalidatePath("/turnos/nuevo");
  revalidatePath("/cobrar");
  redirect("/admin/servicios?mensaje=servicio-eliminado");
}

export async function saveBarber(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const parsed = z.object({
    profileId: z.string().uuid(),
    displayName: z.string().trim().min(2).max(100),
    commission: z.coerce.number().finite().min(0).max(100),
    active: z.enum(["true", "false"]),
  }).safeParse({
    profileId: formData.get("profileId"), displayName: formData.get("displayName"),
    commission: formData.get("commission"), active: formData.get("active"),
  });
  if (!parsed.success) routeError("/admin/barberos", "Revisá el perfil, el nombre y la comisión.");
  const { error } = await supabase.rpc("save_barber", {
    p_profile_id: parsed.data.profileId,
    p_display_name: parsed.data.displayName,
    p_commission_pct: parsed.data.commission,
    p_active: parsed.data.active === "true",
  });
  if (error) routeError("/admin/barberos", "No se pudo guardar el barbero. La persona debe tener una cuenta cliente o barbero.");
  revalidatePath("/admin/barberos");
  revalidatePath("/turnos/nuevo");
}

export async function demoteBarber(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const id = z.string().uuid().safeParse(formData.get("profileId"));
  if (!id.success) routeError("/admin/barberos", "No encontramos esa cuenta de barbero.");
  const { error } = await supabase.rpc("demote_barber", { p_profile_id: id.data });
  if (error) routeError("/admin/barberos", "No se pudo quitar el rol de barbero.");
  revalidatePath("/admin/barberos");
  revalidatePath("/turnos/nuevo");
  revalidatePath("/inicio");
  redirect("/admin/barberos?mensaje=barbero-retirado");
}

export async function setClientActive(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const parsed = z.object({ profileId: z.string().uuid(), active: z.enum(["true", "false"]) }).safeParse({
    profileId: formData.get("profileId"), active: formData.get("active"),
  });
  if (!parsed.success) routeError("/admin/barberos", "No encontramos esa cuenta cliente.");
  const { data, error } = await supabase.from("profiles")
    .update({ active: parsed.data.active === "true" })
    .eq("id", parsed.data.profileId).eq("role", "client")
    .select("id").maybeSingle();
  if (error || !data) routeError("/admin/barberos", "No se pudo actualizar la cuenta cliente.");
  revalidatePath("/admin/barberos");
  revalidatePath("/inicio");
  redirect("/admin/barberos?mensaje=cuenta-actualizada");
}

export async function deleteClientAccount(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const id = z.string().uuid().safeParse(formData.get("profileId"));
  if (!id.success) routeError("/admin/barberos", "No encontramos esa cuenta cliente.");

  const { data: profile, error: profileError } = await supabase.from("profiles")
    .select("id, role").eq("id", id.data).maybeSingle();
  if (profileError || !profile || profile.role !== "client") {
    routeError("/admin/barberos", "Solo se pueden eliminar cuentas con rol cliente.");
  }
  const { count, error: appointmentsError } = await supabase.from("appointments")
    .select("id", { count: "exact", head: true }).eq("client_id", id.data);
  if (appointmentsError) routeError("/admin/barberos", "No se pudo comprobar el historial de turnos.");
  if ((count ?? 0) > 0) routeError("/admin/barberos", "No se puede borrar una cuenta con turnos asociados; desactivala para conservar el historial.");
  const { data: barberRecord, error: barberError } = await supabase.from("barbers")
    .select("id").eq("profile_id", id.data).maybeSingle();
  if (barberError) routeError("/admin/barberos", "No se pudo comprobar el historial de la cuenta.");
  if (barberRecord) routeError("/admin/barberos", "No se puede borrar una cuenta vinculada a un historial de barbero; desactivala para conservar los registros.");

  const { error: deletionError } = await supabase.rpc("delete_client_account", { p_profile_id: id.data });
  if (deletionError) {
    if (deletionError.message.includes("delete_client_account") || deletionError.message.includes("schema cache")) {
      routeError("/admin/barberos", "La base de datos no tiene aplicada la migración para eliminar cuentas; aplicá las migraciones pendientes de Supabase.");
    }
    routeError("/admin/barberos", "No se pudo eliminar la cuenta. Puede tener registros asociados o faltar aplicar las migraciones pendientes de Supabase.");
  }
  revalidatePath("/admin/barberos");
  redirect("/admin/barberos?mensaje=cliente-eliminado");
}

export async function addBarberSchedule(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const parsed = z.object({
    barberId: z.string().uuid(), weekday: z.coerce.number().int().min(0).max(6),
    start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  }).safeParse({
    barberId: formData.get("barberId"), weekday: formData.get("weekday"),
    start: formData.get("start"), end: formData.get("end"),
  });
  if (!parsed.success || parsed.data.start >= parsed.data.end) routeError("/admin/barberos", "Revisá el día y el rango horario.");
  const { error } = await supabase.from("barber_schedules").insert({
    barber_id: parsed.data.barberId, weekday: parsed.data.weekday,
    start_time: parsed.data.start, end_time: parsed.data.end,
  });
  if (error) routeError("/admin/barberos", "No se pudo guardar el horario.");
  revalidatePath("/admin/barberos");
  revalidatePath("/turnos/nuevo");
}

export async function deleteBarberSchedule(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const id = z.string().uuid().safeParse(formData.get("scheduleId"));
  if (!id.success) routeError("/admin/barberos", "No encontramos ese horario.");
  const { error } = await supabase.from("barber_schedules").delete().eq("id", id.data);
  if (error) routeError("/admin/barberos", "No se pudo eliminar el horario.");
  revalidatePath("/admin/barberos");
  revalidatePath("/turnos/nuevo");
}

export async function addTimeOff(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const parsed = z.object({
    barberId: z.string().uuid(), from: z.iso.date(), to: z.iso.date(), reason: z.string().trim().max(200).optional(),
  }).safeParse({ barberId: formData.get("barberId"), from: formData.get("dateFrom"), to: formData.get("dateTo"), reason: formData.get("reason") || undefined });
  if (!parsed.success || parsed.data.from > parsed.data.to) routeError("/admin/barberos", "Revisá el período de ausencia.");
  const { error } = await supabase.from("time_off").insert({
    barber_id: parsed.data.barberId, date_from: parsed.data.from, date_to: parsed.data.to, reason: parsed.data.reason ?? null,
  });
  if (error) routeError("/admin/barberos", "No se pudo guardar la ausencia.");
  revalidatePath("/admin/barberos");
  revalidatePath("/turnos/nuevo");
}

export async function deleteTimeOff(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const id = z.string().uuid().safeParse(formData.get("timeOffId"));
  if (!id.success) routeError("/admin/barberos", "No encontramos esa ausencia.");
  const { error } = await supabase.from("time_off").delete().eq("id", id.data);
  if (error) routeError("/admin/barberos", "No se pudo quitar la ausencia.");
  revalidatePath("/admin/barberos");
  revalidatePath("/turnos/nuevo");
}

export async function saveProduct(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const parsed = z.object({
    id: z.string().uuid().optional(), sku: z.string().trim().max(60).optional(),
    name: z.string().trim().min(2).max(120), description: z.string().trim().max(500).optional(),
    price: z.coerce.number().finite().min(0).max(10_000_000), stock: z.coerce.number().int().min(0).max(1_000_000),
    active: z.enum(["true", "false"]),
  }).safeParse({
    id: formData.get("id") || undefined, sku: formData.get("sku") || undefined, name: formData.get("name"),
    description: formData.get("description") || undefined, price: formData.get("price"),
    stock: formData.get("stock"), active: formData.get("active"),
  });
  if (!parsed.success) routeError("/admin/productos", "Revisá nombre, precio y stock.");
  const values = {
    sku: parsed.data.sku ?? null, name: parsed.data.name, description: parsed.data.description ?? null,
    price: parsed.data.price, stock: parsed.data.stock, active: parsed.data.active === "true", updated_at: new Date().toISOString(),
  };
  const query = parsed.data.id
    ? await supabase.from("products").update(values).eq("id", parsed.data.id)
    : await supabase.from("products").insert(values);
  if (query.error) routeError("/admin/productos", "No se pudo guardar el producto. Revisá que el SKU no esté repetido.");
  revalidatePath("/admin/productos");
  revalidatePath("/cobrar");
}

export async function deleteProduct(formData: FormData) {
  const { supabase } = await requireRole(["admin"]);
  const id = z.string().uuid().safeParse(formData.get("productId"));
  if (!id.success) routeError("/admin/productos", "No encontramos ese producto.");

  const { count, error: paymentItemsError } = await supabase.from("payment_items")
    .select("id", { count: "exact", head: true }).eq("product_id", id.data);
  if (paymentItemsError) routeError("/admin/productos", "No se pudo comprobar el historial del producto.");
  if ((count ?? 0) > 0) routeError("/admin/productos", "No se puede eliminar un producto vendido; desactivalo para conservar el historial de cobros.");

  const { error } = await supabase.from("products").delete().eq("id", id.data);
  if (error) {
    if (error.message.includes("no se puede borrar") || error.message.includes("permission denied") || error.code === "42501") {
      routeError("/admin/productos", "La base de datos todavía bloquea la eliminación de productos. Aplicá las migraciones pendientes de Supabase y volvé a intentar.");
    }
    routeError("/admin/productos", "No se pudo eliminar el producto. Si tiene historial asociado, desactivalo para conservarlo.");
  }
  revalidatePath("/admin/productos");
  revalidatePath("/cobrar");
  redirect("/admin/productos?mensaje=producto-eliminado");
}

