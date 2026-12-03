// Small Stripe helpers shared by the LLB Edge Functions.
// Uses Stripe's REST API directly (no SDK) so it runs the same on Supabase
// Edge Functions today and on AWS Lambda (Node 20+) later.

// 4 customer tiers (decided Dec 2, 2026).
export const MAX_TIER = 4;
export const QUOTA_BYTES: Record<number, number> = {
  0: 0, 1: 0, 2: 0,
  3: 5 * 1024 ** 3,        // Legacy Vault: 5 GB
  4: 25 * 1024 ** 3,       // Concierge & Legacy Delivery: 25 GB
};

export const PLAN_STATUSES_WITH_ACCESS = ['active', 'trialing', 'past_due'];

export const corsHeaders = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
});

export function json(body: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
  });
}

// Stripe wants form encoding with bracket notation: line_items[0][price]=...
export function formEncode(obj: Record<string, unknown>, prefix = ''): string[] {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item !== null && typeof item === 'object') parts.push(...formEncode(item as Record<string, unknown>, `${key}[${i}]`));
        else parts.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`);
      });
    } else if (typeof v === 'object') {
      parts.push(...formEncode(v as Record<string, unknown>, key));
    } else {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
    }
  }
  return parts;
}

export async function stripe(secretKey: string, method: 'GET' | 'POST', path: string, params: Record<string, unknown> = {}) {
  const body = formEncode(params).join('&');
  const url = `https://api.stripe.com/v1/${path}` + (method === 'GET' && body ? `?${body}` : '');
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: method === 'POST' ? body : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${path}: ${data?.error?.message ?? res.status}`);
  return data;
}

// Look up price IDs by their lookup_key (llb_tier_2_monthly, llb_lf_event_t3, ...).
export async function pricesByLookup(secretKey: string, keys: string[]): Promise<Record<string, string>> {
  const list = await stripe(secretKey, 'GET', 'prices', { lookup_keys: keys, active: 'true', limit: 20 });
  const out: Record<string, string> = {};
  for (const p of list.data) out[p.lookup_key] = p.id;
  for (const k of keys) if (!out[k]) throw new Error(`No active Stripe price with lookup_key ${k}`);
  return out;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Verify the Stripe-Signature header (t=...,v1=...) using HMAC-SHA256.
export async function verifyStripeSignature(payload: string, header: string | null, secret: string,
  toleranceSeconds = 300, now = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (!header) return false;
  const items = header.split(',').map(s => s.split('=', 2) as [string, string]);
  const t = items.find(([k]) => k === 't')?.[1];
  const sigs = items.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length) return false;
  if (Math.abs(now - Number(t)) > toleranceSeconds) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`)));
  return sigs.some(s => safeEqual(s, expected));
}

// Tier from a subscription's price (metadata.tier), falling back to the product id llb_tier_N.
export function tierFromSubscription(sub: any): number {
  const price = sub?.items?.data?.[0]?.price;
  const fromMeta = Number(price?.metadata?.tier);
  if (fromMeta >= 1 && fromMeta <= MAX_TIER) return fromMeta;
  const m = String(price?.product ?? '').match(/^llb_tier_([1-4])$/);
  return m ? Number(m[1]) : 0;
}

// Only send customers back to our own site.
// SITE_URLS entries may include a path (GitHub Pages serves the site under /LLBProduction),
// so return the full allowed base whose origin matches the request, not just the origin.
export function pickOrigin(requestOrigin: string | null, allowedCsv: string | undefined): string {
  const allowed = (allowedCsv ?? '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
  if (allowed.length === 0) {
    if (requestOrigin) return requestOrigin;
    throw new Error('Unknown site origin');
  }
  const originOf = (u: string) => { try { return new URL(u).origin; } catch { return ''; } };
  const match = requestOrigin ? allowed.find(base => originOf(base) === requestOrigin) : undefined;
  return match ?? allowed[0];
}
