import type { FeeCollectionRecord, SchoolSettings, StudentFeeSummary } from '../types/erp';

export type AutoNotifyChannel = 'whatsapp' | 'sms' | 'none';

export const AUTO_NOTIFY_STORAGE_KEY = 'dah_fee_auto_notify_channel';

export function getSavedAutoNotifyChannel(): AutoNotifyChannel {
  if (typeof window === 'undefined') return 'whatsapp';
  try {
    const val = window.localStorage.getItem(AUTO_NOTIFY_STORAGE_KEY);
    if (val === 'whatsapp' || val === 'sms' || val === 'none') return val;
  } catch {
    // ignore storage errors
  }
  return 'whatsapp';
}

export function saveAutoNotifyChannel(channel: AutoNotifyChannel): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_NOTIFY_STORAGE_KEY, channel);
  } catch {
    // ignore storage errors
  }
}

export function getEffectiveSenderNumber(settings?: SchoolSettings | null): string {
  const configured = String(settings?.smsSenderNumber || '').trim();
  if (configured) return configured;
  return String(settings?.phone || '').trim();
}

export function normalizePhoneForWhatsApp(mobile?: string | null): string {
  if (!mobile) return '';
  let digits = String(mobile).replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = `91${digits.slice(1)}`;
  } else if (digits.length === 10) {
    digits = `91${digits}`;
  }
  return digits.length >= 11 ? digits : '';
}

export function normalizePhoneForSms(mobile?: string | null): string {
  if (!mobile) return '';
  const trimmed = String(mobile).trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 10) return '';
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return hasPlus ? `+${digits}` : digits;
}

function formatPlainDateIN(isoDate: string): string {
  if (!isoDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatPlainAmount(amount: number): string {
  return Number(amount || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 0,
  });
}

export function buildFeeReceiptNotificationMessage(params: {
  receipt: FeeCollectionRecord;
  summary?: StudentFeeSummary | null;
  settings?: SchoolSettings | null;
}): string {
  const { receipt, summary, settings } = params;
  const schoolName = (settings?.schoolName || 'Dream Academy Hazirhat').trim();
  const senderNo = getEffectiveSenderNumber(settings);
  const balance = summary
    ? Math.max(0, Number(summary.pendingAmount || 0))
    : typeof receipt.balanceSnapshot === 'number'
    ? Math.max(0, Number(receipt.balanceSnapshot))
    : null;
  const monthsText = receipt.monthCountLabel
    ? `${receipt.month} (${receipt.monthCountLabel})`
    : receipt.month;

  const lines = [
    schoolName,
    'Fee Payment Receipt Confirmed',
    `Receipt No: ${receipt.receiptNo}`,
    `Student: ${receipt.studentName} (${receipt.admissionNo})`,
    `Class: ${receipt.className}`,
    `For: ${monthsText}`,
    `Paid: Rs. ${formatPlainAmount(receipt.amountPaid)} (${receipt.paymentMode})`,
    `Date: ${formatPlainDateIN(receipt.paymentDate)}`,
  ];

  if (balance !== null) {
    lines.push(balance > 0 ? `Pending Due: Rs. ${formatPlainAmount(balance)}` : 'Pending Due: Nil (Cleared)');
  }

  if (senderNo) {
    lines.push(`Office / Sender: ${senderNo}`);
  }

  lines.push('Thank you!');
  return lines.join('\n');
}

export function buildFeeDueReminderMessage(params: {
  studentName: string;
  className: string;
  section?: string;
  pendingAmount: number;
  settings?: SchoolSettings | null;
}): string {
  const { studentName, className, section, pendingAmount, settings } = params;
  const schoolName = (settings?.schoolName || 'Dream Academy Hazirhat').trim();
  const senderNo = getEffectiveSenderNumber(settings);
  const clsLabel = section ? `${className}-${section}` : className;
  const senderSuffix = senderNo ? ` Contact: ${senderNo}.` : '';
  return `Dear Parent, fee for ${studentName} (${clsLabel}) has pending due of Rs. ${formatPlainAmount(pendingAmount)}. Kindly deposit at ${schoolName} office.${senderSuffix}`;
}

export function buildWhatsAppUrl(mobile: string | undefined | null, message: string): string | null {
  const phone = normalizePhoneForWhatsApp(mobile);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function buildSmsUrl(mobile: string | undefined | null, message: string): string | null {
  const phone = normalizePhoneForSms(mobile);
  if (!phone) return null;
  return `sms:${phone}?body=${encodeURIComponent(message)}`;
}

export function triggerExternalUri(url: string, newTab: boolean): void {
  if (typeof document === 'undefined' || !url) return;
  const link = document.createElement('a');
  link.href = url;
  if (newTab) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
