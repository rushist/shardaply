import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// Bounded, versioned costs: new hashes use a current scrypt work factor;
// older configured cloud hashes can still be verified during migration.
const CURRENT = [32768, 8, 3] as const;
const LEGACY = [16384, 8, 1] as const;
function parsedHash(value: string) {
  const parts = value.split('$');
  const costs = [CURRENT, LEGACY].find(cost => cost.every((number, index) => parts[index + 1] === String(number)));
  if (parts.length !== 6 || parts[0] !== 'scrypt' || !costs || !/^[A-Za-z0-9_-]{22}$/.test(parts[4]) || !/^[A-Za-z0-9_-]{86}$/.test(parts[5])) return null;
  const salt = Buffer.from(parts[4], 'base64url');
  const key = Buffer.from(parts[5], 'base64url');
  if (salt.length !== 16 || key.length !== 64 || salt.toString('base64url') !== parts[4] || key.toString('base64url') !== parts[5]) return null;
  return { salt, key, costs };
}
export const isPasswordHash = (value: string) => Boolean(parsedHash(value));
const derive = (password: string, salt: Buffer, costs: readonly number[]) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password, salt, 64, { N: costs[0], r: costs[1], p: costs[2], maxmem: 64 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key));
});
export async function hashPassword(password: string): Promise<string> {
  if (!password || password.length > 1024) throw new Error('Enter a password containing 1 to 1024 characters.');
  const salt = randomBytes(16);
  const key = await derive(password, salt, CURRENT);
  return `scrypt$${CURRENT.join('$')}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}
export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  if (!password || password.length > 1024) return false;
  const parsed = parsedHash(encoded);
  return parsed ? timingSafeEqual(await derive(password, parsed.salt, parsed.costs), parsed.key) : false;
}
export function validateNewPassword(password: unknown): asserts password is string {
  if (typeof password !== 'string' || password.length < 12 || password.length > 1024) throw new Error('Use a password containing 12 to 1024 characters.');
}
