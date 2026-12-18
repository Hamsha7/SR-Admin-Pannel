/**
 * Customer endpoints for the mobile app: sign-up / sign-in, profile, and orders.
 * Signed-in calls send `Authorization: Bearer <accessToken>` from /v1/auth/login.
 */
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import {
  CustomerError, cancelOrder, changePassword, customerFromToken, getOrder, listOrders, placeOrder, refreshSession,
  requestReturn, sendPasswordReset, signIn, signUp, updateProfile, deleteAccount,
} from '../repo/customer-api';

const email = z.string().trim().toLowerCase().email().max(200);
const password = z.string().min(8, 'Password must be at least 8 characters').max(128);

const schemas = {
  signup: z.object({ name: z.string().trim().min(1).max(120), email, phone: z.string().trim().max(20).optional(), password }),
  login: z.object({ email, password: z.string().min(1).max(128) }),
  refresh: z.object({ refreshToken: z.string().min(10) }),
  forgot: z.object({ email }),
  password: z.object({ password }),
  profile: z.object({ name: z.string().trim().min(1).max(120).optional(), phone: z.string().trim().max(20).nullable().optional() }),
  order: z.object({
    items: z.array(z.object({
      productId: z.string().min(1).max(120), color: z.string().min(1).max(80), size: z.string().min(1).max(20),
      qty: z.number().int().min(1).max(20),
    })).min(1).max(50),
    address: z.object({
      name: z.string().trim().min(1).max(120), phone: z.string().trim().min(6).max(20),
      house: z.string().trim().min(1).max(200), street: z.string().trim().max(200).optional().default(''),
      landmark: z.string().trim().max(200).optional(), postalCode: z.string().trim().min(4).max(10),
      city: z.string().trim().min(1).max(80), state: z.string().trim().min(1).max(80),
      tag: z.string().max(30).optional(), note: z.string().max(300).optional(),
    }),
    couponCode: z.string().trim().max(20).nullable().optional(),
    deliverySpeed: z.enum(['standard', 'express', 'sameday']),
    paymentMethod: z.literal('cod'),
  }),
  cancel: z.object({ reason: z.string().trim().min(1).max(300) }),
  ret: z.object({
    resolution: z.enum(['Exchange', 'Return']), reason: z.string().trim().max(300).optional(),
    notes: z.string().trim().max(1000).optional(), requestedSize: z.string().trim().max(20).optional(),
    itemId: z.string().uuid().optional(),
  }),
};

async function body<T extends z.ZodTypeAny>(c: Context, schema: T): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new CustomerError(400, 'invalid', first?.message && first.message !== 'Required' ? first.message : `Please check ${first?.path.join('.') || 'the form'}.`);
  }
  return parsed.data;
}

const bearer = (c: Context) => c.req.header('authorization')?.replace(/^Bearer\s+/i, '') || undefined;
const me = (c: Context) => customerFromToken(bearer(c));

export function registerCustomerRoutes(api: Hono<any, any, any>) {
  const wrap = (fn: (c: Context) => Promise<Response>) => async (c: Context) => {
    try {
      const res = await fn(c);
      res.headers.set('cache-control', 'no-store');
      return res;
    } catch (e) {
      if (e instanceof CustomerError) return c.json({ error: e.code, message: e.message }, e.status as any);
      throw e;
    }
  };

  api.post('/auth/signup', wrap(async (c) => c.json(await signUp(await body(c, schemas.signup)), 201)));
  api.post('/auth/login', wrap(async (c) => {
    const v = await body(c, schemas.login);
    return c.json(await signIn(v.email, v.password));
  }));
  api.post('/auth/refresh', wrap(async (c) => c.json(await refreshSession((await body(c, schemas.refresh)).refreshToken))));
  api.post('/auth/forgot', wrap(async (c) => c.json(await sendPasswordReset((await body(c, schemas.forgot)).email))));
  api.post('/auth/password', wrap(async (c) => {
    await me(c);
    return c.json(await changePassword(bearer(c)!, (await body(c, schemas.password)).password));
  }));

  api.get('/me', wrap(async (c) => c.json({ customer: await me(c) })));
  api.post('/me', wrap(async (c) => {
    const cu = await me(c);
    return c.json({ customer: await updateProfile(cu.id, await body(c, schemas.profile)) });
  }));

  api.post('/me/delete', wrap(async (c) => c.json(await deleteAccount(await me(c)))));

  api.get('/orders', wrap(async (c) => c.json({ orders: await listOrders((await me(c)).id) })));
  api.post('/orders', wrap(async (c) => {
    const cu = await me(c);
    return c.json({ order: await placeOrder(cu, await body(c, schemas.order)) }, 201);
  }));
  api.get('/orders/:number', wrap(async (c) => c.json({ order: await getOrder((await me(c)).id, String(c.req.param('number'))) })));
  api.post('/orders/:number/cancel', wrap(async (c) => {
    const cu = await me(c);
    const v = await body(c, schemas.cancel);
    return c.json({ order: await cancelOrder(cu.id, String(c.req.param('number')), v.reason) });
  }));
  api.post('/orders/:number/return', wrap(async (c) => {
    const cu = await me(c);
    return c.json({ order: await requestReturn(cu.id, String(c.req.param('number')), await body(c, schemas.ret)) });
  }));
}
