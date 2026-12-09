export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return;
  const { isCloudMode, sessionSecret } = await import('./lib/cloudAuth');
  sessionSecret();
  if (!isCloudMode()) {
    const { migrateLocalPasswords } = await import('./lib/localPasswords');
    await migrateLocalPasswords();
  }
}
