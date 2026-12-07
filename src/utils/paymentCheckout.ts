import type { IndianGatewayId } from '../types/erp';

export interface CreateOrderResponse {
  orderId: string;
  schoolId: string;
  amount: number;
  currency: 'INR';
  schoolName: string;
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

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
    Cashfree?: (opts: { mode: 'sandbox' | 'production' }) => {
      checkout: (opts: { paymentSessionId: string; redirectTarget: string }) => Promise<{
        error?: { message?: string };
        paymentDetails?: unknown;
      }>;
    };
  }
}

function loadExternalScript(src: string, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.getElementById(id)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.id = id;
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Unable to load payment script: ${src}`));
    document.body.appendChild(script);
  });
}

export async function launchRazorpayCheckout(params: {
  order: CreateOrderResponse;
  description: string;
  payerName: string;
  payerMobile: string;
  onSuccess: (proof: {
    gatewayOrderId: string;
    gatewayPaymentId: string;
    gatewaySignature: string;
  }) => void;
  onFailure: (message: string) => void;
}): Promise<void> {
  await loadExternalScript('https://checkout.razorpay.com/v1/checkout.js', 'rzp-checkout-js');
  if (!window.Razorpay) {
    params.onFailure('Razorpay checkout failed to initialize.');
    return;
  }
  const rzp = new window.Razorpay({
    key: params.order.keyId,
    amount: Math.round(params.order.amount * 100),
    currency: 'INR',
    name: params.order.schoolName,
    description: params.description,
    order_id: params.order.providerOrderId,
    prefill: {
      name: params.payerName,
      contact: params.payerMobile,
    },
    theme: { color: '#1d4ed8' },
    handler: (resp: {
      razorpay_order_id?: string;
      razorpay_payment_id?: string;
      razorpay_signature?: string;
    }) => {
      params.onSuccess({
        gatewayOrderId: resp.razorpay_order_id || params.order.providerOrderId,
        gatewayPaymentId: resp.razorpay_payment_id || '',
        gatewaySignature: resp.razorpay_signature || '',
      });
    },
    modal: {
      ondismiss: () => params.onFailure('Payment cancelled before completion.'),
    },
  });
  rzp.open();
}

export async function launchCashfreeCheckout(params: {
  order: CreateOrderResponse;
  mode: 'sandbox' | 'production';
  onSuccess: () => void;
  onFailure: (message: string) => void;
}): Promise<void> {
  await loadExternalScript('https://sdk.cashfree.com/js/v3/cashfree.js', 'cashfree-sdk-js');
  if (!window.Cashfree || !params.order.paymentSessionId) {
    params.onFailure('Cashfree checkout failed to initialize.');
    return;
  }
  const cf = window.Cashfree({ mode: params.mode });
  const result = await cf.checkout({
    paymentSessionId: params.order.paymentSessionId,
    redirectTarget: '_modal',
  });
  if (result.error) {
    params.onFailure(result.error.message || 'Cashfree payment failed or was cancelled.');
    return;
  }
  params.onSuccess();
}

export const INDIAN_GATEWAY_LABELS: Record<
  IndianGatewayId,
  { title: string; methods: string; shortCode: string }
> = {
  razorpay: {
    title: 'Razorpay',
    methods: 'UPI, Cards, NetBanking, Wallets',
    shortCode: 'RZP',
  },
  phonepe_pg: {
    title: 'PhonePe PG',
    methods: 'PhonePe App, UPI, Cards',
    shortCode: 'पे',
  },
  cashfree: {
    title: 'Cashfree',
    methods: 'UPI Intent, RuPay, NetBanking',
    shortCode: 'CF',
  },
  paytm: {
    title: 'Paytm',
    methods: 'Paytm Wallet, UPI, Cards',
    shortCode: 'PTM',
  },
  direct_upi: {
    title: 'Direct UPI / QR',
    methods: 'GPay, PhonePe, Paytm, BHIM (0% Fee)',
    shortCode: 'UPI',
  },
};
