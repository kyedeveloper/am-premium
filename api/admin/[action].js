import { redis } from '../../../lib/db.js';
import { getUser } from '../../../lib/auth.js';
import { isOwner, grantPremium } from '../../../lib/premium.js';

function dayKey() {
  return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
}

export default async function handler(req, res) {
  const user = await getUser(req);
  if (!user) return res.status(401).json({ status: 'error', message: 'LOGIN_REQUIRED' });
  if (!isOwner(user)) return res.status(403).json({ status: 'error', message: 'KHUSUS_OWNER' });

  const action = req.query.action;

  if (action === 'stats') {
    const [totalUsers, injectToday] = await Promise.all([
      redis.scard('users:all'),
      redis.get(`quota:global:${dayKey()}`),
    ]);
    return res.status(200).json({
      status: 'success',
      totalUsers: totalUsers || 0,
      injectToday: Number(injectToday || 0),
    });
  }

  if (action === 'grant') {
    const { email, days } = req.body || {};
    if (!email) return res.status(400).json({ status: 'error', message: 'EMAIL_KOSONG' });

    const id = await redis.get(`email:${String(email).toLowerCase().trim()}`);
    if (!id) return res.status(404).json({ status: 'error', message: 'USER_TIDAK_ADA' });

    const until = await grantPremium(id, Number(days || 30));
    return res.status(200).json({ status: 'success', premiumUntil: until });
  }

  return res.status(404).json({ status: 'error', message: 'ACTION_NOT_FOUND' });
}
