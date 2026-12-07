import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  IndianRupee,
  Lock,
  MessageCircle,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import type {
  ErpDatabase,
  FeeCollectionRecord,
  IndianGatewayId,
  PublicPaymentGatewayInfo,
  StudentRecord,
} from '../types/erp';
import { apiRequest, formatINR } from '../utils/format';
import {
  type CreateOrderResponse,
  INDIAN_GATEWAY_LABELS,
  launchCashfreeCheckout,
  launchRazorpayCheckout,
} from '../utils/paymentCheckout';

interface ParentOnlinePaymentModalProps {
  student: StudentRecord;
  pendingAmount: number;
  schoolName: string;
  schoolId?: string;
  upiId: string;
  phonepeMerchantName?: string;
  paymentGateways?: PublicPaymentGatewayInfo;
  token?: string;
  onPaymentSuccess?: (nextState: Partial<ErpDatabase>, receipt?: FeeCollectionRecord) => void;
  onClose: () => void;
}

export const ParentOnlinePaymentModal: React.FC<ParentOnlinePaymentModalProps> = ({
  student,
  pendingAmount,
  schoolName,
  schoolId,
  upiId,
  phonepeMerchantName,
  paymentGateways,
  token,
  onPaymentSuccess,
  onClose,
}) => {
  const availableGateways = useMemo<IndianGatewayId[]>(() => {
    if (!paymentGateways) {
      return upiId.trim() ? ['direct_upi'] : [];
    }
    const list: IndianGatewayId[] = [];
    if (paymentGateways.razorpay?.enabled) list.push('razorpay');
    if (paymentGateways.phonepePg?.enabled) list.push('phonepe_pg');
    if (paymentGateways.cashfree?.enabled) list.push('cashfree');
    if (paymentGateways.paytm?.enabled) list.push('paytm');
    if (paymentGateways.directUpi?.enabled && (paymentGateways.directUpi.upiId || upiId).trim()) {
      list.push('direct_upi');
    }
    if (list.length === 0 && upiId.trim()) {
      list.push('direct_upi');
    }
    return list;
  }, [paymentGateways, upiId]);

  const defaultSelected = useMemo<IndianGatewayId>(() => {
    if (
      paymentGateways?.defaultGateway &&
      availableGateways.includes(paymentGateways.defaultGateway)
    ) {
      return paymentGateways.defaultGateway;
    }
    return availableGateways[0] || 'direct_upi';
  }, [paymentGateways, availableGateways]);

  const [selectedGateway, setSelectedGateway] = useState<IndianGatewayId>(defaultSelected);
  useEffect(() => {
    if (!availableGateways.includes(selectedGateway) && availableGateways.length > 0) {
      setSelectedGateway(defaultSelected);
    }
  }, [availableGateways, defaultSelected, selectedGateway]);

  const [payAmount, setPayAmount] = useState<string>(
    pendingAmount > 0 ? String(Math.round(pendingAmount)) : '1000'
  );
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [utrNumber, setUtrNumber] = useState('');
  const [utrSubmitted, setUtrSubmitted] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sandboxOrder, setSandboxOrder] = useState<CreateOrderResponse | null>(null);
  const [sandboxMethod, setSandboxMethod] = useState<'UPI / QR' | 'Debit / Credit Card' | 'NetBanking'>('UPI / QR');
  const [paidReceipt, setPaidReceipt] = useState<{
    receiptNo?: string;
    paymentId: string;
    gatewayName: string;
    amount: number;
    pdfUrl?: string;
    whatsappText?: string;
  } | null>(null);

  const cleanUpi = (paymentGateways?.directUpi?.upiId || upiId || '').trim();
  const beneficiaryName = (
    paymentGateways?.directUpi?.merchantName ||
    phonepeMerchantName ||
    schoolName
  ).trim();
  const amtNum = Math.max(1, Math.round(Number(payAmount) || 0));

  const note = `Fee ${student.admissionNo || student.name}`;
  const upiIntentUri = cleanUpi
    ? `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(
        beneficiaryName
      )}&am=${amtNum}&cu=INR&tn=${encodeURIComponent(note)}`
    : '';
  const phonepeUri = cleanUpi
    ? `phonepe://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(
        beneficiaryName
      )}&am=${amtNum}&cu=INR&tn=${encodeURIComponent(note)}`
    : '';

  useEffect(() => {
    if (!cleanUpi || selectedGateway !== 'direct_upi') return;
    QRCode.toDataURL(upiIntentUri, {
      width: 240,
      margin: 1.5,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [upiIntentUri, cleanUpi, selectedGateway]);

  const handleCopyUpi = () => {
    if (!cleanUpi) return;
    navigator.clipboard?.writeText(cleanUpi);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2500);
  };

  const handleLaunchUpi = (uri: string) => {
    if (!uri) return;
    window.location.href = uri;
  };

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
        gatewayPaymentId: string;
        paymentMode: string;
        pdfUrl?: string;
        whatsappText?: string;
        state?: Partial<ErpDatabase>;
      }>(
        '/api/payments/verify',
        {
          method: 'POST',
          body: JSON.stringify({
            schoolId: params.schoolId,
            orderId: params.orderId,
            gatewayOrderId: params.gatewayOrderId,
            gatewayPaymentId: params.gatewayPaymentId,
            gatewaySignature: params.gatewaySignature,
            sandboxToken: params.sandboxToken,
          }),
        },
        token
      );

      setSandboxOrder(null);
      setPaidReceipt({
        receiptNo: verifyRes.receipt?.receiptNo,
        paymentId: verifyRes.gatewayPaymentId,
        gatewayName: verifyRes.paymentMode || params.gatewayName,
        amount: verifyRes.receipt?.amountPaid || amtNum,
        pdfUrl: verifyRes.pdfUrl,
        whatsappText: verifyRes.whatsappText,
      });
      if (verifyRes.state && onPaymentSuccess) {
        onPaymentSuccess(verifyRes.state, verifyRes.receipt);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Payment verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartGatewayPayment = async () => {
    if (amtNum < 1) {
      setErrorMsg('Enter a valid amount of at least ₹1.');
      return;
    }
    setBusy(true);
    setErrorMsg('');
    try {
      const order = await apiRequest<CreateOrderResponse>(
        '/api/payments/create-order',
        {
          method: 'POST',
          body: JSON.stringify({
            schoolId,
            purpose: 'fee_payment',
            gateway: selectedGateway,
            studentId: student.id,
            amount: amtNum,
            payerName: student.fatherName || student.name,
            payerMobile: student.mobile,
          }),
        },
        token
      );

      if (order.checkoutMode === 'razorpay_sdk') {
        setBusy(false);
        await launchRazorpayCheckout({
          order,
          description: `School Fee · ${student.name} (${student.className})`,
          payerName: student.fatherName || student.name,
          payerMobile: student.mobile,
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
          mode: paymentGateways?.cashfree?.mode === 'production' ? 'production' : 'sandbox',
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
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start online payment.');
      setBusy(false);
    }
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUtr = utrNumber.trim().toUpperCase();
    if (!cleanUtr) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await apiRequest<{ state?: Partial<ErpDatabase> }>(
        '/api/payments/submit-utr',
        {
          method: 'POST',
          body: JSON.stringify({
            studentId: student.id,
            amount: amtNum,
            utrNumber: cleanUtr,
          }),
        },
        token
      );
      setUtrSubmitted(true);
      if (res.state && onPaymentSuccess) {
        onPaymentSuccess(res.state);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit UTR reference.');
    } finally {
      setBusy(false);
    }
  };

  const onlineDisabledBySchool = paymentGateways?.enableOnlineFeePayment === false;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full p-5 sm:p-6 text-slate-800 space-y-4 my-8 border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
              <IndianRupee className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-sm sm:text-base text-slate-900 leading-tight">
                Online School Fee Payment
              </h3>
              <p className="text-xs text-slate-500">
                {student.name} · {student.className} ({student.admissionNo})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Close payment modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {/* Paid Receipt Confirmation */}
        {paidReceipt ? (
          <div className="space-y-4 py-2">
            <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-display text-base font-bold text-slate-900">
                    Fee Payment Successful
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Your fee payment has been verified via {paidReceipt.gatewayName} and recorded in the school ledger.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-emerald-200 text-xs">
                <div>
                  <div className="text-slate-500">Receipt Number</div>
                  <div className="font-mono font-bold text-slate-900">
                    #{paidReceipt.receiptNo || 'Issued'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Amount Paid</div>
                  <div className="font-mono font-bold text-emerald-800">
                    {formatINR(paidReceipt.amount)}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-slate-500">Transaction Reference</div>
                  <div className="font-mono text-slate-800 break-all">{paidReceipt.paymentId}</div>
                </div>
              </div>
            </div>
            {(paidReceipt.pdfUrl || paidReceipt.whatsappText) && (
              <div className="flex flex-wrap gap-2">
                {paidReceipt.pdfUrl && (
                  <a
                    href={paidReceipt.pdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PDF Receipt</span>
                  </a>
                )}
                {paidReceipt.whatsappText && (
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(paidReceipt.whatsappText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg bg-[#25D366] hover:bg-[#1ebe5b] text-white text-xs font-bold transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp Receipt</span>
                  </a>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
            >
              Done &amp; View Updated Ledger
            </button>
          </div>
        ) : sandboxOrder ? (
          /* Gateway Checkout Simulation Window (when gateway is in Test/Sandbox mode) */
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

            {sandboxOrder.warningNote && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                {sandboxOrder.warningNote}
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">Select Payment Instrument</div>
              <div className="grid grid-cols-3 gap-2">
                {(['UPI / QR', 'Debit / Credit Card', 'NetBanking'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSandboxMethod(m)}
                    className={`py-2 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      sandboxMethod === m
                        ? 'border-blue-700 bg-blue-50 text-blue-900 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-2">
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
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {busy
                    ? 'Verifying...'
                    : `Authorize & Pay ${formatINR(sandboxOrder.amount)} (${sandboxMethod})`}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setSandboxOrder(null)}
                className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Back
              </button>
            </div>
          </div>
        ) : onlineDisabledBySchool || availableGateways.length === 0 ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-800 space-y-2">
            <p className="font-semibold">Online Fee Payment Not Configured Yet</p>
            <p className="text-amber-700">
              {schoolName} has not enabled an Indian Payment Gateway or UPI ID in Settings yet. Please contact the school office.
            </p>
          </div>
        ) : (
          <>
            {/* Amount Box */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600">Total Outstanding Balance:</span>
                <span className="font-bold text-red-600 font-mono tabular-nums">
                  {formatINR(pendingAmount)}
                </span>
              </div>
              <div className="flex items-center gap-2 pt-1 border-t border-slate-200">
                <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                  Amount to Pay (₹):
                </label>
                <div className="relative flex-1">
                  <span className="absolute left-3 top-2 text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    min="1"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full pl-7 pr-3 py-1.5 text-sm font-bold font-mono tabular-nums text-slate-900 border border-slate-300 rounded-lg bg-white focus:outline-blue-600"
                  />
                </div>
              </div>
            </div>

            {/* Indian Gateway Selector */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                Choose Indian Payment Gateway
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
                          ? 'border-blue-700 bg-blue-50/70 text-slate-900'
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
              <div className="pt-1 space-y-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStartGatewayPayment}
                  className="w-full py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>
                    {busy
                      ? 'Initiating Checkout...'
                      : `Pay ${formatINR(amtNum)} via ${INDIAN_GATEWAY_LABELS[selectedGateway].title}`}
                  </span>
                </button>
                <p className="text-[11px] text-slate-500 text-center">
                  Instant fee receipt is generated automatically right after gateway payment verification.
                </p>
              </div>
            ) : (
              <>
                {/* Direct UPI App Deep Links */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleLaunchUpi(phonepeUri)}
                    className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#5f259f] hover:bg-[#4d1d82] text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Pay with PhonePe</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleLaunchUpi(upiIntentUri)}
                    className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>GPay / Paytm / BHIM</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </button>
                </div>

                {/* Dynamic QR Code & UPI Copy */}
                <div className="flex flex-col sm:flex-row items-center gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
                  {qrDataUrl && (
                    <div className="shrink-0 bg-white p-2 rounded-xl border border-slate-200 flex flex-col items-center">
                      <img
                        src={qrDataUrl}
                        alt="School UPI QR Code"
                        className="w-32 h-32 object-contain"
                      />
                      <span className="text-[10px] text-slate-500 font-medium mt-1 flex items-center gap-1">
                        <QrCode className="w-3 h-3 text-slate-400" />
                        Scan &amp; Pay ₹{amtNum}
                      </span>
                    </div>
                  )}

                  <div className="flex-1 space-y-2 text-xs min-w-0">
                    <div>
                      <span className="text-slate-500 text-[11px]">School UPI ID:</span>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono font-bold text-slate-900 bg-white border border-slate-300 px-2 py-1 rounded text-xs select-all truncate">
                          {cleanUpi}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyUpi}
                          className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-200 text-slate-700 transition-colors"
                          title="Copy UPI ID"
                        >
                          {copiedUpi ? (
                            <Check className="w-4 h-4 text-emerald-600" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 space-y-1">
                      <p>
                        <strong>Beneficiary:</strong> {beneficiaryName}
                      </p>
                      <p>
                        <strong>Payment Note:</strong> {note}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Submit UTR Reference */}
                <div className="pt-2 border-t border-slate-200">
                  {utrSubmitted ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">UTR Submitted for Office Verification</span>
                        <p className="text-emerald-800 text-[11px] mt-0.5">
                          Reference <code className="font-mono font-bold">{utrNumber.toUpperCase()}</code> for{' '}
                          {formatINR(amtNum)} has been sent to {schoolName}. Your fee receipt will appear once verified by the accounts desk.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleSubmitUtr} className="space-y-2">
                      <span className="text-xs font-semibold text-slate-700 block">
                        Already paid via UPI? Submit 12-digit UTR / Reference No.:
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={utrNumber}
                          onChange={(e) => setUtrNumber(e.target.value.replace(/\s+/g, ''))}
                          placeholder="e.g. 434509128392"
                          className="flex-1 px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white focus:outline-blue-600"
                        />
                        <button
                          type="submit"
                          disabled={!utrNumber.trim() || busy}
                          className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                        >
                          {busy ? 'Sending...' : 'Submit UTR'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </>
            )}
          </>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
            <ShieldCheck className="w-4 h-4" />
            <span>Direct to {schoolName} Verified Account</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 text-slate-600 hover:text-slate-900 font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
