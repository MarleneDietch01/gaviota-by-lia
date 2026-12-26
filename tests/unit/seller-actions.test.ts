import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  revalidate: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
}));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }));
vi.mock('@/lib/auth/guards', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => ({ from: () => ({ insert: mocks.insert, update: mocks.update }) }),
}));
import { createSeller, reactivateSeller, updateSeller } from '@/app/admin/(dashboard)/sellers/actions';

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireAdmin.mockResolvedValue({ id: 'admin' });
  mocks.insert.mockResolvedValue({ error: null });
  mocks.eq.mockResolvedValue({ error: null });
  mocks.update.mockReturnValue({ eq: mocks.eq });
});

describe('seller actions', () => {
  it('reactivates a seller and refreshes the detail page', async () => {
    await reactivateSeller(form({ id: 'seller-1' }));
    expect(mocks.update).toHaveBeenCalledWith({ status: 'active' });
    expect(mocks.eq).toHaveBeenCalledWith('id', 'seller-1');
    expect(mocks.revalidate).toHaveBeenCalledWith('/admin/sellers', 'layout');
  });

  it('does not write when the caller is not an admin', async () => {
    mocks.requireAdmin.mockRejectedValue(new Error('forbidden'));
    await expect(reactivateSeller(form({ id: 'seller-1' }))).rejects.toThrow('forbidden');
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('stores trimmed notes when creating a seller', async () => {
    await createSeller(form({ name: 'Ana', code: 'ana-vega', commission_rate: '10', notes: ' Paga por Zelle ' }));
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ code: 'ANA-VEGA', notes: 'Paga por Zelle' }));
  });

  it('clears notes when the field is emptied', async () => {
    await updateSeller(form({ id: 'seller-1', name: 'Ana', commission_rate: '10', notes: '' }));
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ notes: null }));
  });
});
