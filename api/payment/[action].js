import { redis } from '../../../lib/db.js';
import { currentUser } from '../../../lib/auth.js';
import { isOwner, isPremium, grantPremium } from '../../../lib/premium.js';

const PRICE = Number(process.env.PREMIUM_PRICE || 3500);
const DAYS = Number(process.env.PREMIUM_DAYS || 30);
const GATEWAY = process.env.PIXPAYZ_API || 'https://pixpayz.com';
const KEY = process.env.PIXPAYZ_API_KEY;
const TTL = 3 * 86400;

export default async function handler(req, res) {
  const action = req.query.action;

  if (action === 'webhook') return webhook(req, res);

  const user = await currentUser(req);
  if (!user) return res.status(401).json({ status: 'error', message: 'LOGIN_REQUIRED' });

  if (action === 'create') return create(req, res, user);
  if (action === 'status') return status(req, res, user);
  if (action === 'confirm') return confirm(req, res, user);

  return res.status(404).json({ status: 'error', message: 'ACTION_NOT_FOUND' });
}

async function create(req, res, user) {
  if (isPremium(user)) return res.status(400).json({ status: 'error', message: 'SUDAH_PREMIUM' });
  if (!KEY) return res.status(500).json({ status: 'error', message: 'PIXPAYZ_API_KEY_KOSONG' });

  const r = await fetch(`${GATEWAY}/api/createinvoice?apikey=${encodeURIComponent(KEY)}&amount=${PRICE}`);
  const inv = await r.json().catch(() => ({}));

  if (!r.ok || !inv.invoice_id) {
    return res.status(500).json({ status: 'error', message: inv.message || 'GATEWAY_GAGAL' });
  }

  await redis.hset(`order:${inv.invoice_id}`, {
    id: inv.invoice_id,
    userId: user.id,
    email: user.email,
    amount: String(inv.total || PRICE),
    days: String(DAYS),
    status: 'pending',
    createdAt: String(Date.now()),
  });
  await redis.expire(`order:${inv.invoice_id}`, TTL);

  return res.status(200).json({
    status: 'success',
    id: inv.invoice_id,
    qr: inv.qris_image || null,
    link: inv.payment_link || null,
    total: inv.total || PRICE,
    expiresAt: inv.expired_at || null,
  });
}

async function status(req, res, user) {
  const id = req.query.id;
  const order = await redis.hgetall(`order:${id}`);
  if (!order?.id) return res.status(404).json({ status: 'error', message: 'INVOICE_TIDAK_ADA' });
  if (order.userId !== user.id && !isOwner(user)) {
    return res.status(403).json({ status: 'error', message: 'BUKAN_MILIKMU' });
  }

  if (order.status === 'pending') {
    const r = await fetch(`${GATEWAY}/api/checkinvoice?apikey=${encodeURIComponent(KEY)}&id=${encodeURIComponent(id)}`);
    const inv = await r.json().catch(() => ({}));
    if (inv.status === 'paid') {
      await redis.hset(`order:${id}`, { status: 'paid', paidAt: String(Date.now()) });
      await grantPremium(order.userId, Number(order.days || DAYS));
      order.status = 'paid';
    } else if (inv.status === 'expired') {
      await redis.hset(`order:${id}`, { status: 'expired' });
      order.status = 'expired';
    }
  }

  return res.status(200).json({ status: 'success', invoice: { id, status: order.status } });
}

async function confirm(req, res, user) {
  if (!isOwner(user)) return res.status(403).json({ status: 'error', message: 'KHUSUS_OWNER' });

  const id = req.query.id;
  const order = await redis.hgetall(`order:${id}`);
  if (!order?.id) return res.status(404).json({ status: 'error', message: 'INVOICE_TIDAK_ADA' });
  if (order.status === 'paid') return res.status(200).json({ status: 'success', message: 'SUDAH_LUNAS' });

  await redis.hset(`order:${id}`, { status: 'paid', paidAt: String(Date.now()) });
  const until = await grantPremium(order.userId, Number(order.days || DAYS));
  return res.status(200).json({ status: 'success', premiumUntil: until });
}

async function webhook(req, res) {
  const secret = process.env.PIXPAYZ_WEBHOOK_SECRET;
  if (secret) {
    const sent = req.headers['x-webhook-secret'];
    if (sent !== secret) return res.status(401).json({ status: 'error', message: 'SIGNATURE_SALAH' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const event = req.headers['x-webhook-event'] || body.event;
  const data = body.data || {};
  const id = data.id;
  if (!id) return res.status(400).json({ status: 'error', message: 'ID_KOSONG' });

  const order = await redis.hgetall(`order:${id}`);
  if (!order?.id) return res.status(404).json({ status: 'error', message: 'INVOICE_TIDAK_ADA' });

  if (event === 'deposit.expired') {
    await redis.hset(`order:${id}`, { status: 'expired' });
    return res.status(200).json({ status: 'success' });
  }

  if (order.status === 'paid') return res.status(200).json({ status: 'success' });

  if (Number(data.total ?? data.amount ?? 0) < Number(order.amount)) {
    return res.status(400).json({ status: 'error', message: 'NOMINAL_KURANG' });
  }

  await redis.hset(`order:${id}`, { status: 'paid', paidAt: String(Date.now()) });
  await grantPremium(order.userId, Number(order.days || DAYS));

  return res.status(200).json({ status: 'success' });
                                               }
