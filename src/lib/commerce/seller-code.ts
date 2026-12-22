import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';

export interface ResolvedSeller {
  id: string;
  code: string;
  commissionRate: number;
  discountPercent: number | null;
}

export async function resolveSellerCode(
  admin: SupabaseClient<Database>,
  code: string,
): Promise<ResolvedSeller | null> {
  const normalized = code.trim().toUpperCase();

  const { data, error } = await admin
    .from('sellers')
    .select('id, code, commission_rate, customer_discount_percent')
    .eq('code', normalized)
    .eq('status', 'active')
    .maybeSingle();

  if (error || !data) return null;

  return {
    id: data.id,
    code: data.code,
    commissionRate: data.commission_rate,
    discountPercent: data.customer_discount_percent ?? null,
  };
}
