import Link from "next/link";
import { signOut } from "@/app/actions";

export default function PendingAccessPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
      <section className="rounded-2xl bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold">Cuenta pendiente de habilitación</h1>
        <p className="mt-3 text-[#59645e]">Tu cuenta todavía no está activa. Contactá a la administración de la barbería.</p>
        <div className="mt-6 flex items-center justify-between">
          <Link className="font-bold text-[#214e3d] underline" href="/ingresar">Volver</Link>
          <form action={signOut}><button className="min-h-11 rounded-lg border border-[#9aa49e] px-4 font-semibold">Cerrar sesión</button></form>
        </div>
      </section>
    </main>
  );
}
