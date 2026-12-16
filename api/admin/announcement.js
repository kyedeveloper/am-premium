import { redis } from '../../../lib/db.js';
import { getUser } from '../../../lib/auth.js';
import { isOwner } from '../../../lib/premium.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const text = await redis.get('announcement');
    return res.status(200).json({ status: 'success', text: text || null });
  }

  const user = await getUser(req);
  if (!user) return res.status(401).json({ status: 'error', message: 'LOGIN_REQUIRED' });
  if (!isOwner(user)) return res.status(403).json({ status: 'error', message: 'KHUSUS_OWNER' });

  if (req.method === 'POST') {
    const text = String(req.body?.text || '').trim().slice(0, 240);
    if (!text) return res.status(400).json({ status: 'error', message: 'TEKS_KOSONG' });
    await redis.set('announcement', text);
    return res.status(200).json({ status: 'success' });
  }

  if (req.method === 'DELETE') {
    await redis.del('announcement');
    return res.status(200).json({ status: 'success' });
  }

  return res.status(405).json({ status: 'error', message: 'METHOD_SALAH' });
}
