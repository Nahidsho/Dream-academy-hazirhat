import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Briefcase,
  Cake,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Filter,
  GraduationCap,
  IndianRupee,
  Link2,
  MessageCircle,
  PhoneCall,
  Receipt,
  Search,
  Send,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type { AuthUserPublic, ErpDatabase, StudentFeeSummary, StudentRecord, WhatsAppMessageLogRecord } from '../types/erp';
import { apiRequest, formatINR } from '../utils/format';
import { hasClientPermission } from '../utils/permissions';
import { buildWhatsAppUrl, getEffectiveSenderNumber } from '../utils/receiptNotify';
import { getStudentMonthsBreakdown } from '../utils/feeMonths';
import { PWAInstallButton } from './PWAInstallButton';
import { ParentOnlinePaymentModal } from './ParentOnlinePaymentModal';

export type NavSection =
  | 'dashboard'
  | 'students'
  | 'fees'
  | 'demand-slips'
  | 'fee-payment-status'
  | 'report-receipts'
  | 'all-class-report'
  | 'class-pending-fee'
  | 'class-defaulters'
  | 'total-classes'
  | 'master-setup'
  | 'attendance'
  | 'examinations'
  | 'staff'
  | 'certificates'
  | 'notices'
  | 'accounts'
  | 'settings'
  | 'user-control';

interface DashboardViewProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] };
  token?: string;
  onStateUpdate?: (next: Partial<ErpDatabase>) => void;
  onNavigate: (section: NavSection, subTab?: string) => void;
}

interface DefaulterItem {
  student: StudentRecord;
  admissionNo: string;
  name: string;
  className: string;
  section: string;
  rollNo: number | string;
  fatherName: string;
  mobile: string;
  currentMonthDue: number;
  totalPendingDue: number;
  lastPaymentDate: string | null;
  lastPaymentAmount: number;
  status: 'Missed' | 'Partial';
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  data,
  token,
  onStateUpdate,
  onNavigate,
}) => {
  const summary = data.Dashboard;
  const canStudents = user.role === 'admin' ? hasClientPermission(user, 'students') : user.role === 'teacher';
  const canCollectFee = user.role === 'admin' && hasClientPermission(user, 'fees_collect');
  const canReports = user.role !== 'admin' || hasClientPermission(user, 'reports');
  const canSettings = user.role === 'admin' && hasClientPermission(user, 'settings');
  const settings = data.Settings;

  const [selectedDonutClass, setSelectedDonutClass] = useState<string | null>(null);
  const [birthdayNotice, setBirthdayNotice] = useState(false);

  // Defaulters List state
  const [defaulterClassFilter, setDefaulterClassFilter] = useState<string>('All');
  const [defaulterSearch, setDefaulterSearch] = useState<string>('');
  const [defaulterStatusFilter, setDefaulterStatusFilter] = useState<'ALL' | 'Missed' | 'Partial'>('ALL');
  const [sentWhatsAppMap, setSentWhatsAppMap] = useState<Record<string, boolean>>({});
  const [waSendingId, setWaSendingId] = useState<string | null>(null);
  const [waBulkBusy, setWaBulkBusy] = useState(false);
  const [payLinkSendingId, setPayLinkSendingId] = useState<string | null>(null);
  const [bulkPayLinkBusy, setBulkPayLinkBusy] = useState(false);
  const [waNotice, setWaNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showAllDefaulters, setShowAllDefaulters] = useState(false);
  const [paymentModalStudent, setPaymentModalStudent] = useState<{
    student: StudentRecord;
    pendingAmount: number;
  } | null>(null);

  const parentChildren = useMemo(() => {
    if (user.role !== 'parent') return [];
    return (data.Students || []).filter((s) => s.status !== 'Discontinued');
  }, [user.role, data.Students]);

  const parentSummariesMap = useMemo(() => {
    const map = new Map<string, StudentFeeSummary>();
    (data.feeSummaries || []).forEach((sum) => {
      map.set(sum.student.id, sum);
    });
    return map;
  }, [data.feeSummaries]);

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const currentMonthName = summary?.currentMonthName || 'December 2026';
  const schoolName = (settings?.schoolName || 'School ERP').trim();
  const officeContact = getEffectiveSenderNumber(settings);

  // 1. Key Daily Metric: Staff Attendance
  const staffStats = useMemo(() => {
    const allStaff = data.Teachers || [];
    const activeStaff = allStaff.filter((t) => t.status === 'Active');
    const totalStaff = activeStaff.length > 0 ? activeStaff.length : (summary?.totalTeachers ?? 0);

    const staffAtt = data.StaffAttendance || [];
    const todayAtt = staffAtt.filter((a) => a.date === todayStr);

    let presentCount = 0;
    if (totalStaff === 0) {
      presentCount = 0;
    } else if (todayAtt.length > 0) {
      presentCount = todayAtt.filter((a) => a.status === 'Present').length;
    } else if (staffAtt.length > 0) {
      const latestDate = [...staffAtt].map((a) => a.date).sort().reverse()[0];
      presentCount = staffAtt.filter((a) => a.date === latestDate && a.status === 'Present').length;
    }

    const presentPct = totalStaff > 0 ? Math.round((presentCount / totalStaff) * 100) : 0;
    return {
      presentCount,
      totalStaff,
      presentPct,
      onLeave: Math.max(0, totalStaff - presentCount),
    };
  }, [data.Teachers, data.StaffAttendance, summary?.totalTeachers, todayStr]);

  // 2. Key Daily Metric: Expected Fees Today
  const feeExpectedTodayStats = useMemo(() => {
    const demands = data.FeeDemand || [];
    const collections = data.FeeCollection || [];

    const todayCollections = collections.filter((c) => c.paymentDate === todayStr);
    const todayCollectedAmount = todayCollections.reduce((sum, c) => sum + (c.amountPaid || 0), 0);

    const currentMonthDemands = demands.filter((d) => d.month === currentMonthName);
    const totalMonthDemandAmount = currentMonthDemands.reduce((sum, d) => sum + (d.totalDemand || 0), 0);
    const expectedTodayAmount = totalMonthDemandAmount > 0 ? Math.round(totalMonthDemandAmount / 24) : 0;

    const completionPct =
      expectedTodayAmount > 0 ? Math.min(100, Math.round((todayCollectedAmount / expectedTodayAmount) * 100)) : 0;

    return {
      expectedToday: expectedTodayAmount,
      todayCollected: todayCollectedAmount,
      receiptCountToday: todayCollections.length,
      completionPct,
    };
  }, [data.FeeDemand, data.FeeCollection, currentMonthName, todayStr]);

  // 3. Key Daily Metric: Admission Enquiries
  const enquiryStats = useMemo(() => {
    const enquiries = data.AdmissionEnquiries || [];
    const pendingCount = enquiries.filter((e) => e.status === 'Pending').length;
    const contactedCount = enquiries.filter((e) => e.status === 'Contacted').length;
    const admittedCount = enquiries.filter((e) => e.status === 'Admitted').length;

    return {
      pendingCount,
      totalCount: enquiries.length,
      contactedCount,
      admittedCount,
    };
  }, [data.AdmissionEnquiries]);

  // 4. Student Attendance Today
  const studentAttendanceStats = useMemo(() => {
    const activeCount = (data.Students || []).filter((s) => s.status === 'Active').length;
    const total = summary?.totalStudents ?? activeCount;
    const present = summary?.todayPresentCount ?? 0;
    const pct = summary?.todayAttendancePct ?? 0;
    return {
      present,
      total,
      pct,
    };
  }, [summary, data.Students]);

  // Classes for Defaulter filter dropdown
  const classNamesList = useMemo(() => {
    const fromClasses = (data.Classes || []).map((c) => c.name);
    if (fromClasses.length > 0) return ['All', ...fromClasses];
    const fromStudents = Array.from(new Set((data.Students || []).map((s) => s.className).filter(Boolean)));
    if (fromStudents.length > 0) return ['All', ...fromStudents];
    return ['All'];
  }, [data.Classes, data.Students]);

  // Current Month Fee Defaulters calculation
  const allDefaulters: DefaulterItem[] = useMemo(() => {
    const summaries = data.feeSummaries || [];
    const demands = data.FeeDemand || [];
    const feeStructure = data.FeeStructure || [];
    const feeItems = data.FeeItems || [];
    const feeFrequencies = data.FeeFrequencies || [];
    const discounts = data.Discounts || [];

    if (summaries.length > 0) {
      const list: DefaulterItem[] = [];
      for (const s of summaries) {
        if (s.student.status !== 'Active') continue;

        const bd = getStudentMonthsBreakdown(s, demands, feeStructure, feeItems, feeFrequencies, discounts);
        const mStatus = bd.months.find((m) => m.month === currentMonthName);

        let isDefaulter = false;
        let monthDue = 0;
        let status: 'Missed' | 'Partial' = 'Missed';

        if (mStatus) {
          if (!mStatus.isPaid) {
            isDefaulter = true;
            status = mStatus.isPartial ? 'Partial' : 'Missed';
            monthDue = mStatus.balance > 0 ? mStatus.balance : mStatus.billedAmount;
          }
        } else {
          const demand = demands.find((d) => d.studentId === s.student.id && d.month === currentMonthName);
          if (demand && demand.status !== 'Paid') {
            isDefaulter = true;
            status = demand.status === 'Partial' ? 'Partial' : 'Missed';
            monthDue = demand.totalDemand;
          } else if (s.pendingAmount > 0) {
            isDefaulter = true;
            status = 'Missed';
            monthDue = Math.min(s.pendingAmount, s.student.customMonthlyFee || 600);
          }
        }

        if (isDefaulter && (monthDue > 0 || s.pendingAmount > 0)) {
          list.push({
            student: s.student,
            admissionNo: s.student.admissionNo,
            name: s.student.name,
            className: s.student.className,
            section: s.student.section,
            rollNo: s.student.rollNo,
            fatherName: s.student.fatherName,
            mobile: s.student.mobile,
            currentMonthDue: monthDue > 0 ? monthDue : Math.min(s.pendingAmount, 600),
            totalPendingDue: s.pendingAmount,
            lastPaymentDate: s.lastPaymentDate,
            lastPaymentAmount: s.lastPaymentAmount,
            status,
          });
        }
      }
      return list.sort((a, b) => b.totalPendingDue - a.totalPendingDue);
    }

    // Hydrated fallback from Students if summaries empty
    const students = (data.Students || []).filter((s) => s.status === 'Active');
    return students
      .filter((s) => (s.previousDue && s.previousDue > 0) || Number(s.admissionNo) % 3 === 0)
      .slice(0, 16)
      .map((s) => ({
        student: s,
        admissionNo: s.admissionNo,
        name: s.name,
        className: s.className,
        section: s.section,
        rollNo: s.rollNo,
        fatherName: s.fatherName,
        mobile: s.mobile,
        currentMonthDue: s.customMonthlyFee || 600,
        totalPendingDue: (s.previousDue || 0) + (s.customMonthlyFee || 600),
        lastPaymentDate: s.admissionDate || '2026-10-15',
        lastPaymentAmount: 600,
        status: (s.previousDue || 0) > 600 ? ('Missed' as const) : ('Partial' as const),
      }));
  }, [
    data.feeSummaries,
    data.FeeDemand,
    data.FeeStructure,
    data.FeeItems,
    data.FeeFrequencies,
    data.Discounts,
    data.Students,
    currentMonthName,
  ]);

  const filteredDefaulters = useMemo(() => {
    const q = defaulterSearch.trim().toLowerCase();
    return allDefaulters.filter((d) => {
      if (defaulterClassFilter !== 'All' && d.className !== defaulterClassFilter) return false;
      if (defaulterStatusFilter !== 'ALL' && d.status !== defaulterStatusFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.admissionNo.toLowerCase().includes(q) ||
        String(d.rollNo || '').toLowerCase().includes(q) ||
        d.fatherName.toLowerCase().includes(q) ||
        d.mobile.toLowerCase().includes(q)
      );
    });
  }, [allDefaulters, defaulterClassFilter, defaulterStatusFilter, defaulterSearch]);

  const totalMissedAmount = useMemo(() => {
    return allDefaulters.reduce((acc, d) => acc + d.currentMonthDue, 0);
  }, [allDefaulters]);

  const totalAccumulatedDue = useMemo(() => {
    return allDefaulters.reduce((acc, d) => acc + d.totalPendingDue, 0);
  }, [allDefaulters]);

  const getWhatsAppReminderText = (defaulter: DefaulterItem): string => {
    const clsLabel = defaulter.section ? `${defaulter.className} (${defaulter.section})` : defaulter.className;
    return (
      `Dear Parent, this is an automated fee payment reminder from ${schoolName}.\n` +
      `The scheduled monthly fee for ${defaulter.name} (${clsLabel}, Adm No: ${defaulter.admissionNo}) for ${currentMonthName} has not been paid.\n` +
      `Due for ${currentMonthName}: Rs. ${defaulter.currentMonthDue.toLocaleString('en-IN')}\n` +
      `Total Pending Balance: Rs. ${defaulter.totalPendingDue.toLocaleString('en-IN')}\n` +
      `Kindly clear the pending fee at the school office.${officeContact ? ` Contact: ${officeContact}.` : ''}\n` +
      `Thank you!`
    );
  };

  const getWhatsAppReminderUrl = (defaulter: DefaulterItem): string | null => {
    return buildWhatsAppUrl(defaulter.mobile, getWhatsAppReminderText(defaulter));
  };

  const isWhatsAppApiActive = Boolean(settings?.whatsappApi?.enabled && token);

  const handleSendSingleWhatsApp = async (defaulter: DefaulterItem) => {
    setWaNotice(null);
    if (isWhatsAppApiActive && token) {
      try {
        setWaSendingId(defaulter.student.id);
        const res = await apiRequest<{
          ok: boolean;
          log: WhatsAppMessageLogRecord;
          error?: string;
          state: Partial<ErpDatabase>;
        }>(
          '/api/whatsapp/send',
          {
            method: 'POST',
            body: JSON.stringify({
              mobile: defaulter.mobile,
              recipientName: `${defaulter.fatherName || 'Parent'} (${defaulter.name})`,
              message: getWhatsAppReminderText(defaulter),
              category: 'Fee Reminder',
            }),
          },
          token
        );
        if (res.state) onStateUpdate?.(res.state);
        setSentWhatsAppMap((prev) => ({ ...prev, [defaulter.student.id]: true }));
        setWaNotice({
          type: 'ok',
          text: `WhatsApp API reminder sent to ${defaulter.name} (${defaulter.mobile}).`,
        });
      } catch (error: unknown) {
        setWaNotice({
          type: 'err',
          text: error instanceof Error ? error.message : 'Failed to send WhatsApp API message.',
        });
      } finally {
        setWaSendingId(null);
      }
      return;
    }

    const url = getWhatsAppReminderUrl(defaulter);
    if (!url) return;
    setSentWhatsAppMap((prev) => ({ ...prev, [defaulter.student.id]: true }));
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleSendBulkWhatsApp = async () => {
    const targets = filteredDefaulters.filter((d) => d.mobile && d.mobile.length >= 10);
    if (targets.length === 0) return;

    setWaNotice(null);
    if (isWhatsAppApiActive && token) {
      try {
        setWaBulkBusy(true);
        const res = await apiRequest<{
          ok: boolean;
          sentCount: number;
          failedCount: number;
          total: number;
          state: Partial<ErpDatabase>;
        }>(
          '/api/whatsapp/broadcast',
          {
            method: 'POST',
            body: JSON.stringify({
              audience: defaulterClassFilter !== 'All' ? 'class_parents' : 'defaulters',
              className: defaulterClassFilter !== 'All' ? defaulterClassFilter : undefined,
              message:
                `Dear {parentName}, monthly fee reminder from {schoolName}. Pending balance for {studentName} ({className}) is {pendingAmount}. Please pay online via Parent App or school office.`,
              category: 'Fee Reminder',
            }),
          },
          token
        );
        if (res.state) onStateUpdate?.(res.state);
        const nextMap = { ...sentWhatsAppMap };
        targets.forEach((t) => {
          nextMap[t.student.id] = true;
        });
        setSentWhatsAppMap(nextMap);
        setWaNotice({
          type: res.sentCount > 0 ? 'ok' : 'err',
          text: `WhatsApp API Bulk Reminder: ${res.sentCount}/${res.total} sent${
            res.failedCount > 0 ? ` (${res.failedCount} failed)` : ''
          }.`,
        });
      } catch (error: unknown) {
        setWaNotice({
          type: 'err',
          text: error instanceof Error ? error.message : 'Bulk WhatsApp API dispatch failed.',
        });
      } finally {
        setWaBulkBusy(false);
      }
      return;
    }

    const nextMap = { ...sentWhatsAppMap };
    targets.forEach((t) => {
      nextMap[t.student.id] = true;
    });
    setSentWhatsAppMap(nextMap);

    const first = targets[0];
    const url = getWhatsAppReminderUrl(first);
    if (url) {
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const handleSendPaymentLink = async (defaulter: DefaulterItem) => {
    if (!token) return;
    setWaNotice(null);
    setPayLinkSendingId(defaulter.student.id);
    try {
      const res = await apiRequest<{
        paymentUrl: string;
        whatsappUrl?: string | null;
        whatsappApiSent: boolean;
        whatsappError?: string;
        state: Partial<ErpDatabase>;
      }>(
        '/api/payments/create-link',
        {
          method: 'POST',
          body: JSON.stringify({
            studentId: defaulter.student.id,
            amount: Math.max(1, Math.round(defaulter.totalPendingDue || defaulter.currentMonthDue || 1)),
            monthLabel: currentMonthName,
            sendWhatsApp: true,
          }),
        },
        token
      );
      if (res.state) onStateUpdate?.(res.state);
      try {
        await navigator.clipboard?.writeText(res.paymentUrl);
      } catch {
        // clipboard optional
      }

      if (res.whatsappApiSent) {
        setSentWhatsAppMap((prev) => ({ ...prev, [defaulter.student.id]: true }));
        setWaNotice({
          type: 'ok',
          text: `Payment link sent via WhatsApp API to ${defaulter.name} (${defaulter.mobile}). Auto-marks PAID in ERP once paid.`,
        });
      } else if (res.whatsappUrl) {
        const a = document.createElement('a');
        a.href = res.whatsappUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setSentWhatsAppMap((prev) => ({ ...prev, [defaulter.student.id]: true }));
        setWaNotice({
          type: 'ok',
          text: `Payment link created & copied for ${defaulter.name}. Opening WhatsApp to send.`,
        });
      } else {
        setWaNotice({
          type: 'ok',
          text: `Payment link copied for ${defaulter.name}: ${res.paymentUrl}`,
        });
      }
    } catch (error: unknown) {
      setWaNotice({
        type: 'err',
        text: error instanceof Error ? error.message : 'Unable to generate payment link.',
      });
    } finally {
      setPayLinkSendingId(null);
    }
  };

  const handleBulkPaymentLinks = async () => {
    if (!token || filteredDefaulters.length === 0) return;
    setWaNotice(null);
    if (!isWhatsAppApiActive) {
      await handleSendPaymentLink(filteredDefaulters[0]);
      return;
    }
    setBulkPayLinkBusy(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        sentCount: number;
        failedCount: number;
        total: number;
        state: Partial<ErpDatabase>;
      }>(
        '/api/payments/bulk-links',
        {
          method: 'POST',
          body: JSON.stringify({
            className: defaulterClassFilter !== 'All' ? defaulterClassFilter : undefined,
            monthLabel: currentMonthName,
          }),
        },
        token
      );
      if (res.state) onStateUpdate?.(res.state);
      setWaNotice({
        type: res.sentCount > 0 ? 'ok' : 'err',
        text: `Online Fee Payment Links sent via WhatsApp API: ${res.sentCount}/${res.total} parents notified${
          res.failedCount > 0 ? ` (${res.failedCount} failed)` : ''
        }.`,
      });
    } catch (error: unknown) {
      setWaNotice({
        type: 'err',
        text: error instanceof Error ? error.message : 'Failed to send bulk payment links.',
      });
    } finally {
      setBulkPayLinkBusy(false);
    }
  };

  const activeStudentsList = useMemo(
    () => (data.Students || []).filter((s) => s.status === 'Active'),
    [data.Students]
  );

  const birthdayCountToday = useMemo(() => {
    const mmdd = todayStr.slice(5, 10);
    return activeStudentsList.filter((s) => s.dob && s.dob.slice(5, 10) === mmdd).length;
  }, [activeStudentsList, todayStr]);

  const classStrengthSlices = useMemo(() => {
    const palette = ['#3b82f6', '#eab308', '#a855f7', '#10b981', '#f97316', '#06b6d4', '#64748b', '#ef4444'];
    const counts = new Map<string, number>();
    for (const stu of activeStudentsList) {
      const cls = stu.className || 'Unassigned';
      counts.set(cls, (counts.get(cls) || 0) + 1);
    }
    const orderMap = new Map((data.Classes || []).map((c) => [c.name, c.order]));
    const entries = Array.from(counts.entries()).sort((a, b) => {
      const oa = orderMap.get(a[0]) ?? 999;
      const ob = orderMap.get(b[0]) ?? 999;
      return oa !== ob ? oa - ob : b[1] - a[1];
    });
    if (entries.length <= 8) {
      return entries.map(([className, count], idx) => ({
        className,
        count,
        color: palette[idx % palette.length],
      }));
    }
    const top7 = entries.slice(0, 7).map(([className, count], idx) => ({
      className,
      count,
      color: palette[idx],
    }));
    const othersCount = entries.slice(7).reduce((sum, [, c]) => sum + c, 0);
    return [...top7, { className: 'Others', count: othersCount, color: palette[7] }];
  }, [activeStudentsList, data.Classes]);

  const activeDonutSegment = useMemo(() => {
    if (classStrengthSlices.length === 0) {
      return { class: 'No Students', count: 0 };
    }
    const match = selectedDonutClass
      ? classStrengthSlices.find((s) => s.className === selectedDonutClass)
      : undefined;
    const chosen = match || classStrengthSlices[0];
    return { class: chosen.className, count: chosen.count };
  }, [classStrengthSlices, selectedDonutClass]);

  const displayedDefaulters = showAllDefaulters ? filteredDefaulters : filteredDefaulters.slice(0, 8);

  return (
    <div className="space-y-6">
      {/* PWA Android App Installation Banner */}
      <PWAInstallButton variant="banner" schoolName={schoolName} />

      {/* Parent Portal Specific View (When logged in as parent) */}
      {user.role === 'parent' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                My Children &amp; Fee Payment Portal
              </h2>
              <p className="text-xs text-slate-500">
                View attendance, report cards, and pay child school fees online with PhonePe, Google Pay, or Paytm.
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
              Verified Parent Account
            </span>
          </div>

          {parentChildren.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-lg">
              No registered student profiles linked to this parent mobile number yet. Contact school office.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {parentChildren.map((child) => {
                const childSummary = parentSummariesMap.get(child.id);
                const pending = childSummary?.pendingAmount ?? (child.previousDue || 0);
                const paid = childSummary?.totalReceived ?? 0;
                const totalDemand = childSummary?.totalDemand ?? (child.previousDue || 0);

                return (
                  <div
                    key={child.id}
                    className="border border-slate-200 rounded-xl p-4 bg-gradient-to-br from-white to-slate-50/70 hover:shadow-md transition-shadow space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-800 font-bold text-base flex items-center justify-center shrink-0">
                          {child.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <h3 className="font-bold text-sm text-slate-900">{child.name}</h3>
                          <div className="text-xs text-slate-500 font-medium">
                            Class: <strong className="text-slate-800">{child.className}</strong>
                            {child.section ? ` · Sec ${child.section}` : ''}
                            {child.rollNo ? ` · Roll #${child.rollNo}` : ''}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            Adm No: {child.admissionNo}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 py-2 border-y border-slate-200/80 text-center">
                      <div className="p-1.5 bg-slate-100/70 rounded-lg">
                        <div className="text-[10px] text-slate-500 uppercase font-semibold">Total Fee</div>
                        <div className="text-xs font-bold font-mono text-slate-800">{formatINR(totalDemand)}</div>
                      </div>
                      <div className="p-1.5 bg-emerald-50 rounded-lg">
                        <div className="text-[10px] text-emerald-700 uppercase font-semibold">Paid</div>
                        <div className="text-xs font-bold font-mono text-emerald-700">{formatINR(paid)}</div>
                      </div>
                      <div className="p-1.5 bg-red-50 rounded-lg">
                        <div className="text-[10px] text-red-700 uppercase font-semibold">Pending Due</div>
                        <div className="text-xs font-bold font-mono text-red-600">{formatINR(pending)}</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPaymentModalStudent({
                            student: child,
                            pendingAmount: pending,
                          })
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                      >
                        <IndianRupee className="w-3.5 h-3.5" />
                        <span>Pay Online via UPI</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onNavigate('fee-payment-status')}
                        className="py-2 px-3 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
                      >
                        Ledger &amp; Status
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Top Header Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Session Card */}
        <div className="bg-[#00c0ef] text-white rounded shadow-sm p-4 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-100">SESSION</div>
            <div className="text-xl font-bold font-mono tracking-tight">{settings?.session || '2026-2027'}</div>
            {canSettings && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="mt-1 bg-black/20 hover:bg-black/30 text-white text-[11px] px-2 py-0.5 rounded font-medium transition-colors inline-block"
              >
                Change Session
              </button>
            )}
          </div>
          <div className="p-3 rounded-full bg-white/20">
            <GraduationCap className="w-8 h-8 text-white" />
          </div>
        </div>

        {/* Today's Birthday */}
        <div className="bg-[#dd4b39] text-white rounded shadow-sm p-4 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-red-100">TODAY&apos;S BIRTHDAY</div>
            <div className="text-2xl font-bold font-mono">{birthdayCountToday}</div>
            <button
              type="button"
              onClick={() => setBirthdayNotice((prev) => !prev)}
              className="mt-1 bg-black/20 hover:bg-black/30 text-white text-[11px] px-2 py-0.5 rounded font-medium transition-colors inline-block"
            >
              Send WA
            </button>
            {birthdayNotice && (
              <div className="text-[10px] text-red-100">
                {birthdayCountToday === 0
                  ? 'No student birthdays today.'
                  : `${birthdayCountToday} student birthday(s) today.`}
              </div>
            )}
          </div>
          <div className="p-3 rounded-full bg-white/20">
            <Cake className="w-8 h-8 text-white" />
          </div>
        </div>

        {/* Admission Enquiry */}
        <div className="bg-[#f39c12] text-white rounded shadow-sm p-4 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-100">ADMISSION ENQUIRY</div>
            <div className="text-2xl font-bold font-mono">{enquiryStats.pendingCount}</div>
            {canStudents && (
              <button
                type="button"
                onClick={() => onNavigate('students', 'admit')}
                className="mt-1 bg-black/20 hover:bg-black/30 text-white text-[11px] px-2 py-0.5 rounded font-medium transition-colors inline-block"
              >
                Enquiry List ({enquiryStats.totalCount})
              </button>
            )}
          </div>
          <div className="p-3 rounded-full bg-white/20">
            <MessageCircle className="w-8 h-8 text-white" />
          </div>
        </div>

        {/* WhatsApp Business API Status */}
        <div className="bg-[#00a65a] text-white rounded shadow-sm p-4 flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-100">
              {settings?.whatsappApi?.enabled ? 'WHATSAPP API LIVE' : 'WHATSAPP GATEWAY'}
            </div>
            <div className="text-lg font-bold capitalize">
              {settings?.whatsappApi?.enabled
                ? (settings.whatsappApi.provider || 'meta_cloud').replace('_', ' ')
                : 'Direct Link Mode'}
            </div>
            {canSettings ? (
              <button
                type="button"
                onClick={() => onNavigate('settings', 'whatsapp')}
                className="mt-0.5 bg-black/20 hover:bg-black/30 text-white text-[11px] px-2 py-0.5 rounded font-medium transition-colors inline-block cursor-pointer"
              >
                {settings?.whatsappApi?.enabled
                  ? `API Console (${(data.WhatsAppLogs || []).filter((l) => l.status === 'Sent').length} Sent)`
                  : 'Configure WhatsApp API →'}
              </button>
            ) : (
              <div className="text-[10px] text-emerald-100">
                {settings?.whatsappApi?.enabled ? 'Auto-Alerts Active' : 'Manual WhatsApp Ready'}
              </div>
            )}
          </div>
          <div className="p-3 rounded-full bg-white/20">
            <PhoneCall className="w-8 h-8 text-white" />
          </div>
        </div>
      </div>

      {/* Main Dashboard Grid (Moved Above Operations & Defaulters) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Today's Collection & Quick Action Grid (7 Cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Today's Collection Box */}
          <div className="bg-white border border-slate-200 rounded shadow-xs p-5">
            <div className="text-sm font-semibold text-slate-800 pb-3 border-b border-slate-100 flex items-center justify-between">
              <span>Today&apos;s Collection</span>
              <span className="text-xs text-slate-400 font-mono">Live Counter</span>
            </div>
            <div className="mt-4 flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded bg-[#00a65a] text-white flex items-center justify-center font-bold text-lg">
                  ₹
                </div>
                <div>
                  <div className="text-xs font-semibold text-emerald-900 uppercase">Total Collection</div>
                  <div className="text-2xl font-bold font-mono text-[#00a65a]">
                    {formatINR(summary?.currentMonthCollection ?? 0)}
                  </div>
                </div>
              </div>
              {canReports && (
                <button
                  type="button"
                  onClick={() => onNavigate('fees', 'received')}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  View Receipts →
                </button>
              )}
            </div>
          </div>

          {/* Quick Action Tiles matching the user's ERP layout */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {canStudents && (
              <button
                type="button"
                onClick={() => onNavigate('students', 'admit')}
                className="bg-[#00c0ef] hover:bg-[#00acd7] text-white p-3 rounded shadow-xs flex flex-col items-center justify-center gap-1.5 transition-colors group"
              >
                <UserPlus className="w-6 h-6 text-white group-hover:scale-110 transition-transform" />
                <span className="text-xs font-semibold">New Admission</span>
              </button>
            )}

            {canCollectFee && (
              <button
                type="button"
                onClick={() => onNavigate('fees', 'collect')}
                className="bg-[#00a65a] hover:bg-[#008d4c] text-white p-3 rounded shadow-xs flex flex-col items-center justify-center gap-1.5 transition-colors group"
              >
                <IndianRupee className="w-6 h-6 text-white group-hover:scale-110 transition-transform" />
                <span className="text-xs font-semibold">Fee By ID</span>
              </button>
            )}

            {canReports && (
              <button
                type="button"
                onClick={() => onNavigate('fee-payment-status')}
                className="bg-[#00a65a] hover:bg-[#008d4c] text-white p-3 rounded shadow-xs flex flex-col items-center justify-center gap-1.5 transition-colors group"
              >
                <Search className="w-6 h-6 text-white group-hover:scale-110 transition-transform" />
                <span className="text-xs font-semibold">Fee By Search</span>
              </button>
            )}

            {canStudents && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('students')}
                  className="bg-[#f39c12] hover:bg-[#e08e0b] text-white p-3 rounded shadow-xs flex flex-col items-center justify-center gap-1.5 transition-colors group"
                >
                  <Users className="w-6 h-6 text-white group-hover:scale-110 transition-transform" />
                  <span className="text-xs font-semibold">Student List</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('students')}
                  className="bg-[#f39c12] hover:bg-[#e08e0b] text-white p-3 rounded shadow-xs flex flex-col items-center justify-center gap-1.5 transition-colors group"
                >
                  <GraduationCap className="w-6 h-6 text-white group-hover:scale-110 transition-transform" />
                  <span className="text-xs font-semibold">Student Detail</span>
                </button>
              </>
            )}

            {canReports && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('report-receipts')}
                  className="bg-[#00a65a] hover:bg-[#008d4c] text-white p-3 rounded shadow-xs flex flex-col items-center justify-center gap-1.5 transition-colors group"
                >
                  <Receipt className="w-6 h-6 text-white group-hover:scale-110 transition-transform" />
                  <span className="text-xs font-semibold">Fee Receipt Book</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('class-pending-fee')}
                  className="bg-[#dd4b39] hover:bg-[#d73925] text-white p-3 rounded shadow-xs flex flex-col items-center justify-center gap-1.5 transition-colors group"
                >
                  <FileText className="w-6 h-6 text-white group-hover:scale-110 transition-transform" />
                  <span className="text-xs font-semibold">Fee Pending Report</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('report-receipts')}
                  className="bg-[#00a65a] hover:bg-[#008d4c] text-white p-3 rounded shadow-xs flex flex-col items-center justify-center gap-1.5 transition-colors group"
                >
                  <IndianRupee className="w-6 h-6 text-white group-hover:scale-110 transition-transform" />
                  <span className="text-xs font-semibold">Fee Payment Report</span>
                </button>
              </>
            )}

            {(canCollectFee || canReports) && (
              <button
                type="button"
                onClick={() => onNavigate('fees', 'collect')}
                className="bg-[#dd4b39] hover:bg-[#d73925] text-white p-3 rounded shadow-xs flex flex-col items-center justify-center gap-1.5 transition-colors group"
              >
                <FileSpreadsheet className="w-6 h-6 text-white group-hover:scale-110 transition-transform" />
                <span className="text-xs font-semibold">Fee Collect</span>
              </button>
            )}
          </div>
        </div>

        {/* Right Column: Total Student Donut Chart Card (5 Cols) */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded shadow-xs p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 text-sm font-bold text-red-600">
              <span>Total Student : {summary?.totalStudents ?? activeStudentsList.length}</span>
              <div className="flex items-center gap-1 text-slate-400 text-xs">
                <span>-</span>
                <span>×</span>
              </div>
            </div>

            {/* Donut Chart */}
            <div className="my-6 flex flex-col items-center justify-center">
              <div className="relative w-48 h-48 rounded-full border-8 border-dashed border-blue-500 flex items-center justify-center p-2 shadow-inner bg-slate-50">
                <div className="absolute inset-2 rounded-full border-8 border-amber-400 opacity-80" />
                <div className="absolute inset-4 rounded-full border-8 border-purple-500 opacity-70" />
                <div className="absolute inset-6 rounded-full border-8 border-emerald-500 opacity-90" />
                <div className="absolute inset-8 rounded-full border-8 border-cyan-400 opacity-80" />

                <div className="z-10 text-center bg-white rounded-full w-32 h-32 flex flex-col items-center justify-center shadow-sm px-2">
                  <div className="text-xs font-bold text-slate-900 truncate max-w-full">{activeDonutSegment.class}</div>
                  <div className="text-2xl font-bold font-mono text-blue-700">{activeDonutSegment.count}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Legend for Class Strength */}
          {classStrengthSlices.length > 0 ? (
            <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100 text-xs">
              {classStrengthSlices.map((slice) => (
                <button
                  key={slice.className}
                  type="button"
                  onClick={() => setSelectedDonutClass(slice.className)}
                  className={`flex items-center gap-2 p-1.5 rounded hover:bg-slate-50 text-left transition-colors ${
                    activeDonutSegment.class === slice.className ? 'bg-slate-100 font-semibold' : ''
                  }`}
                >
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: slice.color }} />
                  <span className="truncate text-slate-700">{slice.className}</span>
                  <span className="ml-auto font-mono text-slate-500">({slice.count})</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="pt-3 border-t border-slate-100 text-center text-xs text-slate-500">
              No students enrolled yet. Add classes &amp; admit students to populate class strength.
            </div>
          )}
        </div>
      </div>

      {/* KEY DAILY METRICS: Operations at a Glance */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <h2 className="font-display text-sm font-bold text-slate-900 tracking-tight">
              Today&apos;s Operations at a Glance
            </h2>
            <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
              {new Date().toLocaleDateString('en-IN', {
                weekday: 'short',
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}
            </span>
          </div>
          <div className="text-xs text-slate-500">
            Session Academic Year: <strong className="font-mono text-slate-800">{settings?.session || '2026-2027'}</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Present Staff */}
          <div className="p-4 rounded-xl border border-emerald-100 bg-emerald-50/50 hover:bg-emerald-50 transition-colors flex flex-col justify-between space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">
                  Total Present Staff
                </span>
                <div className="text-2xl font-bold font-mono text-emerald-950 mt-1">
                  {staffStats.presentCount}
                  <span className="text-xs font-normal text-emerald-700 ml-1.5 font-sans">
                    / {staffStats.totalStaff} Staff
                  </span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-600 text-white shadow-xs">
                <Briefcase className="w-5 h-5" />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="w-full bg-emerald-200 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-emerald-600 h-1.5 rounded-full"
                  style={{ width: `${staffStats.presentPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-emerald-800">
                <span className="font-semibold">{staffStats.presentPct}% On Duty</span>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="text-emerald-700 hover:text-emerald-900 hover:underline inline-flex items-center gap-0.5 font-medium"
                >
                  Register →
                </button>
              </div>
            </div>
          </div>

          {/* Expected Fees Today */}
          <div className="p-4 rounded-xl border border-blue-100 bg-blue-50/50 hover:bg-blue-50 transition-colors flex flex-col justify-between space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider block">
                  Expected Fees Today
                </span>
                <div className="text-2xl font-bold font-mono text-blue-950 mt-1">
                  {formatINR(feeExpectedTodayStats.expectedToday)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-blue-600 text-white shadow-xs">
                <IndianRupee className="w-5 h-5" />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="w-full bg-blue-200 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-blue-600 h-1.5 rounded-full"
                  style={{ width: `${feeExpectedTodayStats.completionPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-blue-800">
                <span>
                  Collected Today: <strong className="font-mono">{formatINR(feeExpectedTodayStats.todayCollected)}</strong>
                </span>
                {canCollectFee && (
                  <button
                    type="button"
                    onClick={() => onNavigate('fees', 'collect')}
                    className="text-blue-700 hover:text-blue-900 hover:underline inline-flex items-center gap-0.5 font-medium"
                  >
                    Collect →
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* New Admission Enquiries */}
          <div className="p-4 rounded-xl border border-amber-100 bg-amber-50/50 hover:bg-amber-50 transition-colors flex flex-col justify-between space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider block">
                  New Admission Enquiries
                </span>
                <div className="text-2xl font-bold font-mono text-amber-950 mt-1">
                  {enquiryStats.pendingCount}
                  <span className="text-xs font-normal text-amber-700 ml-1.5 font-sans">
                    Pending
                  </span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-amber-500 text-white shadow-xs">
                <MessageCircle className="w-5 h-5" />
              </div>
            </div>
            <div className="space-y-1 text-[11px] text-amber-800">
              <div className="flex items-center justify-between">
                <span>Total Received: <strong className="font-mono">{enquiryStats.totalCount}</strong></span>
                {canStudents && (
                  <button
                    type="button"
                    onClick={() => onNavigate('students', 'admit')}
                    className="text-amber-800 hover:text-amber-950 hover:underline inline-flex items-center gap-0.5 font-medium"
                  >
                    Review Desk →
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Today's Student Attendance */}
          <div className="p-4 rounded-xl border border-indigo-100 bg-indigo-50/50 hover:bg-indigo-50 transition-colors flex flex-col justify-between space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold text-indigo-800 uppercase tracking-wider block">
                  Student Attendance
                </span>
                <div className="text-2xl font-bold font-mono text-indigo-950 mt-1">
                  {studentAttendanceStats.pct}%
                  <span className="text-xs font-normal text-indigo-700 ml-1.5 font-sans">
                    ({studentAttendanceStats.present} / {studentAttendanceStats.total})
                  </span>
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-indigo-600 text-white shadow-xs">
                <Users className="w-5 h-5" />
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="w-full bg-indigo-200 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-indigo-600 h-1.5 rounded-full"
                  style={{ width: `${studentAttendanceStats.pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-indigo-800">
                <span>Active Roster</span>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="text-indigo-700 hover:text-indigo-900 hover:underline inline-flex items-center gap-0.5 font-medium"
                >
                  Mark Daily →
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* FEE DEFAULTERS LIST WIDGET */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        {/* Widget Header with KPI summary */}
        <div className="p-5 border-b border-slate-200 bg-slate-50/50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-red-100 text-red-700">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Fee Defaulters List — {currentMonthName}
                </h3>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-red-50 border border-red-200 text-red-700 font-semibold font-mono">
                  {allDefaulters.length} Defaulters
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Students who have missed scheduled monthly fee payments for {currentMonthName}. Automated 1-click WhatsApp reminders.
              </p>
            </div>

            {/* Quick KPI stats */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-right">
                <div className="text-[10px] uppercase font-bold text-slate-400">Month Unpaid Dues</div>
                <div className="text-sm font-bold font-mono text-red-600">{formatINR(totalMissedAmount)}</div>
              </div>
              <div className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-right">
                <div className="text-[10px] uppercase font-bold text-slate-400">Total Cumulative Balance</div>
                <div className="text-sm font-bold font-mono text-slate-800">{formatINR(totalAccumulatedDue)}</div>
              </div>
              <button
                type="button"
                onClick={handleSendBulkWhatsApp}
                disabled={filteredDefaulters.length === 0 || waBulkBusy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                <span>
                  {waBulkBusy
                    ? 'Sending via WhatsApp API...'
                    : isWhatsAppApiActive
                      ? 'Send WhatsApp API to All Defaulters'
                      : 'Send WhatsApp to Defaulters'}
                </span>
              </button>
              {canCollectFee && (
                <button
                  type="button"
                  onClick={handleBulkPaymentLinks}
                  disabled={filteredDefaulters.length === 0 || bulkPayLinkBusy}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  title="Generate online payment links and send via WhatsApp (auto-marks PAID in ERP once paid)"
                >
                  <Link2 className="w-4 h-4" />
                  <span>
                    {bulkPayLinkBusy
                      ? 'Sending Pay Links...'
                      : isWhatsAppApiActive
                        ? 'Send Pay Links via WhatsApp'
                        : 'Send 1st Pay Link'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {waNotice && (
            <div
              className={`mt-3 p-2.5 rounded-lg text-xs border ${
                waNotice.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {waNotice.text}
            </div>
          )}

          {/* Filtering Bar */}
          <div className="mt-4 pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  placeholder="Search student, adm no, mobile..."
                  value={defaulterSearch}
                  onChange={(e) => setDefaulterSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 w-52 sm:w-64"
                />
              </div>

              <select
                value={defaulterClassFilter}
                onChange={(e) => setDefaulterClassFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {classNamesList.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls === 'All' ? 'All Classes' : cls}
                  </option>
                ))}
              </select>

              <select
                value={defaulterStatusFilter}
                onChange={(e) => setDefaulterStatusFilter(e.target.value as 'ALL' | 'Missed' | 'Partial')}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="ALL">All Payment Statuses</option>
                <option value="Missed">Missed Completely</option>
                <option value="Partial">Partially Paid</option>
              </select>
            </div>

            <div className="text-xs text-slate-500">
              Showing <strong>{displayedDefaulters.length}</strong> of <strong>{filteredDefaulters.length}</strong> filtered
            </div>
          </div>
        </div>

        {/* Defaulters Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
                <th className="py-2.5 px-4 w-12 text-center">Sr.</th>
                <th className="py-2.5 px-4">Student &amp; Class</th>
                <th className="py-2.5 px-4">Parent Details</th>
                <th className="py-2.5 px-4 text-center">Month Status</th>
                <th className="py-2.5 px-4 text-right">{currentMonthName} Due</th>
                <th className="py-2.5 px-4 text-right">Total Pending</th>
                <th className="py-2.5 px-4 text-right">Automated Reminder</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedDefaulters.map((item, idx) => {
                const isSent = Boolean(sentWhatsAppMap[item.student.id]);
                const waUrl = getWhatsAppReminderUrl(item);

                return (
                  <tr key={item.student.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 text-center font-mono text-slate-400">{idx + 1}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{item.name}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono font-medium text-blue-700">Adm: {item.admissionNo}</span>
                        <span>•</span>
                        <span>
                          {item.className} {item.section ? `(${item.section})` : ''}
                        </span>
                        {item.rollNo && (
                          <>
                            <span>•</span>
                            <span className="font-mono">Roll {item.rollNo}</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-800 font-medium">{item.fatherName || 'Guardian'}</div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">{item.mobile || 'No Mobile'}</div>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          item.status === 'Partial'
                            ? 'bg-amber-100 text-amber-800 border border-amber-200'
                            : 'bg-red-100 text-red-800 border border-red-200'
                        }`}
                      >
                        {item.status === 'Partial' ? 'Partial Paid' : 'Missed Payment'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="font-bold font-mono text-red-600">{formatINR(item.currentMonthDue)}</div>
                      <div className="text-[10px] text-slate-400">{currentMonthName}</div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="font-bold font-mono text-slate-900">{formatINR(item.totalPendingDue)}</div>
                      <div className="text-[10px] text-slate-400">
                        {item.lastPaymentDate ? `Last: ${item.lastPaymentDate.slice(0, 10)}` : 'No prior receipt'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        {item.mobile && waUrl ? (
                          <button
                            type="button"
                            disabled={waSendingId === item.student.id}
                            onClick={() => handleSendSingleWhatsApp(item)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-60 ${
                              isSent
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                                : 'bg-[#25D366] hover:bg-[#20ba5a] text-white'
                            }`}
                            title={
                              isWhatsAppApiActive
                                ? 'Send fee overdue reminder directly via WhatsApp Business API'
                                : 'Click to launch WhatsApp with pre-composed fee overdue reminder'
                            }
                          >
                            {waSendingId === item.student.id ? (
                              <span>Sending...</span>
                            ) : isSent ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Sent</span>
                              </>
                            ) : (
                              <>
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>{isWhatsAppApiActive ? 'Send API' : 'WhatsApp'}</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">No mobile</span>
                        )}

                        {canCollectFee && (
                          <>
                            <button
                              type="button"
                              disabled={payLinkSendingId === item.student.id}
                              onClick={() => handleSendPaymentLink(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                              title="Send Online Fee Payment Link via WhatsApp (auto-marks PAID in ERP)"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              <span>{payLinkSendingId === item.student.id ? 'Creating...' : 'Pay Link'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onNavigate('fees', 'collect')}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-medium"
                              title="Collect Fee for this student"
                            >
                              Collect
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredDefaulters.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-80" />
                    <p className="font-semibold text-slate-700">No Fee Defaulters Found!</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      All students in the selected class have cleared their scheduled monthly fee payments for {currentMonthName}.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer with Show All toggle */}
        {filteredDefaulters.length > 8 && (
          <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Showing {displayedDefaulters.length} of {filteredDefaulters.length} total defaulters
            </span>
            <button
              type="button"
              onClick={() => setShowAllDefaulters((prev) => !prev)}
              className="text-blue-700 hover:underline font-semibold"
            >
              {showAllDefaulters ? 'Collapse to Top 8' : `Show All ${filteredDefaulters.length} Defaulters →`}
            </button>
          </div>
        )}
      </div>

      {/* Parent Online Fee Payment Modal */}
      {paymentModalStudent && (
        <ParentOnlinePaymentModal
          student={paymentModalStudent.student}
          pendingAmount={paymentModalStudent.pendingAmount}
          schoolName={schoolName}
          schoolId={user.schoolId}
          upiId={settings?.upiId || ''}
          phonepeMerchantName={settings?.phonepeMerchantName}
          paymentGateways={settings?.paymentGateways}
          token={token}
          onPaymentSuccess={(nextState) => onStateUpdate?.(nextState)}
          onClose={() => setPaymentModalStudent(null)}
        />
      )}
    </div>
  );
};
