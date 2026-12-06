import React, { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  Bell,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  CreditCard,
  Database,
  Download,
  Image as ImageIcon,
  KeyRound,
  QrCode,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { AuthUserPublic, ErpDatabase } from '../types/erp';
import { apiRequest, formatDateIN, formatINR, getClassNames, toCsv } from '../utils/format';
import { buildGasProjectFiles } from '../utils/gasGenerator';
import { getSchoolLogoUrl, optimizeImageFileToDataUrl } from '../utils/schoolLogo';
import { DeletedDataRecordPanel } from './DeletedDataRecordPanel';
import { PushNotificationBroadcast } from './PushNotificationBroadcast';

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
  const [tab, setTab] = useState<'backup' | 'gas' | 'users' | 'school' | 'phonepe' | 'deleted' | 'audit' | 'apprelease' | 'push'>(() => {
    if (
      isAdmin &&
      (initialSubTab === 'backup' ||
        initialSubTab === 'gas' ||
        initialSubTab === 'school' ||
        initialSubTab === 'phonepe' ||
        initialSubTab === 'deleted' ||
        initialSubTab === 'audit' ||
        initialSubTab === 'apprelease' ||
        initialSubTab === 'push')
    ) {
      return initialSubTab as any;
    }
    if (initialSubTab === 'users') return 'users';
    return isAdmin ? 'backup' : 'users';
  });

  useEffect(() => {
    if (
      isAdmin &&
      (initialSubTab === 'backup' ||
        initialSubTab === 'gas' ||
        initialSubTab === 'school' ||
        initialSubTab === 'phonepe' ||
        initialSubTab === 'deleted' ||
        initialSubTab === 'audit' ||
        initialSubTab === 'apprelease' ||
        initialSubTab === 'push')
    ) {
      setTab(initialSubTab as any);
    } else if (initialSubTab === 'users') {
      setTab('users');
    }
  }, [initialSubTab, isAdmin]);

  const gasFiles = useMemo(() => buildGasProjectFiles(), []);
  const [selectedGasFile, setSelectedGasFile] = useState(gasFiles[0].filename);
  const [copied, setCopied] = useState(false);

  // School settings form
  const [schoolForm, setSchoolForm] = useState({
    schoolName: data.Settings?.schoolName || 'School ERP',
    address: data.Settings?.address || '',
    session: data.Settings?.session || '2026–2027',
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

  // PhonePe individual school gateway form
  const [phonepeForm, setPhonepeForm] = useState({
    upiId: data.Settings?.upiId || '',
    phonepeMerchantName: data.Settings?.phonepeMerchantName || '',
    phonepeNumber: data.Settings?.phonepeNumber || '',
    admissionEnquiryFee: String(data.Settings?.admissionEnquiryFee ?? 200),
    enableEnquiryPayment: data.Settings?.enableEnquiryPayment ?? true,
  });
  const [phonepeTestQr, setPhonepeTestQr] = useState<string>('');
  const [copiedUpiInSettings, setCopiedUpiInSettings] = useState(false);

  useEffect(() => {
    if (!data.Settings) return;
    const s = data.Settings;
    setSchoolForm({
      schoolName: s.schoolName || 'School ERP',
      address: s.address || '',
      session: s.session || '2026–2027',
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
    setPhonepeForm({
      upiId: s.upiId || '',
      phonepeMerchantName: s.phonepeMerchantName || '',
      phonepeNumber: s.phonepeNumber || '',
      admissionEnquiryFee: String(s.admissionEnquiryFee ?? 200),
      enableEnquiryPayment: s.enableEnquiryPayment ?? true,
    });
  }, [data.Settings]);

  // Live test QR code generator for PhonePe configuration preview
  useEffect(() => {
    const upi = (phonepeForm.upiId || schoolForm.upiId || '').trim();
    if (!upi) {
      setPhonepeTestQr('');
      return;
    }
    const name = encodeURIComponent(
      phonepeForm.phonepeMerchantName.trim() || schoolForm.schoolName || 'School Payee'
    );
    const amt = phonepeForm.admissionEnquiryFee || '200';
    const upiUrl = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${name}&am=${amt}&cu=INR&tn=Admission+Enquiry+Fee`;
    QRCode.toDataURL(upiUrl, { width: 220, margin: 1 })
      .then((url) => setPhonepeTestQr(url))
      .catch(() => setPhonepeTestQr(''));
  }, [
    phonepeForm.upiId,
    phonepeForm.phonepeMerchantName,
    phonepeForm.admissionEnquiryFee,
    schoolForm.upiId,
    schoolForm.schoolName,
  ]);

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

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJsonBackup = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<Record<string, unknown>>('/api/backup/export', {}, token);
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
      downloadBlob(blob, `DAH_ERP_Backup_${new Date().toISOString().slice(0, 10)}.json`);
      setMsg('Full JSON database backup downloaded.');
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
      setMsg('All student, staff, fee, attendance, exam, and accounting records have been cleared. Classes, subjects, fee setup, and admin login were preserved.');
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

  const handleSavePhonepe = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/settings/phonepe',
        {
          method: 'PUT',
          body: JSON.stringify({
            upiId: phonepeForm.upiId.trim(),
            phonepeMerchantName: phonepeForm.phonepeMerchantName.trim(),
            phonepeNumber: phonepeForm.phonepeNumber.trim(),
            admissionEnquiryFee: Math.max(0, Number(phonepeForm.admissionEnquiryFee) || 0),
            enableEnquiryPayment: phonepeForm.enableEnquiryPayment,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setSchoolForm((prev) => ({
        ...prev,
        upiId: phonepeForm.upiId.trim(),
        phonepeMerchantName: phonepeForm.phonepeMerchantName.trim(),
        phonepeNumber: phonepeForm.phonepeNumber.trim(),
        admissionEnquiryFee: phonepeForm.admissionEnquiryFee,
        enableEnquiryPayment: phonepeForm.enableEnquiryPayment,
      }));
      setMsg('PhonePe UPI Payment Gateway settings saved successfully for this school.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'PhonePe settings update failed.');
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

  return (
    <div className="space-y-5">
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
              onClick={() => setTab('school')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'school' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              School Settings
            </button>
            <button
              type="button"
              onClick={() => setTab('phonepe')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap flex items-center gap-1.5 transition-colors ${
                tab === 'phonepe'
                  ? 'bg-[#5f259f] text-white shadow-sm font-semibold'
                  : 'text-purple-900 hover:bg-purple-100 hover:text-purple-950 font-medium'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>PhonePe Gateway</span>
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
                className="flex items-center justify-center gap-2 py-3 px-4 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50"
              >
                <Download className="w-4 h-4" />
                <span>Download Full JSON Snapshot</span>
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
                Deletes all students, teachers, parents, fee demands/receipts, attendance, exams, marks, salaries, expenses, notices, and certificates while keeping School Settings, Classes, Subjects, Fee Setup, and your Administrator account.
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

      {/* INDIVIDUAL SCHOOL PHONEPE PAYMENT GATEWAY */}
      {tab === 'phonepe' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleSavePhonepe}
            className="lg:col-span-7 bg-white border border-purple-200 rounded-xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#5f259f] text-white flex items-center justify-center font-bold text-lg shadow-xs shrink-0">
                  पे
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Individual School PhonePe Payment Gateway
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure this school&apos;s own PhonePe / UPI account for the public Admission Enquiry Form.
                  </p>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-200 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  Enable PhonePe Payment on Admission Enquiry Form
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  When enabled, parents applying online for {schoolForm.schoolName} can pay the registration fee via PhonePe QR or mobile deep link.
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={phonepeForm.enableEnquiryPayment}
                  onChange={(e) =>
                    setPhonepeForm({ ...phonepeForm, enableEnquiryPayment: e.target.checked })
                  }
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#5f259f]" />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  School PhonePe / UPI ID *
                </label>
                <input
                  type="text"
                  required={phonepeForm.enableEnquiryPayment}
                  value={phonepeForm.upiId}
                  onChange={(e) => setPhonepeForm({ ...phonepeForm, upiId: e.target.value.trim() })}
                  placeholder="e.g. 9864078312@ybl or schoolname@axl"
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#5f259f]"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Payments from this school&apos;s Admission Enquiry Form go directly to this UPI ID.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  PhonePe Merchant / School Payee Name
                </label>
                <input
                  type="text"
                  value={phonepeForm.phonepeMerchantName}
                  onChange={(e) =>
                    setPhonepeForm({ ...phonepeForm, phonepeMerchantName: e.target.value })
                  }
                  placeholder={schoolForm.schoolName || 'School Account Name'}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#5f259f]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  PhonePe Registered Mobile No.
                </label>
                <input
                  type="tel"
                  value={phonepeForm.phonepeNumber}
                  onChange={(e) =>
                    setPhonepeForm({
                      ...phonepeForm,
                      phonepeNumber: e.target.value.replace(/[^\d+\s-]/g, ''),
                    })
                  }
                  placeholder="e.g. 9864078312"
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#5f259f]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  Admission Enquiry Registration Fee (Rs.)
                </label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={phonepeForm.admissionEnquiryFee}
                  onChange={(e) =>
                    setPhonepeForm({ ...phonepeForm, admissionEnquiryFee: e.target.value })
                  }
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg font-mono font-bold text-[#5f259f] focus:outline-none focus:ring-2 focus:ring-[#5f259f]"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Set 0 if enquiry registration is free for this school.
                </p>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#5f259f] hover:bg-[#4b1c80] text-white text-xs font-semibold transition-colors"
              >
                <CreditCard className="w-4 h-4" />
                <span>{busy ? 'Saving...' : 'Save PhonePe Gateway Settings'}</span>
              </button>
            </div>
          </form>

          {/* Live QR Code Preview for Individual School */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-[#5f259f]" />
                  <span>Live Parent Payment QR Preview</span>
                </h4>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    phonepeForm.enableEnquiryPayment
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {phonepeForm.enableEnquiryPayment ? 'Active on Website' : 'Disabled'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Preview of the PhonePe QR code displayed on {schoolForm.schoolName}&apos;s Admission Enquiry Form.
              </p>
            </div>

            <div className="p-5 rounded-xl border border-purple-200 bg-linear-to-b from-purple-50/70 to-white flex flex-col items-center text-center space-y-3">
              <div className="text-xs font-bold text-slate-900">
                {phonepeForm.phonepeMerchantName.trim() || schoolForm.schoolName}
              </div>

              {phonepeTestQr ? (
                <div className="p-2.5 bg-white rounded-xl border border-purple-200 shadow-xs">
                  <img
                    src={phonepeTestQr}
                    alt="School PhonePe QR Preview"
                    className="w-40 h-40 object-contain"
                  />
                </div>
              ) : (
                <div className="w-40 h-40 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-xs text-slate-400 p-4">
                  <QrCode className="w-8 h-8 mb-2 text-slate-300" />
                  <span>Enter a School UPI ID to preview QR</span>
                </div>
              )}

              <div className="text-lg font-bold font-mono text-[#5f259f]">
                {formatINR(Math.max(0, Number(phonepeForm.admissionEnquiryFee) || 0))}
              </div>

              {phonepeForm.upiId && (
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-purple-100/80 text-purple-950 font-mono text-xs">
                  <span>{phonepeForm.upiId}</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(phonepeForm.upiId);
                      setCopiedUpiInSettings(true);
                      setTimeout(() => setCopiedUpiInSettings(false), 1800);
                    }}
                    className="p-0.5 hover:text-[#5f259f]"
                    title="Copy UPI ID"
                  >
                    {copiedUpiInSettings ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}

              {phonepeForm.phonepeNumber && (
                <div className="text-[11px] text-slate-600 font-mono">
                  PhonePe No: {phonepeForm.phonepeNumber}
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                Each school tenant stores its own independent PhonePe UPI ID and fee amount. Parents paying via PhonePe submit their 12-digit UTR reference, which appears in Students → Website Enquiries.
              </span>
            </div>
          </div>
        </div>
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
                Release &amp; Share Parent &amp; Teacher Apps
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Generate direct download links, WhatsApp share messages, and install instructions for parents and teachers.
              </p>
            </div>
            <span className="bg-emerald-100 text-emerald-800 font-bold text-xs px-3 py-1 rounded-full">
              {data.Settings?.schoolName || 'School ERP'} Mobile Edition
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Parent App Share Card */}
            <div className="border border-blue-200 bg-gradient-to-br from-blue-50/50 to-white rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-blue-700 text-white flex items-center justify-center font-bold text-lg shadow-sm">
                  📱
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900">Parent &amp; Student Portal App</h4>
                  <p className="text-xs text-slate-500">For viewing attendance, results &amp; paying fees online</p>
                </div>
              </div>

              <div className="bg-white border border-blue-100 rounded-lg p-3.5 space-y-2 text-xs">
                <div className="font-semibold text-slate-700">WhatsApp Instant Share Message:</div>
                <div className="bg-slate-50 p-2.5 rounded font-mono text-[11px] text-slate-600 leading-relaxed border border-slate-200 select-all">
                  &ldquo;Dear Parent, install the official {data.Settings?.schoolName || 'School'} Parent &amp; Fee Payment App on your Android phone to check student attendance, report cards, and pay fees via PhonePe/GPay instantly: {window.location.origin}/?role=parent&rdquo;
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const text = `Dear Parent, install the official ${data.Settings?.schoolName || 'School'} Parent & Fee Payment App on your Android phone to check attendance and pay fees via PhonePe/GPay: ${window.location.origin}/?role=parent`;
                    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
                  }}
                  className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                >
                  <span>Share via WhatsApp</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const text = `Dear Parent, install the official ${data.Settings?.schoolName || 'School'} Parent App: ${window.location.origin}/?role=parent`;
                    navigator.clipboard?.writeText(text);
                    alert('Parent App link copied to clipboard!');
                  }}
                  className="py-2 px-3 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Link</span>
                </button>
              </div>
            </div>

            {/* Teacher App Share Card */}
            <div className="border border-teal-200 bg-gradient-to-br from-teal-50/50 to-white rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-teal-700 text-white flex items-center justify-center font-bold text-lg shadow-sm">
                  👩‍🏫
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900">Teacher &amp; Staff ERP App</h4>
                  <p className="text-xs text-slate-500">For daily attendance, exam mark entry &amp; payroll</p>
                </div>
              </div>

              <div className="bg-white border border-teal-100 rounded-lg p-3.5 space-y-2 text-xs">
                <div className="font-semibold text-slate-700">WhatsApp Instant Share Message:</div>
                <div className="bg-slate-50 p-2.5 rounded font-mono text-[11px] text-slate-600 leading-relaxed border border-slate-200 select-all">
                  &ldquo;Dear Teacher/Staff, install the official {data.Settings?.schoolName || 'School'} Staff ERP App on your phone for attendance marking &amp; exam marks sync: {window.location.origin}/?role=teacher&rdquo;
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const text = `Dear Teacher, install the official ${data.Settings?.schoolName || 'School'} Staff ERP App: ${window.location.origin}/?role=teacher`;
                    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
                  }}
                  className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                >
                  <span>Share via WhatsApp</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const text = `Dear Teacher, install the official ${data.Settings?.schoolName || 'School'} Staff ERP App: ${window.location.origin}/?role=teacher`;
                    navigator.clipboard?.writeText(text);
                    alert('Teacher App link copied to clipboard!');
                  }}
                  className="py-2 px-3 rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition-colors flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Link</span>
                </button>
              </div>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-2">
            <div className="font-bold text-slate-800">How Parents &amp; Teachers Install on Android:</div>
            <p>
              When they open the shared link on their Android phone in Google Chrome, they can tap the <strong>&quot;Install Android App&quot;</strong> button in the top header or browser menu to install it directly to their home screen as a standalone app.
            </p>
          </div>
        </div>
      )}

      {/* PUSH NOTIFICATION BROADCAST PANEL */}
      {tab === 'push' && isAdmin && (
        <PushNotificationBroadcast user={user} data={data} token={token} onStateUpdate={onStateUpdate} />
      )}
    </div>
  );
};
