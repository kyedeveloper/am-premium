import { redis } from '../../../lib/db.js';
import { getUser } from '../../../lib/auth.js';
import { isOwner, isPremium, grantPremium } from '../../../lib/premium.js';

const PRICE = Number(process.env.PREMIUM_PRICE || 3500);
const DAYS = Number(process.env.PREMIUM_DAYS || 30);
const GATEWAY = process.env.PIXPAYZ_API || 'https://pixpayz.com';
const INVOICE_TTL = 3 * 86400;

export default async function handler(req, res) {
  const action = req.query.action;

  if (action === 'webhook') return webhook(req, res);

  const user = await getUser(req);
  if (!user) return res.status(401).json({ status: 'error', message: 'LOGIN_REQUIRED' });

  if (action === 'create') return create(req, res, user);
  if (action === 'status') return status(req, res, user);
  if (action === 'history') return history(req, res, user);
  if (action === 'confirm') return confirm(req, res, user);

  return res.status(404).json({ status: 'error', message: 'ACTION_NOT_FOUND' });
}

async function create(req, res, user) {
  if (isPremium(user)) {
    return res.status(400).json({ status: 'error', message: 'SUDAH_PREMIUM' });
  }

  const upstream = await fetch(`${GATEWAY}/api/invoice`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.PIXPAYZ_API_KEY,
    },
    body: JSON.stringify({
      amount: PRICE,
      description: `Premium ${DAYS} hari`,
      reference: user.id,
    }),
  });

  const invoice = await upstream.json().catch(() => ({}));
  if (!upstream.ok || !invoice?.id) {
    return res.status(500).json({ status: 'error', message: 'GATEWAY_GAGAL' });
  }

  await redis.hset(`order:${invoice.id}`, {
    id: invoice.id,
    userId: user.id,
    email: user.email,
    amount: String(PRICE),
    days: String(DAYS),
    status: 'pending',
    createdAt: String(Date.now()),
  });
  await redis.expire(`order:${invoice.id}`, INVOICE_TTL);
  await redis.sadd(`orders:${user.id}`, invoice.id);
  await redis.expire(`orders:${user.id}`, 90 * 86400);

  return res.status(200).json({
    status: 'success',
    id: invoice.id,
    qr: invoice.qr_string || invoice.qr || null,
    amount: PRICE,
    expiresIn: INVOICE_TTL,
  });
}

async function status(req, res, user) {
  const id = req.query.id;
  if (!id) return res.status(400).json({ status: 'error', message: 'ID_KOSONG' });

  const order = await redis.hgetall(`order:${id}`);
  if (!order || !order.id) {
    return res.status(404).json({ status: 'error', message: 'INVOICE_TIDAK_ADA' });
  }
  if (order.userId !== user.id && !isOwner(user)) {
    return res.status(403).json({ status: 'error', message: 'BUKAN_MILIKMU' });
  }

  return res.status(200).json({ status: 'success', invoice: order });
}

async function history(req, res, user) {
  const ids = await redis.smembers(`orders:${user.id}`);
  if (!ids.length) return res.status(200).json({ status: 'success', orders: [] });

  const orders = await Promise.all(
    ids.slice(-20).map(id => redis.hgetall(`order:${id}`))
  );

  return res.status(200).json({
    status: 'success',
    orders: orders.filter(Boolean).reverse(),
  });
}

async function confirm(req, res, user) {
  if (!isOwner(user)) {
    return res.status(403).json({ status: 'error', message: 'KHUSUS_OWNER' });
  }

  const id = req.query.id;
  const order = await redis.hgetall(`order:${id}`);
  if (!order || !order.id) {
    return res.status(404).json({ status: 'error', message: 'INVOICE_TIDAK_ADA' });
  }
  if (order.status === 'paid') {
    return res.status(200).json({ status: 'success', message: 'SUDAH_LUNAS' });
  }

  await redis.hset(`order:${id}`, { status: 'paid', paidAt: String(Date.now()) });
  const until = await grantPremium(order.userId, Number(order.days || DAYS));

  return res.status(200).json({ status: 'success', premiumUntil: until });
}

async function webhook(req, res) {
  const secret = process.env.PIXPAYZ_WEBHOOK_SECRET;
  if (secret) {
    const sent = req.headers['x-webhook-secret'] || req.headers['x-pixpayz-signature'];
    if (sent !== secret) {
      return res.status(401).json({ status: 'error', message: 'SIGNATURE_SALAH' });
    }
  }

  const payload = typeof req.body === 'string' ? safeParse(req.body) : req.body;
  const id = payload?.id || payload?.invoice_id;
  const amount = Number(payload?.amount ?? payload?.total ?? 0);
  if (!id) return res.status(400).json({ status: 'error', message: 'ID_KOSONG' });

  const order = await redis.hgetall(`order:${id}`);
  if (!order || !order.id) {
    return res.status(404).json({ status: 'error', message: 'INVOICE_TIDAK_ADA' });
  }
  if (order.status === 'paid') {
    return res.status(200).json({ status: 'success', message: 'DUPLIKAT_DIIGNOR' });
  }
  if (amount < Number(order.amount)) {
    return res.status(400).json({ status: 'error', message: 'NOMINAL_KURANG' });
  }

  await redis.hset(`order:${id}`, { status: 'paid', paidAt: String(Date.now()) });
  await grantPremium(order.userId, Number(order.days || DAYS));

  return res.status(200).json({ status: 'success' });
}

function safeParse(s) {
  try { return JSON.parse(s); } catch { return {}; }
                               }
