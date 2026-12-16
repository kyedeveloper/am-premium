import { Redis } from '@upstash/redis';

const url = process.env.KV_REST_API_URL;
const token = process.env.KV_REST_API_TOKEN;

if (!url || !token) {
  throw new Error('KV_REST_API_URL / KV_REST_API_TOKEN belum diset');
}

export const redis = new Redis({ url, token });
