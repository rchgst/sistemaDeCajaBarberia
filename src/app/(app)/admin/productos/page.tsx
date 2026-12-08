import { deleteProduct, saveProduct } from "@/app/(app)/actions";
import { Card, EmptyState, Notice, PageTitle, fieldClass, labelClass, SubmitButton } from "@/app/(app)/page-ui";
import { formatMoney } from "@/lib/business";
import { requireUserRole } from "@/lib/access";

type SearchParams = Promise<{ error?: string; mensaje?: string }>;

export default async function ProductsAdminPage({ searchParams }: { searchParams: SearchParams }) {
  const { supabase } = await requireUserRole(["admin"]);
  const params = await searchParams;
  const { data: products, error } = await supabase.from("products").select("*").order("name");
  return (
    <div>
      <PageTitle title="Productos y stock" description="El stock se descuenta al cobrar y se restituye si el cobro se anula. Podés eliminar productos sin ventas; los que tengan historial deben desactivarse para conservarlo." />
      <Notice error={params.error} message={params.mensaje} />
      <Card className="mb-6">
        <h2 className="mb-4 text-xl font-bold">Agregar producto</h2>
        <form action={saveProduct} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className={labelClass}>Nombre<input name="name" required minLength={2} maxLength={120} className={fieldClass} /></label>
          <label className={labelClass}>Código (opcional)<input name="sku" maxLength={60} className={fieldClass} /></label>
          <label className={labelClass}>Precio<input name="price" type="number" min="0" step="0.01" required className={fieldClass} /></label>
          <label className={labelClass}>Stock inicial<input name="stock" type="number" min="0" step="1" required className={fieldClass} /></label>
          <label className={`${labelClass} sm:col-span-2 lg:col-span-1`}>Descripción (opcional)<input name="description" maxLength={500} className={fieldClass} /></label>
          <input type="hidden" name="active" value="true" />
          <SubmitButton>Agregar producto</SubmitButton>
        </form>
      </Card>
      {error ? <EmptyState>No pudimos cargar los productos.</EmptyState> : !products?.length ? <EmptyState>Todavía no hay productos. Agregá el primero cuando tengas el catálogo del negocio.</EmptyState> : <div className="space-y-3">
        {products.map((product) => <Card key={product.id}>
          <form action={saveProduct} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
            <input type="hidden" name="id" value={product.id} />
            <label className={labelClass}>Nombre<input name="name" defaultValue={product.name} required minLength={2} maxLength={120} className={fieldClass} /></label>
            <label className={labelClass}>Código<input name="sku" defaultValue={product.sku ?? ""} maxLength={60} className={fieldClass} /></label>
            <label className={labelClass}>Precio · {formatMoney(product.price)}<input name="price" type="number" min="0" step="0.01" defaultValue={product.price} required className={fieldClass} /></label>
            <label className={labelClass}>Stock<input name="stock" type="number" min="0" defaultValue={product.stock} required className={fieldClass} /></label>
            <label className={`${labelClass} sm:col-span-2`}>Descripción<input name="description" defaultValue={product.description ?? ""} maxLength={500} className={fieldClass} /></label>
            <label className={labelClass}>Estado<select name="active" defaultValue={product.active ? "true" : "false"} className={fieldClass}><option value="true">Activo</option><option value="false">Desactivado</option></select></label>
            <SubmitButton>Guardar producto</SubmitButton>
          </form>
          <form action={deleteProduct} className="mt-3">
            <input type="hidden" name="productId" value={product.id} />
            <SubmitButton pendingLabel="Eliminando…" confirmMessage={`¿Eliminar definitivamente el producto ${product.name}? Esta acción no se puede deshacer.`} className="bg-red-800 hover:bg-red-900">Eliminar producto</SubmitButton>
          </form>
        </Card>)}
      </div>}
    </div>
  );
}
