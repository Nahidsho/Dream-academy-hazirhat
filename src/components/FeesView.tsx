import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  History,
  IndianRupee,
  Link2,
  MessageCircle,
  Plus,
  QrCode,
  Receipt,
  Send,
  Smartphone,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { ACADEMIC_MONTHS } from '../types/erp';
import type {
  AcademicMonth,
  AuthUserPublic,
  ErpDatabase,
  FeeCollectionRecord,
  StudentFeeSummary,
} from '../types/erp';
import { apiRequest, formatDateIN, formatINR, getClassNames } from '../utils/format';
import { getStudentMonthsBreakdown } from '../utils/feeMonths';
import { hasClientPermission } from '../utils/permissions';
import {
  buildFeeReceiptNotificationMessage,
  buildSmsUrl,
  buildWhatsAppUrl,
  getEffectiveSenderNumber,
  getSavedAutoNotifyChannel,
  saveAutoNotifyChannel,
  triggerExternalUri,
  type AutoNotifyChannel,
} from '../utils/receiptNotify';
import { PrintToolbar } from './PrintToolbar';
import { PrintableFeeReceipt } from './PrintableFeeReceipt';
import type { SetupSubTab } from './MasterSetupView';
import { ParentOnlinePaymentModal } from './ParentOnlinePaymentModal';

interface FeesViewProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] };
  token: string;
  initialSubTab?: string;
  initialStudentId?: string | null;
  onStateUpdate: (next: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] }) => void;
  onOpenSetup?: (subTab?: SetupSubTab) => void;
}

type FeeTab =
  | 'overview'
  | 'collect'
  | 'structure'
  | 'discounts'
  | 'ledger'
  | 'delete-receipt';

export const FeesView: React.FC<FeesViewProps> = ({
  user,
  data,
  token,
  initialSubTab,
  initialStudentId,
  onStateUpdate,
  onOpenSetup,
}) => {
  const isAdmin = user.role === 'admin';
  const canCollectFee = isAdmin && hasClientPermission(user, 'fees_collect');
  const canDeleteFee = isAdmin && hasClientPermission(user, 'fees_delete');
  const canEditStructure =
    isAdmin && (hasClientPermission(user, 'fees_collect') || hasClientPermission(user, 'settings'));
  const classNames = useMemo(() => getClassNames(data), [data]);
  const feeSummaries = data.feeSummaries || [];
  const feeStructure = data.FeeStructure || [];
  const collections = data.FeeCollection || [];
  const discounts = data.Discounts || [];
  const feeLedger = data.FeeLedger || [];
  const settings = data.Settings;

  const [tab, setTab] = useState<FeeTab>(() => {
    if (initialStudentId) return 'ledger';
    if (initialSubTab === 'collect' && canCollectFee) return 'collect';
    if (initialSubTab === 'discounts' && canCollectFee) return 'discounts';
    if (initialSubTab === 'delete-receipt' && canDeleteFee) return 'delete-receipt';
    if (initialSubTab === 'structure' && canEditStructure) return 'structure';
    if (initialSubTab === 'ledger') return 'ledger';
    return 'overview';
  });
  const [overviewSection, setOverviewSection] = useState<
    'demand' | 'received' | 'pending' | 'classwise' | 'studentwise' | 'monthly'
  >(
    initialSubTab && ['demand', 'received', 'pending', 'monthly'].includes(initialSubTab)
      ? (initialSubTab as 'demand' | 'received' | 'pending' | 'monthly')
      : 'classwise'
  );

  const [selectedClass, setSelectedClass] = useState<string | null>(null);
  const [ledgerStudentId, setLedgerStudentId] = useState<string>(
    initialStudentId || feeSummaries[0]?.student.id || ''
  );

  // Print receipt state
  const [activeReceipt, setActiveReceipt] = useState<FeeCollectionRecord | null>(null);
  const [receiptPrintSize, setReceiptPrintSize] = useState<'official' | 'receipt'>('official');
  const receiptPrintRef = useRef<HTMLDivElement | null>(null);
  const ledgerPrintRef = useRef<HTMLDivElement | null>(null);

  // Delete receipt confirmation & search state
  const [deleteReceiptTarget, setDeleteReceiptTarget] = useState<FeeCollectionRecord | null>(null);
  const [deletingReceipt, setDeletingReceipt] = useState(false);
  const [receiptListSearch, setReceiptListSearch] = useState('');
  const [deleteLookupMode, setDeleteLookupMode] = useState<'both' | 'receipt' | 'admission'>('both');
  const [deleteLookupQuery, setDeleteLookupQuery] = useState('');
  const [showAllForDelete, setShowAllForDelete] = useState(false);

  const [parentPayModalOpen, setParentPayModalOpen] = useState(false);

  const nextAutoReceiptNo = useMemo(() => {
    const maxNum = collections.reduce((max, c) => {
      const m = /(\d+)$/.exec(String(c.receiptNo || ''));
      const n = m ? Number(m[1]) : 1000;
      return n > max ? n : max;
    }, 1000);
    return String(Math.max(1001, maxNum + 1));
  }, [collections]);

  // Collect fee form
  const [collectForm, setCollectForm] = useState({
    studentId: initialStudentId || feeSummaries[0]?.student.id || '',
    receiptNo: '',
    month: 'December 2026' as string,
    additionalFee: '0',
    additionalFeeLabel: 'Additional Fee',
    amountPaid: '',
    paymentMode: 'Cash' as 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'DD',
    paymentDate: new Date().toISOString().slice(0, 10),
    bankName: '',
    chequeNo: '',
    chequeDate: '',
    receivedBy: user.displayName,
    remarks: '',
  });
  const [selectedMonths, setSelectedMonths] = useState<AcademicMonth[]>([]);
  const [excludedItemLabels, setExcludedItemLabels] = useState<string[]>([]);
  const [tickPrevDue, setTickPrevDue] = useState(false);
  const [tickAdvance, setTickAdvance] = useState(false);
  const [showDepositDetailsModal, setShowDepositDetailsModal] = useState(false);
  const [showSameContactList, setShowSameContactList] = useState(false);
  const [txKey, setTxKey] = useState(() => `TXN-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);

  // Generate demands form
  const [genMonth, setGenMonth] = useState<AcademicMonth>('January 2027');
  const [genClass, setGenClass] = useState('All');
  const [genExamFee, setGenExamFee] = useState(false);

  // Discount form (strictly Monthly Tuition Fee scoped)
  const [discForm, setDiscForm] = useState({
    studentId: feeSummaries[0]?.student.id || '',
    month: 'December 2026' as AcademicMonth | 'All Months',
    concessionType: 'Monthly Fee Concession',
    amount: '',
  });

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Auto WhatsApp / Direct Mobile SMS state
  const [autoNotifyChannel, setAutoNotifyChannel] = useState<AutoNotifyChannel>(() =>
    getSavedAutoNotifyChannel()
  );
  const [notifyMobile, setNotifyMobile] = useState<string>(
    () => feeSummaries.find((x) => x.student.id === (initialStudentId || feeSummaries[0]?.student.id))?.student.mobile || ''
  );
  const [receiptNotifyMobile, setReceiptNotifyMobile] = useState<string>('');
  const [lastAutoTriggeredReceipt, setLastAutoTriggeredReceipt] = useState<{
    receiptId: string;
    channel: AutoNotifyChannel;
    mobile: string;
  } | null>(null);
  const [lastReceiptPdfUrl, setLastReceiptPdfUrl] = useState<string | null>(null);
  const [sendingPdfWa, setSendingPdfWa] = useState(false);
  const [sendingPayLink, setSendingPayLink] = useState(false);
  const [copiedSmsText, setCopiedSmsText] = useState(false);

  const [senderMobileInput, setSenderMobileInput] = useState<string>(() =>
    getEffectiveSenderNumber(settings)
  );
  const [savingSender, setSavingSender] = useState(false);
  const [senderSavedNote, setSenderSavedNote] = useState('');

  useEffect(() => {
    setSenderMobileInput(getEffectiveSenderNumber(settings));
  }, [settings?.smsSenderNumber, settings?.phone]);

  const handleSaveSenderNumber = async () => {
    setSavingSender(true);
    setErr('');
    setSenderSavedNote('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] } }>(
        '/api/settings/sms-sender',
        {
          method: 'PUT',
          body: JSON.stringify({ smsSenderNumber: senderMobileInput.trim() }),
        },
        token
      );
      onStateUpdate(res.state);
      setSenderSavedNote('Saved');
      window.setTimeout(() => setSenderSavedNote(''), 3000);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to save SMS sender number.');
    } finally {
      setSavingSender(false);
    }
  };

  const [upiIdInput, setUpiIdInput] = useState<string>(() => settings?.upiId || '');
  const [savingUpiId, setSavingUpiId] = useState(false);
  const [upiSavedNote, setUpiSavedNote] = useState('');
  const [editingUpiId, setEditingUpiId] = useState(false);
  const [upiQrDataUrl, setUpiQrDataUrl] = useState('');

  useEffect(() => {
    setUpiIdInput(settings?.upiId || '');
  }, [settings?.upiId]);

  const handleSaveUpiId = async () => {
    setSavingUpiId(true);
    setErr('');
    setUpiSavedNote('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] } }>(
        '/api/settings/upi-id',
        {
          method: 'PUT',
          body: JSON.stringify({ upiId: upiIdInput.trim() }),
        },
        token
      );
      onStateUpdate(res.state);
      setEditingUpiId(false);
      setUpiSavedNote('Saved');
      window.setTimeout(() => setUpiSavedNote(''), 3000);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to save UPI ID.');
    } finally {
      setSavingUpiId(false);
    }
  };

  const handleAutoNotifyChange = (channel: AutoNotifyChannel) => {
    setAutoNotifyChannel(channel);
    saveAutoNotifyChannel(channel);
  };

  useEffect(() => {
    if (!initialStudentId) return;
    if (initialSubTab === 'collect' && canCollectFee) {
      setCollectForm((prev) => ({ ...prev, studentId: initialStudentId, amountPaid: '' }));
      setTab('collect');
    } else {
      setLedgerStudentId(initialStudentId);
      setTab('ledger');
    }
  }, [initialStudentId, initialSubTab, canCollectFee]);

  useEffect(() => {
    if (!initialSubTab) return;
    if (['demand', 'received', 'pending', 'monthly'].includes(initialSubTab)) {
      setOverviewSection(initialSubTab as 'demand' | 'received' | 'pending' | 'monthly');
      setTab('overview');
    } else if (initialSubTab === 'delete-receipt' && canDeleteFee) {
      setTab('delete-receipt');
    } else if (['collect', 'discounts', 'structure', 'ledger', 'overview'].includes(initialSubTab)) {
      setTab(initialSubTab as FeeTab);
    }
  }, [initialSubTab, canDeleteFee]);

  const totals = useMemo(() => {
    return feeSummaries.reduce(
      (acc, s) => ({
        demand: acc.demand + s.totalDemand,
        received: acc.received + s.totalReceived,
        discounts: acc.discounts + s.approvedDiscounts,
        pending: acc.pending + s.pendingAmount,
      }),
      { demand: 0, received: 0, discounts: 0, pending: 0 }
    );
  }, [feeSummaries]);

  const classWiseRows = useMemo(() => {
    return classNames.map((cls) => {
      const list = feeSummaries.filter((s) => s.student.className === cls);
      const demand = list.reduce((sum, x) => sum + x.totalDemand, 0);
      const received = list.reduce((sum, x) => sum + x.totalReceived, 0);
      const disc = list.reduce((sum, x) => sum + x.approvedDiscounts, 0);
      const pending = list.reduce((sum, x) => sum + x.pendingAmount, 0);
      return { className: cls, studentCount: list.length, demand, received, disc, pending };
    });
  }, [classNames, feeSummaries]);

  const monthWiseRows = useMemo(() => {
    return ACADEMIC_MONTHS.map((m) => {
      const demands = (data.FeeDemand || []).filter((d) => d.month === m);
      const cols = collections.filter((c) => c.month === m);
      return {
        month: m,
        demandCount: demands.length,
        billed: demands.reduce((s, d) => s + d.currentFee + d.otherCharges, 0),
        collected: cols.reduce((s, c) => s + c.amountPaid, 0),
        txCount: cols.length,
      };
    });
  }, [data.FeeDemand, collections]);

  const openStudentLedger = (studentId: string) => {
    setLedgerStudentId(studentId);
    setTab('ledger');
  };

  const activeLedgerSummary = feeSummaries.find((s) => s.student.id === ledgerStudentId);
  const activeLedgerEntries = useMemo(() => {
    const rows = feeLedger.filter((l) => l.studentId === ledgerStudentId);
    let running = 0;
    return rows.map((r) => {
      running = running + r.debit - r.credit;
      return { ...r, runningBalance: running };
    });
  }, [feeLedger, ledgerStudentId]);

  const collectStudentSummary = useMemo(
    () => feeSummaries.find((x) => x.student.id === collectForm.studentId) || null,
    [feeSummaries, collectForm.studentId]
  );

  useEffect(() => {
    setNotifyMobile(collectStudentSummary?.student.mobile || '');
  }, [collectStudentSummary?.student.id, collectStudentSummary?.student.mobile]);

  const collectMonthsBreakdown = useMemo(() => {
    if (!collectStudentSummary) return null;
    return getStudentMonthsBreakdown(
      collectStudentSummary,
      data.FeeDemand || [],
      feeStructure,
      data.FeeItems || [],
      data.FeeFrequencies || [],
      discounts
    );
  }, [collectStudentSummary, data.FeeDemand, feeStructure, data.FeeItems, data.FeeFrequencies, discounts]);

  const sameContactSiblings = useMemo(() => {
    if (!collectStudentSummary) return [];
    const digits = String(collectStudentSummary.student.mobile || '').replace(/\D/g, '').slice(-10);
    if (!digits) return [];
    return feeSummaries.filter(
      (s) =>
        s.student.id !== collectStudentSummary.student.id &&
        String(s.student.mobile || '').replace(/\D/g, '').slice(-10) === digits
    );
  }, [feeSummaries, collectStudentSummary]);

  const studentDepositReceipts = useMemo(() => {
    if (!collectStudentSummary) return [];
    return [...collections]
      .filter((c) => c.studentId === collectStudentSummary.student.id)
      .reverse();
  }, [collections, collectStudentSummary]);

  const computeNetForSelection = (
    monthsList: AcademicMonth[],
    prevDueTicked: boolean,
    excludedLabels: string[],
    addFeeStr: string,
    breakdown: ReturnType<typeof getStudentMonthsBreakdown> | null
  ) => {
    if (!breakdown) return 0;
    const pickedRows = breakdown.unpaidMonths.filter((m) => monthsList.includes(m.month));
    let total = prevDueTicked ? breakdown.previousDueRemaining : 0;
    for (const m of pickedRows) {
      const optIncluded = m.optionalItems
        .filter((o) => !excludedLabels.includes(o.label))
        .reduce((s, o) => s + o.amount, 0);
      const monthGross = Math.max(0, m.tuitionAmount - m.discountApplied) + optIncluded - m.paidAmount;
      total += Math.max(0, monthGross);
    }
    const extra = Math.max(0, Number(addFeeStr || 0));
    return Math.max(0, total + extra);
  };

  const recomputeAmount = (
    monthsList: AcademicMonth[],
    prevDueTicked: boolean,
    breakdown: ReturnType<typeof getStudentMonthsBreakdown> | null,
    excludedLabels: string[] = excludedItemLabels,
    addFeeStr: string = collectForm.additionalFee
  ) => {
    if (!breakdown) return;
    const total = computeNetForSelection(monthsList, prevDueTicked, excludedLabels, addFeeStr, breakdown);
    setCollectForm((f) => ({
      ...f,
      amountPaid: total > 0 ? String(total) : '',
    }));
  };

  // Keep selectedMonths pruned of any paid months when student or state updates
  useEffect(() => {
    if (!collectMonthsBreakdown) return;
    const unpaidSet = new Set(collectMonthsBreakdown.unpaidMonths.map((m) => m.month));
    const hasPrev = collectMonthsBreakdown.previousDueRemaining > 0;
    setTickPrevDue(hasPrev);
    const valid = selectedMonths.filter((m) => unpaidSet.has(m));
    const nextMonths =
      valid.length > 0
        ? valid
        : collectMonthsBreakdown.unpaidMonths[0]
        ? [collectMonthsBreakdown.unpaidMonths[0].month]
        : [];
    setSelectedMonths(nextMonths);
    setExcludedItemLabels([]);
    setTickAdvance(false);
    recomputeAmount(nextMonths, hasPrev, collectMonthsBreakdown, [], collectForm.additionalFee);
  }, [collectForm.studentId, collectMonthsBreakdown]);

  const collectMatrix = useMemo(() => {
    const empty = {
      selectedRows: [] as NonNullable<typeof collectMonthsBreakdown>['unpaidMonths'],
      optionalLabels: [] as string[],
      prevDueAmount: 0,
      monthlyTuitionTotal: 0,
      monthlyConcessionTotal: 0,
      alreadyPaidPartialTotal: 0,
      optionalTotalsByLabel: new Map<string, number>(),
      totalFeeBeforeDiscount: 0,
      additionalFeeAmount: Math.max(0, Number(collectForm.additionalFee || 0)),
      netFee: 0,
    };
    if (!collectMonthsBreakdown || tickAdvance) {
      return {
        ...empty,
        netFee: empty.additionalFeeAmount,
      };
    }
    const selectedRows = collectMonthsBreakdown.unpaidMonths.filter((m) =>
      selectedMonths.includes(m.month)
    );
    const optionalLabels: string[] = [];
    const optionalTotalsByLabel = new Map<string, number>();
    let monthlyTuitionTotal = 0;
    let monthlyConcessionTotal = 0;
    let alreadyPaidPartialTotal = 0;

    for (const m of selectedRows) {
      monthlyTuitionTotal += m.tuitionAmount;
      monthlyConcessionTotal += m.discountApplied;
      alreadyPaidPartialTotal += m.paidAmount;
      for (const opt of m.optionalItems) {
        if (!optionalLabels.includes(opt.label)) optionalLabels.push(opt.label);
        optionalTotalsByLabel.set(opt.label, (optionalTotalsByLabel.get(opt.label) || 0) + opt.amount);
      }
    }

    const prevDueAmount = tickPrevDue ? collectMonthsBreakdown.previousDueRemaining : 0;
    const includedOptionalTotal = optionalLabels
      .filter((lbl) => !excludedItemLabels.includes(lbl))
      .reduce((sum, lbl) => sum + (optionalTotalsByLabel.get(lbl) || 0), 0);
    const totalFeeBeforeDiscount = Math.max(
      0,
      prevDueAmount + monthlyTuitionTotal + includedOptionalTotal - alreadyPaidPartialTotal
    );
    const additionalFeeAmount = Math.max(0, Math.round(Number(collectForm.additionalFee || 0)));
    const netFee = Math.max(0, totalFeeBeforeDiscount - monthlyConcessionTotal + additionalFeeAmount);

    return {
      selectedRows,
      optionalLabels,
      prevDueAmount,
      monthlyTuitionTotal,
      monthlyConcessionTotal,
      alreadyPaidPartialTotal,
      optionalTotalsByLabel,
      totalFeeBeforeDiscount,
      additionalFeeAmount,
      netFee,
    };
  }, [collectMonthsBreakdown, selectedMonths, tickPrevDue, tickAdvance, excludedItemLabels, collectForm.additionalFee]);

  useEffect(() => {
    const activeUpi = (upiIdInput || settings?.upiId || '').trim();
    if (!activeUpi || !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(activeUpi)) {
      setUpiQrDataUrl('');
      return;
    }
    const amt = Math.max(0, Number(collectForm.amountPaid || collectMatrix.netFee || 0));
    const schoolName = (settings?.schoolName || 'Dream Academy Hazirhat').trim();
    const stuName = collectStudentSummary?.student.name || 'Student Fee';
    const upiUri =
      amt > 0
        ? `upi://pay?pa=${encodeURIComponent(activeUpi)}&pn=${encodeURIComponent(schoolName)}&am=${amt.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Fee ${stuName}`)}`
        : `upi://pay?pa=${encodeURIComponent(activeUpi)}&pn=${encodeURIComponent(schoolName)}&cu=INR`;

    let cancelled = false;
    QRCode.toDataURL(upiUri, { width: 120, margin: 1 })
      .then((url) => {
        if (!cancelled) setUpiQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setUpiQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [upiIdInput, settings?.upiId, settings?.schoolName, collectForm.amountPaid, collectMatrix.netFee, collectStudentSummary?.student.name]);

  const toggleCollectMonth = (month: AcademicMonth) => {
    if (!collectMonthsBreakdown) return;
    setTickAdvance(false);
    const exists = selectedMonths.includes(month);
    const next = exists ? selectedMonths.filter((m) => m !== month) : [...selectedMonths, month];
    const ordered = ACADEMIC_MONTHS.filter((m) => next.includes(m));
    setSelectedMonths(ordered);
    recomputeAmount(ordered, tickPrevDue, collectMonthsBreakdown);
  };

  const toggleOptionalHead = (label: string) => {
    const exists = excludedItemLabels.includes(label);
    const next = exists
      ? excludedItemLabels.filter((l) => l !== label)
      : [...excludedItemLabels, label];
    setExcludedItemLabels(next);
    recomputeAmount(selectedMonths, tickPrevDue, collectMonthsBreakdown, next, collectForm.additionalFee);
  };

  const togglePrevDue = () => {
    if (!collectMonthsBreakdown) return;
    setTickAdvance(false);
    const next = !tickPrevDue;
    setTickPrevDue(next);
    recomputeAmount(selectedMonths, next, collectMonthsBreakdown);
  };

  const toggleAdvance = () => {
    const next = !tickAdvance;
    setTickAdvance(next);
    if (next) {
      setTickPrevDue(false);
      setSelectedMonths([]);
      setCollectForm((f) => ({ ...f, month: 'Advance', amountPaid: '' }));
    }
  };

  const selectAllBilledUnpaid = () => {
    if (!collectMonthsBreakdown) return;
    setTickAdvance(false);
    const list = collectMonthsBreakdown.unpaidMonths;
    const hasPrev = collectMonthsBreakdown.previousDueRemaining > 0;
    const ordered = list.map((m) => m.month);
    setTickPrevDue(hasPrev);
    setSelectedMonths(ordered);
    recomputeAmount(ordered, hasPrev, collectMonthsBreakdown);
  };

  const clearMonthSelection = () => {
    setTickPrevDue(false);
    setTickAdvance(false);
    setSelectedMonths([]);
    setCollectForm((f) => ({ ...f, amountPaid: '' }));
  };

  const handleCollectFee = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanReceiptNo = collectForm.receiptNo.trim();
    if (cleanReceiptNo && (!/^\d+$/.test(cleanReceiptNo) || Number(cleanReceiptNo) < 1)) {
      setErr('Receipt number must be a positive number (digits only).');
      return;
    }
    const targetMobile = (notifyMobile || collectStudentSummary?.student.mobile || '').trim();
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{
        receipt: FeeCollectionRecord;
        pdfUrl?: string;
        whatsappText?: string;
        whatsappApiScheduled?: boolean;
        state: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] };
      }>(
        '/api/fees/collect',
        {
          method: 'POST',
          body: JSON.stringify({
            studentId: collectForm.studentId,
            receiptNo: cleanReceiptNo || undefined,
            month: tickAdvance ? 'Advance' : collectForm.month,
            selectedMonths: tickAdvance ? [] : selectedMonths,
            includePreviousDue: !tickAdvance && tickPrevDue,
            additionalFee: Math.max(0, Math.round(Number(collectForm.additionalFee || 0))),
            additionalFeeLabel: collectForm.additionalFeeLabel.trim() || 'Additional Fee',
            excludedItemLabels,
            amountPaid: Number(collectForm.amountPaid),
            paymentMode: collectForm.paymentMode,
            paymentDate: collectForm.paymentDate,
            bankName: collectForm.bankName.trim() || undefined,
            chequeNo: collectForm.chequeNo.trim() || undefined,
            chequeDate: collectForm.chequeDate || undefined,
            receivedBy: collectForm.receivedBy,
            remarks: collectForm.remarks,
            idempotencyKey: txKey,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setActiveReceipt(res.receipt);
      setLastReceiptPdfUrl(res.pdfUrl || null);
      setReceiptNotifyMobile(targetMobile);
      setCopiedSmsText(false);

      const updatedSummary =
        (res.state.feeSummaries || []).find((s) => s.student.id === res.receipt.studentId) || null;
      const notifyMsg =
        res.whatsappText ||
        buildFeeReceiptNotificationMessage({
          receipt: res.receipt,
          summary: updatedSummary,
          settings,
        });

      let statusNote = `Receipt ${res.receipt.receiptNo} generated for ${formatINR(res.receipt.amountPaid)}.`;
      if (autoNotifyChannel === 'whatsapp') {
        const cleanDigits = targetMobile.replace(/\D/g, '');
        if (settings?.whatsappApi?.enabled && settings?.whatsappApi?.autoSendFeeReceipt && cleanDigits.length >= 10) {
          setLastAutoTriggeredReceipt({
            receiptId: res.receipt.id,
            channel: 'whatsapp',
            mobile: targetMobile,
          });
          statusNote += ` Auto-sending WhatsApp SMS & PDF Fee Receipt to ${targetMobile}.`;
        } else {
          const waUrl = buildWhatsAppUrl(targetMobile, notifyMsg);
          if (waUrl) {
            triggerExternalUri(waUrl, true);
            setLastAutoTriggeredReceipt({
              receiptId: res.receipt.id,
              channel: 'whatsapp',
              mobile: targetMobile,
            });
            statusNote += ` Opening WhatsApp with PDF receipt link for ${targetMobile}.`;
          } else {
            setLastAutoTriggeredReceipt(null);
            statusNote += ' Enter a valid 10-digit mobile number below to send via WhatsApp.';
          }
        }
      } else if (autoNotifyChannel === 'sms') {
        const smsUrl = buildSmsUrl(targetMobile, notifyMsg);
        if (smsUrl) {
          triggerExternalUri(smsUrl, false);
          setLastAutoTriggeredReceipt({
            receiptId: res.receipt.id,
            channel: 'sms',
            mobile: targetMobile,
          });
          statusNote += ` Opening Mobile SMS app for ${targetMobile}.`;
        } else {
          setLastAutoTriggeredReceipt(null);
          statusNote += ' Enter a valid 10-digit mobile number below to send via SMS.';
        }
      } else {
        setLastAutoTriggeredReceipt(null);
      }

      setMsg(statusNote);
      setCollectForm((prev) => ({ ...prev, receiptNo: '', amountPaid: '', remarks: '' }));
      setTickAdvance(false);
      setTxKey(`TXN-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Fee collection failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendReceiptWhatsAppPdf = async (
    receipt: FeeCollectionRecord,
    mobile: string,
    sendViaApi: boolean
  ) => {
    setSendingPdfWa(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{
        pdfUrl: string;
        whatsappText: string;
        whatsappUrl?: string | null;
        apiSent?: boolean;
        apiError?: string;
        state?: Partial<ErpDatabase>;
      }>(
        '/api/fees/receipt-whatsapp',
        {
          method: 'POST',
          body: JSON.stringify({
            receiptId: receipt.id,
            mobile,
            sendViaApi,
          }),
        },
        token
      );
      setLastReceiptPdfUrl(res.pdfUrl);
      if (res.state) onStateUpdate(res.state);

      if (sendViaApi) {
        if (res.apiSent) {
          setMsg(`PDF Fee Receipt #${receipt.receiptNo} sent via WhatsApp API to ${mobile}.`);
        } else if (res.whatsappUrl) {
          triggerExternalUri(res.whatsappUrl, true);
          setMsg(
            res.apiError
              ? `WhatsApp API note: ${res.apiError}. Opened WhatsApp link with PDF receipt.`
              : `Opened WhatsApp with PDF Fee Receipt link.`
          );
        } else {
          setErr(res.apiError || 'WhatsApp API send failed. Check mobile number or WhatsApp API settings.');
        }
      } else {
        triggerExternalUri(res.pdfUrl, true);
      }
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to prepare PDF Fee Receipt.');
    } finally {
      setSendingPdfWa(false);
    }
  };

  const handleSendStudentPaymentLink = async (studentId: string, amountDue: number) => {
    setSendingPayLink(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{
        paymentUrl: string;
        whatsappUrl?: string | null;
        whatsappApiSent: boolean;
        state: Partial<ErpDatabase>;
      }>(
        '/api/payments/create-link',
        {
          method: 'POST',
          body: JSON.stringify({
            studentId,
            amount: Math.max(1, Math.round(amountDue)),
            monthLabel: selectedMonths.length > 0 ? selectedMonths.join(', ') : collectForm.month,
            sendWhatsApp: true,
          }),
        },
        token
      );
      if (res.state) onStateUpdate(res.state);
      try {
        await navigator.clipboard?.writeText(res.paymentUrl);
      } catch {
        // clipboard optional
      }

      if (res.whatsappApiSent) {
        setMsg('Online Payment Link sent automatically via WhatsApp API! Fee will auto-mark PAID in ERP once paid.');
      } else if (res.whatsappUrl) {
        triggerExternalUri(res.whatsappUrl, true);
        setMsg(`Payment Link copied & WhatsApp opened: ${res.paymentUrl}`);
      } else {
        setMsg(`Payment Link created & copied: ${res.paymentUrl}`);
      }
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to send WhatsApp payment link.');
    } finally {
      setSendingPayLink(false);
    }
  };

  const handleGenerateDemands = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{
        createdCount: number;
        skippedCount: number;
        state: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] };
      }>(
        '/api/fees/generate-demands',
        {
          method: 'POST',
          body: JSON.stringify({ month: genMonth, className: genClass, includeExamFee: genExamFee }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg(
        `Monthly demands processed for ${genMonth}: ${res.createdCount} created, ${res.skippedCount} already existed.`
      );
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Demand generation failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateFeeStructure = async (id: string, field: string, value: number) => {
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/fee-structure/${id}`,
        {
          method: 'PUT',
          body: JSON.stringify({ [field]: value }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg('Class fee structure updated.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to update fee structure.');
    }
  };

  const handleAddDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/discounts',
        {
          method: 'POST',
          body: JSON.stringify({
            ...discForm,
            amount: Number(discForm.amount),
            status: 'Approved',
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg('Concession recorded and applied to student ledger.');
      setDiscForm((prev) => ({ ...prev, amount: '' }));
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to record discount.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReceipt = async (receipt: FeeCollectionRecord) => {
    setDeletingReceipt(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{
        success: boolean;
        deletedReceiptNo: string;
        state: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] };
      }>(`/api/fees/collection/${encodeURIComponent(receipt.id)}`, { method: 'DELETE' }, token);
      onStateUpdate(res.state);
      if (activeReceipt?.id === receipt.id) {
        setActiveReceipt(null);
      }
      setDeleteReceiptTarget(null);
      setMsg(`Receipt ${res.deletedReceiptNo || receipt.receiptNo} deleted and student ledger updated.`);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to delete fee receipt.');
      setDeleteReceiptTarget(null);
    } finally {
      setDeletingReceipt(false);
    }
  };

  const handleDeleteDiscount = async (discountId: string) => {
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] } }>(
        `/api/discounts/${encodeURIComponent(discountId)}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
      setMsg('Concession removed and student ledger recalculated.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to delete concession.');
    } finally {
      setSaving(false);
    }
  };

  const filteredCollections = useMemo(() => {
    const q = receiptListSearch.trim().toLowerCase();
    return [...collections].reverse().filter((c) => {
      if (!q) return true;
      return (
        c.receiptNo.toLowerCase().includes(q) ||
        c.studentName.toLowerCase().includes(q) ||
        c.admissionNo.toLowerCase().includes(q) ||
        c.month.toLowerCase().includes(q)
      );
    });
  }, [collections, receiptListSearch]);

  const deleteLookupReceipts = useMemo(() => {
    const q = deleteLookupQuery.trim().toLowerCase();
    const reversed = [...collections].reverse();
    if (!q) {
      return showAllForDelete ? reversed : [];
    }
    return reversed.filter((c) => {
      const recMatch = c.receiptNo.toLowerCase() === q || c.receiptNo.toLowerCase().includes(q);
      const admMatch = c.admissionNo.toLowerCase() === q || c.admissionNo.toLowerCase().includes(q);
      if (deleteLookupMode === 'receipt') return recMatch;
      if (deleteLookupMode === 'admission') return admMatch;
      return recMatch || admMatch;
    });
  }, [collections, deleteLookupQuery, deleteLookupMode, showAllForDelete]);

  const matchedStudentByAdm = useMemo(() => {
    const q = deleteLookupQuery.trim().toLowerCase();
    if (!q || deleteLookupMode === 'receipt') return null;
    return (
      feeSummaries.find((s) => s.student.admissionNo.toLowerCase() === q) || null
    );
  }, [feeSummaries, deleteLookupQuery, deleteLookupMode]);

  // Printable Receipt Modal / View
  if (activeReceipt) {
    const summaryForReceipt = feeSummaries.find((s) => s.student.id === activeReceipt.studentId);
    const activeTargetMobile = (
      receiptNotifyMobile ||
      summaryForReceipt?.student.mobile ||
      ''
    ).trim();
    const receiptSmsText = buildFeeReceiptNotificationMessage({
      receipt: activeReceipt,
      summary: summaryForReceipt,
      settings,
    });
    const receiptTextWithPdf = lastReceiptPdfUrl
      ? `${receiptSmsText}\nOfficial PDF Receipt: ${lastReceiptPdfUrl}`
      : receiptSmsText;
    const waUrl = buildWhatsAppUrl(activeTargetMobile, receiptTextWithPdf);
    const smsUrl = buildSmsUrl(activeTargetMobile, receiptTextWithPdf);
    const wasAutoLaunched = lastAutoTriggeredReceipt?.receiptId === activeReceipt.id;

    return (
      <div className="space-y-4">
        {deleteReceiptTarget && (
          <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-lg border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
              <h4 className="font-display text-sm font-bold text-slate-900">Delete Fee Receipt?</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                This will permanently delete receipt <strong className="font-mono text-slate-900">{deleteReceiptTarget.receiptNo}</strong> for{' '}
                <strong>{deleteReceiptTarget.studentName}</strong> ({formatINR(deleteReceiptTarget.amountPaid)}) and restore the unpaid balance to the student ledger.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingReceipt}
                  onClick={() => setDeleteReceiptTarget(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingReceipt}
                  onClick={() => handleDeleteReceipt(deleteReceiptTarget)}
                  className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-60"
                >
                  {deletingReceipt ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          </div>
        )}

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
          <div className="flex flex-wrap items-center gap-2">
            {canDeleteFee && (
              <button
                type="button"
                onClick={() => setDeleteReceiptTarget(activeReceipt)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-red-200 bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Receipt</span>
              </button>
            )}
            <PrintToolbar
              targetRef={receiptPrintRef}
              filename={`Fee_Receipt_${activeReceipt.receiptNo}`}
              format={receiptPrintSize === 'receipt' ? 'receipt' : 'a4'}
              printLabel="Print Receipt"
              pdfLabel="Save PDF"
              onClose={() => {
                setActiveReceipt(null);
                setLastReceiptPdfUrl(null);
                setReceiptNotifyMobile('');
                setLastAutoTriggeredReceipt(null);
              }}
              closeLabel="Back to Fees"
            />
          </div>
        </div>

        {/* Instant WhatsApp & Direct Mobile SMS Receipt Notification Bar */}
        <div className="no-print bg-emerald-50/70 border border-emerald-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="text-xs text-slate-800">
              <span className="font-semibold text-emerald-900">Send Payment Confirmation</span>
              {getEffectiveSenderNumber(settings) && (
                <span className="ml-2 text-[11px] font-mono text-slate-600">
                  From: {getEffectiveSenderNumber(settings)}
                </span>
              )}
              {wasAutoLaunched && (
                <span className="ml-2 text-[11px] font-medium text-emerald-700">
                  (Auto-triggered via {lastAutoTriggeredReceipt.channel === 'whatsapp' ? 'WhatsApp' : 'Mobile SMS'})
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-medium text-slate-600 whitespace-nowrap">Parent Mobile:</label>
              <input
                type="tel"
                value={activeTargetMobile}
                onChange={(e) => setReceiptNotifyMobile(e.target.value)}
                placeholder="10-digit parent mobile"
                className="w-36 px-2.5 py-1 text-xs font-mono border border-emerald-300 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {lastReceiptPdfUrl ? (
              <a
                href={lastReceiptPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Official PDF</span>
              </a>
            ) : (
              <button
                type="button"
                disabled={sendingPdfWa}
                onClick={() => handleSendReceiptWhatsAppPdf(activeReceipt, activeTargetMobile, false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{sendingPdfWa ? 'Generating PDF...' : 'Download Official PDF'}</span>
              </button>
            )}

            {settings?.whatsappApi?.enabled && activeTargetMobile.replace(/\D/g, '').length >= 10 && (
              <button
                type="button"
                disabled={sendingPdfWa}
                onClick={() => handleSendReceiptWhatsAppPdf(activeReceipt, activeTargetMobile, true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingPdfWa ? 'Sending PDF...' : 'Send PDF via WhatsApp API'}</span>
              </button>
            )}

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
                  await navigator.clipboard.writeText(receiptTextWithPdf);
                  setCopiedSmsText(true);
                  window.setTimeout(() => setCopiedSmsText(false), 2500);
                } catch {
                  // fallback ignored
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium whitespace-nowrap"
            >
              {copiedSmsText ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSmsText ? 'Copied' : 'Copy Message'}</span>
            </button>
          </div>
        </div>

        <div ref={receiptPrintRef}>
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
      {deleteReceiptTarget && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
            <h4 className="font-display text-sm font-bold text-slate-900">Delete Fee Receipt?</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will permanently delete receipt <strong className="font-mono text-slate-900">{deleteReceiptTarget.receiptNo}</strong> for{' '}
              <strong>{deleteReceiptTarget.studentName}</strong> ({formatINR(deleteReceiptTarget.amountPaid)}) and restore the unpaid balance to the student ledger.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingReceipt}
                onClick={() => setDeleteReceiptTarget(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingReceipt}
                onClick={() => handleDeleteReceipt(deleteReceiptTarget)}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-60"
              >
                {deletingReceipt ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Module Navigation */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'overview' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Clickable Fee Dashboard
          </button>
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'ledger' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Student Fee Ledger
          </button>
          {canCollectFee && (
            <button
              type="button"
              onClick={() => setTab('collect')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'collect' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Collect Fee
            </button>
          )}
          {canEditStructure && (
            <button
              type="button"
              onClick={() => setTab('structure')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'structure' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Fee Structure & Demands
            </button>
          )}
          {canCollectFee && (
            <button
              type="button"
              onClick={() => setTab('discounts')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'discounts' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Discounts & Concessions
            </button>
          )}
          {canDeleteFee && (
            <button
              type="button"
              onClick={() => setTab('delete-receipt')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'delete-receipt' ? 'bg-red-600 text-white shadow-sm' : 'text-red-700 hover:bg-red-50'
              }`}
            >
              Delete Fee Receipt
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{err}</div>
      )}

      {/* TAB 1: CLICKABLE FEE DASHBOARD */}
      {tab === 'overview' && (
        <div className="space-y-5">
          {/* 6 Clickable Sections */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            {[
              { id: 'demand', label: 'Total Fee Demand', value: formatINR(totals.demand) },
              { id: 'received', label: 'Total Fee Received', value: formatINR(totals.received) },
              { id: 'pending', label: 'Total Fee Pending', value: formatINR(totals.pending) },
              { id: 'classwise', label: 'Class-wise Collection', value: `${classNames.length} Classes` },
              { id: 'studentwise', label: 'Student-wise Pending', value: `${feeSummaries.filter((s) => s.pendingAmount > 0).length} Due` },
              { id: 'monthly', label: 'Month-wise Collection', value: 'Apr 26 – Mar 27' },
            ].map((item) => {
              const active = overviewSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOverviewSection(item.id as typeof overviewSection);
                    setSelectedClass(null);
                  }}
                  className={`p-4 rounded-lg border text-left transition-colors ${
                    active
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : 'bg-white border-slate-200 text-slate-900 hover:border-blue-400'
                  }`}
                >
                  <div className={`text-[11px] font-medium ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                    {item.label}
                  </div>
                  <div className="mt-1.5 text-base font-bold font-mono tabular-nums">{item.value}</div>
                </button>
              );
            })}
          </div>

          {/* Drill-down Content */}
          {overviewSection === 'classwise' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              {selectedClass ? (
                <div>
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedClass(null)}
                        className="flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>All Classes</span>
                      </button>
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        {selectedClass} — Student Fee List (Click any student for Ledger)
                      </h3>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <th className="py-2.5 px-4">Adm No</th>
                          <th className="py-2.5 px-4">Student Name</th>
                          <th className="py-2.5 px-4 text-right">Prev Due</th>
                          <th className="py-2.5 px-4 text-right">Total Demand</th>
                          <th className="py-2.5 px-4 text-right">Received</th>
                          <th className="py-2.5 px-4 text-right">Discounts</th>
                          <th className="py-2.5 px-4 text-right">Pending</th>
                        </tr>
                      </thead>
                      <tbody>
                        {feeSummaries
                          .filter((s) => s.student.className === selectedClass)
                          .map((s) => (
                            <tr
                              key={s.student.id}
                              onClick={() => openStudentLedger(s.student.id)}
                              className="border-b border-slate-100 cursor-pointer hover:bg-blue-50/50"
                            >
                              <td className="py-2.5 px-4 font-mono">{s.student.admissionNo}</td>
                              <td className="py-2.5 px-4 font-semibold text-blue-700">{s.student.name}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(s.previousDue)}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(s.totalDemand)}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">{formatINR(s.totalReceived)}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(s.approvedDiscounts)}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-red-600">{formatINR(s.pendingAmount)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Class-wise Fee Collection (Click any class row to open its Student Fee List)
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <th className="py-2.5 px-4">Class</th>
                          <th className="py-2.5 px-4 text-right">Students</th>
                          <th className="py-2.5 px-4 text-right">Total Demand</th>
                          <th className="py-2.5 px-4 text-right">Received</th>
                          <th className="py-2.5 px-4 text-right">Discounts</th>
                          <th className="py-2.5 px-4 text-right">Pending</th>
                        </tr>
                      </thead>
                      <tbody>
                        {classWiseRows.map((row) => (
                          <tr
                            key={row.className}
                            onClick={() => setSelectedClass(row.className)}
                            className="border-b border-slate-100 cursor-pointer hover:bg-blue-50/50"
                          >
                            <td className="py-2.5 px-4 font-semibold text-blue-700">{row.className}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">{row.studentCount}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(row.demand)}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">{formatINR(row.received)}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(row.disc)}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-red-600">{formatINR(row.pending)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {(overviewSection === 'demand' || overviewSection === 'pending' || overviewSection === 'studentwise') && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  {overviewSection === 'demand'
                    ? 'Student-wise Total Fee Demand Breakdown (Click student for Ledger)'
                    : 'Student-wise Pending Fees (Click student for Individual Fee Ledger)'}
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4">Adm No</th>
                      <th className="py-2.5 px-4">Student</th>
                      <th className="py-2.5 px-4">Class</th>
                      <th className="py-2.5 px-4 text-right">Prev Due</th>
                      <th className="py-2.5 px-4 text-right">Current + Other</th>
                      <th className="py-2.5 px-4 text-right">Total Demand</th>
                      <th className="py-2.5 px-4 text-right">Received</th>
                      <th className="py-2.5 px-4 text-right">Discounts</th>
                      <th className="py-2.5 px-4 text-right">Pending</th>
                    </tr>
                  </thead>
                  <tbody>
                    {feeSummaries
                      .filter((s) => (overviewSection === 'pending' ? s.pendingAmount > 0 : true))
                      .map((s) => (
                        <tr
                          key={s.student.id}
                          onClick={() => openStudentLedger(s.student.id)}
                          className="border-b border-slate-100 cursor-pointer hover:bg-blue-50/50"
                        >
                          <td className="py-2.5 px-4 font-mono">{s.student.admissionNo}</td>
                          <td className="py-2.5 px-4 font-semibold text-blue-700">{s.student.name}</td>
                          <td className="py-2.5 px-4">{s.student.className}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(s.previousDue)}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(s.currentFeeDemand + s.otherCharges)}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium">{formatINR(s.totalDemand)}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">{formatINR(s.totalReceived)}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(s.approvedDiscounts)}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-red-600">{formatINR(s.pendingAmount)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {overviewSection === 'received' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  All Fee Collection Receipts ({filteredCollections.length})
                </h3>
                <input
                  type="text"
                  value={receiptListSearch}
                  onChange={(e) => setReceiptListSearch(e.target.value)}
                  placeholder="Search receipt no, student, month..."
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-64"
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4">Receipt No</th>
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Student</th>
                      <th className="py-2.5 px-4">Month</th>
                      <th className="py-2.5 px-4">Mode & Received By</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCollections.map((c) => (
                      <tr key={c.id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono font-semibold">{c.receiptNo}</td>
                        <td className="py-2.5 px-4 font-mono whitespace-nowrap">{formatDateIN(c.paymentDate)}</td>
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => openStudentLedger(c.studentId)}
                            className="font-semibold text-blue-700 hover:underline text-left"
                          >
                            {c.studentName}
                          </button>
                          <div className="text-[11px] text-slate-500">{c.className} · {c.admissionNo}</div>
                        </td>
                        <td className="py-2.5 px-4">{c.month}</td>
                        <td className="py-2.5 px-4 text-slate-600">{c.paymentMode} · {c.receivedBy}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                          {formatINR(c.amountPaid)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setActiveReceipt(c)}
                              className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              <span>Receipt</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredCollections.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          No fee receipts match your search.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {overviewSection === 'monthly' && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Month-wise Fee Demand & Collection (April 2026 – March 2027)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-4">Academic Month</th>
                      <th className="py-2.5 px-4 text-right">Billed Students</th>
                      <th className="py-2.5 px-4 text-right">Total Billed</th>
                      <th className="py-2.5 px-4 text-right">Transactions</th>
                      <th className="py-2.5 px-4 text-right">Collected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthWiseRows.map((m) => (
                      <tr key={m.month} className="border-b border-slate-100">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{m.month}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{m.demandCount}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(m.billed)}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{m.txCount}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          {formatINR(m.collected)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INDIVIDUAL STUDENT FEE LEDGER */}
      {tab === 'ledger' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-medium text-slate-600">Select Student Ledger:</label>
              <select
                value={ledgerStudentId}
                onChange={(e) => setLedgerStudentId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white min-w-[260px]"
              >
                {feeSummaries.map((s) => (
                  <option key={s.student.id} value={s.student.id}>
                    {s.student.admissionNo} — {s.student.name} ({s.student.className})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeLedgerSummary && (
                <PrintToolbar
                  targetRef={ledgerPrintRef}
                  filename={`Fee_Ledger_${activeLedgerSummary.student.admissionNo}`}
                  format="a4"
                  printLabel="Print Ledger"
                  pdfLabel="Save PDF"
                  compact
                />
              )}
              {canCollectFee && activeLedgerSummary && (
                <button
                  type="button"
                  onClick={() => {
                    setCollectForm((prev) => ({
                      ...prev,
                      studentId: activeLedgerSummary.student.id,
                      amountPaid: String(activeLedgerSummary.pendingAmount || ''),
                    }));
                    setTab('collect');
                  }}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                >
                  <IndianRupee className="w-3.5 h-3.5" />
                  <span>Collect Payment for {activeLedgerSummary.student.name}</span>
                </button>
              )}
            </div>
          </div>

          {activeLedgerSummary && (
            <div ref={ledgerPrintRef} className="print-sheet space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] text-slate-500">Previous Due + Current + Other</div>
                  <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
                    {formatINR(activeLedgerSummary.totalDemand)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Prev: {formatINR(activeLedgerSummary.previousDue)}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] text-slate-500">Total Received</div>
                  <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700">
                    {formatINR(activeLedgerSummary.totalReceived)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Last: {activeLedgerSummary.lastPaymentDate ? formatDateIN(activeLedgerSummary.lastPaymentDate) : 'None'}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] text-slate-500">Approved Discounts</div>
                  <div className="mt-1 text-lg font-bold font-mono tabular-nums text-blue-700">
                    {formatINR(activeLedgerSummary.approvedDiscounts)}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] text-slate-500">Net Pending Balance</div>
                    <div className="mt-1 text-lg font-bold font-mono tabular-nums text-red-600">
                      {formatINR(activeLedgerSummary.pendingAmount)}
                    </div>
                  </div>
                  {activeLedgerSummary.pendingAmount > 0 && (
                    <button
                      type="button"
                      onClick={() => setParentPayModalOpen(true)}
                      className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 shrink-0"
                    >
                      <IndianRupee className="w-3.5 h-3.5" />
                      <span>Pay Online</span>
                    </button>
                  )}
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-[11px] text-slate-500">Advance Credit</div>
                  <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700">
                    {formatINR(activeLedgerSummary.advanceCredit)}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 text-xs font-semibold text-slate-800">
                  Chronological Fee Ledger — {activeLedgerSummary.student.name} ({activeLedgerSummary.student.admissionNo})
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-4">Type</th>
                        <th className="py-2.5 px-4">Reference</th>
                        <th className="py-2.5 px-4">Month / Description</th>
                        <th className="py-2.5 px-4 text-right">Demand (Debit)</th>
                        <th className="py-2.5 px-4 text-right">Paid / Disc (Credit)</th>
                        <th className="py-2.5 px-4 text-right">Balance</th>
                        {isAdmin && <th className="no-print py-2.5 px-4 text-right">Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {activeLedgerEntries.map((entry) => {
                        const matchedReceipt =
                          entry.entryType === 'Payment' || entry.entryType === 'Advance'
                            ? collections.find((c) => c.receiptNo === entry.referenceNo && c.studentId === entry.studentId)
                            : undefined;
                        return (
                          <tr key={entry.id} className="border-b border-slate-100">
                            <td className="py-2.5 px-4 font-mono">{formatDateIN(entry.date)}</td>
                            <td className="py-2.5 px-4 font-medium">{entry.entryType}</td>
                            <td className="py-2.5 px-4 font-mono text-slate-600">{entry.referenceNo}</td>
                            <td className="py-2.5 px-4">
                              <div className="font-medium text-slate-900">{entry.month}</div>
                              <div className="text-[11px] text-slate-500">{entry.description}</div>
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                              {entry.debit > 0 ? formatINR(entry.debit) : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                              {entry.credit > 0 ? formatINR(entry.credit) : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                              {formatINR(entry.runningBalance)}
                            </td>
                            {isAdmin && (
                              <td className="no-print py-2.5 px-4 text-right">
                                {matchedReceipt ? (
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setActiveReceipt(matchedReceipt)}
                                      className="text-blue-700 hover:underline font-medium"
                                    >
                                      Print
                                    </button>
                                    {canDeleteFee && (
                                      <button
                                        type="button"
                                        onClick={() => setDeleteReceiptTarget(matchedReceipt)}
                                        className="text-red-600 hover:underline font-medium"
                                      >
                                        Delete
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Parent Online Payment Modal */}
          {parentPayModalOpen && activeLedgerSummary && (
            <ParentOnlinePaymentModal
              student={activeLedgerSummary.student}
              pendingAmount={activeLedgerSummary.pendingAmount}
              schoolName={settings?.schoolName || 'School ERP'}
              schoolId={user.schoolId}
              upiId={settings?.upiId || ''}
              phonepeMerchantName={settings?.phonepeMerchantName}
              paymentGateways={settings?.paymentGateways}
              token={token}
              onPaymentSuccess={(nextState) => onStateUpdate(nextState)}
              onClose={() => setParentPayModalOpen(false)}
            />
          )}
        </div>
      )}

      {/* TAB 3: INTERACTIVE FEE RECEIPT DESK */}
      {tab === 'collect' && canCollectFee && (
        <div className="space-y-4">
          {/* Fee Deposit Details Modal (Paid Fee Details of Session) */}
          {showDepositDetailsModal && collectStudentSummary && (
            <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
              <div className="bg-white rounded-lg border border-slate-200 max-w-2xl w-full shadow-xl overflow-hidden my-6">
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
                  <div className="font-display text-sm font-bold text-slate-900">
                    Fee Deposit Details — Session {settings?.session || '2026–2027'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowDepositDetailsModal(false)}
                    className="p-1 rounded text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center gap-4 bg-amber-50/60 border border-amber-200 rounded-lg p-3.5">
                    <img
                      src={collectStudentSummary.student.photoUrl}
                      alt={collectStudentSummary.student.name}
                      className="w-16 h-20 rounded border border-slate-300 object-cover shrink-0 bg-white"
                      referrerPolicy="no-referrer"
                    />
                    <div className="flex-1 min-w-[200px] text-xs space-y-1">
                      <div className="font-display text-sm font-bold text-slate-900">
                        {collectStudentSummary.student.name}
                      </div>
                      <div className="text-slate-600">
                        Adm No: <strong className="font-mono text-slate-900">{collectStudentSummary.student.admissionNo}</strong> ·{' '}
                        {collectStudentSummary.student.className} ({collectStudentSummary.student.section})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-slate-600 pt-1">
                        <div>Father: <strong className="text-slate-800">{collectStudentSummary.student.fatherName}</strong></div>
                        <div>Mother: <strong className="text-slate-800">{collectStudentSummary.student.motherName || '—'}</strong></div>
                      </div>
                    </div>
                    <div className="text-right text-xs">
                      <div className="text-[11px] text-slate-500">Total Deposited</div>
                      <div className="font-mono text-base font-bold text-emerald-700">
                        {formatINR(collectStudentSummary.totalReceived)}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Due: <span className="font-mono font-semibold text-red-600">{formatINR(collectStudentSummary.pendingAmount)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-2 px-3">No</th>
                          <th className="py-2 px-3">Date</th>
                          <th className="py-2 px-3">Months</th>
                          <th className="py-2 px-3 text-right">Net Fee</th>
                          <th className="py-2 px-3 text-right">Fee Received</th>
                          <th className="py-2 px-3 text-right">Balance</th>
                          <th className="py-2 px-3 text-right">Print / Send</th>
                        </tr>
                      </thead>
                      <tbody>
                        {studentDepositReceipts.map((rec) => {
                          const netFee = Math.max(
                            0,
                            (rec.totalFeeSnapshot ?? rec.amountPaid) - (rec.discountSnapshot ?? 0)
                          );
                          const recBal = rec.balanceSnapshot ?? Math.max(0, netFee - rec.amountPaid);
                          const recSmsMsg = buildFeeReceiptNotificationMessage({
                            receipt: rec,
                            summary: collectStudentSummary,
                            settings,
                          });
                          const waHref = buildWhatsAppUrl(collectStudentSummary.student.mobile, recSmsMsg);
                          const smsHref = buildSmsUrl(collectStudentSummary.student.mobile, recSmsMsg);

                          return (
                            <tr key={rec.id} className="border-b border-slate-100 hover:bg-slate-50">
                              <td className="py-2 px-3 font-mono font-semibold text-slate-900">{rec.receiptNo}</td>
                              <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">{formatDateIN(rec.paymentDate)}</td>
                              <td className="py-2 px-3 text-slate-800">{rec.month}</td>
                              <td className="py-2 px-3 text-right font-mono">{formatINR(netFee)}</td>
                              <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700">
                                {formatINR(rec.amountPaid)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono text-slate-700">
                                {formatINR(recBal)}
                              </td>
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  {(waHref || smsHref) && (
                                    <button
                                      type="button"
                                      title="Send Receipt Confirmation via WhatsApp / SMS"
                                      onClick={() => {
                                        if (autoNotifyChannel === 'sms' && smsHref) {
                                          triggerExternalUri(smsHref, false);
                                        } else if (waHref) {
                                          triggerExternalUri(waHref, true);
                                        } else if (smsHref) {
                                          triggerExternalUri(smsHref, false);
                                        }
                                      }}
                                      className="px-2 py-0.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold"
                                    >
                                      S
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    title="Print Official A4 Receipt"
                                    onClick={() => {
                                      setShowDepositDetailsModal(false);
                                      setReceiptPrintSize('official');
                                      setActiveReceipt(rec);
                                    }}
                                    className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                                  >
                                    1
                                  </button>
                                  <button
                                    type="button"
                                    title="Print Compact 80mm Slip"
                                    onClick={() => {
                                      setShowDepositDetailsModal(false);
                                      setReceiptPrintSize('receipt');
                                      setActiveReceipt(rec);
                                    }}
                                    className="px-2 py-0.5 rounded bg-green-700 hover:bg-green-800 text-white text-[11px] font-bold"
                                  >
                                    2
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {studentDepositReceipts.length === 0 && (
                          <tr>
                            <td colSpan={7} className="py-6 text-center text-slate-500">
                              No fee receipts deposited yet for this session.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleCollectFee} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            {/* Top Fee Receipt Desk Header */}
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                {collectStudentSummary && (
                  <img
                    src={collectStudentSummary.student.photoUrl}
                    alt={collectStudentSummary.student.name}
                    className="w-9 h-9 rounded-full border border-slate-300 object-cover bg-white shrink-0"
                    referrerPolicy="no-referrer"
                  />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                      Fee Receipt for{' '}
                      <span className="text-blue-800">
                        {collectStudentSummary?.student.name || 'Select Student'}
                      </span>
                    </h3>
                    {collectStudentSummary && (
                      <button
                        type="button"
                        onClick={() => setShowDepositDetailsModal(true)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-800 hover:bg-rose-900 text-white text-[11px] font-semibold transition-colors"
                      >
                        <History className="w-3 h-3" />
                        <span>
                          Paid Fee Details of {settings?.session || '2026–2027'} ({studentDepositReceipts.length})
                        </span>
                      </button>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium">
                    Session: {settings?.session || '2026–2027'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 relative">
                <select
                  required
                  value={collectForm.studentId}
                  onChange={(e) => {
                    setTickAdvance(false);
                    setTickPrevDue(false);
                    setSelectedMonths([]);
                    setExcludedItemLabels([]);
                    setShowSameContactList(false);
                    setCollectForm({
                      ...collectForm,
                      studentId: e.target.value,
                      amountPaid: '',
                      additionalFee: '0',
                    });
                  }}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white max-w-[280px] font-medium"
                >
                  {feeSummaries.map((s) => (
                    <option key={s.student.id} value={s.student.id}>
                      {s.student.admissionNo} — {s.student.name} ({s.student.className}) · Due: {formatINR(s.pendingAmount)}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowSameContactList((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-semibold transition-colors ${
                    sameContactSiblings.length > 0
                      ? 'bg-sky-50 border-sky-300 text-sky-900 hover:bg-sky-100'
                      : 'bg-slate-100 border-slate-300 text-slate-500'
                  }`}
                  title="View siblings / students sharing this mobile number"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>From Same Contact ({sameContactSiblings.length})</span>
                </button>

                {collectStudentSummary && canCollectFee && (
                  <button
                    type="button"
                    disabled={sendingPayLink}
                    onClick={() =>
                      handleSendStudentPaymentLink(
                        collectStudentSummary.student.id,
                        Number(collectForm.amountPaid) || collectStudentSummary.pendingAmount || 1000
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                    title="Generate online payment link and send via WhatsApp (auto-marks PAID in ERP)"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{sendingPayLink ? 'Sending Link...' : 'Send Pay Link (WhatsApp)'}</span>
                  </button>
                )}

                {showSameContactList && (
                  <div className="absolute right-0 top-10 z-30 bg-white border border-slate-200 rounded-lg shadow-lg p-2.5 w-72 space-y-1.5 text-xs">
                    <div className="font-semibold text-slate-800 border-b border-slate-100 pb-1">
                      Students with Contact {collectStudentSummary?.student.mobile || '—'}
                    </div>
                    {sameContactSiblings.length === 0 ? (
                      <div className="text-slate-500 py-1">No other siblings share this contact number.</div>
                    ) : (
                      sameContactSiblings.map((sib) => (
                        <button
                          key={sib.student.id}
                          type="button"
                          onClick={() => {
                            setShowSameContactList(false);
                            setTickAdvance(false);
                            setTickPrevDue(false);
                            setSelectedMonths([]);
                            setExcludedItemLabels([]);
                            setCollectForm((prev) => ({
                              ...prev,
                              studentId: sib.student.id,
                              amountPaid: '',
                              additionalFee: '0',
                            }));
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded hover:bg-blue-50 flex items-center justify-between"
                        >
                          <span>
                            <strong className="text-slate-900">{sib.student.name}</strong>{' '}
                            <span className="text-slate-500">({sib.student.className})</span>
                          </span>
                          <span className="font-mono text-rose-600">{formatINR(sib.pendingAmount)}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="p-5 space-y-4">
              {/* Student Profile Details Grid */}
              {collectStudentSummary && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-0.5">Date</label>
                    <input
                      type="date"
                      required
                      value={collectForm.paymentDate}
                      onChange={(e) => setCollectForm({ ...collectForm, paymentDate: e.target.value })}
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500 uppercase">Class (Sec.)</div>
                    <div className="font-bold text-rose-700 mt-1">
                      {collectStudentSummary.student.className} ({collectStudentSummary.student.section})
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500 uppercase">Adm. No / Roll</div>
                    <div className="font-mono font-semibold text-slate-900 mt-1">
                      #{collectStudentSummary.student.admissionNo} · Roll {collectStudentSummary.student.rollNo}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500 uppercase">Father Name</div>
                    <div className="font-medium text-slate-900 mt-1 truncate">
                      {collectStudentSummary.student.fatherName}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500 uppercase">Mother Name</div>
                    <div className="font-medium text-slate-900 mt-1 truncate">
                      {collectStudentSummary.student.motherName || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500 uppercase">Previous Balance</div>
                    <div className="font-mono font-bold text-slate-900 mt-1">
                      {formatINR(collectMonthsBreakdown?.previousDueRemaining || 0)}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-3 lg:col-span-4">
                    <span className="text-[10px] font-semibold text-slate-500 uppercase mr-2">Address:</span>
                    <span className="text-slate-700">{collectStudentSummary.student.address}</span>
                  </div>
                  <div className="col-span-2 sm:col-span-3 lg:col-span-2">
                    <span className="text-[10px] font-semibold text-slate-500 uppercase mr-2">Receipt No (Opt.):</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={collectForm.receiptNo}
                      onChange={(e) =>
                        setCollectForm({ ...collectForm, receiptNo: e.target.value.replace(/\D/g, '') })
                      }
                      placeholder={`Auto (${nextAutoReceiptNo})`}
                      className="w-28 px-2 py-0.5 text-xs border border-slate-300 rounded bg-white font-mono"
                    />
                  </div>
                </div>
              )}

              {/* Tickable Unpaid Months Strip */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Month Selection (Paid Months Hidden):
                  </label>
                  <div className="flex items-center gap-3">
                    {collectMonthsBreakdown && collectMonthsBreakdown.unpaidMonths.length > 0 && (
                      <button
                        type="button"
                        onClick={selectAllBilledUnpaid}
                        className="text-[11px] font-semibold text-blue-700 hover:underline whitespace-nowrap"
                      >
                        Select All Unpaid
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={clearMonthSelection}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800 whitespace-nowrap"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {collectMonthsBreakdown && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {collectMonthsBreakdown.previousDueRemaining > 0 && (
                        <label
                          className={`flex items-start gap-2 px-2.5 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                            tickPrevDue
                              ? 'bg-blue-700 border-blue-700 text-white'
                              : 'bg-red-50 border-red-200 text-red-800 hover:border-red-400'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={tickPrevDue}
                            onChange={togglePrevDue}
                            className="mt-0.5 w-3.5 h-3.5 rounded accent-white cursor-pointer"
                          />
                          <div>
                            <div>Prev Due</div>
                            <div className={`text-[10px] font-mono tabular-nums ${tickPrevDue ? 'text-blue-100' : 'text-red-700'}`}>
                              {formatINR(collectMonthsBreakdown.previousDueRemaining)}
                            </div>
                          </div>
                        </label>
                      )}

                      {collectMonthsBreakdown.unpaidMonths.map((m) => {
                        const active = !tickAdvance && selectedMonths.includes(m.month);
                        return (
                          <label
                            key={m.month}
                            className={`flex items-start gap-2 px-2.5 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                              active
                                ? 'bg-blue-700 border-blue-700 text-white'
                                : m.isPartial
                                ? 'bg-amber-50 border-amber-300 text-amber-900 hover:border-amber-500'
                                : m.isBilled
                                ? 'bg-white border-slate-300 text-slate-900 hover:border-blue-500'
                                : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-blue-400'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={active}
                              onChange={() => toggleCollectMonth(m.month)}
                              className="mt-0.5 w-3.5 h-3.5 rounded accent-blue-600 cursor-pointer"
                            />
                            <div>
                              <div className="whitespace-nowrap">{m.shortLabel}</div>
                              <div
                                className={`text-[10px] font-mono tabular-nums ${
                                  active ? 'text-blue-100' : 'text-slate-500'
                                }`}
                              >
                                {formatINR(m.balance)}
                                {m.isPartial ? ' bal' : !m.isBilled ? ' adv' : ''}
                              </div>
                            </div>
                          </label>
                        );
                      })}

                      <label
                        className={`flex items-start gap-2 px-2.5 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                          tickAdvance
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-blue-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={tickAdvance}
                          onChange={toggleAdvance}
                          className="mt-0.5 w-3.5 h-3.5 rounded accent-blue-600 cursor-pointer"
                        />
                        <div>
                          <div>Advance</div>
                          <div className={`text-[10px] ${tickAdvance ? 'text-blue-100' : 'text-slate-500'}`}>
                            Custom
                          </div>
                        </div>
                      </label>
                    </div>

                    {collectMonthsBreakdown.paidMonths.length > 0 && (
                      <div className="text-[11px] text-emerald-700">
                        {collectMonthsBreakdown.paidMonths.length} paid month(s) hidden ({collectMonthsBreakdown.paidMonths[0].shortLabel} – {collectMonthsBreakdown.paidMonths[collectMonthsBreakdown.paidMonths.length - 1].shortLabel} cleared).
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Itemized Fee Matrix Table (ITEM x Selected Months + Total) */}
              {!tickAdvance && (collectMatrix.selectedRows.length > 0 || collectMatrix.prevDueAmount > 0) && (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                        <th className="py-2 px-3 font-bold">ITEM</th>
                        {collectMatrix.selectedRows.map((m) => (
                          <th key={m.month} className="py-2 px-3 text-right font-semibold whitespace-nowrap">
                            {m.shortMonthOnly}
                          </th>
                        ))}
                        <th className="py-2 px-3 text-right font-bold text-blue-800">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {collectMatrix.prevDueAmount > 0 && (
                        <tr className="border-b border-slate-100 bg-red-50/40">
                          <td className="py-2 px-3 font-medium text-red-900">Old Balance (Previous Due)</td>
                          {collectMatrix.selectedRows.map((m) => (
                            <td key={m.month} className="py-2 px-3 text-right font-mono text-slate-400">
                              —
                            </td>
                          ))}
                          <td className="py-2 px-3 text-right font-mono font-semibold text-red-800">
                            {formatINR(collectMatrix.prevDueAmount)}
                          </td>
                        </tr>
                      )}
                      {collectMatrix.selectedRows.length > 0 && (
                        <tr className="border-b border-slate-100">
                          <td className="py-2 px-3 font-medium text-slate-900">Monthly Fee</td>
                          {collectMatrix.selectedRows.map((m) => (
                            <td key={m.month} className="py-2 px-3 text-right font-mono text-slate-700">
                              {m.tuitionAmount}
                            </td>
                          ))}
                          <td className="py-2 px-3 text-right font-mono font-semibold text-blue-800">
                            {formatINR(collectMatrix.monthlyTuitionTotal)}
                          </td>
                        </tr>
                      )}
                      {collectMatrix.optionalLabels.map((lbl) => {
                        const included = !excludedItemLabels.includes(lbl);
                        const rowSum = collectMatrix.optionalTotalsByLabel.get(lbl) || 0;
                        return (
                          <tr key={lbl} className="border-b border-slate-100">
                            <td className="py-2 px-3 font-medium text-slate-900">
                              <label className="inline-flex items-center gap-2 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={included}
                                  onChange={() => toggleOptionalHead(lbl)}
                                  className="rounded border-slate-300"
                                />
                                <span className={!included ? 'line-through text-slate-400' : ''}>{lbl}</span>
                              </label>
                            </td>
                            {collectMatrix.selectedRows.map((m) => {
                              const found = m.optionalItems.find((o) => o.label === lbl);
                              return (
                                <td
                                  key={m.month}
                                  className={`py-2 px-3 text-right font-mono ${
                                    included ? 'text-slate-700' : 'text-slate-300 line-through'
                                  }`}
                                >
                                  {found ? found.amount : 0}
                                </td>
                              );
                            })}
                            <td
                              className={`py-2 px-3 text-right font-mono font-semibold ${
                                included ? 'text-blue-800' : 'text-slate-400 line-through'
                              }`}
                            >
                              {formatINR(included ? rowSum : 0)}
                            </td>
                          </tr>
                        );
                      })}
                      {collectMatrix.alreadyPaidPartialTotal > 0 && (
                        <tr className="border-b border-slate-100 bg-emerald-50/50">
                          <td className="py-2 px-3 font-medium text-emerald-800">Already Paid (Partial Credit)</td>
                          {collectMatrix.selectedRows.map((m) => (
                            <td key={m.month} className="py-2 px-3 text-right font-mono text-emerald-700">
                              {m.paidAmount > 0 ? `-${m.paidAmount}` : '0'}
                            </td>
                          ))}
                          <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-800">
                            -{formatINR(collectMatrix.alreadyPaidPartialTotal)}
                          </td>
                        </tr>
                      )}
                      <tr className="bg-slate-100 font-bold text-slate-900">
                        <td className="py-2 px-3 text-blue-800">Total</td>
                        {collectMatrix.selectedRows.map((m) => {
                          const monthOpt = m.optionalItems
                            .filter((o) => !excludedItemLabels.includes(o.label))
                            .reduce((s, o) => s + o.amount, 0);
                          const colSum = Math.max(0, m.tuitionAmount + monthOpt - m.paidAmount);
                          return (
                            <td key={m.month} className="py-2 px-3 text-right font-mono text-blue-800">
                              {colSum}
                            </td>
                          );
                        })}
                        <td className="py-2 px-3 text-right font-mono text-sm bg-slate-600 text-white">
                          {collectMatrix.totalFeeBeforeDiscount}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {/* Summary Strip (Total Fee | Additional Fee | Monthly Concession | Net Fee | Amount Received | New Balance) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="border border-slate-200 rounded-md overflow-hidden bg-slate-50">
                  <div className="px-2.5 py-1 bg-slate-200/70 text-[11px] font-semibold text-slate-700 text-center">
                    Total Fee
                  </div>
                  <div className="p-2 text-center font-mono text-sm font-bold text-slate-900">
                    {formatINR(collectMatrix.totalFeeBeforeDiscount)}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-md overflow-hidden bg-white">
                  <div className="px-2.5 py-1 bg-slate-200/70 text-[11px] font-semibold text-slate-700 text-center">
                    Additional Fee (₹)
                  </div>
                  <div className="p-1.5">
                    <input
                      type="number"
                      min={0}
                      value={collectForm.additionalFee}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCollectForm((prev) => ({ ...prev, additionalFee: val }));
                        recomputeAmount(selectedMonths, tickPrevDue, collectMonthsBreakdown, excludedItemLabels, val);
                      }}
                      className="w-full px-2 py-1 text-center font-mono text-xs border border-slate-300 rounded bg-white"
                    />
                  </div>
                </div>

                <div className="border border-amber-200 rounded-md overflow-hidden bg-amber-50/40">
                  <div className="px-2.5 py-1 bg-amber-100/80 text-[11px] font-semibold text-amber-900 text-center">
                    Monthly Concession
                  </div>
                  <div className="p-2 text-center font-mono text-sm font-bold text-amber-800">
                    {collectMatrix.monthlyConcessionTotal > 0
                      ? `-${formatINR(collectMatrix.monthlyConcessionTotal)}`
                      : '₹0'}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-md overflow-hidden bg-slate-50">
                  <div className="px-2.5 py-1 bg-slate-200/70 text-[11px] font-semibold text-slate-700 text-center">
                    Net Fee
                  </div>
                  <div className="p-2 text-center font-mono text-sm font-bold text-slate-900">
                    {formatINR(collectMatrix.netFee)}
                  </div>
                </div>

                <div className="border-2 border-emerald-600 rounded-md overflow-hidden bg-emerald-50/30">
                  <div className="px-2.5 py-1 bg-emerald-700 text-[11px] font-semibold text-white text-center">
                    Amount Received *
                  </div>
                  <div className="p-1.5">
                    <input
                      type="number"
                      required
                      min={1}
                      value={collectForm.amountPaid}
                      onChange={(e) => setCollectForm({ ...collectForm, amountPaid: e.target.value })}
                      placeholder="Amount"
                      className="w-full px-2 py-1 text-center font-mono text-sm font-bold text-emerald-900 border border-emerald-400 rounded bg-white"
                    />
                  </div>
                </div>

                <div className="border-2 border-red-600 rounded-md overflow-hidden bg-red-50/30">
                  <div className="px-2.5 py-1 bg-red-600 text-[11px] font-semibold text-white text-center">
                    New Balance
                  </div>
                  <div className="p-2 text-center font-mono text-sm font-bold text-red-700">
                    {formatINR(Math.max(0, collectMatrix.netFee - Number(collectForm.amountPaid || 0)))}
                  </div>
                </div>
              </div>

              {/* Payment Mode, Bank/Cheque Metadata, Received By & Remarks */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Payment Mode *</label>
                  <select
                    value={collectForm.paymentMode}
                    onChange={(e) =>
                      setCollectForm({
                        ...collectForm,
                        paymentMode: e.target.value as 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'DD',
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white font-medium"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="DD">DD</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Bank Name</label>
                  <input
                    type="text"
                    placeholder="Optional"
                    value={collectForm.bankName}
                    onChange={(e) => setCollectForm({ ...collectForm, bankName: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Cheque / DD / Ref No.</label>
                  <input
                    type="text"
                    placeholder="Optional"
                    value={collectForm.chequeNo}
                    onChange={(e) => setCollectForm({ ...collectForm, chequeNo: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Cheque Date</label>
                  <input
                    type="date"
                    value={collectForm.chequeDate}
                    onChange={(e) => setCollectForm({ ...collectForm, chequeDate: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Received By *</label>
                  <input
                    type="text"
                    required
                    value={collectForm.receivedBy}
                    onChange={(e) => setCollectForm({ ...collectForm, receivedBy: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Remark</label>
                  <input
                    type="text"
                    placeholder="Optional note"
                    value={collectForm.remarks}
                    onChange={(e) => setCollectForm({ ...collectForm, remarks: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                </div>
              </div>

              {/* Auto-Send WhatsApp / SMS + Make Fee Receipt Row */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
                <div className="lg:col-span-8 bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-800">
                      Auto-Send Payment Receipt
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAutoNotifyChange('whatsapp')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-semibold transition-colors ${
                          autoNotifyChannel === 'whatsapp'
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp Fee</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAutoNotifyChange('sms')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-semibold transition-colors ${
                          autoNotifyChannel === 'sms'
                            ? 'bg-blue-700 border-blue-700 text-white'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>Mobile SMS</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAutoNotifyChange('none')}
                        className={`px-2.5 py-1 rounded border text-xs font-medium transition-colors ${
                          autoNotifyChannel === 'none'
                            ? 'bg-slate-800 border-slate-800 text-white'
                            : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        Manual Only
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[11px] font-medium text-slate-600">
                          Saved SMS / WhatsApp Sender No.
                        </label>
                        {senderSavedNote && (
                          <span className="text-[10px] font-semibold text-emerald-700">
                            {senderSavedNote}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="tel"
                          value={senderMobileInput}
                          onChange={(e) => setSenderMobileInput(e.target.value)}
                          placeholder="School sender mobile no."
                          className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                        />
                        <button
                          type="button"
                          disabled={savingSender}
                          onClick={handleSaveSenderNumber}
                          className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-semibold whitespace-nowrap disabled:opacity-60"
                        >
                          {savingSender ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Parent Mobile No. (Recipient)
                      </label>
                      <input
                        type="tel"
                        value={notifyMobile}
                        onChange={(e) => setNotifyMobile(e.target.value)}
                        placeholder="Enter 10-digit parent mobile number"
                        className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-4 flex flex-col justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full h-full min-h-[54px] py-3 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm disabled:opacity-60 transition-colors"
                  >
                    {saving ? 'Issuing Receipt...' : 'Make Fee Receipt'}
                  </button>
                </div>
              </div>

              {/* Live School UPI Payment QR Code Banner */}
              <div className="border border-slate-200 rounded-lg overflow-hidden grid grid-cols-1 sm:grid-cols-12">
                <div className="sm:col-span-9 bg-red-600 text-white p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[11px] uppercase tracking-wider text-red-100 font-semibold">
                      Scan &amp; Pay via UPI
                    </div>
                    <div className="font-mono text-sm sm:text-base font-bold">
                      {settings?.upiId
                        ? `Pay to UPI ID ${settings.upiId}`
                        : 'Set School UPI ID to generate payment QR Code'}
                    </div>
                    {collectForm.amountPaid && Number(collectForm.amountPaid) > 0 && settings?.upiId && (
                      <div className="text-xs text-red-100 font-mono">
                        Amount Encoded: {formatINR(Number(collectForm.amountPaid))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {editingUpiId || !settings?.upiId ? (
                      <>
                        <input
                          type="text"
                          value={upiIdInput}
                          onChange={(e) => setUpiIdInput(e.target.value)}
                          placeholder="e.g. 9864078312@ybl"
                          className="px-2.5 py-1.5 text-xs font-mono text-slate-900 bg-white rounded border border-red-200 w-44"
                        />
                        <button
                          type="button"
                          disabled={savingUpiId}
                          onClick={handleSaveUpiId}
                          className="px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-60"
                        >
                          {savingUpiId ? 'Saving...' : 'Save UPI ID'}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingUpiId(true)}
                        className="px-3 py-1 rounded bg-white/15 hover:bg-white/25 text-white text-xs font-medium"
                      >
                        Change UPI ID
                      </button>
                    )}
                    {upiSavedNote && (
                      <span className="text-[11px] font-semibold bg-emerald-600 text-white px-2 py-0.5 rounded">
                        {upiSavedNote}
                      </span>
                    )}
                  </div>
                </div>
                <div className="sm:col-span-3 bg-slate-50 flex items-center justify-center p-3">
                  {upiQrDataUrl ? (
                    <img
                      src={upiQrDataUrl}
                      alt="School UPI QR Code"
                      className="w-24 h-24 rounded border border-slate-300 bg-white p-1"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-slate-400 text-[11px] text-center py-2">
                      <QrCode className="w-8 h-8 mb-1 text-slate-300" />
                      <span>QR Preview</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: CLASS-WISE FEE STRUCTURE & BULK MONTHLY DEMANDS */}
      {tab === 'structure' && isAdmin && (
        <div className="space-y-5">
          <form onSubmit={handleGenerateDemands} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Generate Monthly Fee Demand (April 2026 – March 2027)
              </h3>
              <p className="text-xs text-slate-500">
                Automatically creates monthly fee demands for active students and prevents duplicate month billing.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Academic Month</label>
                <select
                  value={genMonth}
                  onChange={(e) => setGenMonth(e.target.value as AcademicMonth)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {ACADEMIC_MONTHS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Class</label>
                <select
                  value={genClass}
                  onChange={(e) => setGenClass(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="All">All Classes ({classNames.length})</option>
                  {classNames.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={genExamFee}
                  onChange={(e) => setGenExamFee(e.target.checked)}
                />
                <span>Include Exam Fee</span>
              </label>
              <button
                type="submit"
                disabled={saving}
                className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Generate Demands</span>
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Class-wise Fee Structure ({classNames.length} Classes)
              </h3>
              {onOpenSetup && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenSetup('fee-heads')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    + Fee Head
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSetup('frequencies')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    + Frequency
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSetup('fee-items')}
                    className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                  >
                    Manage Fee Items
                  </button>
                </div>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">Class</th>
                    <th className="py-2.5 px-4 text-right">Monthly Tuition (₹)</th>
                    <th className="py-2.5 px-4 text-right">Admission Fee (₹)</th>
                    <th className="py-2.5 px-4 text-right">Exam Fee (₹)</th>
                    <th className="py-2.5 px-4 text-right">Computer / Lab (₹)</th>
                    <th className="py-2.5 px-4 text-right">Other (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {feeStructure.map((row) => (
                    <tr key={row.id} className="border-b border-slate-100">
                      <td className="py-2 px-4 font-semibold text-slate-900">{row.className}</td>
                      {(['tuitionFee', 'admissionFee', 'examFee', 'computerLibraryFee', 'otherCharges'] as const).map(
                        (field) => (
                          <td key={field} className="py-2 px-4 text-right">
                            <input
                              key={`${row.id}-${field}-${row[field]}`}
                              type="number"
                              defaultValue={row[field]}
                              onBlur={(e) => {
                                const val = Number(e.target.value);
                                if (val !== row[field]) handleUpdateFeeStructure(row.id, field, val);
                              }}
                              className="w-24 text-right px-2 py-1 border border-slate-200 rounded font-mono text-xs"
                            />
                          </td>
                        )
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: DISCOUNTS & CONCESSIONS */}
      {tab === 'discounts' && canCollectFee && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleAddDiscount} className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">Grant Monthly Fee Concession</h3>
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-2">
                Discounts apply strictly to <strong>Monthly Tuition Fees</strong> only (never Old Balance, Exam, Admission, or Other charges).
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
              <select
                value={discForm.studentId}
                onChange={(e) => setDiscForm({ ...discForm, studentId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {feeSummaries.map((s) => (
                  <option key={s.student.id} value={s.student.id}>
                    {s.student.name} ({s.student.className})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Applicable Month (Monthly Fee)</label>
              <select
                value={discForm.month}
                onChange={(e) => setDiscForm({ ...discForm, month: e.target.value as AcademicMonth | 'All Months' })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {ACADEMIC_MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {m} (Monthly Fee)
                  </option>
                ))}
                <option value="All Months">All Months (Monthly Tuition Only)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Concession Type / Reason</label>
              <input
                type="text"
                required
                value={discForm.concessionType}
                onChange={(e) => setDiscForm({ ...discForm, concessionType: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Fee Discount Amount (₹)</label>
              <input
                type="number"
                required
                min={1}
                value={discForm.amount}
                onChange={(e) => setDiscForm({ ...discForm, amount: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
              {(() => {
                const st = feeSummaries.find((x) => x.student.id === discForm.studentId)?.student;
                if (!st) return null;
                const fs = feeStructure.find((f) => f.className === st.className);
                const monthlyFee =
                  st.customMonthlyFee !== null && st.customMonthlyFee !== undefined
                    ? st.customMonthlyFee
                    : fs?.tuitionFee || 0;
                return (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Student monthly tuition fee: <strong className="font-mono text-slate-700">{formatINR(monthlyFee)}</strong>/month
                  </p>
                );
              })()}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              Approve & Apply Month Fee Discount
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900">Discounted Student List & Concessions</span>
              <span className="text-[11px] text-slate-500">Applied strictly to Monthly Fees</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">Student</th>
                    <th className="py-2.5 px-4">Month Fee</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4">Approved By</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    {canDeleteFee && <th className="py-2.5 px-4 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {discounts.map((d) => (
                    <tr key={d.id} className="border-b border-slate-100">
                      <td className="py-2.5 px-4 font-medium">
                        {d.studentName} <span className="text-slate-400">({d.className})</span>
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-700">
                        {d.month === 'Annual' || d.month === 'All Months' ? 'All Monthly Fees' : d.month}
                      </td>
                      <td className="py-2.5 px-4">{d.concessionType}</td>
                      <td className="py-2.5 px-4 text-slate-600">{d.approvedBy}</td>
                      <td className="py-2.5 px-4">{d.status}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-blue-700">
                        {formatINR(d.amount)}
                      </td>
                      {canDeleteFee && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleDeleteDiscount(d.id)}
                            className="inline-flex items-center gap-1 text-red-600 hover:underline font-medium"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                  {discounts.length === 0 && (
                    <tr>
                      <td colSpan={canDeleteFee ? 7 : 6} className="py-8 text-center text-slate-400">
                        No fee discounts recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: DELETE FEE RECEIPT (BY FEE NO OR ADMISSION NO) */}
      {tab === 'delete-receipt' && canDeleteFee && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Delete Fee Receipt (by Fee / Receipt No or Admission No)
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Search any issued receipt using the <strong>Fee Receipt No</strong> or the student&rsquo;s <strong>Admission No</strong> to inspect and permanently delete it. Deleting a receipt automatically restores the unpaid balance to the student&rsquo;s ledger.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllForDelete((v) => !v)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                {showAllForDelete ? 'Hide Full List' : `Show All Receipts (${collections.length})`}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'both', label: 'Fee No or Admission No' },
                  { id: 'receipt', label: 'By Fee / Receipt No' },
                  { id: 'admission', label: 'By Admission No' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDeleteLookupMode(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    deleteLookupMode === m.id
                      ? 'bg-blue-700 border-blue-700 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={deleteLookupQuery}
                onChange={(e) => setDeleteLookupQuery(e.target.value)}
                placeholder={
                  deleteLookupMode === 'receipt'
                    ? 'Enter Fee Receipt No (e.g. 1001)...'
                    : deleteLookupMode === 'admission'
                    ? 'Enter Student Admission No (e.g. 1, 2, 105)...'
                    : 'Enter Fee Receipt No (e.g. 1001) or Admission No (e.g. 1)...'
                }
                className="flex-1 min-w-[240px] px-3.5 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {deleteLookupQuery && (
                <button
                  type="button"
                  onClick={() => setDeleteLookupQuery('')}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Clear
                </button>
              )}
            </div>

            {matchedStudentByAdm && (
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="font-bold text-slate-900">{matchedStudentByAdm.student.name}</span>{' '}
                  <span className="text-slate-500 font-mono">(Adm #{matchedStudentByAdm.student.admissionNo})</span>{' '}
                  <span className="text-slate-600">· {matchedStudentByAdm.student.className} Sec {matchedStudentByAdm.student.section}</span>
                </div>
                <div className="flex items-center gap-4 font-mono">
                  <span className="text-emerald-700 font-semibold">Paid: {formatINR(matchedStudentByAdm.totalReceived)}</span>
                  <span className="text-red-600 font-semibold">Pending: {formatINR(matchedStudentByAdm.pendingAmount)}</span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900">
                Matching Fee Receipts ({deleteLookupReceipts.length})
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">Fee / Receipt No</th>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Adm No</th>
                    <th className="py-2.5 px-4">Student Name</th>
                    <th className="py-2.5 px-4">Month / Particulars</th>
                    <th className="py-2.5 px-4">Mode</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {deleteLookupReceipts.map((c) => (
                    <tr key={c.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono font-bold text-blue-700">{c.receiptNo}</td>
                      <td className="py-2.5 px-4 font-mono whitespace-nowrap">{formatDateIN(c.paymentDate)}</td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-800">{c.admissionNo}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900">{c.studentName}</div>
                        <div className="text-[11px] text-slate-500">{c.className}</div>
                      </td>
                      <td className="py-2.5 px-4">{c.month}</td>
                      <td className="py-2.5 px-4 text-slate-600">{c.paymentMode}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                        {formatINR(c.amountPaid)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setActiveReceipt(c)}
                            className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            disabled={deletingReceipt}
                            onClick={() => setDeleteReceiptTarget(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-50 border border-red-200 text-red-700 font-semibold hover:bg-red-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete Receipt</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {deleteLookupReceipts.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">
                        {deleteLookupQuery.trim()
                          ? 'No fee receipts found matching that Fee Receipt No or Admission No.'
                          : 'Enter a Fee Receipt No or Student Admission No above (or click "Show All Receipts") to select a receipt for deletion.'}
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
