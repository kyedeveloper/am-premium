import { redis } from './db.js';

const PREMIUM_DAYS = Number(process.env.PREMIUM_DAYS || 30);

export function isOwner(user) {
  if (!user?.email) return false;
  const owners = (process.env.OWNER_EMAIL || '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  return owners.includes(user.email.toLowerCase());
}

export function isPremium(user) {
  if (!user) return false;
  if (isOwner(user)) return true;
  if (user.plan === 'premium' && Number(user.premiumUntil) > Date.now()) return true;
  return false;
}

// Menerima id ATAU objek user. Kalau objek, diambil .id-nya.
export async function grantPremium(userOrId, days = PREMIUM_DAYS) {
  const id = typeof userOrId === 'string' ? userOrId : userOrId?.id;
  if (!id) throw new Error('grantPremium: id user kosong');

  const raw = await redis.hgetall(`user:${id}`);
  if (!raw || !raw.email) throw new Error('grantPremium: user tidak ditemukan');

  const now = Date.now();
  const base = raw.plan === 'premium' && Number(raw.premiumUntil) > now
    ? Number(raw.premiumUntil)
    : now;
  const until = base + Number(days) * 86400000;

  await redis.hset(`user:${id}`, { plan: 'premium', premiumUntil: String(until) });
  return until;
}
