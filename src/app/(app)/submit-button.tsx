"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

export function SubmitButton({ children, pendingLabel = "Guardando…", className = "" }: { children: ReactNode; pendingLabel?: string; className?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={`min-h-12 rounded-lg bg-[#214e3d] px-4 py-3 font-bold text-white hover:bg-[#193b2e] disabled:cursor-wait disabled:opacity-60 ${className}`}>
    {pending ? pendingLabel : children}
  </button>;
}
