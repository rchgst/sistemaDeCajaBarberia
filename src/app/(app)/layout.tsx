import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions";
import { getCurrentProfile } from "@/lib/auth";

const roleNames = { client: "Cliente", barber: "Barbero", admin: "Administración" } as const;
const navigation = {
  client: [{ href: "/cliente", label: "Inicio" }, { href: "/turnos", label: "Mis turnos" }, { href: "/turnos/nuevo", label: "Pedir turno" }],
  barber: [{ href: "/barbero", label: "Agenda" }, { href: "/cobros", label: "Cobros" }, { href: "/cobrar", label: "Registrar cobro" }],
  admin: [{ href: "/admin", label: "Panel" }, { href: "/caja", label: "Caja" }, { href: "/cobros", label: "Cobros" }, { href: "/cobrar", label: "Cobrar" }, { href: "/admin/barberos", label: "Barberos" }, { href: "/admin/servicios", label: "Servicios" }, { href: "/admin/productos", label: "Productos" }, { href: "/admin/estadisticas", label: "Estadísticas" }],
} as const;

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await getCurrentProfile();
  if (!session) redirect("/ingresar");
  if (!session.profile || !session.profile.active) redirect("/acceso-pendiente");

  const { profile } = session;
  return (
    <div className="min-h-screen">
      <header className="border-b border-[#d9ddd9] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link href="/inicio" className="font-bold tracking-tight text-[#214e3d]">Barbería</Link>
          <nav aria-label="Navegación principal" className="flex min-w-0 items-center gap-3">
            <span className="hidden shrink-0 text-sm text-[#59645e] sm:inline">{roleNames[profile.role]}</span>
            <div className="flex min-w-0 items-center gap-3 overflow-x-auto py-1 sm:gap-4">
              {navigation[profile.role].map((item) => (
                <Link key={item.href} href={item.href} className="shrink-0 text-sm font-semibold hover:underline">{item.label}</Link>
              ))}
            </div>
            <form action={signOut} className="shrink-0">
              <button className="min-h-11 rounded-lg border border-[#9aa49e] px-3 text-sm font-semibold hover:bg-[#f5f4ef]">Salir</button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
    </div>
  );
}
