import { NextRequest, NextResponse } from 'next/server';
import { verifyMetaWebhookSignature } from '@/lib/crypto';
import { processMetaWebhookPayload, type MetaWebhookPayload } from '@/lib/meta/webhook-handler';
import { isDatabaseConfigured } from '@/lib/prisma';

/**
 * Meta Webhook Verification Handshake (GET)
 */
export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get('hub.mode');
  const token = req.nextUrl.searchParams.get('hub.verify_token');
  const challenge = req.nextUrl.searchParams.get('hub.challenge');

  const expectedToken = process.env.META_WEBHOOK_VERIFY_TOKEN;
  if (!expectedToken) {
    return NextResponse.json(
      { error: 'META_WEBHOOK_VERIFY_TOKEN is not configured.' },
      { status: 500 }
    );
  }

  if (mode === 'subscribe' && token === expectedToken && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return NextResponse.json({ error: 'Verification failed' }, { status: 403 });
}

/**
 * Meta Cloud API Webhook Receiver (POST)
 * - Verifies X-Hub-Signature-256 using META_APP_SECRET
 * - Persists idempotently via Prisma PostgreSQL
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const appSecret = process.env.META_APP_SECRET;

  if (!appSecret) {
    return NextResponse.json(
      { error: 'META_APP_SECRET is not configured on server.' },
      { status: 500 }
    );
  }

  const signature = req.headers.get('x-hub-signature-256');
  if (!verifyMetaWebhookSignature(rawBody, signature, appSecret)) {
    return NextResponse.json({ error: 'Invalid Meta webhook signature' }, { status: 401 });
  }

  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as MetaWebhookPayload;
  } catch {
    return NextResponse.json({ error: 'Malformed JSON body' }, { status: 400 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      received: true,
      persisted: false,
      note: 'DATABASE_URL not yet configured; signature verified successfully.',
    });
  }

  try {
    const result = await processMetaWebhookPayload(payload, rawBody);
    return NextResponse.json({ received: true, persisted: true, ...result });
  } catch (err) {
    console.error('[MetaWebhook] Processing failed:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Webhook processing failed' },
      { status: 500 }
    );
  }
}
