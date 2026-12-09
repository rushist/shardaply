import { isPasswordHash } from '../src/lib/password';

/** Fail before a cloud deploy can accidentally start in laptop/SQLite mode. */
export function checkCloudDeployment(environment: Record<string, string | undefined>) {
  const errors: string[] = [];
  if (environment.ERP_SERVER_MODE !== 'cloud') errors.push('Set ERP_SERVER_MODE=cloud in Netlify for Builds and Functions.');
  for (const key of ['AUTH_SECRET', 'ERP_SYNC_TOKEN'] as const) {
    const value = environment[key] || '';
    if (value.length < 32 || /REPLACE_|YOUR_|EXAMPLE/i.test(value)) errors.push(`Set ${key} to a new random secret of at least 32 characters.`);
  }
  if (environment.AUTH_SECRET && environment.AUTH_SECRET === environment.ERP_SYNC_TOKEN) errors.push('AUTH_SECRET and ERP_SYNC_TOKEN must be different secrets.');
  if (!environment.ERP_CLOUD_USERNAME?.trim()) errors.push('Set ERP_CLOUD_USERNAME for cloud sign-in.');
  if (!isPasswordHash(environment.ERP_CLOUD_PASSWORD_HASH || '')) errors.push('Set ERP_CLOUD_PASSWORD_HASH to the complete scrypt hash, without altering its dollar signs.');
  try {
    const url = new URL(environment.ERP_SYNC_DATABASE_URL || '');
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.username || !url.password ||
      !['require', 'verify-ca', 'verify-full'].includes(url.searchParams.get('sslmode') || '') || /localhost|YOUR-|\.example$/i.test(url.hostname)) throw new Error();
  } catch { errors.push('Set ERP_SYNC_DATABASE_URL to the real PostgreSQL URL with sslmode=require (or stricter).'); }
  return errors;
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('/check-cloud-deployment.ts')) {
  const errors = checkCloudDeployment(process.env);
  if (errors.length) {
    console.error(`Cloud deployment is not configured:\n${errors.map(error => `- ${error}`).join('\n')}`);
    process.exitCode = 1;
  } else console.log('Cloud mode, PostgreSQL TLS, owner sign-in and separate secrets are configured. Values are hidden.');
}
