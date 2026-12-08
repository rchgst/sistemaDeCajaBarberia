import { cancelAppointment } from "@/app/(app)/actions";
import { Card, EmptyState, Notice, PageTitle, SubmitButton } from "@/app/(app)/page-ui";
import { formatDateTime, formatMoney } from "@/lib/business";
import { requireUserRole } from "@/lib/access";
import { ActionLink } from "@/app/(app)/page-ui";

type SearchParams = Promise<{ error?: string; mensaje?: string }>;
const statusLabels: Record<string, string> = {
  pending: "Pendiente", confirmed: "Confirmado", rejected: "Rechazado", cancelled: "Cancelado",
  completed: "Completado", no_show: "Ausente",
};

export default async function MyAppointmentsPage({ searchParams }: { searchParams: SearchParams }) {
  const { supabase, profile } = await requireUserRole(["client"]);
  const params = await searchParams;
  const [{ data: appointments, error }, { data: minHours }] = await Promise.all([
    supabase.from("appointments").select("*").eq("client_id", profile.id).order("starts_at", { ascending: false }),
    supabase.rpc("get_cancellation_min_hours"),
  ]);
  const rows = appointments ?? [];
  const serviceIds = [...new Set(rows.map((appointment) => appointment.service_id))];
  const barberIds = [...new Set(rows.map((appointment) => appointment.barber_id))];
  const [{ data: services }, { data: barbers }] = await Promise.all([
    serviceIds.length ? supabase.from("services").select("id, name, price").in("id", serviceIds) : Promise.resolve({ data: [] }),
    barberIds.length ? supabase.from("client_barber_names").select("id, display_name").in("id", barberIds) : Promise.resolve({ data: [] }),
  ]);
  const serviceById = new Map((services ?? []).map((service) => [service.id, service]));
  const barberById = new Map((barbers ?? []).map((barber) => [barber.id, barber]));
  const cancellationHours = Number(minHours ?? 2);
  const cancellationDescription = cancellationHours === 0
    ? "Consultá el estado de tus pedidos y cancelá los turnos pendientes o confirmados hasta su hora de inicio."
    : `Consultá el estado de tus pedidos y cancelá con al menos ${cancellationHours} horas de anticipación.`;

  return (
    <div>
      <PageTitle title="Mis turnos" description={cancellationDescription} action={<ActionLink href="/turnos/nuevo">Pedir turno</ActionLink>} />
      <Notice error={params.error} message={params.mensaje} />
      {error ? <EmptyState>No pudimos cargar tus turnos. Actualizá la página.</EmptyState> : rows.length === 0 ? (
        <EmptyState>Todavía no tenés turnos. Usá “Pedir turno” para elegir un servicio y un horario.</EmptyState>
      ) : (
        <div className="space-y-3">
          {rows.map((appointment) => {
            const service = serviceById.get(appointment.service_id);
            const barber = barberById.get(appointment.barber_id);
            const canCancel = ["pending", "confirmed"].includes(appointment.status)
              && Date.parse(appointment.starts_at) > Date.now() + cancellationHours * 60 * 60 * 1000;
            return (
              <Card key={appointment.id} className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold">{service?.name ?? "Servicio"}</h2>
                  <p className="mt-1 text-sm text-[#59645e]">{formatDateTime(appointment.starts_at)} · {barber?.display_name ?? "Barbero inactivo"}</p>
                  {service && <p className="mt-1 text-sm font-semibold">{formatMoney(service.price)}</p>}
                  <span className="mt-2 inline-flex rounded-full bg-[#f5f4ef] px-3 py-1 text-sm font-semibold">{statusLabels[appointment.status] ?? appointment.status}</span>
                </div>
                {canCancel && <form action={cancelAppointment}>
                  <input type="hidden" name="appointmentId" value={appointment.id} />
                  <SubmitButton>Cancelar turno</SubmitButton>
                </form>}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
