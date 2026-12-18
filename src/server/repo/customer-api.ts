/**
 * Customer accounts and orders for the mobile app (/v1/auth, /v1/me, /v1/orders).
 * Accounts live in Supabase Auth; this server talks to it with the public anon key, so the app never calls Supabase.
 * Prices, discounts, fees and stock are always worked out here from the database, never trusted from the app.
 */
import { sql } from '../db';

export class CustomerError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

function authBase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new CustomerError(503, 'auth_unavailable', 'Sign-in is not configured on the server.');
  return { url: url.replace(/\/$/, ''), key };
}

async function gotrue(path: string, init: { method?: string; body?: unknown; token?: string } = {}) {
  const { url, key } = authBase();
  const res = await fetch(`${url}/auth/v1${path}`, {
    method: init.method ?? 'POST',
    headers: {
      apikey: key,
      'content-type': 'application/json',
      authorization: `Bearer ${init.token ?? key}`,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { ok: res.ok, status: res.status, json };
}

function authMessage(json: any, fallback: string) {
  const raw: string = json?.msg || json?.error_description || json?.message || json?.error || '';
  if (/invalid login credentials/i.test(raw)) return 'That email and password do not match.';
  if (/email not confirmed/i.test(raw)) return 'Please confirm your email first. Check your inbox for the link we sent.';
  if (/already registered|already exists/i.test(raw)) return 'An account with this email already exists. Please sign in.';
  if (/rate limit|too many/i.test(raw)) return 'Too many attempts. Please wait a few minutes and try again.';
  if (/password/i.test(raw) && /(characters|weak|short)/i.test(raw)) return 'Please choose a stronger password (at least 8 characters).';
  return raw || fallback;
}

export interface CustomerProfile { id: string; name: string; email: string | null; phone: string | null; tier: string | null }

async function ensureCustomer(authUser: { id: string; email?: string; phone?: string; user_metadata?: any }): Promise<CustomerProfile> {
  const [found] = await sql`select id, name, email, phone, tier from customers where auth_user_id = ${authUser.id}`;
  if (found) return found as CustomerProfile;
  const meta = authUser.user_metadata || {};
  const name = String(meta.name || meta.full_name || authUser.email?.split('@')[0] || 'Client').slice(0, 120);
  const [row] = await sql`
    insert into customers (auth_user_id, name, email, phone)
    values (${authUser.id}, ${name}, ${authUser.email ?? null}, ${meta.phone || authUser.phone || null})
    returning id, name, email, phone, tier`;
  return row as CustomerProfile;
}

function sessionOut(json: any) {
  return {
    accessToken: json.access_token as string,
    refreshToken: json.refresh_token as string,
    expiresAt: (json.expires_at as number) ?? Math.floor(Date.now() / 1000) + Number(json.expires_in ?? 3600),
  };
}

export async function signUp(input: { name: string; email: string; phone?: string; password: string }) {
  const r = await gotrue('/signup', {
    body: { email: input.email, password: input.password, data: { name: input.name, phone: input.phone ?? null } },
  });
  if (!r.ok) throw new CustomerError(r.status === 429 ? 429 : 400, 'signup_failed', authMessage(r.json, 'Could not create the account.'));
  const user = r.json?.user ?? (r.json?.id ? r.json : null);
  // Supabase answers a repeat sign-up of an existing email with a user that has no identities
  if (user && Array.isArray(user.identities) && user.identities.length === 0) {
    throw new CustomerError(409, 'exists', 'An account with this email already exists. Please sign in.');
  }
  if (user?.id) await ensureCustomer(user);
  if (r.json?.access_token) {
    const customer = await ensureCustomer(r.json.user);
    return { needsConfirmation: false, session: sessionOut(r.json), customer };
  }
  return { needsConfirmation: true, session: null, customer: null };
}

export async function signIn(email: string, password: string) {
  const r = await gotrue('/token?grant_type=password', { body: { email, password } });
  if (!r.ok) throw new CustomerError(r.status === 429 ? 429 : 401, 'signin_failed', authMessage(r.json, 'Could not sign in.'));
  const customer = await ensureCustomer(r.json.user);
  return { session: sessionOut(r.json), customer };
}

export async function refreshSession(refreshToken: string) {
  const r = await gotrue('/token?grant_type=refresh_token', { body: { refresh_token: refreshToken } });
  if (!r.ok) throw new CustomerError(401, 'refresh_failed', 'Your session has ended. Please sign in again.');
  const customer = await ensureCustomer(r.json.user);
  return { session: sessionOut(r.json), customer };
}

export async function sendPasswordReset(email: string) {
  const r = await gotrue('/recover', { body: { email } });
  if (!r.ok && r.status === 429) throw new CustomerError(429, 'rate_limited', authMessage(r.json, 'Too many attempts.'));
  // Same answer whether or not the email has an account, so nobody can probe for accounts
  return { ok: true };
}

export async function changePassword(token: string, password: string) {
  const r = await gotrue('/user', { method: 'PUT', token, body: { password } });
  if (!r.ok) throw new CustomerError(400, 'password_failed', authMessage(r.json, 'Could not change the password.'));
  return { ok: true };
}

/** The signed-in customer for a request's bearer token, or a 401. */
export async function customerFromToken(token: string | undefined): Promise<CustomerProfile & { authUserId: string }> {
  if (!token) throw new CustomerError(401, 'unauthorized', 'Please sign in.');
  const r = await gotrue('/user', { method: 'GET', token });
  if (!r.ok || !r.json?.id) throw new CustomerError(401, 'unauthorized', 'Your session has ended. Please sign in again.');
  const c = await ensureCustomer(r.json);
  return { ...c, authUserId: r.json.id };
}

export async function updateProfile(customerId: string, v: { name?: string; phone?: string | null }) {
  const [row] = await sql`
    update customers set
      name = coalesce(${v.name ?? null}, name),
      phone = case when ${v.phone === undefined} then phone else ${v.phone ?? null} end,
      updated_at = now()
    where id = ${customerId}
    returning id, name, email, phone, tier`;
  return row as CustomerProfile;
}

// ---------------------------------------------------------------- orders

export type DeliverySpeed = 'standard' | 'express' | 'sameday';
export interface OrderInput {
  items: { productId: string; color: string; size: string; qty: number }[];
  address: Record<string, unknown>;
  couponCode?: string | null;
  deliverySpeed: DeliverySpeed;
  paymentMethod: 'cod';
}

const ARRIVAL: Record<DeliverySpeed, string> = {
  standard: '3–5 working days (standard tracked)',
  express: '1–2 working days (express)',
  sameday: 'Today by 9:00 PM (same-day, selected cities)',
};

function orderNumber() {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `SR-${ymd}-${Math.floor(100000 + Math.random() * 900000)}`;
}

export async function placeOrder(customer: CustomerProfile, input: OrderInput) {
  if (!input.items.length) throw new CustomerError(400, 'empty', 'Your bag is empty.');
  return sql.begin(async (tx) => {
    const slugs = [...new Set(input.items.map((i) => i.productId))];
    const prods = await tx`select id, slug, title, price from live_products where slug = any(${slugs}::text[])`;
    const bySlug = new Map(prods.map((p: any) => [p.slug, p]));
    let subtotal = 0;
    const lines: any[] = [];
    for (const it of input.items) {
      const p: any = bySlug.get(it.productId);
      if (!p) throw new CustomerError(409, 'unavailable', `One item in your bag is no longer available. Please remove it and try again.`);
      const [v] = await tx`
        select v.id, v.sku, v.stock_qty, v.price_override, v.is_active
        from product_variants v join product_colors c on c.id = v.color_id
        where v.product_id = ${p.id} and c.name = ${it.color} and v.size = ${it.size}
        for update of v`;
      if (v && (!v.isActive || v.stockQty < it.qty)) {
        throw new CustomerError(409, 'out_of_stock', `${p.title} (${it.color}, ${it.size}) is out of stock${v.stockQty > 0 ? ` — only ${v.stockQty} left` : ''}.`);
      }
      const unit = v?.priceOverride ?? p.price;
      subtotal += unit * it.qty;
      lines.push({ p, v, it, unit });
    }

    // Coupon: same rules the app shows, enforced here
    let discount = 0;
    let promo: string | null = null;
    if (input.couponCode) {
      const code = input.couponCode.trim().toUpperCase();
      const [cp] = await tx`
        select * from coupons where code = ${code} and is_active
          and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now())
          and (usage_limit is null or used_count < usage_limit)`;
      if (!cp) throw new CustomerError(409, 'coupon_invalid', `The code ${code} is not valid any more. Please remove it and try again.`);
      if (subtotal < cp.minOrder) throw new CustomerError(409, 'coupon_min', `${code} needs a bag of at least ₹${cp.minOrder.toLocaleString('en-IN')}.`);
      if (cp.perUserLimit) {
        const [{ n }] = await tx`select count(*)::int as n from orders where customer_id = ${customer.id} and promo_code = ${code} and status <> 'CANCELLED'`;
        if (n >= cp.perUserLimit) throw new CustomerError(409, 'coupon_used', `You have already used ${code}.`);
      }
      discount = cp.discountType === 'flat' ? cp.amount : Math.round((subtotal * (cp.percent ?? 0)) / 100);
      if (cp.maxDiscount) discount = Math.min(discount, cp.maxDiscount);
      discount = Math.min(discount, subtotal);
      promo = code;
      await tx`update coupons set used_count = used_count + 1 where id = ${cp.id}`;
    }

    const [s] = await tx`select * from store_settings where id = 1`;
    const fees: Record<DeliverySpeed, number> = {
      standard: s?.deliveryFeeStandard ?? 0, express: s?.deliveryFeeExpress ?? 0, sameday: s?.deliveryFeeSameday ?? 0,
    };
    const freeStandard = s?.freeDeliveryThreshold != null && subtotal >= s.freeDeliveryThreshold;
    const deliveryFee = input.deliverySpeed === 'standard' && freeStandard ? 0 : fees[input.deliverySpeed];
    const total = Math.max(0, subtotal - discount + deliveryFee);
    const gstPct = Number(s?.gstPercent ?? 12);
    const gstIncluded = Math.round((total * gstPct) / (100 + gstPct));

    const number = orderNumber();
    const [order] = await tx`
      insert into orders (order_number, customer_id, status, subtotal, discount, promo_code, delivery_fee, gst_included, total,
                          payment_method_label, address, estimated_arrival, is_demo)
      values (${number}, ${customer.id}, 'ATELIER DISPATCH PREP', ${subtotal}, ${discount}, ${promo}, ${deliveryFee}, ${gstIncluded},
              ${total}, 'Cash on Delivery', ${tx.json(input.address as any)}, ${ARRIVAL[input.deliverySpeed]}, false)
      returning id`;
    for (const l of lines) {
      await tx`
        insert into order_items (order_id, product_id, product_slug, title, sku, color, size, qty, unit_price)
        values (${order.id}, ${l.p.id}, ${l.p.slug}, ${l.p.title}, ${l.v?.sku ?? null}, ${l.it.color}, ${l.it.size}, ${l.it.qty}, ${l.unit})`;
      if (l.v) {
        await tx`update product_variants set stock_qty = stock_qty - ${l.it.qty}, updated_at = now() where id = ${l.v.id}`;
        await tx`insert into stock_movements (variant_id, sku, old_qty, new_qty, reason)
                 values (${l.v.id}, ${l.v.sku}, ${l.v.stockQty}, ${l.v.stockQty - l.it.qty}, 'order')`;
      }
    }
    return number;
  }).then((number) => getOrder(customer.id, number));
}

function orderOut(o: any, items: any[], returns: any[]) {
  const ret = returns[0];
  return {
    id: o.orderNumber,
    status: o.status,
    placedAt: o.placedAt,
    subtotal: o.subtotal, discount: o.discount, promoCode: o.promoCode ?? undefined,
    deliveryFee: o.deliveryFee, gstIncluded: o.gstIncluded, total: o.total,
    paymentMethodLabel: o.paymentMethodLabel ?? '', transactionId: o.transactionId ?? '',
    address: o.address ?? {}, estimatedArrival: o.estimatedArrival ?? '',
    deliveredAt: o.deliveredAt ?? undefined, courierName: o.courierName ?? '', awb: o.awb ?? '',
    cancellationReason: o.cancellationReason ?? undefined, refundStage: o.refundStage ?? undefined,
    items: items.map((i) => ({
      id: i.id, productId: i.productSlug, title: i.title, color: i.color ?? '', size: i.size ?? '',
      quantity: i.qty, price: i.unitPrice,
    })),
    returnRequest: ret ? {
      resolution: ret.resolution, reason: ret.reason ?? undefined, notes: ret.notes ?? undefined,
      requestedSize: ret.requestedSize ?? undefined, status: ret.status, decisionNote: ret.decisionNote ?? undefined,
    } : undefined,
  };
}

async function hydrate(orders: any[]) {
  if (!orders.length) return [];
  const ids = orders.map((o) => o.id);
  const items = await sql`select * from order_items where order_id = any(${ids}::uuid[])`;
  const returns = await sql`select * from return_requests where order_id = any(${ids}::uuid[]) order by created_at desc`;
  return orders.map((o) => orderOut(o, items.filter((i: any) => i.orderId === o.id), returns.filter((r: any) => r.orderId === o.id)));
}

export async function listOrders(customerId: string) {
  const rows = await sql`select * from orders where customer_id = ${customerId} order by placed_at desc limit 100`;
  return hydrate(rows);
}

export async function getOrder(customerId: string, number: string) {
  const rows = await sql`select * from orders where customer_id = ${customerId} and order_number = ${number}`;
  if (!rows.length) throw new CustomerError(404, 'not_found', 'Order not found.');
  return (await hydrate(rows))[0];
}

export async function cancelOrder(customerId: string, number: string, reason: string) {
  await sql.begin(async (tx) => {
    const [o] = await tx`select * from orders where customer_id = ${customerId} and order_number = ${number} for update`;
    if (!o) throw new CustomerError(404, 'not_found', 'Order not found.');
    if (o.status !== 'ATELIER DISPATCH PREP') throw new CustomerError(409, 'not_cancellable', 'This order has already shipped and can no longer be cancelled.');
    await tx`update orders set status = 'CANCELLED', cancellation_reason = ${reason}, updated_at = now() where id = ${o.id}`;
    const items = await tx`select * from order_items where order_id = ${o.id}`;
    for (const i of items) {
      if (!i.sku) continue;
      const [v] = await tx`update product_variants set stock_qty = stock_qty + ${i.qty}, updated_at = now() where sku = ${i.sku} returning id, stock_qty`;
      if (v) await tx`insert into stock_movements (variant_id, sku, old_qty, new_qty, reason) values (${v.id}, ${i.sku}, ${v.stockQty - i.qty}, ${v.stockQty}, 'order_cancelled')`;
    }
    if (o.promoCode) await tx`update coupons set used_count = greatest(0, used_count - 1) where code = ${o.promoCode}`;
  });
  return getOrder(customerId, number);
}

export async function requestReturn(customerId: string, number: string, v: {
  resolution: 'Exchange' | 'Return'; reason?: string; notes?: string; requestedSize?: string; itemId?: string;
}) {
  await sql.begin(async (tx) => {
    const [o] = await tx`select * from orders where customer_id = ${customerId} and order_number = ${number} for update`;
    if (!o) throw new CustomerError(404, 'not_found', 'Order not found.');
    if (o.status !== 'DELIVERED') throw new CustomerError(409, 'not_returnable', 'Returns and exchanges open once the order is delivered.');
    const [open] = await tx`select id from return_requests where order_id = ${o.id} and status in ('requested','approved')`;
    if (open) throw new CustomerError(409, 'already_requested', 'A return or exchange is already in progress for this order.');
    await tx`insert into return_requests (order_id, order_item_id, resolution, reason, notes, requested_size)
             values (${o.id}, ${v.itemId ?? null}, ${v.resolution}, ${v.reason ?? null}, ${v.notes ?? null}, ${v.requestedSize ?? null})`;
    await tx`update orders set status = 'EXCHANGE REQUESTED', updated_at = now() where id = ${o.id}`;
  });
  return getOrder(customerId, number);
}

/**
 * Deletes the customer's sign-in and removes their personal details (Google Play requires in-app account deletion).
 * Orders are kept for accounting, without the name, email or phone.
 */
export async function deleteAccount(customer: CustomerProfile & { authUserId: string }) {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) throw new CustomerError(503, 'unavailable', 'Account deletion is not available right now. Please contact support.');
  const res = await fetch(`${url}/auth/v1/admin/users/${customer.authUserId}`, {
    method: 'DELETE',
    headers: { apikey: service, authorization: `Bearer ${service}` },
  });
  if (!res.ok && res.status !== 404) throw new CustomerError(502, 'delete_failed', 'Could not delete the account. Please try again or contact support.');
  await sql`update customers set auth_user_id = null, name = 'Deleted customer', email = null, phone = null, updated_at = now()
            where id = ${customer.id}`;
  return { ok: true };
}
