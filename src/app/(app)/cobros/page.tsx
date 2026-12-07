import { voidPayment } from "@/app/(app)/actions";
import { Card, EmptyState, Notice, PageTitle, SubmitButton } from "@/app/(app)/page-ui";
import { businessDayBounds, businessToday, calculateCommission, formatDateTime, formatMoney } from "@/lib/business";
import { requireUserRole } from "@/lib/access";

type SearchParams = Promise<{ error?: string; mensaje?: string }>;
const methodLabels: Record<string, string> = { cash: "Efectivo", transfer: "Transferencia", debit: "Débito", qr: "QR" };

export default async function PaymentsPage({ searchParams }: { searchParams: SearchParams }) {
  const { supabase, profile } = await requireUserRole(["barber", "admin"]);
  const params = await searchParams;
  const today = businessToday();
  const { startsAt, endsAt } = businessDayBounds(today);
  const [{ data: payments, error }, { data: barbers }] = await Promise.all([
    supabase.from("payments").select("*").gte("created_at", startsAt).lt("created_at", endsAt).order("created_at", { ascending: false }),
    supabase.from("barbers").select("id, display_name, commission_pct"),
  ]);
  const paymentRows = payments ?? [];
  const paymentIds = paymentRows.map((payment) => payment.id);
  const { data: items } = paymentIds.length
    ? await supabase.from("payment_items").select("*").in("payment_id", paymentIds)
    : { data: [] };
  const barberById = new Map((barbers ?? []).map((barber) => [barber.id, barber]));
  const itemsByPayment = new Map<string, NonNullable<typeof items>>();
  for (const item of items ?? []) itemsByPayment.set(item.payment_id, [...(itemsByPayment.get(item.payment_id) ?? []), item]);
  const activePayments = paymentRows.filter((payment) => !payment.voided_at);
  const methodTotals = Object.fromEntries(["cash", "transfer", "debit", "qr"].map((method) => [
    method, activePayments.filter((payment) => payment.method === method).reduce((sum, payment) => sum + Number(payment.total), 0),
  ]));
  const byBarber = new Map<string, { name: string; total: number; serviceSubtotal: number; commission: number }>();
  for (const payment of activePayments) {
    if (!payment.barber_id) continue;
    const barber = barberById.get(payment.barber_id);
    if (!barber) continue;
    const group = byBarber.get(barber.id) ?? { name: barber.display_name, total: 0, serviceSubtotal: 0, commission: 0 };
    const serviceSubtotal = (itemsByPayment.get(payment.id) ?? [])
      .filter((item) => item.service_id).reduce((sum, item) => sum + Number(item.price_snapshot) * Number(item.quantity), 0);
    group.total += Number(payment.total);
    group.serviceSubtotal += serviceSubtotal;
    group.commission += calculateCommission(serviceSubtotal, Number(payment.commission_pct_snapshot ?? barber.commission_pct));
    byBarber.set(barber.id, group);
  }
  const total = activePayments.reduce((sum, payment) => sum + Number(payment.total), 0);

  return (
    <div>
      <PageTitle title="Cobros de hoy" description={`${new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Buenos_Aires", dateStyle: "full" }).format(new Date())} · ${activePayments.length} cobros vigentes`} />
      <Notice error={params.error} message={params.mensaje} />
      {error ? <EmptyState>No pudimos cargar los cobros. Actualizá la página.</EmptyState> : <>
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Card><p className="text-sm text-[#59645e]">Total cobrado</p><p className="mt-1 text-2xl font-bold">{formatMoney(total)}</p></Card>
          {Object.entries(methodTotals).map(([method, amount]) => <Card key={method}><p className="text-sm text-[#59645e]">{methodLabels[method]}</p><p className="mt-1 text-xl font-bold">{formatMoney(amount)}</p></Card>)}
        </div>
        {byBarber.size > 0 && <Card className="mb-6">
          <h2 className="mb-3 text-lg font-bold">Totales por barbero</h2>
          <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm">
            <thead><tr className="border-b text-[#59645e]"><th className="py-2">Barbero</th><th>Ventas</th><th>Servicios</th><th>Comisión</th></tr></thead>
            <tbody>{[...byBarber.values()].map((row) => <tr key={row.name} className="border-b last:border-0"><td className="py-3 font-semibold">{row.name}</td><td>{formatMoney(row.total)}</td><td>{formatMoney(row.serviceSubtotal)}</td><td className="font-bold">{formatMoney(row.commission)}</td></tr>)}</tbody>
          </table></div>
        </Card>}
        <h2 className="mb-3 text-xl font-bold">Detalle</h2>
        {paymentRows.length === 0 ? <EmptyState>Hoy todavía no hay cobros registrados.</EmptyState> : <div className="space-y-3">
          {paymentRows.map((payment) => {
            const barber = payment.barber_id ? barberById.get(payment.barber_id) : null;
            const lineItems = itemsByPayment.get(payment.id) ?? [];
            return <Card key={payment.id} className={`space-y-3 ${payment.voided_at ? "opacity-70" : ""}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="font-bold">{formatMoney(payment.total)} · {methodLabels[payment.method] ?? payment.method}</p>
                  <p className="mt-1 text-sm text-[#59645e]">{formatDateTime(payment.created_at)} · {barber?.display_name ?? "Sin asignar"}</p>
                  {payment.tip > 0 && <p className="text-sm text-[#59645e]">Propina: {formatMoney(payment.tip)}</p>}
                </div>
                {payment.voided_at && <span className="rounded-full bg-red-100 px-3 py-1 text-sm font-bold text-red-900">Anulado: {payment.void_reason}</span>}
              </div>
              <ul className="list-inside list-disc text-sm text-[#59645e]">
                {lineItems.map((item) => <li key={item.id}>{item.name_snapshot} × {item.quantity} · {formatMoney(Number(item.price_snapshot) * Number(item.quantity))}</li>)}
              </ul>
              {profile.role === "admin" && !payment.voided_at && <form action={voidPayment} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <input type="hidden" name="paymentId" value={payment.id} />
                <label className="block flex-1 space-y-1 text-sm font-semibold">Motivo para anular
                  <input name="reason" required minLength={3} maxLength={300} className="min-h-11 w-full rounded-lg border border-[#9aa49e] px-3" />
                </label>
                <SubmitButton>Anular cobro</SubmitButton>
              </form>}
            </Card>;
          })}
        </div>}
      </>}
    </div>
  );
}
