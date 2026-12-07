import crypto from 'node:crypto';
import { jsPDF } from 'jspdf';
import type { FeeCollectionRecord, SchoolSettings, StudentRecord } from '../src/types/erp.ts';

function formatInrPlain(n: number | undefined | null): string {
  const num = Number(n || 0);
  return `Rs. ${num.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function formatDatePlain(iso?: string | null): string {
  if (!iso) return '-';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function signReceiptPdfToken(secret: string, schoolId: string, receiptId: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`RCPT_PDF|${schoolId}|${receiptId}`)
    .digest('hex')
    .slice(0, 32);
}

export function verifyReceiptPdfToken(
  secret: string,
  schoolId: string,
  receiptId: string,
  sig: string
): boolean {
  if (!sig) return false;
  const expected = signReceiptPdfToken(secret, schoolId, receiptId);
  const a = Buffer.from(sig.trim(), 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function buildPublicReceiptPdfUrl(
  origin: string,
  schoolId: string,
  receiptId: string,
  secret: string
): string {
  const base = origin.replace(/\/+$/, '');
  const sig = signReceiptPdfToken(secret, schoolId, receiptId);
  return `${base}/api/public/receipt-pdf/${encodeURIComponent(receiptId)}?school=${encodeURIComponent(
    schoolId
  )}&sig=${encodeURIComponent(sig)}`;
}

export function generateFeeReceiptPdfBuffer(params: {
  settings: SchoolSettings;
  receipt: FeeCollectionRecord;
  student?: StudentRecord | null;
  pendingBalance?: number;
}): Buffer {
  const { settings, receipt, student, pendingBalance } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });

  const pageWidth = 148;
  const margin = 10;
  const contentWidth = pageWidth - margin * 2;

  // Outer card border
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.rect(6, 6, pageWidth - 12, 198);

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(6, 6, pageWidth - 12, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text((settings.schoolName || 'School ERP').toUpperCase(), pageWidth / 2, 14, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const addressLine = [settings.address, settings.phone ? `Ph: ${settings.phone}` : '']
    .filter(Boolean)
    .join('  |  ');
  if (addressLine) {
    doc.text(addressLine.slice(0, 82), pageWidth / 2, 19.5, { align: 'center' });
  }
  const metaLine = [
    settings.session ? `Session: ${settings.session}` : '',
    settings.udiseCode ? `UDISE: ${settings.udiseCode}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (metaLine) {
    doc.text(metaLine, pageWidth / 2, 24.5, { align: 'center' });
  }

  // Receipt title pill
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(191, 219, 254);
  doc.rect(margin, 36, contentWidth, 9, 'FD');
  doc.setTextColor(29, 78, 216);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('OFFICIAL FEE PAYMENT RECEIPT', pageWidth / 2, 42, { align: 'center' });

  // Receipt No & Date Row
  let y = 52;
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`Receipt No: #${receipt.receiptNo}`, margin, y);
  doc.text(`Date: ${formatDatePlain(receipt.paymentDate)}`, pageWidth - margin, y, {
    align: 'right',
  });

  // Student info box
  y += 4;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.rect(margin, y, contentWidth, 28, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Student Name: ${receipt.studentName}`, margin + 3, y + 6);
  doc.text(`Adm No: ${receipt.admissionNo}`, pageWidth - margin - 3, y + 6, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  const clsText = student?.section ? `${receipt.className} (${student.section})` : receipt.className;
  doc.text(`Class: ${clsText}`, margin + 3, y + 12.5);
  doc.text(`Father/Guardian: ${student?.fatherName || '-'}`, pageWidth - margin - 3, y + 12.5, {
    align: 'right',
  });

  const periodText = receipt.monthCountLabel
    ? `${receipt.month} (${receipt.monthCountLabel})`
    : receipt.month;
  doc.text(`Fee For: ${periodText.slice(0, 45)}`, margin + 3, y + 19);
  doc.text(`Mobile: ${student?.mobile || '-'}`, pageWidth - margin - 3, y + 19, { align: 'right' });

  doc.text(`Payment Mode: ${receipt.paymentMode}`, margin + 3, y + 25);
  const txnRef = receipt.gatewayPaymentId || receipt.chequeNo || receipt.gatewayOrderId || '-';
  doc.text(`Txn / Ref: ${String(txnRef).slice(0, 26)}`, pageWidth - margin - 3, y + 25, {
    align: 'right',
  });

  // Fee Particulars Table
  y += 34;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y, contentWidth, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Fee Particulars', margin + 3, y + 5.2);
  doc.text('Amount', pageWidth - margin - 3, y + 5.2, { align: 'right' });

  y += 7.5;
  const rows =
    receipt.particulars && receipt.particulars.length > 0
      ? receipt.particulars
      : [{ label: `${receipt.month} Fee Payment`, amount: receipt.amountPaid }];

  doc.setFont('helvetica', 'normal');
  for (const row of rows.slice(0, 8)) {
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentWidth, 7, 'S');
    doc.setTextColor(30, 41, 59);
    doc.text(String(row.label || 'School Fee').slice(0, 48), margin + 3, y + 4.8);
    doc.text(formatInrPlain(row.amount), pageWidth - margin - 3, y + 4.8, { align: 'right' });
    y += 7;
  }

  if (receipt.discountSnapshot && receipt.discountSnapshot > 0) {
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentWidth, 7, 'S');
    doc.setTextColor(22, 101, 52);
    doc.text('Approved Fee Concession / Discount', margin + 3, y + 4.8);
    doc.text(`- ${formatInrPlain(receipt.discountSnapshot)}`, pageWidth - margin - 3, y + 4.8, {
      align: 'right',
    });
    y += 7;
  }

  // Total Paid highlight row
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.rect(margin, y, contentWidth, 9.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(4, 120, 87);
  doc.text('TOTAL AMOUNT PAID', margin + 3, y + 6.4);
  doc.text(formatInrPlain(receipt.amountPaid), pageWidth - margin - 3, y + 6.4, {
    align: 'right',
  });
  y += 12.5;

  // Balance Due status
  const bal =
    typeof pendingBalance === 'number'
      ? Math.max(0, pendingBalance)
      : Math.max(0, Number(receipt.balanceSnapshot || 0));
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(bal > 0 ? 185 : 22, bal > 0 ? 28 : 101, bal > 0 ? 28 : 52);
  doc.text(
    bal > 0
      ? `Remaining Balance Due: ${formatInrPlain(bal)}`
      : 'Account Status: NIL BALANCE (CLEARED)',
    margin,
    y
  );

  y += 6;
  if (receipt.remarks) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`Note: ${String(receipt.remarks).slice(0, 74)}`, margin, y);
  }

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, 184, pageWidth - margin, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Collected / Verified By: ${receipt.receivedBy || 'Accounts'}`, margin, 190);
  doc.text('Authorized Digital Receipt', pageWidth - margin, 190, { align: 'right' });
  doc.setFontSize(7);
  doc.text(
    'This is an electronically generated official school fee receipt. No physical signature required.',
    pageWidth / 2,
    197,
    { align: 'center' }
  );

  const arrayBuf = doc.output('arraybuffer');
  return Buffer.from(arrayBuf);
}
