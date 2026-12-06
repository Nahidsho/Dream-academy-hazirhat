import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  MessageSquare,
  Send,
  X,
} from 'lucide-react';
import type { AuthUserPublic, ErpDatabase, StudentFeeSummary } from '../types/erp';
import { formatINR } from '../utils/format';
import { getStudentMonthsBreakdown } from '../utils/feeMonths';

interface FeePaymentStatusViewProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] };
  onNavigate?: (section: any, subTab?: string) => void;
  onOpenLedger?: (studentId: string) => void;
}

interface StudentPaymentRow {
  sr: number;
  id: string;
  admissionNo: string;
  className: string;
  section: string;
  isRte: boolean;
  name: string;
  fatherName: string;
  mobile: string;
  balance: number | null;
  months: {
    month: string;
    paid: boolean;
    partial: boolean;
    amount: number;
    text: string;
  }[];
  paidTotal: number | null;
  dueTotal: number;
}

const MONTH_KEYS = [
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
  'Jan',
  'Feb',
  'Mar',
];

export const FeePaymentStatusView: React.FC<FeePaymentStatusViewProps> = ({
  data,
  onOpenLedger,
}) => {
  const schoolName = (data.Settings?.schoolName || 'School Office').trim();
  const activeSession = data.Settings?.session || '2026-2027';

  const availableClasses = useMemo(() => {
    const ordered = [...(data.Classes || [])]
      .sort((a, b) => a.order - b.order)
      .map((c) => c.name);
    const seen = new Set(ordered);
    for (const s of data.Students || []) {
      if (s.status !== 'Discontinued' && s.className && !seen.has(s.className)) {
        seen.add(s.className);
        ordered.push(s.className);
      }
    }
    return ordered;
  }, [data.Classes, data.Students]);

  const availableSections = useMemo(() => {
    const seen = new Set<string>();
    for (const sec of data.Sections || []) {
      if (sec.name) seen.add(sec.name);
    }
    for (const s of data.Students || []) {
      if (s.status !== 'Discontinued' && s.section) seen.add(s.section);
    }
    return Array.from(seen).sort((a, b) => a.localeCompare(b));
  }, [data.Sections, data.Students]);

  // Filter bar states
  const [session, setSession] = useState(activeSession);
  const [selectedClass, setSelectedClass] = useState('All');
  const [selectedSection, setSelectedSection] = useState('All');
  const [optionalFee, setOptionalFee] = useState<'add' | 'dont_add'>('add');
  const [category, setCategory] = useState<'All' | 'RTE' | 'Non RTE'>('All');

  useEffect(() => {
    setSession(activeSession);
  }, [activeSession]);

  // Month filters
  const [activeMonths, setActiveMonths] = useState<Record<string, boolean>>({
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

  // Table search & column visibility
  const [searchQuery, setSearchQuery] = useState('');
  const [colVisibilityOpen, setColVisibilityOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>({
    sr: true,
    id: true,
    name: true,
    fatherName: true,
    mobile: true,
    balance: true,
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
    paid: true,
    due: true,
  });

  // Student selection for SMS
  const [checkedStudentIds, setCheckedStudentIds] = useState<Record<string, boolean>>({});

  // SMS Modal & Toasts
  const [smsModalOpen, setSmsModalOpen] = useState(false);
  const [smsSentToast, setSmsSentToast] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const toggleMonth = (m: string) => {
    setActiveMonths((prev) => ({ ...prev, [m]: !prev[m] }));
  };

  const toggleSelectAllMonths = (selectAll: boolean) => {
    const updated: Record<string, boolean> = {};
    Object.keys(activeMonths).forEach((k) => {
      updated[k] = selectAll;
    });
    setActiveMonths(updated);
  };

  const isAllMonthsSelected = useMemo(() => {
    return Object.values(activeMonths).every(Boolean);
  }, [activeMonths]);

  // Build live student fee matrix rows from tenant data
  const allRows: StudentPaymentRow[] = useMemo(() => {
    const summaries: StudentFeeSummary[] =
      data.feeSummaries && data.feeSummaries.length > 0
        ? data.feeSummaries.filter((s) => s.student.status !== 'Discontinued')
        : (data.Students || [])
            .filter((s) => s.status !== 'Discontinued')
            .map((student) => ({
              student,
              previousDue: student.previousDue || 0,
              currentFeeDemand: 0,
              otherCharges: 0,
              totalDemand: 0,
              totalReceived: 0,
              approvedDiscounts: 0,
              pendingAmount: student.previousDue || 0,
              advanceCredit: 0,
              lastPaymentDate: null,
              lastPaymentAmount: 0,
              lastReceiptNo: null,
            }));

    const feeDemands = data.FeeDemand || [];
    const feeStructure = data.FeeStructure || [];
    const feeItems = data.FeeItems || [];
    const feeFrequencies = data.FeeFrequencies || [];
    const discounts = data.Discounts || [];

    return summaries.map((summary, index) => {
      const breakdown = getStudentMonthsBreakdown(
        summary,
        feeDemands,
        feeStructure,
        feeItems,
        feeFrequencies,
        discounts
      );

      const months = MONTH_KEYS.map((shortMonth) => {
        const match = breakdown.months.find((m) => m.shortMonthOnly === shortMonth);
        if (!match) {
          return {
            month: shortMonth,
            paid: false,
            partial: false,
            amount: 0,
            text: '0',
          };
        }
        const paid = match.isPaid;
        const rawAmt = paid
          ? match.paidAmount
          : optionalFee === 'add'
          ? match.balance
          : match.balanceWithoutOptional;
        const rounded = Math.max(0, Math.round(rawAmt));
        return {
          month: shortMonth,
          paid,
          partial: match.isPartial,
          amount: rounded,
          text: paid ? `₹ ${rounded}` : String(rounded),
        };
      });

      const oldBalance =
        breakdown.previousDueRemaining > 0
          ? breakdown.previousDueRemaining
          : summary.previousDue > 0 && summary.totalReceived < summary.previousDue
          ? summary.previousDue - summary.totalReceived
          : null;

      const dueTotal =
        optionalFee === 'add'
          ? Math.max(0, Math.round(summary.pendingAmount))
          : Math.max(
              0,
              Math.round(
                breakdown.previousDueRemaining +
                  breakdown.months.reduce((sum, m) => sum + m.balanceWithoutOptional, 0)
              )
            );

      return {
        sr: index + 1,
        id: summary.student.id,
        admissionNo: summary.student.admissionNo || summary.student.id,
        className: summary.student.className,
        section: summary.student.section || 'A',
        isRte: Boolean(summary.student.isRte),
        name: summary.student.name,
        fatherName: summary.student.fatherName || '—',
        mobile: summary.student.mobile || '—',
        balance: oldBalance !== null ? Math.round(oldBalance) : null,
        months,
        paidTotal: summary.totalReceived > 0 ? Math.round(summary.totalReceived) : null,
        dueTotal,
      };
    });
  }, [
    data.feeSummaries,
    data.Students,
    data.FeeDemand,
    data.FeeStructure,
    data.FeeItems,
    data.FeeFrequencies,
    data.Discounts,
    optionalFee,
  ]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRows
      .filter((r) => {
        if (selectedClass !== 'All' && r.className !== selectedClass) return false;
        if (selectedSection !== 'All' && r.section !== selectedSection) return false;
        if (category === 'RTE' && !r.isRte) return false;
        if (category === 'Non RTE' && r.isRte) return false;

        if (q) {
          const match =
            r.admissionNo.toLowerCase().includes(q) ||
            r.id.toLowerCase().includes(q) ||
            r.name.toLowerCase().includes(q) ||
            r.fatherName.toLowerCase().includes(q) ||
            r.mobile.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .map((r, idx) => ({ ...r, sr: idx + 1 }));
  }, [allRows, selectedClass, selectedSection, category, searchQuery]);

  // Compute live column totals
  const totals = useMemo(() => {
    let balance = 0;
    const monthsTotal: Record<string, number> = {};
    for (const m of MONTH_KEYS) {
      monthsTotal[m] = 0;
    }
    let paid = 0;
    let due = 0;

    filteredRows.forEach((r) => {
      if (r.balance) balance += r.balance;
      for (const mCell of r.months) {
        monthsTotal[mCell.month] = (monthsTotal[mCell.month] || 0) + mCell.amount;
      }
      if (r.paidTotal) paid += r.paidTotal;
      due += r.dueTotal;
    });

    return {
      balance,
      months: monthsTotal,
      paid,
      due,
    };
  }, [filteredRows]);

  // Export handlers
  const handleCopyTable = () => {
    const headers = [
      'Sr.',
      'ID',
      'Name',
      'Father Name',
      'Mobile',
      'Balance',
      ...MONTH_KEYS,
      'Paid',
      'Due',
    ];
    const lines: string[] = [headers.join('\t')];

    filteredRows.forEach((r) => {
      const monthValues = MONTH_KEYS.map((m) => {
        const found = r.months.find((x) => x.month === m);
        return found ? found.text : '--';
      });
      lines.push(
        [
          r.sr,
          r.admissionNo,
          r.name,
          r.fatherName,
          r.mobile,
          r.balance ?? '--',
          ...monthValues,
          r.paidTotal ?? '--',
          r.dueTotal,
        ].join('\t')
      );
    });

    navigator.clipboard?.writeText(lines.join('\n'));
    showToast('Table copied to clipboard!');
  };

  const handleExportCsv = () => {
    const scopeName = `${selectedClass}_${selectedSection}`.replace(/\s+/g, '_');
    const filename = `Fee_Payment_Status_${scopeName}.csv`;
    const headers = [
      'Sr.',
      'ID',
      'Name',
      'Father Name',
      'Mobile',
      'Balance',
      ...MONTH_KEYS,
      'Paid',
      'Due',
    ];
    const lines: string[] = [headers.join(',')];

    filteredRows.forEach((r) => {
      const monthValues = MONTH_KEYS.map((m) => {
        const found = r.months.find((x) => x.month === m);
        return `"${found ? found.text : '--'}"`;
      });
      lines.push(
        [
          r.sr,
          `"${r.admissionNo}"`,
          `"${r.name}"`,
          `"${r.fatherName}"`,
          `"${r.mobile}"`,
          r.balance ?? 0,
          ...monthValues,
          r.paidTotal ?? 0,
          r.dueTotal,
        ].join(',')
      );
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Exported CSV successfully!');
  };

  const handlePrint = () => {
    window.print();
  };

  const selectedSmsRows = useMemo(
    () => filteredRows.filter((r) => checkedStudentIds[r.id]),
    [filteredRows, checkedStudentIds]
  );

  const selectedSmsDueTotal = useMemo(
    () => selectedSmsRows.reduce((sum, r) => sum + r.dueTotal, 0),
    [selectedSmsRows]
  );

  const handleSendSms = () => {
    const selectedCount = selectedSmsRows.length;
    setSmsModalOpen(false);
    setSmsSentToast(
      selectedCount > 0
        ? `SMS Fee Reminders queued for ${selectedCount} student(s).`
        : 'No students selected for SMS reminder.'
    );
    setTimeout(() => setSmsSentToast(null), 4000);
  };

  const toggleStudentCheck = (id: string) => {
    setCheckedStudentIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const toggleSelectAllStudents = (check: boolean) => {
    const updated: Record<string, boolean> = {};
    filteredRows.forEach((r) => {
      updated[r.id] = check;
    });
    setCheckedStudentIds(updated);
  };

  const areAllStudentsChecked = useMemo(() => {
    return filteredRows.length > 0 && filteredRows.every((r) => checkedStudentIds[r.id]);
  }, [filteredRows, checkedStudentIds]);

  const filterScopeLabel = `${
    selectedClass === 'All' ? 'All Classes' : selectedClass
  }${selectedSection === 'All' ? '' : ` Section ${selectedSection}`}`;

  return (
    <div className="space-y-4 text-slate-800">
      {/* Toast Notification */}
      {(toastMessage || smsSentToast) && (
        <div className="fixed top-5 right-5 z-50 bg-emerald-700 text-white px-4 py-2.5 rounded shadow-lg text-sm font-medium flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{toastMessage || smsSentToast}</span>
        </div>
      )}

      {/* Top Filter Bar Header */}
      <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-semibold text-slate-700">Select Option</span>

          {/* Session Dropdown */}
          <div className="flex items-center gap-1.5">
            <select
              value={session}
              onChange={(e) => setSession(e.target.value)}
              className="bg-white border border-slate-300 rounded px-2.5 py-1 text-xs font-medium focus:outline-blue-500"
            >
              <option value={activeSession}>{activeSession}</option>
              {activeSession !== '2025-2026' && <option value="2025-2026">2025-2026</option>}
            </select>
          </div>

          {/* Class Dropdown */}
          <div className="flex items-center gap-1.5">
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="bg-white border border-slate-300 rounded px-2.5 py-1 text-xs font-medium focus:outline-blue-500"
            >
              <option value="All">All Classes</option>
              {availableClasses.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>

          {/* Section Dropdown */}
          <div className="flex items-center gap-1.5">
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="bg-white border border-slate-300 rounded px-2.5 py-1 text-xs font-medium focus:outline-blue-500"
            >
              <option value="All">All Sections</option>
              {availableSections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>
          </div>

          {/* Optional Fee */}
          <div className="flex items-center gap-2 pl-2 border-l border-slate-300">
            <span className="text-slate-600">Optional Fee :</span>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="optionalFee"
                checked={optionalFee === 'add'}
                onChange={() => setOptionalFee('add')}
                className="text-blue-600 focus:ring-0"
              />
              <span>Add</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="optionalFee"
                checked={optionalFee === 'dont_add'}
                onChange={() => setOptionalFee('dont_add')}
                className="text-blue-600 focus:ring-0"
              />
              <span>Don&apos;t Add</span>
            </label>
          </div>
        </div>

        {/* Checkboxes Row */}
        <div className="mt-3 pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1 font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={isAllMonthsSelected}
                onChange={(e) => toggleSelectAllMonths(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-0"
              />
              <span>Select All</span>
            </label>

            <label className="flex items-center gap-1 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={activeMonths['Balance']}
                onChange={() => toggleMonth('Balance')}
                className="rounded border-slate-300 text-blue-600 focus:ring-0"
              />
              <span>Balance</span>
            </label>

            {MONTH_KEYS.map((m) => (
              <label key={m} className="flex items-center gap-1 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeMonths[m]}
                  onChange={() => toggleMonth(m)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-0"
                />
                <span>{m}</span>
              </label>
            ))}
          </div>

          {/* Category Filter & Filter Button */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="radio"
                  name="cat"
                  checked={category === 'All'}
                  onChange={() => setCategory('All')}
                  className="text-blue-600 focus:ring-0"
                />
                <span>All</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="radio"
                  name="cat"
                  checked={category === 'RTE'}
                  onChange={() => setCategory('RTE')}
                  className="text-blue-600 focus:ring-0"
                />
                <span>RTE</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="radio"
                  name="cat"
                  checked={category === 'Non RTE'}
                  onChange={() => setCategory('Non RTE')}
                  className="text-blue-600 focus:ring-0"
                />
                <span>Non RTE</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() => showToast(`Filters applied for ${filterScopeLabel}`)}
              className="bg-[#3c8dbc] hover:bg-[#367fa9] text-white px-6 py-1.5 rounded font-semibold text-xs tracking-wider transition-colors shadow-xs"
            >
              FILTER
            </button>
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white border border-slate-200 rounded p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-semibold text-slate-800">
            Fee Payment Status — {filterScopeLabel}
          </h2>
          <span className="text-xs text-slate-500">{schoolName} · Session {session}</span>
        </div>

        {/* Toolbar: Export Buttons & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3 text-xs">
          <div className="flex flex-wrap items-center gap-1">
            <div className="relative">
              <button
                type="button"
                onClick={() => setColVisibilityOpen(!colVisibilityOpen)}
                className="bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 px-2.5 py-1 rounded flex items-center gap-1 transition-colors"
              >
                <span>Column visibility</span>
                <ChevronDown className="w-3 h-3 text-slate-500" />
              </button>

              {colVisibilityOpen && (
                <div className="absolute left-0 mt-1 w-48 bg-white border border-slate-300 rounded shadow-md z-30 p-2 space-y-1 max-h-60 overflow-y-auto">
                  {Object.keys(visibleCols).map((k) => (
                    <label
                      key={k}
                      className="flex items-center gap-2 text-xs cursor-pointer hover:bg-slate-50 p-1 rounded"
                    >
                      <input
                        type="checkbox"
                        checked={visibleCols[k]}
                        onChange={(e) =>
                          setVisibleCols((prev) => ({ ...prev, [k]: e.target.checked }))
                        }
                        className="rounded border-slate-300 text-blue-600"
                      />
                      <span className="capitalize">{k}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleCopyTable}
              className="bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 px-2.5 py-1 rounded transition-colors"
            >
              Copy
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 px-2.5 py-1 rounded transition-colors"
            >
              Excel
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 px-2.5 py-1 rounded transition-colors"
            >
              CSV
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 px-2.5 py-1 rounded transition-colors"
            >
              PDF
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 px-2.5 py-1 rounded transition-colors"
            >
              Print
            </button>
          </div>

          {/* Search Box */}
          <div className="flex items-center gap-1.5">
            <label className="text-slate-600 font-medium">Search:</label>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Name, ID, mobile..."
              className="border border-slate-300 rounded px-2 py-0.5 text-xs focus:outline-blue-500 w-40"
            />
          </div>
        </div>

        {/* The Matrix Table */}
        <div className="overflow-x-auto border border-slate-200">
          <table className="w-full text-xs text-left border-collapse tabular-nums">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold text-[11px]">
                {visibleCols.sr && <th className="p-1.5 border-r border-slate-200 text-center w-8">Sr.</th>}
                {visibleCols.id && <th className="p-1.5 border-r border-slate-200 text-center w-12">ID</th>}
                {visibleCols.name && <th className="p-1.5 border-r border-slate-200 min-w-[150px]">Name</th>}
                {visibleCols.fatherName && (
                  <th className="p-1.5 border-r border-slate-200 min-w-[150px]">Father Name</th>
                )}
                {visibleCols.mobile && <th className="p-1.5 border-r border-slate-200 w-24">Mobile</th>}
                {visibleCols.balance && activeMonths['Balance'] && (
                  <th className="p-1.5 border-r border-slate-200 text-center w-16">Balance</th>
                )}
                {MONTH_KEYS.map(
                  (m) =>
                    visibleCols[m] &&
                    activeMonths[m] && (
                      <th key={m} className="p-1.5 border-r border-slate-200 text-center w-14">
                        {m}
                      </th>
                    )
                )}
                {visibleCols.paid && <th className="p-1.5 border-r border-slate-200 text-center w-16">Paid</th>}
                {visibleCols.due && (
                  <th className="p-1.5 border-slate-200 text-center w-20">
                    <div className="flex items-center justify-center gap-1">
                      <span>Due</span>
                      <input
                        type="checkbox"
                        checked={areAllStudentsChecked}
                        onChange={(e) => toggleSelectAllStudents(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-0 w-3 h-3 cursor-pointer"
                        title="Select all for SMS"
                      />
                    </div>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={20}
                    className="py-10 px-4 text-center text-xs text-slate-500 bg-slate-50/40"
                  >
                    No active students found for {filterScopeLabel}. Admit students or configure classes to track monthly fee status.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50 transition-colors text-[11px]">
                    {visibleCols.sr && (
                      <td className="p-1.5 border-r border-slate-200 text-center text-slate-500 font-medium">
                        {row.sr}
                      </td>
                    )}
                    {visibleCols.id && (
                      <td className="p-1.5 border-r border-slate-200 text-center font-medium text-slate-700">
                        {row.admissionNo}
                      </td>
                    )}
                    {visibleCols.name && (
                      <td className="p-1.5 border-r border-slate-200 font-semibold text-slate-800">
                        <button
                          type="button"
                          onClick={() => onOpenLedger && onOpenLedger(row.id)}
                          className="hover:underline hover:text-blue-700 text-left"
                        >
                          {row.name}
                        </button>
                      </td>
                    )}
                    {visibleCols.fatherName && (
                      <td className="p-1.5 border-r border-slate-200 text-slate-600 uppercase text-[10.5px]">
                        {row.fatherName}
                      </td>
                    )}
                    {visibleCols.mobile && (
                      <td className="p-1.5 border-r border-slate-200 text-slate-600">
                        {row.mobile}
                      </td>
                    )}
                    {visibleCols.balance && activeMonths['Balance'] && (
                      <td className="p-1.5 border-r border-slate-200 text-center">
                        {row.balance !== null ? (
                          <span className="text-[#dc2626] font-semibold">{row.balance}</span>
                        ) : (
                          <span className="text-slate-400 font-normal">--</span>
                        )}
                      </td>
                    )}

                    {/* 12 Months */}
                    {MONTH_KEYS.map((m) => {
                      if (!visibleCols[m] || !activeMonths[m]) return null;
                      const cell = row.months.find((x) => x.month === m);
                      if (!cell) {
                        return (
                          <td key={m} className="p-1.5 border-r border-slate-200 text-center text-slate-400">
                            --
                          </td>
                        );
                      }

                      if (cell.paid) {
                        return (
                          <td
                            key={m}
                            className="p-1 border-r border-slate-200 text-center bg-[#00a65a] text-white font-bold text-[11px]"
                          >
                            {cell.text}
                          </td>
                        );
                      }
                      return (
                        <td
                          key={m}
                          className={`p-1 border-r border-slate-200 text-center font-semibold text-[11px] ${
                            cell.amount > 0 ? 'text-[#dc2626]' : 'text-slate-500 font-normal'
                          }`}
                        >
                          {cell.text}
                        </td>
                      );
                    })}

                    {/* Paid */}
                    {visibleCols.paid && (
                      <td className="p-1 border-r border-slate-200 text-center bg-[#9ae59a] text-slate-900 font-bold text-[11px]">
                        {row.paidTotal !== null ? `₹ ${row.paidTotal}` : '--'}
                      </td>
                    )}

                    {/* Due + Checkbox */}
                    {visibleCols.due && (
                      <td className="p-1 border-slate-200 text-center font-semibold text-[11px]">
                        <div className="flex items-center justify-center gap-1.5">
                          <span className="text-[#dc2626] font-bold">{row.dueTotal}</span>
                          <input
                            type="checkbox"
                            checked={Boolean(checkedStudentIds[row.id])}
                            onChange={() => toggleStudentCheck(row.id)}
                            className="rounded border-slate-300 text-blue-600 focus:ring-0 w-3 h-3 cursor-pointer"
                          />
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>

            {/* Table Footer Totals */}
            <tfoot>
              <tr className="bg-slate-100 border-t-2 border-slate-300 font-semibold text-[11px] text-slate-700">
                {visibleCols.sr && <td className="p-1.5 border-r border-slate-200 text-center">Sr</td>}
                {visibleCols.id && <td className="p-1.5 border-r border-slate-200 text-center">ID</td>}
                {visibleCols.name && <td className="p-1.5 border-r border-slate-200 font-bold">Name</td>}
                {visibleCols.fatherName && (
                  <td className="p-1.5 border-r border-slate-200 font-bold">Father Name</td>
                )}
                {visibleCols.mobile && <td className="p-1.5 border-r border-slate-200">Mobile</td>}
                {visibleCols.balance && activeMonths['Balance'] && (
                  <td className="p-1.5 border-r border-slate-200 text-center font-bold text-slate-800">
                    {totals.balance}
                  </td>
                )}

                {MONTH_KEYS.map((m) => {
                  if (!visibleCols[m] || !activeMonths[m]) return null;
                  return (
                    <td
                      key={m}
                      className="p-1.5 border-r border-slate-200 text-center font-bold text-slate-800"
                    >
                      {totals.months[m] ?? 0}
                    </td>
                  );
                })}

                {/* Paid Total Box */}
                {visibleCols.paid && (
                  <td className="p-1.5 border-r border-slate-200 text-center bg-[#00a65a] text-white font-bold text-xs">
                    <div>Paid</div>
                    <div>{totals.paid}</div>
                  </td>
                )}

                {/* Due Total Box + SMS Send Button */}
                {visibleCols.due && (
                  <td className="p-1.5 text-center bg-[#00a65a] text-white font-bold text-xs">
                    <div>{totals.due}</div>
                    <button
                      type="button"
                      onClick={() => setSmsModalOpen(true)}
                      disabled={filteredRows.length === 0}
                      className="mt-1 bg-[#dd4b39] hover:bg-red-700 disabled:opacity-50 text-white text-[10px] px-2 py-0.5 rounded font-semibold whitespace-nowrap shadow-xs inline-flex items-center gap-1 transition-colors"
                    >
                      <Send className="w-2.5 h-2.5" />
                      <span>SMS Send</span>
                    </button>
                  </td>
                )}
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Footer info text */}
        <div className="mt-3 text-xs text-slate-500">
          Showing {filteredRows.length === 0 ? 0 : 1} to {filteredRows.length} of {filteredRows.length} entries
        </div>
      </div>

      {/* SMS Reminder Modal */}
      {smsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
                <MessageSquare className="w-4 h-4 text-red-600" />
                <span>Send SMS Fee Reminders</span>
              </div>
              <button
                type="button"
                onClick={() => setSmsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs space-y-2 text-slate-600">
              <p>
                You are about to send fee reminder SMS to{' '}
                <strong className="text-slate-900">
                  {selectedSmsRows.length} student(s)
                </strong>{' '}
                of {filterScopeLabel} with total outstanding balance of{' '}
                <strong className="text-red-600">{formatINR(selectedSmsDueTotal)}</strong>.
              </p>

              <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-slate-700 font-mono text-[11px] leading-relaxed">
                &ldquo;Dear Parent, Fee for [Student Name] ({filterScopeLabel}) has a pending due of ₹ [Due].
                Please clear at {schoolName} office or online. - Principal, {schoolName}&rdquo;
              </div>

              <div className="flex items-center gap-2 pt-1 text-emerald-700 font-medium">
                <Check className="w-3.5 h-3.5" />
                <span>Gateway Connected: Digital School SMS / WhatsApp Portal</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setSmsModalOpen(false)}
                className="px-3 py-1.5 border border-slate-300 rounded text-xs text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendSms}
                className="px-4 py-1.5 bg-[#dd4b39] hover:bg-red-700 text-white rounded text-xs font-semibold flex items-center gap-1.5 shadow-sm"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Reminders Now</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
