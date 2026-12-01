import { sendWhatsAppMessage } from '@/lib/meta/client';

export interface OutboundTemplateSendRequest {
  phoneNumberId: string;
  accessToken: string;
  to: string; // E.164 digits e.g. 919876543210
  templateName: string;
  languageCode: 'en' | 'ta';
  components: Array<Record<string, unknown>>;
}

export interface OutboundTextSendRequest {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  body: string;
}

export interface ChannelSendResult {
  providerMessageId: string;
}

/**
 * Channel abstraction required by PRD Section 9 so SMS or Voice fallback can be
 * added post-MVP without rewriting the reminder engine.
 */
export interface ChannelAdapter {
  readonly channel: 'whatsapp' | 'sms' | 'voice';
  sendTemplate(req: OutboundTemplateSendRequest): Promise<ChannelSendResult>;
  sendSessionText(req: OutboundTextSendRequest): Promise<ChannelSendResult>;
}

export class WhatsAppCloudAdapter implements ChannelAdapter {
  readonly channel = 'whatsapp' as const;

  async sendTemplate(req: OutboundTemplateSendRequest): Promise<ChannelSendResult> {
    const res = await sendWhatsAppMessage(
      req.phoneNumberId,
      {
        to: req.to,
        type: 'template',
        template: {
          name: req.templateName,
          language: {
            policy: 'deterministic',
            code: req.languageCode,
          },
          components: req.components,
        },
      },
      req.accessToken
    );
    const id = res.messages?.[0]?.id;
    if (!id) throw new Error('Meta Cloud API returned empty message ID.');
    return { providerMessageId: id };
  }

  async sendSessionText(req: OutboundTextSendRequest): Promise<ChannelSendResult> {
    const res = await sendWhatsAppMessage(
      req.phoneNumberId,
      {
        to: req.to,
        type: 'text',
        text: {
          preview_url: false,
          body: req.body,
        },
      },
      req.accessToken
    );
    const id = res.messages?.[0]?.id;
    if (!id) throw new Error('Meta Cloud API returned empty message ID.');
    return { providerMessageId: id };
  }
}

export const defaultWhatsAppChannel = new WhatsAppCloudAdapter();
