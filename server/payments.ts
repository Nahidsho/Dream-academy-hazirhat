import crypto from 'node:crypto';
import type {
  IndianGatewayId,
  PaymentGatewaysConfig,
  PublicPaymentGatewayInfo,
  SchoolSettings,
} from '../src/types/erp.ts';
import { sanitizeWhatsAppConfigForClient } from './whatsapp.ts';

export const GATEWAY_DISPLAY_NAME: Record<
  IndianGatewayId,
  'Razorpay' | 'PhonePe PG' | 'Cashfree' | 'Paytm' | 'UPI'
> = {
  razorpay: 'Razorpay',
  phonepe_pg: 'PhonePe PG',
  cashfree: 'Cashfree',
  paytm: 'Paytm',
  direct_upi: 'UPI',
};

export function normalizePaymentGatewaysConfig(settings: SchoolSettings): PaymentGatewaysConfig {
  const existing = settings.paymentGateways;
  return {
    enableOnlineFeePayment: existing?.enableOnlineFeePayment !== false,
    enableEnquiryPayment:
      existing?.enableEnquiryPayment !== undefined
        ? Boolean(existing.enableEnquiryPayment)
        : settings.enableEnquiryPayment !== false,
    defaultGateway: existing?.defaultGateway || 'direct_upi',
    directUpi: {
      enabled: existing?.directUpi?.enabled !== false,
      upiId: String(existing?.directUpi?.upiId ?? settings.upiId ?? '').trim(),
      merchantName: String(
        existing?.directUpi?.merchantName ??
          settings.phonepeMerchantName ??
          settings.schoolName ??
          ''
      ).trim(),
      phonepeNumber: String(
        existing?.directUpi?.phonepeNumber ?? settings.phonepeNumber ?? ''
      ).trim(),
    },
    razorpay: {
      enabled: Boolean(existing?.razorpay?.enabled),
      mode: existing?.razorpay?.mode === 'live' ? 'live' : 'test',
      keyId: String(existing?.razorpay?.keyId || '').trim(),
      keySecret: String(existing?.razorpay?.keySecret || '').trim(),
      hasKeySecret: Boolean(existing?.razorpay?.keySecret),
    },
    phonepePg: {
      enabled: Boolean(existing?.phonepePg?.enabled),
      mode: existing?.phonepePg?.mode === 'prod' ? 'prod' : 'uat',
      merchantId: String(existing?.phonepePg?.merchantId || '').trim(),
      saltKey: String(existing?.phonepePg?.saltKey || '').trim(),
      saltIndex: String(existing?.phonepePg?.saltIndex || '1').trim() || '1',
      hasSaltKey: Boolean(existing?.phonepePg?.saltKey),
    },
    cashfree: {
      enabled: Boolean(existing?.cashfree?.enabled),
      mode: existing?.cashfree?.mode === 'production' ? 'production' : 'sandbox',
      appId: String(existing?.cashfree?.appId || '').trim(),
      secretKey: String(existing?.cashfree?.secretKey || '').trim(),
      hasSecretKey: Boolean(existing?.cashfree?.secretKey),
    },
    paytm: {
      enabled: Boolean(existing?.paytm?.enabled),
      mode: existing?.paytm?.mode === 'production' ? 'production' : 'staging',
      merchantId: String(existing?.paytm?.merchantId || '').trim(),
      merchantKey: String(existing?.paytm?.merchantKey || '').trim(),
      website: String(existing?.paytm?.website || 'DEFAULT').trim() || 'DEFAULT',
      hasMerchantKey: Boolean(existing?.paytm?.merchantKey),
    },
  };
}

export function getPublicPaymentGatewayInfo(settings: SchoolSettings): PublicPaymentGatewayInfo {
  const cfg = normalizePaymentGatewaysConfig(settings);
  return {
    enableOnlineFeePayment: cfg.enableOnlineFeePayment,
    enableEnquiryPayment: cfg.enableEnquiryPayment,
    defaultGateway: cfg.defaultGateway,
    directUpi: {
      enabled: cfg.directUpi.enabled,
      upiId: cfg.directUpi.upiId,
      merchantName: cfg.directUpi.merchantName || settings.schoolName,
      phonepeNumber: cfg.directUpi.phonepeNumber,
    },
    razorpay: {
      enabled: cfg.razorpay.enabled,
      mode: cfg.razorpay.mode,
      keyId: cfg.razorpay.keyId,
      hasKeySecret: Boolean(cfg.razorpay.keySecret),
    },
    phonepePg: {
      enabled: cfg.phonepePg.enabled,
      mode: cfg.phonepePg.mode,
      merchantId: cfg.phonepePg.merchantId,
      saltIndex: cfg.phonepePg.saltIndex,
      hasSaltKey: Boolean(cfg.phonepePg.saltKey),
    },
    cashfree: {
      enabled: cfg.cashfree.enabled,
      mode: cfg.cashfree.mode,
      appId: cfg.cashfree.appId,
      hasSecretKey: Boolean(cfg.cashfree.secretKey),
    },
    paytm: {
      enabled: cfg.paytm.enabled,
      mode: cfg.paytm.mode,
      merchantId: cfg.paytm.merchantId,
      website: cfg.paytm.website,
      hasMerchantKey: Boolean(cfg.paytm.merchantKey),
    },
  };
}

export function sanitizeSettingsForClient(settings: SchoolSettings): SchoolSettings {
  const publicGw = getPublicPaymentGatewayInfo(settings);
  return {
    ...settings,
    paymentGateways: {
      enableOnlineFeePayment: publicGw.enableOnlineFeePayment,
      enableEnquiryPayment: publicGw.enableEnquiryPayment,
      defaultGateway: publicGw.defaultGateway,
      directUpi: publicGw.directUpi,
      razorpay: {
        ...publicGw.razorpay,
        keySecret: '',
      },
      phonepePg: {
        ...publicGw.phonepePg,
        saltKey: '',
      },
      cashfree: {
        ...publicGw.cashfree,
        secretKey: '',
      },
      paytm: {
        ...publicGw.paytm,
        merchantKey: '',
      },
    },
    whatsappApi: sanitizeWhatsAppConfigForClient(settings),
  };
}

function resolveSecretUpdate(
  existingSecret: string | undefined,
  incomingSecret: unknown,
  clearFlag?: boolean
): string {
  if (clearFlag) return '';
  if (typeof incomingSecret !== 'string') return existingSecret || '';
  const trimmed = incomingSecret.trim();
  if (!trimmed || /^[•*]+$/.test(trimmed)) {
    return existingSecret || '';
  }
  return trimmed;
}

export function mergePaymentGatewaysUpdate(
  settings: SchoolSettings,
  incoming: Record<string, unknown>
): PaymentGatewaysConfig {
  const prev = normalizePaymentGatewaysConfig(settings);
  const nextDirect = (incoming.directUpi || {}) as Record<string, unknown>;
  const nextRzp = (incoming.razorpay || {}) as Record<string, unknown>;
  const nextPpg = (incoming.phonepePg || {}) as Record<string, unknown>;
  const nextCf = (incoming.cashfree || {}) as Record<string, unknown>;
  const nextPaytm = (incoming.paytm || {}) as Record<string, unknown>;

  const validGateways: IndianGatewayId[] = [
    'razorpay',
    'phonepe_pg',
    'cashfree',
    'paytm',
    'direct_upi',
  ];
  const requestedDefault = String(incoming.defaultGateway || prev.defaultGateway) as IndianGatewayId;

  const merged: PaymentGatewaysConfig = {
    enableOnlineFeePayment:
      incoming.enableOnlineFeePayment !== undefined
        ? Boolean(incoming.enableOnlineFeePayment)
        : prev.enableOnlineFeePayment,
    enableEnquiryPayment:
      incoming.enableEnquiryPayment !== undefined
        ? Boolean(incoming.enableEnquiryPayment)
        : prev.enableEnquiryPayment,
    defaultGateway: validGateways.includes(requestedDefault) ? requestedDefault : prev.defaultGateway,
    directUpi: {
      enabled:
        nextDirect.enabled !== undefined ? Boolean(nextDirect.enabled) : prev.directUpi.enabled,
      upiId: String(
        nextDirect.upiId !== undefined ? nextDirect.upiId : incoming.upiId ?? prev.directUpi.upiId
      ).trim(),
      merchantName: String(
        nextDirect.merchantName !== undefined
          ? nextDirect.merchantName
          : incoming.phonepeMerchantName ?? prev.directUpi.merchantName
      ).trim(),
      phonepeNumber: String(
        nextDirect.phonepeNumber !== undefined
          ? nextDirect.phonepeNumber
          : incoming.phonepeNumber ?? prev.directUpi.phonepeNumber ?? ''
      ).trim(),
    },
    razorpay: {
      enabled: nextRzp.enabled !== undefined ? Boolean(nextRzp.enabled) : prev.razorpay.enabled,
      mode: nextRzp.mode === 'live' ? 'live' : nextRzp.mode === 'test' ? 'test' : prev.razorpay.mode,
      keyId: String(nextRzp.keyId !== undefined ? nextRzp.keyId : prev.razorpay.keyId).trim(),
      keySecret: resolveSecretUpdate(
        prev.razorpay.keySecret,
        nextRzp.keySecret,
        Boolean(nextRzp.clearSecret)
      ),
    },
    phonepePg: {
      enabled: nextPpg.enabled !== undefined ? Boolean(nextPpg.enabled) : prev.phonepePg.enabled,
      mode: nextPpg.mode === 'prod' ? 'prod' : nextPpg.mode === 'uat' ? 'uat' : prev.phonepePg.mode,
      merchantId: String(
        nextPpg.merchantId !== undefined ? nextPpg.merchantId : prev.phonepePg.merchantId
      ).trim(),
      saltKey: resolveSecretUpdate(
        prev.phonepePg.saltKey,
        nextPpg.saltKey,
        Boolean(nextPpg.clearSecret)
      ),
      saltIndex:
        String(nextPpg.saltIndex !== undefined ? nextPpg.saltIndex : prev.phonepePg.saltIndex || '1').trim() ||
        '1',
    },
    cashfree: {
      enabled: nextCf.enabled !== undefined ? Boolean(nextCf.enabled) : prev.cashfree.enabled,
      mode:
        nextCf.mode === 'production'
          ? 'production'
          : nextCf.mode === 'sandbox'
            ? 'sandbox'
            : prev.cashfree.mode,
      appId: String(nextCf.appId !== undefined ? nextCf.appId : prev.cashfree.appId).trim(),
      secretKey: resolveSecretUpdate(
        prev.cashfree.secretKey,
        nextCf.secretKey,
        Boolean(nextCf.clearSecret)
      ),
    },
    paytm: {
      enabled: nextPaytm.enabled !== undefined ? Boolean(nextPaytm.enabled) : prev.paytm.enabled,
      mode:
        nextPaytm.mode === 'production'
          ? 'production'
          : nextPaytm.mode === 'staging'
            ? 'staging'
            : prev.paytm.mode,
      merchantId: String(
        nextPaytm.merchantId !== undefined ? nextPaytm.merchantId : prev.paytm.merchantId
      ).trim(),
      merchantKey: resolveSecretUpdate(
        prev.paytm.merchantKey,
        nextPaytm.merchantKey,
        Boolean(nextPaytm.clearSecret)
      ),
      website:
        String(
          nextPaytm.website !== undefined ? nextPaytm.website : prev.paytm.website || 'DEFAULT'
        ).trim() || 'DEFAULT',
    },
  };

  merged.razorpay.hasKeySecret = Boolean(merged.razorpay.keySecret);
  merged.phonepePg.hasSaltKey = Boolean(merged.phonepePg.saltKey);
  merged.cashfree.hasSecretKey = Boolean(merged.cashfree.secretKey);
  merged.paytm.hasMerchantKey = Boolean(merged.paytm.merchantKey);

  // Sync legacy settings properties for backward compatibility
  settings.paymentGateways = merged;
  settings.upiId = merged.directUpi.upiId;
  settings.phonepeMerchantName = merged.directUpi.merchantName;
  settings.phonepeNumber = merged.directUpi.phonepeNumber;
  settings.enableEnquiryPayment = merged.enableEnquiryPayment;
  if (incoming.admissionEnquiryFee !== undefined) {
    settings.admissionEnquiryFee = Math.max(0, Number(incoming.admissionEnquiryFee) || 0);
  }

  return merged;
}

export function signSandboxToken(
  secret: string,
  orderId: string,
  gateway: IndianGatewayId,
  amount: number
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`SANDBOX|${orderId}|${gateway}|${amount.toFixed(2)}`)
    .digest('hex');
}

export function verifySandboxToken(
  secret: string,
  orderId: string,
  gateway: IndianGatewayId,
  amount: number,
  token: string
): boolean {
  if (!token) return false;
  const expected = signSandboxToken(secret, orderId, gateway, amount);
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface GatewayInitiationResult {
  gateway: IndianGatewayId;
  providerOrderId: string;
  isSandboxSimulation: boolean;
  sandboxToken?: string;
  checkoutMode:
    | 'razorpay_sdk'
    | 'cashfree_sdk'
    | 'redirect_url'
    | 'direct_upi'
    | 'sandbox_modal';
  keyId?: string;
  paymentSessionId?: string;
  redirectUrl?: string;
  upiUri?: string;
  phonepeUri?: string;
  warningNote?: string;
}

export async function initiateIndianGatewayOrder(params: {
  gateway: IndianGatewayId;
  internalOrderId: string;
  amountINR: number;
  purpose: 'fee_payment' | 'admission_enquiry';
  schoolName: string;
  payerName: string;
  payerMobile: string;
  returnUrl: string;
  callbackUrl: string;
  config: PaymentGatewaysConfig;
  sandboxSecret: string;
}): Promise<GatewayInitiationResult> {
  const {
    gateway,
    internalOrderId,
    amountINR,
    purpose,
    schoolName,
    payerName,
    payerMobile,
    returnUrl,
    callbackUrl,
    config,
    sandboxSecret,
  } = params;

  if (gateway === 'direct_upi') {
    const upiId = config.directUpi.upiId.trim();
    if (!upiId) {
      throw new Error('School UPI ID is not configured yet.');
    }
    const payeeName = config.directUpi.merchantName || schoolName;
    const note =
      purpose === 'admission_enquiry'
        ? `Admission Enquiry - ${payerName || 'Student'}`
        : `Fee - ${payerName || internalOrderId}`;
    const q = `pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${amountINR.toFixed(
      2
    )}&cu=INR&tn=${encodeURIComponent(note)}`;
    return {
      gateway,
      providerOrderId: internalOrderId,
      isSandboxSimulation: false,
      checkoutMode: 'direct_upi',
      upiUri: `upi://pay?${q}`,
      phonepeUri: `phonepe://pay?${q}`,
    };
  }

  if (gateway === 'razorpay') {
    const { keyId, keySecret, mode } = config.razorpay;
    if (keyId && keySecret) {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(amountINR * 100),
          currency: 'INR',
          receipt: internalOrderId,
          notes: {
            purpose,
            schoolName,
            payerName,
            payerMobile,
          },
        }),
      });
      const data = (await rzpRes.json().catch(() => ({}))) as {
        id?: string;
        error?: { description?: string };
      };
      if (!rzpRes.ok || !data.id) {
        throw new Error(
          data.error?.description || 'Razorpay API rejected order creation. Check Key ID & Secret.'
        );
      }
      return {
        gateway,
        providerOrderId: data.id,
        isSandboxSimulation: false,
        checkoutMode: 'razorpay_sdk',
        keyId,
      };
    }
    if (mode === 'live') {
      throw new Error(
        'Razorpay Live Mode requires both Key ID and Key Secret in Settings → Payment Gateways.'
      );
    }
    return {
      gateway,
      providerOrderId: `order_rzp_test_${internalOrderId}`,
      isSandboxSimulation: true,
      sandboxToken: signSandboxToken(sandboxSecret, internalOrderId, gateway, amountINR),
      checkoutMode: 'sandbox_modal',
      keyId: keyId || 'rzp_test_sandbox',
      warningNote:
        'Test Checkout Simulation active. Enter your Razorpay Key ID & Key Secret in Settings to launch live Razorpay Checkout.',
    };
  }

  if (gateway === 'phonepe_pg') {
    const { merchantId, saltKey, saltIndex, mode } = config.phonepePg;
    if (merchantId && saltKey) {
      const payload = {
        merchantId,
        merchantTransactionId: internalOrderId,
        merchantUserId: `USR_${payerMobile || 'GUEST'}`,
        amount: Math.round(amountINR * 100),
        redirectUrl: returnUrl,
        redirectMode: 'REDIRECT',
        callbackUrl,
        mobileNumber: payerMobile || undefined,
        paymentInstrument: { type: 'PAY_PAGE' },
      };
      const base64Payload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
      const idx = saltIndex || '1';
      const checksum =
        crypto
          .createHash('sha256')
          .update(`${base64Payload}/pg/v1/pay${saltKey}`)
          .digest('hex') + `###${idx}`;
      const apiBase =
        mode === 'prod'
          ? 'https://api.phonepe.com/apis/hermes'
          : 'https://api-preprod.phonepe.com/apis/pg-sandbox';
      const pgRes = await fetch(`${apiBase}/pg/v1/pay`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-VERIFY': checksum,
        },
        body: JSON.stringify({ request: base64Payload }),
      });
      const pgData = (await pgRes.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        data?: { instrumentResponse?: { redirectInfo?: { url?: string } } };
      };
      const redirectUrl = pgData.data?.instrumentResponse?.redirectInfo?.url;
      if (!pgRes.ok || !pgData.success || !redirectUrl) {
        throw new Error(
          pgData.message || 'PhonePe PG API order initiation failed. Verify Merchant ID & Salt Key.'
        );
      }
      return {
        gateway,
        providerOrderId: internalOrderId,
        isSandboxSimulation: false,
        checkoutMode: 'redirect_url',
        redirectUrl,
      };
    }
    if (mode === 'prod') {
      throw new Error(
        'PhonePe PG Production Mode requires Merchant ID and Salt Key in Settings → Payment Gateways.'
      );
    }
    return {
      gateway,
      providerOrderId: `ppg_uat_${internalOrderId}`,
      isSandboxSimulation: true,
      sandboxToken: signSandboxToken(sandboxSecret, internalOrderId, gateway, amountINR),
      checkoutMode: 'sandbox_modal',
      warningNote:
        'PhonePe PG UAT Sandbox Simulation active. Save your Merchant ID & Salt Key in Settings for live PhonePe PG.',
    };
  }

  if (gateway === 'cashfree') {
    const { appId, secretKey, mode } = config.cashfree;
    if (appId && secretKey) {
      const apiBase =
        mode === 'production'
          ? 'https://api.cashfree.com/pg/orders'
          : 'https://sandbox.cashfree.com/pg/orders';
      const cfRes = await fetch(apiBase, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-version': '2023-08-01',
          'x-client-id': appId,
          'x-client-secret': secretKey,
        },
        body: JSON.stringify({
          order_id: internalOrderId,
          order_amount: Number(amountINR.toFixed(2)),
          order_currency: 'INR',
          customer_details: {
            customer_id: `CUST_${payerMobile || internalOrderId}`,
            customer_name: payerName || 'Student Guardian',
            customer_phone: /^\d{10}$/.test(payerMobile) ? payerMobile : '9999999999',
          },
          order_meta: {
            return_url: `${returnUrl}?order_id={order_id}`,
          },
        }),
      });
      const cfData = (await cfRes.json().catch(() => ({}))) as {
        order_id?: string;
        payment_session_id?: string;
        message?: string;
      };
      if (!cfRes.ok || !cfData.payment_session_id) {
        throw new Error(
          cfData.message || 'Cashfree API rejected order creation. Verify App ID & Secret Key.'
        );
      }
      return {
        gateway,
        providerOrderId: cfData.order_id || internalOrderId,
        isSandboxSimulation: false,
        checkoutMode: 'cashfree_sdk',
        keyId: appId,
        paymentSessionId: cfData.payment_session_id,
      };
    }
    if (mode === 'production') {
      throw new Error(
        'Cashfree Production Mode requires App ID and Secret Key in Settings → Payment Gateways.'
      );
    }
    return {
      gateway,
      providerOrderId: `cf_sandbox_${internalOrderId}`,
      isSandboxSimulation: true,
      sandboxToken: signSandboxToken(sandboxSecret, internalOrderId, gateway, amountINR),
      checkoutMode: 'sandbox_modal',
      keyId: appId || 'cf_sandbox',
      warningNote:
        'Cashfree Sandbox Simulation active. Save your App ID & Secret Key in Settings for live Cashfree Checkout.',
    };
  }

  // Paytm
  const { merchantId, merchantKey, mode } = config.paytm;
  if (mode === 'production' && (!merchantId || !merchantKey)) {
    throw new Error(
      'Paytm Production Mode requires Merchant ID and Merchant Key in Settings → Payment Gateways.'
    );
  }
  return {
    gateway: 'paytm',
    providerOrderId: `ptm_${internalOrderId}`,
    isSandboxSimulation: true,
    sandboxToken: signSandboxToken(sandboxSecret, internalOrderId, 'paytm', amountINR),
    checkoutMode: 'sandbox_modal',
    keyId: merchantId || 'PAYTM_STAGING',
    warningNote:
      merchantId && merchantKey
        ? 'Paytm Payment Gateway staged checkout session.'
        : 'Paytm Staging Simulation active. Save your Merchant ID & Merchant Key in Settings for production.',
  };
}

export async function verifyGatewayPaymentProof(params: {
  gateway: IndianGatewayId;
  internalOrderId: string;
  providerOrderId: string;
  providerPaymentId?: string;
  providerSignature?: string;
  amountINR: number;
  isSandboxSimulation: boolean;
  sandboxToken?: string;
  config: PaymentGatewaysConfig;
  sandboxSecret: string;
}): Promise<{ verified: boolean; gatewayPaymentId: string; reason?: string }> {
  const {
    gateway,
    internalOrderId,
    providerOrderId,
    providerPaymentId,
    providerSignature,
    amountINR,
    isSandboxSimulation,
    sandboxToken,
    config,
    sandboxSecret,
  } = params;

  if (isSandboxSimulation) {
    const ok = verifySandboxToken(
      sandboxSecret,
      internalOrderId,
      gateway,
      amountINR,
      sandboxToken || ''
    );
    if (!ok) {
      return { verified: false, gatewayPaymentId: '', reason: 'Invalid sandbox verification token.' };
    }
    return {
      verified: true,
      gatewayPaymentId:
        providerPaymentId || `pay_test_${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
    };
  }

  if (gateway === 'razorpay') {
    const keySecret = config.razorpay.keySecret || '';
    if (!keySecret || !providerOrderId || !providerPaymentId || !providerSignature) {
      return {
        verified: false,
        gatewayPaymentId: '',
        reason: 'Missing Razorpay signature parameters.',
      };
    }
    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${providerOrderId}|${providerPaymentId}`)
      .digest('hex');
    const a = Buffer.from(providerSignature, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return {
        verified: false,
        gatewayPaymentId: '',
        reason: 'Razorpay payment signature verification failed.',
      };
    }
    return { verified: true, gatewayPaymentId: providerPaymentId };
  }

  if (gateway === 'phonepe_pg') {
    const { merchantId, saltKey, saltIndex, mode } = config.phonepePg;
    if (!merchantId || !saltKey) {
      return { verified: false, gatewayPaymentId: '', reason: 'PhonePe PG credentials missing.' };
    }
    const apiPath = `/pg/v1/status/${encodeURIComponent(merchantId)}/${encodeURIComponent(
      internalOrderId
    )}`;
    const checksum =
      crypto.createHash('sha256').update(`${apiPath}${saltKey}`).digest('hex') +
      `###${saltIndex || '1'}`;
    const apiBase =
      mode === 'prod'
        ? 'https://api.phonepe.com/apis/hermes'
        : 'https://api-preprod.phonepe.com/apis/pg-sandbox';
    const stRes = await fetch(`${apiBase}${apiPath}`, {
      headers: {
        'Content-Type': 'application/json',
        'X-VERIFY': checksum,
        'X-MERCHANT-ID': merchantId,
      },
    });
    const stData = (await stRes.json().catch(() => ({}))) as {
      success?: boolean;
      code?: string;
      data?: { transactionId?: string; amount?: number; state?: string };
    };
    const expectedPaise = Math.round(amountINR * 100);
    if (
      stRes.ok &&
      stData.success &&
      (stData.code === 'PAYMENT_SUCCESS' || stData.data?.state === 'COMPLETED') &&
      (!stData.data?.amount || Math.abs(stData.data.amount - expectedPaise) <= 1)
    ) {
      return {
        verified: true,
        gatewayPaymentId: stData.data?.transactionId || internalOrderId,
      };
    }
    return {
      verified: false,
      gatewayPaymentId: '',
      reason: 'PhonePe PG payment is not confirmed as paid yet.',
    };
  }

  if (gateway === 'cashfree') {
    const { appId, secretKey, mode } = config.cashfree;
    if (!appId || !secretKey) {
      return { verified: false, gatewayPaymentId: '', reason: 'Cashfree credentials missing.' };
    }
    const apiBase =
      mode === 'production'
        ? 'https://api.cashfree.com/pg/orders'
        : 'https://sandbox.cashfree.com/pg/orders';
    const cfRes = await fetch(`${apiBase}/${encodeURIComponent(providerOrderId)}`, {
      headers: {
        'x-api-version': '2023-08-01',
        'x-client-id': appId,
        'x-client-secret': secretKey,
      },
    });
    const cfData = (await cfRes.json().catch(() => ({}))) as {
      order_status?: string;
      order_amount?: number;
      cf_order_id?: string | number;
    };
    if (
      cfRes.ok &&
      cfData.order_status === 'PAID' &&
      Math.abs(Number(cfData.order_amount || 0) - amountINR) < 1
    ) {
      return {
        verified: true,
        gatewayPaymentId: String(providerPaymentId || cfData.cf_order_id || providerOrderId),
      };
    }
    return {
      verified: false,
      gatewayPaymentId: '',
      reason: 'Cashfree order is not in PAID status.',
    };
  }

  return { verified: false, gatewayPaymentId: '', reason: 'Unsupported verification mode.' };
}
