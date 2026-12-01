import { decryptSecret, sha256Hex } from '@/lib/crypto';
import { defaultWhatsAppChannel } from '@/lib/channel/adapter';
import { getISTDateParts, normalizeIndianPhone } from '@/lib/format';
import { getPrisma } from '@/lib/prisma';

/**
 * India Meta per-delivered-message rates (Oct 2026 baseline from PRD Section 4.6, before GST).
 */
const INDIA_RATES_INR: Record<string, number> = {
  utility: Number(process.env.META_INDIA_RATE_UTILITY_INR ?? '0.115'),
  marketing: Number(process.env.META_INDIA_RATE_MARKETING_INR ?? '0.8631'),
  authentication: Number(process.env.META_INDIA_RATE_AUTH_INR ?? '0.115'),
  service: 0,
};

export interface MetaWebhookPricing {
  billable?: boolean;
  pricing_model?: string;
  category?: string;
}

export function calculateIndiaMessageCostInr(pricing?: MetaWebhookPricing): number {
  if (!pricing) return 0;
  if (pricing.billable === false) return 0;
  const cat = (pricing.category ?? 'utility').toLowerCase();
  return INDIA_RATES_INR[cat] ?? 0;
}

export interface MetaWebhookPayload {
  object?: string;
  entry?: Array<{
    id: string; // WABA ID
    time?: number;
    changes?: Array<{
      field: string;
      value: Record<string, unknown>;
    }>;
  }>;
}

export function classifyInboundMessageIntent(rawText: string):
  | { type: 'opt_out' }
  | { type: 'consent_yes' }
  | { type: 'promise_today' }
  | { type: 'promise_this_week' }
  | { type: 'need_help' }
  | { type: 'other'; text: string } {
  const trimmed = rawText.trim();
  const upper = trimmed.toUpperCase();

  if (['STOP', 'UNSUBSCRIBE', 'OPTOUT', 'OPT OUT', 'நிறுத்து'].includes(upper)) {
    return { type: 'opt_out' };
  }
  if (['YES', 'YES.', 'OPTIN', 'OPT IN', 'CONFIRM', 'ஆம்'].includes(upper)) {
    return { type: 'consent_yes' };
  }
  if (trimmed === 'Paying today' || trimmed === 'இன்று செலுத்துவேன்') {
    return { type: 'promise_today' };
  }
  if (trimmed === 'Paying this week' || trimmed === 'இந்த வாரம் தருவேன்') {
    return { type: 'promise_this_week' };
  }
  if (
    trimmed === 'Need help / Paid' ||
    trimmed === 'Need help' ||
    trimmed === 'Already paid' ||
    trimmed === 'உதவி / செலுத்தினேன்'
  ) {
    return { type: 'need_help' };
  }
  return { type: 'other', text: trimmed };
}

function getFridayOfCurrentWeekIST(now: Date): Date {
  const ist = getISTDateParts(now);
  const daysUntilFri = ist.weekday <= 5 ? 5 - ist.weekday : 5 + (7 - ist.weekday);
  const target = new Date(now.getTime() + daysUntilFri * 86_400_000);
  return new Date(`${getISTDateParts(target).isoDate}T00:00:00.000Z`);
}

function isUniqueConstraintError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && (err as { code?: string }).code === 'P2002';
}

async function resolveOrgAccessToken(orgId: string): Promise<string | null> {
  const prisma = getPrisma();
  const secret = await prisma.organizationSecret.findUnique({
    where: { orgId },
    select: { metaAccessTokenEnc: true },
  });

  const encKey = process.env.APP_SECRETS_ENCRYPTION_KEY;
  if (secret?.metaAccessTokenEnc && encKey) {
    return decryptSecret(secret.metaAccessTokenEnc, encKey);
  }
  return process.env.META_TECH_PROVIDER_SYSTEM_TOKEN ?? null;
}

async function sendBoldLabsOpsAlert(text: string): Promise<void> {
  const opsPhoneId = process.env.META_OPS_ALERT_PHONE_NUMBER_ID;
  const opsTo = process.env.META_OPS_ALERT_TO;
  const token = process.env.META_TECH_PROVIDER_SYSTEM_TOKEN;
  if (!opsPhoneId || !opsTo || !token) return;

  try {
    await defaultWhatsAppChannel.sendSessionText({
      phoneNumberId: opsPhoneId,
      accessToken: token,
      to: opsTo,
      body: text,
    });
  } catch (err) {
    console.error('[OpsAlert] Failed to send WhatsApp alert:', err);
  }
}

export async function processMetaWebhookPayload(
  payload: MetaWebhookPayload,
  rawBody: string
): Promise<{ processed: number; duplicates: number }> {
  if (payload.object !== 'whatsapp_business_account' || !Array.isArray(payload.entry)) {
    return { processed: 0, duplicates: 0 };
  }

  const prisma = getPrisma();
  const payloadHash = sha256Hex(rawBody);
  let processed = 0;
  let duplicates = 0;

  for (const entry of payload.entry) {
    const wabaId = entry.id;
    const org = await prisma.organization.findUnique({
      where: { wabaId },
      select: { id: true, name: true, phoneNumberId: true, defaultLanguage: true },
    });

    for (const change of entry.changes ?? []) {
      const val = change.value ?? {};
      const field = change.field;

      // 1. Outbound message statuses + accurate delivered pricing
      if (field === 'messages' && Array.isArray(val.statuses)) {
        for (const st of val.statuses as Array<Record<string, unknown>>) {
          const wamid = String(st.id ?? '');
          const status = String(st.status ?? '');
          const eventKey = `status:${wamid}:${status}`;

          try {
            await prisma.webhookEvent.create({
              data: {
                provider: 'meta',
                externalEventId: eventKey,
                wabaId,
                payloadHash,
                status: 'received',
              },
            });
          } catch (err) {
            if (isUniqueConstraintError(err)) {
              duplicates += 1;
              continue;
            }
            throw err;
          }

          const pricing = st.pricing as MetaWebhookPricing | undefined;
          const firstErr = Array.isArray(st.errors) ? (st.errors[0] as Record<string, unknown>) : undefined;

          await prisma.message.updateMany({
            where: { providerId: wamid },
            data: {
              status,
              ...(status === 'sent' ? { sentAt: new Date() } : {}),
              ...(status === 'delivered'
                ? {
                    deliveredAt: new Date(),
                    category: pricing?.category ?? null,
                    billable: pricing?.billable ?? null,
                    pricingModel: pricing?.pricing_model ?? null,
                    costInr: calculateIndiaMessageCostInr(pricing),
                  }
                : {}),
              ...(status === 'read' ? { readAt: new Date() } : {}),
              ...(status === 'failed'
                ? {
                    errorCode: firstErr?.code ? String(firstErr.code) : null,
                    errorMessage: firstErr?.title ? String(firstErr.title) : null,
                  }
                : {}),
            },
          });

          await prisma.webhookEvent.update({
            where: { provider_externalEventId: { provider: 'meta', externalEventId: eventKey } },
            data: { status: 'processed', processedAt: new Date() },
          });
          processed += 1;
        }
      }

      // 2. Inbound customer replies, quick replies, Consent QR ("YES"), STOP
      if (field === 'messages' && Array.isArray(val.messages) && org) {
        const contacts = Array.isArray(val.contacts) ? (val.contacts as Array<Record<string, unknown>>) : [];
        for (const msg of val.messages as Array<Record<string, unknown>>) {
          const wamid = String(msg.id ?? '');
          const eventKey = `inbound:${wamid}`;

          try {
            await prisma.webhookEvent.create({
              data: {
                provider: 'meta',
                externalEventId: eventKey,
                wabaId,
                payloadHash,
                status: 'received',
              },
            });
          } catch (err) {
            if (isUniqueConstraintError(err)) {
              duplicates += 1;
              continue;
            }
            throw err;
          }

          const fromRaw = String(msg.from ?? '');
          const normalizedFrom = normalizeIndianPhone(fromRaw) ?? fromRaw.replace(/^\+/, '');
          const msgType = String(msg.type ?? 'text');
          const extractedText =
            msgType === 'button'
              ? String((msg.button as Record<string, unknown> | undefined)?.text ?? '')
              : msgType === 'interactive'
                ? String(
                    ((msg.interactive as Record<string, unknown> | undefined)?.button_reply as Record<string, unknown> | undefined)
                      ?.title ?? ''
                  )
                : String((msg.text as Record<string, unknown> | undefined)?.body ?? '');

          const customer = await prisma.customer.findFirst({
            where: {
              orgId: org.id,
              OR: [{ normalizedPhone: normalizedFrom }, { normalizedAltPhone: normalizedFrom }],
            },
            select: { id: true, name: true, language: true, salesmanId: true },
          });

          await prisma.message.create({
            data: {
              orgId: org.id,
              customerId: customer?.id ?? null,
              direction: 'inbound',
              body: extractedText,
              status: 'read',
              providerId: wamid,
              sentAt: new Date(),
            },
          });

          const intent = classifyInboundMessageIntent(extractedText);

          if (!customer) {
            if (intent.type === 'consent_yes') {
              const profileName = String(
                (contacts[0]?.profile as Record<string, unknown> | undefined)?.name ?? ''
              );
              await prisma.unmatchedConsentLead.create({
                data: {
                  orgId: org.id,
                  normalizedPhone: normalizedFrom,
                  profileName: profileName || null,
                  rawText: extractedText,
                  wamid,
                },
              });
            }
          } else {
            if (intent.type === 'opt_out') {
              await prisma.$transaction([
                prisma.customer.update({
                  where: { id: customer.id },
                  data: {
                    optOut: true,
                    consentStatus: 'revoked',
                    consentDate: new Date(),
                    consentSource: 'whatsapp_stop',
                  },
                }),
                prisma.consentLog.create({
                  data: {
                    orgId: org.id,
                    customerId: customer.id,
                    status: 'revoked',
                    source: 'whatsapp_stop',
                    wamid,
                    note: extractedText,
                  },
                }),
              ]);
            } else if (intent.type === 'consent_yes') {
              await prisma.$transaction([
                prisma.customer.update({
                  where: { id: customer.id },
                  data: {
                    optOut: false,
                    consentStatus: 'consented',
                    consentDate: new Date(),
                    consentSource: 'qr_link',
                  },
                }),
                prisma.consentLog.create({
                  data: {
                    orgId: org.id,
                    customerId: customer.id,
                    status: 'consented',
                    source: 'qr_link',
                    wamid,
                    note: 'Customer initiated WhatsApp QR/link opt-in',
                  },
                }),
              ]);

              if (org.phoneNumberId) {
                const token = await resolveOrgAccessToken(org.id);
                if (token) {
                  const confirmBody =
                    customer.language === 'ta'
                      ? `நன்றி ${customer.name}. ${org.name} நிறுவனத்திடமிருந்து WhatsApp கட்டண நினைவூட்டல்கள் மற்றும் கணக்கு அறிக்கைகளைப் பெற உங்கள் ஒப்புதல் பதிவு செய்யப்பட்டது. எப்போது வேண்டுமானாலும் நிறுத்த STOP என அனுப்பவும்.`
                      : `Thank you ${customer.name}. You are opted in to receive invoice payment reminders and account statements from ${org.name} on WhatsApp. Reply STOP anytime to opt out.`;
                  await defaultWhatsAppChannel.sendSessionText({
                    phoneNumberId: org.phoneNumberId,
                    accessToken: token,
                    to: normalizedFrom,
                    body: confirmBody,
                  });
                }
              }
            } else if (intent.type === 'promise_today' || intent.type === 'promise_this_week') {
              const now = new Date();
              const promisedDate =
                intent.type === 'promise_today'
                  ? new Date(`${getISTDateParts(now).isoDate}T00:00:00.000Z`)
                  : getFridayOfCurrentWeekIST(now);

              const openInvoices = await prisma.invoice.findMany({
                where: {
                  orgId: org.id,
                  customerId: customer.id,
                  status: { in: ['open', 'partly_paid'] },
                },
                select: { id: true, balance: true },
              });

              const totalDue = openInvoices.reduce((sum, inv) => sum + Number(inv.balance), 0);
              await prisma.promiseToPay.create({
                data: {
                  orgId: org.id,
                  customerId: customer.id,
                  invoiceIds: openInvoices.map((inv) => inv.id),
                  promisedDate,
                  amount: totalDue,
                  source: 'button',
                  status: 'pending',
                  note: `Retailer tapped "${extractedText}"`,
                },
              });
            } else if (intent.type === 'need_help') {
              await prisma.taskAlert.create({
                data: {
                  orgId: org.id,
                  customerId: customer.id,
                  type: 'need_help',
                  assignedToId: customer.salesmanId,
                  status: 'open',
                  note: `Retailer tapped "${extractedText}" on WhatsApp reminder`,
                  payload: { wamid },
                },
              });
            }
          }

          await prisma.webhookEvent.update({
            where: { provider_externalEventId: { provider: 'meta', externalEventId: eventKey } },
            data: { status: 'processed', processedAt: new Date() },
          });
          processed += 1;
        }
      }

      // 3. Coexistence: SMB mobile app message echoes
      if (field === 'smb_message_echoes' && Array.isArray(val.message_echoes) && org) {
        for (const echo of val.message_echoes as Array<Record<string, unknown>>) {
          const wamid = String(echo.id ?? '');
          const eventKey = `echo:${wamid}`;

          try {
            await prisma.webhookEvent.create({
              data: {
                provider: 'meta',
                externalEventId: eventKey,
                wabaId,
                payloadHash,
                status: 'received',
              },
            });
          } catch (err) {
            if (isUniqueConstraintError(err)) {
              duplicates += 1;
              continue;
            }
            throw err;
          }

          const toNormalized = normalizeIndianPhone(String(echo.to ?? '')) ?? String(echo.to ?? '');
          const customer = await prisma.customer.findFirst({
            where: {
              orgId: org.id,
              OR: [{ normalizedPhone: toNormalized }, { normalizedAltPhone: toNormalized }],
            },
            select: { id: true },
          });

          const bodyText = String(
            (echo.text as Record<string, unknown> | undefined)?.body ?? '[Mobile app message]'
          );

          await prisma.message.create({
            data: {
              orgId: org.id,
              customerId: customer?.id ?? null,
              direction: 'outbound_manual',
              body: bodyText,
              status: 'sent',
              providerId: wamid,
              sentAt: new Date(),
            },
          });

          await prisma.webhookEvent.update({
            where: { provider_externalEventId: { provider: 'meta', externalEventId: eventKey } },
            data: { status: 'processed', processedAt: new Date() },
          });
          processed += 1;
        }
      }

      // 4. Template Category Reclassification Guard
      if (field === 'template_category_update' && org) {
        const templateName = String(val.message_template_name ?? '');
        const templateLang = String(val.message_template_language ?? 'en').slice(0, 2);
        const impendingTarget = val.correct_category ? String(val.correct_category) : null;
        const completedTarget =
          val.previous_category && val.new_category ? String(val.new_category) : null;
        const updateTs = val.category_update_timestamp
          ? new Date(Number(val.category_update_timestamp) * 1000)
          : null;

        if (impendingTarget) {
          await prisma.template.updateMany({
            where: { orgId: org.id, name: templateName, language: templateLang },
            data: {
              pendingCategoryChange: impendingTarget,
              categoryChangeAt: updateTs,
              lastSyncedAt: new Date(),
            },
          });

          await sendBoldLabsOpsAlert(
            `[URGENT] Meta impending template category change for ${org.name}: ${templateName} (${templateLang}) -> ${impendingTarget} at ${updateTs?.toISOString() ?? 'soon'}.`
          );
        } else if (completedTarget) {
          await prisma.template.updateMany({
            where: { orgId: org.id, name: templateName, language: templateLang },
            data: {
              metaCategory: completedTarget,
              pendingCategoryChange: null,
              categoryChangeAt: null,
              lastSyncedAt: new Date(),
            },
          });

          if (completedTarget !== 'UTILITY') {
            await sendBoldLabsOpsAlert(
              `[ALERT] Meta reclassified template for ${org.name}: ${templateName} (${templateLang}) is now ${completedTarget}.`
            );
          }
        }
        processed += 1;
      }

      // 5. Template approval status updates
      if (field === 'message_template_status_update' && org) {
        const templateName = String(val.message_template_name ?? '');
        const templateLang = String(val.message_template_language ?? 'en').slice(0, 2);
        const eventStatus = String(val.event ?? 'PENDING');

        await prisma.template.updateMany({
          where: { orgId: org.id, name: templateName, language: templateLang },
          data: {
            metaStatus: eventStatus,
            lastSyncedAt: new Date(),
          },
        });
        processed += 1;
      }

      // 6. Account & Phone Quality updates
      if ((field === 'account_update' || field === 'phone_number_quality_update') && org) {
        const tier = val.current_limit ? String(val.current_limit) : undefined;
        const rating = val.event ? String(val.event) : undefined;
        if (tier || rating) {
          await prisma.organization.update({
            where: { id: org.id },
            data: {
              ...(tier ? { messagingTier: tier } : {}),
              ...(rating ? { qualityRating: rating } : {}),
            },
          });
        }
        processed += 1;
      }
    }
  }

  return { processed, duplicates };
}
