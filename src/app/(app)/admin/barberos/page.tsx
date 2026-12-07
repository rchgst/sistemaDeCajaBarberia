import { addBarberSchedule, addTimeOff, deleteBarberSchedule, deleteTimeOff, saveBarber } from "@/app/(app)/actions";
import { Card, EmptyState, Notice, PageTitle, fieldClass, labelClass, SubmitButton } from "@/app/(app)/page-ui";
import { formatDate } from "@/lib/business";
import { requireUserRole } from "@/lib/access";

type SearchParams = Promise<{ error?: string; mensaje?: string }>;
const weekdays = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

export default async function BarbersAdminPage({ searchParams }: { searchParams: SearchParams }) {
  const { supabase } = await requireUserRole(["admin"]);
  const params = await searchParams;
  const [{ data: barbers, error }, { data: clientProfiles }, { data: schedules }, { data: timeOff }] = await Promise.all([
    supabase.from("barbers").select("*").order("display_name"),
    supabase.from("profiles").select("id, full_name, phone, role").eq("role", "client").eq("active", true).order("full_name"),
    supabase.from("barber_schedules").select("*").order("weekday").order("start_time"),
    supabase.from("time_off").select("*").order("date_from", { ascending: false }),
  ]);
  const barberById = new Map((barbers ?? []).map((barber) => [barber.id, barber]));
  const profileById = new Map((clientProfiles ?? []).map((profile) => [profile.id, profile]));

  return (
    <div>
      <PageTitle title="Barberos y horarios" description="Para dar de alta a alguien, primero debe crear su cuenta desde Registro. Después podés asignarle el rol, comisión, horarios y ausencias." />
      <Notice error={params.error} message={params.mensaje} />
      <Card className="mb-6">
        <h2 className="mb-4 text-xl font-bold">Dar de alta un barbero</h2>
        {!clientProfiles?.length ? <EmptyState>No hay cuentas cliente disponibles. Pedile a la persona que se registre primero.</EmptyState> : <form action={saveBarber} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <label className={labelClass}>Cuenta registrada<select name="profileId" required className={fieldClass}><option value="">Elegí una cuenta</option>{clientProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.full_name}{profile.phone ? ` · ${profile.phone}` : ""}</option>)}</select></label>
          <label className={labelClass}>Nombre visible<input name="displayName" required minLength={2} maxLength={100} className={fieldClass} /></label>
          <label className={labelClass}>Comisión (%)<input name="commission" type="number" min="0" max="100" step="0.01" required defaultValue="0" className={fieldClass} /></label>
          <input type="hidden" name="active" value="true" />
          <SubmitButton>Agregar barbero</SubmitButton>
        </form>}
      </Card>

      {error ? <EmptyState>No pudimos cargar los barberos.</EmptyState> : !barbers?.length ? <EmptyState>Todavía no hay barberos configurados.</EmptyState> : <div className="space-y-5">
        {barbers.map((barber) => <Card key={barber.id}>
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div><h2 className="text-xl font-bold">{barber.display_name}</h2><p className="text-sm text-[#59645e]">{profileById.get(barber.profile_id)?.full_name ?? "Cuenta asignada"} · Comisión actual {barber.commission_pct}%</p></div>
            <span className={`rounded-full px-3 py-1 text-sm font-bold ${barber.active ? "bg-green-100 text-green-900" : "bg-[#f5f4ef] text-[#59645e]"}`}>{barber.active ? "Activo" : "Desactivado"}</span>
          </div>
          <form action={saveBarber} className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
            <input type="hidden" name="profileId" value={barber.profile_id} />
            <label className={labelClass}>Nombre visible<input name="displayName" defaultValue={barber.display_name} required minLength={2} maxLength={100} className={fieldClass} /></label>
            <label className={labelClass}>Comisión (%)<input name="commission" type="number" min="0" max="100" step="0.01" defaultValue={barber.commission_pct} required className={fieldClass} /></label>
            <label className={labelClass}>Estado<select name="active" defaultValue={barber.active ? "true" : "false"} className={fieldClass}><option value="true">Activo</option><option value="false">Desactivado</option></select></label>
            <SubmitButton>Guardar barbero</SubmitButton>
          </form>
          <div className="grid gap-5 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 font-bold">Horarios semanales</h3>
              {!(schedules ?? []).some((schedule) => schedule.barber_id === barber.id) ? <p className="mb-3 text-sm text-[#59645e]">No hay horarios cargados; no aparecerán turnos disponibles.</p> : <ul className="mb-4 space-y-2">
                {(schedules ?? []).filter((schedule) => schedule.barber_id === barber.id).map((schedule) => <li key={schedule.id} className="flex items-center justify-between rounded-lg bg-[#f5f4ef] px-3 py-2 text-sm">
                  <span>{weekdays[schedule.weekday]} · {String(schedule.start_time).slice(0, 5)} a {String(schedule.end_time).slice(0, 5)}</span>
                  <form action={deleteBarberSchedule}><input type="hidden" name="scheduleId" value={schedule.id} /><SubmitButton pendingLabel="Quitando…" className="min-h-10 bg-white px-2 py-1 text-sm text-red-900 underline">Quitar</SubmitButton></form>
                </li>)}
              </ul>}
              <form action={addBarberSchedule} className="grid gap-2 sm:grid-cols-2">
                <input type="hidden" name="barberId" value={barber.id} />
                <label className={labelClass}>Día<select name="weekday" className={fieldClass}>{weekdays.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label>
                <label className={labelClass}>Desde<input type="time" name="start" required className={fieldClass} /></label>
                <label className={labelClass}>Hasta<input type="time" name="end" required className={fieldClass} /></label>
                <SubmitButton pendingLabel="Guardando…" className="self-end">Agregar horario</SubmitButton>
              </form>
            </div>
            <div>
              <h3 className="mb-3 font-bold">Ausencias</h3>
              {(timeOff ?? []).filter((period) => period.barber_id === barber.id).length > 0 ? <ul className="mb-4 space-y-2">
                {(timeOff ?? []).filter((period) => period.barber_id === barber.id).map((period) => <li key={period.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#f5f4ef] px-3 py-2 text-sm">
                  <span>{formatDate(period.date_from)} a {formatDate(period.date_to)}{period.reason ? ` · ${period.reason}` : ""}</span>
                  <form action={deleteTimeOff}><input type="hidden" name="timeOffId" value={period.id} /><SubmitButton pendingLabel="Quitando…" className="min-h-10 bg-white px-2 py-1 text-sm text-red-900 underline">Quitar</SubmitButton></form>
                </li>)}
              </ul> : <p className="mb-3 text-sm text-[#59645e]">No hay ausencias cargadas.</p>}
              <form action={addTimeOff} className="grid gap-2 sm:grid-cols-2">
                <input type="hidden" name="barberId" value={barber.id} />
                <label className={labelClass}>Desde<input type="date" name="dateFrom" required className={fieldClass} /></label>
                <label className={labelClass}>Hasta<input type="date" name="dateTo" required className={fieldClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Motivo (opcional)<input name="reason" maxLength={200} className={fieldClass} /></label>
                <SubmitButton pendingLabel="Guardando…">Registrar ausencia</SubmitButton>
              </form>
            </div>
          </div>
        </Card>)}
      </div>}
    </div>
  );
}
