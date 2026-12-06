import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { exportMarksExcelWorkbook, parseMarksExcelFile } from '../utils/excelMarks';

interface TeacherMarksSheetPageProps {
  shareToken: string;
  schoolId?: string | null;
  onExitToPortal: () => void;
}

interface PublicSheetPayload {
  schoolName: string;
  session: string;
  absentText: string;
  sheet: {
    id: string;
    examId: string;
    examName: string;
    className: string;
    section: string;
    subjectId: string;
    subjectName: string;
    teacherName: string;
    status: 'Sent' | 'In Progress' | 'Completed';
    lastSyncedAt: string | null;
  };
  students: {
    id: string;
    admissionNo: string;
    rollNo: number;
    name: string;
    fatherName: string;
    section: string;
  }[];
  subjects: {
    id: string;
    name: string;
    code: string;
    maxMarks: number;
    passMarks: number;
  }[];
  marks: {
    id: string;
    examId: string;
    studentId: string;
    className: string;
    subjectId: string;
    subjectName: string;
    marksObtained: number;
    maxMarks: number;
    isAbsent?: boolean;
  }[];
}

export const TeacherMarksSheetPage: React.FC<TeacherMarksSheetPageProps> = ({
  shareToken,
  schoolId,
  onExitToPortal,
}) => {
  const [payload, setPayload] = useState<PublicSheetPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Cell state map: key = `${studentId}::${subjectId}`, value = string (e.g. '78', 'AB', '')
  const [cellValues, setCellValues] = useState<Record<string, string>>({});
  const [syncState, setSyncState] = useState<'idle' | 'pending' | 'syncing' | 'saved' | 'error'>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [sheetStatus, setSheetStatus] = useState<'Sent' | 'In Progress' | 'Completed'>('Sent');

  const debounceTimerRef = useRef<number | null>(null);
  const latestCellsRef = useRef<Record<string, string>>({});
  const cellInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const loadSheet = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const qs = schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : '';
      const res = await fetch(`/api/public/marks-sheet/${encodeURIComponent(shareToken)}${qs}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to load marks sheet.');
      }
      const typed = data as PublicSheetPayload;
      setPayload(typed);
      setLastSyncedAt(typed.sheet.lastSyncedAt);
      setSheetStatus(typed.sheet.status);

      const initialCells: Record<string, string> = {};
      for (const stu of typed.students) {
        for (const sub of typed.subjects) {
          const key = `${stu.id}::${sub.id}`;
          const existing = typed.marks.find(
            (m) => m.studentId === stu.id && m.subjectId === sub.id
          );
          if (existing) {
            initialCells[key] = existing.isAbsent ? typed.absentText : String(existing.marksObtained);
          } else {
            initialCells[key] = '';
          }
        }
      }
      setCellValues(initialCells);
      latestCellsRef.current = initialCells;
      setSyncState(typed.sheet.lastSyncedAt ? 'saved' : 'idle');
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Failed to open marks sheet.');
    } finally {
      setLoading(false);
    }
  }, [shareToken, schoolId]);

  useEffect(() => {
    loadSheet();
    return () => {
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    };
  }, [loadSheet]);

  const syncToErp = useCallback(
    async (cellsSnapshot: Record<string, string>, markCompleted = false) => {
      if (!payload) return;
      setSyncState('syncing');
      const absentUpper = (payload.absentText || 'AB').trim().toUpperCase();
      const entries: {
        studentId: string;
        subjectId: string;
        marksObtained: number | string;
        isAbsent: boolean;
      }[] = [];

      for (const stu of payload.students) {
        for (const sub of payload.subjects) {
          const raw = String(cellsSnapshot[`${stu.id}::${sub.id}`] ?? '').trim();
          if (raw === '') continue;
          const upper = raw.toUpperCase();
          const isAbsent = upper === absentUpper || upper === 'AB' || upper === 'ABSENT';
          if (isAbsent) {
            entries.push({ studentId: stu.id, subjectId: sub.id, marksObtained: 0, isAbsent: true });
          } else {
            const parsed = Number(raw);
            if (!Number.isFinite(parsed)) continue;
            entries.push({
              studentId: stu.id,
              subjectId: sub.id,
              marksObtained: Math.max(0, Math.min(sub.maxMarks, parsed)),
              isAbsent: false,
            });
          }
        }
      }

      try {
        const qs = schoolId ? `?schoolId=${encodeURIComponent(schoolId)}` : '';
        const res = await fetch(`/api/public/marks-sheet/${encodeURIComponent(shareToken)}/sync${qs}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entries, markCompleted }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'Sync failed.');
        }
        setSyncState('saved');
        setLastSyncedAt(json.lastSyncedAt);
        setSheetStatus(json.status);
        setStatusMessage(
          markCompleted
            ? `Submitted! ${json.updatedCount} mark(s) finalized and updated in ERP.`
            : `Auto-synced ${json.updatedCount} mark(s) directly to ERP.`
        );
      } catch (err: unknown) {
        setSyncState('error');
        setStatusMessage(err instanceof Error ? err.message : 'Auto-sync failed.');
      }
    },
    [payload, shareToken, schoolId]
  );

  const scheduleAutoSync = useCallback(
    (nextCells: Record<string, string>) => {
      latestCellsRef.current = nextCells;
      setSyncState('pending');
      if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = window.setTimeout(() => {
        syncToErp(latestCellsRef.current, false);
      }, 500);
    },
    [syncToErp]
  );

  const handleCellChange = (studentId: string, subjectId: string, value: string, maxMarks: number) => {
    const trimmed = value.trim();
    const absentUpper = (payload?.absentText || 'AB').toUpperCase();
    let cleaned = value;

    if (trimmed !== '' && trimmed.toUpperCase() !== absentUpper && !/^[aAbB]+$/.test(trimmed)) {
      const numericOnly = trimmed.replace(/[^0-9.]/g, '');
      const num = Number(numericOnly);
      if (numericOnly !== '' && Number.isFinite(num) && num > maxMarks) {
        cleaned = String(maxMarks);
      } else {
        cleaned = numericOnly;
      }
    }

    const key = `${studentId}::${subjectId}`;
    const next = { ...cellValues, [key]: cleaned };
    setCellValues(next);
    scheduleAutoSync(next);
  };

  const handleToggleAbsent = (studentId: string, subjectId: string) => {
    if (!payload) return;
    const key = `${studentId}::${subjectId}`;
    const absentText = payload.absentText || 'AB';
    const current = (cellValues[key] || '').trim().toUpperCase();
    const nextVal = current === absentText.toUpperCase() ? '' : absentText;
    const next = { ...cellValues, [key]: nextVal };
    setCellValues(next);
    scheduleAutoSync(next);
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number
  ) => {
    if (!payload) return;
    let nextRow = rowIdx;
    let nextCol = colIdx;
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      nextRow = Math.min(payload.students.length - 1, rowIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      nextRow = Math.max(0, rowIdx - 1);
    } else if (e.key === 'ArrowRight' && e.currentTarget.selectionStart === e.currentTarget.value.length) {
      nextCol = Math.min(payload.subjects.length - 1, colIdx + 1);
    } else if (e.key === 'ArrowLeft' && e.currentTarget.selectionStart === 0) {
      nextCol = Math.max(0, colIdx - 1);
    } else {
      return;
    }

    const targetStu = payload.students[nextRow];
    const targetSub = payload.subjects[nextCol];
    if (targetStu && targetSub) {
      const ref = cellInputRefs.current[`${targetStu.id}::${targetSub.id}`];
      ref?.focus();
      ref?.select();
    }
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !payload) return;
    try {
      const parsed = await parseMarksExcelFile(
        file,
        payload.students,
        payload.subjects,
        payload.absentText || 'AB'
      );
      if (parsed.entries.length === 0) {
        setStatusMessage('No marks found in the uploaded Excel file.');
        return;
      }
      const next = { ...cellValues };
      for (const item of parsed.entries) {
        next[`${item.studentId}::${item.subjectId}`] = item.isAbsent
          ? payload.absentText || 'AB'
          : String(item.marksObtained);
      }
      setCellValues(next);
      latestCellsRef.current = next;
      await syncToErp(next, false);
    } catch (err: unknown) {
      setSyncState('error');
      setStatusMessage(err instanceof Error ? err.message : 'Failed to read Excel file.');
    }
  };

  const handleDownloadExcelCopy = () => {
    if (!payload) return;
    const currentMarks = payload.students.flatMap((stu) =>
      payload.subjects
        .map((sub) => {
          const val = (cellValues[`${stu.id}::${sub.id}`] || '').trim();
          if (!val) return null;
          const isAbsent = val.toUpperCase() === (payload.absentText || 'AB').toUpperCase();
          return {
            examId: payload.sheet.examId,
            studentId: stu.id,
            subjectId: sub.id,
            marksObtained: isAbsent ? 0 : Number(val) || 0,
            isAbsent,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
    );

    exportMarksExcelWorkbook({
      schoolName: payload.schoolName,
      examName: payload.sheet.examName,
      className: payload.sheet.className,
      sectionLabel: payload.sheet.section,
      teacherName: payload.sheet.teacherName,
      students: payload.students,
      subjects: payload.subjects,
      marks: currentMarks,
      examId: payload.sheet.examId,
      absentText: payload.absentText || 'AB',
    });
  };

  const maxTotalPossible = useMemo(
    () => (payload ? payload.subjects.reduce((sum, s) => sum + s.maxMarks, 0) : 0),
    [payload]
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
          <span>Loading Teacher Live Excel Marks Sheet...</span>
        </div>
      </div>
    );
  }

  if (loadError || !payload) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4 shadow-sm">
          <FileSpreadsheet className="w-10 h-10 text-rose-600 mx-auto" />
          <h1 className="font-display text-lg font-bold text-slate-900">Marks Sheet Unavailable</h1>
          <p className="text-xs text-slate-600">{loadError || 'This link is invalid or expired.'}</p>
          <button
            type="button"
            onClick={onExitToPortal}
            className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
          >
            Go to School ERP Login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      {/* Top Spreadsheet Toolbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                {payload.schoolName} — Teacher Live Marks Sheet
              </div>
              <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2">
                <span className="font-semibold text-blue-700">{payload.sheet.examName}</span>
                <span>·</span>
                <span>{payload.sheet.className}{payload.sheet.section !== 'All' ? ` (${payload.sheet.section})` : ''}</span>
                <span>·</span>
                <span>{payload.sheet.subjectName}</span>
                <span>·</span>
                <span>Teacher: <strong>{payload.sheet.teacherName}</strong></span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live ERP Auto-Sync Status */}
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                syncState === 'syncing' || syncState === 'pending'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : syncState === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {syncState === 'syncing' || syncState === 'pending' ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Auto-syncing to ERP...</span>
                </>
              ) : syncState === 'error' ? (
                <span>Sync Error</span>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    Auto-Saved to ERP
                    {lastSyncedAt ? ` (${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })})` : ''}
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleDownloadExcelCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .xlsx</span>
            </button>

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Import .xlsx</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelUpload} className="hidden" />
            </label>

            <button
              type="button"
              onClick={() => syncToErp(latestCellsRef.current, true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>{sheetStatus === 'Completed' ? 'Submitted to ERP' : 'Submit Final Marks'}</span>
            </button>

            <button
              type="button"
              onClick={onExitToPortal}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
            >
              ERP Login
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto p-4 sm:p-6 space-y-4">
        {statusMessage && (
          <div
            className={`p-3 rounded-lg border text-xs ${
              syncState === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {statusMessage}
          </div>
        )}

        <div className="bg-white border border-slate-300 rounded-lg overflow-hidden shadow-sm">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div>
              <strong>Excel-Style Live Grid:</strong> Type marks directly (0 to Max) or click <strong>{payload.absentText}</strong> for absent. Use <strong>Enter / Arrow keys</strong> to move between cells — every change automatically updates ERP Results &amp; Merit Positions.
            </div>
            <div className="font-mono text-[11px] text-slate-500">
              {payload.students.length} Students · {payload.subjects.length} Subject(s)
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-emerald-50/70 border-b border-slate-300 text-slate-700">
                  <th className="py-2.5 px-3 border-r border-slate-200 w-12 font-mono">#</th>
                  <th className="py-2.5 px-3 border-r border-slate-200 w-20 font-mono">Adm No</th>
                  <th className="py-2.5 px-3 border-r border-slate-200 w-20 font-mono">Roll No</th>
                  <th className="py-2.5 px-3 border-r border-slate-200 min-w-[200px]">Student Name</th>
                  {payload.subjects.map((sub) => (
                    <th key={sub.id} className="py-2.5 px-3 border-r border-slate-200 text-center min-w-[130px]">
                      <div className="font-bold text-slate-900">{sub.name}</div>
                      <div className="text-[10px] font-mono text-slate-500">
                        Max {sub.maxMarks} · Pass {sub.passMarks}
                      </div>
                    </th>
                  ))}
                  <th className="py-2.5 px-3 border-r border-slate-200 text-right w-24">Total</th>
                  <th className="py-2.5 px-3 text-right w-20">%</th>
                </tr>
              </thead>
              <tbody>
                {payload.students.map((stu, rowIdx) => {
                  const rowSum = payload.subjects.reduce((sum, sub) => {
                    const val = (cellValues[`${stu.id}::${sub.id}`] || '').trim();
                    if (!val || val.toUpperCase() === (payload.absentText || 'AB').toUpperCase()) return sum;
                    const n = Number(val);
                    return sum + (Number.isFinite(n) ? n : 0);
                  }, 0);
                  const pct = maxTotalPossible > 0 ? ((rowSum / maxTotalPossible) * 100).toFixed(1) : '0.0';

                  return (
                    <tr key={stu.id} className="border-b border-slate-200 hover:bg-blue-50/30">
                      <td className="py-1.5 px-3 border-r border-slate-200 font-mono text-slate-400">
                        {rowIdx + 1}
                      </td>
                      <td className="py-1.5 px-3 border-r border-slate-200 font-mono text-slate-700">
                        {stu.admissionNo}
                      </td>
                      <td className="py-1.5 px-3 border-r border-slate-200 font-mono font-bold text-slate-900">
                        {stu.rollNo}
                      </td>
                      <td className="py-1.5 px-3 border-r border-slate-200">
                        <div className="font-semibold text-slate-900">{stu.name}</div>
                        <div className="text-[10px] text-slate-500">Sec {stu.section} · {stu.fatherName}</div>
                      </td>
                      {payload.subjects.map((sub, colIdx) => {
                        const key = `${stu.id}::${sub.id}`;
                        const val = cellValues[key] ?? '';
                        const isAbs = val.trim().toUpperCase() === (payload.absentText || 'AB').toUpperCase();
                        return (
                          <td key={sub.id} className="p-1 border-r border-slate-200">
                            <div className="flex items-center gap-1">
                              <input
                                ref={(el) => {
                                  cellInputRefs.current[key] = el;
                                }}
                                type="text"
                                inputMode="decimal"
                                value={val}
                                placeholder="0"
                                onKeyDown={(e) => handleCellKeyDown(e, rowIdx, colIdx)}
                                onChange={(e) => handleCellChange(stu.id, sub.id, e.target.value, sub.maxMarks)}
                                className={`w-full px-2 py-1.5 text-right font-mono text-xs border rounded focus:outline-none focus:ring-2 focus:ring-emerald-600 ${
                                  isAbs
                                    ? 'bg-rose-50 border-rose-300 text-rose-700 font-bold'
                                    : 'bg-white border-slate-300 text-slate-900'
                                }`}
                              />
                              <button
                                type="button"
                                tabIndex={-1}
                                onClick={() => handleToggleAbsent(stu.id, sub.id)}
                                className={`px-1.5 py-1 rounded text-[10px] font-mono border shrink-0 ${
                                  isAbs
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                                }`}
                                title={`Mark ${payload.absentText}`}
                              >
                                {payload.absentText}
                              </button>
                            </div>
                          </td>
                        );
                      })}
                      <td className="py-1.5 px-3 border-r border-slate-200 text-right font-mono font-bold text-slate-900">
                        {rowSum} / {maxTotalPossible}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono font-semibold text-blue-700">
                        {pct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
};
