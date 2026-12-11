// Home Finder comparable lookups through RentCast. The key stays server-side; without one the app works in manual mode.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';

const headers = { ...corsHeaders, 'Content-Type': 'application/json' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
const input = z.object({ check: z.boolean().optional(), address: z.string().trim().min(5).max(300).optional() });
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  try {
    const authorization = req.headers.get('Authorization');
    if (!authorization) return reply({ error: 'Sign in required' }, 401);
    const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } } });
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return reply({ error: 'Sign in required' }, 401);

    const parsed = input.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return reply({ error: 'Invalid request', fields: parsed.error.flatten().fieldErrors }, 400);
    const key = Deno.env.get('RENTCAST_API_KEY');
    if (!key) return reply({ configured: false });
    if (parsed.data.check || !parsed.data.address) return reply({ configured: true });

    const url = `https://api.rentcast.io/v1/avm/value?address=${encodeURIComponent(parsed.data.address)}&compCount=15`;
    const r = await fetch(url, { headers: { 'X-Api-Key': key, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) return reply({ configured: true, error: r.status === 404 ? 'RentCast has no record for this address.' : `RentCast lookup failed (${r.status}).` }, 200);
    const body = await r.json();
    const comps = (Array.isArray(body?.comparables) ? body.comparables : []).slice(0, 15).map((c: Record<string, unknown>) => ({
      address: typeof c.formattedAddress === 'string' ? c.formattedAddress : null, price: num(c.price),
      // RentCast comparables are listing records; a removed date is not proof of a recorded sale price.
      listingStatus: typeof c.status === 'string' ? c.status : null,
      date: typeof c.removedDate === 'string' ? c.removedDate.slice(0, 10) : typeof c.listedDate === 'string' ? c.listedDate.slice(0, 10) : null,
      distance: num(c.distance), sqft: num(c.squareFootage), beds: num(c.bedrooms), baths: num(c.bathrooms),
      lotAcres: num(c.lotSize) !== null ? Math.round((num(c.lotSize)! / 43560) * 100) / 100 : null,
    }));
    return reply({ configured: true, source: 'RentCast', retrievedOn: new Date().toISOString().slice(0, 10),
      providerEstimate: { value: num(body?.price), low: num(body?.priceRangeLow), high: num(body?.priceRangeHigh) }, comps });
  } catch (e) {
    console.error('home-finder-comps', e);
    return reply({ error: 'Lookup failed' }, 500);
  }
});
