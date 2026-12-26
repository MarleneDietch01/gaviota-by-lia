import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatMoney, type Cents } from '@/lib/commerce/money';
import { paidThenReversed, pendingBalance } from '../commission-math';
import { ArchiveButton, EditSellerForm, PayBalanceButton, PayCommissionButton, ReactivateButton, ReviewCommissionButtons } from '../seller-form';

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  paid: 'Pagada',
  reversed: 'Revertida',
  needs_review: 'Revisar',
};

export default async function SellerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const db = await createServerSupabaseClient();

  const { data: seller } = await (db.from('sellers' as never) as any)
    .select('id, full_name, code, commission_rate, customer_discount_percent, status, notes, created_at')
    .eq('id', id)
    .maybeSingle();

  if (!seller) notFound();

  const { data: commissions } = await (db.from('seller_commissions' as never) as any)
    .select('id, order_id, commission_rate, base_amount, commission_amount, status, review_reason, paid_at, payment_note, created_at')
    .eq('seller_id', id)
    .order('created_at', { ascending: false });

  const balance = pendingBalance(commissions ?? []);
  const paidOnRefunded = paidThenReversed(commissions ?? []);

  return (
    <div>
      <Link href="/admin/sellers" className="text-sm underline">← Vendedores</Link>
      <h1 className="mt-2 font-display text-2xl">{seller.full_name}</h1>
      <p className="mt-1 text-sm text-body">Código: <span className="font-mono">{seller.code}</span> · Estado: {seller.status === 'active' ? 'Activo' : 'Archivado'}</p>

      <section className="mt-6 rounded-sm border border-line bg-white-warm p-4">
        <h2 className="font-semibold">Editar vendedor</h2>
        <EditSellerForm id={seller.id} name={seller.full_name} commissionRate={seller.commission_rate} customerDiscountPercent={seller.customer_discount_percent} notes={seller.notes} />
        <div className="mt-3">
          {seller.status === 'active'
            ? <ArchiveButton id={seller.id} name={seller.full_name} />
            : <ReactivateButton id={seller.id} name={seller.full_name} />}
        </div>
      </section>

      <section className="mt-6">
        <h2 className="font-semibold">Saldo pendiente: {formatMoney(balance, 'USD', 'es-US')}</h2>
        {balance > 0 && (
          <div className="mt-2">
            <PayBalanceButton sellerId={seller.id} name={seller.full_name} />
          </div>
        )}
        {paidOnRefunded > 0 && (
          <p className="mt-2 text-sm text-danger">
            Ya pagado sobre pedidos reembolsados: {formatMoney(paidOnRefunded, 'USD', 'es-US')}. No se descuenta del saldo automáticamente.
          </p>
        )}
      </section>

      <section className="mt-6">
        <h2 className="font-semibold">Comisiones</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs font-semibold uppercase text-body">
                <th className="pb-2 pr-4">Pedido</th>
                <th className="pb-2 pr-4">Subtotal</th>
                <th className="pb-2 pr-4">Tasa</th>
                <th className="pb-2 pr-4">Comisión</th>
                <th className="pb-2 pr-4">Estado</th>
                <th className="pb-2 pr-4">Pagada</th>
                <th className="pb-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(commissions ?? []).map((c: any) => (
                <tr key={c.id}>
                  <td className="py-3 pr-4">
                    <Link href={`/admin/orders/${c.order_id}`} className="font-mono text-xs underline">
                      {c.order_id.slice(0, 8)}…
                    </Link>
                  </td>
                  <td className="py-3 pr-4">{formatMoney(c.base_amount as Cents, 'USD', 'es-US')}</td>
                  <td className="py-3 pr-4">{(c.commission_rate / 100).toFixed(2)}%</td>
                  <td className="py-3 pr-4 font-semibold">{formatMoney(c.commission_amount as Cents, 'USD', 'es-US')}</td>
                  <td className="py-3 pr-4">
                    {c.status === 'reversed' && c.paid_at ? 'Revertida (ya pagada)' : STATUS_LABELS[c.status] ?? c.status}
                    {c.status === 'needs_review' && c.review_reason ? <span className="block text-xs text-body">{c.review_reason}</span> : null}
                  </td>
                  <td className="py-3 pr-4 text-xs text-body">{c.paid_at ? new Date(c.paid_at).toLocaleDateString('es-US') : '—'}</td>
                  <td className="py-3">
                    {c.status === 'pending' && <PayCommissionButton commissionId={c.id} />}
                    {c.status === 'needs_review' && <ReviewCommissionButtons commissionId={c.id} />}
                  </td>
                </tr>
              ))}
              {!(commissions ?? []).length && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-body">
                    Sin comisiones registradas.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
