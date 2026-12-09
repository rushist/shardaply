export function loginReturnUrl(value: unknown): string {
  if (typeof value !== 'string') return '/company/dashboard';
  try {
    const base = 'http://erp.local';
    const target = new URL(value, base);
    if (value.startsWith('/') && target.origin === base &&
        (target.pathname === '/company' || target.pathname.startsWith('/company/'))) {
      return target.pathname + target.search + target.hash;
    }
  } catch {
    // Invalid return destinations use the dashboard.
  }
  return '/company/dashboard';
}
