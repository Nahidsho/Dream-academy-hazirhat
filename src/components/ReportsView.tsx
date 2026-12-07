import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Check, Copy, Download, FileSpreadsheet, MessageCircle, MessageSquare, Receipt, Send, Smartphone, X } from 'lucide-react';
import { ACADEMIC_MONTHS } from '../types/erp';
import type {
  AuthUserPublic,
  ErpDatabase,
  FeeCollectionRecord,
  StudentFeeSummary,
} from '../types/erp';
import { formatDateIN, formatINR, getClassNames, toCsv } from '../utils/format';
import { getSchoolLogoUrl } from '../utils/schoolLogo';
import { getStudentMonthsBreakdown } from '../utils/feeMonths';
import {
  buildFeeDueReminderMessage,
  buildFeeReceiptNotificationMessage,
  buildSmsUrl,
  buildWhatsAppUrl,
  getEffectiveSenderNumber,
  triggerExternalUri,
} from '../utils/receiptNotify';
import { PrintToolbar } from './PrintToolbar';
import { PrintableFeeReceipt } from './PrintableFeeReceipt';
import type { NavSection } from './DashboardView';

export type ReportMenuMode =
  | 'report-receipts'
  | 'all-class-report'
  | 'class-pending-fee'
  | 'total-classes';

interface ReportsViewProps {
  mode: ReportMenuMode;
  user: AuthUserPublic;
  data: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] };
  token?: string;
  onStateUpdate?: (next: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] }) => void;
  onNavigate: (section: NavSection, subTab?: string) => void;
  onOpenLedger: (studentId: string) => void;
}

function downloadCsvFile(filename: string, rows: Record<string, unknown>[]) {
  const csv = toCsv(rows);
  if (!csv) return;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  mode,
  user,
  data,
  onNavigate,
  onOpenLedger,
}) => {
  const settings = data.Settings;
  const classNames = useMemo(() => getClassNames(data), [data]);
  const students = data.Students || [];
  const teachers = data.Teachers || [];
  const classes = data.Classes || [];
  const sections = data.Sections || [];
  const subjects = data.Subjects || [];
  const feeStructure = data.FeeStructure || [];
  const feeDemands = data.FeeDemand || [];
  const collections = data.FeeCollection || [];
  const feeSummaries = data.feeSummaries || [];
  const studentAttendance = data.StudentAttendance || [];

  // Shared print refs
  const reportPrintRef = useRef<HTMLDivElement | null>(null);
  const receiptModalRef = useRef<HTMLDivElement | null>(null);

  // 1) Report Receipts state
  const [receiptSearch, setReceiptSearch] = useState('');
  const [receiptClass, setReceiptClass] = useState('All');
  const [receiptMode, setReceiptMode] = useState('All');
  const [receiptMonth, setReceiptMonth] = useState('All');
  const [receiptStartDate, setReceiptStartDate] = useState('');
  const [receiptEndDate, setReceiptEndDate] = useState('');
  const [activeReceipt, setActiveReceipt] = useState<FeeCollectionRecord | null>(null);
  const [receiptPrintSize, setReceiptPrintSize] = useState<'official' | 'receipt'>('official');
  const [receiptNotifyMobile, setReceiptNotifyMobile] = useState('');
  const [copiedReceiptSms, setCopiedReceiptSms] = useState(false);

  // 2) All Class Report state
  const [selectedReportClass, setSelectedReportClass] = useState<string | null>(null);

  // 3) Class Pending Fee state
  const [pendingClassFilter, setPendingClassFilter] = useState<string>('All');
  const [pendingSectionFilter, setPendingSectionFilter] = useState<string>('All');
  const [pendingSearch, setPendingSearch] = useState('');
  const [onlyNonZeroPending, setOnlyNonZeroPending] = useState(true);
  const [pendingVisibleCols, setPendingVisibleCols] = useState<Record<string, boolean>>({
    Balance: true,
    Apr: true,
    May: true,
    Jun: true,
    Jul: true,
    Aug: true,
    Sep: true,
    Oct: true,
    Nov: true,
    Dec: true,
    Jan: true,
    Feb: true,
    Mar: true,
  });
  const [smsCheckedIds, setSmsCheckedIds] = useState<Record<string, boolean>>({});
  const [smsModalIds, setSmsModalIds] = useState<string[] | null>(null);
  const [smsNotice, setSmsNotice] = useState('');

  // 4) Total Classes state
  const [classSearch, setClassSearch] = useState('');
  const [activeClassDetail, setActiveClassDetail] = useState<string | null>('Nursery');

  // ---------- Computed Datasets ----------

  const filteredReceipts = useMemo(() => {
    const q = receiptSearch.trim().toLowerCase();
    return [...collections]
      .reverse()
      .filter((c) => {
        if (receiptClass !== 'All' && c.className !== receiptClass) return false;
        if (receiptMode !== 'All' && c.paymentMode !== receiptMode) return false;
        if (receiptMonth !== 'All' && !c.month.toLowerCase().includes(receiptMonth.toLowerCase().slice(0, 3))) {
          return false;
        }
        if (receiptStartDate && c.paymentDate < receiptStartDate) return false;
        if (receiptEndDate && c.paymentDate > receiptEndDate) return false;
        if (
          q &&
          !c.receiptNo.toLowerCase().includes(q) &&
          !c.studentName.toLowerCase().includes(q) &&
          !c.admissionNo.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
    });
  }, [collections, receiptSearch, receiptClass, receiptMode, receiptMonth, receiptStartDate, receiptEndDate]);

  const receiptTotals = useMemo(() => {
    return filteredReceipts.reduce(
      (acc, r) => ({
        count: acc.count + 1,
        total: acc.total + r.amountPaid,
        cash: acc.cash + (r.paymentMode === 'Cash' ? r.amountPaid : 0),
        digital: acc.digital + (r.paymentMode !== 'Cash' ? r.amountPaid : 0),
      }),
      { count: 0, total: 0, cash: 0, digital: 0 }
    );
  }, [filteredReceipts]);

  const classAnalytics = useMemo(() => {
    return classNames.map((clsName, idx) => {
      const clsRecord = classes.find((c) => c.name === clsName);
      const clsSections = sections.filter((s) => s.className === clsName).map((s) => s.name);
      const clsTeacher =
        teachers.find((t) => t.id === clsRecord?.classTeacherId) ||
        teachers.find((t) => t.assignedClass === clsName) ||
        null;
      const clsStudents = students.filter((s) => s.className === clsName && s.status === 'Active');
      const clsSummaries = feeSummaries.filter((s) => s.student.className === clsName);
      const clsSubjects = subjects.filter((sub) => sub.className === clsName);
      const clsFee = feeStructure.find((f) => f.className === clsName);

      const attRecords = studentAttendance.filter((a) => a.className === clsName);
      const attPresent = attRecords.filter((a) => a.status === 'Present').length;
      const attendancePct =
        attRecords.length > 0 ? Math.round((attPresent / attRecords.length) * 100) : 100;

      const demand = clsSummaries.reduce((sum, x) => sum + x.totalDemand, 0);
      const received = clsSummaries.reduce((sum, x) => sum + x.totalReceived, 0);
      const discounts = clsSummaries.reduce((sum, x) => sum + x.approvedDiscounts, 0);
      const pending = clsSummaries.reduce((sum, x) => sum + x.pendingAmount, 0);
      const pendingCount = clsSummaries.filter((x) => x.pendingAmount > 0).length;
      const netCollectible = Math.max(0, demand - discounts);
      const collectionPct =
        netCollectible > 0 ? Math.min(100, Math.round((received / netCollectible) * 100)) : 100;

      const boys = clsStudents.filter((s) => s.gender === 'Male').length;
      const girls = clsStudents.filter((s) => s.gender === 'Female').length;
      const monthlyFeeTotal = clsFee
        ? clsFee.tuitionFee + clsFee.computerLibraryFee + clsFee.otherCharges
        : 0;

      return {
        order: clsRecord?.order || idx + 1,
        className: clsName,
        sections: clsSections.length > 0 ? clsSections : ['A'],
        teacherName: clsTeacher?.name || 'Unassigned',
        teacherMobile: clsTeacher?.mobile || '—',
        capacity: clsRecord?.monthlyCapacity || 40,
        studentCount: clsStudents.length,
        boys,
        girls,
        attendancePct,
        demand,
        received,
        discounts,
        pending,
        pendingCount,
        collectionPct,
        subjects: clsSubjects,
        tuitionFee: clsFee?.tuitionFee || 0,
        monthlyFeeTotal,
        admissionFee: clsFee?.admissionFee || 0,
        examFee: clsFee?.examFee || 0,
        summaries: clsSummaries,
        students: clsStudents,
      };
    });
  }, [classNames, classes, sections, teachers, students, feeSummaries, subjects, feeStructure, studentAttendance]);

  const schoolClassTotals = useMemo(() => {
    const t = classAnalytics.reduce(
      (acc, r) => ({
        classes: acc.classes + 1,
        sections: acc.sections + r.sections.length,
        students: acc.students + r.studentCount,
        capacity: acc.capacity + r.capacity,
        demand: acc.demand + r.demand,
        received: acc.received + r.received,
        discounts: acc.discounts + r.discounts,
        pending: acc.pending + r.pending,
        pendingCount: acc.pendingCount + r.pendingCount,
        attSum: acc.attSum + r.attendancePct,
      }),
      {
        classes: 0,
        sections: 0,
        students: 0,
        capacity: 0,
        demand: 0,
        received: 0,
        discounts: 0,
        pending: 0,
        pendingCount: 0,
        attSum: 0,
      }
    );
    const netCollectible = Math.max(0, t.demand - t.discounts);
    return {
      ...t,
      avgAttendance: t.classes > 0 ? Math.round(t.attSum / t.classes) : 0,
      collectionPct: netCollectible > 0 ? Math.min(100, Math.round((t.received / netCollectible) * 100)) : 100,
    };
  }, [classAnalytics]);

  const pendingSectionOptions = useMemo(() => {
    const set = new Set<string>(['A']);
    students
      .filter((s) => pendingClassFilter === 'All' || s.className === pendingClassFilter)
      .forEach((s) => {
        if (s.section) set.add(s.section);
      });
    sections
      .filter((s) => pendingClassFilter === 'All' || s.className === pendingClassFilter)
      .forEach((s) => {
        if (s.name) set.add(s.name);
      });
    return Array.from(set).sort();
  }, [students, sections, pendingClassFilter]);

  const SHORT_MONTHS = useMemo(
    () => ACADEMIC_MONTHS.map((m) => m.split(' ')[0].slice(0, 3)),
    []
  );

  const pendingFeeRows = useMemo(() => {
    const q = pendingSearch.trim().toLowerCase();
    const classOrderMap = new Map(classNames.map((name, idx) => [name, idx]));

    const filtered = feeSummaries
      .filter((s) => (pendingClassFilter === 'All' ? true : s.student.className === pendingClassFilter))
      .filter((s) => (pendingSectionFilter === 'All' ? true : s.student.section === pendingSectionFilter))
      .filter((s) => {
        if (!q) return true;
        return (
          s.student.name.toLowerCase().includes(q) ||
          s.student.admissionNo.toLowerCase().includes(q) ||
          s.student.fatherName.toLowerCase().includes(q) ||
          s.student.mobile.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ca = classOrderMap.get(a.student.className) ?? 999;
        const cb = classOrderMap.get(b.student.className) ?? 999;
        if (ca !== cb) return ca - cb;
        const secCmp = (a.student.section || '').localeCompare(b.student.section || '');
        if (secCmp !== 0) return secCmp;
        return (a.student.rollNo || 0) - (b.student.rollNo || 0);
      })
      .map((s) => {
        const bd = getStudentMonthsBreakdown(
          s,
          feeDemands,
          feeStructure,
          data.FeeItems || [],
          data.FeeFrequencies || [],
          data.Discounts || []
        );
        const balanceAmount =
          s.advanceCredit > 0 ? -s.advanceCredit : bd.previousDueRemaining;
        const monthCells = bd.months.map((m, idx) => ({
          key: SHORT_MONTHS[idx],
          isPaid: m.isPaid,
          pendingAmount: m.isPaid ? 0 : m.balance,
          displayText: m.isPaid ? 'Paid' : String(m.balance),
        }));
        const visibleTotal =
          (pendingVisibleCols.Balance ? balanceAmount : 0) +
          monthCells.reduce(
            (sum, c) => sum + (pendingVisibleCols[c.key] ? c.pendingAmount : 0),
            0
          );

        const billedUnpaid = bd.unpaidMonths.filter((m) => m.isBilled);
        const unpaidLabels = [
          ...(bd.previousDueRemaining > 0 ? ['Prev Due'] : []),
          ...billedUnpaid.map((m) => m.shortLabel),
        ];
        return {
          summary: s,
          breakdown: bd,
          balanceAmount,
          monthCells,
          visibleTotal,
          unpaidSummary:
            unpaidLabels.length > 0
              ? unpaidLabels.join(', ')
              : bd.unpaidMonths.length > 0 && s.pendingAmount > 0
              ? `${bd.unpaidMonths[0].shortLabel} (Bal)`
              : 'Cleared',
        };
      })
      .filter((r) => (onlyNonZeroPending ? r.visibleTotal > 0 || r.summary.pendingAmount > 0 : true));

    return filtered.map((r, idx) => ({
      ...r,
      sr: idx + 1,
    }));
  }, [
    feeSummaries,
    classNames,
    pendingClassFilter,
    pendingSectionFilter,
    onlyNonZeroPending,
    pendingSearch,
    feeDemands,
    feeStructure,
    data.FeeItems,
    data.FeeFrequencies,
    SHORT_MONTHS,
    pendingVisibleCols,
  ]);

  const pendingClassGroups = useMemo(() => {
    const groupsMap = new Map<string, typeof pendingFeeRows>();
    for (const row of pendingFeeRows) {
      const cls = row.summary.student.className;
      const list = groupsMap.get(cls);
      if (list) list.push(row);
      else groupsMap.set(cls, [row]);
    }

    return Array.from(groupsMap.entries()).map(([clsName, rows]) => {
      const uniqueSecs = Array.from(new Set(rows.map((r) => r.summary.student.section).filter(Boolean)));
      const secLabel =
        pendingSectionFilter !== 'All'
          ? pendingSectionFilter
          : uniqueSecs.length === 1
          ? uniqueSecs[0]
          : uniqueSecs.join('/');
      const monthSums = SHORT_MONTHS.map((_, idx) =>
        rows.reduce((sum, r) => sum + (r.monthCells[idx]?.pendingAmount || 0), 0)
      );
      return {
        className: clsName,
        secLabel,
        rows,
        lastSr: rows[rows.length - 1]?.sr || 0,
        studentCount: rows.length,
        sumBalance: rows.reduce((sum, r) => sum + r.balanceAmount, 0),
        monthSums,
        sumTotal: rows.reduce((sum, r) => sum + r.visibleTotal, 0),
      };
    });
  }, [pendingFeeRows, pendingSectionFilter, SHORT_MONTHS]);

  const pendingScopeTotals = useMemo(() => {
    const monthSums = SHORT_MONTHS.map((_, idx) =>
      pendingFeeRows.reduce((sum, r) => sum + (r.monthCells[idx]?.pendingAmount || 0), 0)
    );
    return {
      students: pendingFeeRows.length,
      prevDue: pendingFeeRows.reduce((acc, r) => acc + r.balanceAmount, 0),
      demand: pendingFeeRows.reduce((acc, r) => acc + r.summary.totalDemand, 0),
      received: pendingFeeRows.reduce((acc, r) => acc + r.summary.totalReceived, 0),
      discounts: pendingFeeRows.reduce((acc, r) => acc + r.summary.approvedDiscounts, 0),
      pending: pendingFeeRows.reduce((acc, r) => acc + r.visibleTotal, 0),
      monthSums,
    };
  }, [pendingFeeRows, SHORT_MONTHS]);

  const filteredTotalClasses = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    if (!q) return classAnalytics;
    return classAnalytics.filter(
      (c) =>
        c.className.toLowerCase().includes(q) ||
        c.teacherName.toLowerCase().includes(q) ||
        c.subjects.some((s) => s.name.toLowerCase().includes(q))
    );
  }, [classAnalytics, classSearch]);

  const focusedClassObj =
    classAnalytics.find((c) => c.className === activeClassDetail) || classAnalytics[0] || null;

  // ---------- 1. REPORT RECEIPTS ----------
  if (mode === 'report-receipts') {
    if (activeReceipt) {
      const summaryForReceipt = feeSummaries.find((s) => s.student.id === activeReceipt.studentId);
      const targetMobile = (receiptNotifyMobile || summaryForReceipt?.student.mobile || '').trim();
      const receiptSmsText = buildFeeReceiptNotificationMessage({
        receipt: activeReceipt,
        summary: summaryForReceipt,
        settings,
      });
      const waUrl = buildWhatsAppUrl(targetMobile, receiptSmsText);
      const smsUrl = buildSmsUrl(targetMobile, receiptSmsText);

      return (
        <div className="space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-4">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-700">Format:</span>
              <button
                type="button"
                onClick={() => setReceiptPrintSize('official')}
                className={`px-3 py-1.5 text-xs rounded-md border whitespace-nowrap ${
                  receiptPrintSize === 'official'
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                Official Fee Receipt (A4 PDF Layout)
              </button>
              <button
                type="button"
                onClick={() => setReceiptPrintSize('receipt')}
                className={`px-3 py-1.5 text-xs rounded-md border whitespace-nowrap ${
                  receiptPrintSize === 'receipt'
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                Compact 80mm Slip
              </button>
            </div>
            <PrintToolbar
              targetRef={receiptModalRef}
              filename={`Fee_Receipt_${activeReceipt.receiptNo}`}
              format={receiptPrintSize === 'receipt' ? 'receipt' : 'a4'}
              printLabel="Print Receipt"
              pdfLabel="Save PDF"
              onClose={() => {
                setActiveReceipt(null);
                setReceiptNotifyMobile('');
              }}
              closeLabel="Back to Receipt Report"
            />
          </div>

          <div className="no-print bg-emerald-50/70 border border-emerald-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-semibold text-emerald-900">Send Receipt Confirmation</span>
              {getEffectiveSenderNumber(settings) && (
                <span className="text-[11px] font-mono text-slate-600">
                  From: {getEffectiveSenderNumber(settings)}
                </span>
              )}
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-medium text-slate-600 whitespace-nowrap">Parent Mobile:</label>
                <input
                  type="tel"
                  value={targetMobile}
                  onChange={(e) => setReceiptNotifyMobile(e.target.value)}
                  placeholder="10-digit parent mobile"
                  className="w-36 px-2.5 py-1 text-xs font-mono border border-emerald-300 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {waUrl ? (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Send WhatsApp</span>
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-200 text-slate-500 text-xs font-medium whitespace-nowrap">
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Enter valid mobile for WhatsApp</span>
                </span>
              )}

              {smsUrl ? (
                <a
                  href={smsUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Send Mobile SMS</span>
                </a>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-200 text-slate-500 text-xs font-medium whitespace-nowrap">
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Enter valid mobile for SMS</span>
                </span>
              )}

              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(receiptSmsText);
                    setCopiedReceiptSms(true);
                    window.setTimeout(() => setCopiedReceiptSms(false), 2500);
                  } catch {
                    // ignore clipboard fallback
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap"
              >
                {copiedReceiptSms ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedReceiptSms ? 'Copied' : 'Copy Message'}</span>
              </button>
            </div>
          </div>

          <div ref={receiptModalRef}>
            <PrintableFeeReceipt
              receipt={activeReceipt}
              summary={summaryForReceipt}
              settings={settings}
              size={receiptPrintSize}
            />
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <div className="no-print bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Search Receipt / Student</label>
              <input
                type="text"
                placeholder="Receipt no, name, adm no..."
                value={receiptSearch}
                onChange={(e) => setReceiptSearch(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white w-52"
              />
            </div>

            {user.role === 'admin' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Class</label>
                <select
                  value={receiptClass}
                  onChange={(e) => setReceiptClass(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="All">All Classes</option>
                  {classNames.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Mode</label>
              <select
                value={receiptMode}
                onChange={(e) => setReceiptMode(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">All Modes</option>
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Razorpay">Razorpay</option>
                <option value="PhonePe PG">PhonePe PG</option>
                <option value="Cashfree">Cashfree</option>
                <option value="Paytm">Paytm</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Month</label>
              <select
                value={receiptMonth}
                onChange={(e) => setReceiptMonth(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">All Months</option>
                {ACADEMIC_MONTHS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Start Date</label>
              <input
                type="date"
                value={receiptStartDate}
                onChange={(e) => setReceiptStartDate(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">End Date</label>
              <input
                type="date"
                value={receiptEndDate}
                onChange={(e) => setReceiptEndDate(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  `Receipt_Report_${receiptClass}.csv`,
                  filteredReceipts.map((r) => ({
                    ReceiptNo: r.receiptNo,
                    Date: r.paymentDate,
                    AdmissionNo: r.admissionNo,
                    StudentName: r.studentName,
                    Class: r.className,
                    MonthHead: r.month,
                    Mode: r.paymentMode,
                    AmountPaid: r.amountPaid,
                    ReceivedBy: r.receivedBy,
                  }))
                )
              }
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <PrintToolbar
              targetRef={reportPrintRef}
              filename={`Receipt_Report_${receiptClass}_${receiptMode}`}
              format="a4"
              printLabel="Print Report"
              pdfLabel="Save PDF"
              compact
            />
          </div>
        </div>

        {/* Summary Cards */}
        <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Total Receipts</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {receiptTotals.count}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Matching current filter</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Total Collected</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {formatINR(receiptTotals.total)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Verified fee receipts</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Cash Collections</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-blue-700">
              {formatINR(receiptTotals.cash)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">School cash counter</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">UPI / Bank Transfer</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatINR(receiptTotals.digital)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Digital settlements</div>
          </div>
        </div>

        <div ref={reportPrintRef} className="print-sheet bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src={getSchoolLogoUrl(settings)}
                alt="School Logo"
                className="h-10 w-auto max-w-[72px] object-contain shrink-0"
                referrerPolicy="no-referrer"
              />
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  {settings?.schoolName} — Fee Receipt Report
                </h3>
                <p className="text-[11px] text-slate-500">
                  {settings?.address} · Session {settings?.session}
                </p>
              </div>
            </div>
            <div className="text-right text-xs">
              <div className="font-semibold text-slate-900">
                {receiptClass} · {receiptMode}
              </div>
              <div className="font-mono tabular-nums text-emerald-700 font-bold">
                Total: {formatINR(receiptTotals.total)}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Receipt No</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Student & Adm No</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4">Month / Head</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <th className="py-2.5 px-4">Received By</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                  <th className="no-print py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredReceipts.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-semibold text-blue-700">{r.receiptNo}</td>
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap">{formatDateIN(r.paymentDate)}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{r.studentName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{r.admissionNo}</div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">{r.className}</td>
                    <td className="py-2.5 px-4">{r.month}</td>
                    <td className="py-2.5 px-4">{r.paymentMode}</td>
                    <td className="py-2.5 px-4 text-slate-600">{r.receivedBy}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatINR(r.amountPaid)}
                    </td>
                    <td className="no-print py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setActiveReceipt(r)}
                        className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline whitespace-nowrap"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        <span>View / PDF</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredReceipts.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      No fee receipts match the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
              {filteredReceipts.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 font-bold border-t border-slate-200">
                    <td colSpan={7} className="py-2.5 px-4 text-right text-slate-700">
                      Grand Total ({receiptTotals.count} Receipts):
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatINR(receiptTotals.total)}
                    </td>
                    <td className="no-print" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ---------- 2. ALL CLASS REPORT ----------
  if (mode === 'all-class-report') {
    const selectedClassObj = selectedReportClass
      ? classAnalytics.find((c) => c.className === selectedReportClass) || null
      : null;

    return (
      <div className="space-y-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-600">
            Consolidated academic, attendance, and fee collection report for all classes (Nursery to Class VIII). Click any class row to inspect its students.
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  `All_Class_Report_${settings?.session || '2026-2027'}.csv`,
                  classAnalytics.map((c) => ({
                    Class: c.className,
                    Sections: c.sections.join('/'),
                    ClassTeacher: c.teacherName,
                    Students: c.studentCount,
                    AttendancePct: `${c.attendancePct}%`,
                    TotalDemand: c.demand,
                    TotalReceived: c.received,
                    Discounts: c.discounts,
                    PendingFees: c.pending,
                    CollectionPct: `${c.collectionPct}%`,
                  }))
                )
              }
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <PrintToolbar
              targetRef={reportPrintRef}
              filename={`All_Class_Report_${settings?.session || '2026-2027'}`}
              format="a4"
              printLabel="Print All Class Report"
              pdfLabel="Save PDF"
              compact
            />
          </div>
        </div>

        <div ref={reportPrintRef} className="print-sheet space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Total Classes</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {schoolClassTotals.classes}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {schoolClassTotals.sections} sections · Nursery–VIII
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Enrolled Students</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-blue-700">
                {schoolClassTotals.students}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Avg Attendance: {schoolClassTotals.avgAttendance}%
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Total Fees Received</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
                {formatINR(schoolClassTotals.received)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Collection Rate: {schoolClassTotals.collectionPct}%
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Total Pending Fees</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-red-600">
                {formatINR(schoolClassTotals.pending)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {schoolClassTotals.pendingCount} student(s) with dues
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src={getSchoolLogoUrl(settings)}
                  alt="School Logo"
                  className="h-10 w-auto max-w-[72px] object-contain shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    {settings?.schoolName} — All Class Consolidated Report
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {settings?.address} · Session {settings?.session}
                  </p>
                </div>
              </div>
              <div className="text-right text-xs text-slate-500 font-mono">
                {formatDateIN(new Date().toISOString().slice(0, 10))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">Class</th>
                    <th className="py-2.5 px-4">Sec</th>
                    <th className="py-2.5 px-4">Class Teacher</th>
                    <th className="py-2.5 px-4 text-right">Students</th>
                    <th className="py-2.5 px-4 text-right">Att. %</th>
                    <th className="py-2.5 px-4 text-right">Demand</th>
                    <th className="py-2.5 px-4 text-right">Received</th>
                    <th className="py-2.5 px-4 text-right">Discounts</th>
                    <th className="py-2.5 px-4 text-right">Pending</th>
                    <th className="py-2.5 px-4 text-right">Coll. %</th>
                  </tr>
                </thead>
                <tbody>
                  {classAnalytics.map((c) => {
                    const active = selectedReportClass === c.className;
                    return (
                      <tr
                        key={c.className}
                        onClick={() => setSelectedReportClass(active ? null : c.className)}
                        className={`border-b border-slate-100 cursor-pointer transition-colors ${
                          active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-4 font-semibold text-blue-700">{c.className}</td>
                        <td className="py-2.5 px-4 font-mono">{c.sections.join(', ')}</td>
                        <td className="py-2.5 px-4 text-slate-700">{c.teacherName}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{c.studentCount}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{c.attendancePct}%</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(c.demand)}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                          {formatINR(c.received)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-blue-700">
                          {formatINR(c.discounts)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-red-600">
                          {formatINR(c.pending)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                          {c.collectionPct}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-50 font-bold border-t border-slate-200 text-slate-900">
                    <td colSpan={3} className="py-2.5 px-4">
                      School Grand Total ({schoolClassTotals.classes} Classes)
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{schoolClassTotals.students}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {schoolClassTotals.avgAttendance}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatINR(schoolClassTotals.demand)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatINR(schoolClassTotals.received)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-blue-700">
                      {formatINR(schoolClassTotals.discounts)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-600">
                      {formatINR(schoolClassTotals.pending)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {schoolClassTotals.collectionPct}%
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>

        {selectedClassObj && (
          <div className="no-print bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="font-display text-sm font-bold text-slate-900">
                  {selectedClassObj.className} — Student Drill-Down ({selectedClassObj.studentCount} Students)
                </h4>
                <p className="text-[11px] text-slate-500">
                  Class Teacher: {selectedClassObj.teacherName} · Pending Dues: {formatINR(selectedClassObj.pending)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {user.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingClassFilter(selectedClassObj.className);
                      onNavigate('class-pending-fee');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-blue-700 text-blue-700 text-xs font-semibold hover:bg-blue-50"
                  >
                    Open Class Pending Fee
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedReportClass(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">Adm No</th>
                    <th className="py-2.5 px-4">Student Name</th>
                    <th className="py-2.5 px-4">Father & Mobile</th>
                    <th className="py-2.5 px-4 text-right">Demand</th>
                    <th className="py-2.5 px-4 text-right">Received</th>
                    <th className="py-2.5 px-4 text-right">Pending</th>
                    {user.role === 'admin' && <th className="py-2.5 px-4 text-right">Ledger</th>}
                  </tr>
                </thead>
                <tbody>
                  {selectedClassObj.summaries.map((s) => (
                    <tr key={s.student.id} className="border-b border-slate-100">
                      <td className="py-2.5 px-4 font-mono">{s.student.admissionNo}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {s.student.name} ({s.student.section})
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {s.student.fatherName} · <span className="font-mono">{s.student.mobile}</span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(s.totalDemand)}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                        {formatINR(s.totalReceived)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-red-600">
                        {formatINR(s.pendingAmount)}
                      </td>
                      {user.role === 'admin' && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenLedger(s.student.id)}
                            className="text-blue-700 font-semibold hover:underline"
                          >
                            Open Ledger
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {selectedClassObj.summaries.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        No students currently enrolled in {selectedClassObj.className}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------- 3. CLASS PENDING FEE (PDF-STYLE 21-COLUMN MATRIX REPORT) ----------
  if (mode === 'class-pending-fee') {
    const activeMonthsList = SHORT_MONTHS.filter((m) => pendingVisibleCols[m]);
    const allColsChecked =
      pendingVisibleCols.Balance && SHORT_MONTHS.every((m) => pendingVisibleCols[m]);

    const toggleAllPendingCols = (checked: boolean) => {
      const next: Record<string, boolean> = { Balance: checked };
      SHORT_MONTHS.forEach((m) => {
        next[m] = checked;
      });
      setPendingVisibleCols(next);
    };

    const selectedSmsStudents = pendingFeeRows.filter(
      (r) => smsCheckedIds[r.summary.student.id]
    );
    const modalStudents = smsModalIds
      ? pendingFeeRows.filter((r) => smsModalIds.includes(r.summary.student.id))
      : [];

    const buildExportMatrix = () => {
      const headers = [
        'Sr.',
        'ID',
        'Name',
        'Father Name',
        'Mobile',
        'Class',
        'Sec',
        ...(pendingVisibleCols.Balance ? ['Balance'] : []),
        ...activeMonthsList,
        'Total',
      ];
      const rows: (string | number)[][] = [headers];
      for (const grp of pendingClassGroups) {
        for (const r of grp.rows) {
          rows.push([
            r.sr,
            r.summary.student.admissionNo,
            r.summary.student.name,
            r.summary.student.fatherName,
            r.summary.student.mobile,
            r.summary.student.className,
            r.summary.student.section,
            ...(pendingVisibleCols.Balance ? [r.balanceAmount] : []),
            ...r.monthCells
              .filter((c) => pendingVisibleCols[c.key])
              .map((c) => (c.isPaid ? 'Paid' : c.pendingAmount)),
            r.visibleTotal,
          ]);
        }
        rows.push([
          grp.lastSr,
          '---',
          grp.studentCount,
          'Student',
          '',
          grp.className,
          grp.secLabel,
          ...(pendingVisibleCols.Balance ? [grp.sumBalance] : []),
          ...SHORT_MONTHS.map((m, idx) => (pendingVisibleCols[m] ? grp.monthSums[idx] : null)).filter(
            (v): v is number => v !== null
          ),
          grp.sumTotal,
        ]);
      }
      return { headers, rows };
    };

    const handleExportPendingExcel = () => {
      const { rows } = buildExportMatrix();
      const ws = XLSX.utils.aoa_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Fee Pending Report');
      const safeCls = pendingClassFilter.replace(/\s+/g, '_');
      XLSX.writeFile(wb, `Fee_Pending_Report_${safeCls}.xlsx`);
    };

    const handleExportPendingCsv = () => {
      const { headers, rows } = buildExportMatrix();
      const records = rows.slice(1).map((row) => {
        const obj: Record<string, unknown> = {};
        headers.forEach((h, i) => {
          obj[h] = row[i] ?? '';
        });
        return obj;
      });
      downloadCsvFile(`Fee_Pending_Report_${pendingClassFilter}.csv`, records);
    };

    const areAllPendingSmsChecked =
      pendingFeeRows.length > 0 &&
      pendingFeeRows.every((r) => smsCheckedIds[r.summary.student.id]);

    const toggleAllPendingSms = (checked: boolean) => {
      const next: Record<string, boolean> = {};
      if (checked) {
        pendingFeeRows.forEach((r) => {
          next[r.summary.student.id] = true;
        });
      }
      setSmsCheckedIds(next);
    };

    return (
      <div className="space-y-4">
        {/* Filter & Export Controls (Hidden on Print / PDF) */}
        <div className="no-print bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Filter Class</label>
                <select
                  value={pendingClassFilter}
                  onChange={(e) => {
                    setPendingClassFilter(e.target.value);
                    setPendingSectionFilter('All');
                  }}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="All">All Classes ({classNames.length})</option>
                  {classNames.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Section</label>
                <select
                  value={pendingSectionFilter}
                  onChange={(e) => setPendingSectionFilter(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="All">All Sec</option>
                  {pendingSectionOptions.map((sec) => (
                    <option key={sec} value={sec}>{sec}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">Search Student / Mobile</label>
                <input
                  type="text"
                  placeholder="Name, ID, father, mobile..."
                  value={pendingSearch}
                  onChange={(e) => setPendingSearch(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white w-52"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyNonZeroPending}
                  onChange={(e) => setOnlyNonZeroPending(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Only Pending Dues &gt; ₹0</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedSmsStudents.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSmsModalIds(selectedSmsStudents.map((r) => r.summary.student.id))
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send SMS ({selectedSmsStudents.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleExportPendingExcel}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-600 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={handleExportPendingCsv}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <PrintToolbar
                targetRef={reportPrintRef}
                filename={`Fee_Pending_Report_${pendingClassFilter}`}
                format="a4-landscape"
                printLabel="Print Report"
                pdfLabel="Save PDF"
                compact
              />
            </div>
          </div>

          {/* Month Columns Toggle */}
          <div className="border-t border-slate-100 pt-2.5 flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1 font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={allColsChecked}
                onChange={(e) => toggleAllPendingCols(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>All Months</span>
            </label>
            <label className="flex items-center gap-1 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={pendingVisibleCols.Balance}
                onChange={(e) =>
                  setPendingVisibleCols((prev) => ({ ...prev, Balance: e.target.checked }))
                }
                className="rounded border-slate-300"
              />
              <span>Balance</span>
            </label>
            {SHORT_MONTHS.map((m) => (
              <label key={m} className="flex items-center gap-1 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pendingVisibleCols[m]}
                  onChange={(e) =>
                    setPendingVisibleCols((prev) => ({ ...prev, [m]: e.target.checked }))
                  }
                  className="rounded border-slate-300"
                />
                <span>{m}</span>
              </label>
            ))}
          </div>

          {/* Quick Class Pending Strip */}
          <div className="border-t border-slate-100 pt-2.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPendingClassFilter('All')}
              className={`px-2.5 py-1 rounded border text-[11px] font-medium whitespace-nowrap ${
                pendingClassFilter === 'All'
                  ? 'bg-slate-800 border-slate-800 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500'
              }`}
            >
              All · {formatINR(schoolClassTotals.pending)}
            </button>
            {classAnalytics.map((c) => {
              const active = pendingClassFilter === c.className;
              return (
                <button
                  key={c.className}
                  type="button"
                  onClick={() => setPendingClassFilter(c.className)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-medium whitespace-nowrap ${
                    active
                      ? 'bg-slate-800 border-slate-800 text-white'
                      : c.pending > 0
                      ? 'bg-red-50/70 border-red-200 text-red-800 hover:border-red-400'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  {c.className}: <span className="font-mono tabular-nums">{formatINR(c.pending)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {smsNotice && (
          <div className="no-print p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>{smsNotice}</span>
            <button
              type="button"
              onClick={() => setSmsNotice('')}
              className="text-emerald-700 hover:text-emerald-900"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Exact PDF-Style Fee Pending Report Sheet */}
        <div
          ref={reportPrintRef}
          className="print-sheet print-landscape bg-white border border-slate-200 rounded-lg overflow-hidden p-3 sm:p-4"
        >
          <div className="text-center pb-3">
            <h2 className="font-display text-base sm:text-lg font-semibold text-slate-900">
              {settings?.schoolName || 'School ERP'} : Fee Pending Report
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Session {settings?.session || '2026-2027'}
              {pendingClassFilter !== 'All' ? ` · ${pendingClassFilter}` : ' · All Classes'}
              {pendingSectionFilter !== 'All' ? ` (Sec ${pendingSectionFilter})` : ''}
              {` · ${pendingScopeTotals.students} Student(s) · Total Pending: ${formatINR(pendingScopeTotals.pending)}`}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px] tabular-nums">
              <thead>
                <tr className="bg-[#2c3a47] text-white font-semibold">
                  <th className="py-2 px-1.5 text-center border-r border-slate-600/40 whitespace-nowrap">Sr.</th>
                  <th className="py-2 px-1.5 text-center border-r border-slate-600/40 whitespace-nowrap">ID</th>
                  <th className="py-2 px-2 border-r border-slate-600/40 min-w-[130px]">Name</th>
                  <th className="py-2 px-2 border-r border-slate-600/40 min-w-[125px]">Father Name</th>
                  <th className="py-2 px-1.5 border-r border-slate-600/40 whitespace-nowrap">Mobile</th>
                  <th className="py-2 px-1.5 border-r border-slate-600/40 whitespace-nowrap">Class</th>
                  <th className="py-2 px-1.5 text-center border-r border-slate-600/40 whitespace-nowrap">Sec</th>
                  {pendingVisibleCols.Balance && (
                    <th className="py-2 px-1.5 text-right border-r border-slate-600/40 whitespace-nowrap">Balance</th>
                  )}
                  {activeMonthsList.map((m) => (
                    <th
                      key={m}
                      className="py-2 px-1.5 text-right border-r border-slate-600/40 whitespace-nowrap"
                    >
                      {m}
                    </th>
                  ))}
                  <th className="py-2 px-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <span>Total / SMS</span>
                      <input
                        type="checkbox"
                        checked={areAllPendingSmsChecked}
                        onChange={(e) => toggleAllPendingSms(e.target.checked)}
                        className="no-print rounded border-slate-400 cursor-pointer w-3 h-3"
                        title="Select all students for SMS reminder"
                      />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pendingClassGroups.map((group) => (
                  <React.Fragment key={group.className}>
                    {group.rows.map((row, rIdx) => {
                      const stu = row.summary.student;
                      const stripeBg = rIdx % 2 === 1 ? 'bg-[#f2f4f7]' : 'bg-white';
                      return (
                        <tr
                          key={stu.id}
                          className={`${stripeBg} border-b border-slate-200/80 hover:bg-blue-50/40 text-slate-800`}
                        >
                          <td className="py-1.5 px-1.5 text-center font-mono text-slate-600 border-r border-slate-200/70">
                            {row.sr}
                          </td>
                          <td className="py-1.5 px-1.5 text-center font-mono font-medium text-slate-800 border-r border-slate-200/70">
                            {stu.admissionNo}
                          </td>
                          <td className="py-1.5 px-2 font-medium text-slate-900 border-r border-slate-200/70">
                            <button
                              type="button"
                              onClick={() => onOpenLedger(stu.id)}
                              className="text-left hover:text-blue-700 hover:underline font-medium"
                              title="Open Student Fee Ledger"
                            >
                              {stu.name}
                            </button>
                          </td>
                          <td className="py-1.5 px-2 text-slate-700 border-r border-slate-200/70">
                            {stu.fatherName}
                          </td>
                          <td className="py-1.5 px-1.5 font-mono text-slate-700 border-r border-slate-200/70 whitespace-nowrap">
                            {stu.mobile}
                          </td>
                          <td className="py-1.5 px-1.5 text-slate-800 border-r border-slate-200/70 whitespace-nowrap">
                            {stu.className}
                          </td>
                          <td className="py-1.5 px-1.5 text-center text-slate-700 border-r border-slate-200/70">
                            {stu.section}
                          </td>
                          {pendingVisibleCols.Balance && (
                            <td
                              className={`py-1.5 px-1.5 text-right font-mono border-r border-slate-200/70 ${
                                row.balanceAmount < 0
                                  ? 'text-emerald-700 font-semibold'
                                  : row.balanceAmount > 0
                                  ? 'text-slate-900 font-medium'
                                  : 'text-slate-600'
                              }`}
                            >
                              {row.balanceAmount}
                            </td>
                          )}
                          {row.monthCells
                            .filter((c) => pendingVisibleCols[c.key])
                            .map((cell) => (
                              <td
                                key={cell.key}
                                className={`py-1.5 px-1.5 text-right font-mono border-r border-slate-200/70 whitespace-nowrap ${
                                  cell.isPaid
                                    ? 'text-emerald-700 font-medium'
                                    : cell.pendingAmount > 0
                                    ? 'text-slate-900'
                                    : 'text-slate-400'
                                }`}
                              >
                                {cell.displayText}
                              </td>
                            ))}
                          <td className="py-1.5 px-2 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span>{row.visibleTotal}</span>
                              <button
                                type="button"
                                onClick={() => setSmsModalIds([stu.id])}
                                className="no-print text-slate-400 hover:text-rose-600"
                                title={`Send SMS reminder to ${stu.name}`}
                              >
                                <MessageSquare className="w-3 h-3" />
                              </button>
                              <input
                                type="checkbox"
                                checked={Boolean(smsCheckedIds[stu.id])}
                                onChange={(e) =>
                                  setSmsCheckedIds((prev) => ({
                                    ...prev,
                                    [stu.id]: e.target.checked,
                                  }))
                                }
                                className="no-print rounded border-slate-300 cursor-pointer w-3 h-3"
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {/* Class Subtotal Row matching the PDF summary lines */}
                    <tr className="bg-slate-200/75 border-y border-slate-300 font-bold text-slate-900">
                      <td className="py-1.5 px-1.5 text-center font-mono border-r border-slate-300/80">
                        {group.lastSr}
                      </td>
                      <td className="py-1.5 px-1.5 text-center font-mono border-r border-slate-300/80">
                        ---
                      </td>
                      <td className="py-1.5 px-2 font-mono border-r border-slate-300/80">
                        {group.studentCount}
                      </td>
                      <td className="py-1.5 px-2 border-r border-slate-300/80">Student</td>
                      <td className="py-1.5 px-1.5 border-r border-slate-300/80" />
                      <td className="py-1.5 px-1.5 border-r border-slate-300/80 whitespace-nowrap">
                        {group.className}
                      </td>
                      <td className="py-1.5 px-1.5 text-center border-r border-slate-300/80">
                        {group.secLabel}
                      </td>
                      {pendingVisibleCols.Balance && (
                        <td className="py-1.5 px-1.5 text-right font-mono border-r border-slate-300/80">
                          {group.sumBalance}
                        </td>
                      )}
                      {SHORT_MONTHS.map((m, idx) =>
                        pendingVisibleCols[m] ? (
                          <td
                            key={m}
                            className="py-1.5 px-1.5 text-right font-mono border-r border-slate-300/80"
                          >
                            {group.monthSums[idx]}
                          </td>
                        ) : null
                      )}
                      <td className="py-1.5 px-2 text-right font-mono text-slate-950">
                        {group.sumTotal}
                      </td>
                    </tr>
                  </React.Fragment>
                ))}

                {pendingFeeRows.length === 0 && (
                  <tr>
                    <td
                      colSpan={8 + (pendingVisibleCols.Balance ? 1 : 0) + activeMonthsList.length}
                      className="py-8 text-center text-slate-500"
                    >
                      No pending dues found for this selection.
                    </td>
                  </tr>
                )}
              </tbody>

              {pendingClassGroups.length > 1 && (
                <tfoot>
                  <tr className="bg-[#2c3a47] text-white font-bold">
                    <td className="py-2 px-1.5 text-center font-mono border-r border-slate-600/40">
                      {pendingScopeTotals.students}
                    </td>
                    <td className="py-2 px-1.5 text-center font-mono border-r border-slate-600/40">
                      ---
                    </td>
                    <td className="py-2 px-2 border-r border-slate-600/40">Grand Total</td>
                    <td className="py-2 px-2 border-r border-slate-600/40">
                      {pendingScopeTotals.students} Students
                    </td>
                    <td className="py-2 px-1.5 border-r border-slate-600/40" />
                    <td className="py-2 px-1.5 border-r border-slate-600/40">All Classes</td>
                    <td className="py-2 px-1.5 text-center border-r border-slate-600/40" />
                    {pendingVisibleCols.Balance && (
                      <td className="py-2 px-1.5 text-right font-mono border-r border-slate-600/40">
                        {pendingScopeTotals.prevDue}
                      </td>
                    )}
                    {SHORT_MONTHS.map((m, idx) =>
                      pendingVisibleCols[m] ? (
                        <td
                          key={m}
                          className="py-2 px-1.5 text-right font-mono border-r border-slate-600/40"
                        >
                          {pendingScopeTotals.monthSums[idx]}
                        </td>
                      ) : null
                    )}
                    <td className="py-2 px-2 text-right font-mono">{pendingScopeTotals.pending}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* SMS Reminder Confirmation Modal */}
        {smsModalIds && (
          <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-lg border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                <h4 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-rose-600" />
                  <span>Send Fee Pending SMS Reminder</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setSmsModalIds(null)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="text-xs text-slate-600 space-y-2.5">
                <p>
                  Preparing reminder SMS for{' '}
                  <strong className="text-slate-900">{modalStudents.length} student(s)</strong>{' '}
                  with combined pending balance of{' '}
                  <strong className="text-rose-600 font-mono">
                    {formatINR(modalStudents.reduce((s, r) => s + r.visibleTotal, 0))}
                  </strong>
                  .
                </p>
                <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                  Saved Sender No.:{' '}
                  <strong className="font-mono text-slate-900">
                    {getEffectiveSenderNumber(settings) || 'Not set (configure in School Settings or Collect Fee)'}
                  </strong>
                </div>
                {modalStudents[0] && (
                  <div className="bg-slate-50 border border-slate-200 rounded p-2.5 font-mono text-[11px] text-slate-700 leading-relaxed">
                    &ldquo;
                    {buildFeeDueReminderMessage({
                      studentName: modalStudents[0].summary.student.name,
                      className: modalStudents[0].summary.student.className,
                      section: modalStudents[0].summary.student.section,
                      pendingAmount: modalStudents[0].visibleTotal,
                      settings,
                    })}
                    &rdquo;
                  </div>
                )}
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSmsModalIds(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                {modalStudents.length === 1 && modalStudents[0] && (() => {
                  const first = modalStudents[0];
                  const reminderMsg = buildFeeDueReminderMessage({
                    studentName: first.summary.student.name,
                    className: first.summary.student.className,
                    section: first.summary.student.section,
                    pendingAmount: first.visibleTotal,
                    settings,
                  });
                  const waHref = buildWhatsAppUrl(first.summary.student.mobile, reminderMsg);
                  const smsHref = buildSmsUrl(first.summary.student.mobile, reminderMsg);
                  return (
                    <>
                      {waHref && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerExternalUri(waHref, true);
                            setSmsModalIds(null);
                            setSmsCheckedIds({});
                            setSmsNotice(`Opened WhatsApp reminder for ${first.summary.student.name}.`);
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Send WhatsApp</span>
                        </button>
                      )}
                      {smsHref && (
                        <button
                          type="button"
                          onClick={() => {
                            triggerExternalUri(smsHref, false);
                            setSmsModalIds(null);
                            setSmsCheckedIds({});
                            setSmsNotice(`Opened Mobile SMS for ${first.summary.student.name}.`);
                          }}
                          className="px-3.5 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 flex items-center gap-1.5"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>Send Mobile SMS</span>
                        </button>
                      )}
                    </>
                  );
                })()}
                {modalStudents.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const first = modalStudents[0];
                      const firstMsg = first
                        ? buildFeeDueReminderMessage({
                            studentName: first.summary.student.name,
                            className: first.summary.student.className,
                            section: first.summary.student.section,
                            pendingAmount: first.visibleTotal,
                            settings,
                          })
                        : '';
                      const smsHref = first ? buildSmsUrl(first.summary.student.mobile, firstMsg) : null;
                      if (smsHref) triggerExternalUri(smsHref, false);
                      const count = modalStudents.length;
                      setSmsModalIds(null);
                      setSmsCheckedIds({});
                      setSmsNotice(
                        `Prepared fee reminder SMS batch for ${count} student(s) (Sender: ${getEffectiveSenderNumber(settings) || 'Default'}).`
                      );
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Launch SMS</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------- 4. TOTAL CLASSES ----------
  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            placeholder="Filter class, teacher, or subject..."
            value={classSearch}
            onChange={(e) => setClassSearch(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white w-64"
          />
          <span className="text-xs text-slate-500">
            Showing {filteredTotalClasses.length} of {classAnalytics.length} classes
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('master-setup', 'classes')}
              className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap"
            >
              + Add Class / Subject
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              downloadCsvFile(
                `Total_Classes_Directory_${settings?.session || '2026-2027'}.csv`,
                filteredTotalClasses.map((c) => ({
                  Order: c.order,
                  Class: c.className,
                  Sections: c.sections.join(', '),
                  ClassTeacher: c.teacherName,
                  EnrolledStudents: c.studentCount,
                  Capacity: c.capacity,
                  Boys: c.boys,
                  Girls: c.girls,
                  SubjectsCount: c.subjects.length,
                  MonthlyTuition: c.tuitionFee,
                  MonthlyTotalFee: c.monthlyFeeTotal,
                }))
              )
            }
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <PrintToolbar
            targetRef={reportPrintRef}
            filename={`Total_Classes_Report_${settings?.session || '2026-2027'}`}
            format="a4"
            printLabel="Print Class Directory"
            pdfLabel="Save PDF"
            compact
          />
        </div>
      </div>

      <div ref={reportPrintRef} className="print-sheet space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Total Classes</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {schoolClassTotals.classes}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Active school classes</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Total Sections</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-blue-700">
              {schoolClassTotals.sections}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Active section divisions</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Total Strength / Capacity</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
              {schoolClassTotals.students} / {schoolClassTotals.capacity}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Active student seats filled</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Total Subjects Configured</div>
            <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
              {subjects.length}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Across all {schoolClassTotals.classes} classes</div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src={getSchoolLogoUrl(settings)}
                alt="School Logo"
                className="h-10 w-auto max-w-[72px] object-contain shrink-0"
                referrerPolicy="no-referrer"
              />
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  {settings?.schoolName} — Total Classes Directory
                </h3>
                <p className="text-[11px] text-slate-500">
                  {settings?.address} · Session {settings?.session}
                </p>
              </div>
            </div>
            <div className="text-right text-xs font-mono text-slate-600">
              {schoolClassTotals.classes} Classes · {schoolClassTotals.sections} Sections
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">#</th>
                  <th className="py-2.5 px-4">Class Name</th>
                  <th className="py-2.5 px-4">Sections</th>
                  <th className="py-2.5 px-4">Class Teacher</th>
                  <th className="py-2.5 px-4 text-right">Students (B / G)</th>
                  <th className="py-2.5 px-4 text-right">Capacity</th>
                  <th className="py-2.5 px-4 text-right">Subjects</th>
                  <th className="py-2.5 px-4 text-right">Monthly Fee</th>
                  <th className="py-2.5 px-4 text-right">Pending Fee</th>
                </tr>
              </thead>
              <tbody>
                {filteredTotalClasses.map((c) => {
                  const selected = focusedClassObj?.className === c.className;
                  return (
                    <tr
                      key={c.className}
                      onClick={() => setActiveClassDetail(c.className)}
                      className={`border-b border-slate-100 cursor-pointer transition-colors ${
                        selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-mono text-slate-500">{c.order}</td>
                      <td className="py-2.5 px-4 font-semibold text-blue-700">{c.className}</td>
                      <td className="py-2.5 px-4 font-mono">{c.sections.join(', ')}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{c.teacherName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{c.teacherMobile}</div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {c.studentCount}{' '}
                        <span className="text-[11px] font-normal text-slate-500">
                          ({c.boys}B / {c.girls}G)
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">{c.capacity}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{c.subjects.length}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatINR(c.monthlyFeeTotal)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-red-600">
                        {formatINR(c.pending)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 font-bold border-t border-slate-200 text-slate-900">
                  <td colSpan={4} className="py-2.5 px-4">
                    Total ({filteredTotalClasses.length} Classes)
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {filteredTotalClasses.reduce((s, c) => s + c.studentCount, 0)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {filteredTotalClasses.reduce((s, c) => s + c.capacity, 0)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {filteredTotalClasses.reduce((s, c) => s + c.subjects.length, 0)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">—</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-600">
                    {formatINR(filteredTotalClasses.reduce((s, c) => s + c.pending, 0))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      {focusedClassObj && (
        <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h4 className="font-display text-sm font-bold text-slate-900">
                  {focusedClassObj.className} — Class Profile & Subjects
                </h4>
                <p className="text-[11px] text-slate-500">
                  Class Teacher: {focusedClassObj.teacherName} ({focusedClassObj.teacherMobile})
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-blue-700">
                Sec: {focusedClassObj.sections.join(', ')}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Tuition Fee / Month</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5">
                  {formatINR(focusedClassObj.tuitionFee)}
                </div>
              </div>
              <div className="p-3 rounded bg-slate-50 border border-slate-200">
                <div className="text-slate-500">Admission / Exam Fee</div>
                <div className="font-mono font-bold text-slate-900 mt-0.5">
                  {formatINR(focusedClassObj.admissionFee)} / {formatINR(focusedClassObj.examFee)}
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">
                Configured Subjects ({focusedClassObj.subjects.length})
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {focusedClassObj.subjects.map((sub) => (
                  <div key={sub.id} className="px-3 py-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-900">{sub.name}</span>
                    <span className="font-mono text-slate-500">
                      {sub.code} · Pass {sub.passMarks}/{sub.maxMarks}
                    </span>
                  </div>
                ))}
                {focusedClassObj.subjects.length === 0 && (
                  <div className="px-3 py-4 text-xs text-slate-500 text-center">No subjects assigned yet.</div>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-sm font-bold text-slate-900">
                {focusedClassObj.className} Student Roster ({focusedClassObj.studentCount})
              </h4>
              <div className="flex items-center gap-2">
                {user.role === 'admin' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('demand-slips')}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Demand Slips
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="text-xs font-semibold text-slate-600 hover:underline"
                >
                  Attendance
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-4">Roll</th>
                    <th className="py-2 px-4">Adm No</th>
                    <th className="py-2 px-4">Student Name</th>
                    <th className="py-2 px-4">Father Name</th>
                    <th className="py-2 px-4">Mobile</th>
                    {user.role === 'admin' && <th className="py-2 px-4 text-right">Pending</th>}
                  </tr>
                </thead>
                <tbody>
                  {focusedClassObj.summaries.map((s) => (
                    <tr key={s.student.id} className="border-b border-slate-100">
                      <td className="py-2 px-4 font-mono">{s.student.rollNo}</td>
                      <td className="py-2 px-4 font-mono">{s.student.admissionNo}</td>
                      <td className="py-2 px-4 font-medium text-slate-900">
                        {s.student.name} ({s.student.section})
                      </td>
                      <td className="py-2 px-4 text-slate-600">{s.student.fatherName}</td>
                      <td className="py-2 px-4 font-mono">{s.student.mobile}</td>
                      {user.role === 'admin' && (
                        <td className="py-2 px-4 text-right font-mono tabular-nums font-semibold text-red-600">
                          {formatINR(s.pendingAmount)}
                        </td>
                      )}
                    </tr>
                  ))}
                  {focusedClassObj.summaries.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-500">
                        No active students enrolled in {focusedClassObj.className}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
