import { redirect } from "next/navigation";
import { getCurrentProfile, type UserRole } from "@/lib/auth";
import { ActionLink, Card, PageTitle } from "./page-ui";

const roleContent = {
  client: { heading: "Hola", description: "Pedí un turno o revisá las próximas visitas." },
  barber: { heading: "Agenda", description: "Consultá tus turnos y registrá los cobros de tus servicios." },
  admin: { heading: "Panel de administración", description: "Gestioná la operación diaria de la barbería." },
} as const;

const shortcuts: Record<UserRole, { href: string; label: string }[]> = {
  client: [{ href: "/turnos/nuevo", label: "Pedir un turno" }, { href: "/turnos", label: "Ver mis turnos" }],
  barber: [{ href: "/barbero", label: "Abrir agenda" }, { href: "/cobrar", label: "Registrar cobro" }, { href: "/cobros", label: "Ver cobros de hoy" }],
  admin: [
    { href: "/caja", label: "Caja y cierre" }, { href: "/cobrar", label: "Registrar cobro" },
    { href: "/cobros", label: "Cobros de hoy" }, { href: "/admin/barberos", label: "Barberos y horarios" },
    { href: "/admin/servicios", label: "Servicios y precios" }, { href: "/admin/productos", label: "Productos y stock" },
    { href: "/admin/estadisticas", label: "Estadísticas" },
  ],
};

export async function RoleDashboard({ role }: { role: UserRole }) {
  const session = await getCurrentProfile();
  if (!session) redirect("/ingresar");
  if (!session.profile || !session.profile.active) redirect("/acceso-pendiente");
  if (session.profile.role !== role) redirect("/inicio");

  const content = roleContent[role];
  return (
    <div>
      <PageTitle title={content.heading} description={`${session.profile.full_name} · ${content.description}`} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shortcuts[role].map((item) => (
          <Card key={item.href} className="flex min-h-32 flex-col justify-between gap-5">
            <h2 className="text-lg font-bold">{item.label}</h2>
            <ActionLink href={item.href}>Abrir</ActionLink>
          </Card>
        ))}
      </div>
    </div>
  );
}
