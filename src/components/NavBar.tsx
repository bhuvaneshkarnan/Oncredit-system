'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  CheckSquare,
  FileSpreadsheet,
  LayoutGrid,
  ListOrdered,
  LogIn,
  LogOut,
  MessageSquareCode,
  QrCode,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { authClient } from '@/lib/auth-client';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: LayoutGrid },
  { href: '/dashboard', label: 'Dashboard', icon: BarChart3 },
  { href: '/chase-today', label: 'Chase Today', icon: ListOrdered },
  { href: '/customers', label: 'Customers', icon: Users },
  { href: '/approvals', label: 'Approvals', icon: CheckSquare },
  { href: '/consent', label: 'Consent QR', icon: QrCode },
  { href: '/imports', label: 'Import', icon: FileSpreadsheet },
  { href: '/onboarding/whatsapp', label: 'WhatsApp', icon: ShieldCheck },
  { href: '/templates', label: 'Templates', icon: MessageSquareCode },
  { href: '/settings', label: 'Settings', icon: Settings },
];

interface MeResponse {
  authenticated?: boolean;
  needsOrgSetup?: boolean;
  staff?: { name: string; role: string };
  organization?: { name: string };
}

export function NavBar() {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/org/me')
      .then((r) => r.json())
      .then((d: MeResponse) => {
        if (active) setMe(d);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);

  const handleSignOut = async () => {
    await authClient.signOut();
    setMe({ authenticated: false });
    router.push('/login');
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--ledger-border)] bg-[var(--card-surface)]/95 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--deep-ink)] text-xs font-bold tracking-tight text-white">
            BL
          </div>
          <div>
            <div className="font-display text-sm font-bold leading-tight text-[var(--deep-ink)]">
              Bold Labs OnCredit
            </div>
            <div className="text-[11px] text-[var(--muted-ink)]">
              {me?.organization?.name ?? 'Meta Tech Partner · Collections MVP'}
            </div>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--deep-ink)] text-white'
                    : 'text-[var(--muted-ink)] hover:bg-[var(--ledger-paper)] hover:text-[var(--deep-ink)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {me?.authenticated && me.staff ? (
            <div className="flex items-center gap-2">
              <span className="hidden rounded-full border border-[var(--ledger-border)] bg-[var(--ledger-paper)] px-2.5 py-1 text-[11px] font-medium text-[var(--deep-ink)] sm:inline-flex">
                {me.staff.name} · <span className="ml-1 uppercase text-[var(--settled-emerald)]">{me.staff.role}</span>
              </span>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--ledger-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--muted-ink)] hover:bg-[var(--ledger-paper)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--deep-ink)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <LogIn className="h-3.5 w-3.5" />
              {me?.needsOrgSetup ? 'Complete Setup' : 'Sign In'}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
