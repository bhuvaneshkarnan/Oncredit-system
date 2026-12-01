/**
 * Resolves the canonical HTTPS base URL cleanly across local dev, custom domains,
 * and automatic Vercel deployments (Preview & Production).
 */
export function getBaseAppUrl(): string {
  const explicit =
    process.env.NEXT_PUBLIC_APP_URL && !process.env.NEXT_PUBLIC_APP_URL.includes('localhost')
      ? process.env.NEXT_PUBLIC_APP_URL
      : null;
  if (explicit) return explicit.replace(/\/$/, '');

  if (process.env.BETTER_AUTH_URL && !process.env.BETTER_AUTH_URL.includes('localhost')) {
    return process.env.BETTER_AUTH_URL.replace(/\/$/, '');
  }

  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }

  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }

  return (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
}

export function getPayBaseUrl(): string {
  if (
    process.env.NEXT_PUBLIC_PAY_BASE_URL &&
    !process.env.NEXT_PUBLIC_PAY_BASE_URL.includes('pay.boldlabs.in')
  ) {
    return process.env.NEXT_PUBLIC_PAY_BASE_URL.replace(/\/$/, '');
  }
  return getBaseAppUrl();
}

export function getTrustedAuthOrigins(): string[] {
  const origins = new Set<string>([
    getBaseAppUrl(),
    'http://localhost:3000',
    'https://*.vercel.app',
    'https://*.ngrok-free.dev',
  ]);
  if (process.env.VERCEL_URL) origins.add(`https://${process.env.VERCEL_URL}`);
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    origins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }
  if (process.env.NEXT_PUBLIC_APP_URL) origins.add(process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, ''));
  return Array.from(origins);
}
