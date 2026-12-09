import React, { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import QRCode from 'qrcode';
import {
  Bell,
  Calendar,
  CalendarCheck,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  Image as ImageIcon,
  KeyRound,
  Layers,
  MessageCircle,
  Plus,
  QrCode,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AuthUserPublic, ErpDatabase } from '../types/erp';
import { apiRequest, formatDateIN, getClassNames, toCsv } from '../utils/format';
import { buildGasProjectFiles } from '../utils/gasGenerator';
import { buildLaravelProjectFiles } from '../utils/laravelGenerator';
import {
  getSchoolAppIconUrl,
  getSchoolLogoUrl,
  optimizeImageFileToDataUrl,
  optimizeSquarePngAppIcon,
} from '../utils/schoolLogo';
import { DeletedDataRecordPanel } from './DeletedDataRecordPanel';
import { IndianPaymentGatewaysSettings } from './IndianPaymentGatewaysSettings';
import { PushNotificationBroadcast } from './PushNotificationBroadcast';
import { WhatsAppApiView } from './WhatsAppApiView';

interface SettingsAndBackupViewProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase>;
  token: string;
  initialSubTab?: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
}

const SHEET_NAMES_25 = [
  'Dashboard', 'Students', 'Teachers', 'Parents', 'Classes',
  'Sections', 'Subjects', 'FeeStructure', 'FeeDemand', 'FeeCollection',
  'FeeLedger', 'Discounts', 'StudentAttendance', 'StaffAttendance', 'Examinations',
  'Marks', 'Results', 'Salary', 'Expenses', 'Income',
  'Notices', 'Certificates', 'Settings', 'Users', 'AuditLog',
];

export const SettingsAndBackupView: React.FC<SettingsAndBackupViewProps> = ({
  user,
  data,
  token,
  initialSubTab,
  onStateUpdate,
}) => {
  const isAdmin = user.role === 'admin';
  const classNames = useMemo(() => getClassNames(data), [data]);
  const [tab, setTab] = useState<'backup' | 'gas' | 'laravel' | 'users' | 'school' | 'session' | 'phonepe' | 'deleted' | 'audit' | 'apprelease' | 'push' | 'whatsapp'>(() => {
    if (initialSubTab === 'gateways') return 'phonepe';
    if (initialSubTab === 'session') return 'session';
    if (
      isAdmin &&
      (initialSubTab === 'backup' ||
        initialSubTab === 'gas' ||
        initialSubTab === 'laravel' ||
        initialSubTab === 'school' ||
        initialSubTab === 'session' ||
        initialSubTab === 'phonepe' ||
        initialSubTab === 'deleted' ||
        initialSubTab === 'audit' ||
        initialSubTab === 'apprelease' ||
        initialSubTab === 'push' ||
        initialSubTab === 'whatsapp')
    ) {
      return initialSubTab as any;
    }
    if (initialSubTab === 'users') return 'users';
    return isAdmin ? 'backup' : 'users';
  });

  useEffect(() => {
    if (isAdmin && initialSubTab === 'gateways') {
      setTab('phonepe');
    } else if (isAdmin && initialSubTab === 'session') {
      setTab('session');
    } else if (
      isAdmin &&
      (initialSubTab === 'backup' ||
        initialSubTab === 'gas' ||
        initialSubTab === 'laravel' ||
        initialSubTab === 'school' ||
        initialSubTab === 'session' ||
        initialSubTab === 'phonepe' ||
        initialSubTab === 'deleted' ||
        initialSubTab === 'audit' ||
        initialSubTab === 'apprelease' ||
        initialSubTab === 'push' ||
        initialSubTab === 'whatsapp')
    ) {
      setTab(initialSubTab as any);
    } else if (initialSubTab === 'users') {
      setTab('users');
    }
  }, [initialSubTab, isAdmin]);

  const gasFiles = useMemo(() => buildGasProjectFiles(), []);
  const [selectedGasFile, setSelectedGasFile] = useState(gasFiles[0].filename);
  const [copied, setCopied] = useState(false);

  const laravelFiles = useMemo(
    () => buildLaravelProjectFiles(data.Settings?.schoolName || 'School ERP', data.Settings?.session || '2026–2027'),
    [data.Settings?.schoolName, data.Settings?.session]
  );
  const [selectedLaravelFile, setSelectedLaravelFile] = useState(laravelFiles[0].filename);
  const [laravelCopied, setLaravelCopied] = useState(false);

  // School settings form
  const [schoolForm, setSchoolForm] = useState({
    schoolName: data.Settings?.schoolName || 'School ERP',
    address: data.Settings?.address || '',
    session: data.Settings?.session || '2026–2027',
    sessionStartDate: data.Settings?.sessionStartDate || '2026-04-01',
    sessionEndDate: data.Settings?.sessionEndDate || '2027-03-31',
    sessionTermStructure: data.Settings?.sessionTermStructure || 'Annual',
    autoCarryForwardFee: data.Settings?.autoCarryForwardFee ?? true,
    lockCompletedSessions: data.Settings?.lockCompletedSessions ?? false,
    erpVersion: data.Settings?.erpVersion || 'v1.0',
    phone: data.Settings?.phone || '',
    smsSenderNumber: data.Settings?.smsSenderNumber || '',
    upiId: data.Settings?.upiId || '',
    email: data.Settings?.email || '',
    principalName: data.Settings?.principalName || '',
    receiptPrefix: data.Settings?.receiptPrefix || '',
    udiseCode: data.Settings?.udiseCode || '',
    largeTitleImage: data.Settings?.largeTitleImage || '',
    smallTitleImage: data.Settings?.smallTitleImage || '',
    phonepeMerchantName: data.Settings?.phonepeMerchantName || '',
    phonepeNumber: data.Settings?.phonepeNumber || '',
    admissionEnquiryFee: String(data.Settings?.admissionEnquiryFee ?? 200),
    enableEnquiryPayment: data.Settings?.enableEnquiryPayment ?? true,
  });

  useEffect(() => {
    if (!data.Settings) return;
    const s = data.Settings;
    setSchoolForm({
      schoolName: s.schoolName || 'School ERP',
      address: s.address || '',
      session: s.session || '2026–2027',
      sessionStartDate: s.sessionStartDate || '2026-04-01',
      sessionEndDate: s.sessionEndDate || '2027-03-31',
      sessionTermStructure: s.sessionTermStructure || 'Annual',
      autoCarryForwardFee: s.autoCarryForwardFee ?? true,
      lockCompletedSessions: s.lockCompletedSessions ?? false,
      erpVersion: s.erpVersion || 'v1.0',
      phone: s.phone || '',
      smsSenderNumber: s.smsSenderNumber || '',
      upiId: s.upiId || '',
      email: s.email || '',
      principalName: s.principalName || '',
      receiptPrefix: s.receiptPrefix || '',
      udiseCode: s.udiseCode || '',
      largeTitleImage: s.largeTitleImage || '',
      smallTitleImage: s.smallTitleImage || '',
      phonepeMerchantName: s.phonepeMerchantName || '',
      phonepeNumber: s.phonepeNumber || '',
      admissionEnquiryFee: String(s.admissionEnquiryFee ?? 200),
      enableEnquiryPayment: s.enableEnquiryPayment ?? true,
    });
  }, [data.Settings]);

  // Session switcher and modal state
  const [showAddSessionModal, setShowAddSessionModal] = useState(false);
  const [newSessionName, setNewSessionName] = useState('');
  const [newSessionStartDate, setNewSessionStartDate] = useState('');
  const [newSessionEndDate, setNewSessionEndDate] = useState('');
  const [newSessionTerm, setNewSessionTerm] = useState<'Annual' | '2 Semesters' | '3 Terms' | '4 Quarters'>('Annual');
  const [newSessionSetActive, setNewSessionSetActive] = useState(true);
  const [sessionSwitching, setSessionSwitching] = useState<string | null>(null);

  const defaultSessionsList = useMemo(() => [
    { id: '2024-2025', name: '2024–2025', startDate: '2024-04-01', endDate: '2025-03-31', status: 'Archived' as const, termStructure: 'Annual' as const },
    { id: '2025-2026', name: '2025–2026', startDate: '2025-04-01', endDate: '2026-03-31', status: 'Archived' as const, termStructure: 'Annual' as const },
    { id: '2026-2027', name: '2026–2027', startDate: '2026-04-01', endDate: '2027-03-31', status: 'Active' as const, termStructure: 'Annual' as const, isDefault: true },
    { id: '2027-2028', name: '2027–2028', startDate: '2027-04-01', endDate: '2028-03-31', status: 'Upcoming' as const, termStructure: 'Annual' as const },
  ], []);

  const activeSessionsList = useMemo(() => {
    const list = data.Settings?.sessionsList;
    if (list && Array.isArray(list) && list.length > 0) return list;
    return defaultSessionsList;
  }, [data.Settings?.sessionsList, defaultSessionsList]);

  const handleSwitchSession = async (targetSession: string) => {
    setBusy(true);
    setSessionSwitching(targetSession);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ message: string; state: Partial<ErpDatabase> }>(
        '/api/settings/session/switch',
        { method: 'POST', body: JSON.stringify({ session: targetSession }) },
        token
      );
      onStateUpdate(res.state);
      setSchoolForm((prev) => ({ ...prev, session: targetSession }));
      setMsg(`Academic session switched to ${targetSession}. Fee receipt registers, class demands, and rosters are synchronized.`);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to switch academic session.');
    } finally {
      setBusy(false);
      setSessionSwitching(null);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessionName.trim()) {
      setErr('Please specify a session title (e.g. 2027–2028).');
      return;
    }
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ message: string; state: Partial<ErpDatabase> }>(
        '/api/settings/session/create',
        {
          method: 'POST',
          body: JSON.stringify({
            name: newSessionName.trim(),
            startDate: newSessionStartDate || undefined,
            endDate: newSessionEndDate || undefined,
            termStructure: newSessionTerm,
            setAsActive: newSessionSetActive,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      if (newSessionSetActive) {
        setSchoolForm((prev) => ({
          ...prev,
          session: newSessionName.trim(),
          sessionStartDate: newSessionStartDate || prev.sessionStartDate,
          sessionEndDate: newSessionEndDate || prev.sessionEndDate,
        }));
      }
      setShowAddSessionModal(false);
      setNewSessionName('');
      setNewSessionStartDate('');
      setNewSessionEndDate('');
      setMsg(`New academic session "${newSessionName}" created successfully.`);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to create academic session.');
    } finally {
      setBusy(false);
    }
  };

  // Password management
  const [ownPass, setOwnPass] = useState({ currentPassword: '', newPassword: '' });
  const [resetTargetId, setResetTargetId] = useState(data.Users?.[1]?.id || '');
  const [resetNewPass, setResetNewPass] = useState('');

  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);
  const [demoMode, setDemoMode] = useState<'all_classes' | 'single_class'>('all_classes');
  const [demoClass, setDemoClass] = useState(classNames[0] || 'Nursery');
  const [demoPerClass, setDemoPerClass] = useState('3');
  const [copiedShareKey, setCopiedShareKey] = useState<string | null>(null);
  const [appIconBusy, setAppIconBusy] = useState(false);
  const [waBroadcastBusy, setWaBroadcastBusy] = useState<'all_parents' | 'all_teachers' | null>(null);
  const [playStoreMeta, setPlayStoreMeta] = useState<{
    subdomain: string;
    appIconUrl?: string;
    hasCustomAppIcon?: boolean;
    apps: {
      parent: {
        appName: string;
        packageName: string;
        publishStatus: string;
        playStoreUrl: string;
        startUrl: string;
      };
      teacher: {
        appName: string;
        packageName: string;
        publishStatus: string;
        playStoreUrl: string;
        startUrl: string;
      };
    };
  } | null>(null);
  const [appQrCodes, setAppQrCodes] = useState<{ parent: string; teacher: string }>({
    parent: '',
    teacher: '',
  });

  const refreshPlayStoreMeta = () => {
    if (!isAdmin) return;
    const schoolParam = user.schoolId ? `?school=${encodeURIComponent(user.schoolId)}` : '';
    apiRequest<{
      subdomain: string;
      appIconUrl?: string;
      hasCustomAppIcon?: boolean;
      apps: {
        parent: { appName: string; packageName: string; publishStatus: string; playStoreUrl: string; startUrl: string };
        teacher: { appName: string; packageName: string; publishStatus: string; playStoreUrl: string; startUrl: string };
      };
    }>(`/api/apps/playstore-status${schoolParam}`)
      .then((res) => {
        setPlayStoreMeta(res);
      })
      .catch(() => {
        setPlayStoreMeta(null);
      });
  };

  useEffect(() => {
    if (!isAdmin || tab !== 'apprelease') return;
    refreshPlayStoreMeta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, tab, user.schoolId]);

  const handleSaveCustomAppIcon = async (iconValue: string) => {
    setAppIconBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/settings/app-icon',
        { method: 'PUT', body: JSON.stringify({ appIconImage: iconValue }) },
        token
      );
      onStateUpdate(res.state);
      refreshPlayStoreMeta();
      setMsg(iconValue ? 'App logo updated for Parent & Teacher apps.' : 'Reset app logo to default.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Unable to save app logo.');
    } finally {
      setAppIconBusy(false);
    }
  };

  const handleBroadcastAppLinkApi = async (
    audience: 'all_parents' | 'all_teachers',
    shareText: string
  ) => {
    setWaBroadcastBusy(audience);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{
        sentCount: number;
        total: number;
        state: Partial<ErpDatabase>;
      }>(
        '/api/whatsapp/broadcast',
        {
          method: 'POST',
          body: JSON.stringify({
            audience,
            message: shareText,
            category: 'App Link',
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg(
        `App link broadcast via WhatsApp API: delivered to ${res.sentCount}/${res.total} ${
          audience === 'all_parents' ? 'parents' : 'teachers'
        }.`
      );
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Unable to send WhatsApp API broadcast.');
    } finally {
      setWaBroadcastBusy(null);
    }
  };

  const schoolShareSlug = playStoreMeta?.subdomain || user.schoolId || '';
  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const parentDirectUrl =
    playStoreMeta?.apps.parent.playStoreUrl && playStoreMeta.apps.parent.publishStatus === 'Published'
      ? playStoreMeta.apps.parent.playStoreUrl
      : `${originUrl}${playStoreMeta?.apps.parent.startUrl || (schoolShareSlug ? `/?school=${encodeURIComponent(schoolShareSlug)}&role=parent&portal=login` : '/?role=parent&portal=login')}`;
  const teacherDirectUrl =
    playStoreMeta?.apps.teacher.playStoreUrl && playStoreMeta.apps.teacher.publishStatus === 'Published'
      ? playStoreMeta.apps.teacher.playStoreUrl
      : `${originUrl}${playStoreMeta?.apps.teacher.startUrl || (schoolShareSlug ? `/?school=${encodeURIComponent(schoolShareSlug)}&role=teacher&portal=login` : '/?role=teacher&portal=login')}`;

  useEffect(() => {
    if (!isAdmin || tab !== 'apprelease') return;
    let active = true;
    Promise.all([
      QRCode.toDataURL(parentDirectUrl, { width: 140, margin: 1 }).catch(() => ''),
      QRCode.toDataURL(teacherDirectUrl, { width: 140, margin: 1 }).catch(() => ''),
    ]).then(([pQr, tQr]) => {
      if (active) setAppQrCodes({ parent: pQr, teacher: tQr });
    });
    return () => {
      active = false;
    };
  }, [isAdmin, tab, parentDirectUrl, teacherDirectUrl]);

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleDownloadJsonBackup = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<Record<string, unknown>>('/api/backup/export', {}, token);
      const rawSchool = String((res.school as string) || data.Settings?.schoolName || 'School_ERP');
      const schoolSlug =
        rawSchool
          .replace(/[^a-zA-Z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 48) || 'School_ERP';
      const dateStamp = new Date().toISOString().slice(0, 10);
      const filename = `${schoolSlug}_Database_Backup_${dateStamp}.json`;
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
      downloadBlob(blob, filename);
      setMsg(`Database backup exported (${filename}).`);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Backup export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadCsvZip = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ database: ErpDatabase }>('/api/backup/export', {}, token);
      const zip = new JSZip();
      const db = res.database;
      for (const sheetName of SHEET_NAMES_25) {
        const val = db[sheetName as keyof ErpDatabase];
        if (Array.isArray(val)) {
          zip.file(`${sheetName}.csv`, toCsv(val as unknown as Record<string, unknown>[]));
        } else if (val && typeof val === 'object') {
          zip.file(`${sheetName}.csv`, toCsv([val as unknown as Record<string, unknown>]));
        }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `DAH_25_Sheets_CSV_${new Date().toISOString().slice(0, 10)}.zip`);
      setMsg('Downloaded Excel-compatible CSV archive for all 25 sheets.');
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'CSV export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/backup/restore',
        { method: 'POST', body: JSON.stringify({ database: parsed.database || parsed }) },
        token
      );
      onStateUpdate(res.state);
      setMsg('Database restored successfully from backup file.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Invalid backup file.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleClearDemoData = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/system/clear-demo-data',
        { method: 'POST' },
        token
      );
      onStateUpdate(res.state);
      setConfirmClearDemo(false);
      setMsg('All demo classes, students, staff, fee, attendance, exam, and accounting records have been cleared. School settings and admin login were preserved.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to clear data.');
    } finally {
      setBusy(false);
    }
  };

  const handleSeedDemoData = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{
        seededStudentsCount?: number;
        seededClasses?: string[];
        state: Partial<ErpDatabase>;
      }>(
        '/api/system/seed-demo-data',
        {
          method: 'POST',
          body: JSON.stringify({
            mode: demoMode,
            className: demoMode === 'single_class' ? demoClass : undefined,
            studentsPerClass: Number(demoPerClass) || 3,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      const clsCount = res.seededClasses?.length || 1;
      const stuCount = res.seededStudentsCount || 0;
      setMsg(
        `Seeded ${stuCount} class-wise demo student(s) across ${clsCount} class(es) (${res.seededClasses?.join(', ') || demoClass}) with parents, fee structure, demands, attendance & sample receipts.`
      );
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to seed demo data.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadGasZip = async () => {
    const zip = new JSZip();
    gasFiles.forEach((f) => zip.file(f.filename, f.code));
    const blob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(blob, 'Dream_Academy_Hazirhat_GAS_ERP.zip');
    setMsg('Downloaded complete 12-file Google Apps Script Web App source bundle.');
  };

  const handleDownloadLaravelZip = async () => {
    const zip = new JSZip();
    laravelFiles.forEach((f) => zip.file(f.filename, f.code));
    const rawSchool = String(data.Settings?.schoolName || 'School_ERP');
    const schoolSlug =
      rawSchool
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40) || 'School_ERP';
    const blob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(blob, `${schoolSlug}_PHP_Laravel_11_ERP.zip`);
    setMsg(`Downloaded complete PHP Laravel 11 + MySQL starter bundle (${laravelFiles.length} files).`);
  };

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/settings',
        { method: 'PUT', body: JSON.stringify(schoolForm) },
        token
      );
      onStateUpdate(res.state);
      setMsg('School profile settings updated.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await apiRequest(
        '/api/auth/change-password',
        { method: 'POST', body: JSON.stringify(ownPass) },
        token
      );
      setOwnPass({ currentPassword: '', newPassword: '' });
      setMsg('Your password has been updated.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Password change failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/users/reset-password',
        { method: 'POST', body: JSON.stringify({ userId: resetTargetId, newPassword: resetNewPass }) },
        token
      );
      onStateUpdate(res.state);
      setResetNewPass('');
      setMsg('Portal user password updated.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to reset user password.');
    } finally {
      setBusy(false);
    }
  };

  const activeGasObj = gasFiles.find((f) => f.filename === selectedGasFile) || gasFiles[0];
  const activeLaravelObj = laravelFiles.find((f) => f.filename === selectedLaravelFile) || laravelFiles[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setTab('backup')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'backup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Backup & Sync
            </button>
            <button
              type="button"
              onClick={() => setTab('gas')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'gas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Google Apps Script Source (12 Files)
            </button>
            <button
              type="button"
              onClick={() => setTab('laravel')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap flex items-center gap-1.5 ${
                tab === 'laravel'
                  ? 'bg-rose-700 text-white shadow-sm font-semibold'
                  : 'text-rose-800 bg-rose-50/80 hover:bg-rose-100'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>PHP Laravel Export ({laravelFiles.length} Files)</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('school')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'school' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              School Settings
            </button>
            <button
              type="button"
              onClick={() => setTab('session')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                tab === 'session'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'text-amber-900 bg-amber-50/80 hover:bg-amber-100'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-amber-500" />
              <span>Session Setting</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('phonepe')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                tab === 'phonepe'
                  ? 'bg-blue-700 text-white shadow-sm font-semibold'
                  : 'text-slate-700 hover:bg-slate-200/70 font-medium'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Indian Payment Gateways</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('push')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap flex items-center gap-1.5 ${
                tab === 'push'
                  ? 'bg-indigo-700 text-white shadow-sm font-semibold'
                  : 'text-indigo-800 hover:bg-indigo-50 font-medium'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Push Notifications</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('whatsapp')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap flex items-center gap-1.5 ${
                tab === 'whatsapp'
                  ? 'bg-emerald-700 text-white shadow-sm font-semibold'
                  : 'text-emerald-800 hover:bg-emerald-50 font-medium'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>WhatsApp API</span>
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
            tab === 'users' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Account & Passwords
        </button>
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setTab('deleted')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap flex items-center gap-1.5 ${
                tab === 'deleted' ? 'bg-rose-700 text-white shadow-sm' : 'text-rose-700 hover:bg-rose-50'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Deleted Data Record</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Audit Log
            </button>
            <button
              type="button"
              onClick={() => setTab('apprelease')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap flex items-center gap-1.5 ${
                tab === 'apprelease'
                  ? 'bg-blue-700 text-white shadow-sm font-semibold'
                  : 'text-blue-800 hover:bg-blue-50 font-medium'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Release &amp; Share Apps</span>
            </button>
          </>
        )}
        </div>
        {isAdmin && (
          <button
            type="button"
            disabled={busy}
            onClick={handleDownloadJsonBackup}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-sm disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{busy ? 'Exporting Backup...' : 'Download Database Backup'}</span>
          </button>
        )}
      </div>

      {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{err}</div>}

      {/* BACKUP & SYNC */}
      {tab === 'backup' && isAdmin && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                  <Database className="w-4 h-4 text-blue-700" />
                  <span>25-Sheet Database Backup, Local Export & Synchronisation</span>
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  Note: Cloud-hosted Google Apps Script Web Apps require active internet access to communicate with Google Sheets and Drive.
                  For offline continuity at the school office, download local CSV/Excel or JSON snapshots regularly and restore whenever needed.
                  Duplicate fee receipts are blocked via transaction idempotency keys.
                </p>
              </div>
              <div className="text-right text-[11px] font-mono text-slate-500 shrink-0">
                Last Sync: {formatDateIN(data.Settings?.lastSyncAt)}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadCsvZip}
                className="flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
              >
                <Download className="w-4 h-4" />
                <span>Download 25-Sheet CSV / Excel ZIP</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadJsonBackup}
                className="flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{busy ? 'Exporting Backup...' : 'Download Database Backup'}</span>
              </button>

              <label className="flex items-center justify-center gap-2 py-3 px-4 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>Restore from JSON Backup</span>
                <input type="file" accept=".json" onChange={handleRestoreJson} className="hidden" />
              </label>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h4 className="font-display text-sm font-bold text-slate-900 mb-3">
              Initialized 25 Database Tables / Google Sheets Schema
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              {SHEET_NAMES_25.map((sheet, idx) => {
                const raw = data[sheet as keyof ErpDatabase];
                const count = Array.isArray(raw) ? raw.length : 1;
                return (
                  <div key={sheet} className="p-2.5 rounded border border-slate-200 bg-slate-50 flex justify-between">
                    <span className="font-medium text-slate-800">
                      {idx + 1}. {sheet}
                    </span>
                    <span className="font-mono text-slate-500">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h4 className="font-display text-sm font-bold text-slate-900">
                  Add Class-Wise Demo Data
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  Populate realistic students, parents, fee structures, monthly fee demands (Apr–Dec), attendance, and sample receipts either across all classes or for a specific class.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleSeedDemoData}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Add Class-Wise Demo Data</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Scope</label>
                <select
                  value={demoMode}
                  onChange={(e) => setDemoMode(e.target.value as 'all_classes' | 'single_class')}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all_classes">All Classes (Class-Wise Batch)</option>
                  <option value="single_class">Single Selected Class</option>
                </select>
              </div>
              {demoMode === 'single_class' && (
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Target Class</label>
                  <select
                    value={demoClass}
                    onChange={(e) => setDemoClass(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {classNames.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Students per Class</label>
                <select
                  value={demoPerClass}
                  onChange={(e) => setDemoPerClass(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="2">2 Students / Class</option>
                  <option value="3">3 Students / Class</option>
                  <option value="5">5 Students / Class</option>
                  <option value="8">8 Students / Class</option>
                  <option value="10">10 Students / Class</option>
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white border border-red-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h4 className="font-display text-sm font-bold text-slate-900">
                Reset / Clear All Demo &amp; Transactional Data
              </h4>
              <p className="text-xs text-slate-600 mt-1">
                Deletes all demo classes, subjects, fee structures, students, teachers, parents, fee demands/receipts, attendance, exams, marks, salaries, expenses, notices, and certificates while keeping School Settings and your Administrator account.
              </p>
            </div>
            {!confirmClearDemo ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmClearDemo(true)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-300 bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All Data</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleClearDemoData}
                  className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 whitespace-nowrap"
                >
                  Confirm Delete All Records
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmClearDemo(false)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* GOOGLE APPS SCRIPT 12-FILE BUNDLE */}
      {tab === 'gas' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                <Code2 className="w-4 h-4 text-blue-700" />
                <span>Google Apps Script Web App Deployment Source (12 Modules)</span>
              </h3>
              <p className="text-xs text-slate-500">
                Ready for script.google.com — includes automatic 25-sheet initialization, Drive PDF generation & backup.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadGasZip}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download All 12 GAS Files (.zip)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-3 border-r border-slate-200 divide-y divide-slate-100">
              {gasFiles.map((f) => (
                <button
                  key={f.filename}
                  type="button"
                  onClick={() => setSelectedGasFile(f.filename)}
                  className={`w-full text-left px-4 py-3 text-xs transition-colors ${
                    selectedGasFile === f.filename ? 'bg-blue-50 text-blue-800 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-mono">{f.filename}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{f.description}</div>
                </button>
              ))}
            </div>

            <div className="lg:col-span-9 p-4 bg-slate-950 text-slate-100">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
                <span className="font-mono text-xs text-slate-300">{activeGasObj.filename}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(activeGasObj.code);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-white"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copied ? 'Copied!' : 'Copy Code'}</span>
                </button>
              </div>
              <pre className="text-[11px] font-mono overflow-x-auto max-h-[500px] leading-relaxed">
                <code>{activeGasObj.code}</code>
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* PHP LARAVEL 11 + MYSQL CONVERSION BUNDLE */}
      {tab === 'laravel' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                <Code2 className="w-4 h-4 text-rose-700" />
                <span>PHP Laravel 11 + MySQL School ERP Export ({laravelFiles.length} Modules)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Includes MySQL schema migration, Eloquent models, Fixed/% Monthly Fee Discount service, REST API &amp; A4 Blade templates (Exam Schedule 4/A4, Demand Slip 4/A4, Desk Slip 8/A4), plus <code className="font-mono text-rose-700">php artisan erp:import-backup</code>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadJsonBackup}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON Data First</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadLaravelZip}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PHP Laravel Project (.zip)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-4 border-r border-slate-200 divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
              {laravelFiles.map((f) => (
                <button
                  key={f.filename}
                  type="button"
                  onClick={() => setSelectedLaravelFile(f.filename)}
                  className={`w-full text-left px-4 py-3 text-xs transition-colors ${
                    selectedLaravelFile === f.filename ? 'bg-rose-50 text-rose-900 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-mono break-all">{f.filename}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{f.description}</div>
                </button>
              ))}
            </div>

            <div className="lg:col-span-8 p-4 bg-slate-950 text-slate-100">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
                <span className="font-mono text-xs text-slate-300">{activeLaravelObj.filename}</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(activeLaravelObj.code);
                    setLaravelCopied(true);
                    setTimeout(() => setLaravelCopied(false), 1800);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-white cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{laravelCopied ? 'Copied!' : 'Copy Code'}</span>
                </button>
              </div>
              <pre className="text-[11px] font-mono overflow-x-auto max-h-[500px] leading-relaxed">
                <code>{activeLaravelObj.code}</code>
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* SCHOOL SETTINGS */}
      {tab === 'school' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleSaveSchool} className="lg:col-span-12 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900">School Profile Settings</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">School Name</label>
                <input
                  type="text"
                  value={schoolForm.schoolName}
                  onChange={(e) => setSchoolForm({ ...schoolForm, schoolName: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={schoolForm.address}
                  onChange={(e) => setSchoolForm({ ...schoolForm, address: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Academic Session</label>
                <input
                  type="text"
                  value={schoolForm.session}
                  onChange={(e) => setSchoolForm({ ...schoolForm, session: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Principal Name</label>
                <input
                  type="text"
                  value={schoolForm.principalName}
                  onChange={(e) => setSchoolForm({ ...schoolForm, principalName: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={schoolForm.phone}
                  onChange={(e) => setSchoolForm({ ...schoolForm, phone: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  SMS / WhatsApp Sender Mobile No.
                </label>
                <input
                  type="tel"
                  value={schoolForm.smsSenderNumber}
                  onChange={(e) => setSchoolForm({ ...schoolForm, smsSenderNumber: e.target.value })}
                  placeholder="e.g. 9864078312 or +91 98640 78312"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Saved school sender/helpline number included in fee receipts &amp; due SMS.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">UDISE Code</label>
                <input
                  type="text"
                  value={schoolForm.udiseCode}
                  onChange={(e) => setSchoolForm({ ...schoolForm, udiseCode: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={schoolForm.email}
                  onChange={(e) => setSchoolForm({ ...schoolForm, email: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  School UPI ID (for Fee QR Code)
                </label>
                <input
                  type="text"
                  value={schoolForm.upiId}
                  onChange={(e) => setSchoolForm({ ...schoolForm, upiId: e.target.value })}
                  placeholder="e.g. 9864078312@ybl"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            {/* School Logo & Title Images (Auto-fit across Sidebar, Receipts, ID Cards, Admit Cards, Marksheets & Website) */}
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-blue-700" />
                    <span>School Logo &amp; Title Image (Applies Everywhere)</span>
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Upload your school crest/logo or title banner. Uploaded files are auto-resized and fitted cleanly across the sidebar, login page, public website, fee receipts, ID cards, admit cards, marksheets, and reports.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Small Format / Primary Logo */}
                <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">School Logo (Crest / Square Icon)</span>
                    {schoolForm.smallTitleImage && (
                      <button
                        type="button"
                        onClick={() => setSchoolForm({ ...schoolForm, smallTitleImage: '' })}
                        className="text-[11px] text-rose-600 hover:underline font-medium"
                      >
                        Reset to Default
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-14 h-14 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                      <img
                        src={getSchoolLogoUrl(schoolForm)}
                        alt="School Logo Preview"
                        className="w-full h-full object-contain"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Logo File</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            try {
                              setErr('');
                              const dataUrl = await optimizeImageFileToDataUrl(file, {
                                maxWidth: 360,
                                maxHeight: 360,
                                quality: 0.9,
                              });
                              setSchoolForm((prev) => ({ ...prev, smallTitleImage: dataUrl }));
                              setMsg('Logo fitted and ready — click "Save School Settings" to apply everywhere.');
                            } catch (error: unknown) {
                              setErr(error instanceof Error ? error.message : 'Unable to process image.');
                            }
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        value={schoolForm.smallTitleImage}
                        onChange={(e) => setSchoolForm({ ...schoolForm, smallTitleImage: e.target.value })}
                        placeholder="Or paste image URL (https://...)"
                        className="w-full px-2.5 py-1.5 text-[11px] border border-slate-300 rounded bg-white font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* Large Format / Title Banner */}
                <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-800">Large Title Image / Header Banner (Optional)</span>
                    {schoolForm.largeTitleImage && (
                      <button
                        type="button"
                        onClick={() => setSchoolForm({ ...schoolForm, largeTitleImage: '' })}
                        className="text-[11px] text-rose-600 hover:underline font-medium"
                      >
                        Clear Banner
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-24 h-14 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                      {schoolForm.largeTitleImage ? (
                        <img
                          src={schoolForm.largeTitleImage}
                          alt="Title Banner Preview"
                          className="w-full h-full object-contain"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="text-[10px] text-slate-400 text-center">No Banner</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-semibold cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Banner File</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            try {
                              setErr('');
                              const dataUrl = await optimizeImageFileToDataUrl(file, {
                                maxWidth: 960,
                                maxHeight: 280,
                                quality: 0.88,
                              });
                              setSchoolForm((prev) => ({ ...prev, largeTitleImage: dataUrl }));
                              setMsg('Banner fitted and ready — click "Save School Settings" to apply everywhere.');
                            } catch (error: unknown) {
                              setErr(error instanceof Error ? error.message : 'Unable to process banner.');
                            }
                          }}
                        />
                      </label>
                      <input
                        type="text"
                        value={schoolForm.largeTitleImage}
                        onChange={(e) => setSchoolForm({ ...schoolForm, largeTitleImage: e.target.value })}
                        placeholder="Or paste banner image URL (https://...)"
                        className="w-full px-2.5 py-1.5 text-[11px] border border-slate-300 rounded bg-white font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              Save School Settings
            </button>
          </form>
        </div>
      )}

      {/* SESSION SETTING & ERP VERSION 1.0 */}
      {tab === 'session' && isAdmin && (
        <div className="space-y-6">
          {/* ERP Version 1.0 & Master Session Banner */}
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-950 text-white rounded-xl p-6 shadow-md border border-indigo-900/50 relative overflow-hidden">
            <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 border border-blue-400/30 text-xs font-bold tracking-wide uppercase">
                    <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                    ERP Version 1.0 (Enterprise Release)
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[11px] font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    Production Core Stable
                  </span>
                </div>
                <h2 className="text-2xl font-bold font-display tracking-tight text-white flex items-center gap-2.5">
                  <Calendar className="w-6 h-6 text-amber-400" />
                  <span>Academic Session Setting</span>
                </h2>
                <p className="text-slate-300 text-xs max-w-2xl leading-relaxed">
                  Manage active school academic sessions, session transition dates, automatic fee carry-forward rules, and session-specific fee receipts and rosters across ERP Version 1.0.
                </p>
              </div>

              {/* Active Session Status Box */}
              <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-xl p-4 text-center min-w-[200px] shrink-0">
                <div className="text-[11px] font-semibold tracking-wider text-amber-300 uppercase">ACTIVE SESSION</div>
                <div className="text-2xl font-black font-mono tracking-tight text-white mt-0.5">
                  {schoolForm.session || '2026–2027'}
                </div>
                <div className="text-[11px] text-slate-300 mt-1">
                  {schoolForm.sessionStartDate ? formatDateIN(schoolForm.sessionStartDate) : '01 Apr 2026'} —{' '}
                  {schoolForm.sessionEndDate ? formatDateIN(schoolForm.sessionEndDate) : '31 Mar 2027'}
                </div>
              </div>
            </div>

            {/* Quick KPI stats synced with this session */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-white/10 text-xs">
              <div className="bg-black/20 rounded-lg p-3">
                <div className="text-slate-400 text-[11px]">Enrolled Students</div>
                <div className="text-lg font-bold font-mono text-white mt-0.5">
                  {(data.Students || []).filter((s) => s.status !== 'Discontinued').length} Active
                </div>
              </div>
              <div className="bg-black/20 rounded-lg p-3">
                <div className="text-slate-400 text-[11px]">Academic Classes</div>
                <div className="text-lg font-bold font-mono text-white mt-0.5">{classNames.length} Classes</div>
              </div>
              <div className="bg-black/20 rounded-lg p-3">
                <div className="text-slate-400 text-[11px]">Fee Receipts Book</div>
                <div className="text-lg font-bold font-mono text-white mt-0.5">
                  {(data.FeeCollection || []).length} Receipts
                </div>
              </div>
              <div className="bg-black/20 rounded-lg p-3">
                <div className="text-slate-400 text-[11px]">ERP Version Core</div>
                <div className="text-lg font-bold font-mono text-emerald-400 mt-0.5">v1.0.4-LTS</div>
              </div>
            </div>
          </div>

          {/* Active Session Configuration Form */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-600" />
                  <span>Active Session Configuration</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  All generated fee receipts, demand slips, student ledgers, and class report cards default to this academic year.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddSessionModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add New Session</span>
              </button>
            </div>

            <form onSubmit={handleSaveSchool} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Academic Session Title <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={schoolForm.session}
                    onChange={(e) => setSchoolForm({ ...schoolForm, session: e.target.value })}
                    placeholder="e.g. 2026–2027"
                    className="w-full px-3 py-2 text-xs font-mono font-semibold border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                    required
                  />
                  <p className="text-[11px] text-slate-500 mt-1">Format: YYYY–YYYY (e.g. 2026–2027)</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Session Start Date</label>
                  <input
                    type="date"
                    value={schoolForm.sessionStartDate}
                    onChange={(e) => setSchoolForm({ ...schoolForm, sessionStartDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">Official start date of classes (e.g. 01 Apr 2026)</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Session End Date</label>
                  <input
                    type="date"
                    value={schoolForm.sessionEndDate}
                    onChange={(e) => setSchoolForm({ ...schoolForm, sessionEndDate: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">Session conclusion &amp; rollover date (e.g. 31 Mar 2027)</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Term / Examination System Structure
                  </label>
                  <select
                    value={schoolForm.sessionTermStructure}
                    onChange={(e) => setSchoolForm({ ...schoolForm, sessionTermStructure: e.target.value as any })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 bg-white"
                  >
                    <option value="Annual">Annual Academic System (12 Months, Apr to Mar)</option>
                    <option value="2 Semesters">Semester System (Semester 1 &amp; Semester 2)</option>
                    <option value="3 Terms">Trimester System (Term 1, Term 2 &amp; Term 3)</option>
                    <option value="4 Quarters">Quarterly System (Q1, Q2, Q3 &amp; Q4)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ERP Platform Version Tag
                  </label>
                  <input
                    type="text"
                    value={schoolForm.erpVersion}
                    onChange={(e) => setSchoolForm({ ...schoolForm, erpVersion: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-slate-50 text-slate-700 font-semibold"
                    readOnly
                  />
                </div>
              </div>

              {/* Session Automation Rules */}
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  Session Progression &amp; Accounting Rules
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={schoolForm.autoCarryForwardFee}
                      onChange={(e) => setSchoolForm({ ...schoolForm, autoCarryForwardFee: e.target.checked })}
                      className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-slate-900">Auto Carry Forward Pending Fees</div>
                      <div className="text-slate-500 text-[11px] mt-0.5">
                        When switching or rolling over sessions, automatically carry over unpaid student balances as Opening Dues.
                      </div>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={schoolForm.lockCompletedSessions}
                      onChange={(e) => setSchoolForm({ ...schoolForm, lockCompletedSessions: e.target.checked })}
                      className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                    />
                    <div className="text-xs">
                      <div className="font-semibold text-slate-900">Lock Past Session Attendance &amp; Marks</div>
                      <div className="text-slate-500 text-[11px] mt-0.5">
                        Prevent modification of examination scores and attendance registers belonging to archived historical sessions.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-xs flex items-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{busy ? 'Saving...' : 'Save Session Setting'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Academic Sessions Directory & 1-Click Switcher */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-700" />
                  <span>Academic Sessions Directory &amp; 1-Click Switcher</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click &quot;Switch to this Session&quot; to switch the active operational year across the whole ERP without losing any historical data.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-700 uppercase font-bold text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Session Title</th>
                    <th className="px-4 py-3">Academic Duration</th>
                    <th className="px-4 py-3">Term System</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeSessionsList.map((item) => {
                    const isActive = item.name === schoolForm.session || item.id === schoolForm.session;
                    return (
                      <tr key={item.id} className={isActive ? 'bg-amber-50/50 font-medium' : 'hover:bg-slate-50/50'}>
                        <td className="px-4 py-3">
                          <div className="font-bold font-mono text-slate-900 flex items-center gap-2">
                            <span>{item.name}</span>
                            {isActive && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-900 border border-amber-300 text-[10px] font-bold">
                                Current Active
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600">
                          {item.startDate ? formatDateIN(item.startDate) : '01 Apr'} —{' '}
                          {item.endDate ? formatDateIN(item.endDate) : '31 Mar'}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{item.termStructure || 'Annual'}</td>
                        <td className="px-4 py-3">
                          {isActive ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold text-[11px]">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                              Active
                            </span>
                          ) : item.status === 'Archived' ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium text-[11px]">
                              Archived
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 font-medium text-[11px]">
                              Upcoming
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isActive ? (
                            <span className="text-amber-800 font-semibold text-xs flex items-center justify-end gap-1">
                              <Check className="w-3.5 h-3.5 text-amber-600" />
                              Active Operational
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busy && sessionSwitching === item.name}
                              onClick={() => handleSwitchSession(item.name)}
                              className="px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {busy && sessionSwitching === item.name ? 'Switching...' : 'Switch to this Session'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Modal / Add Session Dialog */}
          {showAddSessionModal && (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                    <CalendarCheck className="w-4 h-4 text-amber-600" />
                    <span>Create New Academic Session</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddSessionModal(false)}
                    className="p-1 rounded text-slate-400 hover:text-slate-600 text-sm font-bold"
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleCreateSession} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Academic Session Name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={newSessionName}
                      onChange={(e) => setNewSessionName(e.target.value)}
                      placeholder="e.g. 2027–2028"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-semibold"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Start Date</label>
                      <input
                        type="date"
                        value={newSessionStartDate}
                        onChange={(e) => setNewSessionStartDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">End Date</label>
                      <input
                        type="date"
                        value={newSessionEndDate}
                        onChange={(e) => setNewSessionEndDate(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Term Structure</label>
                    <select
                      value={newSessionTerm}
                      onChange={(e) => setNewSessionTerm(e.target.value as any)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Annual">Annual (Apr – Mar)</option>
                      <option value="2 Semesters">2 Semesters</option>
                      <option value="3 Terms">3 Trimesters</option>
                      <option value="4 Quarters">4 Quarters</option>
                    </select>
                  </div>

                  <label className="flex items-center gap-2 pt-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newSessionSetActive}
                      onChange={(e) => setNewSessionSetActive(e.target.checked)}
                      className="rounded text-amber-600 focus:ring-amber-500"
                    />
                    <span className="font-semibold text-slate-800">Set as Active Academic Session immediately</span>
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowAddSessionModal(false)}
                      className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-medium hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold shadow-xs"
                    >
                      {busy ? 'Creating...' : 'Create Session'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ERP Version 1.0 Enterprise Architecture & Verified Modules Matrix */}
          <div className="bg-slate-900 text-white border border-slate-800 rounded-xl p-6 shadow-md space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="font-display text-sm font-bold text-white tracking-wide">
                    School ERP Version 1.0 System Architecture &amp; Verified Modules
                  </h3>
                  <p className="text-slate-400 text-xs mt-0.5">
                    Official enterprise release specification. All 24 core modules and mobile synchronizers active.
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-mono font-bold">
                ERP Version 1.0.4-LTS
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs pt-1">
              <div className="bg-slate-800/80 border border-slate-700/60 rounded-lg p-3 space-y-1">
                <div className="text-emerald-400 font-bold flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>Fee Management &amp; Ledger</span>
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  Fee collection by student ID, demand slips, automated fee receipts, UPI QR payments, and discount rules.
                </p>
              </div>

              <div className="bg-slate-800/80 border border-slate-700/60 rounded-lg p-3 space-y-1">
                <div className="text-emerald-400 font-bold flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>Student Master &amp; Admissions</span>
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  Auto-admission numbering, class-wise roll sheets, student identity cards, and transfer certificates.
                </p>
              </div>

              <div className="bg-slate-800/80 border border-slate-700/60 rounded-lg p-3 space-y-1">
                <div className="text-emerald-400 font-bold flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>Session Progression &amp; Rollover</span>
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  Academic session switching, carry-forward unpaid balances, and session-locked exam marks and attendance.
                </p>
              </div>

              <div className="bg-slate-800/80 border border-slate-700/60 rounded-lg p-3 space-y-1">
                <div className="text-emerald-400 font-bold flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>Examinations &amp; Marks Sheets</span>
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  Admit cards, exam scheduling, live shareable teacher marks sheets, and automated grade calculation.
                </p>
              </div>

              <div className="bg-slate-800/80 border border-slate-700/60 rounded-lg p-3 space-y-1">
                <div className="text-emerald-400 font-bold flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>Multi-Portal Self-Service</span>
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  Dedicated self-service portals for Administrators, Teachers, Parents, and Students with role-based access.
                </p>
              </div>

              <div className="bg-slate-800/80 border border-slate-700/60 rounded-lg p-3 space-y-1">
                <div className="text-emerald-400 font-bold flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  <span>Mobile APK &amp; WhatsApp Cloud</span>
                </div>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  Direct Android APK installation, PWA mobile compliance, and automated WhatsApp payment/receipt alerts.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INDIAN PAYMENT GATEWAYS CONFIGURATION */}
      {tab === 'phonepe' && isAdmin && (
        <IndianPaymentGatewaysSettings
          data={data}
          token={token}
          onStateUpdate={onStateUpdate}
          onFeedback={(successMsg, errMsg) => {
            setMsg(successMsg);
            setErr(errMsg || '');
          }}
        />
      )}

      {/* PASSWORD & USER PORTAL ACCOUNTS */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleChangeOwnPassword} className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-700" />
              <span>Change My Password</span>
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Current Password</label>
              <input
                type="password"
                required
                value={ownPass.currentPassword}
                onChange={(e) => setOwnPass({ ...ownPass, currentPassword: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">New Password (min 6 chars)</label>
              <input
                type="password"
                required
                minLength={6}
                value={ownPass.newPassword}
                onChange={(e) => setOwnPass({ ...ownPass, newPassword: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              Update Password
            </button>
          </form>

          {isAdmin && (
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
              <form onSubmit={handleAdminResetPassword} className="p-4 border-b border-slate-200 flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Set / Reset Portal Account Password
                  </label>
                  <select
                    value={resetTargetId}
                    onChange={(e) => setResetTargetId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(data.Users || []).map((u) => (
                      <option key={u.id} value={u.id}>
                        [{u.role.toUpperCase()}] {u.displayName} ({u.username})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Min 6 chars"
                    value={resetNewPass}
                    onChange={(e) => setResetNewPass(e.target.value)}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                >
                  Set Password
                </button>
              </form>

              <div className="max-h-[320px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <th className="py-2 px-4">Role</th>
                      <th className="py-2 px-4">Login ID</th>
                      <th className="py-2 px-4">Display Name</th>
                      <th className="py-2 px-4">Mobile</th>
                      <th className="py-2 px-4">Password Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.Users || []).map((u) => (
                      <tr key={u.id} className="border-b border-slate-100">
                        <td className="py-2 px-4 uppercase font-mono text-[11px]">{u.role}</td>
                        <td className="py-2 px-4 font-mono">{u.username}</td>
                        <td className="py-2 px-4 font-medium">{u.displayName}</td>
                        <td className="py-2 px-4 font-mono">{u.mobile}</td>
                        <td className="py-2 px-4 text-slate-600">
                          {u.passwordHash ? 'Configured' : 'Unclaimed (Mobile Activation Ready)'}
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

      {/* DELETED DATA RECORD */}
      {tab === 'deleted' && isAdmin && <DeletedDataRecordPanel data={data} />}

      {/* AUDIT LOG */}
      {tab === 'audit' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 text-sm font-bold text-slate-900">
            System Security &amp; Audit Trail
          </div>
          <div className="overflow-x-auto max-h-[500px]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-4">Admin / User</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Module</th>
                  <th className="py-2.5 px-4">Details</th>
                </tr>
              </thead>
              <tbody>
                {(data.AuditLog || []).map((log) => (
                  <tr key={log.id} className="border-b border-slate-100">
                    <td className="py-2 px-4 font-mono text-slate-500 whitespace-nowrap">
                      {log.timestamp.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2 px-4 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{log.userName || log.userRole}</div>
                      {log.username && (
                        <div className="text-[11px] font-mono text-blue-700">@{log.username}</div>
                      )}
                    </td>
                    <td className="py-2 px-4 uppercase font-mono text-[11px]">{log.userRole}</td>
                    <td className="py-2 px-4 font-mono font-semibold">{log.action}</td>
                    <td className="py-2 px-4">{log.module}</td>
                    <td className="py-2 px-4 text-slate-700">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* APP RELEASE & SHARE PANEL */}
      {tab === 'apprelease' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-6">
          <div className="border-b border-slate-200 pb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                App Logo, Download Links &amp; Share Center
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Customize your school&apos;s Parent &amp; Teacher Android app logo and share direct download links or QR codes.
              </p>
            </div>
            <span className="bg-slate-100 text-slate-800 border border-slate-200 font-semibold text-xs px-3 py-1 rounded-lg whitespace-nowrap">
              {data.Settings?.schoolName || 'School ERP'} Mobile Apps
            </span>
          </div>

          {/* App Launcher Logo Customizer */}
          {(() => {
            const activeIconSrc = getSchoolAppIconUrl(data.Settings);
            return (
              <div className="border border-slate-200 bg-slate-50/70 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl border border-slate-300 bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                    <img
                      src={activeIconSrc}
                      alt="School Mobile App Logo"
                      className="w-full h-full object-contain rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-slate-900">
                      Parent &amp; Teacher App Logo (Launcher Icon)
                    </h4>
                    <p className="text-xs text-slate-600 max-w-xl">
                      Upload any square PNG/JPG logo. It automatically updates the installed Android home screen icon, Web App Manifest, and Super Admin&apos;s Google Play Store build pack.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold text-xs cursor-pointer whitespace-nowrap transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{appIconBusy ? 'Saving...' : 'Change App Logo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      disabled={appIconBusy}
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          setAppIconBusy(true);
                          const png512 = await optimizeSquarePngAppIcon(file, 512);
                          await handleSaveCustomAppIcon(png512);
                        } catch (error: unknown) {
                          setErr(error instanceof Error ? error.message : 'Unable to process app logo.');
                          setAppIconBusy(false);
                        }
                      }}
                    />
                  </label>

                  {data.Settings?.smallTitleImage && (
                    <button
                      type="button"
                      disabled={appIconBusy}
                      onClick={() => handleSaveCustomAppIcon(data.Settings?.smallTitleImage || '')}
                      className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs whitespace-nowrap cursor-pointer"
                    >
                      Use School Logo
                    </button>
                  )}

                  {data.Settings?.appIconImage && (
                    <button
                      type="button"
                      disabled={appIconBusy}
                      onClick={() => handleSaveCustomAppIcon('')}
                      className="px-3 py-2 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 font-semibold text-xs whitespace-nowrap cursor-pointer"
                    >
                      Reset Default
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Parent App Share Card */}
            {(() => {
              const pInfo = playStoreMeta?.apps.parent;
              const isPublished = pInfo?.publishStatus === 'Published' && Boolean(pInfo?.playStoreUrl);
              const shareText = `Dear Parent, install the official ${data.Settings?.schoolName || 'School'} Parent App on your Android phone to check attendance, exam marks & pay fees online via Razorpay/PhonePe/UPI: ${parentDirectUrl}`;
              const activeIconSrc = getSchoolAppIconUrl(data.Settings);
              return (
                <div className="border border-blue-200 bg-blue-50/30 rounded-xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={activeIconSrc}
                        alt="Parent App Logo"
                        className="w-12 h-12 rounded-xl border border-blue-200 bg-white object-contain p-0.5 shrink-0"
                      />
                      <div>
                        <h4 className="font-bold text-sm text-slate-900">
                          {pInfo?.appName || 'Parent & Student App'}
                        </h4>
                        <p className="text-xs text-slate-500">
                          Attendance, exam marks &amp; online fee payment
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                        isPublished
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {isPublished ? 'Play Store Live' : pInfo?.publishStatus || 'PWA Ready'}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 bg-white border border-blue-100 rounded-lg p-3">
                    <div className="w-20 h-20 rounded border border-slate-200 bg-white flex items-center justify-center shrink-0 overflow-hidden">
                      {appQrCodes.parent ? (
                        <img src={appQrCodes.parent} alt="Parent App QR" className="w-20 h-20 object-contain" />
                      ) : (
                        <QrCode className="w-7 h-7 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                      <div className="font-semibold text-slate-800">
                        {isPublished ? 'Google Play Store Download Link:' : 'Parent App Direct Download Link:'}
                      </div>
                      <div className="font-mono text-[11px] text-blue-700 break-all line-clamp-2">
                        {parentDirectUrl}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(parentDirectUrl);
                            setCopiedShareKey('parent-url');
                            setTimeout(() => setCopiedShareKey(null), 2000);
                          }}
                          className="text-[11px] font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>{copiedShareKey === 'parent-url' ? 'Link Copied' : 'Copy Download Link'}</span>
                        </button>
                        {appQrCodes.parent && (
                          <a
                            href={appQrCodes.parent}
                            download={`${schoolShareSlug || 'school'}-parent-app-qr.png`}
                            className="text-[11px] font-semibold text-slate-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            <span>Save QR</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-blue-100 rounded-lg p-3 space-y-1.5 text-xs">
                    <div className="font-semibold text-slate-700">WhatsApp Share Message:</div>
                    <div className="bg-slate-50 p-2.5 rounded font-mono text-[11px] text-slate-600 leading-relaxed border border-slate-200 select-all">
                      {shareText}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={`https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <span>Share on WhatsApp</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(shareText);
                        setCopiedShareKey('parent');
                        setTimeout(() => setCopiedShareKey(null), 2000);
                      }}
                      className="py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      {copiedShareKey === 'parent' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedShareKey === 'parent' ? 'Copied' : 'Copy Text'}</span>
                    </button>

                    <a
                      href={parentDirectUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>
                        {isPublished
                          ? 'Open Parent App on Google Play Store'
                          : 'Open Parent App Download / Install Page'}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    {data.Settings?.whatsappApi?.enabled && (
                      <button
                        type="button"
                        disabled={waBroadcastBusy !== null}
                        onClick={() => handleBroadcastAppLinkApi('all_parents', shareText)}
                        className="w-full py-2 px-3 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {waBroadcastBusy === 'all_parents'
                            ? 'Sending to All Parents...'
                            : 'Auto-Send Link to All Parents (WhatsApp API)'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Teacher App Share Card */}
            {(() => {
              const tInfo = playStoreMeta?.apps.teacher;
              const isPublished = tInfo?.publishStatus === 'Published' && Boolean(tInfo?.playStoreUrl);
              const shareText = `Dear Teacher/Staff, install the official ${data.Settings?.schoolName || 'School'} Teacher App on your phone to mark attendance & submit exam marks: ${teacherDirectUrl}`;
              const activeIconSrc = getSchoolAppIconUrl(data.Settings);
              return (
                <div className="border border-teal-200 bg-teal-50/30 rounded-xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={activeIconSrc}
                        alt="Teacher App Logo"
                        className="w-12 h-12 rounded-xl border border-teal-200 bg-white object-contain p-0.5 shrink-0"
                      />
                      <div>
                        <h4 className="font-bold text-sm text-slate-900">
                          {tInfo?.appName || 'Teacher & Staff App'}
                        </h4>
                        <p className="text-xs text-slate-500">
                          Take attendance, submit exam marks &amp; view salary
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border whitespace-nowrap ${
                        isPublished
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {isPublished ? 'Play Store Live' : tInfo?.publishStatus || 'PWA Ready'}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 bg-white border border-teal-100 rounded-lg p-3">
                    <div className="w-20 h-20 rounded border border-slate-200 bg-white flex items-center justify-center shrink-0 overflow-hidden">
                      {appQrCodes.teacher ? (
                        <img src={appQrCodes.teacher} alt="Teacher App QR" className="w-20 h-20 object-contain" />
                      ) : (
                        <QrCode className="w-7 h-7 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                      <div className="font-semibold text-slate-800">
                        {isPublished ? 'Google Play Store Download Link:' : 'Teacher App Direct Download Link:'}
                      </div>
                      <div className="font-mono text-[11px] text-teal-700 break-all line-clamp-2">
                        {teacherDirectUrl}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(teacherDirectUrl);
                            setCopiedShareKey('teacher-url');
                            setTimeout(() => setCopiedShareKey(null), 2000);
                          }}
                          className="text-[11px] font-semibold text-teal-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>{copiedShareKey === 'teacher-url' ? 'Link Copied' : 'Copy Download Link'}</span>
                        </button>
                        {appQrCodes.teacher && (
                          <a
                            href={appQrCodes.teacher}
                            download={`${schoolShareSlug || 'school'}-teacher-app-qr.png`}
                            className="text-[11px] font-semibold text-slate-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            <span>Save QR</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-teal-100 rounded-lg p-3 space-y-1.5 text-xs">
                    <div className="font-semibold text-slate-700">WhatsApp Share Message:</div>
                    <div className="bg-slate-50 p-2.5 rounded font-mono text-[11px] text-slate-600 leading-relaxed border border-slate-200 select-all">
                      {shareText}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={`https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <span>Share on WhatsApp</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(shareText);
                        setCopiedShareKey('teacher');
                        setTimeout(() => setCopiedShareKey(null), 2000);
                      }}
                      className="py-2 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      {copiedShareKey === 'teacher' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedShareKey === 'teacher' ? 'Copied' : 'Copy Text'}</span>
                    </button>

                    <a
                      href={teacherDirectUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>
                        {isPublished
                          ? 'Open Teacher App on Google Play Store'
                          : 'Open Teacher App Download / Install Page'}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    {data.Settings?.whatsappApi?.enabled && (
                      <button
                        type="button"
                        disabled={waBroadcastBusy !== null}
                        onClick={() => handleBroadcastAppLinkApi('all_teachers', shareText)}
                        className="w-full py-2 px-3 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {waBroadcastBusy === 'all_teachers'
                            ? 'Sending to All Teachers...'
                            : 'Auto-Send Link to All Teachers (WhatsApp API)'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-1.5">
            <div className="font-bold text-slate-800">How Parents &amp; Teachers Download &amp; Install:</div>
            <p>
              Share the download link or QR code above. When parents or teachers open it on Android Chrome, they tap <strong>&quot;Install Android App&quot;</strong> to install the app with your custom school logo directly on their phone — or download straight from Google Play Store once Super Admin marks the app as Published.
            </p>
          </div>
        </div>
      )}

      {/* PUSH NOTIFICATION BROADCAST PANEL */}
      {tab === 'push' && isAdmin && (
        <PushNotificationBroadcast user={user} data={data} token={token} onStateUpdate={onStateUpdate} />
      )}

      {/* WHATSAPP BUSINESS API PANEL */}
      {tab === 'whatsapp' && isAdmin && (
        <WhatsAppApiView data={data} token={token} onStateUpdate={onStateUpdate} />
      )}
    </div>
  );
};
