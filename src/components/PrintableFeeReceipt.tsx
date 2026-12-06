import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { FeeCollectionRecord, SchoolSettings, StudentFeeSummary } from '../types/erp';
import { amountInWordsINR, formatDateIN, formatINR } from '../utils/format';
import { getSchoolLogoUrl } from '../utils/schoolLogo';

interface PrintableFeeReceiptProps {
  receipt: FeeCollectionRecord;
  summary?: StudentFeeSummary | null;
  settings?: SchoolSettings;
  size?: 'official' | 'receipt';
}

export const PrintableFeeReceipt: React.FC<PrintableFeeReceiptProps> = ({
  receipt,
  summary,
  settings,
  size = 'official',
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const student = summary?.student;

  const particulars = useMemo(() => {
    if (receipt.particulars && receipt.particulars.length > 0) {
      return receipt.particulars;
    }
    return [{ label: receipt.month ? `${receipt.month} Fee` : 'Monthly Fee', amount: receipt.amountPaid }];
  }, [receipt]);

  const totalFeeVal = useMemo(() => {
    if (typeof receipt.totalFeeSnapshot === 'number' && receipt.totalFeeSnapshot > 0) {
      return receipt.totalFeeSnapshot;
    }
    const itemsSum = particulars.reduce((sum, p) => sum + p.amount, 0);
    return itemsSum > 0 ? itemsSum : receipt.amountPaid;
  }, [receipt, particulars]);

  const discountVal = receipt.discountSnapshot ?? 0;
  const netFeeVal = Math.max(0, totalFeeVal - discountVal);
  const balanceVal =
    typeof receipt.balanceSnapshot === 'number'
      ? receipt.balanceSnapshot
      : summary
      ? summary.pendingAmount
      : Math.max(0, netFeeVal - receipt.amountPaid);

  const feeMonthDisplay = useMemo(() => {
    if (receipt.monthCountLabel) return receipt.monthCountLabel;
    const parts = receipt.month
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 1) {
      return `${parts.map((p) => p.split(' ')[0].slice(0, 3)).join(' ')} ( ${parts.length} Months)`;
    }
    return receipt.month;
  }, [receipt]);

  useEffect(() => {
    let active = true;
    const qrPayload = [
      settings?.schoolName || 'School ERP',
      `Receipt: ${receipt.receiptNo}`,
      `SID: ${receipt.admissionNo}`,
      `Name: ${receipt.studentName}`,
      `Class: ${receipt.className}`,
      `Paid: INR ${receipt.amountPaid}`,
      `Date: ${receipt.paymentDate}`,
    ].join(' | ');

    QRCode.toDataURL(qrPayload, {
      width: 140,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [receipt, settings?.schoolName]);

  const fallbackAvatar =
    student?.gender === 'Female'
      ? '/src/assets/images/student_avatar_girl_1796222289089.jpg'
      : '/src/assets/images/student_avatar_boy_1796222287624.jpg';

  if (size === 'receipt') {
    return (
      <div className="print-sheet mx-auto bg-white border border-slate-700 max-w-sm p-4 text-xs text-black">
        <div className="text-center border-b border-black pb-2 mb-3">
          <img
            src={getSchoolLogoUrl(settings)}
            alt="School Logo"
            className="h-10 w-auto max-w-[120px] object-contain mx-auto mb-1"
            referrerPolicy="no-referrer"
          />
          <div className="font-bold text-base text-[#dc2626]">
            {settings?.schoolName || 'School ERP'}
          </div>
          {settings?.address && (
            <div className="text-[10px] text-[#1d4ed8] font-medium">{settings.address}</div>
          )}
          {settings?.phone && <div className="text-[10px] text-slate-700">Mob: {settings.phone}</div>}
          <div className="mt-1 font-bold uppercase tracking-wide text-[11px] bg-slate-100 py-0.5 border-y border-slate-300">
            Fee Payment Receipt
          </div>
        </div>

        <div className="space-y-1 text-[11px] mb-3">
          <div className="flex justify-between">
            <span className="text-[#1d4ed8] font-semibold">Receipt No:</span>
            <strong className="font-mono">{receipt.receiptNo}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-[#1d4ed8] font-semibold">Date:</span>
            <span className="font-mono">{formatDateIN(receipt.paymentDate)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#1d4ed8] font-semibold">SID / Adm No:</span>
            <span className="font-mono">{receipt.admissionNo}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#1d4ed8] font-semibold">Student:</span>
            <strong>{receipt.studentName}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-[#1d4ed8] font-semibold">Class:</span>
            <span>
              {receipt.className} {student?.section ? `(${student.section})` : ''}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#1d4ed8] font-semibold">Fee Month:</span>
            <span className="text-[#15803d] font-semibold text-right max-w-[190px]">{feeMonthDisplay}</span>
          </div>
        </div>

        <table className="w-full border border-black text-[11px] mb-3">
          <thead>
            <tr className="bg-slate-100 border-b border-black font-bold">
              <th className="py-1 px-1.5 text-center border-r border-black w-8">#</th>
              <th className="py-1 px-2 text-left border-r border-black">Particulars</th>
              <th className="py-1 px-2 text-right">Amt</th>
            </tr>
          </thead>
          <tbody>
            {particulars.map((item, idx) => (
              <tr key={`${item.label}-${idx}`} className="border-b border-slate-300">
                <td className="py-1 px-1.5 text-center border-r border-black font-mono">{idx + 1}</td>
                <td className="py-1 px-2 border-r border-black">{item.label}</td>
                <td className="py-1 px-2 text-right font-mono tabular-nums">{item.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="space-y-1 text-[11px] border-t border-black pt-2 mb-3">
          <div className="flex justify-between font-bold">
            <span>Total Fee</span>
            <span className="font-mono tabular-nums">{formatINR(totalFeeVal)}</span>
          </div>
          <div className="flex justify-between font-bold text-[#15803d]">
            <span>Amount Received ({receipt.paymentMode})</span>
            <span className="font-mono tabular-nums">{formatINR(receipt.amountPaid)}</span>
          </div>
          <div className="flex justify-between font-bold text-[#dc2626]">
            <span>Balance</span>
            <span className="font-mono tabular-nums">{formatINR(balanceVal)}</span>
          </div>
          <div className="text-[10px] text-slate-700 pt-1">
            Words: ₹ {amountInWordsINR(receipt.amountPaid)}
          </div>
        </div>

        <div className="flex items-end justify-between pt-2 border-t border-slate-300">
          {qrDataUrl && <img src={qrDataUrl} alt="Receipt QR" className="w-14 h-14 object-contain" />}
          <div className="text-right text-[10px] text-slate-700">
            <div className="border-t border-slate-500 pt-1 px-2">Received By: {receipt.receivedBy}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="print-sheet mx-auto bg-white border border-black max-w-[780px] text-black font-sans">
      {/* Top Institutional Header matching printFeeReceipt.php */}
      <div className="border-b border-black px-3 py-2 flex items-center gap-3">
        <img
          src={getSchoolLogoUrl(settings)}
          alt="School Logo"
          className="h-16 w-auto max-w-[130px] object-contain shrink-0"
          referrerPolicy="no-referrer"
        />
        <div className="flex-1 min-w-0 text-center">
          <div
            className="font-extrabold text-[#dc2626] leading-none tracking-tight text-2xl sm:text-[30px]"
            style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
          >
            {settings?.schoolName || 'School ERP'}
          </div>
          {(settings?.email || settings?.phone) && (
            <div className="mt-1 flex flex-wrap items-center justify-center gap-x-5 gap-y-0.5 text-[11px] font-bold">
              {settings?.email && <span className="text-[#15803d]">{settings.email}</span>}
              {settings?.phone && <span className="text-[#1d4ed8]">Mob- {settings.phone}</span>}
            </div>
          )}
          {settings?.address && (
            <div className="mt-0.5 text-[11px] font-bold text-[#1d4ed8]">{settings.address}</div>
          )}
        </div>
      </div>

      {/* Receipt & Student Info 3-Column Strip */}
      <div className="border-b border-black flex flex-col sm:flex-row items-stretch text-[11px] leading-[1.45]">
        {/* Col 1 */}
        <div className="sm:w-[27%] px-2.5 py-2 space-y-0.5 shrink-0">
          <div className="flex">
            <span className="w-[74px] font-bold text-[#1d4ed8] shrink-0">Receipt No</span>
            <span className="font-semibold font-mono">: {receipt.receiptNo}</span>
          </div>
          <div className="flex">
            <span className="w-[74px] font-bold text-[#1d4ed8] shrink-0">Date</span>
            <span className="font-mono">: {formatDateIN(receipt.paymentDate)}</span>
          </div>
          <div className="flex">
            <span className="w-[74px] font-bold text-[#1d4ed8] shrink-0">Class</span>
            <span>: {receipt.className}</span>
          </div>
          <div className="flex">
            <span className="w-[74px] font-bold text-[#1d4ed8] shrink-0">Section</span>
            <span>: {student?.section || 'A'}</span>
          </div>
          <div className="flex">
            <span className="w-[74px] font-bold text-[#1d4ed8] shrink-0">Session</span>
            <span className="font-mono">: {settings?.session || '2026-2027'}</span>
          </div>
        </div>

        {/* Col 2 */}
        <div className="flex-1 px-2.5 py-2 space-y-0.5 min-w-0">
          <div className="flex">
            <span className="w-[96px] font-bold text-[#1d4ed8] shrink-0">Name</span>
            <span className="font-bold uppercase truncate">: {receipt.studentName}</span>
          </div>
          <div className="flex">
            <span className="w-[96px] font-bold text-[#1d4ed8] shrink-0">Father&apos;s Name</span>
            <span className="uppercase truncate">: {student?.fatherName || '—'}</span>
          </div>
          <div className="flex">
            <span className="w-[96px] font-bold text-[#1d4ed8] shrink-0">Mother&apos;s Name</span>
            <span className="uppercase truncate">: {student?.motherName || '—'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4">
            <div className="flex">
              <span className="w-[96px] font-bold text-[#1d4ed8] shrink-0">Mobile</span>
              <span className="font-mono">: {student?.mobile || '—'}</span>
            </div>
            <div>
              <span className="font-bold text-[#1d4ed8]">SID : </span>
              <span className="font-mono font-semibold">{receipt.admissionNo}</span>
            </div>
          </div>
          <div className="flex">
            <span className="w-[96px] font-bold text-[#1d4ed8] shrink-0">Fee Month</span>
            <span className="font-bold text-[#15803d]">: {feeMonthDisplay}</span>
          </div>
        </div>

        {/* Col 3: Student Photo */}
        <div className="px-2.5 py-2 flex items-center justify-center shrink-0">
          <img
            src={student?.photoUrl || fallbackAvatar}
            alt={receipt.studentName}
            className="w-[74px] h-[88px] object-cover border border-slate-400 bg-slate-50"
            referrerPolicy="no-referrer"
          />
        </div>
      </div>

      {/* Bordered Particulars Table */}
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="bg-[#f1f5f9] border-b border-black font-bold text-black">
            <th className="w-14 py-1.5 px-2 text-center border-r border-black">S.No.</th>
            <th className="py-1.5 px-3 text-center border-r border-black tracking-wide">PARTICULARS</th>
            <th className="w-28 py-1.5 px-3 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {particulars.map((item, idx) => (
            <tr key={`${item.label}-${idx}`}>
              <td className="py-1.5 px-2 text-center border-r border-black font-mono align-top">
                {idx + 1}
              </td>
              <td className="py-1.5 px-3 border-r border-black font-medium text-sm align-top">
                {item.label}
              </td>
              <td className="py-1.5 px-3 text-right font-mono tabular-nums align-top">
                {item.amount}
              </td>
            </tr>
          ))}
          {/* Clean vertical filler row so table matches standard printed receipt proportion */}
          <tr>
            <td className="h-16 border-r border-black" />
            <td className="h-16 border-r border-black" />
            <td className="h-16" />
          </tr>
        </tbody>
      </table>

      {/* Bottom Footer with QR Code, Words, Signature & Summary Box */}
      <div className="border-t border-black flex flex-col sm:flex-row items-stretch">
        {/* Left QR Code */}
        <div className="p-2 flex items-center justify-center shrink-0">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="Receipt Verification QR" className="w-[84px] h-[84px] object-contain" />
          ) : (
            <div className="w-[84px] h-[84px] border border-slate-300 flex items-center justify-center text-[10px] text-slate-400">
              QR
            </div>
          )}
        </div>

        {/* Middle Payment Details + Received By */}
        <div className="flex-1 px-3 py-2 flex flex-col justify-between text-[11px]">
          <div className="space-y-0.5">
            <div className="flex">
              <span className="w-32 shrink-0">Payment Mode</span>
              <span>: {receipt.paymentMode}</span>
            </div>
            <div className="flex">
              <span className="w-32 shrink-0">Total Paid Amount</span>
              <span className="font-mono font-semibold">: ₹ {receipt.amountPaid}</span>
            </div>
            <div className="flex">
              <span className="w-32 shrink-0">Amount in Word</span>
              <span>: ₹ {amountInWordsINR(receipt.amountPaid)}</span>
            </div>
          </div>

          <div className="pt-4 text-center text-[11px] text-slate-800">
            Received By : <span className="inline-block min-w-[140px] border-b border-dotted border-black px-2">{receipt.receivedBy}</span>
          </div>
        </div>

        {/* Right Totals Box */}
        <div className="sm:w-[220px] border-t sm:border-t-0 sm:border-l border-black shrink-0 text-xs">
          <div className="flex items-center justify-between px-2.5 py-1 border-b border-black font-bold text-black">
            <span>Total Fee</span>
            <span className="font-mono tabular-nums">{totalFeeVal}</span>
          </div>
          {discountVal > 0 && (
            <div className="flex items-center justify-between px-2.5 py-0.5 font-semibold text-slate-700">
              <span>Discount</span>
              <span className="font-mono tabular-nums">(-) {discountVal}</span>
            </div>
          )}
          <div className="flex items-center justify-between px-2.5 py-0.5 font-bold text-[#1d4ed8]">
            <span>Net Fee</span>
            <span className="font-mono tabular-nums">{netFeeVal}</span>
          </div>
          <div className="flex items-center justify-between px-2.5 py-0.5 font-bold text-[#15803d]">
            <span>Amount Received</span>
            <span className="font-mono tabular-nums">{receipt.amountPaid}</span>
          </div>
          <div className="flex items-center justify-between px-2.5 py-1 font-bold text-[#dc2626]">
            <span>Balance</span>
            <span className="font-mono tabular-nums">{balanceVal}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
