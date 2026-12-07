import { AuthForm } from "../auth-form";

export default function SignInPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-8">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#214e3d]">Barbería</p>
        <h1 className="mt-3 text-3xl font-bold">Iniciar sesión</h1>
        <p className="mt-2 text-[#59645e]">Ingresá a tu cuenta para continuar.</p>
      </div>
      <section className="rounded-2xl bg-white p-6 shadow-sm sm:p-8"><AuthForm mode="sign-in" /></section>
    </main>
  );
}
