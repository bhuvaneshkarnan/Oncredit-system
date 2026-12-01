import { getPublicMetaConfig } from './config';

export interface MetaGraphErrorBody {
  error?: {
    message: string;
    type: string;
    code: number;
    error_subcode?: number;
    fbtrace_id?: string;
  };
}

export class MetaApiError extends Error {
  readonly status: number;
  readonly code?: number;
  readonly subcode?: number;
  readonly fbtraceId?: string;

  constructor(message: string, status: number, body?: MetaGraphErrorBody) {
    super(message);
    this.name = 'MetaApiError';
    this.status = status;
    this.code = body?.error?.code;
    this.subcode = body?.error?.error_subcode;
    this.fbtraceId = body?.error?.fbtrace_id;
  }
}

async function metaFetch<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let json: unknown = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new MetaApiError(`Non-JSON response from Meta (${res.status}): ${text.slice(0, 200)}`, res.status);
  }

  if (!res.ok) {
    const errBody = json as MetaGraphErrorBody;
    throw new MetaApiError(
      errBody.error?.message ?? `Meta Graph API error (${res.status})`,
      res.status,
      errBody
    );
  }
  return json as T;
}

function graphBase(): string {
  const { graphApiVersion } = getPublicMetaConfig();
  return `https://graph.facebook.com/${graphApiVersion}`;
}

/**
 * Exchanges an Embedded Signup OAuth code for a Business/System token.
 * Note: redirect_uri must ONLY be passed if the OAuth flow used a redirect_uri (must match byte-for-byte).
 */
export async function exchangeEmbeddedSignupCode(params: {
  code: string;
  redirectUri?: string;
}): Promise<{ access_token: string; token_type?: string; expires_in?: number }> {
  const { appId } = getPublicMetaConfig();
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) {
    throw new Error('META_APP_SECRET is required to exchange Embedded Signup codes.');
  }

  const qs = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    code: params.code,
  });
  if (params.redirectUri) {
    qs.set('redirect_uri', params.redirectUri);
  }

  return metaFetch(`${graphBase()}/oauth/access_token?${qs.toString()}`, { method: 'GET' });
}

export async function subscribeAppToWaba(wabaId: string, accessToken: string): Promise<{ success: boolean }> {
  return metaFetch(`${graphBase()}/${wabaId}/subscribed_apps`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

export interface MetaPhoneNumberRecord {
  id: string;
  display_phone_number: string;
  verified_name?: string;
  quality_rating?: string;
  messaging_limit_tier?: string;
  is_on_biz_app?: boolean;
  platform_type?: string;
}

export async function listWabaPhoneNumbers(
  wabaId: string,
  accessToken: string
): Promise<MetaPhoneNumberRecord[]> {
  const fields = 'id,display_phone_number,verified_name,quality_rating,messaging_limit_tier,is_on_biz_app,platform_type';
  const res = await metaFetch<{ data: MetaPhoneNumberRecord[] }>(
    `${graphBase()}/${wabaId}/phone_numbers?fields=${encodeURIComponent(fields)}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return res.data ?? [];
}

/**
 * Registers a fresh Cloud API phone number. Skip this call for Coexistence (is_on_biz_app = true).
 */
export async function registerCloudPhoneNumber(
  phoneNumberId: string,
  pin: string,
  accessToken: string
): Promise<{ success: boolean }> {
  return metaFetch(`${graphBase()}/${phoneNumberId}/register`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      pin,
    }),
  });
}

/**
 * Uploads a sample PDF via Meta Resumable Upload API to get a header_handle ("4::...")
 * required when creating DOCUMENT-header Utility templates.
 */
export async function uploadResumableTemplateSample(
  fileBytes: Uint8Array,
  fileName: string,
  mimeType: string,
  accessToken: string
): Promise<string> {
  const { appId } = getPublicMetaConfig();
  const sessionQs = new URLSearchParams({
    file_name: fileName,
    file_length: String(fileBytes.byteLength),
    file_type: mimeType,
  });

  const session = await metaFetch<{ id: string }>(`${graphBase()}/${appId}/uploads?${sessionQs.toString()}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  const uploaded = await metaFetch<{ h: string }>(`${graphBase()}/${session.id}`, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${accessToken}`,
      file_offset: '0',
      'Content-Type': 'application/octet-stream',
    },
    body: Buffer.from(fileBytes),
  });

  return uploaded.h;
}

export async function createWabaMessageTemplate(
  wabaId: string,
  payload: Record<string, unknown>,
  accessToken: string
): Promise<{ id: string; status: string; category: string }> {
  return metaFetch(`${graphBase()}/${wabaId}/message_templates`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export interface MetaTemplateSummary {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
}

export async function listWabaMessageTemplates(
  wabaId: string,
  accessToken: string
): Promise<MetaTemplateSummary[]> {
  const res = await metaFetch<{ data: MetaTemplateSummary[] }>(
    `${graphBase()}/${wabaId}/message_templates?fields=id,name,language,category,status&limit=100`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return res.data ?? [];
}

export async function sendWhatsAppMessage(
  phoneNumberId: string,
  payload: Record<string, unknown>,
  accessToken: string
): Promise<{ messages: Array<{ id: string }> }> {
  return metaFetch(`${graphBase()}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      ...payload,
    }),
  });
}

export async function uploadWhatsAppMediaPdf(
  phoneNumberId: string,
  pdfBuffer: Buffer,
  fileName: string,
  accessToken: string
): Promise<{ id: string }> {
  const formData = new FormData();
  formData.append('messaging_product', 'whatsapp');
  formData.append(
    'file',
    new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' }),
    fileName
  );

  return metaFetch(`${graphBase()}/${phoneNumberId}/media`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: formData,
  });
}
