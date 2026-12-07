"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signIn, signUp, type AuthState } from "@/app/actions";

const initialState: AuthState = {};

type Props = { mode: "sign-in" | "sign-up" };

export function AuthForm({ mode }: Props) {
  const action = mode === "sign-in" ? signIn : signUp;
  const [state, formAction, pending] = useActionState(action, initialState);
  const isSignUp = mode === "sign-up";

  return (
    <form action={formAction} className="space-y-5">
      {isSignUp && <>
        <label className="block space-y-2 text-sm font-semibold">
          Nombre y apellido
          <input name="fullName" autoComplete="name" required minLength={2} maxLength={100} className="field" />
        </label>
        <label className="block space-y-2 text-sm font-semibold">
          Teléfono (opcional)
          <input name="phone" type="tel" autoComplete="tel" maxLength={30} className="field" />
        </label>
      </>}
      <label className="block space-y-2 text-sm font-semibold">
        Email
        <input name="email" type="email" autoComplete="email" required className="field" />
      </label>
      <label className="block space-y-2 text-sm font-semibold">
        Contraseña
        <input name="password" type="password" autoComplete={isSignUp ? "new-password" : "current-password"} required minLength={isSignUp ? 8 : undefined} className="field" />
        {isSignUp && <span className="block font-normal text-[#59645e]">Usá al menos 8 caracteres.</span>}
      </label>
      {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error}</p>}
      {state.success && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-900">{state.success}</p>}
      <button disabled={pending} className="min-h-12 w-full rounded-lg bg-[#214e3d] px-4 py-3 font-bold text-white hover:bg-[#193b2e] disabled:cursor-wait disabled:opacity-60">
        {pending ? "Un momento…" : isSignUp ? "Crear cuenta" : "Iniciar sesión"}
      </button>
      <p className="text-center text-sm text-[#59645e]">
        {isSignUp ? "¿Ya tenés cuenta? " : "¿Todavía no tenés cuenta? "}
        <Link className="font-bold text-[#214e3d] underline underline-offset-2" href={isSignUp ? "/ingresar" : "/registro"}>
          {isSignUp ? "Iniciá sesión" : "Registrate"}
        </Link>
      </p>
    </form>
  );
}
