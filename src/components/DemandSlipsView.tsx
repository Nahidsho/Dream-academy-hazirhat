import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ACADEMIC_MONTHS } from '../types/erp';
import type { AcademicMonth, ErpDatabase, StudentFeeSummary } from '../types/erp';
import { amountInWordsINR, formatDateIN, formatINR, getClassNames } from '../utils/format';
import { getShortMonthOnly, getStudentMonthsBreakdown } from '../utils/feeMonths';
import { PrintToolbar } from './PrintToolbar';

interface DemandSlipsViewProps {
  data: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] };
}

type DemandFormat = 'format1' | 'format2' | 'without-old-balance';
type RteFilter = 'all' | 'rte' | 'non-rte';

interface ComputedStudentRow {
  summary: StudentFeeSummary;
  oldBalance: number;
  monthCells: {
    month: AcademicMonth;
    shortMonth: string;
    isPaidByCash: boolean;
    grossMonthly: number;
    optionalAmount: number;
    optionalItems: { label: string; amount: number }[];
    netPayable: number;
  }[];
  dueMonths: {
    month: AcademicMonth;
    shortMonth: string;
    grossMonthly: number;
    optionalItems: { label: string; amount: number }[];
  }[];
  grossMonthlySum: number;
  optionalByHead: { label: string; amount: number }[];
  discountCreditApplied: number;
  discountReasonNote: string;
  totalDue: number;
}

export const DemandSlipsView: React.FC<DemandSlipsViewProps> = ({ data }) => {
  const classNames = useMemo(() => getClassNames(data), [data]);
  const feeSummaries = data.feeSummaries || [];
  const feeDemands = data.FeeDemand || [];
  const feeStructure = data.FeeStructure || [];
  const feeItems = data.FeeItems || [];
  const feeFrequencies = data.FeeFrequencies || [];
  const discounts = data.Discounts || [];
  const sections = data.Sections || [];
  const settings = data.Settings;

  const sessionOptions = useMemo(() => {
    const list = (settings?.sessionsList || []).map((s) => s.name).filter(Boolean);
    const active = settings?.session || '2026–2027';
    if (!list.includes(active)) list.unshift(active);
    return Array.from(new Set(list));
  }, [settings?.sessionsList, settings?.session]);

  // Draft Filter Panel Controls
  const [formatMode, setFormatMode] = useState<DemandFormat>('format1');
  const [selectedSession, setSelectedSession] = useState<string>(settings?.session || '2026–2027');
  const [selectedClass, setSelectedClass] = useState<string>('All');
  const [selectedSection, setSelectedSection] = useState<string>('All');
  const [includeOptionalFee, setIncludeOptionalFee] = useState<boolean>(true);
  const [slipText, setSlipText] = useState<string>('Kindly pay the fee before 15th of this month');
  const [slipDate, setSlipDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [includeBalanceCol, setIncludeBalanceCol] = useState<boolean>(true);
  const [tickedMonths, setTickedMonths] = useState<AcademicMonth[]>([...ACADEMIC_MONTHS]);
  const [rteFilter, setRteFilter] = useState<RteFilter>('all');

  // Active applied filter snapshot (committed when clicking FILTER)
  const [appliedFilter, setAppliedFilter] = useState({
    formatMode: 'format1' as DemandFormat,
    selectedSession: settings?.session || '2026–2027',
    selectedClass: 'All',
    selectedSection: 'All',
    includeOptionalFee: true,
    slipText: 'Kindly pay the fee before 15th of this month',
    slipDate: new Date().toISOString().slice(0, 10),
    includeBalanceCol: true,
    tickedMonths: [...ACADEMIC_MONTHS] as AcademicMonth[],
    rteFilter: 'all' as RteFilter,
    nonce: 0,
  });

  // Selected student IDs for printing demand slips
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [showSlipsPreview, setShowSlipsPreview] = useState<boolean>(false);
  const [filterNotice, setFilterNotice] = useState<string | null>(null);
  const slipsContainerRef = useRef<HTMLDivElement | null>(null);
  const slipsPreviewAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (settings?.session) {
      setSelectedSession(settings.session);
      setAppliedFilter((prev) => ({ ...prev, selectedSession: settings.session || prev.selectedSession }));
    }
  }, [settings?.session]);

  const availableSections = useMemo(() => {
    const scoped =
      selectedClass === 'All'
        ? sections
        : sections.filter((s) => s.className === selectedClass);
    const names = Array.from(new Set(scoped.map((s) => s.name)));
    return names.length > 0 ? names : ['A', 'B'];
  }, [sections, selectedClass]);

  const allMonthsSelected = tickedMonths.length === ACADEMIC_MONTHS.length && includeBalanceCol;

  const toggleAllMonthsAndBalance = () => {
    if (allMonthsSelected) {
      setTickedMonths([]);
      setIncludeBalanceCol(false);
    } else {
      setTickedMonths([...ACADEMIC_MONTHS]);
      setIncludeBalanceCol(true);
    }
  };

  const selectMonthsUpToCurrent = () => {
    const jsMonth = new Date().getMonth(); // 0=Jan..11=Dec; Academic: Apr(3)->0 .. Mar(2)->11
    const academicIdx = jsMonth >= 3 ? jsMonth - 3 : jsMonth + 9;
    setTickedMonths(ACADEMIC_MONTHS.slice(0, academicIdx + 1));
  };

  const toggleMonth = (m: AcademicMonth) => {
    setTickedMonths((prev) => {
      const exists = prev.includes(m);
      const next = exists ? prev.filter((x) => x !== m) : [...prev, m];
      return ACADEMIC_MONTHS.filter((item) => next.includes(item));
    });
  };

  const hasPendingDraftChanges = useMemo(() => {
    if (formatMode !== appliedFilter.formatMode) return true;
    if (selectedSession !== appliedFilter.selectedSession) return true;
    if (selectedClass !== appliedFilter.selectedClass) return true;
    if (selectedSection !== appliedFilter.selectedSection) return true;
    if (includeOptionalFee !== appliedFilter.includeOptionalFee) return true;
    if (includeBalanceCol !== appliedFilter.includeBalanceCol) return true;
    if (rteFilter !== appliedFilter.rteFilter) return true;
    if (slipDate !== appliedFilter.slipDate) return true;
    if (slipText !== appliedFilter.slipText) return true;
    if (tickedMonths.length !== appliedFilter.tickedMonths.length) return true;
    return tickedMonths.some((m, i) => appliedFilter.tickedMonths[i] !== m);
  }, [
    formatMode,
    selectedSession,
    selectedClass,
    selectedSection,
    includeOptionalFee,
    includeBalanceCol,
    rteFilter,
    slipDate,
    slipText,
    tickedMonths,
    appliedFilter,
  ]);

  const computeRowsForFilter = (filterSnap: typeof appliedFilter): ComputedStudentRow[] => {
    const activeMonthSet = new Set(filterSnap.tickedMonths);
    const showOldBalance = filterSnap.includeBalanceCol && filterSnap.formatMode !== 'without-old-balance';

    const scoped = feeSummaries.filter((s) => {
      if (filterSnap.selectedClass !== 'All' && s.student.className !== filterSnap.selectedClass) {
        return false;
      }
      if (filterSnap.selectedSection !== 'All' && s.student.section !== filterSnap.selectedSection) {
        return false;
      }
      const isRte = Boolean(s.student.isRte);
      if (filterSnap.rteFilter === 'rte' && !isRte) return false;
      if (filterSnap.rteFilter === 'non-rte' && isRte) return false;
      return true;
    });

    return scoped.map((s) => {
      const student = s.student;
      const bd = getStudentMonthsBreakdown(
        s,
        feeDemands,
        feeStructure,
        feeItems,
        feeFrequencies,
        discounts
      );

      const oldBalance = showOldBalance ? bd.previousDueRemaining : 0;
      const studentDiscounts = discounts.filter(
        (d) => d.studentId === student.id && d.status === 'Approved'
      );

      const dueMonths: ComputedStudentRow['dueMonths'] = [];
      let grossMonthlySum = 0;
      let discountAppliedToDue = 0;
      const optionalMap = new Map<string, number>();

      const monthCells = bd.months.map((m) => {
        const isMonthTicked = activeMonthSet.has(m.month);
        const isPaidByCash = m.isPaid;

        const effectiveOptionalItems = filterSnap.includeOptionalFee ? m.optionalItems : [];
        const effectiveOptionalSum = filterSnap.includeOptionalFee ? m.optionalAmount : 0;

        const netTuition = Math.max(0, m.tuitionAmount - m.discountApplied);
        const paidTowardTuition = Math.min(netTuition, m.paidAmount);
        const grossTuitionUnpaid = Math.max(0, m.tuitionAmount - paidTowardTuition);
        const discAppliedHere = Math.min(grossTuitionUnpaid, m.discountApplied);

        const netCellDue =
          !isPaidByCash && isMonthTicked
            ? Math.max(0, filterSnap.includeOptionalFee ? m.balance : m.balanceWithoutOptional)
            : 0;

        if (!isPaidByCash && isMonthTicked) {
          discountAppliedToDue += discAppliedHere;
          dueMonths.push({
            month: m.month,
            shortMonth: getShortMonthOnly(m.month),
            grossMonthly: grossTuitionUnpaid,
            optionalItems: effectiveOptionalItems,
          });
          grossMonthlySum += grossTuitionUnpaid;
          for (const opt of effectiveOptionalItems) {
            optionalMap.set(opt.label, (optionalMap.get(opt.label) || 0) + opt.amount);
          }
        }

        return {
          month: m.month,
          shortMonth: getShortMonthOnly(m.month),
          isPaidByCash,
          grossMonthly: grossTuitionUnpaid,
          optionalAmount: effectiveOptionalSum,
          optionalItems: effectiveOptionalItems,
          netPayable: netCellDue,
        };
      });

      const totalOptionalSum = Array.from(optionalMap.values()).reduce((sum, v) => sum + v, 0);
      const totalDue = Math.max(0, oldBalance + grossMonthlySum + totalOptionalSum - discountAppliedToDue);

      const discountReasonNote =
        discountAppliedToDue > 0 && dueMonths.length > 0
          ? studentDiscounts.length === 1
            ? `${studentDiscounts[0].concessionType} (${dueMonths.length} month${dueMonths.length === 1 ? '' : 's'})`
            : `Rs.${Math.round(discountAppliedToDue / dueMonths.length)} per month * ${dueMonths.length} months`
          : '';

      return {
        summary: s,
        oldBalance,
        monthCells,
        dueMonths,
        grossMonthlySum,
        optionalByHead: Array.from(optionalMap.entries()).map(([label, amount]) => ({
          label,
          amount,
        })),
        discountCreditApplied: discountAppliedToDue,
        discountReasonNote,
        totalDue,
      };
    });
  };

  // Compute pending fee matrix & slip particulars per student from appliedFilter
  const studentRows: ComputedStudentRow[] = useMemo(
    () => computeRowsForFilter(appliedFilter),
    [
      feeSummaries,
      appliedFilter,
      feeDemands,
      feeStructure,
      feeItems,
      feeFrequencies,
      discounts,
    ]
  );

  // Sync default selected student IDs whenever underlying data loads cleanly (before first FILTER or data refresh)
  useEffect(() => {
    const pendingIds = studentRows.filter((r) => r.totalDue > 0).map((r) => r.summary.student.id);
    setSelectedStudentIds(pendingIds);
  }, [feeSummaries.length, appliedFilter]);

  const applyFilterAndGenerate = () => {
    const nextFilter = {
      formatMode,
      selectedSession,
      selectedClass,
      selectedSection,
      includeOptionalFee,
      slipText,
      slipDate,
      includeBalanceCol,
      tickedMonths: [...tickedMonths],
      rteFilter,
      nonce: Date.now(),
    };
    const nextRows = computeRowsForFilter(nextFilter);
    const pendingIds = nextRows.filter((r) => r.totalDue > 0).map((r) => r.summary.student.id);

    setAppliedFilter(nextFilter);
    setSelectedStudentIds(pendingIds);
    setShowSlipsPreview(true);

    const monthSummary =
      nextFilter.tickedMonths.length === ACADEMIC_MONTHS.length
        ? 'All 12 Months'
        : nextFilter.tickedMonths.length === 0
        ? (nextFilter.includeBalanceCol ? 'Old Balance Only' : 'No Months Selected')
        : nextFilter.tickedMonths.map(getShortMonthOnly).join(', ');
    setFilterNotice(
      pendingIds.length > 0
        ? `Generated ${pendingIds.length} Demand Slip${pendingIds.length === 1 ? '' : 's'} for ${nextFilter.selectedClass} (${nextFilter.selectedSection}) · ${monthSummary}.`
        : `No pending fee dues found for ${nextFilter.selectedClass} (${nextFilter.selectedSection}) · ${monthSummary}. Tick any student manually below if needed.`
    );

    window.setTimeout(() => {
      slipsPreviewAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const allRowsSelected =
    studentRows.length > 0 &&
    studentRows.every((r) => selectedStudentIds.includes(r.summary.student.id));

  const toggleSelectAllRows = () => {
    if (allRowsSelected) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(studentRows.map((r) => r.summary.student.id));
    }
  };

  const toggleStudentRow = (id: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectedSlipRows = useMemo(() => {
    const idSet = new Set(selectedStudentIds);
    return studentRows.filter((r) => idSet.has(r.summary.student.id));
  }, [studentRows, selectedStudentIds]);

  // Paginate into 4 slips per A4 page (2x2 grid) for Format 1 / Demand without Old Balance, or 2 per page for Format 2
  const slipPages = useMemo(() => {
    const perPage = appliedFilter.formatMode === 'format2' ? 2 : 4;
    const chunks: ComputedStudentRow[][] = [];
    for (let i = 0; i < selectedSlipRows.length; i += perPage) {
      chunks.push(selectedSlipRows.slice(i, i + perPage));
    }
    return chunks;
  }, [selectedSlipRows, appliedFilter.formatMode]);

  const handleMakeSlips = () => {
    setShowSlipsPreview(true);
    window.setTimeout(() => {
      slipsPreviewAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  return (
    <div className="space-y-5">
      {/* TOP FILTER PANEL */}
      <div className="no-print bg-white border border-slate-300 rounded-lg overflow-hidden">
        {/* Row 1: Format Radios | Session / Class / Section | Optional Fee */}
        <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-slate-200">
          <div className="lg:col-span-4 px-3 py-2.5 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-slate-800">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="demandFormat"
                checked={formatMode === 'format1'}
                onChange={() => setFormatMode('format1')}
                className="accent-blue-700"
              />
              <span>Format 1</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="demandFormat"
                checked={formatMode === 'format2'}
                onChange={() => setFormatMode('format2')}
                className="accent-blue-700"
              />
              <span>Format 2</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="demandFormat"
                checked={formatMode === 'without-old-balance'}
                onChange={() => setFormatMode('without-old-balance')}
                className="accent-blue-700"
              />
              <span>Demand without Old Balance</span>
            </label>
          </div>

          <div className="lg:col-span-5 px-3 py-2 border-b lg:border-b-0 lg:border-r border-slate-200 grid grid-cols-3 gap-2 items-center">
            <select
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
              aria-label="Academic Session"
            >
              {sessionOptions.map((sess) => (
                <option key={sess} value={sess}>{sess}</option>
              ))}
            </select>

            <select
              value={selectedClass}
              onChange={(e) => {
                setSelectedClass(e.target.value);
                setSelectedSection('All');
              }}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
              aria-label="Class Filter"
            >
              <option value="All">All Classes</option>
              {classNames.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
              aria-label="Section Filter"
            >
              <option value="All">All Sec</option>
              {availableSections.map((sec) => (
                <option key={sec} value={sec}>{sec}</option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3 px-3 py-2.5 flex items-center gap-3 text-xs text-slate-800 bg-sky-50/60">
            <span className="font-semibold whitespace-nowrap">Optional Fee :</span>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="optionalFee"
                checked={includeOptionalFee}
                onChange={() => setIncludeOptionalFee(true)}
                className="accent-blue-700"
              />
              <span>Add</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="optionalFee"
                checked={!includeOptionalFee}
                onChange={() => setIncludeOptionalFee(false)}
                className="accent-blue-700"
              />
              <span>Don&apos;t Add</span>
            </label>
          </div>
        </div>

        {/* Row 2: Text for Demand Slip | Date */}
        <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-slate-200 items-center">
          <div className="lg:col-span-2 px-3 py-2.5 text-xs font-semibold text-slate-800 border-b lg:border-b-0 lg:border-r border-slate-200">
            Text for Demand Slip
          </div>
          <div className="lg:col-span-6 px-3 py-2 border-b lg:border-b-0 lg:border-r border-slate-200">
            <input
              type="text"
              value={slipText}
              onChange={(e) => setSlipText(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white"
              placeholder="Kindly pay the fee before 15th of this month"
            />
          </div>
          <div className="lg:col-span-1 px-3 py-2.5 text-xs font-semibold text-slate-800 border-b lg:border-b-0 lg:border-r border-slate-200">
            Date
          </div>
          <div className="lg:col-span-3 px-3 py-2">
            <input
              type="date"
              value={slipDate}
              onChange={(e) => setSlipDate(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white font-mono"
            />
          </div>
        </div>

        {/* Row 3: Tickable Month Row + All / RTE / Non RTE + FILTER & GENERATE button */}
        <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
          <div className="lg:col-span-8 px-3 py-2.5 border-b lg:border-b-0 lg:border-r border-slate-200">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-800">
              <label className="flex items-center gap-1 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={allMonthsSelected}
                  onChange={toggleAllMonthsAndBalance}
                  className="accent-blue-700"
                />
                <span>Select All</span>
              </label>

              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeBalanceCol}
                  onChange={(e) => setIncludeBalanceCol(e.target.checked)}
                  className="accent-blue-700"
                />
                <span>Balance</span>
              </label>

              {ACADEMIC_MONTHS.map((m) => {
                const checked = tickedMonths.includes(m);
                return (
                  <label key={m} className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMonth(m)}
                      className="accent-blue-700"
                    />
                    <span>{getShortMonthOnly(m)}</span>
                  </label>
                );
              })}

              <span className="inline-flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={selectMonthsUpToCurrent}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold cursor-pointer"
                >
                  Up to Current
                </button>
                <button
                  type="button"
                  onClick={() => setTickedMonths([])}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold cursor-pointer"
                >
                  Clear Months
                </button>
              </span>
            </div>
            <div className="mt-1 text-[11px] text-emerald-700">
              Select Month(s), Class, Section &amp; Options, then click <strong>FILTER</strong> to update the list and immediately generate printable Demand Slips. Paid months show <span className="font-mono">--</span>.
            </div>
          </div>

          <div className="lg:col-span-2 px-3 py-2.5 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-wrap items-center gap-3 text-xs text-slate-800">
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="rteCat"
                checked={rteFilter === 'all'}
                onChange={() => setRteFilter('all')}
                className="accent-blue-700"
              />
              <span>All</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="rteCat"
                checked={rteFilter === 'rte'}
                onChange={() => setRteFilter('rte')}
                className="accent-blue-700"
              />
              <span>RTE</span>
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="rteCat"
                checked={rteFilter === 'non-rte'}
                onChange={() => setRteFilter('non-rte')}
                className="accent-blue-700"
              />
              <span>Non RTE</span>
            </label>
          </div>

          <div className="lg:col-span-2 px-3 py-2.5 space-y-1">
            <button
              type="button"
              onClick={applyFilterAndGenerate}
              className="w-full py-2 px-3 rounded bg-[#dc2626] hover:bg-[#b91c1c] text-white text-xs font-bold uppercase tracking-wider cursor-pointer shadow-xs"
            >
              FILTER &amp; GENERATE
            </button>
            {hasPendingDraftChanges && (
              <div className="text-[10px] text-center font-semibold text-amber-700">
                Click Filter to apply changes
              </div>
            )}
          </div>
        </div>
      </div>

      {filterNotice && (
        <div className="no-print px-4 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
          <span>{filterNotice}</span>
          {selectedSlipRows.length > 0 && (
            <button
              type="button"
              onClick={() => slipsPreviewAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="text-emerald-800 underline hover:text-emerald-950 font-bold cursor-pointer"
            >
              Jump to Generated Slips ↓
            </button>
          )}
        </div>
      )}

      {/* STUDENT MONTHLY FEE PENDING MATRIX TABLE */}
      <div className="no-print bg-white border border-slate-300 rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={allRowsSelected}
              onChange={toggleSelectAllRows}
              className="w-3.5 h-3.5 accent-blue-700"
            />
            <span>Select All ({selectedStudentIds.length} / {studentRows.length} Selected)</span>
          </label>
          <div className="text-[11px] text-slate-500">
            Session {appliedFilter.selectedSession} · Class {appliedFilter.selectedClass} ({appliedFilter.selectedSection}) ·{' '}
            {appliedFilter.tickedMonths.length} Month(s)
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-slate-800 font-bold">
                <th className="py-2 px-2.5">Sr.</th>
                <th className="py-2 px-2.5">Name</th>
                <th className="py-2 px-2.5">Father Name</th>
                <th className="py-2 px-2.5">Mobile</th>
                <th className="py-2 px-2.5 text-right">Balance</th>
                {ACADEMIC_MONTHS.map((m) => (
                  <th key={m} className="py-2 px-2 text-right">
                    {getShortMonthOnly(m)}
                  </th>
                ))}
                <th className="py-2 px-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {studentRows.map((row, idx) => {
                const st = row.summary.student;
                const checked = selectedStudentIds.includes(st.id);
                return (
                  <tr key={st.id} className="border-b border-slate-100 hover:bg-slate-50/80">
                    <td className="py-2 px-2.5 font-mono text-slate-600">{idx + 1}</td>
                    <td className="py-2 px-2.5 font-medium text-slate-900 whitespace-nowrap">
                      {st.name}
                    </td>
                    <td className="py-2 px-2.5 text-slate-700 whitespace-nowrap">{st.fatherName}</td>
                    <td className="py-2 px-2.5 font-mono text-slate-700">{st.mobile}</td>
                    <td
                      className={`py-2 px-2.5 text-right font-mono tabular-nums font-semibold ${
                        row.oldBalance > 0 ? 'text-[#dc2626]' : 'text-[#16a34a]'
                      }`}
                    >
                      {appliedFilter.includeBalanceCol && appliedFilter.formatMode !== 'without-old-balance' ? row.oldBalance : '—'}
                    </td>
                    {row.monthCells.map((cell) => {
                      const monthTicked = appliedFilter.tickedMonths.includes(cell.month);
                      if (!monthTicked || cell.isPaidByCash) {
                        return (
                          <td
                            key={cell.month}
                            className="py-2 px-2 text-right font-mono tabular-nums text-slate-400"
                            title={cell.isPaidByCash ? 'Paid (hidden on slip)' : 'Unticked'}
                          >
                            --
                          </td>
                        );
                      }
                      return (
                        <td
                          key={cell.month}
                          className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-[#dc2626]"
                        >
                          {cell.netPayable}
                        </td>
                      );
                    })}
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <label className="inline-flex items-center justify-end gap-1.5 cursor-pointer font-mono tabular-nums font-bold text-[#dc2626]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStudentRow(st.id)}
                          className="w-3.5 h-3.5 accent-blue-700 cursor-pointer"
                        />
                        <span>{row.totalDue}</span>
                      </label>
                    </td>
                  </tr>
                );
              })}

              {studentRows.length === 0 && (
                <tr>
                  <td colSpan={18} className="py-8 text-center text-slate-500">
                    No students match the selected class, section, or category filter.
                  </td>
                </tr>
              )}
            </tbody>
            {studentRows.length > 0 && (
              <tfoot>
                <tr className="bg-slate-100 border-t border-slate-200 text-slate-800 font-bold">
                  <th className="py-2 px-2.5">Sr.</th>
                  <th className="py-2 px-2.5">Name</th>
                  <th className="py-2 px-2.5">Father Name</th>
                  <th className="py-2 px-2.5">Mobile</th>
                  <th className="py-2 px-2.5 text-right">Balance</th>
                  {ACADEMIC_MONTHS.map((m) => (
                    <th key={m} className="py-2 px-2 text-right">
                      {getShortMonthOnly(m)}
                    </th>
                  ))}
                  <th className="py-2 px-3 text-right font-mono tabular-nums text-[#dc2626]">
                    {selectedSlipRows.reduce((s, r) => s + r.totalDue, 0)}
                  </th>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Bottom Action Row */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <input type="radio" checked readOnly className="accent-blue-700" />
              <span>Make Print Slip</span>
            </label>
            <button
              type="button"
              onClick={handleMakeSlips}
              disabled={selectedSlipRows.length === 0}
              className="px-4 py-2 rounded bg-[#00a65a] hover:bg-[#008d4c] disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer whitespace-nowrap"
            >
              Make Fee Pending Slip ({selectedSlipRows.length})
            </button>
          </div>

          <PrintToolbar
            targetRef={slipsContainerRef}
            filename={`Pending_Fee_Demand_${appliedFilter.selectedClass}_${appliedFilter.slipDate}`}
            format="a4"
            disabled={selectedSlipRows.length === 0}
            printLabel={`Print A4 Slips (${selectedSlipRows.length})`}
            pdfLabel={`Save PDF (${slipPages.length} Page${slipPages.length === 1 ? '' : 's'})`}
            compact
          />
        </div>
      </div>

      {/* PRINTABLE 4-UP A4 DEMAND SLIPS PREVIEW (matching printPendingFeeDemand.php) */}
      <div ref={slipsPreviewAnchorRef}>
        {showSlipsPreview && (
          <div ref={slipsContainerRef} className="space-y-6">
            {slipPages.map((pageSlips, pageIdx) => (
              <div
                key={`page-${pageIdx}`}
                className={`print-sheet bg-white mx-auto max-w-[820px] p-3 border border-slate-200 ${
                  pageIdx < slipPages.length - 1 ? 'page-break' : ''
                }`}
              >
                <div
                  className={`grid gap-4 ${
                    appliedFilter.formatMode === 'format2'
                      ? 'grid-cols-1'
                      : 'grid-cols-1 md:grid-cols-2'
                  }`}
                >
                  {pageSlips.map((row) => {
                    const st = row.summary.student;
                    const dueMonthsCount = row.dueMonths.length;
                    const dueMonthsLabel =
                      dueMonthsCount > 0
                        ? `${row.dueMonths.map((d) => d.shortMonth).join(', ')} (${dueMonthsCount}) Months`
                        : 'All Selected Months Cleared';

                    return (
                      <div
                        key={st.id}
                        className={`border-[1.5px] border-black bg-white flex flex-col justify-between text-black ${
                          appliedFilter.formatMode === 'format2' ? 'min-h-[380px]' : 'min-h-[470px]'
                        }`}
                      >
                        <div>
                          {/* Yellow Header Banner */}
                          <div className="bg-[#facc15] py-1.5 px-2 text-center border-b border-black">
                            <div
                              className="text-[#991b1b] font-extrabold text-[22px] leading-tight tracking-tight"
                              style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                            >
                              {settings?.schoolName || 'Dream Academy Hazirhat'}
                            </div>
                          </div>

                          {/* Blue Sub-Banner */}
                          <div className="bg-[#0000cc] py-1 px-2 text-center border-b border-black">
                            <div className="text-white font-bold text-sm leading-tight">
                              Fee Demand Slip
                            </div>
                          </div>

                          {/* Dotted Instruction */}
                          <div className="text-center text-xs font-bold text-black py-1 border-b border-dotted border-slate-700">
                            Please deposit following fee of your child
                          </div>

                          {/* 2-Column Student Metadata Grid */}
                          <div className="grid grid-cols-12 gap-x-2 px-2 py-1.5 text-[11px] leading-[1.35] border-b border-black">
                            <div className="col-span-7 space-y-0.5 min-w-0">
                              <div className="flex gap-1">
                                <span className="font-bold w-12 shrink-0">SID:</span>
                                <span className="font-mono truncate">{st.admissionNo}</span>
                              </div>
                              <div className="flex gap-1">
                                <span className="font-bold w-12 shrink-0">Name:</span>
                                <span className="uppercase truncate">{st.name}</span>
                              </div>
                              <div className="flex gap-1">
                                <span className="font-bold w-12 shrink-0">Father:</span>
                                <span className="uppercase truncate">{st.fatherName}</span>
                              </div>
                              <div className="flex gap-1">
                                <span className="font-bold w-12 shrink-0">Mobile:</span>
                                <span className="font-mono">{st.mobile}</span>
                              </div>
                            </div>

                            <div className="col-span-5 space-y-0.5 min-w-0">
                              <div className="flex gap-1">
                                <span className="font-bold w-10 shrink-0">Roll:</span>
                                <span className="font-mono">{st.rollNo}</span>
                              </div>
                              <div className="flex gap-1">
                                <span className="font-bold w-10 shrink-0">Class:</span>
                                <span className="truncate">{st.className}</span>
                              </div>
                              <div className="flex gap-1">
                                <span className="font-bold w-10 shrink-0">Sec:</span>
                                <span>{st.section}</span>
                              </div>
                              <div className="flex gap-1">
                                <span className="font-bold w-10 shrink-0">Date:</span>
                                <span className="font-mono">{formatDateIN(appliedFilter.slipDate)}</span>
                              </div>
                            </div>
                          </div>

                          {/* Red Highlighted Unpaid Due Months */}
                          <div className="px-2 py-1 text-center text-[11px] font-bold text-[#dc2626] border-b border-black leading-snug">
                            Due Months : {dueMonthsLabel}
                          </div>

                          {/* Bordered Particulars Table */}
                          <table className="w-full text-[11px] border-collapse">
                            <thead>
                              <tr className="border-b border-black font-bold text-black">
                                <th className="py-0.5 px-2 text-center border-r border-black">
                                  Detail
                                </th>
                                <th className="py-0.5 px-2 text-center w-20">Amount</th>
                              </tr>
                            </thead>
                            <tbody>
                              {appliedFilter.includeBalanceCol &&
                                appliedFilter.formatMode !== 'without-old-balance' &&
                                row.oldBalance > 0 && (
                                  <tr className="border-b border-black">
                                    <td className="py-0.5 px-2 text-center border-r border-black">
                                      Old Balance
                                    </td>
                                    <td className="py-0.5 px-2 text-center font-mono tabular-nums">
                                      {row.oldBalance}
                                    </td>
                                  </tr>
                                )}

                              {row.grossMonthlySum > 0 && (
                                <tr className="border-b border-black">
                                  <td className="py-0.5 px-2 text-center border-r border-black">
                                    Monthly Fee
                                  </td>
                                  <td className="py-0.5 px-2 text-center font-mono tabular-nums">
                                    {row.grossMonthlySum}
                                  </td>
                                </tr>
                              )}

                              {row.optionalByHead.map((opt) => (
                                <tr key={opt.label} className="border-b border-black">
                                  <td className="py-0.5 px-2 text-center border-r border-black">
                                    {opt.label}
                                  </td>
                                  <td className="py-0.5 px-2 text-center font-mono tabular-nums">
                                    {opt.amount}
                                  </td>
                                </tr>
                              ))}

                              {row.discountCreditApplied > 0 && (
                                <tr className="border-b border-black">
                                  <td className="py-0.5 px-2 text-center border-r border-black">
                                    Tuition Fee Discount {row.discountReasonNote}
                                  </td>
                                  <td className="py-0.5 px-2 text-center font-mono tabular-nums">
                                    (-){row.discountCreditApplied}
                                  </td>
                                </tr>
                              )}

                              {appliedFilter.formatMode === 'format2' && row.summary.lastPaymentDate && (
                                <tr className="border-b border-black text-[10px] text-slate-600">
                                  <td colSpan={2} className="py-0.5 px-2 text-center">
                                    Last Paid: {formatINR(row.summary.lastPaymentAmount)} on{' '}
                                    {formatDateIN(row.summary.lastPaymentDate)} ({row.summary.lastReceiptNo})
                                  </td>
                                </tr>
                              )}

                              <tr className="border-b border-black font-bold text-black">
                                <td className="py-0.5 px-2 text-center border-r border-black">
                                  Total Fee Due
                                </td>
                                <td className="py-0.5 px-2 text-center font-mono tabular-nums">
                                  {row.totalDue}
                                </td>
                              </tr>
                            </tbody>
                          </table>

                          {/* Amount in Words */}
                          <div className="px-2 py-0.5 text-[11px] font-medium text-black border-b border-black">
                            Rs. {amountInWordsINR(row.totalDue)}
                          </div>

                          {/* Light Blue Reminder Box */}
                          <div className="bg-[#bfdbfe] px-2 py-1.5 text-xs font-medium text-black border-b border-black leading-snug">
                            {appliedFilter.slipText || 'Kindly pay the fee before 15th of this month'}
                          </div>
                        </div>

                        {/* Clean Bottom Spacer inside Card (matches 4-up A4 proportions) */}
                        <div className="flex-1 min-h-[70px] bg-white px-2 pb-1.5 flex items-end justify-between text-[10px] text-slate-500">
                          <span>Paid months settled: {ACADEMIC_MONTHS.length - row.dueMonths.length}</span>
                          <span>Cashier / Principal</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {slipPages.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
                Select at least one student above and click &quot;Make Fee Pending Slip&quot; to generate printable A4 demand slips.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
