export type TemplateLanguage = 'en' | 'ta';
export type TemplateCategory = 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
export type TemplateAudience = 'retailer' | 'internal';

export interface MetaTemplateComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
  format?: 'TEXT' | 'DOCUMENT';
  text?: string;
  example?: {
    header_text?: string[];
    header_handle?: string[];
    body_text?: string[][];
  };
  buttons?: Array<{
    type: 'QUICK_REPLY' | 'URL';
    text: string;
    url?: string;
    example?: string[];
  }>;
}

export interface BoldLabsTemplateDefinition {
  name: string;
  language: TemplateLanguage;
  category: TemplateCategory;
  audience: TemplateAudience;
  description: string;
  components: MetaTemplateComponent[];
}

export interface TemplateLintResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

const PROMOTIONAL_PATTERNS: RegExp[] = [
  /\boffer(s|ing)?\b/i,
  /\bdiscount(s|ed)?\b/i,
  /\bsale\b/i,
  /\bpromo(tion|tional)?\b/i,
  /\bcashback\b/i,
  /\bfree\s+gift\b/i,
  /\bbuy\s+now\b/i,
  /\bexclusive\s+deal\b/i,
  /\blimited\s+time\b/i,
  /\b\d+%\s*off\b/i,
];

const PAYMENT_BASE_URL = 'https://pay.boldlabs.in/p/';
const DASHBOARD_BASE_URL = 'https://app.boldlabs.in/r/';

/**
 * 15 Core Utility Templates (10 Retailer-facing EN+TA, 5 Internal Staff EN)
 * Designed strictly per Meta Utility Guidelines + PRD Section 4.6 guardrails:
 * - Invoice-only wording (no promotions, discounts, or cross-sells)
 * - Every button label <= 25 chars (Meta hard limit)
 * - Full example payloads included for one-shot Graph API submission
 */
export const CORE_UTILITY_TEMPLATES: BoldLabsTemplateDefinition[] = [
  // 1. Friendly Reminder (EN)
  {
    name: 'boldlabs_payment_reminder_friendly',
    language: 'en',
    category: 'UTILITY',
    audience: 'retailer',
    description: 'Polite invoice payment reminder with UPI link and quick replies.',
    components: [
      {
        type: 'BODY',
        text: 'Dear {{1}}, gentle payment reminder from {{2}}. Invoice(s): {{3}}. Total balance due: Rs. {{4}} (due {{5}}). Please use the link below to pay via UPI or let us know your payment plan.',
        example: {
          body_text: [
            ['Sri Murugan Stores', 'Madurai Agro Traders', 'INV-1042 (2 bills)', '24,500', '05-Dec-2026'],
          ],
        },
      },
      {
        type: 'FOOTER',
        text: 'Reply STOP to opt out of WhatsApp reminders',
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'Pay via UPI',
            url: `${PAYMENT_BASE_URL}{{1}}`,
            example: [`${PAYMENT_BASE_URL}pay_demo1042`],
          },
          { type: 'QUICK_REPLY', text: 'Paying today' },
          { type: 'QUICK_REPLY', text: 'Paying this week' },
          { type: 'QUICK_REPLY', text: 'Need help / Paid' },
        ],
      },
    ],
  },
  // 2. Friendly Reminder (TA)
  {
    name: 'boldlabs_payment_reminder_friendly',
    language: 'ta',
    category: 'UTILITY',
    audience: 'retailer',
    description: 'Tamil polite invoice payment reminder with UPI link and quick replies.',
    components: [
      {
        type: 'BODY',
        text: 'வணக்கம் {{1}}, {{2}} நிறுவனத்தின் கட்டண நினைவூட்டல். பில் எண்(கள்): {{3}}. நிலுவைத் தொகை: ரூ. {{4}} (கடைசி தேதி: {{5}}). UPI மூலம் செலுத்த கீழே உள்ள இணைப்பைப் பயன்படுத்தவும் அல்லது தேதியைத் தெரிவிக்கவும்.',
        example: {
          body_text: [
            ['ஸ்ரீ முருகன் ஸ்டோர்ஸ்', 'மதுரை அக்ரோ டிரேடர்ஸ்', 'INV-1042 (2 பில்கள்)', '24,500', '05-12-2026'],
          ],
        },
      },
      {
        type: 'FOOTER',
        text: 'நிறுத்த STOP என அனுப்பவும்',
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'UPI மூலம் செலுத்த',
            url: `${PAYMENT_BASE_URL}{{1}}`,
            example: [`${PAYMENT_BASE_URL}pay_demo1042`],
          },
          { type: 'QUICK_REPLY', text: 'இன்று செலுத்துவேன்' },
          { type: 'QUICK_REPLY', text: 'இந்த வாரம் தருவேன்' },
          { type: 'QUICK_REPLY', text: 'உதவி / செலுத்தினேன்' },
        ],
      },
    ],
  },
  // 3. Firm Reminder (EN)
  {
    name: 'boldlabs_payment_reminder_firm',
    language: 'en',
    category: 'UTILITY',
    audience: 'retailer',
    description: 'Firm overdue invoice reminder (no threats) with UPI link and quick replies.',
    components: [
      {
        type: 'BODY',
        text: 'Dear {{1}}, overdue account notice from {{2}}. Invoice(s) {{3}} totalling Rs. {{4}} are past due since {{5}}. Kindly clear this balance today using the UPI link or update your payment status below.',
        example: {
          body_text: [
            ['Sri Murugan Stores', 'Madurai Agro Traders', 'INV-1018, INV-1042', '48,200', '18-Nov-2026'],
          ],
        },
      },
      {
        type: 'FOOTER',
        text: 'Reply STOP to opt out of WhatsApp reminders',
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'Pay Overdue Now',
            url: `${PAYMENT_BASE_URL}{{1}}`,
            example: [`${PAYMENT_BASE_URL}pay_demo1018`],
          },
          { type: 'QUICK_REPLY', text: 'Paying today' },
          { type: 'QUICK_REPLY', text: 'Paying this week' },
          { type: 'QUICK_REPLY', text: 'Need help / Paid' },
        ],
      },
    ],
  },
  // 4. Firm Reminder (TA)
  {
    name: 'boldlabs_payment_reminder_firm',
    language: 'ta',
    category: 'UTILITY',
    audience: 'retailer',
    description: 'Tamil firm overdue invoice notice (no threats).',
    components: [
      {
        type: 'BODY',
        text: 'வணக்கம் {{1}}, {{2}} நிறுவனத்தின் நிலுவைத் தொகை அறிவிப்பு. பில் எண்(கள்) {{3}} மொத்த தொகை ரூ. {{4}} ({{5}} முதல் நிலுவையில் உள்ளது). தயவுசெய்து இன்று UPI மூலம் செலுத்தவும் அல்லது விவரம் தெரிவிக்கவும்.',
        example: {
          body_text: [
            ['ஸ்ரீ முருகன் ஸ்டோர்ஸ்', 'மதுரை அக்ரோ டிரேடர்ஸ்', 'INV-1018, INV-1042', '48,200', '18-11-2026'],
          ],
        },
      },
      {
        type: 'FOOTER',
        text: 'நிறுத்த STOP என அனுப்பவும்',
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'இப்போது செலுத்த',
            url: `${PAYMENT_BASE_URL}{{1}}`,
            example: [`${PAYMENT_BASE_URL}pay_demo1018`],
          },
          { type: 'QUICK_REPLY', text: 'இன்று செலுத்துவேன்' },
          { type: 'QUICK_REPLY', text: 'இந்த வாரம் தருவேன்' },
          { type: 'QUICK_REPLY', text: 'உதவி / செலுத்தினேன்' },
        ],
      },
    ],
  },
  // 5. Promise Follow-up (EN)
  {
    name: 'boldlabs_promise_followup',
    language: 'en',
    category: 'UTILITY',
    audience: 'retailer',
    description: 'Follow-up on a scheduled promise-to-pay date.',
    components: [
      {
        type: 'BODY',
        text: 'Dear {{1}}, follow-up from {{2}} regarding your scheduled payment of Rs. {{3}} promised for {{4}} (Invoice(s): {{5}}). If already paid, tap Need help / Paid; otherwise you may pay directly via UPI.',
        example: {
          body_text: [
            ['Sri Murugan Stores', 'Madurai Agro Traders', '24,500', '04-Dec-2026', 'INV-1042'],
          ],
        },
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'Pay via UPI',
            url: `${PAYMENT_BASE_URL}{{1}}`,
            example: [`${PAYMENT_BASE_URL}pay_prom1042`],
          },
          { type: 'QUICK_REPLY', text: 'Paying today' },
          { type: 'QUICK_REPLY', text: 'Need help / Paid' },
        ],
      },
    ],
  },
  // 6. Promise Follow-up (TA)
  {
    name: 'boldlabs_promise_followup',
    language: 'ta',
    category: 'UTILITY',
    audience: 'retailer',
    description: 'Tamil follow-up on a promised payment date.',
    components: [
      {
        type: 'BODY',
        text: 'வணக்கம் {{1}}, {{2}} நிறுவனத்திற்கு {{4}} அன்று ரூ. {{3}} செலுத்துவதாகத் தெரிவித்திருந்தீர்கள் (பில்: {{5}}). ஏற்கனவே செலுத்தியிருந்தால் கீழே தெரிவிக்கவும் அல்லது UPI மூலம் செலுத்தவும்.',
        example: {
          body_text: [
            ['ஸ்ரீ முருகன் ஸ்டோர்ஸ்', 'மதுரை அக்ரோ டிரேடர்ஸ்', '24,500', '04-12-2026', 'INV-1042'],
          ],
        },
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'UPI மூலம் செலுத்த',
            url: `${PAYMENT_BASE_URL}{{1}}`,
            example: [`${PAYMENT_BASE_URL}pay_prom1042`],
          },
          { type: 'QUICK_REPLY', text: 'இன்று செலுத்துவேன்' },
          { type: 'QUICK_REPLY', text: 'உதவி / செலுத்தினேன்' },
        ],
      },
    ],
  },
  // 7. Payment Received Thank-You (EN)
  {
    name: 'boldlabs_payment_received_thanks',
    language: 'en',
    category: 'UTILITY',
    audience: 'retailer',
    description: 'Payment confirmation receipt sent immediately on payment entry or webhook.',
    components: [
      {
        type: 'BODY',
        text: 'Dear {{1}}, thank you. {{2}} has received your payment of Rs. {{3}} (Ref: {{4}}). Updated remaining balance: Rs. {{5}}. No further action is needed for settled bills.',
        example: {
          body_text: [
            ['Sri Murugan Stores', 'Madurai Agro Traders', '15,000', 'UTR43219876', '9,500'],
          ],
        },
      },
    ],
  },
  // 8. Payment Received Thank-You (TA)
  {
    name: 'boldlabs_payment_received_thanks',
    language: 'ta',
    category: 'UTILITY',
    audience: 'retailer',
    description: 'Tamil payment confirmation receipt.',
    components: [
      {
        type: 'BODY',
        text: 'வணக்கம் {{1}}, நன்றி. {{2}} நிறுவனம் உங்கள் ரூ. {{3}} கட்டணத்தைப் பெற்றுக்கொண்டது (குறிப்பு: {{4}}). தற்போதைய மீதி நிலுவை: ரூ. {{5}}.',
        example: {
          body_text: [
            ['ஸ்ரீ முருகன் ஸ்டோர்ஸ்', 'மதுரை அக்ரோ டிரேடர்ஸ்', '15,000', 'UTR43219876', '9,500'],
          ],
        },
      },
    ],
  },
  // 9. Customer Statement PDF (EN)
  {
    name: 'boldlabs_statement_share',
    language: 'en',
    category: 'UTILITY',
    audience: 'retailer',
    description: 'Statement of account PDF sent from customer page.',
    components: [
      {
        type: 'HEADER',
        format: 'DOCUMENT',
        example: {
          header_handle: ['https://app.boldlabs.in/samples/statement-sample.pdf'],
        },
      },
      {
        type: 'BODY',
        text: 'Dear {{1}}, please find attached your Statement of Account from {{2}} as of {{3}}. Total open balance: Rs. {{4}}. Reply if you notice any discrepancy.',
        example: {
          body_text: [
            ['Sri Murugan Stores', 'Madurai Agro Traders', '01-Dec-2026', '48,200'],
          ],
        },
      },
      {
        type: 'BUTTONS',
        buttons: [{ type: 'QUICK_REPLY', text: 'Need help / Paid' }],
      },
    ],
  },
  // 10. Customer Statement PDF (TA)
  {
    name: 'boldlabs_statement_share',
    language: 'ta',
    category: 'UTILITY',
    audience: 'retailer',
    description: 'Tamil Statement of Account PDF share.',
    components: [
      {
        type: 'HEADER',
        format: 'DOCUMENT',
        example: {
          header_handle: ['https://app.boldlabs.in/samples/statement-sample.pdf'],
        },
      },
      {
        type: 'BODY',
        text: 'வணக்கம் {{1}}, {{2}} நிறுவனத்தின் {{3}} வரையிலான கணக்கு அறிக்கை (Statement) இத்துடன் இணைக்கப்பட்டுள்ளது. மொத்த நிலுவை: ரூ. {{4}}. ஏதேனும் திருத்தம் இருந்தால் தெரிவிக்கவும்.',
        example: {
          body_text: [
            ['ஸ்ரீ முருகன் ஸ்டோர்ஸ்', 'மதுரை அக்ரோ டிரேடர்ஸ்', '01-12-2026', '48,200'],
          ],
        },
      },
      {
        type: 'BUTTONS',
        buttons: [{ type: 'QUICK_REPLY', text: 'உதவி / செலுத்தினேன்' }],
      },
    ],
  },
  // 11. Internal: Owner Daily Summary (EN)
  {
    name: 'boldlabs_owner_daily_summary',
    language: 'en',
    category: 'UTILITY',
    audience: 'internal',
    description: 'Daily morning summary message sent to distributor owner.',
    components: [
      {
        type: 'BODY',
        text: '{{1}}Good morning ({{2}}). Collected yesterday: Rs. {{3}}. Total outstanding: Rs. {{4}} (Overdue: Rs. {{5}}). Promises due today: {{6}}. Broken promises: {{7}}. Top overdue: {{8}}.',
        example: {
          body_text: [
            [
              '',
              'Madurai Agro Traders',
              '1,25,000',
              '18,40,000',
              '9,10,000',
              '6 customers (Rs. 2,30,000)',
              '3',
              'Sri Murugan Stores Rs. 85,000 (42 days)',
            ],
          ],
        },
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'Open Dashboard',
            url: `${DASHBOARD_BASE_URL}{{1}}`,
            example: [`${DASHBOARD_BASE_URL}dash_demo`],
          },
        ],
      },
    ],
  },
  // 12. Internal: Owner Monthly Report (EN)
  {
    name: 'boldlabs_owner_monthly_report',
    language: 'en',
    category: 'UTILITY',
    audience: 'internal',
    description: 'Monthly 1st-of-month ROI & message cost summary for owner.',
    components: [
      {
        type: 'BODY',
        text: 'Monthly report for {{1}} ({{2}}). Overdue now: Rs. {{3}} (vs. Rs. {{4}} at go-live). Paid within 7 days of a reminder this month: Rs. {{5}}. WhatsApp message cost this month: Rs. {{6}}.',
        example: {
          body_text: [
            ['Madurai Agro Traders', 'Nov 2026', '9,10,000', '14,60,000', '3,25,000', '210'],
          ],
        },
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'Open Monthly Report',
            url: `${DASHBOARD_BASE_URL}{{1}}`,
            example: [`${DASHBOARD_BASE_URL}rep_nov26`],
          },
        ],
      },
    ],
  },
  // 13. Internal: Staff Escalation Alert (EN)
  {
    name: 'boldlabs_staff_escalation_alert',
    language: 'en',
    category: 'UTILITY',
    audience: 'internal',
    description: 'Salesman & Owner escalation alert (broken promise, 15+/30+ overdue, Need help).',
    components: [
      {
        type: 'BODY',
        text: 'Collection alert ({{1}}): {{2}} — Customer: {{3}}, Balance: Rs. {{4}}, Details: {{5}}. Please follow up or update status in the app.',
        example: {
          body_text: [
            ['Madurai Agro Traders', 'Broken Promise', 'Sri Murugan Stores', '48,200', 'Promised 01-Dec, unpaid; 18 days overdue'],
          ],
        },
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'View Customer',
            url: `${DASHBOARD_BASE_URL}{{1}}`,
            example: [`${DASHBOARD_BASE_URL}cust_demo`],
          },
        ],
      },
    ],
  },
  // 14. Internal: Monday Upload Nudge (EN)
  {
    name: 'boldlabs_monday_upload_nudge',
    language: 'en',
    category: 'UTILITY',
    audience: 'internal',
    description: 'Weekly upload reminder & stale-data warning to accountant/owner.',
    components: [
      {
        type: 'BODY',
        text: 'Data update reminder for {{1}}: your latest outstanding import was {{2}} ({{3}} days ago). Please upload today’s Tally/Busy/Excel file so reminders use accurate balances.',
        example: {
          body_text: [['Madurai Agro Traders', '24-Nov-2026', '7']],
        },
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'Upload Outstanding',
            url: `${DASHBOARD_BASE_URL}{{1}}`,
            example: [`${DASHBOARD_BASE_URL}import_now`],
          },
        ],
      },
    ],
  },
  // 15. Internal: Evening Approval Nudge (EN)
  {
    name: 'boldlabs_approval_list_nudge',
    language: 'en',
    category: 'UTILITY',
    audience: 'internal',
    description: 'Evening-before approval notification & hold alert for first 14 days.',
    components: [
      {
        type: 'BODY',
        text: 'Action needed for {{1}}: {{2}} reminders totalling Rs. {{3}} are ready for {{4}}. Review, untick any customer or invoice, and tap Approve before {{5}}.',
        example: {
          body_text: [['Madurai Agro Traders', '34', '6,45,000', '02-Dec-2026', '09:30 AM']],
        },
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'URL',
            text: 'Review & Approve',
            url: `${DASHBOARD_BASE_URL}{{1}}`,
            example: [`${DASHBOARD_BASE_URL}approve_demo`],
          },
        ],
      },
    ],
  },
];

/**
 * Validates template body, button count/lengths, and invoice-only Utility guardrails
 * before submitting to Meta Graph API (prevents Utility -> Marketing reclassification).
 */
export function lintMetaUtilityTemplate(template: BoldLabsTemplateDefinition): TemplateLintResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!/^[a-z0-9_]{1,512}$/.test(template.name)) {
    errors.push(`Invalid Meta template name "${template.name}": must be lowercase alphanumeric + underscores.`);
  }

  const bodyComp = template.components.find((c) => c.type === 'BODY');
  if (!bodyComp || !bodyComp.text) {
    errors.push('Template must include a BODY component with text.');
  } else {
    if (bodyComp.text.length > 1024) {
      errors.push(`BODY exceeds 1024 characters (${bodyComp.text.length}).`);
    }

    // Check promotional keywords that trigger Meta Marketing downgrade
    for (const pattern of PROMOTIONAL_PATTERNS) {
      if (pattern.test(bodyComp.text)) {
        errors.push(`Promotional phrase matched ${pattern} — risk of Utility->Marketing downgrade.`);
      }
    }

    // Validate numbered placeholders match example count
    const placeholders = bodyComp.text.match(/\{\{\d+\}\}/g) ?? [];
    const uniquePlaceholders = new Set(placeholders);
    if (uniquePlaceholders.size > 0) {
      const exRow = bodyComp.example?.body_text?.[0];
      if (!exRow || exRow.length !== uniquePlaceholders.size) {
        errors.push(
          `BODY defines ${uniquePlaceholders.size} variables but example.body_text[0] has ${exRow?.length ?? 0}.`
        );
      }
    }
  }

  const buttonsComp = template.components.find((c) => c.type === 'BUTTONS');
  if (buttonsComp?.buttons) {
    if (buttonsComp.buttons.length > 10) {
      errors.push(`Too many buttons (${buttonsComp.buttons.length} > 10).`);
    }
    if (buttonsComp.buttons.length > 3) {
      warnings.push('4+ buttons collapse behind "See all options" on older WhatsApp clients.');
    }

    let urlCount = 0;
    for (const btn of buttonsComp.buttons) {
      if (btn.text.length > 25) {
        errors.push(`Button "${btn.text}" exceeds Meta 25-character limit (${btn.text.length} chars).`);
      }
      if (btn.type === 'URL') {
        urlCount += 1;
        if (!btn.url) {
          errors.push(`URL button "${btn.text}" is missing url.`);
        } else if (btn.url.includes('{{1}}') && (!btn.example || btn.example.length === 0)) {
          errors.push(`Dynamic URL button "${btn.text}" requires an example URL.`);
        }
      }
    }
    if (urlCount > 2) {
      errors.push(`Max 2 URL buttons allowed per template (found ${urlCount}).`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Formats a template definition into the exact Meta Graph API POST /{WABA_ID}/message_templates payload.
 */
export function toMetaCreateTemplatePayload(template: BoldLabsTemplateDefinition) {
  return {
    name: template.name,
    language: template.language,
    category: template.category,
    components: template.components,
  };
}
