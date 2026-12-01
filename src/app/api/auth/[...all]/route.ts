import { NextRequest, NextResponse } from 'next/server';
import { toNextJsHandler } from 'better-auth/next-js';
import { getAuth } from '@/lib/auth';
import { isDatabaseConfigured } from '@/lib/prisma';

export async function GET(req: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'DATABASE_URL must be configured before using authentication routes.' },
      { status: 503 }
    );
  }
  try {
    const handler = toNextJsHandler(getAuth());
    return await handler.GET(req);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication handler failed';
    console.error('[BetterAuth][GET]', message);
    return NextResponse.json({ message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'DATABASE_URL must be configured before using authentication routes.' },
      { status: 503 }
    );
  }
  try {
    const handler = toNextJsHandler(getAuth());
    return await handler.POST(req);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication handler failed';
    console.error('[BetterAuth][POST]', message);
    return NextResponse.json({ message }, { status: 500 });
  }
}
