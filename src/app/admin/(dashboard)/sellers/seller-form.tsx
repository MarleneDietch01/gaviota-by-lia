'use client';

import { useFormStatus } from 'react-dom';
import { createSeller, archiveSeller, markSellerBalancePaid, markCommissionPaid, reactivateSeller, resolveCommissionReview, updateSeller } from './actions';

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
    <form action={createSeller} className="mt-4 grid gap-3 rounded-sm border border-line bg-white-warm p-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_9rem_9rem_auto] xl:items-end">
      <label className="grid gap-1 text-xs font-semibold">
        Nombre
        <input name="name" required className="font-normal min-h-9 rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      </label>
      <label className="grid gap-1 text-xs font-semibold">
        Código
        <input name="code" placeholder="ANA-VEGA" required maxLength={32} className="font-normal min-h-9 rounded-xs border border-line-strong bg-white-warm px-2 text-sm uppercase" />
      </label>
      <label className="grid gap-1 text-xs font-semibold">
        Comisión (%)
        <input name="commission_rate" required type="number" step="0.01" min="0.01" max="100" className="font-normal min-h-9 w-full rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      </label>
      <label className="grid gap-1 text-xs font-semibold">
        Descuento cliente (%)
        <input name="customer_discount_percent" type="number" step="1" min="1" max="50" className="font-normal min-h-9 w-full rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      </label>
      <SubmitButton label="Crear vendedor" pendingLabel="Creando…" />
      <label className="grid gap-1 text-xs font-semibold sm:col-span-full">
        Notas internas (opcional)
        <textarea name="notes" rows={2} className="font-normal rounded-xs border border-line-strong bg-white-warm px-2 py-2 text-sm" />
      </label>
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

export function ReactivateButton({ id, name }: { id: string; name: string }) {
  return (
    <form
      action={reactivateSeller}
      onSubmit={(e) => { if (!confirm(`¿Reactivar a ${name}? Su código volverá a ser válido.`)) e.preventDefault(); }}
    >
      <input type="hidden" name="id" value={id} />
      <SubmitButton label="Reactivar" pendingLabel="Reactivando…" />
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

export function ReviewCommissionButtons({ commissionId }: { commissionId: string }) {
  return (
    <div className="flex gap-1">
      <form action={resolveCommissionReview}>
        <input type="hidden" name="commission_id" value={commissionId} />
        <input type="hidden" name="decision" value="keep" />
        <SubmitButton label="Mantener" pendingLabel="…" />
      </form>
      <form
        action={resolveCommissionReview}
        onSubmit={(e) => { if (!confirm('¿Revertir esta comisión? No se puede deshacer desde el panel.')) e.preventDefault(); }}
      >
        <input type="hidden" name="commission_id" value={commissionId} />
        <input type="hidden" name="decision" value="reverse" />
        <SubmitButton label="Revertir" pendingLabel="…" />
      </form>
    </div>
  );
}

export function EditSellerForm({ id, name, commissionRate, customerDiscountPercent, notes }: { id: string; name: string; commissionRate: number; customerDiscountPercent: number | null; notes: string | null }) {
  return (
    <form action={updateSeller} className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_9rem_9rem_auto] xl:items-end">
      <input type="hidden" name="id" value={id} />
      <label className="grid gap-1 text-xs font-semibold">
        Nombre
        <input name="name" defaultValue={name} required className="font-normal min-h-9 rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      </label>
      <label className="grid gap-1 text-xs font-semibold">
        Comisión (%)
        <input name="commission_rate" defaultValue={commissionRate / 100} required type="number" step="0.01" min="0.01" max="100" className="font-normal min-h-9 w-full rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      </label>
      <label className="grid gap-1 text-xs font-semibold">
        Descuento cliente (%)
        <input name="customer_discount_percent" defaultValue={customerDiscountPercent ?? ''} type="number" step="1" min="1" max="50" className="font-normal min-h-9 w-full rounded-xs border border-line-strong bg-white-warm px-2 text-sm" />
      </label>
      <SubmitButton label="Guardar" pendingLabel="Guardando…" />
      <label className="grid gap-1 text-xs font-semibold sm:col-span-full">
        Notas internas (opcional)
        <textarea name="notes" rows={2} defaultValue={notes ?? ''} className="font-normal rounded-xs border border-line-strong bg-white-warm px-2 py-2 text-sm" />
      </label>
    </form>
  );
}
