export interface MetaEmbeddedSignupConfig {
  appId: string;
  configId: string;
  graphApiVersion: string;
  embeddedSignupVersion: 'v4' | 'v5';
  sessionInfoVersion: '3';
}

export function getPublicMetaConfig(): MetaEmbeddedSignupConfig {
  return {
    appId: process.env.NEXT_PUBLIC_META_APP_ID ?? '966476346452663',
    configId: process.env.NEXT_PUBLIC_META_CONFIG_ID ?? '2164202260830085',
    graphApiVersion: process.env.META_GRAPH_API_VERSION ?? 'v21.0',
    embeddedSignupVersion:
      (process.env.NEXT_PUBLIC_META_EMBEDDED_SIGNUP_VERSION as 'v4' | 'v5' | undefined) ?? 'v4',
    sessionInfoVersion: '3',
  };
}

/**
 * Builds Meta's Hosted Embedded Signup v4 URL (mirrors the dashboard builder URL)
 * with optional Coexistence featureType and CSRF state token.
 */
export function buildHostedEmbeddedSignupUrl(options?: {
  coexistence?: boolean;
  state?: string;
  redirectUri?: string;
}): string {
  const cfg = getPublicMetaConfig();
  const extras: Record<string, unknown> = {
    sessionInfoVersion: cfg.sessionInfoVersion,
    version: cfg.embeddedSignupVersion,
  };

  if (options?.coexistence) {
    extras.featureType = 'whatsapp_business_app_onboarding';
  }

  const params = new URLSearchParams({
    app_id: cfg.appId,
    config_id: cfg.configId,
    extras: JSON.stringify(extras),
  });

  if (options?.state) params.set('state', options.state);
  if (options?.redirectUri) params.set('redirect_uri', options.redirectUri);

  return `https://business.facebook.com/messaging/whatsapp/onboard/?${params.toString()}`;
}
