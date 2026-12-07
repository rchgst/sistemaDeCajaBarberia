import { closeCashDay, createCashMovement, reopenCashDay } from "@/app/(app)/actions";
import { CashCloseForm } from "@/app/(app)/cash-close-form";
import { Card, EmptyState, Notice, PageTitle, fieldClass, labelClass, SubmitButton } from "@/app/(app)/page-ui";
import { businessDayBounds, businessToday, formatDate, formatDateTime, formatMoney } from "@/lib/business";
import { requireUserRole } from "@/lib/access";

type SearchParams = Promise<{ error?: string; mensaje?: string }>;
const movementLabels: Record<string, string> = { expense: "Gasto", withdrawal: "Retiro", advance: "Adelanto" };

export default async function CashPage({ searchParams }: { searchParams: SearchParams }) {
  const { supabase } = await requireUserRole(["admin"]);
  const params = await searchParams;
  const today = businessToday();
  const { startsAt, endsAt } = businessDayBounds(today);
  const [{ data: payments, error: paymentError }, { data: movements, error: movementError }, { data: closings }, { data: barbers }] = await Promise.all([
    supabase.from("payments").select("total").eq("method", "cash").is("voided_at", null).gte("created_at", startsAt).lt("created_at", endsAt),
    supabase.from("cash_movements").select("*").gte("created_at", startsAt).lt("created_at", endsAt).order("created_at", { ascending: false }),
    supabase.from("cash_closings").select("*").order("date", { ascending: false }).limit(30),
    supabase.from("barbers").select("id, display_name").eq("active", true).order("display_name"),
  ]);
  const cashPayments = (payments ?? []).reduce((sum, payment) => sum + Number(payment.total), 0);
  const cashOutflows = (movements ?? []).reduce((sum, movement) => sum + Number(movement.amount), 0);
  const activeClosing = (closings ?? []).find((closing) => closing.date === today && !closing.reopened_at);
  const barberById = new Map((barbers ?? []).map((barber) => [barber.id, barber.display_name]));
  const loadError = paymentError || movementError;

  return (
    <div>
      <PageTitle title="Caja" description={`Movimientos y cierre del ${formatDate(today)}.`} />
      <Notice error={params.error} message={params.mensaje} />
      {loadError ? <EmptyState>No pudimos cargar los datos de caja. Actualizá la página.</EmptyState> : <>
        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          <Card><p className="text-sm text-[#59645e]">Cobros en efectivo</p><p className="mt-1 text-2xl font-bold">{formatMoney(cashPayments)}</p></Card>
          <Card><p className="text-sm text-[#59645e]">Salidas de caja</p><p className="mt-1 text-2xl font-bold">{formatMoney(cashOutflows)}</p></Card>
          <Card><p className="text-sm text-[#59645e]">Movimientos de hoy</p><p className="mt-1 text-2xl font-bold">{movements?.length ?? 0}</p></Card>
        </div>

        {activeClosing ? <Card className="mb-6 border-green-300">
          <h2 className="text-xl font-bold">Caja cerrada</h2>
          <p className="mt-2">Efectivo esperado: <strong>{formatMoney(activeClosing.expected_cash)}</strong> · Contado: <strong>{formatMoney(activeClosing.counted_cash)}</strong></p>
          <p className={`mt-2 font-bold ${Number(activeClosing.difference) === 0 ? "text-green-800" : "text-amber-900"}`}>
            {Number(activeClosing.difference) === 0 ? "La caja cuadra" : Number(activeClosing.difference) > 0 ? `Sobran ${formatMoney(activeClosing.difference)}` : `Faltan ${formatMoney(Math.abs(Number(activeClosing.difference)))}`}
          </p>
          <form action={reopenCashDay} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
            <input type="hidden" name="date" value={today} />
            <label className={`${labelClass} flex-1`}>Motivo para reabrir
              <input name="reason" required minLength={3} maxLength={300} className={fieldClass} />
            </label>
            <SubmitButton pendingLabel="Reabriendo…" className="border border-red-800 bg-white text-red-900 hover:bg-red-50">Reabrir caja</SubmitButton>
          </form>
        </Card> : <div className="mb-6 grid gap-5 lg:grid-cols-2">
          <Card>
            <h2 className="mb-4 text-xl font-bold">Registrar movimiento</h2>
            <form action={createCashMovement} className="space-y-4">
              <label className={labelClass}>Tipo
                <select name="type" required className={fieldClass}><option value="expense">Gasto</option><option value="withdrawal">Retiro</option><option value="advance">Adelanto</option></select>
              </label>
              <label className={labelClass}>Monto
                <input name="amount" type="number" min="0.01" step="0.01" required className={fieldClass} />
              </label>
              <label className={labelClass}>Descripción
                <input name="description" required minLength={2} maxLength={300} className={fieldClass} />
              </label>
              <label className={labelClass}>Barbero (para adelantos, opcional)
                <select name="barberId" defaultValue="" className={fieldClass}><option value="">Sin asignar</option>{(barbers ?? []).map((barber) => <option key={barber.id} value={barber.id}>{barber.display_name}</option>)}</select>
              </label>
              <SubmitButton>Registrar movimiento</SubmitButton>
            </form>
          </Card>
          <Card>
            <h2 className="mb-2 text-xl font-bold">Cierre de caja</h2>
            <p className="mb-4 text-sm text-[#59645e]">El efectivo esperado se calcula con el fondo inicial, cobros en efectivo y todos los movimientos de salida.</p>
            <CashCloseForm date={today} cashPayments={cashPayments} cashOutflows={cashOutflows} action={closeCashDay} />
          </Card>
        </div>}

        <Card className="mb-6">
          <h2 className="mb-3 text-xl font-bold">Movimientos de hoy</h2>
          {!movements?.length ? <EmptyState>No hay movimientos registrados hoy.</EmptyState> : <div className="divide-y divide-[#e5e8e5]">
            {movements.map((movement) => <div key={movement.id} className="flex flex-wrap justify-between gap-2 py-3">
              <div><p className="font-semibold">{movementLabels[movement.type] ?? movement.type} · {movement.description}</p><p className="text-sm text-[#59645e]">{formatDateTime(movement.created_at)}{movement.barber_id ? ` · ${barberById.get(movement.barber_id) ?? "Barbero inactivo"}` : ""}</p></div>
              <strong>{formatMoney(movement.amount)}</strong>
            </div>)}
          </div>}
        </Card>

        <Card>
          <h2 className="mb-3 text-xl font-bold">Historial de cierres</h2>
          {!closings?.length ? <EmptyState>Todavía no hay cierres registrados.</EmptyState> : <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm">
            <thead><tr className="border-b text-[#59645e]"><th className="py-2">Día</th><th>Esperado</th><th>Contado</th><th>Diferencia</th><th>Estado</th><th>Nota / auditoría</th></tr></thead>
            <tbody>{closings.map((closing) => <tr key={closing.id} className="border-b last:border-0">
              <td className="py-3">{formatDate(closing.date)}</td><td>{formatMoney(closing.expected_cash)}</td><td>{formatMoney(closing.counted_cash)}</td>
              <td className="font-semibold">{formatMoney(closing.difference)}</td><td>{closing.reopened_at ? "Reabierto" : "Cerrado"}</td>
              <td>{closing.reopen_reason ?? closing.notes ?? "—"}</td>
            </tr>)}</tbody>
          </table></div>}
        </Card>
      </>}
    </div>
  );
}
