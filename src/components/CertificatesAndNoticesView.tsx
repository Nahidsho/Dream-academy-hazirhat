import React, { useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { AuthUserPublic, CertificateRecord, ErpDatabase } from '../types/erp';
import { apiRequest, formatDateIN } from '../utils/format';
import { getSchoolLogoUrl } from '../utils/schoolLogo';
import { PrintToolbar } from './PrintToolbar';

interface CertificatesViewProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase>;
  token: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
}

export const CertificatesView: React.FC<CertificatesViewProps> = ({ user, data, token, onStateUpdate }) => {
  const isAdmin = user.role === 'admin';
  const students = data.Students || [];
  const certificates = data.Certificates || [];
  const settings = data.Settings;

  const [form, setForm] = useState({
    studentId: students[0]?.id || '',
    type: 'Bonafide Certificate' as CertificateRecord['type'],
    purpose: 'Scholarship & Official Verification',
    conduct: 'Good & Disciplined',
    leavingReason: 'Completion of class / Parent request',
  });
  const [activeCert, setActiveCert] = useState<CertificateRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const certPrintRef = useRef<HTMLDivElement | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ certificate: CertificateRecord; state: Partial<ErpDatabase> }>(
        '/api/certificates',
        {
          method: 'POST',
          body: JSON.stringify(form),
        },
        token
      );
      onStateUpdate(res.state);
      setActiveCert(res.certificate);
    } finally {
      setSaving(false);
    }
  };

  if (activeCert) {
    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs font-semibold text-slate-800">
            {activeCert.type} — {activeCert.serialNo}
          </span>
          <PrintToolbar
            targetRef={certPrintRef}
            filename={`${activeCert.type}_${activeCert.serialNo}`}
            format="a4"
            printLabel="Print A4 Certificate"
            pdfLabel="Save PDF"
            onClose={() => setActiveCert(null)}
            closeLabel="Back"
          />
        </div>

        <div ref={certPrintRef} className="print-sheet max-w-3xl mx-auto bg-white border-4 border-double border-slate-800 p-10">
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4 mb-8">
            <div className="flex items-center gap-4">
              <img
                src={getSchoolLogoUrl(settings)}
                alt="School Logo"
                className="h-16 w-auto max-w-[120px] object-contain shrink-0"
                referrerPolicy="no-referrer"
              />
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">{settings?.schoolName}</h2>
                <p className="text-xs text-slate-600">{settings?.address}</p>
                <p className="text-xs text-slate-600">UDISE Code: {settings?.udiseCode} · Phone: {settings?.phone}</p>
              </div>
            </div>
          </div>

          <div className="flex justify-between text-xs font-mono text-slate-700 mb-6">
            <span>Serial No: <strong>{activeCert.serialNo}</strong></span>
            <span>Date: <strong>{formatDateIN(activeCert.issueDate)}</strong></span>
          </div>

          <h3 className="text-center font-display text-xl font-bold uppercase tracking-wider underline underline-offset-4 text-blue-950 mb-8">
            {activeCert.type}
          </h3>

          <div className="text-sm leading-8 text-slate-800 space-y-4">
            <p>
              This is to certify that <strong>{activeCert.studentName}</strong>, Son/Daughter of{' '}
              <strong>{activeCert.fatherName}</strong> and <strong>{activeCert.motherName}</strong>, bearing
              Admission Number <strong className="font-mono">{activeCert.admissionNo}</strong>, is/was a bonafide
              student of <strong>{activeCert.className}</strong> at <strong>{settings?.schoolName}</strong> during
              academic session {settings?.session}.
            </p>
            <p>
              According to the school admission register, his/her Date of Birth is{' '}
              <strong className="font-mono">{formatDateIN(activeCert.dob)}</strong>.
            </p>
            {activeCert.type === 'Transfer Certificate' && (
              <p>
                Reason for leaving / transfer: <strong>{activeCert.leavingReason || 'Parent Request'}</strong>. All
                school dues up to date have been cleared.
              </p>
            )}
            {activeCert.type === 'Character Certificate' && (
              <p>
                During his/her stay at this institution, his/her conduct and moral character were{' '}
                <strong>{activeCert.conduct}</strong>.
              </p>
            )}
            {activeCert.type === 'Bonafide Certificate' && (
              <p>
                This certificate is issued for the purpose of: <strong>{activeCert.purpose}</strong>.
              </p>
            )}
          </div>

          <div className="mt-20 pt-6 flex justify-between text-xs text-slate-700">
            <div className="border-t border-slate-500 pt-1 w-40 text-center">Office Seal & Clerk</div>
            <div className="border-t border-slate-500 pt-1 w-48 text-center">
              Principal ({settings?.principalName})
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {isAdmin && (
        <form onSubmit={handleGenerate} className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="font-display text-sm font-bold text-slate-900">Issue School Certificate</h3>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Student</label>
            <select
              value={form.studentId}
              onChange={(e) => setForm({ ...form, studentId: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.admissionNo} — {s.name} ({s.className})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Certificate Type</label>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as CertificateRecord['type'] })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="Bonafide Certificate">Bonafide Certificate</option>
              <option value="Transfer Certificate">Transfer Certificate (TC)</option>
              <option value="Character Certificate">Character Certificate</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Purpose / Remarks</label>
            <input
              type="text"
              value={form.purpose}
              onChange={(e) => setForm({ ...form, purpose: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          {form.type === 'Character Certificate' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Conduct Assessment</label>
              <input
                type="text"
                value={form.conduct}
                onChange={(e) => setForm({ ...form, conduct: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          )}
          {form.type === 'Transfer Certificate' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Leaving Reason</label>
              <input
                type="text"
                value={form.leavingReason}
                onChange={(e) => setForm({ ...form, leavingReason: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          )}
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
          >
            Generate & Save Certificate
          </button>
        </form>
      )}

      <div className={`${isAdmin ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white border border-slate-200 rounded-lg overflow-hidden`}>
        <div className="px-5 py-4 border-b border-slate-200 text-sm font-bold text-slate-900">
          Issued Certificates Register ({certificates.length})
        </div>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <th className="py-2.5 px-4">Serial No</th>
              <th className="py-2.5 px-4">Certificate Type</th>
              <th className="py-2.5 px-4">Student</th>
              <th className="py-2.5 px-4">Issued On</th>
              <th className="py-2.5 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {certificates.map((c) => (
              <tr key={c.id} className="border-b border-slate-100">
                <td className="py-2.5 px-4 font-mono">{c.serialNo}</td>
                <td className="py-2.5 px-4 font-medium">{c.type}</td>
                <td className="py-2.5 px-4">{c.studentName} ({c.className})</td>
                <td className="py-2.5 px-4 font-mono">{formatDateIN(c.issueDate)}</td>
                <td className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => setActiveCert(c)}
                    className="text-blue-700 font-medium hover:underline"
                  >
                    View & Print
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface NoticesViewProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase>;
  token: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
}

export const NoticesView: React.FC<NoticesViewProps> = ({ user, data, token, onStateUpdate }) => {
  const canPublish = user.role === 'admin' || user.role === 'teacher';
  const isAdmin = user.role === 'admin';
  const notices = data.Notices || [];
  const [form, setForm] = useState({
    title: '',
    body: '',
    audience: 'All' as 'All' | 'Teachers' | 'Parents' | 'Students',
    priority: 'Normal' as 'Normal' | 'Important' | 'Urgent',
  });
  const [saving, setSaving] = useState(false);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/notices',
        { method: 'POST', body: JSON.stringify(form) },
        token
      );
      onStateUpdate(res.state);
      setForm({ title: '', body: '', audience: 'All', priority: 'Normal' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
      `/api/notices/${id}`,
      { method: 'DELETE' },
      token
    );
    onStateUpdate(res.state);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {canPublish && (
        <form onSubmit={handlePublish} className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="font-display text-sm font-bold text-slate-900">Publish Notice / Circular</h3>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notice Title *</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Audience</label>
              <select
                value={form.audience}
                onChange={(e) => setForm({ ...form, audience: e.target.value as typeof form.audience })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">All</option>
                <option value="Parents">Parents</option>
                <option value="Teachers">Teachers</option>
                <option value="Students">Students</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value as typeof form.priority })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="Normal">Normal</option>
                <option value="Important">Important</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notice Content *</label>
            <textarea
              rows={4}
              required
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
          >
            Publish Notice
          </button>
        </form>
      )}

      <div className={`${canPublish ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-3`}>
        {notices.map((n) => (
          <div key={n.id} className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h4 className="font-display text-sm font-bold text-slate-900">{n.title}</h4>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {formatDateIN(n.date)} · Audience: {n.audience} · Priority: {n.priority} · By {n.publishedBy}
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => handleDelete(n.id)}
                  className="text-slate-400 hover:text-red-600 p-1"
                  title="Delete Notice"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
            <p className="text-xs text-slate-700 mt-3 leading-relaxed">{n.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
};
