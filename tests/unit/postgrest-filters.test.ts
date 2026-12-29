import { PostgrestClient } from '@supabase/postgrest-js';
import { describe, expect, it } from 'vitest';
import { containsPattern } from '@/lib/supabase/filters';

describe('containsPattern', () => {
  it.each([
    ['ana@example.com', '"%ana@example.com%"'],
    ['x,id.not.is.null', '"%x,id.not.is.null%"'],
    ['a),or(b', '"%a),or(b%"'],
    ['a"b', String.raw`"%a\"b%"`],
    ['ana_vega', String.raw`"%ana\\_vega%"`],
    ['50%', String.raw`"%50\\%%"`],
    ['a\\', String.raw`"%a\\\\%"`],
  ])('quotes and escapes %s', (input, expected) => {
    expect(containsPattern(input)).toBe(expected);
  });

  it('reaches PostgREST as a single quoted value', async () => {
    let url = '';
    const client = new PostgrestClient('http://localhost', {
      fetch: async (input) => { url = String(input); return new Response('[]'); },
    });
    await client.from('orders').select('id').or(`customer_email.ilike.${containsPattern('x,id.not.is.null')}`);
    expect(new URL(url).searchParams.get('or')).toBe('(customer_email.ilike."%x,id.not.is.null%")');
  });
});
