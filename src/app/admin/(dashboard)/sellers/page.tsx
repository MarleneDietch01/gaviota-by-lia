import Link from 'next/link';
import { requireAdmin } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatMoney, type Cents } from '@/lib/commerce/money';
import { pendingBalance } from './commission-math';
import { NewSellerForm } from './seller-form';

export default async function SellersPage() {
  await requireAdmin();
  const db = await createServerSupabaseClient();

  const { data: sellers } = await (db.from('sellers' as never) as any)
    .select('id, full_name, code, commission_rate, customer_discount_percent, status')
    .order('created_at', { ascending: false });

  const sellerIds = (sellers ?? []).map((s: any) => s.id);
  const { data: commissions } = sellerIds.length
    ? await (db.from('seller_commissions' as never) as any)
        .select('seller_id, status, commission_amount')
        .in('seller_id', sellerIds)
    : { data: [] };

  const balanceMap = new Map<string, Cents>();
  for (const s of sellers ?? []) {
    const rows = (commissions ?? []).filter((c: any) => c.seller_id === (s as any).id);
    balanceMap.set((s as any).id, pendingBalance(rows));
  }

  return (
    <div>
      <h1 className="font-display text-2xl">Vendedores</h1>
      <NewSellerForm />
      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs font-semibold uppercase text-body">
              <th className="pb-2 pr-4">Nombre</th>
              <th className="pb-2 pr-4">Código</th>
              <th className="pb-2 pr-4">Comisión</th>
              <th className="pb-2 pr-4">Dcto cliente</th>
              <th className="pb-2 pr-4">Saldo pendiente</th>
              <th className="pb-2 pr-4">Estado</th>
              <th className="pb-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(sellers ?? []).map((seller: any) => (
              <tr key={seller.id}>
                <td className="py-3 pr-4 font-medium">{seller.full_name}</td>
                <td className="py-3 pr-4 font-mono text-xs">{seller.code}</td>
                <td className="py-3 pr-4">{(seller.commission_rate / 100).toFixed(2)}%</td>
                <td className="py-3 pr-4">{seller.customer_discount_percent != null ? `${seller.customer_discount_percent}%` : '—'}</td>
                <td className="py-3 pr-4 font-semibold">{formatMoney(balanceMap.get(seller.id) ?? (0 as Cents), 'USD', 'es-US')}</td>
                <td className="py-3 pr-4">
                  <span className={seller.status === 'active' ? 'text-green-700' : 'text-body'}>{seller.status === 'active' ? 'Activo' : 'Archivado'}</span>
                </td>
                <td className="py-3">
                  <Link href={`/admin/sellers/${seller.id}`} className="text-sm font-semibold underline">
                    Ver detalle
                  </Link>
                </td>
              </tr>
            ))}
            {!(sellers ?? []).length && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-body">
                  No hay vendedores registrados.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
