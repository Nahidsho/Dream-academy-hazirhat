import React, { useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { AuthUserPublic, ErpDatabase } from '../types/erp';
import { apiRequest, formatDateIN, getClassNames } from '../utils/format';
import { PrintToolbar } from './PrintToolbar';

interface AttendanceViewProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase>;
  token: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({ user, data, token, onStateUpdate }) => {
  const canEdit = user.role === 'admin' || user.role === 'teacher';
  const isAdmin = user.role === 'admin';
  const classNames = useMemo(() => getClassNames(data), [data]);
  const students = data.Students || [];
  const teachers = data.Teachers || [];
  const studentAttendance = data.StudentAttendance || [];
  const staffAttendance = data.StaffAttendance || [];

  const [tab, setTab] = useState<'daily-student' | 'daily-staff' | 'monthly-report'>(
    user.role === 'parent' || user.role === 'student' ? 'monthly-report' : 'daily-student'
  );
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [selectedClass, setSelectedClass] = useState<string>('All');
  const [selectedMonthPrefix, setSelectedMonthPrefix] = useState(new Date().toISOString().slice(0, 7));

  const [draftStatus, setDraftStatus] = useState<Record<string, 'Present' | 'Absent' | 'Leave'>>({});
  const [staffDraft, setStaffDraft] = useState<Record<string, 'Present' | 'Absent' | 'Leave'>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const registerPrintRef = useRef<HTMLDivElement | null>(null);

  const classStudents = useMemo(
    () => students.filter((s) => selectedClass === 'All' || s.className === selectedClass),
    [students, selectedClass]
  );

  const getStudentStatus = (studentId: string): 'Present' | 'Absent' | 'Leave' => {
    if (draftStatus[studentId]) return draftStatus[studentId];
    const existing = studentAttendance.find((a) => a.date === selectedDate && a.studentId === studentId);
    return existing?.status || 'Present';
  };

  const getStaffStatus = (teacherId: string): 'Present' | 'Absent' | 'Leave' => {
    if (staffDraft[teacherId]) return staffDraft[teacherId];
    const existing = staffAttendance.find((a) => a.date === selectedDate && a.teacherId === teacherId);
    return existing?.status || 'Present';
  };

  const markAllPresent = () => {
    const next: Record<string, 'Present' | 'Absent' | 'Leave'> = { ...draftStatus };
    classStudents.forEach((s) => {
      next[s.id] = 'Present';
    });
    setDraftStatus(next);
  };

  const saveStudentAttendance = async () => {
    setSaving(true);
    setMsg('');
    try {
      const records = classStudents.map((s) => ({
        studentId: s.id,
        status: getStudentStatus(s.id),
      }));
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/attendance/students',
        {
          method: 'POST',
          body: JSON.stringify({
            date: selectedDate,
            className: selectedClass === 'All' ? 'All Classes' : selectedClass,
            records,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Saved student attendance for ${formatDateIN(selectedDate)} (${records.length} students).`);
    } finally {
      setSaving(false);
    }
  };

  const saveStaffAttendance = async () => {
    setSaving(true);
    setMsg('');
    try {
      const records = teachers.map((t) => ({
        teacherId: t.id,
        status: getStaffStatus(t.id),
      }));
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/attendance/staff',
        {
          method: 'POST',
          body: JSON.stringify({ date: selectedDate, records }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Saved teacher attendance for ${formatDateIN(selectedDate)}.`);
    } finally {
      setSaving(false);
    }
  };

  const monthlySummary = useMemo(() => {
    return classStudents.map((stu) => {
      const rows = studentAttendance.filter(
        (a) => a.studentId === stu.id && a.date.startsWith(selectedMonthPrefix)
      );
      const present = rows.filter((r) => r.status === 'Present').length;
      const absent = rows.filter((r) => r.status === 'Absent').length;
      const leave = rows.filter((r) => r.status === 'Leave').length;
      const total = rows.length;
      const pct = total > 0 ? ((present / total) * 100).toFixed(1) : '0.0';
      return { stu, present, absent, leave, total, pct };
    });
  }, [classStudents, studentAttendance, selectedMonthPrefix]);

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {canEdit && (
            <button
              type="button"
              onClick={() => setTab('daily-student')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'daily-student' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Daily Student Attendance
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab('daily-staff')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'daily-staff' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Teacher Attendance
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('monthly-report')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'monthly-report' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Monthly Report & Register
          </button>
        </div>

        <PrintToolbar
          targetRef={registerPrintRef}
          filename={
            tab === 'monthly-report'
              ? `Attendance_Register_${selectedClass}_${selectedMonthPrefix}`
              : tab === 'daily-staff'
              ? `Staff_Attendance_${selectedDate}`
              : `Student_Attendance_${selectedClass}_${selectedDate}`
          }
          format="a4"
          printLabel="Print Register"
          pdfLabel="Save PDF"
          compact
        />
      </div>

      {msg && (
        <div className="no-print p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {msg}
        </div>
      )}

      <div ref={registerPrintRef}>
      {tab === 'daily-student' && canEdit && (
        <div className="print-sheet bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setDraftStatus({});
                }}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">All Classes</option>
                {classNames.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="no-print flex items-center gap-2">
              <button
                type="button"
                onClick={markAllPresent}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 hover:bg-slate-50"
              >
                Mark All Present
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={saveStudentAttendance}
                className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Attendance'}</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Adm No</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4">Attendance Status</th>
                </tr>
              </thead>
              <tbody>
                {classStudents.map((s) => {
                  const status = getStudentStatus(s.id);
                  return (
                    <tr key={s.id} className="border-b border-slate-100">
                      <td className="py-2.5 px-4 font-mono">{s.admissionNo}</td>
                      <td className="py-2.5 px-4 font-medium text-slate-900">{s.name}</td>
                      <td className="py-2.5 px-4 text-slate-600">{s.className} - {s.section}</td>
                      <td className="py-2.5 px-4">
                        <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
                          {(['Present', 'Absent', 'Leave'] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setDraftStatus((prev) => ({ ...prev, [s.id]: opt }))}
                              className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                                status === opt
                                  ? opt === 'Present'
                                    ? 'bg-emerald-600 text-white'
                                    : opt === 'Absent'
                                    ? 'bg-red-600 text-white'
                                    : 'bg-amber-600 text-white'
                                  : 'bg-white text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'daily-staff' && isAdmin && (
        <div className="print-sheet bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setStaffDraft({});
              }}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              disabled={saving}
              onClick={saveStaffAttendance}
              className="no-print flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save Teacher Attendance</span>
            </button>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-4">Staff Code</th>
                <th className="py-2.5 px-4">Teacher Name</th>
                <th className="py-2.5 px-4">Designation</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody>
              {teachers.map((t) => {
                const status = getStaffStatus(t.id);
                return (
                  <tr key={t.id} className="border-b border-slate-100">
                    <td className="py-2.5 px-4 font-mono">{t.staffCode}</td>
                    <td className="py-2.5 px-4 font-medium">{t.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{t.designation}</td>
                    <td className="py-2.5 px-4">
                      <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
                        {(['Present', 'Absent', 'Leave'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setStaffDraft((prev) => ({ ...prev, [t.id]: opt }))}
                            className={`px-3 py-1.5 text-xs font-medium ${
                              status === opt
                                ? opt === 'Present'
                                  ? 'bg-emerald-600 text-white'
                                  : opt === 'Absent'
                                  ? 'bg-red-600 text-white'
                                  : 'bg-amber-600 text-white'
                                : 'bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'monthly-report' && (
        <div className="print-sheet bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                {data.Settings?.schoolName} — Monthly Attendance Register
              </h3>
              <p className="text-xs text-slate-500">Automatic attendance percentage calculation</p>
            </div>
            <div className="no-print flex items-center gap-3">
              <input
                type="month"
                value={selectedMonthPrefix}
                onChange={(e) => setSelectedMonthPrefix(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              {canEdit && (
                <select
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="All">All Classes</option>
                  {classNames.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Adm No</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4 text-right">Marked Days</th>
                  <th className="py-2.5 px-4 text-right">Present</th>
                  <th className="py-2.5 px-4 text-right">Absent</th>
                  <th className="py-2.5 px-4 text-right">Leave</th>
                  <th className="py-2.5 px-4 text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody>
                {monthlySummary.map((row) => (
                  <tr key={row.stu.id} className="border-b border-slate-100">
                    <td className="py-2.5 px-4 font-mono">{row.stu.admissionNo}</td>
                    <td className="py-2.5 px-4 font-medium">{row.stu.name}</td>
                    <td className="py-2.5 px-4">{row.stu.className} - {row.stu.section}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{row.total}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">{row.present}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-600">{row.absent}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">{row.leave}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {row.pct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
