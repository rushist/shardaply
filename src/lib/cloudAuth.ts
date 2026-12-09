import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { hashPassword, isPasswordHash, validateNewPassword, verifyPassword } from './password';

export class CloudAuthConfigurationError extends Error {}

export function isCloudMode() { return process.env.ERP_SERVER_MODE === 'cloud'; }

export function sessionSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret !== undefined) {
    if (secret.length < 32 || secret === 'erp_plywood_secret_salt_key_2026') throw new CloudAuthConfigurationError('AUTH_SECRET must contain at least 32 random characters.');
    return secret;
  }
  if (isCloudMode()) throw new CloudAuthConfigurationError('Cloud sign-in requires an AUTH_SECRET containing at least 32 random characters.');
  const filename = path.resolve(process.cwd(), '.erp-auth-secret');
  try {
    // Exclusive creation lets the web process and laptop helper safely start together.
    try { writeFileSync(filename, randomBytes(48).toString('base64url'), { flag: 'wx', mode: 0o600 }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    const persisted = readFileSync(filename, 'utf8').trim();
    if (!/^[A-Za-z0-9_-]{64}$/.test(persisted)) throw new Error('Invalid local signing key.');
    return persisted;
  } catch {
    throw new CloudAuthConfigurationError('The laptop signing key could not be read. Restore .erp-auth-secret or configure a strong AUTH_SECRET.');
  }
}

/** Shared password hashing for local accounts and the configured cloud owner. */
export async function hashCloudPassword(password: string) {
  validateNewPassword(password);
  return hashPassword(password);
}

export async function authenticateCloudUser(username: string, password: string) {
  sessionSecret();
  const configuredUsername = process.env.ERP_CLOUD_USERNAME?.trim();
  const encodedHash = process.env.ERP_CLOUD_PASSWORD_HASH;
  const encoded = encodedHash && isPasswordHash(encodedHash);
  if (!configuredUsername || !encoded) {
    throw new CloudAuthConfigurationError('Cloud sign-in requires ERP_CLOUD_USERNAME and a valid ERP_CLOUD_PASSWORD_HASH.');
  }
  if (password.length > 1024) return null;
  const usernameHash = createHash('sha256').update(username).digest();
  const expectedUsernameHash = createHash('sha256').update(configuredUsername).digest();
  const passwordMatches = await verifyPassword(password, encodedHash!);
  const usernameMatches = timingSafeEqual(usernameHash, expectedUsernameHash);
  if (!passwordMatches || !usernameMatches) return null;
  return {
    id: 'cloud-owner', username: configuredUsername,
    name: process.env.ERP_CLOUD_NAME?.trim() || configuredUsername,
    role: 'Super Admin', email: null, status: 'Active',
  };
}
