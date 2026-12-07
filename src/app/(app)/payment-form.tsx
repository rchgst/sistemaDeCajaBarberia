"use client";

import { useActionState, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { formatMoney, roundMoney } from "@/lib/business";

type PaymentActionState = { error?: string; success?: string };

type Props = {
  action: (previousState: PaymentActionState, formData: FormData) => Promise<PaymentActionState>;
  children: ReactNode;
  servicePrices: Record<string, number>;
  appointmentServices: Record<string, string>;
};

export function PaymentForm({ action, children, servicePrices, appointmentServices }: Props) {
  const [state, formAction] = useActionState(action, {});
  const [total, setTotal] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
      setTotal(0);
    }
  }, [state.success]);
  function updateTotal(event: ChangeEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    let subtotal = 0;
    const formData = new FormData(form);
    const appointmentId = String(formData.get("appointmentId") ?? "");
    const appointmentServiceId = appointmentServices[appointmentId];
    if (appointmentServiceId) subtotal += servicePrices[appointmentServiceId] ?? 0;
    for (const checkbox of form.querySelectorAll<HTMLInputElement>('input[name="serviceIds"]:checked')) {
      subtotal += Number(checkbox.dataset.price ?? 0);
    }
    for (const input of form.querySelectorAll<HTMLInputElement>('input[name^="product_"]')) {
      subtotal += Number(input.value || 0) * Number(input.dataset.price ?? 0);
    }
    subtotal += Number(formData.get("tip") ?? 0) || 0;
    setTotal(roundMoney(subtotal));
  }
  return <form ref={formRef} action={formAction} onChange={updateTotal} className="space-y-5">
    {state.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{state.error}</p>}
    {state.success && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-900">{state.success}</p>}
    {children}
    <div aria-live="polite" className="rounded-xl bg-[#214e3d] p-4 text-white">
      <p className="text-sm text-green-100">Total estimado</p><p className="mt-1 text-2xl font-bold">{formatMoney(total)}</p>
      <p className="mt-1 text-xs text-green-100">El monto final se vuelve a calcular en la base al registrar el cobro.</p>
    </div>
  </form>;
}
