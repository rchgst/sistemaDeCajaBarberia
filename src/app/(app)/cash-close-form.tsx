"use client";

import { useState } from "react";
import { expectedCash, formatMoney } from "@/lib/business";
import { SubmitButton } from "./submit-button";

const fieldClass = "min-h-12 w-full rounded-lg border border-[#9aa49e] bg-white px-3 py-2 text-[#1c2320]";
const labelClass = "block space-y-2 text-sm font-semibold text-[#1c2320]";

type Props = {
  date: string;
  cashPayments: number;
  cashOutflows: number;
  action: (formData: FormData) => void | Promise<void>;
};

export function CashCloseForm({ date, cashPayments, cashOutflows, action }: Props) {
  const [openingFloat, setOpeningFloat] = useState(0);
  const [countedCash, setCountedCash] = useState(0);
  const expected = expectedCash(openingFloat, cashPayments, cashOutflows);
  const difference = Math.round((countedCash - expected + Number.EPSILON) * 100) / 100;
  const message = difference === 0 ? "La caja cuadra" : difference > 0 ? `Sobran ${formatMoney(difference)}` : `Faltan ${formatMoney(Math.abs(difference))}`;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="date" value={date} />
      <label className={labelClass}>Fondo inicial
        <input name="openingFloat" type="number" min="0" step="0.01" required value={openingFloat} onChange={(event) => setOpeningFloat(Number(event.target.value))} className={fieldClass} />
      </label>
      <div className="rounded-lg bg-[#f5f4ef] p-3 text-sm">
        <p>Fondo inicial: {formatMoney(openingFloat)}</p><p>+ Cobros en efectivo: {formatMoney(cashPayments)}</p><p>− Movimientos de salida: {formatMoney(cashOutflows)}</p>
        <p className="mt-2 border-t border-[#d9ddd9] pt-2 font-bold">Efectivo esperado: {formatMoney(expected)}</p>
      </div>
      <label className={labelClass}>Efectivo contado
        <input name="countedCash" type="number" min="0" step="0.01" required value={countedCash} onChange={(event) => setCountedCash(Number(event.target.value))} className={fieldClass} />
      </label>
      <p aria-live="polite" className={`rounded-lg p-3 font-bold ${difference === 0 ? "bg-green-50 text-green-900" : "bg-amber-50 text-amber-950"}`}>{message}</p>
      <label className={labelClass}>Notas (opcional)
        <textarea name="notes" maxLength={500} rows={2} className="w-full rounded-lg border border-[#9aa49e] bg-white px-3 py-2" />
      </label>
      <SubmitButton>Cerrar caja</SubmitButton>
    </form>
  );
}
