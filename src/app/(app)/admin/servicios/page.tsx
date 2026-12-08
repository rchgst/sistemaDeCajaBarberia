import { deleteService, saveService } from "@/app/(app)/actions";
import { Card, EmptyState, Notice, PageTitle, fieldClass, labelClass, SubmitButton } from "@/app/(app)/page-ui";
import { formatMoney } from "@/lib/business";
import { requireUserRole } from "@/lib/access";

type SearchParams = Promise<{ error?: string; mensaje?: string }>;

export default async function ServicesAdminPage({ searchParams }: { searchParams: SearchParams }) {
  const { supabase } = await requireUserRole(["admin"]);
  const params = await searchParams;
  const { data: services, error } = await supabase.from("services").select("*").order("name");
  return (
    <div>
      <PageTitle title="Servicios y precios" description="Actualizá el catálogo. Los cobros guardan el nombre y el precio vigentes al momento de registrar el pago." />
      <Notice error={params.error} message={params.mensaje} />
      <Card className="mb-6">
        <h2 className="mb-4 text-xl font-bold">Agregar servicio</h2>
        <form action={saveService} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <label className={labelClass}>Nombre<input name="name" required minLength={2} maxLength={100} className={fieldClass} /></label>
          <label className={labelClass}>Precio<input name="price" type="number" min="0" step="0.01" required className={fieldClass} /></label>
          <label className={labelClass}>Duración (minutos)<input name="duration" type="number" min="5" max="480" step="1" required className={fieldClass} /></label>
          <input type="hidden" name="active" value="true" />
          <SubmitButton>Agregar servicio</SubmitButton>
        </form>
      </Card>
      {error ? <EmptyState>No pudimos cargar los servicios.</EmptyState> : !services?.length ? <EmptyState>No hay servicios cargados.</EmptyState> : <div className="space-y-3">
        {services.map((service) => <Card key={service.id}>
          <form action={saveService} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
            <input type="hidden" name="id" value={service.id} />
            <label className={labelClass}>Nombre<input name="name" defaultValue={service.name} required minLength={2} maxLength={100} className={fieldClass} /></label>
            <label className={labelClass}>Precio actual · {formatMoney(service.price)}<input name="price" type="number" min="0" step="0.01" defaultValue={service.price} required className={fieldClass} /></label>
            <label className={labelClass}>Duración (minutos)<input name="duration" type="number" min="5" max="480" defaultValue={service.duration_min} required className={fieldClass} /></label>
            <label className={labelClass}>Estado<select name="active" defaultValue={service.active ? "true" : "false"} className={fieldClass}><option value="true">Activo</option><option value="false">Desactivado</option></select></label>
            <SubmitButton>Guardar cambios</SubmitButton>
          </form>
          <form action={deleteService} className="mt-3">
            <input type="hidden" name="serviceId" value={service.id} />
            <SubmitButton pendingLabel="Eliminando…" confirmMessage={`¿Eliminar definitivamente el servicio ${service.name}? Esta acción no se puede deshacer.`} className="bg-red-800 hover:bg-red-900">Eliminar servicio</SubmitButton>
          </form>
        </Card>)}
      </div>}
    </div>
  );
}
