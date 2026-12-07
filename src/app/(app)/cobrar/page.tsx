import { recordPayment } from "@/app/(app)/actions";
import { Card, EmptyState, Notice, PageTitle, fieldClass, labelClass, SubmitButton } from "@/app/(app)/page-ui";
import { PaymentForm } from "@/app/(app)/payment-form";
import { businessDayBounds, businessToday, formatDateTime, formatMoney } from "@/lib/business";
import { requireUserRole } from "@/lib/access";

type SearchParams = Promise<{ appointmentId?: string; error?: string; mensaje?: string }>;

export default async function CheckoutPage({ searchParams }: { searchParams: SearchParams }) {
  const { supabase, profile } = await requireUserRole(["barber", "admin"]);
  const params = await searchParams;
  const today = businessToday();
  const { startsAt, endsAt } = businessDayBounds(today);
  const [appointmentResult, serviceResult, productResult, barberResult] = await Promise.all([
    supabase.from("appointments").select("id, client_id, barber_id, service_id, starts_at, status")
      .eq("status", "confirmed").gte("starts_at", startsAt).lt("starts_at", endsAt).lte("starts_at", new Date().toISOString()).order("starts_at"),
    supabase.from("services").select("id, name, price, duration_min").eq("active", true).order("name"),
    supabase.from("products").select("id, name, price, stock").eq("active", true).gt("stock", 0).order("name"),
    profile.role === "admin" ? supabase.from("barbers").select("id, display_name").eq("active", true).order("display_name") : Promise.resolve({ data: [], error: null }),
  ]);
  const appointments = appointmentResult.data ?? [];
  const services = serviceResult.data ?? [];
  const products = productResult.data ?? [];
  const loadError = appointmentResult.error || serviceResult.error || productResult.error || barberResult.error;
  const clientIds = [...new Set(appointments.map((appointment) => appointment.client_id))];
  const serviceIds = [...new Set(appointments.map((appointment) => appointment.service_id))];
  const [clientResult, appointmentServiceResult] = await Promise.all([
    clientIds.length ? supabase.from("profiles").select("id, full_name").in("id", clientIds) : Promise.resolve({ data: [], error: null }),
    serviceIds.length ? supabase.from("services").select("id, name, price").in("id", serviceIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const clients = clientResult.data ?? [];
  const appointmentServices = appointmentServiceResult.data ?? [];
  const queryError = loadError || clientResult.error || appointmentServiceResult.error;
  const clientById = new Map(clients.map((client) => [client.id, client.full_name]));
  const serviceById = new Map((appointmentServices ?? []).map((service) => [service.id, service.name]));
  const servicePrices = Object.fromEntries([...(services ?? []), ...(appointmentServices ?? [])].map((service) => [service.id, Number(service.price)]));
  const appointmentServiceMap = Object.fromEntries(appointments.map((appointment) => [appointment.id, appointment.service_id]));

  if (queryError) return <div>
    <PageTitle title="Registrar cobro" description="Cargá los servicios y productos, elegí la forma de pago y registrá el cobro." />
    <Notice error="No pudimos cargar los servicios, productos o turnos. Actualizá la página." />
    <EmptyState>No se habilitó el formulario para evitar cargar un cobro incompleto.</EmptyState>
  </div>;

  return (
    <div>
      <PageTitle title="Registrar cobro" description="Cargá los servicios y productos, elegí la forma de pago y registrá el cobro." />
      <Notice error={params.error} message={params.mensaje} />
      <PaymentForm action={recordPayment} servicePrices={servicePrices} appointmentServices={appointmentServiceMap}>
        <Card>
          <h2 className="text-lg font-bold">Turno confirmado (opcional)</h2>
          <p className="mb-3 mt-1 text-sm text-[#59645e]">Al elegir un turno, su servicio se agrega al cobro y el turno pasa a completado.</p>
          <label className={labelClass}>
            Turno
            <select name="appointmentId" defaultValue={params.appointmentId ?? ""} className={fieldClass}>
              <option value="">Cobro sin turno</option>
              {(appointments ?? []).map((appointment) => (
                <option key={appointment.id} value={appointment.id}>
                  {formatDateTime(appointment.starts_at)} · {clientById.get(appointment.client_id) ?? "Cliente"} · {serviceById.get(appointment.service_id) ?? "Servicio"}
                </option>
              ))}
            </select>
          </label>
        </Card>

        {profile.role === "admin" && <Card>
          <h2 className="mb-3 text-lg font-bold">Barbero</h2>
          <label className={labelClass}>Asignar cobro sin turno a
            <select name="barberId" className={fieldClass} defaultValue="">
              <option value="">Sin asignar</option>
              {(barberResult.data ?? []).map((barber) => <option key={barber.id} value={barber.id}>{barber.display_name}</option>)}
            </select>
          </label>
        </Card>}

        <Card>
          <h2 className="mb-3 text-lg font-bold">Servicios adicionales</h2>
          <p className="mb-4 text-sm text-[#59645e]">Si el cobro ya tiene un turno, su servicio se agrega automáticamente. No lo vuelvas a marcar.</p>
          {services?.length ? <div className="grid gap-3 sm:grid-cols-2">
            {services.map((service) => <label key={service.id} className="flex min-h-14 items-center gap-3 rounded-lg border border-[#d9ddd9] p-3">
              <input type="checkbox" name="serviceIds" value={service.id} data-price={service.price} className="size-5 accent-[#214e3d]" />
              <span className="flex-1 font-semibold">{service.name}<small className="block font-normal text-[#59645e]">{service.duration_min} min</small></span>
              <span className="font-bold">{formatMoney(service.price)}</span>
            </label>)}
          </div> : <EmptyState>No hay servicios activos. Podés darlos de alta en administración.</EmptyState>}
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-bold">Productos</h2>
          {products?.length ? <div className="space-y-3">
            {products.map((product) => <label key={product.id} className="flex items-center gap-3 rounded-lg border border-[#d9ddd9] p-3">
              <span className="flex-1 font-semibold">{product.name}<small className="block font-normal text-[#59645e]">Stock: {product.stock} · {formatMoney(product.price)}</small></span>
              <span className="text-sm font-semibold">Cantidad</span>
              <input aria-label={`Cantidad de ${product.name}`} name={`product_${product.id}`} type="number" min="0" max={product.stock} defaultValue="0" data-price={product.price} className="min-h-11 w-20 rounded-lg border border-[#9aa49e] px-2" />
            </label>)}
          </div> : <EmptyState>No hay productos con stock. Podés cargarlos desde Productos.</EmptyState>}
        </Card>

        <Card>
          <h2 className="mb-4 text-lg font-bold">Pago</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>Forma de pago
              <select name="method" required className={fieldClass} defaultValue="cash">
                <option value="cash">Efectivo</option><option value="transfer">Transferencia</option>
                <option value="debit">Débito</option><option value="qr">QR</option>
              </select>
            </label>
            <label className={labelClass}>Propina
              <input name="tip" type="number" min="0" step="0.01" defaultValue="0" className={fieldClass} />
            </label>
          </div>
          <p className="my-4 text-sm text-[#59645e]">El total se calcula con los precios vigentes y queda guardado en el historial del cobro.</p>
          <SubmitButton>Registrar cobro</SubmitButton>
        </Card>
      </PaymentForm>
    </div>
  );
}
