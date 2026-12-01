'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Script from 'next/script';
import { CheckCircle2, Copy, ExternalLink, Loader2, ShieldAlert, Smartphone } from 'lucide-react';
import type { MetaEmbeddedSignupConfig } from '@/lib/meta/config';

declare global {
  interface Window {
    fbAsyncInit?: () => void;
    FB?: {
      init: (params: {
        appId: string;
        cookie?: boolean;
        autoLogAppEvents: boolean;
        xfbml: boolean;
        version: string;
      }) => void;
      login: (
        callback: (res: { authResponse?: { code?: string }; status?: string }) => void,
        options: Record<string, unknown>
      ) => void;
    };
  }
}

interface SessionPayload {
  wabaId?: string;
  phoneNumberId?: string;
  businessId?: string;
  event?: string;
  currentStep?: string;
}

interface CallbackResult {
  ok?: boolean;
  orgId?: string | null;
  wabaId?: string;
  phoneNumberId?: string | null;
  displayPhoneNumber?: string | null;
  verifiedName?: string | null;
  coexistenceEnabled?: boolean;
  error?: string;
}

export function MetaEmbeddedSignupClient({ config }: { config: MetaEmbeddedSignupConfig }) {
  const [sdkReady, setSdkReady] = useState(false);
  const [isHttps, setIsHttps] = useState(true);
  const [currentOrigin, setCurrentOrigin] = useState<string>('');
  const [coexistence, setCoexistence] = useState(true);
  const [orgName, setOrgName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [sessionInfo, setSessionInfo] = useState<SessionPayload>({});
  const sessionInfoRef = useRef<SessionPayload>({});
  const [authCode, setAuthCode] = useState<string | null>(null);
  const authCodeRef = useRef<string | null>(null);
  const exchangedRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [callbackResult, setCallbackResult] = useState<CallbackResult | null>(null);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setIsHttps(window.location.protocol === 'https:');
    setCurrentOrigin(window.location.origin);

    const handlePostMessage = (event: MessageEvent) => {
      if (
        event.origin !== 'https://www.facebook.com' &&
        event.origin !== 'https://business.facebook.com'
      ) {
        return;
      }
      if (typeof event.data !== 'string') return;
      try {
        const parsed = JSON.parse(event.data) as {
          type?: string;
          event?: string;
          data?: {
            waba_id?: string;
            phone_number_id?: string;
            business_id?: string;
            current_step?: string;
          };
        };
        if (parsed.type === 'WA_EMBEDDED_SIGNUP') {
          const nextSession: SessionPayload = {
            event: parsed.event,
            wabaId: parsed.data?.waba_id,
            phoneNumberId: parsed.data?.phone_number_id,
            businessId: parsed.data?.business_id,
            currentStep: parsed.data?.current_step,
          };
          sessionInfoRef.current = nextSession;
          setSessionInfo(nextSession);

          // If OAuth code arrived slightly before WA_EMBEDDED_SIGNUP postMessage, auto-complete now
          if (authCodeRef.current && nextSession.wabaId && !exchangedRef.current) {
            exchangedRef.current = true;
            void completeServerOnboarding(authCodeRef.current, nextSession);
          }
        }
      } catch {
        // Ignore non-JSON postMessages from unrelated frames
      }
    };

    window.addEventListener('message', handlePostMessage);
    if (window.FB) {
      initFacebookSdk();
    }
    return () => window.removeEventListener('message', handlePostMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hostedUrl = useMemo(() => {
    const extras: Record<string, unknown> = {
      sessionInfoVersion: config.sessionInfoVersion,
      version: config.embeddedSignupVersion,
    };
    if (coexistence) {
      extras.featureType = 'whatsapp_business_app_onboarding';
    }
    const qs = new URLSearchParams({
      app_id: config.appId,
      config_id: config.configId,
      extras: JSON.stringify(extras),
    });
    return `https://business.facebook.com/messaging/whatsapp/onboard/?${qs.toString()}`;
  }, [config, coexistence]);

  const initFacebookSdk = () => {
    window.fbAsyncInit = () => {
      window.FB?.init({
        appId: config.appId,
        cookie: true,
        autoLogAppEvents: true,
        xfbml: true,
        version: config.graphApiVersion,
      });
      setSdkReady(true);
    };
    if (window.FB) {
      window.fbAsyncInit();
    }
  };

  const handleFbLoginCallback = (response: { authResponse?: { code?: string }; status?: string }) => {
    const code = response.authResponse?.code;
    if (!code) {
      setCallbackResult({
        error: `Popup closed or authorization denied (status: ${response.status ?? 'unknown'}).`,
      });
      return;
    }
    authCodeRef.current = code;
    setAuthCode(code);

    const latestSession = sessionInfoRef.current;
    if (!latestSession.wabaId) {
      return;
    }

    if (!exchangedRef.current) {
      exchangedRef.current = true;
      void completeServerOnboarding(code, latestSession);
    }
  };

  const launchEmbeddedSignup = () => {
    if (!window.FB) {
      setCallbackResult({ error: 'Facebook SDK is not loaded yet. Disable ad-blockers and refresh.' });
      return;
    }
    setCallbackResult(null);
    setSeedMessage(null);
    exchangedRef.current = false;
    authCodeRef.current = null;
    sessionInfoRef.current = {};

    const extras: Record<string, unknown> = {
      setup: {},
      sessionInfoVersion: config.sessionInfoVersion,
      version: config.embeddedSignupVersion,
    };
    if (coexistence) {
      extras.featureType = 'whatsapp_business_app_onboarding';
    }

    try {
      window.FB.login(handleFbLoginCallback, {
        config_id: config.configId,
        response_type: 'code',
        override_default_response_type: true,
        extras,
      });
    } catch (err) {
      setCallbackResult({
        error: err instanceof Error ? err.message : 'Failed to open Meta Embedded Signup popup.',
      });
    }
  };

  const completeServerOnboarding = async (code: string, session: SessionPayload) => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/meta/embedded-signup/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          wabaId: session.wabaId,
          phoneNumberId: session.phoneNumberId,
          businessId: session.businessId,
          orgName: orgName.trim() || undefined,
          ownerName: ownerName.trim() || undefined,
          ownerPhone: ownerPhone.trim() || undefined,
        }),
      });
      const json = (await res.json()) as CallbackResult;
      setCallbackResult(json);
    } catch (err) {
      setCallbackResult({ error: err instanceof Error ? err.message : 'Network error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSeedTemplates = async () => {
    if (!callbackResult?.wabaId) return;
    setSeeding(true);
    setSeedMessage(null);
    try {
      const res = await fetch('/api/meta/templates/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orgId: callbackResult.orgId ?? undefined,
          wabaId: callbackResult.wabaId,
          dryRun: false,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; submitted?: number; error?: string };
      if (!res.ok) {
        setSeedMessage(`Failed: ${data.error ?? 'Check META_APP_SECRET / token'}`);
      } else {
        setSeedMessage(`Submitted ${data.submitted ?? 15} EN/TA Utility templates to WABA ${callbackResult.wabaId}.`);
      }
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : 'Seed request failed');
    } finally {
      setSeeding(false);
    }
  };

  const copyHostedUrl = async () => {
    await navigator.clipboard.writeText(hostedUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <Script
        src="https://connect.facebook.net/en_US/sdk.js"
        strategy="afterInteractive"
        onLoad={initFacebookSdk}
      />

      {!isHttps && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-[var(--overdue-amber-soft)] p-4 text-xs text-[var(--overdue-amber)]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <strong>HTTPS Required for Meta JS SDK:</strong> Meta&apos;s <code className="font-mono-num">FB.login</code>{' '}
            blocks plain <code className="font-mono-num">http://localhost</code>. Expose this port via Cloudflare Tunnel
            or ngrok and add the HTTPS domain under <em>App Dashboard → Allowed Domains for JavaScript SDK</em>.
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Merchant Onboarding Form + SDK Launcher */}
        <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6">
          <h2 className="text-base font-bold text-[var(--deep-ink)]">
            1. Launch Embedded Signup {config.embeddedSignupVersion.toUpperCase()}
          </h2>
          <p className="mt-1 text-xs text-[var(--muted-ink)]">
            App ID <code className="font-mono-num">{config.appId}</code> · Config{' '}
            <code className="font-mono-num">{config.configId}</code>
          </p>
          {currentOrigin && (
            <p className="mt-1.5 rounded bg-[var(--ledger-paper)] px-2.5 py-1 text-[11px] text-[var(--muted-ink)]">
              Whitelist in Meta JS SDK Allowed Domains:{' '}
              <code className="font-mono-num font-semibold text-[var(--deep-ink)]">{currentOrigin}</code>
            </p>
          )}

          <div className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-[var(--deep-ink)]">
                Distributor / Business Name
              </label>
              <input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-sm focus:border-[var(--deep-ink)] focus:outline-none"
                placeholder="e.g. Madurai Agro Traders"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[var(--deep-ink)]">Owner Name</label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-sm focus:border-[var(--deep-ink)] focus:outline-none"
                  placeholder="Optional"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--deep-ink)]">Owner Phone</label>
                <input
                  type="text"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-sm focus:border-[var(--deep-ink)] focus:outline-none"
                  placeholder="+91 98..."
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] p-3">
              <input
                type="checkbox"
                checked={coexistence}
                onChange={(e) => setCoexistence(e.target.checked)}
                className="mt-0.5 accent-[var(--settled-emerald)]"
              />
              <span className="text-xs leading-relaxed text-[var(--deep-ink)]">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Smartphone className="h-3.5 w-3.5 text-[var(--settled-emerald)]" />
                  Enable WhatsApp Business App Coexistence
                </span>
                <br />
                <span className="text-[var(--muted-ink)]">
                  Lets the distributor keep using WhatsApp Business on their mobile phone while Cloud API sends
                  automated reminders on the same number.
                </span>
              </span>
            </label>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!sdkReady || submitting}
              onClick={launchEmbeddedSignup}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--settled-emerald)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {sdkReady ? 'Connect WhatsApp via FB SDK' : 'Loading Meta SDK...'}
            </button>

            {authCode && sessionInfo.wabaId && !callbackResult?.ok && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => completeServerOnboarding(authCode, sessionInfo)}
                className="rounded-lg border border-[var(--deep-ink)] px-3 py-2 text-xs font-semibold text-[var(--deep-ink)]"
              >
                Retry Server Token Exchange
              </button>
            )}
          </div>
        </div>

        {/* Right: Hosted URL + Live Callback State */}
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6">
            <h2 className="text-base font-bold text-[var(--deep-ink)]">2. Hosted Onboarding Link (Remote Setup)</h2>
            <p className="mt-1 text-xs text-[var(--muted-ink)]">
              Matches your Meta Builder URL. Append <code className="font-mono-num">&amp;state=...</code> &amp;
              configure your OAuth Redirect URI if sending to a client remotely.
            </p>
            <div className="mt-3 rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] p-3 font-mono-num text-[11px] break-all text-[var(--deep-ink)]">
              {hostedUrl}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={copyHostedUrl}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ledger-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--ledger-paper)]"
              >
                <Copy className="h-3.5 w-3.5" />
                {copied ? 'Copied URL' : 'Copy Link'}
              </button>
              <a
                href={hostedUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ledger-border)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--ledger-paper)]"
              >
                Open in New Tab
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6">
            <h3 className="text-sm font-bold text-[var(--deep-ink)]">Live Session &amp; Asset Status</h3>
            <dl className="mt-3 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-[var(--muted-ink)]">Event</dt>
                <dd className="font-mono-num">{sessionInfo.event ?? 'Waiting for popup...'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--muted-ink)]">WABA ID</dt>
                <dd className="font-mono-num">{callbackResult?.wabaId ?? sessionInfo.wabaId ?? '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--muted-ink)]">Phone Number ID</dt>
                <dd className="font-mono-num">{callbackResult?.phoneNumberId ?? sessionInfo.phoneNumberId ?? '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--muted-ink)]">Coexistence Active</dt>
                <dd className="font-mono-num">
                  {callbackResult?.coexistenceEnabled === undefined
                    ? '—'
                    : callbackResult.coexistenceEnabled
                      ? 'YES (Mobile + Cloud API)'
                      : 'NO (Pure Cloud API)'}
                </dd>
              </div>
            </dl>

            {callbackResult?.error && (
              <p className="mt-3 rounded-lg bg-[var(--overdue-amber-soft)] p-2.5 text-xs text-[var(--broken-crimson)]">
                {callbackResult.error}
              </p>
            )}

            {callbackResult?.ok && (
              <div className="mt-4 space-y-2 rounded-lg bg-[var(--settled-emerald-soft)] p-3 text-xs text-[var(--settled-emerald)]">
                <div className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4" />
                  WABA Connected &amp; Subscribed ({callbackResult.displayPhoneNumber ?? callbackResult.wabaId})
                </div>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedTemplates}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--settled-emerald)] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {seeding && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Seed 15 EN/TA Utility Templates Now
                </button>
                {seedMessage && <p className="text-[var(--deep-ink)]">{seedMessage}</p>}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
