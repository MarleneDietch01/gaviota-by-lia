'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { parseCommissionRate, resolvedReview, validateSellerCode } from './commission-math';

export async function createSeller(formData: FormData): Promise<void> {
  await requireAdmin();
  const db = await createServerSupabaseClient();

  const name = (formData.get('name') as string | null)?.trim();
  const code = (formData.get('code') as string | null)?.trim().toUpperCase();
  const rateInput = (formData.get('commission_rate') as string | null)?.trim();
  const discountInput = (formData.get('customer_discount_percent') as string | null)?.trim();
  const notes = (formData.get('notes') as string | null)?.trim() || null;

  if (!name || !code || !rateInput) throw new Error('missing_fields');
  if (!validateSellerCode(code)) throw new Error('invalid_code');

  const commissionRate = parseCommissionRate(rateInput);
  const customerDiscountPercent = discountInput ? Number(discountInput) : null;
  if (customerDiscountPercent != null && (customerDiscountPercent < 1 || customerDiscountPercent > 50)) throw new Error('invalid_discount');

  const { error } = await db.from('sellers' as never).insert({
    full_name: name,
    code,
    commission_rate: commissionRate,
    customer_discount_percent: customerDiscountPercent,
    notes,
    status: 'active',
  } as never);

  if (error) throw error;
  revalidatePath('/admin/sellers', 'layout');
}

export async function updateSeller(formData: FormData): Promise<void> {
  await requireAdmin();
  const db = await createServerSupabaseClient();

  const id = formData.get('id') as string;
  const name = (formData.get('name') as string | null)?.trim();
  const rateInput = (formData.get('commission_rate') as string | null)?.trim();
  const discountInput = (formData.get('customer_discount_percent') as string | null)?.trim();
  const notes = (formData.get('notes') as string | null)?.trim() || null;

  if (!id || !name || !rateInput) throw new Error('missing_fields');

  const commissionRate = parseCommissionRate(rateInput);
  const customerDiscountPercent = discountInput ? Number(discountInput) : null;
  if (customerDiscountPercent != null && (customerDiscountPercent < 1 || customerDiscountPercent > 50)) throw new Error('invalid_discount');

  const { error } = await (db.from('sellers' as never) as any)
    .update({ full_name: name, commission_rate: commissionRate, customer_discount_percent: customerDiscountPercent, notes })
    .eq('id', id);

  if (error) throw error;
  revalidatePath('/admin/sellers', 'layout');
}

export async function archiveSeller(formData: FormData): Promise<void> {
  await requireAdmin();
  const db = await createServerSupabaseClient();

  const id = formData.get('id') as string;
  if (!id) throw new Error('missing_id');

  const { error } = await (db.from('sellers' as never) as any)
    .update({ status: 'archived' })
    .eq('id', id);

  if (error) throw error;
  revalidatePath('/admin/sellers', 'layout');
}

export async function reactivateSeller(formData: FormData): Promise<void> {
  await requireAdmin();
  const db = await createServerSupabaseClient();

  const id = formData.get('id') as string;
  if (!id) throw new Error('missing_id');

  const { error } = await (db.from('sellers' as never) as any)
    .update({ status: 'active' })
    .eq('id', id);

  if (error) throw error;
  revalidatePath('/admin/sellers', 'layout');
}

export async function markCommissionPaid(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const db = await createServerSupabaseClient();

  const commissionId = formData.get('commission_id') as string;
  const paymentNote = (formData.get('payment_note') as string | null)?.trim() || null;
  if (!commissionId) throw new Error('missing_id');

  const { error } = await (db.from('seller_commissions' as never) as any)
    .update({ status: 'paid', paid_at: new Date().toISOString(), paid_by: user.id, payment_note: paymentNote })
    .eq('id', commissionId)
    .eq('status', 'pending');

  if (error) throw error;
  revalidatePath('/admin/sellers', 'layout');
}

export async function markSellerBalancePaid(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const db = await createServerSupabaseClient();

  const sellerId = formData.get('seller_id') as string;
  const paymentNote = (formData.get('payment_note') as string | null)?.trim() || null;
  if (!sellerId) throw new Error('missing_id');

  const { error } = await (db.from('seller_commissions' as never) as any)
    .update({ status: 'paid', paid_at: new Date().toISOString(), paid_by: user.id, payment_note: paymentNote })
    .eq('seller_id', sellerId)
    .eq('status', 'pending');

  if (error) throw error;
  revalidatePath('/admin/sellers', 'layout');
}

export async function resolveCommissionReview(formData: FormData): Promise<void> {
  await requireAdmin();
  const db = await createServerSupabaseClient();

  const commissionId = formData.get('commission_id') as string;
  const decision = formData.get('decision');
  if (!commissionId) throw new Error('missing_id');
  if (decision !== 'keep' && decision !== 'reverse') throw new Error('invalid_decision');

  const { data: commission, error: readError } = await (db.from('seller_commissions' as never) as any)
    .select('paid_at')
    .eq('id', commissionId)
    .eq('status', 'needs_review')
    .maybeSingle();
  if (readError) throw readError;
  if (!commission) throw new Error('commission_not_in_review');

  const { error } = await (db.from('seller_commissions' as never) as any)
    .update(resolvedReview(decision, commission.paid_at))
    .eq('id', commissionId)
    .eq('status', 'needs_review');

  if (error) throw error;
  revalidatePath('/admin/sellers', 'layout');
}
