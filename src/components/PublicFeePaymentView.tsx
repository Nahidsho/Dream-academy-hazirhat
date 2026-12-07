import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  IndianRupee,
  Lock,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type {
  FeeCollectionRecord,
  FeePaymentLinkRecord,
  IndianGatewayId,
  PublicPaymentGatewayInfo,
} from '../types/erp';
import { apiRequest, formatINR } from '../utils/format';
import {
  type CreateOrderResponse,
  INDIAN_GATEWAY_LABELS,
  launchCashfreeCheckout,
  launchRazorpayCheckout,
} from '../utils/paymentCheckout';

interface PublicPaymentLinkPayload {
  schoolId: string;
  schoolName: string;
  schoolPhone?: string;
  schoolAddress?: string;
  smallTitleImage?: string;
  paymentGateways: PublicPaymentGatewayInfo;
  link: FeePaymentLinkRecord;
  student: {
    id: string;
    name: string;
    admissionNo: string;
    className: string;
    section?: string;
    fatherName?: string;
    mobile?: string;
  };
  pendingAmount: number;
  receipt?: FeeCollectionRecord;
  pdfUrl?: string;
}

interface PublicFeePaymentViewProps {
  linkToken: string;
  schoolParam?: string;
  paymentReturnOrderId?: string;
  onExitToPortal: () => void;
}

export const PublicFeePaymentView: React.FC<PublicFeePaymentViewProps> = ({
  linkToken,
  schoolParam,
  paymentReturnOrderId,
  onExitToPortal,
}) => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [payload, setPayload] = useState<PublicPaymentLinkPayload | null>(null);

  const [payAmount, setPayAmount] = useState('');
  const [selectedGateway, setSelectedGateway] = useState<IndianGatewayId>('direct_upi');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [utrNumber, setUtrNumber] = useState('');
  const [utrSubmitted, setUtrSubmitted] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sandboxOrder, setSandboxOrder] = useState<CreateOrderResponse | null>(null);
  const [sandboxMethod, setSandboxMethod] = useState<'UPI / QR' | 'Debit / Credit Card' | 'NetBanking'>('UPI / QR');
  const [paidResult, setPaidResult] = useState<{
    receiptNo?: string;
    paymentId?: string;
    gatewayName: string;
    amount: number;
    pdfUrl?: string;
    whatsappText?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    const qs = schoolParam ? `?school=${encodeURIComponent(schoolParam)}` : '';
    apiRequest<PublicPaymentLinkPayload>(`/api/public/payment-link/${encodeURIComponent(linkToken)}${qs}`)
      .then(async (res) => {
        if (!active) return;
        setPayload(res);
        setPayAmount(String(Math.max(1, Math.round(res.link.amount || res.pendingAmount || 500))));

        const gw = res.paymentGateways;
        const available: IndianGatewayId[] = [];
        if (gw.razorpay?.enabled) available.push('razorpay');
        if (gw.phonepePg?.enabled) available.push('phonepe_pg');
        if (gw.cashfree?.enabled) available.push('cashfree');
        if (gw.paytm?.enabled) available.push('paytm');
        if (gw.directUpi?.enabled && gw.directUpi.upiId) available.push('direct_upi');
        if (gw.defaultGateway && available.includes(gw.defaultGateway)) {
          setSelectedGateway(gw.defaultGateway);
        } else if (available[0]) {
          setSelectedGateway(available[0]);
        }

        if (res.link.status === 'Paid' && res.receipt) {
          setPaidResult({
            receiptNo: res.receipt.receiptNo,
            paymentId: res.receipt.gatewayPaymentId || res.link.gatewayPaymentId,
            gatewayName: res.receipt.paymentMode,
            amount: res.receipt.amountPaid,
            pdfUrl: res.pdfUrl,
          });
        } else if (paymentReturnOrderId && res.link.status === 'Active') {
          try {
            const vRes = await apiRequest<{
              verified: boolean;
              receipt?: FeeCollectionRecord;
              pdfUrl?: string;
              whatsappText?: string;
              gatewayPaymentId?: string;
              paymentMode?: string;
            }>('/api/payments/verify', {
              method: 'POST',
              body: JSON.stringify({
                schoolId: res.schoolId,
                orderId: paymentReturnOrderId,
                paymentLinkToken: linkToken,
              }),
            });
            if (active && vRes.verified) {
              setPaidResult({
                receiptNo: vRes.receipt?.receiptNo,
                paymentId: vRes.gatewayPaymentId,
                gatewayName: vRes.paymentMode || 'Online Gateway',
                amount: vRes.receipt?.amountPaid || res.link.amount,
                pdfUrl: vRes.pdfUrl,
                whatsappText: vRes.whatsappText,
              });
            }
          } catch {
            // Gateway may still be pending; parent can retry
          }
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load fee payment link.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [linkToken, schoolParam, paymentReturnOrderId]);

  const availableGateways = useMemo<IndianGatewayId[]>(() => {
    const gw = payload?.paymentGateways;
    if (!gw) return [];
    const list: IndianGatewayId[] = [];
    if (gw.razorpay?.enabled) list.push('razorpay');
    if (gw.phonepePg?.enabled) list.push('phonepe_pg');
    if (gw.cashfree?.enabled) list.push('cashfree');
    if (gw.paytm?.enabled) list.push('paytm');
    if (gw.directUpi?.enabled && gw.directUpi.upiId) list.push('direct_upi');
    return list;
  }, [payload]);

  const amtNum = Math.max(1, Math.round(Number(payAmount) || 0));
  const cleanUpi = (payload?.paymentGateways?.directUpi?.upiId || '').trim();
  const beneficiaryName = (
    payload?.paymentGateways?.directUpi?.merchantName ||
    payload?.schoolName ||
    'School'
  ).trim();
  const upiNote = payload ? `Fee ${payload.student.admissionNo || payload.student.name}` : 'School Fee';

  const upiIntentUri = cleanUpi
    ? `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(
        beneficiaryName
      )}&am=${amtNum}&cu=INR&tn=${encodeURIComponent(upiNote)}`
    : '';
  const phonepeUri = cleanUpi
    ? `phonepe://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(
        beneficiaryName
      )}&am=${amtNum}&cu=INR&tn=${encodeURIComponent(upiNote)}`
    : '';

  useEffect(() => {
    if (!cleanUpi || selectedGateway !== 'direct_upi' || !upiIntentUri) return;
    QRCode.toDataURL(upiIntentUri, {
      width: 240,
      margin: 1.5,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [upiIntentUri, cleanUpi, selectedGateway]);

  const completeVerification = async (params: {
    orderId: string;
    schoolId: string;
    gatewayOrderId?: string;
    gatewayPaymentId?: string;
    gatewaySignature?: string;
    sandboxToken?: string;
    gatewayName: string;
  }) => {
    setBusy(true);
    setErrorMsg('');
    try {
      const verifyRes = await apiRequest<{
        verified: boolean;
        receipt?: FeeCollectionRecord;
        pdfUrl?: string;
        whatsappText?: string;
        gatewayPaymentId: string;
        paymentMode: string;
      }>('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: params.schoolId,
          orderId: params.orderId,
          gatewayOrderId: params.gatewayOrderId,
          gatewayPaymentId: params.gatewayPaymentId,
          gatewaySignature: params.gatewaySignature,
          sandboxToken: params.sandboxToken,
          paymentLinkToken: linkToken,
        }),
      });
      setSandboxOrder(null);
      setPaidResult({
        receiptNo: verifyRes.receipt?.receiptNo,
        paymentId: verifyRes.gatewayPaymentId,
        gatewayName: verifyRes.paymentMode || params.gatewayName,
        amount: verifyRes.receipt?.amountPaid || amtNum,
        pdfUrl: verifyRes.pdfUrl,
        whatsappText: verifyRes.whatsappText,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartGatewayPayment = async () => {
    if (!payload) return;
    if (amtNum < 1) {
      setErrorMsg('Enter a valid amount of at least ₹1.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const order = await apiRequest<CreateOrderResponse>('/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: payload.schoolId,
          purpose: 'fee_payment',
          gateway: selectedGateway,
          studentId: payload.student.id,
          amount: amtNum,
          payerName: payload.student.fatherName || payload.student.name,
          payerMobile: payload.student.mobile,
          paymentLinkToken: linkToken,
        }),
      });

      if (order.checkoutMode === 'razorpay_sdk') {
        setBusy(false);
        await launchRazorpayCheckout({
          order,
          description: `School Fee · ${payload.student.name} (${payload.student.className})`,
          payerName: payload.student.fatherName || payload.student.name,
          payerMobile: payload.student.mobile || '',
          onSuccess: (proof) => {
            completeVerification({
              orderId: order.orderId,
              schoolId: order.schoolId,
              gatewayOrderId: proof.gatewayOrderId,
              gatewayPaymentId: proof.gatewayPaymentId,
              gatewaySignature: proof.gatewaySignature,
              gatewayName: 'Razorpay',
            });
          },
          onFailure: (msg) => setErrorMsg(msg),
        });
        return;
      }

      if (order.checkoutMode === 'cashfree_sdk') {
        setBusy(false);
        await launchCashfreeCheckout({
          order,
          mode: payload.paymentGateways.cashfree?.mode === 'production' ? 'production' : 'sandbox',
          onSuccess: () => {
            completeVerification({
              orderId: order.orderId,
              schoolId: order.schoolId,
              gatewayOrderId: order.providerOrderId,
              gatewayName: 'Cashfree',
            });
          },
          onFailure: (msg) => setErrorMsg(msg),
        });
        return;
      }

      if (order.checkoutMode === 'redirect_url' && order.redirectUrl) {
        window.location.assign(order.redirectUrl);
        return;
      }

      if (order.checkoutMode === 'sandbox_modal') {
        setSandboxOrder(order);
        setBusy(false);
        return;
      }
      setBusy(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start payment.');
      setBusy(false);
    }
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payload || !utrNumber.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await apiRequest('/api/payments/submit-utr', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: payload.schoolId,
          studentId: payload.student.id,
          amount: amtNum,
          utrNumber: utrNumber.trim().toUpperCase(),
          paymentLinkToken: linkToken,
        }),
      });
      setUtrSubmitted(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit UTR.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 flex flex-col items-center justify-center">
      <div className="max-w-xl w-full bg-white border border-slate-200 rounded-2xl shadow-lg overflow-hidden">
        {/* School Top Bar */}
        <div className="bg-slate-900 text-white px-6 py-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {payload?.smallTitleImage ? (
              <img
                src={payload.smallTitleImage}
                alt={payload.schoolName}
                className="w-11 h-11 rounded-xl bg-white object-contain p-1 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <IndianRupee className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs text-blue-300 font-semibold uppercase tracking-wider">
                Official School Fee Payment Link
              </div>
              <h1 className="font-display text-base sm:text-lg font-bold truncate">
                {payload?.schoolName || 'School Online Fee Portal'}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitToPortal}
            className="text-xs text-slate-300 hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>School Login</span>
          </button>
        </div>

        <div className="p-6 space-y-5">
          {loading && (
            <div className="py-12 text-center text-xs text-slate-500">
              Loading fee payment details...
            </div>
          )}

          {!loading && loadError && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-3">
              <div className="flex items-center gap-2 font-bold">
                <AlertCircle className="w-4 h-4 text-rose-600" />
                <span>Payment Link Unavailable</span>
              </div>
              <p>{loadError}</p>
              <button
                type="button"
                onClick={onExitToPortal}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer"
              >
                Open School ERP Login
              </button>
            </div>
          )}

          {!loading && payload && (
            <>
              {/* Student Summary Box */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Student Name</div>
                  <div className="font-bold text-slate-900">{payload.student.name}</div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500">Admission No.</div>
                  <div className="font-mono font-bold text-blue-700">{payload.student.admissionNo}</div>
                </div>
                <div>
                  <div className="text-slate-500">Class</div>
                  <div className="font-semibold text-slate-800">
                    {payload.student.className} {payload.student.section ? `(${payload.student.section})` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-slate-500">Parent / Guardian</div>
                  <div className="font-semibold text-slate-800">{payload.student.fatherName || 'Parent'}</div>
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}

              {paidResult ? (
                <div className="space-y-4">
                  <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                      <div>
                        <h2 className="font-display text-base font-bold text-slate-900">
                          Fee Paid &amp; Marked Automatically in School ERP
                        </h2>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Payment verified via {paidResult.gatewayName}. Your fee receipt PDF has been generated and sent to WhatsApp (when configured).
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-emerald-200 text-xs">
                      <div>
                        <div className="text-slate-500">Receipt Number</div>
                        <div className="font-mono font-bold text-slate-900">
                          #{paidResult.receiptNo || 'Issued'}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Amount Paid</div>
                        <div className="font-mono font-bold text-emerald-800">
                          {formatINR(paidResult.amount)}
                        </div>
                      </div>
                      {paidResult.paymentId && (
                        <div className="col-span-2">
                          <div className="text-slate-500">Transaction Reference</div>
                          <div className="font-mono text-slate-800 break-all">{paidResult.paymentId}</div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {paidResult.pdfUrl && (
                      <a
                        href={paidResult.pdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download PDF Fee Receipt</span>
                      </a>
                    )}
                    {paidResult.whatsappText && (
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(paidResult.whatsappText)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Save Receipt to WhatsApp</span>
                      </a>
                    )}
                  </div>
                </div>
              ) : payload.link.status === 'Expired' ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  This fee payment link has expired. Please request a fresh payment link from the school office.
                </div>
              ) : sandboxOrder ? (
                <div className="p-5 rounded-xl border border-slate-200 bg-slate-50 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        {INDIAN_GATEWAY_LABELS[sandboxOrder.gateway].title} Checkout
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Order: {sandboxOrder.orderId} · Test Mode
                      </div>
                    </div>
                    <div className="text-base font-bold font-mono tabular-nums text-blue-700">
                      {formatINR(sandboxOrder.amount)}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['UPI / QR', 'Debit / Credit Card', 'NetBanking'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSandboxMethod(m)}
                        className={`py-2 px-2.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          sandboxMethod === m
                            ? 'border-blue-700 bg-blue-50 text-blue-900 font-semibold'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        completeVerification({
                          orderId: sandboxOrder.orderId,
                          schoolId: sandboxOrder.schoolId,
                          gatewayOrderId: sandboxOrder.providerOrderId,
                          sandboxToken: sandboxOrder.sandboxToken,
                          gatewayName: INDIAN_GATEWAY_LABELS[sandboxOrder.gateway].title,
                        })
                      }
                      className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>
                        {busy
                          ? 'Verifying & Issuing Receipt...'
                          : `Authorize & Pay ${formatINR(sandboxOrder.amount)} (${sandboxMethod})`}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setSandboxOrder(null)}
                      className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700"
                    >
                      Back
                    </button>
                  </div>
                </div>
              ) : availableGateways.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  Online payment gateway is not enabled by {payload.schoolName} yet. Please contact school office.
                </div>
              ) : (
                <>
                  {/* Amount Editor */}
                  <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 font-medium">Current Pending Fee Balance:</span>
                      <span className="font-mono font-bold text-red-600">
                        {formatINR(payload.pendingAmount)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 pt-1.5 border-t border-blue-200/80">
                      <label className="text-xs font-semibold text-slate-800 whitespace-nowrap">
                        Payable Amount (₹):
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                        className="flex-1 px-3 py-1.5 text-sm font-bold font-mono text-slate-900 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  {/* Gateway Choices */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                      Select Payment Method
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {availableGateways.map((gwId) => {
                        const info = INDIAN_GATEWAY_LABELS[gwId];
                        const active = selectedGateway === gwId;
                        return (
                          <button
                            key={gwId}
                            type="button"
                            onClick={() => {
                              setSelectedGateway(gwId);
                              setErrorMsg('');
                            }}
                            className={`p-3 rounded-xl border text-left transition-colors cursor-pointer flex items-center gap-3 ${
                              active
                                ? 'border-blue-700 bg-blue-50 text-slate-900'
                                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <div
                              className={`w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                                active ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {info.shortCode}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{info.title}</div>
                              <div className="text-[11px] text-slate-500 truncate">{info.methods}</div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {selectedGateway !== 'direct_upi' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleStartGatewayPayment}
                      className="w-full py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>
                        {busy
                          ? 'Initiating Payment...'
                          : `Pay ${formatINR(amtNum)} via ${INDIAN_GATEWAY_LABELS[selectedGateway].title}`}
                      </span>
                    </button>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        <a
                          href={phonepeUri}
                          className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#5f259f] text-white font-bold text-xs"
                        >
                          <Smartphone className="w-4 h-4" />
                          <span>PhonePe</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href={upiIntentUri}
                          className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-blue-700 text-white font-bold text-xs"
                        >
                          <Smartphone className="w-4 h-4" />
                          <span>GPay / Paytm</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>

                      <div className="flex flex-col sm:flex-row items-center gap-4 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                        {qrDataUrl && (
                          <div className="bg-white p-2 rounded-lg border border-slate-200 flex flex-col items-center">
                            <img src={qrDataUrl} alt="UPI QR" className="w-28 h-28 object-contain" />
                            <span className="text-[10px] text-slate-500 mt-1 flex items-center gap-1">
                              <QrCode className="w-3 h-3" />
                              Scan ₹{amtNum}
                            </span>
                          </div>
                        )}
                        <div className="flex-1 text-xs space-y-2">
                          <div className="text-slate-500">School UPI ID:</div>
                          <div className="flex items-center gap-1.5">
                            <code className="font-mono font-bold bg-white border border-slate-300 px-2 py-1 rounded">
                              {cleanUpi}
                            </code>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(cleanUpi);
                                setCopiedUpi(true);
                                setTimeout(() => setCopiedUpi(false), 2000);
                              }}
                              className="p-1.5 rounded border border-slate-300 bg-white cursor-pointer"
                            >
                              {copiedUpi ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      {utrSubmitted ? (
                        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                          UTR submitted! Once verified by {payload.schoolName} office, your fee receipt PDF will be sent automatically via WhatsApp.
                        </div>
                      ) : (
                        <form onSubmit={handleSubmitUtr} className="flex items-center gap-2">
                          <input
                            type="text"
                            required
                            value={utrNumber}
                            onChange={(e) => setUtrNumber(e.target.value.replace(/\s+/g, ''))}
                            placeholder="Enter 12-digit UPI UTR / Ref No."
                            className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                          >
                            Submit UTR
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Direct Verified Fee Payment</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Instant PDF Receipt</span>
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
