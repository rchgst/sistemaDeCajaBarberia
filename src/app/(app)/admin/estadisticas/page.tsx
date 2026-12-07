import { z } from "zod";
import { Card, EmptyState, PageTitle, fieldClass, labelClass } from "@/app/(app)/page-ui";
import { businessDayBounds, businessToday, formatDate, formatMoney } from "@/lib/business";
import { requireUserRole } from "@/lib/access";

type SearchParams = Promise<{ from?: string; to?: string }>;
function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
function mondayOf(date: string) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return shiftDate(date, -((weekday + 6) % 7));
}
function formatTable(title: string, rows: { label: string; value: number }[]) {
  return <Card><h2 className="mb-3 text-lg font-bold">{title}</h2>{rows.length === 0 ? <p className="text-sm text-[#59645e]">Sin datos para el período.</p> : <div className="space-y-2">
    {rows.map((row) => <div key={row.label} className="flex justify-between gap-3 border-b border-[#e5e8e5] py-2 text-sm last:border-0"><span>{row.label}</span><strong>{formatMoney(row.value)}</strong></div>)}
  </div>}</Card>;
}

export default async function StatisticsPage({ searchParams }: { searchParams: SearchParams }) {
  const { supabase } = await requireUserRole(["admin"]);
  const params = await searchParams;
  const today = businessToday();
  const fromResult = z.iso.date().safeParse(params.from);
  const toResult = z.iso.date().safeParse(params.to);
  const parsedFrom = fromResult.success ? fromResult.data : shiftDate(today, -29);
  const parsedTo = toResult.success ? toResult.data : today;
  const from = parsedFrom <= parsedTo ? parsedFrom : parsedTo;
  const to = parsedTo >= parsedFrom ? parsedTo : parsedFrom;
  const start = businessDayBounds(from).startsAt;
  const end = businessDayBounds(shiftDate(to, 1)).startsAt;
  const [{ data: payments, error: paymentError }, { data: appointments, error: appointmentError }, { data: closings }] = await Promise.all([
    supabase.from("payments").select("*").gte("created_at", start).lt("created_at", end),
    supabase.from("appointments").select("id, status, starts_at, barber_id, service_id").gte("starts_at", start).lt("starts_at", end),
    supabase.from("cash_closings").select("date, difference, reopened_at").gte("date", from).lte("date", to).order("date", { ascending: false }),
  ]);
  const paymentRows = payments ?? [];
  const ids = paymentRows.map((payment) => payment.id);
  const [{ data: items }, { data: barbers }, { data: services }] = await Promise.all([
    ids.length ? supabase.from("payment_items").select("*").in("payment_id", ids) : Promise.resolve({ data: [] }),
    supabase.from("barbers").select("id, display_name, commission_pct"),
    supabase.from("services").select("id, name"),
  ]);
  const barberById = new Map((barbers ?? []).map((barber) => [barber.id, barber]));
  const serviceById = new Map((services ?? []).map((service) => [service.id, service.name]));
  const activePayments = paymentRows.filter((payment) => !payment.voided_at);
  const revenueByDay = new Map<string, number>();
  const revenueByWeek = new Map<string, number>();
  const revenueByMonth = new Map<string, number>();
  const revenueByBarber = new Map<string, number>();
  const revenueByMethod = new Map<string, number>();
  const serviceRevenue = new Map<string, number>();
  let commissionTotal = 0;
  const itemsByPayment = new Map<string, NonNullable<typeof items>>();
  for (const item of items ?? []) itemsByPayment.set(item.payment_id, [...(itemsByPayment.get(item.payment_id) ?? []), item]);
  for (const payment of activePayments) {
    const day = businessToday(new Date(payment.created_at));
    revenueByDay.set(day, (revenueByDay.get(day) ?? 0) + Number(payment.total));
    const week = mondayOf(day);
    revenueByWeek.set(week, (revenueByWeek.get(week) ?? 0) + Number(payment.total));
    const month = day.slice(0, 7);
    revenueByMonth.set(month, (revenueByMonth.get(month) ?? 0) + Number(payment.total));
    revenueByMethod.set(payment.method, (revenueByMethod.get(payment.method) ?? 0) + Number(payment.total));
    if (payment.barber_id) revenueByBarber.set(payment.barber_id, (revenueByBarber.get(payment.barber_id) ?? 0) + Number(payment.total));
    let paymentServicesTotal = 0;
    for (const item of itemsByPayment.get(payment.id) ?? []) {
      const lineTotal = Number(item.price_snapshot) * Number(item.quantity);
      if (item.service_id) {
        serviceRevenue.set(item.service_id, (serviceRevenue.get(item.service_id) ?? 0) + lineTotal);
        paymentServicesTotal += lineTotal;
      }
    }
    commissionTotal += paymentServicesTotal * Number(payment.commission_pct_snapshot ?? 0) / 100;
  }
  const statusCounts = new Map<string, number>();
  for (const appointment of appointments ?? []) statusCounts.set(appointment.status, (statusCounts.get(appointment.status) ?? 0) + 1);
  const totalRevenue = activePayments.reduce((sum, payment) => sum + Number(payment.total), 0);
  const methodNames: Record<string, string> = { cash: "Efectivo", transfer: "Transferencia", debit: "Débito", qr: "QR" };
  const statusNames: Record<string, string> = { pending: "Pendientes", confirmed: "Confirmados", rejected: "Rechazados", cancelled: "Cancelados", completed: "Completados", no_show: "Ausentes" };
  const serviceRows = [...serviceRevenue].map(([id, value]) => ({ label: serviceById.get(id) ?? "Servicio inactivo", value })).sort((a, b) => b.value - a.value);
  const barberRows = [...revenueByBarber].map(([id, value]) => ({ label: barberById.get(id)?.display_name ?? "Barbero inactivo", value })).sort((a, b) => b.value - a.value);
  const methodRows = [...revenueByMethod].map(([id, value]) => ({ label: methodNames[id] ?? id, value })).sort((a, b) => b.value - a.value);
  const dayRows = [...revenueByDay].sort(([a], [b]) => a.localeCompare(b)).map(([label, value]) => ({ label: formatDate(label), value }));
  const weekRows = [...revenueByWeek].sort(([a], [b]) => a.localeCompare(b)).map(([label, value]) => ({ label: `Semana del ${formatDate(label)}`, value }));
  const monthRows = [...revenueByMonth].sort(([a], [b]) => a.localeCompare(b)).map(([label, value]) => ({ label: `${label.slice(5, 7)}/${label.slice(0, 4)}`, value }));

  return (
    <div>
      <PageTitle title="Estadísticas" description="Ingresos basados en cobros vigentes; las anulaciones no se cuentan. Las comisiones se calculan sobre servicios, sin propinas ni productos." />
      <Card className="mb-5"><form method="get" className="grid gap-3 sm:grid-cols-3 sm:items-end">
        <label className={labelClass}>Desde<input type="date" name="from" defaultValue={from} className={fieldClass} /></label>
        <label className={labelClass}>Hasta<input type="date" name="to" defaultValue={to} className={fieldClass} /></label>
        <button className="min-h-12 rounded-lg bg-[#214e3d] px-4 font-bold text-white">Aplicar período</button>
      </form></Card>
      {paymentError || appointmentError ? <EmptyState>No pudimos cargar las estadísticas.</EmptyState> : <>
        <p className="mb-4 text-sm text-[#59645e]">Período: {formatDate(from)} a {formatDate(to)}</p>
        <div className="mb-5 grid gap-3 sm:grid-cols-3">
          <Card><p className="text-sm text-[#59645e]">Ingresos netos</p><p className="mt-1 text-2xl font-bold">{formatMoney(totalRevenue)}</p></Card>
          <Card><p className="text-sm text-[#59645e]">Comisiones estimadas</p><p className="mt-1 text-2xl font-bold">{formatMoney(commissionTotal)}</p></Card>
          <Card><p className="text-sm text-[#59645e]">Turnos del período</p><p className="mt-1 text-2xl font-bold">{appointments?.length ?? 0}</p></Card>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {formatTable("Ingresos por día", dayRows)}
          {formatTable("Ingresos por semana", weekRows)}
          {formatTable("Ingresos por mes", monthRows)}
          {formatTable("Ingresos por barbero", barberRows)}
          {formatTable("Ingresos por servicio", serviceRows)}
          {formatTable("Ingresos por forma de pago", methodRows)}
        </div>
        <Card className="mt-5">
          <h2 className="mb-3 text-lg font-bold">Turnos por estado</h2>
          <div className="grid gap-2 sm:grid-cols-3">{["completed", "cancelled", "no_show", "pending", "confirmed", "rejected"].map((status) => <p key={status} className="rounded-lg bg-[#f5f4ef] p-3">{statusNames[status]}: <strong>{statusCounts.get(status) ?? 0}</strong></p>)}</div>
        </Card>
        <Card className="mt-5">
          <h2 className="mb-3 text-lg font-bold">Cierres de caja y diferencias</h2>
          {!closings?.length ? <EmptyState>No hay cierres en este período.</EmptyState> : <div className="space-y-2">{closings.map((closing, index) => <div key={`${closing.date}-${index}`} className="flex justify-between gap-3 border-b border-[#e5e8e5] py-2 text-sm">
            <span>{formatDate(closing.date)}{closing.reopened_at ? " · Reabierto" : ""}</span><strong>{formatMoney(closing.difference)}</strong>
          </div>)}</div>}
        </Card>
      </>}
    </div>
  );
}
