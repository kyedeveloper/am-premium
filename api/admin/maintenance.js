import { redis } from '../../../lib/db.js';
import { getUser } from '../../../lib/auth.js';
import { isOwner } from '../../../lib/premium.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const active = (await redis.get('maintenance')) === '1';
    return res.status(200).json({ status: 'success', active });
  }

  const user = await getUser(req);
  if (!user) return res.status(401).json({ status: 'error', message: 'LOGIN_REQUIRED' });
  if (!isOwner(user)) return res.status(403).json({ status: 'error', message: 'KHUSUS_OWNER' });

  if (req.method === 'POST') {
    await redis.set('maintenance', req.body?.active ? '1' : '0');
    return res.status(200).json({ status: 'success' });
  }

  return res.status(405).json({ status: 'error', message: 'METHOD_SALAH' });
}
