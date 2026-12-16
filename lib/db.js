import { Redis } from '@upstash/redis';

const url = process.env.KV_REST_API_URL;
const token = process.env.KV_REST_API_TOKEN;

if (!url || !token) {
  throw new Error('KV_REST_API_URL / KV_REST_API_TOKEN belum diset');
}

export const redis = new Redis({ url, token });

export const K = {
  user: id => `user:${id}`,
  email: e => `email:${e}`,
  key: k => `key:${k}`,
  quota: (id, day) => `quota:${id}:${day}`,
  globalQuota: day => `quota:global:${day}`,
  acts: id => `acts:${id}`,
  allUsers: 'users:all',
  rl: (p, ip) => `rl:${p}:${ip}`,
};

export const db = {
  get: k => redis.get(k),
  set: (k, v) => redis.set(k, v),
  del: k => redis.del(k),
  incr: k => redis.incr(k),
  expire: (k, s) => redis.expire(k, s),
  sadd: (k, m) => redis.sadd(k, m),
  smembers: k => redis.smembers(k),
  scard: k => redis.scard(k),
  hset: (k, o) => redis.hset(k, o),
  hgetall: k => redis.hgetall(k),
  lpush: (k, v) => redis.lpush(k, v),
  ltrim: (k, a, b) => redis.ltrim(k, a, b),
};

export async function getUserById(id) {
  if (!id) return null;
  const u = await redis.hgetall(K.user(id));
  if (!u || !u.id) return null;
  u.premiumUntil = Number(u.premiumUntil || 0);
  u.createdAt = Number(u.createdAt || 0);
  return u;
}

export async function saveUser(u) {
  if (!u?.id) return;
  await redis.hset(K.user(u.id), {
    id: u.id,
    email: u.email,
    pw: u.pw || '',
    plan: u.plan || 'free',
    premiumUntil: String(u.premiumUntil || 0),
    apiKey: u.apiKey || '',
    createdAt: String(u.createdAt || Date.now()),
  });
  }
