"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

export function SubmitButton({ children, pendingLabel = "Guardando…", className = "", confirmMessage }: { children: ReactNode; pendingLabel?: string; className?: string; confirmMessage?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} onClick={(event) => {
    if (confirmMessage && !window.confirm(confirmMessage)) event.preventDefault();
  }} className={`min-h-12 rounded-lg bg-[#214e3d] px-4 py-3 font-bold text-white hover:bg-[#193b2e] disabled:cursor-wait disabled:opacity-60 ${className}`}>
    {pending ? pendingLabel : children}
  </button>;
}
