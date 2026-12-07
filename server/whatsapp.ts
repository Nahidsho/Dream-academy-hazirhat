import net from 'node:net';
import type {
  SchoolSettings,
  WhatsAppApiConfig,
  WhatsAppMessageLogRecord,
  WhatsAppProviderId,
} from '../src/types/erp.ts';

const VALID_PROVIDERS = new Set<WhatsAppProviderId>([
  'meta_cloud',
  'aisensy',
  'interakt',
  'wati',
  'custom_webhook',
]);

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !h ||
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h === '::1' ||
    h === '0:0:0:0:0:0:0:1'
  ) {
    return true;
  }
  const ipVer = net.isIP(h);
  if (ipVer === 4) {
    const parts = h.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (ipVer === 6) {
    if (h === '::' || h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) {
      return true;
    }
    return false;
  }
  return false;
}

export function sanitizeWhatsAppWebhookUrl(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  let parsed: URL;
  try {
    parsed = new URL(val);
  } catch {
    throw new Error('WhatsApp API Endpoint URL must be a valid HTTPS URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('WhatsApp API Endpoint URL must use https://.');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error('WhatsApp API Endpoint URL cannot target localhost or private network addresses.');
  }
  return parsed.toString();
}

export function normalizeWhatsAppConfig(settings: SchoolSettings): WhatsAppApiConfig {
  const existing = settings.whatsappApi;
  const provider: WhatsAppProviderId =
    existing?.provider && VALID_PROVIDERS.has(existing.provider) ? existing.provider : 'meta_cloud';
  const rawToken = String(existing?.accessToken || '').trim();
  const rawCountry = String(existing?.defaultCountryCode || '91').replace(/\D/g, '') || '91';
  const rawVersion = String(existing?.apiVersion || 'v21.0').trim();
  const safeVersion = /^v\d{1,2}\.\d$/i.test(rawVersion) ? rawVersion : 'v21.0';

  return {
    enabled: Boolean(existing?.enabled),
    provider,
    phoneNumberId: String(existing?.phoneNumberId || '').trim(),
    wabaId: String(existing?.wabaId || '').trim(),
    accessToken: rawToken,
    hasAccessToken: Boolean(rawToken),
    apiVersion: safeVersion,
    senderPhone: String(existing?.senderPhone ?? settings.smsSenderNumber ?? '').trim(),
    webhookUrl: String(existing?.webhookUrl || '').trim(),
    defaultCountryCode: rawCountry.slice(0, 4),
    defaultTemplateName: String(existing?.defaultTemplateName || '').trim(),
    autoSendFeeReceipt: Boolean(existing?.autoSendFeeReceipt),
    autoSendAbsentAlert: Boolean(existing?.autoSendAbsentAlert),
    lastTestedAt: existing?.lastTestedAt,
    lastTestStatus: existing?.lastTestStatus,
    lastTestMessage: existing?.lastTestMessage,
  };
}

export function sanitizeWhatsAppConfigForClient(settings: SchoolSettings): WhatsAppApiConfig {
  const cfg = normalizeWhatsAppConfig(settings);
  return {
    ...cfg,
    accessToken: '',
    hasAccessToken: Boolean(cfg.accessToken),
  };
}

export function mergeWhatsAppConfigUpdate(
  settings: SchoolSettings,
  incoming: Record<string, unknown>
): WhatsAppApiConfig {
  const prev = normalizeWhatsAppConfig(settings);
  const clearToken = Boolean(incoming.clearAccessToken);
  const incomingTokenRaw = typeof incoming.accessToken === 'string' ? incoming.accessToken.trim() : '';
  const nextAccessToken = clearToken
    ? ''
    : incomingTokenRaw && !/^[•*]+$/.test(incomingTokenRaw)
    ? incomingTokenRaw
    : prev.accessToken || '';

  const requestedProvider = String(incoming.provider || prev.provider) as WhatsAppProviderId;
  const provider = VALID_PROVIDERS.has(requestedProvider) ? requestedProvider : prev.provider;

  const rawVersion = String(incoming.apiVersion ?? prev.apiVersion ?? 'v21.0').trim();
  const apiVersion = /^v\d{1,2}\.\d$/i.test(rawVersion) ? rawVersion : 'v21.0';

  const rawWebhook =
    incoming.webhookUrl !== undefined ? String(incoming.webhookUrl || '').trim() : prev.webhookUrl || '';
  const safeWebhookUrl = rawWebhook ? sanitizeWhatsAppWebhookUrl(rawWebhook) : '';

  const defaultCountryCode =
    String(incoming.defaultCountryCode ?? prev.defaultCountryCode ?? '91')
      .replace(/\D/g, '')
      .slice(0, 4) || '91';

  return {
    enabled: incoming.enabled !== undefined ? Boolean(incoming.enabled) : prev.enabled,
    provider,
    phoneNumberId:
      incoming.phoneNumberId !== undefined
        ? String(incoming.phoneNumberId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
        : prev.phoneNumberId,
    wabaId:
      incoming.wabaId !== undefined
        ? String(incoming.wabaId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
        : prev.wabaId,
    accessToken: nextAccessToken,
    hasAccessToken: Boolean(nextAccessToken),
    apiVersion,
    senderPhone:
      incoming.senderPhone !== undefined
        ? String(incoming.senderPhone || '').trim().slice(0, 24)
        : prev.senderPhone,
    webhookUrl: safeWebhookUrl,
    defaultCountryCode,
    defaultTemplateName:
      incoming.defaultTemplateName !== undefined
        ? String(incoming.defaultTemplateName || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80)
        : prev.defaultTemplateName,
    autoSendFeeReceipt:
      incoming.autoSendFeeReceipt !== undefined
        ? Boolean(incoming.autoSendFeeReceipt)
        : prev.autoSendFeeReceipt,
    autoSendAbsentAlert:
      incoming.autoSendAbsentAlert !== undefined
        ? Boolean(incoming.autoSendAbsentAlert)
        : prev.autoSendAbsentAlert,
    lastTestedAt: prev.lastTestedAt,
    lastTestStatus: prev.lastTestStatus,
    lastTestMessage: prev.lastTestMessage,
  };
}

export function normalizeWhatsAppPhone(rawMobile?: string | null, defaultCountryCode = '91'): string {
  const digits = String(rawMobile || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `${defaultCountryCode}${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) {
    return `${defaultCountryCode}${digits.slice(1)}`;
  }
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return '';
}

export interface SendWhatsAppResult {
  ok: boolean;
  providerMessageId?: string;
  error?: string;
  normalizedMobile: string;
}

export async function sendWhatsAppViaApi(params: {
  settings: SchoolSettings;
  mobile: string;
  message: string;
  recipientName?: string;
  category?: WhatsAppMessageLogRecord['category'];
  templateName?: string;
  templateParams?: string[];
  documentUrl?: string;
  documentFilename?: string;
}): Promise<SendWhatsAppResult> {
  const cfg = normalizeWhatsAppConfig(params.settings);
  const normalizedMobile = normalizeWhatsAppPhone(params.mobile, cfg.defaultCountryCode || '91');
  if (!normalizedMobile) {
    return { ok: false, normalizedMobile: '', error: 'Valid 10+ digit WhatsApp mobile number is required.' };
  }
  if (!cfg.enabled) {
    return {
      ok: false,
      normalizedMobile,
      error: 'WhatsApp API is currently disabled in School Settings.',
    };
  }
  const cleanMessage = String(params.message || '').trim();
  if (!cleanMessage) {
    return { ok: false, normalizedMobile, error: 'Message content cannot be empty.' };
  }

  const token = cfg.accessToken || '';
  if (!token) {
    return {
      ok: false,
      normalizedMobile,
      error: 'WhatsApp API Access Token / API Key is not configured.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    if (cfg.provider === 'meta_cloud') {
      const phoneId = (cfg.phoneNumberId || '').trim();
      if (!phoneId) {
        return { ok: false, normalizedMobile, error: 'Meta Phone Number ID is required.' };
      }
      const apiVer = cfg.apiVersion || 'v21.0';
      const endpoint = `https://graph.facebook.com/${encodeURIComponent(apiVer)}/${encodeURIComponent(phoneId)}/messages`;
      const tplName = (params.templateName || cfg.defaultTemplateName || '').trim();
      const payload = tplName
        ? {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: normalizedMobile,
            type: 'template',
            template: {
              name: tplName,
              language: { code: 'en' },
              ...(Array.isArray(params.templateParams) && params.templateParams.length > 0
                ? {
                    components: [
                      {
                        type: 'body',
                        parameters: params.templateParams.map((t) => ({ type: 'text', text: String(t) })),
                      },
                    ],
                  }
                : {}),
            },
          }
        : {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: normalizedMobile,
            type: 'text',
            text: { preview_url: true, body: cleanMessage },
          };

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const json = (await resp.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      };
      if (!resp.ok) {
        return {
          ok: false,
          normalizedMobile,
          error: json.error?.message || `Meta Cloud API HTTP ${resp.status}`,
        };
      }
      const textMsgId = json.messages?.[0]?.id || `meta_${Date.now()}`;

      // If a public HTTPS PDF Receipt URL is attached, send native WhatsApp document message as well
      const docUrl = String(params.documentUrl || '').trim();
      if (docUrl.startsWith('https://')) {
        await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: normalizedMobile,
            type: 'document',
            document: {
              link: docUrl,
              filename: params.documentFilename || 'School-Fee-Receipt.pdf',
              caption: `${params.settings.schoolName || 'School'} — Official Fee Receipt (PDF)`,
            },
          }),
          signal: controller.signal,
        }).catch(() => undefined);
      }

      return {
        ok: true,
        normalizedMobile,
        providerMessageId: textMsgId,
      };
    }

    if (cfg.provider === 'aisensy') {
      const campaignName = (params.templateName || cfg.defaultTemplateName || 'school_erp_notification').trim();
      const docUrl = String(params.documentUrl || '').trim();
      const resp = await fetch('https://backend.aisensy.com/campaign/t1/api/v2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: token,
          campaignName,
          destination: `+${normalizedMobile}`,
          userName: params.recipientName || 'Parent',
          templateParams: params.templateParams && params.templateParams.length > 0
            ? params.templateParams
            : [cleanMessage],
          ...(docUrl.startsWith('https://')
            ? {
                media: {
                  url: docUrl,
                  filename: params.documentFilename || 'School-Fee-Receipt.pdf',
                },
              }
            : {}),
        }),
        signal: controller.signal,
      });
      const json = (await resp.json().catch(() => ({}))) as { submitted_message_id?: string; message?: string };
      if (!resp.ok) {
        return {
          ok: false,
          normalizedMobile,
          error: json.message || `AiSensy HTTP ${resp.status}`,
        };
      }
      return {
        ok: true,
        normalizedMobile,
        providerMessageId: json.submitted_message_id || `ais_${Date.now()}`,
      };
    }

    if (cfg.provider === 'interakt') {
      const cc = cfg.defaultCountryCode || '91';
      const localNum = normalizedMobile.startsWith(cc)
        ? normalizedMobile.slice(cc.length)
        : normalizedMobile;
      const resp = await fetch('https://api.interakt.ai/v1/public/message/', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          countryCode: `+${cc}`,
          phoneNumber: localNum,
          callbackData: params.category || 'SchoolERP',
          type: 'Template',
          template: {
            name: (params.templateName || cfg.defaultTemplateName || 'school_notification').trim(),
            languageCode: 'en',
            bodyValues:
              params.templateParams && params.templateParams.length > 0
                ? params.templateParams
                : [cleanMessage],
          },
        }),
        signal: controller.signal,
      });
      const json = (await resp.json().catch(() => ({}))) as { id?: string; message?: string; result?: boolean };
      if (!resp.ok || json.result === false) {
        return {
          ok: false,
          normalizedMobile,
          error: json.message || `Interakt HTTP ${resp.status}`,
        };
      }
      return {
        ok: true,
        normalizedMobile,
        providerMessageId: json.id || `int_${Date.now()}`,
      };
    }

    if (cfg.provider === 'wati') {
      const base = cfg.webhookUrl ? sanitizeWhatsAppWebhookUrl(cfg.webhookUrl).replace(/\/+$/, '') : '';
      if (!base) {
        return { ok: false, normalizedMobile, error: 'Wati API Endpoint URL (https://...) is required.' };
      }
      const endpoint = `${base}/api/v1/sendSessionMessage/${encodeURIComponent(normalizedMobile)}`;
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messageText: cleanMessage }),
        signal: controller.signal,
      });
      const json = (await resp.json().catch(() => ({}))) as { result?: boolean; info?: string; id?: string };
      if (!resp.ok || json.result === false) {
        return {
          ok: false,
          normalizedMobile,
          error: json.info || `Wati HTTP ${resp.status}`,
        };
      }
      return {
        ok: true,
        normalizedMobile,
        providerMessageId: json.id || `wati_${Date.now()}`,
      };
    }

    // custom_webhook
    const safeUrl = cfg.webhookUrl ? sanitizeWhatsAppWebhookUrl(cfg.webhookUrl) : '';
    if (!safeUrl) {
      return { ok: false, normalizedMobile, error: 'Valid HTTPS Webhook Endpoint URL is required.' };
    }
    const resp = await fetch(safeUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: normalizedMobile,
        recipientName: params.recipientName || '',
        category: params.category || 'Broadcast',
        schoolName: params.settings.schoolName,
        senderPhone: cfg.senderPhone || params.settings.phone,
        message: cleanMessage,
        documentUrl: params.documentUrl || undefined,
        documentFilename: params.documentFilename || undefined,
        templateName: params.templateName || cfg.defaultTemplateName || undefined,
      }),
      signal: controller.signal,
    });
    const text = await resp.text();
    let parsedId = `wh_${Date.now()}`;
    try {
      const j = JSON.parse(text) as { id?: string; messageId?: string; message?: string };
      parsedId = j.id || j.messageId || parsedId;
      if (!resp.ok) {
        return { ok: false, normalizedMobile, error: j.message || `Webhook HTTP ${resp.status}` };
      }
    } catch {
      if (!resp.ok) {
        return { ok: false, normalizedMobile, error: `Webhook HTTP ${resp.status}` };
      }
    }
    return { ok: true, normalizedMobile, providerMessageId: parsedId };
  } catch (err: unknown) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'WhatsApp API request timed out (12s).'
        : err instanceof Error
        ? err.message
        : 'Network error connecting to WhatsApp API.';
    return { ok: false, normalizedMobile, error: msg };
  } finally {
    clearTimeout(timer);
  }
}
