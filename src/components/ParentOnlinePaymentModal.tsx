import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  IndianRupee,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import type { StudentRecord } from '../types/erp';
import { formatINR } from '../utils/format';

interface ParentOnlinePaymentModalProps {
  student: StudentRecord;
  pendingAmount: number;
  schoolName: string;
  upiId: string;
  phonepeMerchantName?: string;
  onClose: () => void;
}

export const ParentOnlinePaymentModal: React.FC<ParentOnlinePaymentModalProps> = ({
  student,
  pendingAmount,
  schoolName,
  upiId,
  phonepeMerchantName,
  onClose,
}) => {
  const [payAmount, setPayAmount] = useState<string>(
    pendingAmount > 0 ? String(Math.round(pendingAmount)) : '1000'
  );
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [utrNumber, setUtrNumber] = useState('');
  const [utrSubmitted, setUtrSubmitted] = useState(false);

  const cleanUpi = upiId.trim();
  const amtNum = Math.max(1, Number(payAmount) || 0);

  // Construct standard UPI URI with student admission reference note
  const note = `Fee ${student.admissionNo || student.name}`;
  const upiIntentUri = cleanUpi
    ? `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(
        phonepeMerchantName || schoolName
      )}&am=${amtNum}&cu=INR&tn=${encodeURIComponent(note)}`
    : '';

  const phonepeUri = cleanUpi
    ? `phonepe://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(
        phonepeMerchantName || schoolName
      )}&am=${amtNum}&cu=INR&tn=${encodeURIComponent(note)}`
    : '';

  useEffect(() => {
    if (!cleanUpi) return;
    QRCode.toDataURL(upiIntentUri, {
      width: 240,
      margin: 1.5,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error('Failed to generate UPI QR code:', err));
  }, [upiIntentUri, cleanUpi]);

  const handleCopyUpi = () => {
    if (!cleanUpi) return;
    navigator.clipboard?.writeText(cleanUpi);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2500);
  };

  const handleLaunchUpi = (uri: string) => {
    if (!uri) return;
    // Launch native UPI intent on Android
    window.location.href = uri;
  };

  const handleSubmitUtr = (e: React.FormEvent) => {
    e.preventDefault();
    if (!utrNumber.trim()) return;
    setUtrSubmitted(true);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 sm:p-6 text-slate-800 space-y-4 my-8">
        {/* Header */}
        <div className="flex items-center justify-between border-b pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <IndianRupee className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900 leading-tight">
                Pay Fee Online via UPI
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
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* School Account Warning if no UPI configured */}
        {!cleanUpi ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-800 space-y-2">
            <p className="font-semibold">UPI Payment Setup Pending by School Office</p>
            <p className="text-amber-700">
              The school has not yet configured its UPI ID or PhonePe Merchant ID in Master
              Settings. Please contact {schoolName} office to make payments.
            </p>
          </div>
        ) : (
          <>
            {/* Amount Input */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600">Total Outstanding Balance:</span>
                <span className="font-bold text-red-600 font-mono">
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
                    className="w-full pl-7 pr-3 py-1.5 text-sm font-bold font-mono text-slate-900 border border-slate-300 rounded-lg bg-white focus:outline-blue-600"
                  />
                </div>
              </div>
            </div>

            {/* Android Direct UPI Intent Buttons */}
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Instant Android App Payment (0% Extra Fee)
              </span>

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
              <p className="text-[11px] text-slate-500 text-center">
                On an Android phone, tapping either button opens your payment app instantly.
              </p>
            </div>

            {/* Dynamic QR Code & UPI Copy */}
            <div className="flex flex-col sm:flex-row items-center gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
              {qrDataUrl && (
                <div className="shrink-0 bg-white p-2 rounded-xl border border-slate-200 shadow-xs flex flex-col items-center">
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

              <div className="flex-1 space-y-2 text-xs">
                <div>
                  <span className="text-slate-500 text-[11px]">School UPI ID:</span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="font-mono font-bold text-slate-900 bg-white border border-slate-300 px-2 py-1 rounded text-xs select-all">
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
                    <strong>Beneficiary:</strong> {phonepeMerchantName || schoolName}
                  </p>
                  <p>
                    <strong>Payment Note:</strong> {note}
                  </p>
                </div>
              </div>
            </div>

            {/* Submit UTR / Payment Reference Confirmation */}
            <div className="pt-2 border-t border-slate-200">
              {utrSubmitted ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Payment Reference Submitted!</span>
                    <p className="text-emerald-800 text-[11px] mt-0.5">
                      UTR Reference: <code className="font-mono font-bold">{utrNumber}</code>.
                      The school administration office will verify and update your ledger receipt.
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitUtr} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">
                      Already paid? Enter 12-digit UPI Reference / UTR No.:
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={utrNumber}
                      onChange={(e) => setUtrNumber(e.target.value)}
                      placeholder="e.g. 434509128392"
                      className="flex-1 px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white focus:outline-blue-600"
                    />
                    <button
                      type="submit"
                      disabled={!utrNumber.trim()}
                      className="px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-xs transition-colors"
                    >
                      Confirm
                    </button>
                  </div>
                </form>
              )}
            </div>
          </>
        )}

        <div className="flex items-center justify-between pt-2 border-t text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
            <ShieldCheck className="w-4 h-4" />
            <span>Direct to {schoolName} Bank Account</span>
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
