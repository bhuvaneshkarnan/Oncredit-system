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
  const handler = toNextJsHandler(getAuth());
  return handler.GET(req);
}

export async function POST(req: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: 'DATABASE_URL must be configured before using authentication routes.' },
      { status: 503 }
    );
  }
  const handler = toNextJsHandler(getAuth());
  return handler.POST(req);
}
