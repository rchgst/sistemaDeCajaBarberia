import { z } from "zod";
import { bookAppointment } from "@/app/(app)/actions";
import { BUSINESS_TIME_ZONE, businessDayBounds, businessToday, chooseAnyBarberSlots, formatMoney, formatDate, getAvailableSlots, getWeekday } from "@/lib/business";
import { requireUserRole } from "@/lib/access";
import { ActionLink, Card, EmptyState, Notice, PageTitle, fieldClass, labelClass, SubmitButton } from "@/app/(app)/page-ui";

type SearchParams = Promise<{ serviceId?: string; barberId?: string; date?: string; error?: string }>;

export default async function NewAppointmentPage({ searchParams }: { searchParams: SearchParams }) {
  const { supabase } = await requireUserRole(["client"]);
  const params = await searchParams;
  const { data: services, error: serviceError } = await supabase.from("services")
    .select("id, name, price, duration_min").eq("active", true).order("name");
  const { data: availableBarbers, error: barberError } = await supabase.from("available_barbers")
    .select("id, display_name").order("display_name");
  const parsedDate = z.iso.date().safeParse(params.date);
  const selectedDate = parsedDate.success ? parsedDate.data : businessToday();
  const selectedService = services?.find((service) => service.id === params.serviceId);
  const chosenBarbers = params.barberId && params.barberId !== "any"
    ? (availableBarbers ?? []).filter((barber) => barber.id === params.barberId)
    : availableBarbers ?? [];
  let slots: ReturnType<typeof getAvailableSlots> = [];
  let loadError = serviceError || barberError;

  if (selectedService && chosenBarbers.length > 0) {
    const chosenIds = chosenBarbers.map((barber) => barber.id);
    const { startsAt, endsAt } = businessDayBounds(selectedDate);
    const [scheduleResult, timeOffResult, appointmentResult] = await Promise.all([
      supabase.from("barber_schedules").select("barber_id, weekday, start_time, end_time")
        .in("barber_id", chosenIds).eq("weekday", getWeekday(selectedDate)),
      supabase.from("available_barber_time_off").select("barber_id, date_from, date_to")
        .in("barber_id", chosenIds).lte("date_from", selectedDate).gte("date_to", selectedDate),
      supabase.from("appointments").select("barber_id, starts_at, ends_at")
        .in("barber_id", chosenIds).in("status", ["pending", "confirmed"])
        .lt("starts_at", endsAt).gt("ends_at", startsAt),
    ]);
    loadError = loadError || scheduleResult.error || timeOffResult.error || appointmentResult.error;
    if (!loadError) {
      const slotBarbers = chosenBarbers.map((barber) => ({
        id: barber.id,
        display_name: barber.display_name,
        schedules: (scheduleResult.data ?? []).filter((row) => row.barber_id === barber.id),
        timeOff: (timeOffResult.data ?? []).filter((row) => row.barber_id === barber.id),
      }));
      const busyByBarber = Object.fromEntries(chosenIds.map((id) => [
        id,
        (appointmentResult.data ?? []).filter((appointment) => appointment.barber_id === id),
      ]));
      slots = getAvailableSlots({ date: selectedDate, durationMinutes: selectedService.duration_min, barbers: slotBarbers, busyByBarber });
      if (!params.barberId || params.barberId === "any") slots = chooseAnyBarberSlots(slots);
    }
  }

  return (
    <div>
      <PageTitle title="Pedir turno" description="Elegí un servicio, un barbero y un día. Los horarios que aparecen están disponibles en este momento." />
      <Notice error={params.error} />
      {loadError && <Notice error="No pudimos consultar la disponibilidad. Actualizá la página o probá más tarde." />}
      <Card>
        <form method="get" className="grid gap-4 md:grid-cols-4 md:items-end">
          <label className={labelClass}>
            Servicio
            <select name="serviceId" required defaultValue={params.serviceId ?? ""} className={fieldClass}>
              <option value="" disabled>Elegí un servicio</option>
              {(services ?? []).map((service) => <option key={service.id} value={service.id}>{service.name} · {formatMoney(service.price)}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            Barbero
            <select name="barberId" defaultValue={params.barberId ?? "any"} className={fieldClass}>
              <option value="any">Cualquiera</option>
              {(availableBarbers ?? []).map((barber) => <option key={barber.id} value={barber.id}>{barber.display_name}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            Día
            <input name="date" type="date" min={businessToday()} required defaultValue={selectedDate} className={fieldClass} />
          </label>
          <button className="min-h-12 rounded-lg bg-[#214e3d] px-4 py-3 font-bold text-white hover:bg-[#193b2e]">Ver horarios</button>
        </form>
      </Card>

      <section className="mt-6">
        <h2 className="mb-3 text-xl font-bold">Horarios disponibles · {formatDate(selectedDate)}</h2>
        {!selectedService ? (
          <EmptyState>Elegí un servicio y un día para consultar los horarios.</EmptyState>
        ) : !availableBarbers?.length ? (
          <EmptyState>No hay barberos activos para reservar. Probá más tarde.</EmptyState>
        ) : loadError ? (
          <EmptyState>No pudimos cargar los horarios. Actualizá la página.</EmptyState>
        ) : !slots.length ? (
          <EmptyState>No encontramos horarios para ese día. Probá otra fecha o elegí otro servicio.</EmptyState>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {slots.map((slot) => (
              <form key={`${slot.barberId}-${slot.startsAt}`} action={bookAppointment}>
                <input type="hidden" name="serviceId" value={selectedService.id} />
                <input type="hidden" name="barberId" value={slot.barberId} />
                <input type="hidden" name="date" value={selectedDate} />
                <input type="hidden" name="time" value={slot.clock} />
                <SubmitButton pendingLabel="Enviando pedido…" className="min-h-16 w-full border border-[#214e3d] bg-white p-3 text-left text-[#1c2320] hover:bg-green-50 focus-visible:outline-offset-2">
                  <span className="block text-xl font-bold">{slot.clock}</span>
                  <span className="block text-sm font-normal text-[#59645e]">{slot.barberName}</span>
                </SubmitButton>
              </form>
            ))}
          </div>
        )}
      </section>
      <p className="mt-5 text-xs text-[#59645e]">Zona horaria: {BUSINESS_TIME_ZONE}. El pedido queda pendiente hasta que el barbero lo confirme.</p>
      <div className="mt-6"><ActionLink href="/turnos">Ver mis turnos</ActionLink></div>
    </div>
  );
}
