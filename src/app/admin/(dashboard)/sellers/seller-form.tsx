'use client';

import { useFormStatus } from 'react-dom';
import { createSeller, archiveSeller, markSellerBalancePaid, markCommissionPaid, updateSeller } from './actions';

function SubmitButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="min-h-9 rounded-xs border border-ink/25 px-3 text-xs font-semibold disabled:opacity-50">
      {pending ? pendingLabel : label}
    </button>
  );
}

export function NewSellerForm() {
  return (
    <form action={createSeller} className="mt-4 grid gap-3 rounded-sm border border-line bg-white-warm p-4 sm:grid-cols-[1fr_1fr_auto_auto_auto]">
      <input name="name" placeholder="Nombre" required className="min-h-9 rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      <input name="code" placeholder="Código (ej. ANA-VEGA)" required maxLength={32} className="min-h-9 rounded-xs border border-line-strong bg-white-warm px-2 text-sm uppercase" />
      <input name="commission_rate" placeholder="% comisión" required type="number" step="0.01" min="0.01" max="100" className="min-h-9 w-28 rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      <input name="customer_discount_percent" placeholder="% dcto cliente" type="number" step="1" min="0" max="100" className="min-h-9 w-28 rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      <SubmitButton label="Crear vendedor" pendingLabel="Creando…" />
    </form>
  );
}

export function ArchiveButton({ id, name }: { id: string; name: string }) {
  return (
    <form
      action={archiveSeller}
      onSubmit={(e) => { if (!confirm(`¿Archivar a ${name}? No se elimina, pero dejará de ser un código válido.`)) e.preventDefault(); }}
    >
      <input type="hidden" name="id" value={id} />
      <SubmitButton label="Archivar" pendingLabel="Archivando…" />
    </form>
  );
}

export function PayBalanceButton({ sellerId, name }: { sellerId: string; name: string }) {
  return (
    <form
      action={markSellerBalancePaid}
      onSubmit={(e) => { if (!confirm(`¿Liquidar TODAS las comisiones pendientes de ${name}?`)) e.preventDefault(); }}
    >
      <input type="hidden" name="seller_id" value={sellerId} />
      <input name="payment_note" placeholder="Nota de pago (opcional)" className="min-h-9 rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      <SubmitButton label="Liquidar saldo" pendingLabel="Liquidando…" />
    </form>
  );
}

export function PayCommissionButton({ commissionId }: { commissionId: string }) {
  return (
    <form action={markCommissionPaid} className="inline-flex gap-1">
      <input type="hidden" name="commission_id" value={commissionId} />
      <SubmitButton label="Marcar pagada" pendingLabel="…" />
    </form>
  );
}

export function EditSellerForm({ id, name, commissionRate, customerDiscountPercent }: { id: string; name: string; commissionRate: number; customerDiscountPercent: number | null }) {
  return (
    <form action={updateSeller} className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
      <input type="hidden" name="id" value={id} />
      <input name="name" defaultValue={name} required className="min-h-9 rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      <input name="commission_rate" defaultValue={commissionRate / 100} required type="number" step="0.01" min="0.01" max="100" className="min-h-9 w-28 rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      <input name="customer_discount_percent" defaultValue={customerDiscountPercent ?? ''} type="number" step="1" min="0" max="100" className="min-h-9 w-28 rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      <SubmitButton label="Guardar" pendingLabel="Guardando…" />
    </form>
  );
}
