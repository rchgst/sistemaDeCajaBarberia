import { AuthForm } from "../auth-form";

export default function SignUpPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-8">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#214e3d]">Barbería</p>
        <h1 className="mt-3 text-3xl font-bold">Crear cuenta</h1>
        <p className="mt-2 text-[#59645e]">Registrate para gestionar tus turnos.</p>
      </div>
      <section className="rounded-2xl bg-white p-6 shadow-sm sm:p-8"><AuthForm mode="sign-up" /></section>
    </main>
  );
}
