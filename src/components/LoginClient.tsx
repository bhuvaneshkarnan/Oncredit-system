'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Mail, Phone, Building2 } from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import { normalizeIndianPhone } from '@/lib/format';

type AuthMode = 'otp' | 'email';

export function LoginClient() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('otp');
  const [isRegister, setIsRegister] = useState(false);

  // Email/Password state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // WhatsApp OTP state
  const [phoneInput, setPhoneInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');

  // Workspace bootstrap state
  const [needsOrgSetup, setNeedsOrgSetup] = useState(false);
  const [businessName, setBusinessName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [upiId, setUpiId] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const checkSessionState = async () => {
    const res = await fetch('/api/org/me');
    const data = (await res.json()) as {
      authenticated?: boolean;
      needsOrgSetup?: boolean;
      user?: { phoneNumber?: string | null };
    };
    if (data.authenticated && !data.needsOrgSetup) {
      router.push('/customers');
      router.refresh();
      return;
    }
    if (data.authenticated && data.needsOrgSetup) {
      // Try auto-linking pre-invited staff first
      const linkRes = await fetch('/api/org/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (linkRes.ok) {
        router.push('/customers');
        router.refresh();
        return;
      }
      if (data.user?.phoneNumber) setOwnerPhone(data.user.phoneNumber);
      setNeedsOrgSetup(true);
    }
  };

  useEffect(() => {
    void checkSessionState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const normalized = normalizeIndianPhone(phoneInput);
    if (!normalized) {
      setError('Enter a valid 10-digit Indian mobile number.');
      return;
    }

    setLoading(true);
    try {
      const e164 = `+${normalized}`;
      const { error: otpErr } = await authClient.phoneNumber.sendOtp({ phoneNumber: e164 });
      if (otpErr) {
        setError(otpErr.message ?? 'Could not send OTP');
      } else {
        setOtpSent(true);
        setInfo(`6-digit OTP sent to ${e164} via WhatsApp (check server logs in local dev).`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const normalized = normalizeIndianPhone(phoneInput);
    if (!normalized) {
      setError('Invalid phone number.');
      return;
    }
    setLoading(true);
    try {
      const { error: verifyErr } = await authClient.phoneNumber.verify({
        phoneNumber: `+${normalized}`,
        code: otpCode.trim(),
      });
      if (verifyErr) {
        setError(verifyErr.message ?? 'Invalid or expired OTP');
      } else {
        await checkSessionState();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (isRegister) {
        const { error: regErr } = await authClient.signUp.email({
          name: name.trim() || 'Distributor Owner',
          email: email.trim(),
          password,
        });
        if (regErr) {
          setError(regErr.message ?? 'Registration failed');
          return;
        }
      } else {
        const { error: loginErr } = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (loginErr) {
          setError(loginErr.message ?? 'Invalid email or password');
          return;
        }
      }
      await checkSessionState();
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrapOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/org/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName,
          ownerPhone: ownerPhone || undefined,
          upiId: upiId || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Failed to create distributor workspace');
      } else {
        router.push('/imports');
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  };

  if (needsOrgSetup) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6">
        <div className="flex items-center gap-2 text-[var(--settled-emerald)]">
          <Building2 className="h-5 w-5" />
          <span className="text-xs font-bold uppercase tracking-wider">1-Step Workspace Setup</span>
        </div>
        <h1 className="mt-2 text-lg font-bold text-[var(--deep-ink)]">Set Up Your Distributor Account</h1>
        <p className="mt-1 text-xs text-[var(--muted-ink)]">
          Creates your multi-tenant workspace with default reminder offsets (-2, 0, +3, +7, +15, +30) and 14-day
          Approval Mode enabled.
        </p>

        <form onSubmit={handleBootstrapOrg} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-medium">Business / Distributor Name *</label>
            <input
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g. Madurai Agro Traders"
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Owner WhatsApp / Mobile *</label>
            <input
              required
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Merchant UPI ID (Day-1 Payment Fallback)</label>
            <input
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="maduraiagro@icici"
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-sm"
            />
          </div>
          {error && <p className="text-xs text-[var(--broken-crimson)]">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--settled-emerald)] px-4 py-2.5 text-sm font-semibold text-white"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Workspace &amp; Continue
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-xl border border-[var(--ledger-border)] bg-[var(--card-surface)] p-6">
      <h1 className="text-lg font-bold text-[var(--deep-ink)]">Sign In to Bold Labs OnCredit</h1>
      <p className="mt-1 text-xs text-[var(--muted-ink)]">
        Owners, Accountants, and Salesmen access role-scoped customer &amp; collection screens.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg bg-[var(--ledger-paper)] p-1">
        <button
          type="button"
          onClick={() => {
            setMode('otp');
            setError(null);
          }}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold ${
            mode === 'otp' ? 'bg-[var(--card-surface)] text-[var(--deep-ink)] shadow-sm' : 'text-[var(--muted-ink)]'
          }`}
        >
          <Phone className="h-3.5 w-3.5" />
          WhatsApp OTP
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('email');
            setError(null);
          }}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold ${
            mode === 'email' ? 'bg-[var(--card-surface)] text-[var(--deep-ink)] shadow-sm' : 'text-[var(--muted-ink)]'
          }`}
        >
          <Mail className="h-3.5 w-3.5" />
          Email &amp; Password
        </button>
      </div>

      {error && (
        <div className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs text-[var(--broken-crimson)]">{error}</div>
      )}
      {info && (
        <div className="mt-3 rounded-lg bg-[var(--settled-emerald-soft)] p-2.5 text-xs text-[var(--settled-emerald)]">
          {info}
        </div>
      )}

      {mode === 'otp' ? (
        !otpSent ? (
          <form onSubmit={handleSendOtp} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium">Mobile Number (India +91)</label>
              <input
                type="tel"
                required
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="98765 43210"
                className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--settled-emerald)] px-4 py-2.5 text-sm font-semibold text-white"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Send WhatsApp OTP
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium">Enter 6-digit OTP</label>
              <input
                type="text"
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="123456"
                className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-sm font-mono-num tracking-widest"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--settled-emerald)] px-4 py-2.5 text-sm font-semibold text-white"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Verify &amp; Sign In
            </button>
            <button
              type="button"
              onClick={() => setOtpSent(false)}
              className="w-full text-center text-xs text-[var(--muted-ink)] underline"
            >
              Change phone number
            </button>
          </form>
        )
      ) : (
        <form onSubmit={handleEmailAuth} className="mt-4 space-y-3">
          {isRegister && (
            <div>
              <label className="block text-xs font-medium">Your Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Karthik Raja"
                className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-sm"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@maduraiagro.in"
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 8 characters"
              className="mt-1 w-full rounded-lg border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--settled-emerald)] px-4 py-2.5 text-sm font-semibold text-white"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {isRegister ? 'Create Account' : 'Sign In'}
          </button>
          <button
            type="button"
            onClick={() => setIsRegister((v) => !v)}
            className="w-full text-center text-xs text-[var(--muted-ink)] underline"
          >
            {isRegister ? 'Already have an account? Sign in' : 'New distributor? Create an account'}
          </button>
        </form>
      )}
    </div>
  );
}
