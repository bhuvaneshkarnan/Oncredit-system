'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowUpDown,
  Bell,
  ChevronDown,
  CreditCard,
  FileText,
  Home,
  LogIn,
  LogOut,
  Mail,
  Menu,
  PieChart,
  Settings,
  Wallet,
  X,
} from 'lucide-react';
import { authClient } from '@/lib/auth-client';

interface MeResponse {
  authenticated?: boolean;
  needsOrgSetup?: boolean;
  staff?: { name: string; role: string };
  organization?: { name: string };
  badges?: { pendingApprovalsCount: number; openAlertsCount: number };
}

function BrandEmblem() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path
        d="M16 4C9.373 4 4 9.373 4 16C4 22.627 9.373 28 16 28"
        stroke="#ea5838"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path
        d="M16 4C20.9 4 25.11 6.937 26.97 11.15"
        stroke="#f59e0b"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path
        d="M16 28C21.84 28 26.71 23.83 27.78 18.3"
        stroke="#118c7d"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path
        d="M16 9.2C12.244 9.2 9.2 12.244 9.2 16C9.2 19.756 12.244 22.8 16 22.8C18.92 22.8 21.41 20.96 22.37 18.38H16"
        stroke="#111827"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function getInitials(name?: string | null): string {
  if (!name) return 'BL';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [opsExpanded, setOpsExpanded] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const isStandalone = pathname.startsWith('/p/') || pathname === '/login';

  useEffect(() => {
    setMobileOpen(false);
    setProfileMenuOpen(false);
  }, [pathname]);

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

  if (isStandalone) {
    return (
      <div className="min-h-screen bg-[var(--canvas-slate)] px-4 py-8">
        <div className="mx-auto max-w-5xl">{children}</div>
      </div>
    );
  }

  const approvalsCount = me?.badges?.pendingApprovalsCount ?? 0;
  const alertsCount = me?.badges?.openAlertsCount ?? 0;

  const mainMenu = [
    { href: '/dashboard', label: 'Home', icon: Home },
    {
      href: '/approvals',
      label: 'Messages',
      icon: FileText,
      badge: approvalsCount > 0 ? approvalsCount : null,
    },
    { href: '/chase-today', label: 'Chase Today', icon: ArrowUpDown },
    {
      href: '/customers',
      label: 'Customers',
      icon: CreditCard,
      badge: alertsCount > 0 ? alertsCount : null,
    },
    { href: '/consent', label: 'Consent QR', icon: PieChart },
  ];

  const subMenu = [
    { href: '/imports', label: 'ERP Imports' },
    { href: '/onboarding/whatsapp', label: 'WhatsApp' },
    { href: '/templates', label: 'Templates' },
    { href: '/', label: 'Readiness' },
  ];

  const isLinkActive = (href: string) =>
    href === '/'
      ? pathname === '/'
      : pathname === href || pathname.startsWith(`${href}/`);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white px-5 py-6">
      <div>
        {/* Brand */}
        <Link href="/dashboard" className="flex items-center gap-3 px-2">
          <BrandEmblem />
          <div className="flex flex-col">
            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#111827] leading-tight">
              BOLD LABS
            </span>
            <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#6b7280] leading-tight">
              ONCREDIT
            </span>
          </div>
        </Link>

        {/* Main Menu */}
        <div className="mt-8">
          <div className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#9ca3af]">
            Main Menu
          </div>
          <nav className="mt-3 space-y-1">
            {mainMenu.map((item) => {
              const Icon = item.icon;
              const active = isLinkActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] transition-colors ${
                    active
                      ? 'font-semibold text-[#111827]'
                      : 'font-medium text-[#6b7280] hover:bg-[#f7f8fa] hover:text-[#111827]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {item.href === '/dashboard' && active ? (
                      <Home className="h-[17px] w-[17px] fill-[#111827] text-[#111827]" strokeWidth={1.75} />
                    ) : (
                      <Icon
                        className={`h-[17px] w-[17px] ${
                          active ? 'text-[#111827]' : 'text-[#6b7280] group-hover:text-[#111827]'
                        }`}
                        strokeWidth={active ? 2.1 : 1.7}
                      />
                    )}
                    <span>{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#118c7d] px-1.5 text-[10px] font-semibold text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Account Management */}
        <div className="mt-7">
          <div className="px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#9ca3af]">
            Account Management
          </div>
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setOpsExpanded((v) => !v)}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] font-medium text-[#374151] hover:bg-[#f7f8fa]"
            >
              <span className="flex items-center gap-3">
                <Wallet className="h-[17px] w-[17px] text-[#374151]" strokeWidth={1.75} />
                <span>Activity</span>
              </span>
              <ChevronDown
                className={`h-4 w-4 text-[#6b7280] transition-transform ${opsExpanded ? '' : '-rotate-90'}`}
                strokeWidth={1.75}
              />
            </button>

            {opsExpanded ? (
              <div className="mt-1 space-y-1 pl-9">
                {subMenu.map((sub) => {
                  const active = isLinkActive(sub.href);
                  return (
                    <Link
                      key={sub.href}
                      href={sub.href}
                      className={`block rounded-md px-2 py-1.5 text-[13px] transition-colors ${
                        active
                          ? 'font-semibold text-[#111827]'
                          : 'font-medium text-[#6b7280] hover:text-[#111827]'
                      }`}
                    >
                      {sub.label}
                    </Link>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="mt-8 space-y-1 pt-4">
        <Link
          href="/settings"
          className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13.5px] transition-colors ${
            isLinkActive('/settings')
              ? 'font-semibold text-[#111827]'
              : 'font-medium text-[#6b7280] hover:bg-[#f7f8fa] hover:text-[#111827]'
          }`}
        >
          <Settings className="h-[17px] w-[17px]" strokeWidth={1.75} />
          <span>Settings</span>
        </Link>

        {me?.authenticated ? (
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-[13.5px] font-medium text-[#6b7280] transition-colors hover:bg-[#f7f8fa] hover:text-[#111827]"
          >
            <LogOut className="h-[17px] w-[17px]" strokeWidth={1.75} />
            <span>Logout</span>
          </button>
        ) : (
          <Link
            href="/login"
            className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13.5px] font-medium text-[#6b7280] transition-colors hover:bg-[#f7f8fa] hover:text-[#111827]"
          >
            <LogIn className="h-[17px] w-[17px]" strokeWidth={1.75} />
            <span>{me?.needsOrgSetup ? 'Complete Setup' : 'Sign In'}</span>
          </Link>
        )}
      </div>
    </div>
  );

  const staffDisplayName = me?.authenticated && me.staff
    ? me.staff.name
    : me?.needsOrgSetup
      ? 'Complete Setup'
      : 'Owner Account';

  return (
    <div className="min-h-screen bg-[var(--canvas-slate)] lg:px-6 lg:py-4">
      <div className="mx-auto flex min-h-screen max-w-[1360px] overflow-hidden bg-white lg:min-h-[calc(100vh-2rem)] lg:rounded-[22px] lg:border lg:border-[#e6eaef] lg:shadow-[0_24px_64px_rgba(15,23,42,0.08)]">
        {/* Desktop Sidebar */}
        <aside className="hidden w-[216px] shrink-0 border-r border-[#f1f3f6] lg:block print:hidden">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen ? (
          <div className="fixed inset-0 z-50 flex lg:hidden print:hidden">
            <div
              className="fixed inset-0 bg-black/25 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative z-10 h-full w-[250px] bg-white shadow-xl">
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileOpen(false)}
                className="absolute right-3 top-4 rounded-full p-1.5 text-[#6b7280] hover:bg-[#f3f4f6]"
              >
                <X className="h-4 w-4" />
              </button>
              {sidebarContent}
            </aside>
          </div>
        ) : null}

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col bg-white">
          {/* Top Bar */}
          <header className="flex h-[58px] shrink-0 items-center justify-between border-b border-[#f1f3f6] px-5 sm:px-7 lg:justify-end print:hidden">
            <div className="flex items-center gap-3 lg:hidden">
              <button
                type="button"
                aria-label="Open navigation"
                onClick={() => setMobileOpen(true)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#e5e7eb] text-[#374151]"
              >
                <Menu className="h-4 w-4" />
              </button>
              <Link href="/dashboard" className="flex items-center gap-2">
                <BrandEmblem />
                <span className="text-xs font-bold tracking-wide text-[#111827]">ONCREDIT</span>
              </Link>
            </div>

            <div className="relative flex items-center gap-3">
              <Link
                href="/approvals"
                title="Approvals & Batches"
                className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[#f5f6f8] text-[#374151] transition-colors hover:bg-[#eceef2]"
              >
                <Mail className="h-4 w-4" strokeWidth={1.75} />
                {approvalsCount > 0 ? (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#118c7d] ring-2 ring-[#f5f6f8]" />
                ) : null}
              </Link>

              <Link
                href="/chase-today"
                title="Chase Today & Alerts"
                className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[#f5f6f8] text-[#374151] transition-colors hover:bg-[#eceef2]"
              >
                <Bell className="h-4 w-4" strokeWidth={1.75} />
                {alertsCount > 0 ? (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#ea5838] ring-2 ring-[#f5f6f8]" />
                ) : null}
              </Link>

              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-[#f7f8fa]"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1f2937] text-[12px] font-semibold text-white">
                  {getInitials(me?.staff?.name ?? me?.organization?.name)}
                </div>
                <span className="hidden text-[13px] font-medium text-[#111827] sm:inline">
                  {staffDisplayName}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[#6b7280]" strokeWidth={1.8} />
              </button>

              {profileMenuOpen ? (
                <div className="absolute right-0 top-12 z-40 w-56 rounded-xl border border-[#eef0f4] bg-white p-2 shadow-lg">
                  <div className="border-b border-[#f3f4f6] px-3 py-2">
                    <div className="text-xs font-semibold text-[#111827]">{staffDisplayName}</div>
                    <div className="text-[11px] text-[#6b7280]">
                      {me?.organization?.name ?? 'Sign in to connect org'}
                      {me?.staff?.role ? ` · ${me.staff.role.toUpperCase()}` : ''}
                    </div>
                  </div>
                  <div className="mt-1 space-y-0.5 text-xs">
                    <Link
                      href="/settings"
                      className="block rounded-lg px-3 py-2 text-[#374151] hover:bg-[#f7f8fa]"
                    >
                      Organization Settings
                    </Link>
                    {me?.authenticated ? (
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="block w-full rounded-lg px-3 py-2 text-left text-[#ef4444] hover:bg-[#fef2f2]"
                      >
                        Sign Out
                      </button>
                    ) : (
                      <Link
                        href="/login"
                        className="block rounded-lg px-3 py-2 font-medium text-[#118c7d] hover:bg-[#f7f8fa]"
                      >
                        Sign In / Bootstrap Org
                      </Link>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </header>

          <main className="flex-1 px-5 py-5 sm:px-7">{children}</main>
        </div>
      </div>
    </div>
  );
}

export const NavBar = AppShell;
