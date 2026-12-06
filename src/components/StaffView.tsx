import React, { useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { ACADEMIC_MONTHS } from '../types/erp';
import type { AcademicMonth, AuthUserPublic, ErpDatabase, SalaryRecord } from '../types/erp';
import { apiRequest, formatDateIN, formatINR, getClassNames } from '../utils/format';
import { PrintToolbar } from './PrintToolbar';

interface StaffViewProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase>;
  token: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
}

export const StaffView: React.FC<StaffViewProps> = ({ user, data, token, onStateUpdate }) => {
  const isAdmin = user.role === 'admin';
  const classNames = useMemo(() => getClassNames(data), [data]);
  const teachers = data.Teachers || [];
  const salaries = data.Salary || [];
  const settings = data.Settings;

  const [tab, setTab] = useState<'directory' | 'payroll' | 'register'>('directory');
  const [salaryMonth, setSalaryMonth] = useState<AcademicMonth>('December 2026');
  const [activeSlip, setActiveSlip] = useState<SalaryRecord | null>(null);
  const slipPrintRef = useRef<HTMLDivElement | null>(null);
  const [form, setForm] = useState({
    name: '',
    designation: 'Assistant Teacher',
    qualification: 'B.A., B.Ed.',
    subjectSpecialty: 'English',
    assignedClass: 'Class II',
    mobile: '',
    basicSalary: '12500',
    allowances: '1200',
    bankAccount: '',
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const pendingPayroll = useMemo(() => {
    return teachers.filter(
      (t) => !salaries.some((s) => s.teacherId === t.id && s.month === salaryMonth && s.status === 'Paid')
    );
  }, [teachers, salaries, salaryMonth]);

  const handleAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ teacher: { name: string; staffCode: string }; state: Partial<ErpDatabase> }>(
        '/api/teachers',
        {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            basicSalary: Number(form.basicSalary),
            allowances: Number(form.allowances),
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Registered staff member ${res.teacher.name} (${res.teacher.staffCode}).`);
      setTab('directory');
      setForm({
        name: '',
        designation: 'Assistant Teacher',
        qualification: 'B.A., B.Ed.',
        subjectSpecialty: 'English',
        assignedClass: 'Class II',
        mobile: '',
        basicSalary: '12500',
        allowances: '1200',
        bankAccount: '',
      });
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to register teacher.');
    } finally {
      setSaving(false);
    }
  };

  const handlePaySalary = async (teacherId: string) => {
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ salary: SalaryRecord; state: Partial<ErpDatabase> }>(
        '/api/salary/pay',
        {
          method: 'POST',
          body: JSON.stringify({
            teacherId,
            month: salaryMonth,
            paymentMode: 'Bank Transfer',
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setActiveSlip(res.salary);
      setMsg(`Salary paid (${res.salary.receiptNo}) for ${res.salary.teacherName}.`);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Salary payment failed.');
    } finally {
      setSaving(false);
    }
  };

  if (activeSlip) {
    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs font-semibold text-slate-800">Printable Salary Pay Slip</span>
          <PrintToolbar
            targetRef={slipPrintRef}
            filename={`Salary_Receipt_${activeSlip.receiptNo}`}
            format="a4"
            printLabel="Print Salary Receipt"
            pdfLabel="Save PDF"
            onClose={() => setActiveSlip(null)}
            closeLabel="Close"
          />
        </div>

        <div ref={slipPrintRef} className="print-sheet max-w-xl mx-auto bg-white border border-slate-300 p-8 text-xs">
          <div className="text-center border-b-2 border-slate-900 pb-3 mb-5">
            <div className="font-display text-lg font-bold text-slate-900">{settings?.schoolName}</div>
            <div className="text-slate-600">{settings?.address}</div>
            <div className="mt-1 font-bold uppercase text-blue-900">Staff Salary Payment Receipt</div>
          </div>
          <div className="grid grid-cols-2 gap-2 mb-4">
            <div><span className="text-slate-500">Receipt No:</span> <strong className="font-mono">{activeSlip.receiptNo}</strong></div>
            <div><span className="text-slate-500">Salary Month:</span> <strong>{activeSlip.month}</strong></div>
            <div><span className="text-slate-500">Staff Name:</span> <strong>{activeSlip.teacherName}</strong></div>
            <div><span className="text-slate-500">Designation:</span> <strong>{activeSlip.designation}</strong></div>
            <div><span className="text-slate-500">Payment Date:</span> <strong className="font-mono">{formatDateIN(activeSlip.paidDate)}</strong></div>
            <div><span className="text-slate-500">Payment Mode:</span> <strong>{activeSlip.paymentMode}</strong></div>
          </div>
          <table className="w-full border border-slate-200 mb-6">
            <tbody>
              <tr className="border-b border-slate-200">
                <td className="py-2 px-3">Basic Salary</td>
                <td className="py-2 px-3 text-right font-mono">{formatINR(activeSlip.basicSalary)}</td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="py-2 px-3">Allowances</td>
                <td className="py-2 px-3 text-right font-mono">{formatINR(activeSlip.allowances)}</td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="py-2 px-3">Deductions</td>
                <td className="py-2 px-3 text-right font-mono">- {formatINR(activeSlip.deductions)}</td>
              </tr>
              <tr className="bg-slate-50 font-bold">
                <td className="py-2.5 px-3">Net Salary Paid</td>
                <td className="py-2.5 px-3 text-right font-mono">{formatINR(activeSlip.paidAmount)}</td>
              </tr>
            </tbody>
          </table>
          <div className="pt-8 flex justify-between text-slate-600">
            <div className="border-t border-slate-400 pt-1 w-36 text-center">Employee Signature</div>
            <div className="border-t border-slate-400 pt-1 w-36 text-center">Principal</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('directory')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'directory' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Faculty & Salary Structure ({teachers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('payroll')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'payroll' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Monthly Payroll & Pending
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab('register')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register Teacher</span>
            </button>
          )}
        </div>
      </div>

      {msg && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{msg}</div>}
      {err && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{err}</div>}

      {tab === 'directory' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Name & Qualification</th>
                  <th className="py-2.5 px-4">Designation & Class</th>
                  <th className="py-2.5 px-4">Mobile</th>
                  <th className="py-2.5 px-4 text-right">Basic</th>
                  <th className="py-2.5 px-4 text-right">Allowance</th>
                  <th className="py-2.5 px-4 text-right">Monthly Total</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((t) => (
                  <tr key={t.id} className="border-b border-slate-100">
                    <td className="py-2.5 px-4 font-mono">{t.staffCode}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{t.name}</div>
                      <div className="text-[11px] text-slate-500">{t.qualification}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div>{t.designation}</div>
                      <div className="text-[11px] text-slate-500">{t.subjectSpecialty} · {t.assignedClass}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono">{t.mobile}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(t.basicSalary)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(t.allowances)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatINR(t.basicSalary + t.allowances)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'payroll' && (
        <div className="space-y-5">
          {isAdmin && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Salary Pending Report — {salaryMonth} ({pendingPayroll.length} pending)
                </h3>
                <select
                  value={salaryMonth}
                  onChange={(e) => setSalaryMonth(e.target.value as AcademicMonth)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {ACADEMIC_MONTHS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">Staff</th>
                    <th className="py-2.5 px-4">Designation</th>
                    <th className="py-2.5 px-4 text-right">Net Payable</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingPayroll.map((t) => (
                    <tr key={t.id} className="border-b border-slate-100">
                      <td className="py-2.5 px-4 font-medium">{t.name} ({t.staffCode})</td>
                      <td className="py-2.5 px-4">{t.designation}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold">
                        {formatINR(t.basicSalary + t.allowances)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handlePaySalary(t.id)}
                          className="px-3 py-1.5 rounded bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                        >
                          Pay Salary
                        </button>
                      </td>
                    </tr>
                  ))}
                  {pendingPayroll.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-emerald-700 font-medium">
                        All staff salaries for {salaryMonth} have been settled.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 text-sm font-bold text-slate-900">
              Paid Salary Receipts
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Receipt No</th>
                  <th className="py-2.5 px-4">Month</th>
                  <th className="py-2.5 px-4">Staff Member</th>
                  <th className="py-2.5 px-4">Paid Date</th>
                  <th className="py-2.5 px-4 text-right">Net Paid</th>
                  <th className="py-2.5 px-4 text-right">Slip</th>
                </tr>
              </thead>
              <tbody>
                {[...salaries].reverse().map((s) => (
                  <tr key={s.id} className="border-b border-slate-100">
                    <td className="py-2.5 px-4 font-mono">{s.receiptNo}</td>
                    <td className="py-2.5 px-4">{s.month}</td>
                    <td className="py-2.5 px-4 font-medium">{s.teacherName}</td>
                    <td className="py-2.5 px-4 font-mono">{formatDateIN(s.paidDate)}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-emerald-700">
                      {formatINR(s.paidAmount)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setActiveSlip(s)}
                        className="text-blue-700 font-medium hover:underline"
                      >
                        Print Slip
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'register' && isAdmin && (
        <form onSubmit={handleAddTeacher} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h3 className="font-display text-base font-bold text-slate-900">Register New Teacher / Staff Member</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Designation</label>
              <input
                type="text"
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mobile *</label>
              <input
                type="tel"
                required
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Qualification</label>
              <input
                type="text"
                value={form.qualification}
                onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject Specialty</label>
              <input
                type="text"
                value={form.subjectSpecialty}
                onChange={(e) => setForm({ ...form, subjectSpecialty: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Class</label>
              <select
                value={form.assignedClass}
                onChange={(e) => setForm({ ...form, assignedClass: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {classNames.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Basic Salary (₹)</label>
              <input
                type="number"
                min={0}
                value={form.basicSalary}
                onChange={(e) => setForm({ ...form, basicSalary: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Allowances (₹)</label>
              <input
                type="number"
                min={0}
                value={form.allowances}
                onChange={(e) => setForm({ ...form, allowances: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Bank Account</label>
              <input
                type="text"
                value={form.bankAccount}
                onChange={(e) => setForm({ ...form, bankAccount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
          >
            Save Staff Member
          </button>
        </form>
      )}
    </div>
  );
};
