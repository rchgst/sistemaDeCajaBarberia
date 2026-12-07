import Link from "next/link";
import { z } from "zod";
import { updateAppointmentStatus } from "@/app/(app)/actions";
import { Card, EmptyState, Notice, PageTitle, SubmitButton } from "@/app/(app)/page-ui";
import { businessDayBounds, businessToday, formatDate, formatDateTime, formatMoney } from "@/lib/business";
import { requireUserRole } from "@/lib/access";

type SearchParams = Promise<{ date?: string; view?: string; error?: string; mensaje?: string }>;
const statusLabels: Record<string, string> = { pending: "Pendiente", confirmed: "Confirmado", rejected: "Rechazado", cancelled: "Cancelado", completed: "Completado", no_show: "Ausente" };

function addDays(date: string, count: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

export default async function BarberAgendaPage({ searchParams }: { searchParams: SearchParams }) {
  const { supabase, profile } = await requireUserRole(["barber"]);
  const params = await searchParams;
  const view = params.view === "week" ? "week" : "day";
  const dateResult = z.iso.date().safeParse(params.date);
  const selectedDate = dateResult.success ? dateResult.data : businessToday();
  const weekday = new Date(`${selectedDate}T12:00:00Z`).getUTCDay();
  const weekStart = addDays(selectedDate, -((weekday + 6) % 7));
  const rangeStart = view === "week" ? weekStart : selectedDate;
  const rangeEnd = view === "week" ? addDays(weekStart, 7) : addDays(selectedDate, 1);
  const start = businessDayBounds(rangeStart).startsAt;
  const end = businessDayBounds(rangeEnd).startsAt;
  const [{ data: barber }, { data: appointments, error }, { data: todayPayments }] = await Promise.all([
    supabase.from("barbers").select("id, display_name").eq("profile_id", profile.id).maybeSingle(),
    supabase.from("appointments").select("*").gte("starts_at", start).lt("starts_at", end).order("starts_at"),
    supabase.from("payments").select("total, created_at, voided_at").gte("created_at", businessDayBounds(businessToday()).startsAt).lt("created_at", businessDayBounds(addDays(businessToday(), 1)).startsAt),
  ]);
  const rows = appointments ?? [];
  const serviceIds = [...new Set(rows.map((appointment) => appointment.service_id))];
  const clientIds = [...new Set(rows.map((appointment) => appointment.client_id))];
  const [{ data: services }, { data: clients }] = await Promise.all([
    serviceIds.length ? supabase.from("services").select("id, name, price").in("id", serviceIds) : Promise.resolve({ data: [] }),
    clientIds.length ? supabase.from("profiles").select("id, full_name, phone").in("id", clientIds) : Promise.resolve({ data: [] }),
  ]);
  const serviceById = new Map((services ?? []).map((service) => [service.id, service]));
  const clientById = new Map((clients ?? []).map((client) => [client.id, client]));
  const todayTotal = (todayPayments ?? []).filter((payment) => !payment.voided_at).reduce((sum, payment) => sum + Number(payment.total), 0);

  return (
    <div>
      <PageTitle title="Agenda" description={`${barber?.display_name ?? "Barbero"} · ${view === "week" ? `Semana del ${formatDate(weekStart)}` : formatDate(selectedDate)}`} />
      <Notice error={params.error} message={params.mensaje} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Card><p className="text-sm text-[#59645e]">Cobros de hoy</p><p className="mt-1 text-2xl font-bold">{formatMoney(todayTotal)}</p></Card>
        <Card><p className="text-sm text-[#59645e]">Turnos del período</p><p className="mt-1 text-2xl font-bold">{rows.length}</p></Card>
        <Card className="flex items-center"><Link className="font-bold text-[#214e3d] underline" href="/cobros">Ver detalle de cobros de hoy</Link></Card>
      </div>
      <Card className="mb-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <form method="get" className="flex flex-wrap items-end gap-3">
            <label className="block space-y-2 text-sm font-semibold">Día de referencia
              <input type="date" name="date" defaultValue={selectedDate} className="min-h-12 rounded-lg border border-[#9aa49e] bg-white px-3" />
            </label>
            <input type="hidden" name="view" value={view} />
            <button className="min-h-12 rounded-lg bg-[#214e3d] px-4 font-bold text-white">Ver agenda</button>
          </form>
          <div className="flex gap-2">
            <Link className={`min-h-11 rounded-lg border px-4 py-2 font-semibold ${view === "day" ? "border-[#214e3d] bg-green-50" : "border-[#9aa49e]"}`} href={`/barbero?view=day&date=${selectedDate}`}>Día</Link>
            <Link className={`min-h-11 rounded-lg border px-4 py-2 font-semibold ${view === "week" ? "border-[#214e3d] bg-green-50" : "border-[#9aa49e]"}`} href={`/barbero?view=week&date=${selectedDate}`}>Semana</Link>
          </div>
        </div>
      </Card>
      {error ? <EmptyState>No pudimos cargar la agenda. Actualizá la página.</EmptyState> : rows.length === 0 ? (
        <EmptyState>No hay turnos para este período.</EmptyState>
      ) : (
        <div className="space-y-3">
          {rows.map((appointment) => {
            const service = serviceById.get(appointment.service_id);
            const client = clientById.get(appointment.client_id);
            return <Card key={appointment.id} className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-bold">{formatDateTime(appointment.starts_at)} · {service?.name ?? "Servicio"}</p>
                <p className="mt-1 text-sm text-[#59645e]">{client?.full_name ?? "Cliente"}{client?.phone ? ` · ${client.phone}` : ""}</p>
                {service && <p className="mt-1 text-sm">{formatMoney(service.price)}</p>}
                <span className="mt-2 inline-flex rounded-full bg-[#f5f4ef] px-3 py-1 text-sm font-semibold">{statusLabels[appointment.status] ?? appointment.status}</span>
              </div>
              {(appointment.status === "pending" || (appointment.status === "confirmed" && Date.parse(appointment.starts_at) <= Date.now())) && <div className="flex flex-wrap gap-2">
                {appointment.status === "pending" && <>
                  <form action={updateAppointmentStatus}><input type="hidden" name="appointmentId" value={appointment.id} /><input type="hidden" name="status" value="confirmed" /><SubmitButton>Confirmar turno</SubmitButton></form>
                  <form action={updateAppointmentStatus}><input type="hidden" name="appointmentId" value={appointment.id} /><input type="hidden" name="status" value="rejected" /><SubmitButton pendingLabel="Actualizando…" className="border border-red-800 bg-white text-red-900 hover:bg-red-50">Rechazar</SubmitButton></form>
                </>}
                {appointment.status === "confirmed" && <form action={updateAppointmentStatus}><input type="hidden" name="appointmentId" value={appointment.id} /><input type="hidden" name="status" value="no_show" /><SubmitButton pendingLabel="Actualizando…" className="border border-amber-800 bg-white text-amber-950 hover:bg-amber-50">Marcar ausente</SubmitButton></form>}
              </div>}
            </Card>;
          })}
        </div>
      )}
    </div>
  );
}
