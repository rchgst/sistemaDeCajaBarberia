import Link from "next/link";
import type { ReactNode } from "react";
import { SubmitButton } from "./submit-button";
export { SubmitButton };

const errors: Record<string, string> = {
  configuracion: "Falta configurar la conexión con Supabase.",
  "horario-seleccion": "Elegí un horario disponible.",
};
const messages: Record<string, string> = {
  solicitado: "Pedido de turno enviado. Queda pendiente de confirmación.",
  cancelado: "Turno cancelado.",
  actualizado: "Turno actualizado.",
  guardado: "Cambios guardados.",
  horario: "Horario agregado.",
  "horario-eliminado": "Horario eliminado.",
  ausencia: "Ausencia guardada.",
  "ausencia-eliminada": "Ausencia eliminada.",
  "barbero-retirado": "Barbero retirado del panel. La cuenta sigue activa como cliente y se conservaron sus turnos y cobros.",
  "cuenta-actualizada": "Estado de la cuenta cliente actualizado.",
  "cliente-eliminado": "La cuenta cliente se eliminó definitivamente.",
  movimiento: "Movimiento de caja registrado.",
  cerrada: "Caja cerrada.",
  reabierta: "Caja reabierta. El motivo quedó en el registro.",
  anulado: "Cobro anulado. Si incluía productos, el stock fue restituido.",
  "servicio-eliminado": "Servicio eliminado.",
  "producto-eliminado": "Producto eliminado.",
};

export function PageTitle({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-2 max-w-3xl text-[#59645e]">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Notice({ error, message }: { error?: string; message?: string }) {
  if (error) return <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{errors[error] ?? error}</p>;
  if (message) return <p role="status" className="mb-5 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">{messages[message] ?? message}</p>;
  return null;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-[#d9ddd9] bg-white p-5 shadow-sm sm:p-6 ${className}`}>{children}</section>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-[#f5f4ef] p-5 text-sm text-[#59645e]">{children}</p>;
}

export function ActionLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="inline-flex min-h-12 items-center justify-center rounded-lg bg-[#214e3d] px-4 py-3 text-center font-bold text-white hover:bg-[#193b2e]">{children}</Link>;
}

export const fieldClass = "min-h-12 w-full rounded-lg border border-[#9aa49e] bg-white px-3 py-2 text-[#1c2320]";
export const labelClass = "block space-y-2 text-sm font-semibold text-[#1c2320]";
