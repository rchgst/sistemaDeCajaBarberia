"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

export function SubmitButton({ children, pendingLabel = "Guardando…", className = "", confirmMessage }: { children: ReactNode; pendingLabel?: string; className?: string; confirmMessage?: string }) {
  const { pending } = useFormStatus();
  const classes = new Set(className.split(/\s+/).filter(Boolean));
  const backgroundClass = [...classes].find((className) => className.startsWith("bg-"));
  const textClass = [...classes].find((className) => className.startsWith("text-") && !/^text-(xs|sm|base|lg|[0-9]+xl)(\/|$)/.test(className));
  const hoverBackgroundClass = [...classes].find((className) => className.startsWith("hover:bg-"));
  return <button type="submit" disabled={pending} onClick={(event) => {
    if (confirmMessage && !window.confirm(confirmMessage)) event.preventDefault();
  }} className={`min-h-12 rounded-lg px-4 py-3 font-bold disabled:cursor-wait disabled:opacity-60 ${backgroundClass ? "" : "bg-[#214e3d]"} ${textClass ? "" : "text-white"} ${hoverBackgroundClass ? "" : "hover:bg-[#193b2e]"} ${className}`}>
    {pending ? pendingLabel : children}
  </button>;
}
