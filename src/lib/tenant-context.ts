import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { getAuth } from '@/lib/auth';
import { getPrisma, isDatabaseConfigured } from '@/lib/prisma';

export type StaffRole = 'owner' | 'accountant' | 'salesman';

export interface TenantStaffContext {
  authUserId: string;
  staffUserId: string;
  orgId: string;
  orgName: string;
  whatsappNumber: string | null;
  staleLimitDays: number;
  role: StaffRole;
  name: string;
}

export class ApiHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
  }
}

export async function getSessionUser() {
  if (!isDatabaseConfigured()) return null;
  const session = await getAuth().api.getSession({
    headers: await headers(),
  });
  return session?.user ?? null;
}

export async function getOptionalStaffContext(): Promise<TenantStaffContext | null> {
  const user = await getSessionUser();
  if (!user?.id) return null;

  const prisma = getPrisma();
  const staff = await prisma.staffUser.findFirst({
    where: {
      authUserId: user.id,
      active: true,
    },
    include: {
      organization: {
        select: {
          id: true,
          name: true,
          whatsappNumber: true,
          staleLimitDays: true,
        },
      },
    },
  });

  if (!staff) return null;

  return {
    authUserId: user.id,
    staffUserId: staff.id,
    orgId: staff.orgId,
    orgName: staff.organization.name,
    whatsappNumber: staff.organization.whatsappNumber,
    staleLimitDays: staff.organization.staleLimitDays,
    role: staff.role as StaffRole,
    name: staff.name,
  };
}

/**
 * Application-layer multi-tenant isolation & role scoping (replaces Supabase RLS).
 */
export async function requireStaffContext(allowedRoles?: StaffRole[]): Promise<TenantStaffContext> {
  if (!isDatabaseConfigured()) {
    throw new ApiHttpError(503, 'Database is not configured.');
  }

  const user = await getSessionUser();
  if (!user?.id) {
    throw new ApiHttpError(401, 'Authentication required. Please sign in at /login.');
  }

  const ctx = await getOptionalStaffContext();
  if (!ctx) {
    throw new ApiHttpError(403, 'Complete distributor workspace setup before accessing data.');
  }

  if (allowedRoles && !allowedRoles.includes(ctx.role)) {
    throw new ApiHttpError(403, `Role "${ctx.role}" is not permitted for this action.`);
  }

  return ctx;
}

/**
 * Returns strict Prisma `where` filter scoping Salesman solely to assigned customers,
 * while Owner and Accountant see all customers in their orgId.
 */
export function customerScopeWhere(ctx: TenantStaffContext) {
  return {
    orgId: ctx.orgId,
    ...(ctx.role === 'salesman' ? { salesmanId: ctx.staffUserId } : {}),
  };
}

export function handleApiError(err: unknown) {
  if (err instanceof ApiHttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error('[API Error]', err);
  return NextResponse.json(
    { error: err instanceof Error ? err.message : 'Internal server error' },
    { status: 500 }
  );
}
