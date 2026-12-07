import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type {
  ErpDatabase,
  IndianGatewayId,
  OnlinePaymentOrderRecord,
  PaymentGatewaysConfig,
} from '../types/erp';
import { apiRequest, formatDateIN, formatINR } from '../utils/format';

interface IndianPaymentGatewaysSettingsProps {
  data: Partial<ErpDatabase>;
  token: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
  onFeedback: (msg: string, err?: string) => void;
}

const GATEWAY_TABS: { id: IndianGatewayId; name: string; subtitle: string; badgeText: string }[] = [
  { id: 'razorpay', name: 'Razorpay', subtitle: 'UPI, Cards, NetBanking', badgeText: 'RZP' },
  { id: 'phonepe_pg', name: 'PhonePe PG', subtitle: 'Standard Checkout API', badgeText: 'पे' },
  { id: 'cashfree', name: 'Cashfree', subtitle: 'Instant PG & Intent', badgeText: 'CF' },
  { id: 'paytm', name: 'Paytm PG', subtitle: 'Paytm Wallet & UPI', badgeText: 'PTM' },
  { id: 'direct_upi', name: 'Direct UPI / QR', subtitle: '0% Fee QR & Intent', badgeText: 'UPI' },
];

export const IndianPaymentGatewaysSettings: React.FC<IndianPaymentGatewaysSettingsProps> = ({
  data,
  token,
  onStateUpdate,
  onFeedback,
}) => {
  const s = data.Settings;
  const existing = s?.paymentGateways;

  const [activeGatewayTab, setActiveGatewayTab] = useState<IndianGatewayId>('razorpay');
  const [enableOnlineFeePayment, setEnableOnlineFeePayment] = useState<boolean>(
    existing?.enableOnlineFeePayment !== false
  );
  const [enableEnquiryPayment, setEnableEnquiryPayment] = useState<boolean>(
    existing?.enableEnquiryPayment ?? s?.enableEnquiryPayment ?? true
  );
  const [admissionEnquiryFee, setAdmissionEnquiryFee] = useState<string>(
    String(s?.admissionEnquiryFee ?? 200)
  );
  const [defaultGateway, setDefaultGateway] = useState<IndianGatewayId>(
    existing?.defaultGateway || 'direct_upi'
  );

  // Direct UPI
  const [directUpi, setDirectUpi] = useState({
    enabled: existing?.directUpi?.enabled !== false,
    upiId: existing?.directUpi?.upiId ?? s?.upiId ?? '',
    merchantName: existing?.directUpi?.merchantName ?? s?.phonepeMerchantName ?? s?.schoolName ?? '',
    phonepeNumber: existing?.directUpi?.phonepeNumber ?? s?.phonepeNumber ?? '',
  });

  // Razorpay
  const [razorpay, setRazorpay] = useState({
    enabled: Boolean(existing?.razorpay?.enabled),
    mode: (existing?.razorpay?.mode || 'test') as 'test' | 'live',
    keyId: existing?.razorpay?.keyId || '',
    keySecret: '',
    hasKeySecret: Boolean(existing?.razorpay?.hasKeySecret),
  });

  // PhonePe PG
  const [phonepePg, setPhonepePg] = useState({
    enabled: Boolean(existing?.phonepePg?.enabled),
    mode: (existing?.phonepePg?.mode || 'uat') as 'uat' | 'prod',
    merchantId: existing?.phonepePg?.merchantId || '',
    saltKey: '',
    saltIndex: existing?.phonepePg?.saltIndex || '1',
    hasSaltKey: Boolean(existing?.phonepePg?.hasSaltKey),
  });

  // Cashfree
  const [cashfree, setCashfree] = useState({
    enabled: Boolean(existing?.cashfree?.enabled),
    mode: (existing?.cashfree?.mode || 'sandbox') as 'sandbox' | 'production',
    appId: existing?.cashfree?.appId || '',
    secretKey: '',
    hasSecretKey: Boolean(existing?.cashfree?.hasSecretKey),
  });

  // Paytm
  const [paytm, setPaytm] = useState({
    enabled: Boolean(existing?.paytm?.enabled),
    mode: (existing?.paytm?.mode || 'staging') as 'staging' | 'production',
    merchantId: existing?.paytm?.merchantId || '',
    merchantKey: '',
    website: existing?.paytm?.website || 'DEFAULT',
    hasMerchantKey: Boolean(existing?.paytm?.hasMerchantKey),
  });

  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [qrPreview, setQrPreview] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [approvingOrderId, setApprovingOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (!s) return;
    const gw: Partial<PaymentGatewaysConfig> = s.paymentGateways || {};
    setEnableOnlineFeePayment(gw.enableOnlineFeePayment !== false);
    setEnableEnquiryPayment(gw.enableEnquiryPayment ?? s.enableEnquiryPayment ?? true);
    setAdmissionEnquiryFee(String(s.admissionEnquiryFee ?? 200));
    setDefaultGateway(gw.defaultGateway || 'direct_upi');
    setDirectUpi({
      enabled: gw.directUpi?.enabled !== false,
      upiId: gw.directUpi?.upiId ?? s.upiId ?? '',
      merchantName: gw.directUpi?.merchantName ?? s.phonepeMerchantName ?? s.schoolName ?? '',
      phonepeNumber: gw.directUpi?.phonepeNumber ?? s.phonepeNumber ?? '',
    });
    setRazorpay((prev) => ({
      enabled: Boolean(gw.razorpay?.enabled),
      mode: gw.razorpay?.mode === 'live' ? 'live' : 'test',
      keyId: gw.razorpay?.keyId || '',
      keySecret: prev.keySecret,
      hasKeySecret: Boolean(gw.razorpay?.hasKeySecret),
    }));
    setPhonepePg((prev) => ({
      enabled: Boolean(gw.phonepePg?.enabled),
      mode: gw.phonepePg?.mode === 'prod' ? 'prod' : 'uat',
      merchantId: gw.phonepePg?.merchantId || '',
      saltKey: prev.saltKey,
      saltIndex: gw.phonepePg?.saltIndex || '1',
      hasSaltKey: Boolean(gw.phonepePg?.hasSaltKey),
    }));
    setCashfree((prev) => ({
      enabled: Boolean(gw.cashfree?.enabled),
      mode: gw.cashfree?.mode === 'production' ? 'production' : 'sandbox',
      appId: gw.cashfree?.appId || '',
      secretKey: prev.secretKey,
      hasSecretKey: Boolean(gw.cashfree?.hasSecretKey),
    }));
    setPaytm((prev) => ({
      enabled: Boolean(gw.paytm?.enabled),
      mode: gw.paytm?.mode === 'production' ? 'production' : 'staging',
      merchantId: gw.paytm?.merchantId || '',
      merchantKey: prev.merchantKey,
      website: gw.paytm?.website || 'DEFAULT',
      hasMerchantKey: Boolean(gw.paytm?.hasMerchantKey),
    }));
  }, [s]);

  useEffect(() => {
    const cleanUpi = directUpi.upiId.trim();
    if (!cleanUpi) {
      setQrPreview('');
      return;
    }
    const name = encodeURIComponent(directUpi.merchantName.trim() || s?.schoolName || 'School Payee');
    const amt = Math.max(1, Number(admissionEnquiryFee) || 200);
    const uri = `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${name}&am=${amt}&cu=INR&tn=Admission+Enquiry+Fee`;
    QRCode.toDataURL(uri, { width: 200, margin: 1 })
      .then((url) => setQrPreview(url))
      .catch(() => setQrPreview(''));
  }, [directUpi.upiId, directUpi.merchantName, admissionEnquiryFee, s?.schoolName]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onFeedback('', '');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/settings/payment-gateways',
        {
          method: 'PUT',
          body: JSON.stringify({
            enableOnlineFeePayment,
            enableEnquiryPayment,
            admissionEnquiryFee: Math.max(0, Number(admissionEnquiryFee) || 0),
            defaultGateway,
            directUpi,
            razorpay: {
              enabled: razorpay.enabled,
              mode: razorpay.mode,
              keyId: razorpay.keyId.trim(),
              keySecret: razorpay.keySecret.trim() || undefined,
            },
            phonepePg: {
              enabled: phonepePg.enabled,
              mode: phonepePg.mode,
              merchantId: phonepePg.merchantId.trim(),
              saltKey: phonepePg.saltKey.trim() || undefined,
              saltIndex: phonepePg.saltIndex.trim() || '1',
            },
            cashfree: {
              enabled: cashfree.enabled,
              mode: cashfree.mode,
              appId: cashfree.appId.trim(),
              secretKey: cashfree.secretKey.trim() || undefined,
            },
            paytm: {
              enabled: paytm.enabled,
              mode: paytm.mode,
              merchantId: paytm.merchantId.trim(),
              merchantKey: paytm.merchantKey.trim() || undefined,
              website: paytm.website.trim() || 'DEFAULT',
            },
          }),
        },
        token
      );
      setRazorpay((p) => ({ ...p, keySecret: '' }));
      setPhonepePg((p) => ({ ...p, saltKey: '' }));
      setCashfree((p) => ({ ...p, secretKey: '' }));
      setPaytm((p) => ({ ...p, merchantKey: '' }));
      onStateUpdate(res.state);
      onFeedback('Indian Payment Gateways configuration saved securely for this school.');
    } catch (error: unknown) {
      onFeedback('', error instanceof Error ? error.message : 'Failed to save payment gateway settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveUtr = async (order: OnlinePaymentOrderRecord) => {
    setApprovingOrderId(order.id);
    onFeedback('', '');
    try {
      const res = await apiRequest<{ receipt: { receiptNo: string }; state: Partial<ErpDatabase> }>(
        '/api/payments/approve-utr',
        {
          method: 'POST',
          body: JSON.stringify({ orderId: order.orderId }),
        },
        token
      );
      onStateUpdate(res.state);
      onFeedback(
        `Verified UPI UTR ${order.transactionRef} and issued Fee Receipt #${res.receipt.receiptNo} for ${order.studentName}.`
      );
    } catch (error: unknown) {
      onFeedback('', error instanceof Error ? error.message : 'Failed to verify UTR payment.');
    } finally {
      setApprovingOrderId(null);
    }
  };

  const isEnabled = (id: IndianGatewayId): boolean => {
    if (id === 'razorpay') return razorpay.enabled;
    if (id === 'phonepe_pg') return phonepePg.enabled;
    if (id === 'cashfree') return cashfree.enabled;
    if (id === 'paytm') return paytm.enabled;
    return directUpi.enabled;
  };

  const pendingUtrOrders = (data.OnlinePaymentOrders || []).filter(
    (o) => o.purpose === 'fee_payment' && o.status === 'pending_verification'
  );

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="space-y-6">
        {/* Global Online Fee & Admission Checkout Controls */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Indian Payment Gateways — Fee Payment &amp; Admission Checkout
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Accept UPI, RuPay, Credit/Debit Cards, NetBanking, and Wallets via India&apos;s leading gateways. All API secrets stay encrypted server-side.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-emerald-700 font-medium">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Multi-Tenant Isolated Keys</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-slate-900">Parent / Student Fee Portal</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Allow parents &amp; students to pay pending fee dues online and receive instant receipts.
                </div>
              </div>
              <input
                type="checkbox"
                checked={enableOnlineFeePayment}
                onChange={(e) => setEnableOnlineFeePayment(e.target.checked)}
                className="mt-1 h-4 w-4 accent-blue-700"
              />
            </label>

            <label className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-slate-900">Online Admission Enquiry Fee</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Collect registration fee directly on your public school admission enquiry form.
                </div>
              </div>
              <input
                type="checkbox"
                checked={enableEnquiryPayment}
                onChange={(e) => setEnableEnquiryPayment(e.target.checked)}
                className="mt-1 h-4 w-4 accent-blue-700"
              />
            </label>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Enquiry Fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={admissionEnquiryFee}
                  onChange={(e) => setAdmissionEnquiryFee(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono font-bold text-slate-900 border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Default Checkout
                </label>
                <select
                  value={defaultGateway}
                  onChange={(e) => setDefaultGateway(e.target.value as IndianGatewayId)}
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-medium text-slate-800"
                >
                  <option value="razorpay">Razorpay</option>
                  <option value="phonepe_pg">PhonePe PG</option>
                  <option value="cashfree">Cashfree</option>
                  <option value="paytm">Paytm PG</option>
                  <option value="direct_upi">Direct UPI / QR</option>
                </select>
              </div>
            </div>
          </div>

          {/* 5 Indian Gateway Selector Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
            {GATEWAY_TABS.map((gw) => {
              const active = activeGatewayTab === gw.id;
              const enabled = isEnabled(gw.id);
              return (
                <button
                  key={gw.id}
                  type="button"
                  onClick={() => setActiveGatewayTab(gw.id)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-blue-700 bg-blue-50/60 text-slate-900'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold whitespace-nowrap">{gw.name}</span>
                    <span
                      className={`text-[10px] font-semibold ${
                        enabled ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {enabled ? 'Active' : 'Off'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate">{gw.subtitle}</div>
                </button>
              );
            })}
          </div>

          {/* Selected Gateway Configuration Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2 border-t border-slate-200">
            <div className="lg:col-span-7 space-y-4">
              {activeGatewayTab === 'razorpay' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">Razorpay Payment Gateway</h4>
                      <p className="text-xs text-slate-500">
                        Accept UPI, Google Pay, PhonePe, Cards, NetBanking &amp; Wallets with instant HMAC verification.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={razorpay.enabled}
                        onChange={(e) => setRazorpay({ ...razorpay, enabled: e.target.checked })}
                        className="h-4 w-4 accent-blue-700"
                      />
                      <span>Enable Razorpay</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Environment Mode
                      </label>
                      <select
                        value={razorpay.mode}
                        onChange={(e) =>
                          setRazorpay({ ...razorpay, mode: e.target.value as 'test' | 'live' })
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="test">Test / Sandbox Mode</option>
                        <option value="live">Live Production Mode</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Razorpay Key ID (Public)
                      </label>
                      <input
                        type="text"
                        value={razorpay.keyId}
                        onChange={(e) => setRazorpay({ ...razorpay, keyId: e.target.value })}
                        placeholder="rzp_test_xxxxxxxxxx or rzp_live_..."
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-slate-500" />
                          <span>Razorpay Key Secret (Server-Only)</span>
                        </label>
                        {razorpay.hasKeySecret && (
                          <span className="text-[11px] font-medium text-emerald-700">
                            Key Secret saved on server
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          type={showSecrets.razorpay ? 'text' : 'password'}
                          value={razorpay.keySecret}
                          onChange={(e) => setRazorpay({ ...razorpay, keySecret: e.target.value })}
                          placeholder={
                            razorpay.hasKeySecret
                              ? 'Leave blank to keep existing stored Key Secret'
                              : 'Enter Razorpay Key Secret'
                          }
                          className="w-full px-3 py-2 pr-9 text-xs font-mono border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowSecrets((p) => ({ ...p, razorpay: !p.razorpay }))
                          }
                          className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                          aria-label="Toggle secret visibility"
                        >
                          {showSecrets.razorpay ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeGatewayTab === 'phonepe_pg' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        PhonePe Payment Gateway (Merchant API)
                      </h4>
                      <p className="text-xs text-slate-500">
                        Official PhonePe PG Standard Checkout with SHA-256 X-VERIFY signature checks.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={phonepePg.enabled}
                        onChange={(e) => setPhonepePg({ ...phonepePg, enabled: e.target.checked })}
                        className="h-4 w-4 accent-[#5f259f]"
                      />
                      <span>Enable PhonePe PG</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Environment Mode
                      </label>
                      <select
                        value={phonepePg.mode}
                        onChange={(e) =>
                          setPhonepePg({ ...phonepePg, mode: e.target.value as 'uat' | 'prod' })
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="uat">UAT / Sandbox Mode</option>
                        <option value="prod">Production Mode</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Merchant ID
                      </label>
                      <input
                        type="text"
                        value={phonepePg.merchantId}
                        onChange={(e) => setPhonepePg({ ...phonepePg, merchantId: e.target.value })}
                        placeholder="e.g. M22XXXXXXXXXX"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-slate-700">
                          Salt Key (Server-Only)
                        </label>
                        {phonepePg.hasSaltKey && (
                          <span className="text-[11px] font-medium text-emerald-700">Saved</span>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          type={showSecrets.phonepePg ? 'text' : 'password'}
                          value={phonepePg.saltKey}
                          onChange={(e) => setPhonepePg({ ...phonepePg, saltKey: e.target.value })}
                          placeholder={
                            phonepePg.hasSaltKey ? 'Keep existing Salt Key' : 'Enter PhonePe Salt Key'
                          }
                          className="w-full px-3 py-2 pr-9 text-xs font-mono border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowSecrets((p) => ({ ...p, phonepePg: !p.phonepePg }))
                          }
                          className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                          aria-label="Toggle secret visibility"
                        >
                          {showSecrets.phonepePg ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Salt Index
                      </label>
                      <input
                        type="text"
                        value={phonepePg.saltIndex}
                        onChange={(e) => setPhonepePg({ ...phonepePg, saltIndex: e.target.value })}
                        placeholder="1"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeGatewayTab === 'cashfree' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">Cashfree Payments PG</h4>
                      <p className="text-xs text-slate-500">
                        Low-cost UPI Intent, Cards, NetBanking &amp; instant settlement orders API v2023-08-01.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cashfree.enabled}
                        onChange={(e) => setCashfree({ ...cashfree, enabled: e.target.checked })}
                        className="h-4 w-4 accent-blue-700"
                      />
                      <span>Enable Cashfree</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Environment Mode
                      </label>
                      <select
                        value={cashfree.mode}
                        onChange={(e) =>
                          setCashfree({
                            ...cashfree,
                            mode: e.target.value as 'sandbox' | 'production',
                          })
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="sandbox">Sandbox Mode</option>
                        <option value="production">Production Mode</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Cashfree App ID
                      </label>
                      <input
                        type="text"
                        value={cashfree.appId}
                        onChange={(e) => setCashfree({ ...cashfree, appId: e.target.value })}
                        placeholder="TEST100... or live App ID"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-slate-700">
                          Cashfree Secret Key (Server-Only)
                        </label>
                        {cashfree.hasSecretKey && (
                          <span className="text-[11px] font-medium text-emerald-700">Saved</span>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          type={showSecrets.cashfree ? 'text' : 'password'}
                          value={cashfree.secretKey}
                          onChange={(e) => setCashfree({ ...cashfree, secretKey: e.target.value })}
                          placeholder={
                            cashfree.hasSecretKey
                              ? 'Leave blank to keep existing Secret Key'
                              : 'Enter Cashfree Secret Key'
                          }
                          className="w-full px-3 py-2 pr-9 text-xs font-mono border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setShowSecrets((p) => ({ ...p, cashfree: !p.cashfree }))
                          }
                          className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                          aria-label="Toggle secret visibility"
                        >
                          {showSecrets.cashfree ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeGatewayTab === 'paytm' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Paytm Payment Gateway (All-in-One)
                      </h4>
                      <p className="text-xs text-slate-500">
                        Accept Paytm Wallet, Paytm UPI, Postpaid, Cards &amp; NetBanking.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={paytm.enabled}
                        onChange={(e) => setPaytm({ ...paytm, enabled: e.target.checked })}
                        className="h-4 w-4 accent-sky-700"
                      />
                      <span>Enable Paytm</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Environment Mode
                      </label>
                      <select
                        value={paytm.mode}
                        onChange={(e) =>
                          setPaytm({
                            ...paytm,
                            mode: e.target.value as 'staging' | 'production',
                          })
                        }
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="staging">Staging / Sandbox</option>
                        <option value="production">Production Mode</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Paytm Merchant ID (MID)
                      </label>
                      <input
                        type="text"
                        value={paytm.merchantId}
                        onChange={(e) => setPaytm({ ...paytm, merchantId: e.target.value })}
                        placeholder="e.g. DIY12386817555501617"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-slate-700">
                          Merchant Key (Server-Only)
                        </label>
                        {paytm.hasMerchantKey && (
                          <span className="text-[11px] font-medium text-emerald-700">Saved</span>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          type={showSecrets.paytm ? 'text' : 'password'}
                          value={paytm.merchantKey}
                          onChange={(e) => setPaytm({ ...paytm, merchantKey: e.target.value })}
                          placeholder={
                            paytm.hasMerchantKey ? 'Keep existing Merchant Key' : 'Enter Paytm Merchant Key'
                          }
                          className="w-full px-3 py-2 pr-9 text-xs font-mono border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSecrets((p) => ({ ...p, paytm: !p.paytm }))}
                          className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                          aria-label="Toggle secret visibility"
                        >
                          {showSecrets.paytm ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Paytm Website Name
                      </label>
                      <input
                        type="text"
                        value={paytm.website}
                        onChange={(e) => setPaytm({ ...paytm, website: e.target.value })}
                        placeholder="DEFAULT or WEBSTAGING"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeGatewayTab === 'direct_upi' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">
                        Direct UPI / QR (PhonePe, Google Pay, Paytm, BHIM)
                      </h4>
                      <p className="text-xs text-slate-500">
                        Zero gateway fee (0% MDR). Funds settle straight into the school bank account via UPI QR or deep link.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={directUpi.enabled}
                        onChange={(e) => setDirectUpi({ ...directUpi, enabled: e.target.checked })}
                        className="h-4 w-4 accent-emerald-700"
                      />
                      <span>Enable Direct UPI</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        School UPI ID *
                      </label>
                      <input
                        type="text"
                        value={directUpi.upiId}
                        onChange={(e) =>
                          setDirectUpi({ ...directUpi, upiId: e.target.value.trim() })
                        }
                        placeholder="e.g. 9864078312@ybl or school@okaxis"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Beneficiary / Merchant Display Name
                      </label>
                      <input
                        type="text"
                        value={directUpi.merchantName}
                        onChange={(e) =>
                          setDirectUpi({ ...directUpi, merchantName: e.target.value })
                        }
                        placeholder={s?.schoolName || 'School Name'}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Registered PhonePe / UPI Mobile
                      </label>
                      <input
                        type="tel"
                        value={directUpi.phonepeNumber}
                        onChange={(e) =>
                          setDirectUpi({
                            ...directUpi,
                            phonepeNumber: e.target.value.replace(/[^\d+\s-]/g, ''),
                          })
                        }
                        placeholder="e.g. 9864078312"
                        className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="pt-3 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>{busy ? 'Saving Gateways...' : 'Save All Payment Gateways'}</span>
                </button>
                <span className="text-[11px] text-slate-500">
                  Test/Sandbox modes allow instant end-to-end checkout testing before adding live merchant keys.
                </span>
              </div>
            </div>

            {/* Right Column: Live QR Preview + Active Gateway Summary */}
            <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-blue-700" />
                    <span>Live School UPI QR Preview</span>
                  </h4>
                  <span className="text-[11px] font-medium text-slate-500">
                    {directUpi.enabled ? 'Active' : 'Off'} · {formatINR(Number(admissionEnquiryFee) || 0)}
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-white border border-slate-200 flex flex-col items-center text-center space-y-2.5">
                  <div className="text-xs font-bold text-slate-900">
                    {directUpi.merchantName.trim() || s?.schoolName || 'School Account'}
                  </div>
                  {qrPreview ? (
                    <img
                      src={qrPreview}
                      alt="School UPI QR Preview"
                      className="w-36 h-36 object-contain border border-slate-100 rounded-lg p-1"
                    />
                  ) : (
                    <div className="w-36 h-36 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-[11px] text-slate-400 p-3">
                      <Smartphone className="w-6 h-6 mb-1 text-slate-300" />
                      <span>Set UPI ID in Direct UPI tab</span>
                    </div>
                  )}
                  {directUpi.upiId && (
                    <div className="flex items-center gap-1.5 text-xs font-mono text-slate-800">
                      <span>{directUpi.upiId}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(directUpi.upiId);
                          setCopiedUpi(true);
                          setTimeout(() => setCopiedUpi(false), 1800);
                        }}
                        className="p-1 text-slate-500 hover:text-slate-900"
                        title="Copy UPI ID"
                      >
                        {copiedUpi ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="text-[11px] text-slate-600 space-y-1 border-t border-slate-200 pt-3">
                <div className="font-semibold text-slate-800">Enabled Gateways for Parents &amp; Admissions:</div>
                <div className="flex flex-wrap gap-x-2 gap-y-1">
                  {GATEWAY_TABS.filter((g) => isEnabled(g.id)).length > 0 ? (
                    GATEWAY_TABS.filter((g) => isEnabled(g.id)).map((g, i, arr) => (
                      <span key={g.id} className="font-medium text-emerald-700">
                        {g.name}
                        {i < arr.length - 1 ? ' ·' : ''}
                      </span>
                    ))
                  ) : (
                    <span className="text-amber-700">No gateway currently enabled</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>

      {/* Pending Direct UPI UTR Approvals */}
      {pendingUtrOrders.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h4 className="font-display text-sm font-bold text-slate-900">
                Pending Direct UPI UTR Submissions ({pendingUtrOrders.length})
              </h4>
              <p className="text-xs text-slate-500">
                Match the UTR against your school bank / UPI statement, then click Verify to issue an official fee receipt.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Submitted</th>
                  <th className="py-2.5 px-4 font-medium">Student</th>
                  <th className="py-2.5 px-4 font-medium">UTR / Reference</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingUtrOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                      {formatDateIN(ord.createdAt)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{ord.studentName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Adm #{ord.admissionNo} · {ord.payerMobile}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                      {ord.transactionRef}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatINR(ord.amount)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        disabled={approvingOrderId === ord.id}
                        onClick={() => handleApproveUtr(ord)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {approvingOrderId === ord.id ? 'Issuing...' : 'Verify & Issue Receipt'}
                        </span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
