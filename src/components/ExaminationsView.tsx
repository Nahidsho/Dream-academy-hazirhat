import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CalendarDays,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  Link2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AuthUserPublic,
  ErpDatabase,
  ExamScheduleClassEntry,
  ExamScheduleRecord,
  GradeRuleRecord,
  MarksSheetAssignment,
  ResultRecord,
  StudentRecord,
} from '../types/erp';
import { apiRequest, formatDateIN, getClassNames } from '../utils/format';
import { getSchoolLogoUrl } from '../utils/schoolLogo';
import { exportMarksExcelWorkbook, parseMarksExcelFile } from '../utils/excelMarks';
import { PrintToolbar } from './PrintToolbar';

interface ExaminationsViewProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase>;
  token: string;
  initialSubTab?: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
}

interface AdmitScheduleRow {
  id: string;
  dateLabel: string;
  firstMeeting: string;
  secondMeeting: string;
}

type ExamTab =
  | 'results'
  | 'schedule'
  | 'routine'
  | 'admit-card'
  | 'desk-slip'
  | 'marks'
  | 'excel-sync'
  | 'grading'
  | 'create';

const VALID_TABS: ExamTab[] = [
  'results',
  'schedule',
  'routine',
  'admit-card',
  'desk-slip',
  'marks',
  'excel-sync',
  'grading',
  'create',
];

export const ExaminationsView: React.FC<ExaminationsViewProps> = ({
  user,
  data,
  token,
  initialSubTab,
  onStateUpdate,
}) => {
  const canEditMarks = user.role === 'admin' || user.role === 'teacher';
  const isAdmin = user.role === 'admin';
  const classNames = useMemo(() => getClassNames(data), [data]);
  const exams = data.Examinations || [];
  const examSchedules = data.ExamSchedules || [];
  const gradingRules = data.GradingRules || [];
  const students = data.Students || [];
  const subjects = data.Subjects || [];
  const marks = data.Marks || [];
  const results = data.Results || [];
  const settings = data.Settings;

  const defaultClassWithStudents = useMemo(() => {
    const classWithStudent = classNames.find((c) => students.some((s) => s.className === c));
    return classWithStudent || classNames[0] || 'Class VIII';
  }, [classNames, students]);

  const [tab, setTab] = useState<ExamTab>(() => {
    if (initialSubTab && VALID_TABS.includes(initialSubTab as ExamTab)) {
      return initialSubTab as ExamTab;
    }
    return 'results';
  });

  const [selectedExamId, setSelectedExamId] = useState<string>(exams[0]?.id || 'EXM-UNIT1');
  const [selectedClass, setSelectedClass] = useState<string>(defaultClassWithStudents);
  const [marksDraft, setMarksDraft] = useState<Record<string, number>>({});
  const [absentDraft, setAbsentDraft] = useState<Record<string, boolean>>({});
  const [reportCardResult, setReportCardResult] = useState<ResultRecord | null>(null);
  const reportCardRef = useRef<HTMLDivElement | null>(null);

  // Set Exam Schedule modal/editor state
  const [scheduleExamId, setScheduleExamId] = useState<string>(exams[0]?.id || 'EXM-UNIT1');
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const [addingSchedule, setAddingSchedule] = useState<boolean>(false);
  const [scheduleDateInput, setScheduleDateInput] = useState<string>('2026-07-02');
  const [scheduleClassMap, setScheduleClassMap] = useState<Record<string, ExamScheduleClassEntry>>({});
  const [deleteScheduleTarget, setDeleteScheduleTarget] = useState<ExamScheduleRecord | null>(null);
  const [deleteExamTargetId, setDeleteExamTargetId] = useState<string | null>(null);

  // Class-wise Exam Routine PDF (4 per A4 Page) state
  const [routineExamId, setRoutineExamId] = useState<string>(exams[0]?.id || 'EXM-UNIT1');
  const [routineSelectedClasses, setRoutineSelectedClasses] = useState<string[]>([]);
  const [routineMeeting1Label, setRoutineMeeting1Label] = useState<string>('1st Meeting (10:00 AM)');
  const [routineMeeting2Label, setRoutineMeeting2Label] = useState<string>('2nd Meeting (01:00 PM)');
  const [routineNotice, setRoutineNotice] = useState<string>(
    'Reporting time: 30 minutes before exam. Admit card is mandatory.'
  );
  const [routineSignatureLabel, setRoutineSignatureLabel] = useState<string>('Principal / Exam Controller');
  const [routineOnlyScheduledDates, setRoutineOnlyScheduledDates] = useState<boolean>(true);
  const routinePrintRef = useRef<HTMLDivElement | null>(null);
  const routinePreviewAnchorRef = useRef<HTMLDivElement | null>(null);

  // Grading rules editor state
  const [rulesDraft, setRulesDraft] = useState<GradeRuleRecord[]>(() =>
    gradingRules.map((r) => ({ ...r }))
  );
  const [passPctDraft, setPassPctDraft] = useState<number>(settings?.passPercentage ?? 35);
  const [absentTextDraft, setAbsentTextDraft] = useState<string>(settings?.absentText || 'AB');

  // Admit Card Generator state (all hooks placed strictly above any early returns)
  const [admitExamId, setAdmitExamId] = useState<string>(exams[0]?.id || 'EXM-UNIT1');
  const [admitClass, setAdmitClass] = useState<string>(defaultClassWithStudents);
  const [admitSection, setAdmitSection] = useState<string>('A');
  const [admitStartFrom, setAdmitStartFrom] = useState<string>('2026-06-21');
  const [admitEndTo, setAdmitEndTo] = useState<string>('2026-06-30');
  const [admitMeeting1Label, setAdmitMeeting1Label] = useState<string>('1st Meeting');
  const [admitMeeting2Label, setAdmitMeeting2Label] = useState<string>('2nd Meeting');
  const [admitNotice, setAdmitNotice] = useState<string>(
    'No Entry without admit card. Please come in proper school dress'
  );
  const [admitTitleFormat, setAdmitTitleFormat] = useState<'Large Format' | 'Compact Format'>('Large Format');
  const [includeTimetable, setIncludeTimetable] = useState<boolean>(true);
  const [admitFormatMode, setAdmitFormatMode] = useState<'Format 1' | 'Format 2' | 'With Signature'>(
    'With Signature'
  );
  const [timetableFontSize, setTimetableFontSize] = useState<number>(12);
  const [editingSignatures, setEditingSignatures] = useState<boolean>(false);
  const [sigLabels, setSigLabels] = useState({
    left: '(Class Teacher)',
    middle: '(Manager)',
    right: '(Principal)',
  });
  const [selectedStudentIds, setSelectedStudentIds] = useState<Record<string, boolean>>({});
  const [showAdmitPreview, setShowAdmitPreview] = useState<boolean>(false);
  const [editingAdmitSchedule, setEditingAdmitSchedule] = useState<boolean>(false);
  const admitPrintRef = useRef<HTMLDivElement | null>(null);

  // Exam Desk Slip PDF Generator state (6 / 8 / 12 cut-ready slips per A4 page)
  const [deskExamId, setDeskExamId] = useState<string>(exams[0]?.id || 'EXM-UNIT1');
  const [deskClass, setDeskClass] = useState<string>(defaultClassWithStudents);
  const [deskSection, setDeskSection] = useState<string>('All');
  const [deskRoomNo, setDeskRoomNo] = useState<string>('');
  const [deskLayoutPerPage, setDeskLayoutPerPage] = useState<6 | 8 | 12>(8);
  const [deskShowPhoto, setDeskShowPhoto] = useState<boolean>(true);
  const [deskShowFatherName, setDeskShowFatherName] = useState<boolean>(true);
  const [deskSelectedIds, setDeskSelectedIds] = useState<Record<string, boolean>>({});
  const deskPrintRef = useRef<HTMLDivElement | null>(null);
  const deskPreviewAnchorRef = useRef<HTMLDivElement | null>(null);

  const [newExam, setNewExam] = useState({
    name: '',
    startDate: '2027-02-15',
    endDate: '2027-02-26',
    status: 'Scheduled' as 'Scheduled' | 'Ongoing' | 'Published',
  });

  // Excel & Live Teacher Sheet Sync state
  const teachers = data.Teachers || [];
  const marksSheets = (data.MarksSheets || []) as MarksSheetAssignment[];
  const [syncExamId, setSyncExamId] = useState<string>(exams[0]?.id || 'EXM-UNIT1');
  const [syncClass, setSyncClass] = useState<string>(defaultClassWithStudents);
  const [syncSection, setSyncSection] = useState<string>('All');
  const [syncSubjectId, setSyncSubjectId] = useState<string>('All');
  const [syncTeacherId, setSyncTeacherId] = useState<string>(teachers[0]?.id || '');
  const [syncTeacherName, setSyncTeacherName] = useState<string>(teachers[0]?.name || '');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<{
    fileName: string;
    updatedCount: number;
    skippedCount: number;
    warnings: string[];
  } | null>(null);
  const [autoPollEnabled, setAutoPollEnabled] = useState<boolean>(true);
  const [lastLiveRefresh, setLastLiveRefresh] = useState<string>('');

  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (initialSubTab && VALID_TABS.includes(initialSubTab as ExamTab)) {
      setTab(initialSubTab as ExamTab);
      setShowAdmitPreview(false);
      setReportCardResult(null);
    }
  }, [initialSubTab]);

  useEffect(() => {
    if (!selectedExamId && exams[0]?.id) setSelectedExamId(exams[0].id);
    if (!scheduleExamId && exams[0]?.id) setScheduleExamId(exams[0].id);
    if (!routineExamId && exams[0]?.id) setRoutineExamId(exams[0].id);
    if (!admitExamId && exams[0]?.id) setAdmitExamId(exams[0].id);
    if (!deskExamId && exams[0]?.id) setDeskExamId(exams[0].id);
    if (!syncExamId && exams[0]?.id) setSyncExamId(exams[0].id);
  }, [exams, selectedExamId, scheduleExamId, routineExamId, admitExamId, deskExamId, syncExamId]);

  useEffect(() => {
    if (!selectedClass && defaultClassWithStudents) {
      setSelectedClass(defaultClassWithStudents);
    }
    if (!admitClass && defaultClassWithStudents) {
      setAdmitClass(defaultClassWithStudents);
    }
    if (!deskClass && defaultClassWithStudents) {
      setDeskClass(defaultClassWithStudents);
    }
    if (!syncClass && defaultClassWithStudents) {
      setSyncClass(defaultClassWithStudents);
    }
  }, [defaultClassWithStudents, selectedClass, admitClass, deskClass, syncClass]);

  useEffect(() => {
    if (classNames.length > 0 && routineSelectedClasses.length === 0) {
      if (user.role === 'student' || user.role === 'parent') {
        const stuClasses = Array.from(new Set(students.map((s) => s.className).filter(Boolean)));
        setRoutineSelectedClasses(stuClasses.length > 0 ? stuClasses : classNames);
      } else {
        setRoutineSelectedClasses(classNames);
      }
    }
  }, [classNames, routineSelectedClasses.length, user.role, students]);

  // Poll ERP state periodically while active live teacher sheets exist so teacher marks appear automatically
  useEffect(() => {
    if (!canEditMarks || !autoPollEnabled || marksSheets.length === 0) return;
    if (tab !== 'excel-sync' && tab !== 'marks' && tab !== 'results') return;
    const id = window.setInterval(async () => {
      try {
        const fresh = await apiRequest<Partial<ErpDatabase>>('/api/erp/state', {}, token);
        onStateUpdate(fresh);
        setLastLiveRefresh(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      } catch {
        // silent background poll
      }
    }, 6000);
    return () => window.clearInterval(id);
  }, [canEditMarks, autoPollEnabled, marksSheets.length, tab, token, onStateUpdate]);

  useEffect(() => {
    if (gradingRules.length > 0) {
      setRulesDraft(gradingRules.map((r) => ({ ...r })));
    }
  }, [gradingRules]);

  useEffect(() => {
    if (typeof settings?.passPercentage === 'number') setPassPctDraft(settings.passPercentage);
    if (settings?.absentText) setAbsentTextDraft(settings.absentText);
  }, [settings?.passPercentage, settings?.absentText]);

  const admitExamObj = useMemo(
    () => exams.find((e) => e.id === admitExamId) || exams[0] || null,
    [exams, admitExamId]
  );
  const admitExamName = admitExamObj?.name || 'FIRST UNIT TEST';

  const activeExamSchedules = useMemo(() => {
    return examSchedules
      .filter((s) => s.examId === scheduleExamId || (!s.examId && scheduleExamId === exams[0]?.id))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [examSchedules, scheduleExamId, exams]);

  // Class-wise Exam Routine PDF (4 cards per A4 page) memos
  const routineExamObj = useMemo(
    () => exams.find((e) => e.id === routineExamId) || exams[0] || null,
    [exams, routineExamId]
  );
  const routineExamName = routineExamObj?.name || 'Examination';

  const routineExamSchedules = useMemo(() => {
    return examSchedules
      .filter((s) => s.examId === routineExamId || (!s.examId && routineExamId === exams[0]?.id))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [examSchedules, routineExamId, exams]);

  const scheduledRoutineClassNames = useMemo(() => {
    return classNames.filter((cls) =>
      routineExamSchedules.some((row) => {
        const entry = row.classes?.[cls];
        const first = entry?.firstMeeting?.trim() || '---';
        const second = entry?.secondMeeting?.trim() || '---';
        return first !== '---' || second !== '---';
      })
    );
  }, [classNames, routineExamSchedules]);

  const routineClassCards = useMemo(() => {
    const selectedSet = new Set(routineSelectedClasses);
    const chosenClasses = classNames.filter((c) => selectedSet.has(c));

    return chosenClasses.map((cls) => {
      const rows = routineExamSchedules
        .map((row) => {
          const entry = row.classes?.[cls];
          const first = entry?.firstMeeting?.trim() || '---';
          const second = entry?.secondMeeting?.trim() || '---';
          const parsed = row.date ? new Date(`${row.date}T00:00:00`) : null;
          const weekday =
            parsed && !Number.isNaN(parsed.getTime())
              ? parsed.toLocaleDateString('en-US', { weekday: 'short' })
              : '';
          return {
            id: row.id,
            date: row.date,
            dateLabel: row.dateLabel || formatDateIN(row.date),
            weekday,
            firstMeeting: first,
            secondMeeting: second,
          };
        })
        .filter((r) => !routineOnlyScheduledDates || r.firstMeeting !== '---' || r.secondMeeting !== '---');

      const hasFirst = rows.some((r) => r.firstMeeting !== '' && r.firstMeeting !== '---');
      const hasSecond = rows.some((r) => r.secondMeeting !== '' && r.secondMeeting !== '---');
      return {
        className: cls,
        rows,
        hasFirst,
        hasSecond,
      };
    });
  }, [classNames, routineSelectedClasses, routineExamSchedules, routineOnlyScheduledDates]);

  const routinePages = useMemo(() => {
    const pages: typeof routineClassCards[] = [];
    for (let i = 0; i < routineClassCards.length; i += 4) {
      pages.push(routineClassCards.slice(i, i + 4));
    }
    return pages;
  }, [routineClassCards]);

  const toggleRoutineClass = (cls: string) => {
    setRoutineSelectedClasses((prev) =>
      prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
    );
  };

  // Derived schedule rows for Admit Card (automatically pulled from saved ExamSchedules for selected Exam + Class)
  const derivedAdmitScheduleRows = useMemo<AdmitScheduleRow[]>(() => {
    const matching = examSchedules
      .filter((s) => s.examId === admitExamId || s.examName === admitExamName)
      .sort((a, b) => a.date.localeCompare(b.date));

    const filteredByClass: AdmitScheduleRow[] = [];
    for (const row of matching) {
      const entry = row.classes?.[admitClass];
      const first = entry?.firstMeeting?.trim() || '---';
      const second = entry?.secondMeeting?.trim() || '---';
      if (first !== '---' || second !== '---') {
        filteredByClass.push({
          id: row.id,
          dateLabel: row.dateLabel,
          firstMeeting: first,
          secondMeeting: second,
        });
      }
    }
    return filteredByClass;
  }, [examSchedules, admitExamId, admitExamName, admitClass]);

  const [admitScheduleOverride, setAdmitScheduleOverride] = useState<AdmitScheduleRow[] | null>(null);

  useEffect(() => {
    setAdmitScheduleOverride(null);
  }, [admitExamId, admitClass]);

  const scheduleRows = admitScheduleOverride ?? derivedAdmitScheduleRows;

  const classSubjects = useMemo(
    () => subjects.filter((s) => s.className === selectedClass),
    [subjects, selectedClass]
  );
  const classStudents = useMemo(
    () => students.filter((s) => s.className === selectedClass),
    [students, selectedClass]
  );

  const admitSections = useMemo(() => {
    const secs = Array.from(
      new Set(
        students
          .filter((s) => s.className === admitClass)
          .map((s) => s.section || 'A')
      )
    );
    return secs.length > 0 ? secs : ['A', 'B'];
  }, [students, admitClass]);

  const admitFilteredStudents = useMemo(() => {
    return students
      .filter((s) => s.status === 'Active')
      .filter((s) => s.className === admitClass)
      .filter((s) => (admitSection === 'All' ? true : (s.section || 'A') === admitSection))
      .sort((a, b) => a.rollNo - b.rollNo);
  }, [students, admitClass, admitSection]);

  useEffect(() => {
    const initialMap: Record<string, boolean> = {};
    for (const s of admitFilteredStudents) {
      initialMap[s.id] = true;
    }
    setSelectedStudentIds(initialMap);
  }, [admitFilteredStudents]);

  const selectedAdmitStudents = useMemo(
    () => admitFilteredStudents.filter((s) => selectedStudentIds[s.id]),
    [admitFilteredStudents, selectedStudentIds]
  );

  const admitCardPairs = useMemo(() => {
    const pairs: StudentRecord[][] = [];
    for (let i = 0; i < selectedAdmitStudents.length; i += 2) {
      pairs.push(selectedAdmitStudents.slice(i, i + 2));
    }
    return pairs;
  }, [selectedAdmitStudents]);

  // Exam Desk Slip memos & helpers
  const deskExamObj = useMemo(
    () => exams.find((e) => e.id === deskExamId) || exams[0] || null,
    [exams, deskExamId]
  );
  const deskExamName = deskExamObj?.name || 'FIRST UNIT TEST';

  const deskSections = useMemo(() => {
    const secs = Array.from(
      new Set(
        students
          .filter((s) => (deskClass === 'All' ? true : s.className === deskClass))
          .map((s) => s.section || 'A')
      )
    ).sort();
    return secs.length > 0 ? secs : ['A', 'B'];
  }, [students, deskClass]);

  const deskFilteredStudents = useMemo(() => {
    return students
      .filter((s) => s.status === 'Active')
      .filter((s) => (deskClass === 'All' ? true : s.className === deskClass))
      .filter((s) => (deskSection === 'All' ? true : (s.section || 'A') === deskSection))
      .sort((a, b) => {
        const clsA = classNames.indexOf(a.className);
        const clsB = classNames.indexOf(b.className);
        if (clsA !== clsB) return clsA - clsB;
        const secCmp = (a.section || 'A').localeCompare(b.section || 'A');
        if (secCmp !== 0) return secCmp;
        return a.rollNo - b.rollNo;
      });
  }, [students, deskClass, deskSection, classNames]);

  useEffect(() => {
    const initialMap: Record<string, boolean> = {};
    for (const s of deskFilteredStudents) {
      initialMap[s.id] = true;
    }
    setDeskSelectedIds(initialMap);
  }, [deskFilteredStudents]);

  const selectedDeskStudents = useMemo(
    () => deskFilteredStudents.filter((s) => deskSelectedIds[s.id]),
    [deskFilteredStudents, deskSelectedIds]
  );

  const deskPages = useMemo(() => {
    const pages: StudentRecord[][] = [];
    const perPage = deskLayoutPerPage;
    for (let i = 0; i < selectedDeskStudents.length; i += perPage) {
      pages.push(selectedDeskStudents.slice(i, i + perPage));
    }
    return pages;
  }, [selectedDeskStudents, deskLayoutPerPage]);

  const allDeskSelected =
    deskFilteredStudents.length > 0 && deskFilteredStudents.every((s) => Boolean(deskSelectedIds[s.id]));

  const toggleAllDeskStudents = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    for (const s of deskFilteredStudents) {
      next[s.id] = checked;
    }
    setDeskSelectedIds(next);
  };

  const hasFirstMeetingSubjects = useMemo(
    () => scheduleRows.some((r) => r.firstMeeting.trim() !== '' && r.firstMeeting.trim() !== '---'),
    [scheduleRows]
  );

  const hasSecondMeetingSubjects = useMemo(
    () => scheduleRows.some((r) => r.secondMeeting.trim() !== '' && r.secondMeeting.trim() !== '---'),
    [scheduleRows]
  );

  const allAdmitSelected =
    admitFilteredStudents.length > 0 && admitFilteredStudents.every((s) => Boolean(selectedStudentIds[s.id]));

  const toggleAllAdmitStudents = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    for (const s of admitFilteredStudents) {
      next[s.id] = checked;
    }
    setSelectedStudentIds(next);
  };

  const applyFilterAdmitStudents = () => {
    const next: Record<string, boolean> = {};
    for (const s of admitFilteredStudents) {
      next[s.id] = true;
    }
    setSelectedStudentIds(next);
    setMsg(`Filtered ${admitFilteredStudents.length} active student(s) in ${admitClass} (${admitSection}).`);
  };

  // Exam Schedule Editor handlers
  const openAddScheduleEditor = () => {
    const map: Record<string, ExamScheduleClassEntry> = {};
    for (const cls of classNames) {
      map[cls] = { firstMeeting: '---', secondMeeting: '---' };
    }
    setScheduleClassMap(map);
    setScheduleDateInput(new Date().toISOString().slice(0, 10));
    setEditingScheduleId(null);
    setAddingSchedule(true);
    setErr('');
    setMsg('');
  };

  const openEditScheduleEditor = (row: ExamScheduleRecord) => {
    const map: Record<string, ExamScheduleClassEntry> = {};
    for (const cls of classNames) {
      map[cls] = {
        firstMeeting: row.classes?.[cls]?.firstMeeting || '---',
        secondMeeting: row.classes?.[cls]?.secondMeeting || '---',
      };
    }
    setScheduleClassMap(map);
    setScheduleDateInput(row.date);
    setEditingScheduleId(row.id);
    setAddingSchedule(false);
    setErr('');
    setMsg('');
  };

  const handleSaveScheduleEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const targetExam = exams.find((ex) => ex.id === scheduleExamId);
      if (editingScheduleId) {
        const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
          `/api/exam-schedules/${encodeURIComponent(editingScheduleId)}`,
          {
            method: 'PUT',
            body: JSON.stringify({
              date: scheduleDateInput,
              classes: scheduleClassMap,
            }),
          },
          token
        );
        onStateUpdate(res.state);
        setMsg('Exam schedule date updated across classes.');
      } else {
        const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
          '/api/exam-schedules',
          {
            method: 'POST',
            body: JSON.stringify({
              examId: scheduleExamId,
              examName: targetExam?.name || 'FIRST UNIT TEST',
              date: scheduleDateInput,
              classes: scheduleClassMap,
            }),
          },
          token
        );
        onStateUpdate(res.state);
        setMsg('New exam schedule date added.');
      }
      setEditingScheduleId(null);
      setAddingSchedule(false);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to save exam schedule.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteScheduleRow = async (row: ExamScheduleRecord) => {
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/exam-schedules/${encodeURIComponent(row.id)}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
      setDeleteScheduleTarget(null);
      setMsg(`Deleted exam schedule for ${row.dateLabel}.`);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to delete schedule row.');
      setDeleteScheduleTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const isMarkAbsent = (studentId: string, subjectId: string): boolean => {
    const key = `${studentId}::${subjectId}`;
    if (absentDraft[key] !== undefined) return absentDraft[key];
    const existing = marks.find(
      (m) => m.examId === selectedExamId && m.studentId === studentId && m.subjectId === subjectId
    );
    return Boolean(existing?.isAbsent);
  };

  const getMarkValue = (studentId: string, subjectId: string): number => {
    const key = `${studentId}::${subjectId}`;
    if (marksDraft[key] !== undefined) return marksDraft[key];
    const existing = marks.find(
      (m) => m.examId === selectedExamId && m.studentId === studentId && m.subjectId === subjectId
    );
    return existing ? existing.marksObtained : 0;
  };

  const handleSaveMarks = async () => {
    if (!selectedExamId) return;
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const entries: { studentId: string; subjectId: string; marksObtained: number; isAbsent: boolean }[] = [];
      for (const stu of classStudents) {
        for (const sub of classSubjects) {
          const isAbs = isMarkAbsent(stu.id, sub.id);
          entries.push({
            studentId: stu.id,
            subjectId: sub.id,
            marksObtained: isAbs ? 0 : getMarkValue(stu.id, sub.id),
            isAbsent: isAbs,
          });
        }
      }
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/marks',
        {
          method: 'POST',
          body: JSON.stringify({ examId: selectedExamId, className: selectedClass, entries }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Saved marks and recalculated class results & merit positions for ${selectedClass}.`);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to save marks.');
    } finally {
      setSaving(false);
    }
  };

  const syncClassSubjects = useMemo(
    () => subjects.filter((s) => s.className === syncClass),
    [subjects, syncClass]
  );

  const syncTargetStudents = useMemo(
    () =>
      students.filter(
        (s) =>
          s.status === 'Active' &&
          s.className === syncClass &&
          (syncSection === 'All' || s.section === syncSection)
      ),
    [students, syncClass, syncSection]
  );

  const syncTargetSubjects = useMemo(
    () =>
      syncSubjectId === 'All'
        ? syncClassSubjects
        : syncClassSubjects.filter((sub) => sub.id === syncSubjectId),
    [syncClassSubjects, syncSubjectId]
  );

  const buildSheetShareUrl = (shareToken: string) => {
    const sid = user.schoolId ? `&schoolId=${encodeURIComponent(user.schoolId)}` : '';
    return `${window.location.origin}/?marksSheet=${encodeURIComponent(shareToken)}${sid}`;
  };

  const handleDownloadExcelTemplate = (
    targetExamId: string,
    targetClass: string,
    targetSection: string,
    targetSubjects: typeof classSubjects,
    teacherLabel?: string
  ) => {
    const examObj = exams.find((e) => e.id === targetExamId);
    const targetStudents = students.filter(
      (s) =>
        s.status === 'Active' &&
        s.className === targetClass &&
        (targetSection === 'All' || s.section === targetSection)
    );
    if (targetStudents.length === 0 || targetSubjects.length === 0) {
      setErr(`No active students or subjects found for ${targetClass}.`);
      return;
    }
    exportMarksExcelWorkbook({
      schoolName: settings?.schoolName || 'School ERP',
      examName: examObj?.name || 'Examination',
      className: targetClass,
      sectionLabel: targetSection,
      teacherName: teacherLabel,
      students: targetStudents,
      subjects: targetSubjects,
      marks,
      examId: targetExamId,
      absentText: absentTextDraft || 'AB',
    });
    setErr('');
    setMsg(`Downloaded Excel marksheet (.xlsx) for ${targetClass}${targetSubjects.length === 1 ? ` (${targetSubjects[0].name})` : ''}.`);
  };

  const handleImportExcelFile = async (
    file: File,
    targetExamId: string,
    targetClass: string
  ) => {
    setSaving(true);
    setErr('');
    setMsg('');
    setImportSummary(null);
    try {
      const targetStudents = students.filter((s) => s.className === targetClass);
      const targetSubjects = subjects.filter((s) => s.className === targetClass);
      const parsed = await parseMarksExcelFile(
        file,
        targetStudents,
        targetSubjects,
        absentTextDraft || 'AB'
      );
      if (parsed.entries.length === 0) {
        throw new Error('No filled numeric marks or AB entries found in this Excel sheet.');
      }
      const res = await apiRequest<{
        updatedCount: number;
        skippedCount: number;
        state: Partial<ErpDatabase>;
      }>(
        '/api/marks/import-excel',
        {
          method: 'POST',
          body: JSON.stringify({
            examId: targetExamId,
            className: targetClass,
            sourceFileName: file.name,
            entries: parsed.entries,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setMarksDraft({});
      setAbsentDraft({});
      setImportSummary({
        fileName: file.name,
        updatedCount: res.updatedCount,
        skippedCount: res.skippedCount,
        warnings: parsed.warnings,
      });
      setMsg(
        `Excel synced! Automatically updated ${res.updatedCount} mark(s) for ${targetClass} and recalculated Results & Ranks.`
      );
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to import Excel marksheet.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateLiveTeacherSheet = async (mode: 'live-link' | 'excel-file') => {
    if (!syncExamId || !syncClass) {
      setErr('Select an Examination and Class.');
      return;
    }
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const linkedTeacher = teachers.find((t) => t.id === syncTeacherId);
      const res = await apiRequest<{ sheet: MarksSheetAssignment; state: Partial<ErpDatabase> }>(
        '/api/marks-sheets',
        {
          method: 'POST',
          body: JSON.stringify({
            examId: syncExamId,
            className: syncClass,
            section: syncSection,
            subjectId: syncSubjectId,
            teacherId: linkedTeacher?.id,
            teacherName: syncTeacherName.trim() || linkedTeacher?.name || 'Subject Teacher',
            teacherMobile: linkedTeacher?.mobile || '',
            mode,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      if (mode === 'excel-file') {
        handleDownloadExcelTemplate(
          syncExamId,
          syncClass,
          syncSection,
          syncTargetSubjects,
          res.sheet.teacherName
        );
      } else {
        const shareUrl = buildSheetShareUrl(res.sheet.shareToken);
        navigator.clipboard?.writeText(shareUrl).catch(() => undefined);
        setCopiedToken(res.sheet.shareToken);
        window.setTimeout(() => setCopiedToken(null), 2500);
        setMsg(
          `Live Teacher Marks Sheet created & link copied! Any marks entered by ${res.sheet.teacherName} will automatically update in ERP.`
        );
      }
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to create teacher marks sheet.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeMarksSheet = async (sheetId: string) => {
    setSaving(true);
    setErr('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/marks-sheets/${encodeURIComponent(sheetId)}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
      setMsg('Teacher marks sheet assignment removed.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to remove sheet link.');
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshErpNow = async () => {
    try {
      const fresh = await apiRequest<Partial<ErpDatabase>>('/api/erp/state', {}, token);
      onStateUpdate(fresh);
      setLastLiveRefresh(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Refresh failed.');
    }
  };

  const handleSaveGradingRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/grading-rules',
        {
          method: 'PUT',
          body: JSON.stringify({
            rules: rulesDraft,
            passPercentage: Number(passPctDraft),
            absentText: absentTextDraft,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg('Grading scale, pass percentage, and absent indicator saved.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to save grading rules.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ exam: { id: string }; state: Partial<ErpDatabase> }>(
        '/api/exams',
        {
          method: 'POST',
          body: JSON.stringify(newExam),
        },
        token
      );
      onStateUpdate(res.state);
      setSelectedExamId(res.exam.id);
      setScheduleExamId(res.exam.id);
      setAdmitExamId(res.exam.id);
      setNewExam({ name: '', startDate: '2027-02-15', endDate: '2027-02-26', status: 'Scheduled' });
      setMsg('Examination created successfully.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to create examination.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateExamStatus = async (examId: string, status: 'Scheduled' | 'Ongoing' | 'Published') => {
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/exams/${encodeURIComponent(examId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Examination status updated to ${status}.`);
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to update status.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExam = async (examId: string) => {
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/exams/${encodeURIComponent(examId)}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
      setDeleteExamTargetId(null);
      setMsg('Examination and its schedule removed.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to delete examination.');
      setDeleteExamTargetId(null);
    } finally {
      setSaving(false);
    }
  };

  const visibleResults = useMemo(() => {
    return results
      .filter((r) => (!selectedExamId || r.examId === selectedExamId))
      .filter((r) => (user.role === 'parent' || user.role === 'student' ? true : r.className === selectedClass))
      .sort((a, b) => a.position - b.position);
  }, [results, selectedExamId, selectedClass, user.role]);

  // ---------- PRINTABLE 2-UP ADMIT CARD VIEW ----------
  if (showAdmitPreview) {
    const cleanPhone = settings?.phone || '9508033106 / 7896835041 / 9678139338';
    const cleanEmailOrWeb = settings?.email || '';
    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-semibold text-slate-800">
            Printable Exam Admit Cards — {selectedAdmitStudents.length} Student(s) ({admitCardPairs.length} A4 Page
            {admitCardPairs.length === 1 ? '' : 's'}, 2 Cards / Page)
          </div>
          <PrintToolbar
            targetRef={admitPrintRef}
            filename={`Admit_Cards_${admitClass.replace(/\s+/g, '_')}_${admitExamName.replace(/\s+/g, '_')}`}
            format="a4"
            printLabel="Print Admit Cards"
            pdfLabel="Save PDF"
            onClose={() => setShowAdmitPreview(false)}
            closeLabel="Back to Admit Card Setup"
          />
        </div>

        <div ref={admitPrintRef} className="space-y-6">
          {admitCardPairs.map((pair, pageIdx) => (
            <div
              key={pageIdx}
              className="print-sheet max-w-[794px] mx-auto bg-white p-4 space-y-6 border border-slate-200 shadow-sm print:border-none print:shadow-none print:p-2"
              style={{ pageBreakAfter: pageIdx < admitCardPairs.length - 1 ? 'always' : 'auto' }}
            >
              {pair.map((stu) => {
                const fallbackAvatar =
                  stu.gender === 'Female'
                    ? '/src/assets/images/student_avatar_girl_1796222289089.jpg'
                    : '/src/assets/images/student_avatar_boy_1796222287624.jpg';
                const photoSrc = stu.photoUrl || fallbackAvatar;
                return (
                  <div key={stu.id} className="border-2 border-black bg-white text-black">
                    {/* School Header */}
                    <div className="flex items-center gap-3 px-4 py-2 border-b border-black">
                      <img
                        src={getSchoolLogoUrl(settings)}
                        alt="School Logo"
                        className="h-16 w-auto max-w-[130px] object-contain shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="flex-1 text-center leading-tight">
                        <h2
                          className={`font-serif font-extrabold tracking-tight text-[#dc2626] ${
                            admitTitleFormat === 'Large Format' ? 'text-2xl sm:text-3xl' : 'text-xl'
                          }`}
                        >
                          {settings?.schoolName || 'School ERP'}
                        </h2>
                        {(cleanEmailOrWeb || cleanPhone) && (
                          <div className="text-[11px] font-bold mt-0.5">
                            {cleanEmailOrWeb && <span className="text-[#15803d]">{cleanEmailOrWeb} </span>}
                            {cleanPhone && <span className="text-[#1d4ed8]">Mob-{cleanPhone}</span>}
                          </div>
                        )}
                        {settings?.address && (
                          <div className="text-[11px] font-semibold text-[#1d4ed8]">
                            {settings.address}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Black Banner */}
                    <div className="bg-black text-white text-center py-1 px-2 text-xs font-bold tracking-wide uppercase">
                      ADMIT CARD || {admitExamName.toUpperCase()} || Session : {settings?.session || '2026-2027'}
                    </div>

                    {/* Student Details & Photo */}
                    <div className="flex gap-3 px-3 py-2 border-b border-black items-start">
                      <div className="w-20 h-24 border border-black shrink-0 overflow-hidden bg-slate-100">
                        <img
                          src={photoSrc}
                          alt={stu.name}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <div className="flex-1 text-[11px] space-y-1">
                        <div className="grid grid-cols-12 gap-x-2 gap-y-0.5">
                          <div className="col-span-7 flex">
                            <span className="w-28 font-semibold shrink-0">Student&apos;s Name</span>
                            <span className="font-bold">: {stu.name.toUpperCase()}</span>
                          </div>
                          <div className="col-span-5 flex">
                            <span className="w-20 font-semibold shrink-0">Class</span>
                            <span className="font-semibold">: {stu.className}</span>
                          </div>

                          <div className="col-span-7 flex">
                            <span className="w-28 font-semibold shrink-0">Father&apos;s Name</span>
                            <span>: {stu.fatherName.toUpperCase()}</span>
                          </div>
                          <div className="col-span-5 flex">
                            <span className="w-20 font-semibold shrink-0">Section</span>
                            <span>: {stu.section || 'A'}</span>
                          </div>

                          <div className="col-span-7 flex">
                            <span className="w-28 font-semibold shrink-0">Student&apos;s ID</span>
                            <span className="font-mono">: {stu.admissionNo}</span>
                          </div>
                          <div className="col-span-5 flex">
                            <span className="w-20 font-semibold shrink-0">Roll No.</span>
                            <span className="font-mono font-bold">: {stu.rollNo}</span>
                          </div>
                        </div>
                        {admitNotice && (
                          <div className="pt-1 text-[11px] font-medium text-slate-900">{admitNotice}</div>
                        )}
                      </div>
                    </div>

                    {/* Exam Timetable */}
                    {includeTimetable && scheduleRows.length > 0 && (
                      <table
                        className="w-full border-collapse text-center"
                        style={{ fontSize: `${Math.max(9, Math.min(16, timetableFontSize))}px` }}
                      >
                        <thead>
                          <tr className="border-b border-black font-bold bg-slate-50">
                            <th className="py-1 px-2 border-r border-black w-1/4">Date</th>
                            {hasFirstMeetingSubjects && (
                              <th className="py-1 px-2 border-r border-black">
                                {admitMeeting1Label || '1st Meeting'}
                              </th>
                            )}
                            {(hasSecondMeetingSubjects || !hasFirstMeetingSubjects) && (
                              <th className="py-1 px-2 border-r border-black">
                                {admitMeeting2Label || '2nd Meeting'}
                              </th>
                            )}
                            <th className="py-1 px-2 w-1/4">Invigilator&apos;s Sign.</th>
                          </tr>
                        </thead>
                        <tbody>
                          {scheduleRows.map((row) => (
                            <tr key={row.id} className="border-b border-black">
                              <td className="py-1 px-2 border-r border-black font-medium">{row.dateLabel}</td>
                              {hasFirstMeetingSubjects && (
                                <td className="py-1 px-2 border-r border-black">{row.firstMeeting || '---'}</td>
                              )}
                              {(hasSecondMeetingSubjects || !hasFirstMeetingSubjects) && (
                                <td className="py-1 px-2 border-r border-black font-medium">
                                  {row.secondMeeting || '---'}
                                </td>
                              )}
                              <td className="py-1 px-2" />
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}

                    {/* Signature Footer */}
                    {admitFormatMode !== 'Format 1' && (
                      <div className="px-6 pt-8 pb-2 flex items-end justify-between text-xs font-medium">
                        <div>{sigLabels.left}</div>
                        <div>{sigLabels.middle}</div>
                        <div>{sigLabels.right}</div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ---------- PRINTABLE REPORT CARD VIEW ----------
  if (reportCardResult) {
    const stu = students.find((s) => s.id === reportCardResult.studentId);
    const stuMarks = marks.filter(
      (m) => m.examId === reportCardResult.examId && m.studentId === reportCardResult.studentId
    );
    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-4">
          <span className="text-xs font-semibold text-slate-800">Printable A4 Marksheet / Report Card</span>
          <PrintToolbar
            targetRef={reportCardRef}
            filename={`Report_Card_${reportCardResult.admissionNo}_${reportCardResult.examName}`}
            format="a4"
            printLabel="Print A4 Marksheet"
            pdfLabel="Save PDF"
            onClose={() => setReportCardResult(null)}
            closeLabel="Close"
          />
        </div>

        <div ref={reportCardRef} className="print-sheet max-w-3xl mx-auto bg-white border-2 border-slate-900 p-8">
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4 mb-5">
            <div className="flex items-center gap-4">
              <img
                src={getSchoolLogoUrl(settings)}
                alt="School Logo"
                className="h-16 w-auto max-w-[130px] object-contain shrink-0"
                referrerPolicy="no-referrer"
              />
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">{settings?.schoolName}</h2>
                <p className="text-xs text-slate-600">{settings?.address}</p>
                <p className="text-xs text-slate-600">Academic Session {settings?.session}</p>
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm font-bold uppercase text-blue-900">Progress Report Card</div>
              <div className="text-xs text-slate-600">{reportCardResult.examName}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-4 border border-slate-200 rounded mb-5">
            <div>
              <span className="text-slate-500">Student Name:</span> <strong>{reportCardResult.studentName}</strong>
            </div>
            <div>
              <span className="text-slate-500">Admission No:</span>{' '}
              <strong className="font-mono">{reportCardResult.admissionNo}</strong>
            </div>
            <div>
              <span className="text-slate-500">Class & Section:</span>{' '}
              <strong>
                {reportCardResult.className} ({reportCardResult.section})
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Father&apos;s Name:</span> <strong>{stu?.fatherName || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Class Rank / Position:</span>{' '}
              <strong className="font-mono">#{reportCardResult.position}</strong>
            </div>
            <div>
              <span className="text-slate-500">Result Status:</span>{' '}
              <strong>
                {reportCardResult.status} (Grade {reportCardResult.grade})
              </strong>
            </div>
          </div>

          <table className="w-full text-xs border border-slate-300 mb-6">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300 text-slate-800">
                <th className="py-2.5 px-4 text-left">Subject</th>
                <th className="py-2.5 px-4 text-right">Maximum Marks</th>
                <th className="py-2.5 px-4 text-right">Marks Obtained</th>
                <th className="py-2.5 px-4 text-right">Subject Status</th>
              </tr>
            </thead>
            <tbody>
              {stuMarks.map((m) => (
                <tr key={m.id} className="border-b border-slate-200">
                  <td className="py-2.5 px-4 font-medium">{m.subjectName}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{m.maxMarks}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{m.marksObtained}</td>
                  <td className="py-2.5 px-4 text-right">
                    {m.marksObtained >= (settings?.passPercentage ?? 35) ? 'Pass' : 'Needs Improvement'}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-bold border-t-2 border-slate-300">
                <td className="py-2.5 px-4">Grand Total</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums">{reportCardResult.totalMax}</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums">{reportCardResult.totalObtained}</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums">{reportCardResult.percentage}%</td>
              </tr>
            </tbody>
          </table>

          <div className="mt-16 pt-6 flex justify-between text-xs text-slate-700">
            <div className="border-t border-slate-500 pt-1 w-40 text-center">Class Teacher</div>
            <div className="border-t border-slate-500 pt-1 w-40 text-center">Parent Signature</div>
            <div className="border-t border-slate-500 pt-1 w-44 text-center">Principal ({settings?.principalName})</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Inline Confirm Modals */}
      {deleteScheduleTarget && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
            <h4 className="font-display text-sm font-bold text-slate-900">Delete Exam Schedule Date?</h4>
            <p className="text-xs text-slate-600">
              Remove <strong>{deleteScheduleTarget.dateLabel}</strong> from{' '}
              <strong>{deleteScheduleTarget.examName}</strong> across all classes?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteScheduleTarget(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDeleteScheduleRow(deleteScheduleTarget)}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteExamTargetId && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-slate-200 max-w-md w-full p-5 space-y-4 shadow-xl">
            <h4 className="font-display text-sm font-bold text-slate-900">Delete Examination?</h4>
            <p className="text-xs text-slate-600">
              This will delete the selected examination and its associated exam schedule dates.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteExamTargetId(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDeleteExam(deleteExamTargetId)}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
              >
                Delete Exam
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('results')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'results' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Results & Marksheets
          </button>
          {canEditMarks && (
            <button
              type="button"
              onClick={() => setTab('schedule')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'schedule' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Set Exam Schedule</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('routine')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'routine' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Printer className="w-3.5 h-3.5 text-red-700" />
            <span>Exam Schedule (4 / A4)</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('admit-card')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'admit-card' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>Exam Admit Card</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('desk-slip')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'desk-slip' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Printer className="w-3.5 h-3.5 text-blue-700" />
            <span>Exam Desk Slip PDF</span>
          </button>
          {canEditMarks && (
            <button
              type="button"
              onClick={() => setTab('marks')}
              className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'marks' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Marks Entry
            </button>
          )}
          {canEditMarks && (
            <button
              type="button"
              onClick={() => setTab('excel-sync')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'excel-sync' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Excel &amp; Teacher Sync</span>
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab('grading')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'grading' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Grading & Marking</span>
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab('create')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
                tab === 'create' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Exam Names</span>
            </button>
          )}
        </div>

        {(tab === 'results' || tab === 'marks') && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} ({ex.status})
                </option>
              ))}
            </select>
            {canEditMarks && (
              <select
                value={selectedClass}
                onChange={(e) => {
                  setSelectedClass(e.target.value);
                  setMarksDraft({});
                }}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {classNames.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">{msg}</div>
      )}
      {err && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{err}</div>
      )}

      {/* TAB: SET EXAM SCHEDULE FOR EXAM (CROSS-CLASS GRID) */}
      {tab === 'schedule' && canEditMarks && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold text-slate-700">Set Exam Schedule for Exam :</span>
            <select
              value={scheduleExamId}
              onChange={(e) => {
                setScheduleExamId(e.target.value);
                setEditingScheduleId(null);
                setAddingSchedule(false);
              }}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white font-medium min-w-[210px]"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setMsg(`Showing exam schedule for ${exams.find((x) => x.id === scheduleExamId)?.name || 'selected exam'}.`)}
              className="px-3.5 py-1.5 rounded bg-[#2e7ab8] hover:bg-[#23659c] text-white text-xs font-semibold"
            >
              Show Exam Schedule
            </button>
            <button
              type="button"
              onClick={() => {
                setRoutineExamId(scheduleExamId);
                setTab('routine');
              }}
              className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#dc2626] hover:bg-[#b91c1c] text-white text-xs font-semibold"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Class Exam Schedule PDF (4 / A4)</span>
            </button>
          </div>

          {(addingSchedule || editingScheduleId) && (
            <form
              onSubmit={handleSaveScheduleEditor}
              className="bg-white border-2 border-blue-600 rounded-lg p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  {editingScheduleId ? 'Edit Exam Date & Class Schedule' : 'Add New Exam Date & Schedule'}
                </h3>
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-700">Exam Date:</label>
                  <input
                    type="date"
                    required
                    value={scheduleDateInput}
                    onChange={(e) => setScheduleDateInput(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {classNames.map((cls) => {
                  const val = scheduleClassMap[cls] || { firstMeeting: '---', secondMeeting: '---' };
                  const classSubjs = subjects.filter((s) => s.className === cls);
                  return (
                    <div key={cls} className="p-3 rounded border border-slate-200 bg-slate-50 space-y-2">
                      <div className="text-xs font-bold text-slate-900">{cls}</div>
                      <div>
                        <label className="block text-[10px] font-medium text-slate-500">1st Meeting</label>
                        <input
                          type="text"
                          list={`subj-${cls}`}
                          value={val.firstMeeting}
                          onChange={(e) =>
                            setScheduleClassMap((prev) => ({
                              ...prev,
                              [cls]: { ...val, firstMeeting: e.target.value },
                            }))
                          }
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-medium text-slate-500">2nd Meeting</label>
                        <input
                          type="text"
                          list={`subj-${cls}`}
                          value={val.secondMeeting}
                          onChange={(e) =>
                            setScheduleClassMap((prev) => ({
                              ...prev,
                              [cls]: { ...val, secondMeeting: e.target.value },
                            }))
                          }
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <datalist id={`subj-${cls}`}>
                        <option value="---" />
                        {classSubjs.map((s) => (
                          <option key={s.id} value={s.name} />
                        ))}
                      </datalist>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingScheduleId(null);
                    setAddingSchedule(false);
                  }}
                  className="px-4 py-1.5 rounded border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-1.5 rounded bg-[#00a65a] hover:bg-[#008d4c] text-white text-xs font-semibold"
                >
                  {saving ? 'Saving...' : 'Save Schedule'}
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-800 font-bold">
                    <th className="py-2.5 px-3 border-r border-slate-200 min-w-[110px]">Date</th>
                    {classNames.map((cls) => (
                      <th key={cls} className="py-2.5 px-3 border-r border-slate-200 min-w-[125px] whitespace-nowrap">
                        {cls}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {activeExamSchedules.map((row) => (
                    <React.Fragment key={row.id}>
                      {/* 1st Meeting Row */}
                      <tr className="border-b border-slate-100 hover:bg-slate-50/70">
                        <td
                          rowSpan={2}
                          className="py-2.5 px-3 border-r border-b border-slate-200 align-top bg-white"
                        >
                          <div className="font-semibold text-slate-800 whitespace-nowrap mb-1.5">
                            {row.dateLabel}
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditScheduleEditor(row)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#2e7ab8] hover:bg-[#23659c] text-white text-[10px] font-semibold"
                            >
                              <Pencil className="w-2.5 h-2.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteScheduleTarget(row)}
                              className="px-2 py-0.5 rounded bg-[#dd4b39] hover:bg-[#c23c2b] text-white text-[10px] font-semibold"
                            >
                              Del
                            </button>
                          </div>
                        </td>
                        {classNames.map((cls) => (
                          <td
                            key={`${row.id}-1-${cls}`}
                            className="py-1.5 px-3 border-r border-slate-200 text-[11px] text-slate-700"
                          >
                            {row.classes?.[cls]?.firstMeeting || '---'}
                          </td>
                        ))}
                      </tr>
                      {/* 2nd Meeting Row */}
                      <tr className="border-b border-slate-200 hover:bg-slate-50/70">
                        {classNames.map((cls) => (
                          <td
                            key={`${row.id}-2-${cls}`}
                            className="py-1.5 px-3 border-r border-slate-200 text-[11px] font-medium text-slate-900"
                          >
                            {row.classes?.[cls]?.secondMeeting || '---'}
                          </td>
                        ))}
                      </tr>
                    </React.Fragment>
                  ))}
                  {activeExamSchedules.length === 0 && (
                    <tr>
                      <td colSpan={classNames.length + 1} className="py-8 text-center text-slate-500">
                        No dates scheduled yet for this examination. Click &quot;Add New Exam Date &amp; Schedule&quot; below.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="p-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={openAddScheduleEditor}
                className="px-4 py-2 rounded bg-[#00a65a] hover:bg-[#008d4c] text-white text-xs font-semibold"
              >
                Add New Exam Date &amp; Schedule
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoutineExamId(scheduleExamId);
                  setTab('routine');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save Class Exam Schedule PDF (4 per A4 Page)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB: CLASS EXAM SCHEDULE PDF (4 PER A4 PAGE) */}
      {tab === 'routine' && (
        <div className="space-y-4">
          {/* Controls Card */}
          <div className="no-print bg-white border border-slate-200 rounded-lg p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Class-wise Exam Schedule PDF (4 Schedules per A4 Page)
                </h3>
                <p className="text-xs text-slate-500">
                  Generates a crisp 2×2 A4 grid of individual class exam schedules for notice boards and student handouts.
                </p>
              </div>
              {canEditMarks && (
                <button
                  type="button"
                  onClick={() => {
                    setScheduleExamId(routineExamId);
                    setTab('schedule');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100"
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>Edit Exam Schedule</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Examination</label>
                <select
                  value={routineExamId}
                  onChange={(e) => setRoutineExamId(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white font-medium"
                >
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">1st Meeting Label / Time</label>
                <input
                  type="text"
                  value={routineMeeting1Label}
                  onChange={(e) => setRoutineMeeting1Label(e.target.value)}
                  placeholder="1st Meeting (10:00 AM)"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">2nd Meeting Label / Time</label>
                <input
                  type="text"
                  value={routineMeeting2Label}
                  onChange={(e) => setRoutineMeeting2Label(e.target.value)}
                  placeholder="2nd Meeting (01:00 PM)"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Signature Text</label>
                <input
                  type="text"
                  value={routineSignatureLabel}
                  onChange={(e) => setRoutineSignatureLabel(e.target.value)}
                  placeholder="Principal / Exam Controller"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end text-xs">
              <div className="lg:col-span-8">
                <label className="block font-semibold text-slate-700 mb-1">Exam Schedule Instruction / Note</label>
                <input
                  type="text"
                  value={routineNotice}
                  onChange={(e) => setRoutineNotice(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div className="lg:col-span-4 flex items-center gap-3 pb-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium">
                  <input
                    type="checkbox"
                    checked={routineOnlyScheduledDates}
                    onChange={(e) => setRoutineOnlyScheduledDates(e.target.checked)}
                    className="accent-blue-700"
                  />
                  <span>Only show dates with exams for each class</span>
                </label>
              </div>
            </div>

            {/* Class Selector Checkboxes */}
            <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800">
                  Select Classes ({routineSelectedClasses.length} of {classNames.length} selected ·{' '}
                  {routinePages.length} A4 Page{routinePages.length === 1 ? '' : 's'})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRoutineSelectedClasses(classNames)}
                    className="px-2.5 py-1 rounded bg-white border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Select All ({classNames.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoutineSelectedClasses(scheduledRoutineClassNames)}
                    className="px-2.5 py-1 rounded bg-white border border-slate-300 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    Only Scheduled ({scheduledRoutineClassNames.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoutineSelectedClasses([])}
                    className="px-2.5 py-1 rounded bg-white border border-slate-300 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {classNames.map((cls) => {
                  const checked = routineSelectedClasses.includes(cls);
                  const hasSched = scheduledRoutineClassNames.includes(cls);
                  return (
                    <label
                      key={cls}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs cursor-pointer select-none transition-colors ${
                        checked
                          ? 'bg-blue-700 text-white border-blue-700 font-semibold'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRoutineClass(cls)}
                        className="sr-only"
                      />
                      <span>{cls}</span>
                      {!hasSched && (
                        <span className={`text-[10px] ${checked ? 'text-blue-200' : 'text-slate-400'}`}>(0)</span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Print & Save PDF Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                disabled={routineClassCards.length === 0}
                onClick={() => {
                  setMsg(
                    `Prepared ${routineClassCards.length} class exam schedule card(s) across ${routinePages.length} A4 page(s) (4 per A4).`
                  );
                  routinePreviewAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#dc2626] hover:bg-[#b91c1c] text-white text-xs font-bold uppercase tracking-wide disabled:opacity-50"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Refresh A4 Preview ({routineClassCards.length} Classes)</span>
              </button>

              <PrintToolbar
                targetRef={routinePrintRef}
                filename={`Exam_Schedule_A4_${routineExamName.replace(/\s+/g, '_')}`}
                format="a4"
                disabled={routineClassCards.length === 0}
                printLabel={`Print A4 (${routinePages.length} Page${routinePages.length === 1 ? '' : 's'})`}
                pdfLabel={`Save PDF (${routinePages.length} A4 Page${routinePages.length === 1 ? '' : 's'})`}
                compact
              />
            </div>
          </div>

          {/* Printable 4-per-A4 Routine Sheets */}
          <div ref={routinePreviewAnchorRef}>
            <div ref={routinePrintRef} className="space-y-6">
              {routinePages.map((pageCards, pageIdx) => (
                <div
                  key={`routine-page-${pageIdx}`}
                  className={`print-sheet bg-white mx-auto max-w-[820px] p-3 border border-slate-200 shadow-sm print:border-none print:shadow-none ${
                    pageIdx < routinePages.length - 1 ? 'page-break' : ''
                  }`}
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3">
                    {pageCards.map((card) => (
                      <div
                        key={card.className}
                        className="border-[1.5px] border-black bg-white flex flex-col justify-between min-h-[455px] text-black"
                      >
                        <div>
                          {/* School Header */}
                          <div className="flex items-center gap-2.5 px-2.5 py-2 border-b border-black bg-[#fef3c7]/60">
                            <img
                              src={getSchoolLogoUrl(settings)}
                              alt="School Logo"
                              className="h-11 w-auto max-w-[64px] object-contain shrink-0"
                              referrerPolicy="no-referrer"
                            />
                            <div className="flex-1 min-w-0 leading-tight">
                              <div className="font-serif font-extrabold text-[15px] text-[#991b1b] truncate">
                                {settings?.schoolName || 'Dream Academy Hazirhat'}
                              </div>
                              {settings?.address && (
                                <div className="text-[9px] font-medium text-slate-700 truncate">
                                  {settings.address}
                                </div>
                              )}
                              <div className="text-[9px] font-bold text-[#1d4ed8] flex flex-wrap gap-x-2">
                                {settings?.phone && <span>Mob: {settings.phone}</span>}
                                <span>Session: {settings?.session || '2026–2027'}</span>
                              </div>
                            </div>
                          </div>

                          {/* Exam & Class Banner */}
                          <div className="bg-[#0f172a] text-white px-2.5 py-1.5 flex items-center justify-between gap-2 border-b border-black">
                            <div className="text-[11px] font-bold uppercase tracking-wide truncate">
                              {routineExamName} — EXAM SCHEDULE
                            </div>
                            <span className="bg-[#facc15] text-black px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide shrink-0">
                              {card.className}
                            </span>
                          </div>

                          {/* Routine Table */}
                          {card.rows.length > 0 ? (
                            <table className="w-full text-[10px] border-collapse">
                              <thead>
                                <tr className="bg-slate-100 border-b border-black font-bold text-black">
                                  <th className="py-1.5 px-2 text-left border-r border-black w-[32%]">
                                    Date &amp; Day
                                  </th>
                                  {(card.hasFirst || !card.hasSecond) && (
                                    <th
                                      className={`py-1.5 px-2 text-center ${
                                        card.hasSecond ? 'border-r border-black' : ''
                                      }`}
                                    >
                                      {routineMeeting1Label || '1st Meeting'}
                                    </th>
                                  )}
                                  {card.hasSecond && (
                                    <th className="py-1.5 px-2 text-center">
                                      {routineMeeting2Label || '2nd Meeting'}
                                    </th>
                                  )}
                                </tr>
                              </thead>
                              <tbody>
                                {card.rows.map((r, rIdx) => (
                                  <tr
                                    key={`${card.className}-${r.id}`}
                                    className={`border-b border-black ${
                                      rIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'
                                    }`}
                                  >
                                    <td className="py-1.5 px-2 border-r border-black font-medium whitespace-nowrap">
                                      <span>{r.dateLabel}</span>
                                      {r.weekday && (
                                        <span className="ml-1 text-[9px] text-slate-600">({r.weekday})</span>
                                      )}
                                    </td>
                                    {(card.hasFirst || !card.hasSecond) && (
                                      <td
                                        className={`py-1.5 px-2 text-center font-semibold ${
                                          card.hasSecond ? 'border-r border-black' : ''
                                        }`}
                                      >
                                        {r.firstMeeting || '---'}
                                      </td>
                                    )}
                                    {card.hasSecond && (
                                      <td className="py-1.5 px-2 text-center font-semibold">
                                        {r.secondMeeting || '---'}
                                      </td>
                                    )}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          ) : (
                            <div className="p-6 text-center text-[11px] text-slate-500">
                              No exam subjects scheduled yet for <strong>{card.className}</strong> in{' '}
                              <strong>{routineExamName}</strong>.
                            </div>
                          )}
                        </div>

                        {/* Card Footer */}
                        <div>
                          {routineNotice && (
                            <div className="bg-[#eff6ff] border-t border-black px-2.5 py-1 text-[9.5px] font-medium text-slate-900 leading-snug">
                              <strong>Note:</strong> {routineNotice}
                            </div>
                          )}
                          <div className="px-2.5 pt-5 pb-1.5 border-t border-dotted border-slate-400 flex items-end justify-between text-[9.5px] font-semibold text-slate-800">
                            <span>
                              {routineExamObj
                                ? `${formatDateIN(routineExamObj.startDate)} – ${formatDateIN(routineExamObj.endDate)}`
                                : 'Exam Timetable'}
                            </span>
                            <span className="border-t border-slate-700 pt-0.5 px-2">
                              {routineSignatureLabel || 'Principal / Exam Controller'}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {routinePages.length === 0 && (
                <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
                  Select at least one class above to generate the 4-per-A4 class exam schedule PDF.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: EXAM ADMIT CARD GENERATOR */}
      {tab === 'admit-card' && (
        <div className="space-y-4">
          {/* Filter Header Box */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Exam</label>
                <select
                  value={admitExamId}
                  onChange={(e) => setAdmitExamId(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white font-medium"
                >
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Class</label>
                <select
                  value={admitClass}
                  onChange={(e) => setAdmitClass(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  {classNames.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Section</label>
                <select
                  value={admitSection}
                  onChange={(e) => setAdmitSection(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  <option value="All">All Sections</option>
                  {admitSections.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Start From</label>
                  <input
                    type="date"
                    value={admitStartFrom}
                    onChange={(e) => setAdmitStartFrom(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">To</label>
                  <input
                    type="date"
                    value={admitEndTo}
                    onChange={(e) => setAdmitEndTo(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">1st Meeting</label>
                <input
                  type="text"
                  value={admitMeeting1Label}
                  onChange={(e) => setAdmitMeeting1Label(e.target.value)}
                  placeholder="1st Meeting"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">2nd Meeting</label>
                <input
                  type="text"
                  value={admitMeeting2Label}
                  onChange={(e) => setAdmitMeeting2Label(e.target.value)}
                  placeholder="2nd Meeting"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Instruction / Notice</label>
                <input
                  type="text"
                  value={admitNotice}
                  onChange={(e) => setAdmitNotice(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white"
                />
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Admit Card Title</label>
                  <select
                    value={admitTitleFormat}
                    onChange={(e) => setAdmitTitleFormat(e.target.value as 'Large Format' | 'Compact Format')}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="Large Format">Large Format</option>
                    <option value="Compact Format">Compact Format</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={applyFilterAdmitStudents}
                  className="px-5 py-1.5 rounded bg-[#2e7ab8] hover:bg-[#23659c] text-white text-xs font-bold uppercase tracking-wide"
                >
                  FILTER
                </button>
              </div>
            </div>
          </div>

          {/* Options & Horizontal Schedule Preview Strip */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="text-xs text-red-700 font-medium">
              Print Exam Admit Card with Time Table ({admitExamName}):
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={includeTimetable}
                  onChange={() => setIncludeTimetable(true)}
                />
                <span>Print with Exam Time Table</span>
              </label>

              {includeTimetable && (
                <div className="inline-flex flex-wrap items-center gap-3 bg-amber-300/80 border border-amber-500 px-3 py-1 rounded">
                  {(['Format 1', 'Format 2', 'With Signature'] as const).map((fmt) => (
                    <label key={fmt} className="inline-flex items-center gap-1 cursor-pointer font-medium">
                      <input
                        type="radio"
                        checked={admitFormatMode === fmt}
                        onChange={() => setAdmitFormatMode(fmt)}
                      />
                      <span>{fmt === 'With Signature' ? 'Format (With Signature Option)' : fmt}</span>
                    </label>
                  ))}
                </div>
              )}

              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={!includeTimetable}
                  onChange={() => setIncludeTimetable(false)}
                />
                <span>Print without Time Table</span>
              </label>
            </div>

            {includeTimetable && (
              <div className="pt-2 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-[#1d4ed8]">Exam Schedule ==&gt;</div>
                  <div className="flex items-center gap-2">
                    {canEditMarks && (
                      <button
                        type="button"
                        onClick={() => {
                          setScheduleExamId(admitExamId);
                          setTab('schedule');
                        }}
                        className="px-2.5 py-1 rounded border border-blue-200 bg-blue-50 text-blue-700 text-xs font-medium hover:bg-blue-100"
                      >
                        Edit Master Schedule
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingAdmitSchedule((v) => !v)}
                      className="px-2.5 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {editingAdmitSchedule ? 'Done Quick Edit' : 'Quick Edit Rows'}
                    </button>
                  </div>
                </div>

                {/* Horizontal Exam Schedule Preview matching screenshot */}
                {!editingAdmitSchedule ? (
                  <div className="overflow-x-auto border border-slate-200 rounded">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                          <th className="py-2 px-3 border-r border-slate-200 w-32">Meeting</th>
                          {scheduleRows.map((r) => (
                            <th key={r.id} className="py-2 px-3 border-r border-slate-200 whitespace-nowrap">
                              {r.dateLabel}
                            </th>
                          ))}
                          {scheduleRows.length === 0 && (
                            <th className="py-2 px-3 text-slate-400 font-normal">
                              No timetable dates set for {admitClass}
                            </th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="border-b border-slate-100">
                          <td className="py-2 px-3 border-r border-slate-200 font-semibold text-slate-800">
                            {admitMeeting1Label || '1st Meeting'}
                          </td>
                          {scheduleRows.map((r) => (
                            <td key={`m1-${r.id}`} className="py-2 px-3 border-r border-slate-200 text-slate-600">
                              {r.firstMeeting || '---'}
                            </td>
                          ))}
                          {scheduleRows.length === 0 && <td className="py-2 px-3 text-slate-400">---</td>}
                        </tr>
                        <tr>
                          <td className="py-2 px-3 border-r border-slate-200 font-semibold text-slate-800">
                            {admitMeeting2Label || '2nd Meeting'}
                          </td>
                          {scheduleRows.map((r) => (
                            <td key={`m2-${r.id}`} className="py-2 px-3 border-r border-slate-200 text-slate-900 font-medium">
                              {r.secondMeeting || '---'}
                            </td>
                          ))}
                          {scheduleRows.length === 0 && <td className="py-2 px-3 text-slate-400">---</td>}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="overflow-x-auto border border-slate-200 rounded">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                            <th className="py-2 px-3">Date</th>
                            <th className="py-2 px-3">{admitMeeting1Label || '1st Meeting'}</th>
                            <th className="py-2 px-3">{admitMeeting2Label || '2nd Meeting'}</th>
                            <th className="py-2 px-3 text-right w-16">Remove</th>
                          </tr>
                        </thead>
                        <tbody>
                          {scheduleRows.map((row) => (
                            <tr key={row.id} className="border-b border-slate-100">
                              <td className="py-1.5 px-3">
                                <input
                                  type="text"
                                  value={row.dateLabel}
                                  onChange={(e) =>
                                    setAdmitScheduleOverride(
                                      scheduleRows.map((r) =>
                                        r.id === row.id ? { ...r, dateLabel: e.target.value } : r
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1 border border-slate-200 rounded text-xs"
                                />
                              </td>
                              <td className="py-1.5 px-3">
                                <input
                                  type="text"
                                  value={row.firstMeeting}
                                  onChange={(e) =>
                                    setAdmitScheduleOverride(
                                      scheduleRows.map((r) =>
                                        r.id === row.id ? { ...r, firstMeeting: e.target.value } : r
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1 border border-slate-200 rounded text-xs"
                                />
                              </td>
                              <td className="py-1.5 px-3">
                                <input
                                  type="text"
                                  value={row.secondMeeting}
                                  onChange={(e) =>
                                    setAdmitScheduleOverride(
                                      scheduleRows.map((r) =>
                                        r.id === row.id ? { ...r, secondMeeting: e.target.value } : r
                                      )
                                    )
                                  }
                                  className="w-full px-2 py-1 border border-slate-200 rounded text-xs font-medium"
                                />
                              </td>
                              <td className="py-1.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAdmitScheduleOverride(scheduleRows.filter((r) => r.id !== row.id))
                                  }
                                  className="text-red-600 hover:text-red-700 p-1"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAdmitScheduleOverride([
                          ...scheduleRows,
                          {
                            id: `SCH-${Date.now()}`,
                            dateLabel: '01 Jul 2026',
                            firstMeeting: '---',
                            secondMeeting: 'New Subject',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Date Row</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Signature editor + Make Admit Card action bar */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setEditingSignatures((v) => !v)}
                className="px-3.5 py-2 rounded bg-[#dd4b39] hover:bg-[#c23c2b] text-white text-xs font-semibold"
              >
                Change Signature Name
              </button>
              <button
                type="button"
                disabled={selectedAdmitStudents.length === 0}
                onClick={() => setShowAdmitPreview(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#00a65a] hover:bg-[#008d4c] text-white text-xs font-semibold disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Make Admit Card ({selectedAdmitStudents.length})</span>
              </button>
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-600">Time Table Font Size :</span>
                <input
                  type="number"
                  min={9}
                  max={16}
                  value={timetableFontSize}
                  onChange={(e) => setTimetableFontSize(Number(e.target.value) || 12)}
                  className="w-14 px-2 py-1 border border-slate-300 rounded text-xs font-mono"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ml-2">
                <input
                  type="checkbox"
                  checked={allAdmitSelected}
                  onChange={(e) => toggleAllAdmitStudents(e.target.checked)}
                />
                <span>Select All</span>
              </label>
            </div>

            {editingSignatures && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded p-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Left Signature</label>
                  <input
                    type="text"
                    value={sigLabels.left}
                    onChange={(e) => setSigLabels({ ...sigLabels, left: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Middle Signature</label>
                  <input
                    type="text"
                    value={sigLabels.middle}
                    onChange={(e) => setSigLabels({ ...sigLabels, middle: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">Right Signature</label>
                  <input
                    type="text"
                    value={sigLabels.right}
                    onChange={(e) => setSigLabels({ ...sigLabels, right: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                  />
                </div>
              </div>
            )}

            {/* Student Selection List */}
            <div className="overflow-x-auto border border-slate-200 rounded">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                    <th className="py-2 px-3 w-14">Sr</th>
                    <th className="py-2 px-3 w-20">Roll No.</th>
                    <th className="py-2 px-3">Name</th>
                    <th className="py-2 px-3">FatherName</th>
                    <th className="py-2 px-3 text-center w-20">Select</th>
                  </tr>
                </thead>
                <tbody>
                  {admitFilteredStudents.map((stu, idx) => (
                    <tr key={stu.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono">{idx + 1}</td>
                      <td className="py-2 px-3 font-mono">{stu.rollNo}</td>
                      <td className="py-2 px-3 font-medium text-slate-900">{stu.name.toUpperCase()}</td>
                      <td className="py-2 px-3 text-slate-700">{stu.fatherName.toUpperCase()}</td>
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedStudentIds[stu.id])}
                          onChange={(e) =>
                            setSelectedStudentIds((prev) => ({ ...prev, [stu.id]: e.target.checked }))
                          }
                          className="cursor-pointer accent-blue-700"
                        />
                      </td>
                    </tr>
                  ))}
                  {admitFilteredStudents.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        No active students found in {admitClass} ({admitSection}).
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: EXAM DESK SLIP PDF GENERATOR */}
      {tab === 'desk-slip' && (
        <div className="space-y-4">
          <div className="no-print bg-white border border-slate-200 rounded-lg p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Exam Desk Slip PDF Generator ({deskLayoutPerPage} Slips per A4 Page)
                </h3>
                <p className="text-xs text-slate-500">
                  Generate cut-ready examination hall desk stickers showing student Roll No., Name, Class, SID, and optional Photo &amp; Room label.
                </p>
              </div>
              <PrintToolbar
                targetRef={deskPrintRef}
                filename={`Exam_Desk_Slips_${deskClass.replace(/\s+/g, '_')}_${deskExamName.replace(/\s+/g, '_')}`}
                format="a4"
                disabled={selectedDeskStudents.length === 0}
                printLabel={`Print A4 (${deskPages.length} Page${deskPages.length === 1 ? '' : 's'})`}
                pdfLabel={`Save PDF (${selectedDeskStudents.length} Slips)`}
                compact
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Examination</label>
                <select
                  value={deskExamId}
                  onChange={(e) => setDeskExamId(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white font-medium"
                >
                  {exams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Class</label>
                <select
                  value={deskClass}
                  onChange={(e) => {
                    setDeskClass(e.target.value);
                    setDeskSection('All');
                  }}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="All">All Classes</option>
                  {classNames.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Section</label>
                <select
                  value={deskSection}
                  onChange={(e) => setDeskSection(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="All">All Sections</option>
                  {deskSections.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Room / Hall (Optional)</label>
                <input
                  type="text"
                  value={deskRoomNo}
                  onChange={(e) => setDeskRoomNo(e.target.value)}
                  placeholder="e.g. Room 01"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Slips Per A4 Page</label>
                <select
                  value={deskLayoutPerPage}
                  onChange={(e) => setDeskLayoutPerPage(Number(e.target.value) as 6 | 8 | 12)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white font-medium"
                >
                  <option value={8}>8 Slips / A4 (2×4 Standard)</option>
                  <option value={6}>6 Slips / A4 (2×3 Large)</option>
                  <option value={12}>12 Slips / A4 (3×4 Compact)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={deskShowPhoto}
                    onChange={(e) => setDeskShowPhoto(e.target.checked)}
                    className="accent-blue-700"
                  />
                  <span>Show Student Photo</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={deskShowFatherName}
                    onChange={(e) => setDeskShowFatherName(e.target.checked)}
                    className="accent-blue-700"
                  />
                  <span>Show Father&apos;s Name</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={allDeskSelected}
                    onChange={(e) => toggleAllDeskStudents(e.target.checked)}
                    className="accent-blue-700"
                  />
                  <span>Select All ({deskFilteredStudents.length})</span>
                </label>
              </div>

              <button
                type="button"
                disabled={selectedDeskStudents.length === 0}
                onClick={() => {
                  setMsg(
                    `Generated ${selectedDeskStudents.length} exam desk slip(s) across ${deskPages.length} A4 page(s).`
                  );
                  deskPreviewAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#00a65a] hover:bg-[#008d4c] text-white text-xs font-bold uppercase tracking-wide disabled:opacity-50"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Generate Desk Slip PDF ({selectedDeskStudents.length})</span>
              </button>
            </div>

            {/* Compact Scrollable Student Selection Table */}
            <div className="border border-slate-200 rounded overflow-hidden">
              <div className="max-h-52 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                    <tr>
                      <th className="py-1.5 px-3 w-12">Sr</th>
                      <th className="py-1.5 px-3 w-16">Roll</th>
                      <th className="py-1.5 px-3 w-20">SID</th>
                      <th className="py-1.5 px-3">Student Name</th>
                      <th className="py-1.5 px-3">Father&apos;s Name</th>
                      <th className="py-1.5 px-3">Class</th>
                      <th className="py-1.5 px-3 text-center w-16">Select</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deskFilteredStudents.map((stu, idx) => (
                      <tr key={stu.id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="py-1.5 px-3 font-mono">{idx + 1}</td>
                        <td className="py-1.5 px-3 font-mono font-bold">{stu.rollNo}</td>
                        <td className="py-1.5 px-3 font-mono">{stu.admissionNo}</td>
                        <td className="py-1.5 px-3 font-medium text-slate-900">{stu.name.toUpperCase()}</td>
                        <td className="py-1.5 px-3 text-slate-600">{stu.fatherName.toUpperCase()}</td>
                        <td className="py-1.5 px-3">
                          {stu.className} ({stu.section || 'A'})
                        </td>
                        <td className="py-1.5 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(deskSelectedIds[stu.id])}
                            onChange={(e) =>
                              setDeskSelectedIds((prev) => ({ ...prev, [stu.id]: e.target.checked }))
                            }
                            className="cursor-pointer accent-blue-700"
                          />
                        </td>
                      </tr>
                    ))}
                    {deskFilteredStudents.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-500">
                          No active students found for {deskClass} ({deskSection}).
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Printable Multi-Page A4 Exam Desk Slips */}
          <div ref={deskPreviewAnchorRef}>
            <div ref={deskPrintRef} className="space-y-6">
              {deskPages.map((pageStudents, pageIdx) => (
                <div
                  key={`desk-page-${pageIdx}`}
                  className={`print-sheet bg-white mx-auto max-w-[820px] p-2.5 border border-slate-200 shadow-sm print:border-none print:shadow-none ${
                    pageIdx < deskPages.length - 1 ? 'page-break' : ''
                  }`}
                >
                  <div
                    className={`grid ${
                      deskLayoutPerPage === 12
                        ? 'grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-2'
                        : deskLayoutPerPage === 6
                        ? 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3'
                        : 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-2.5'
                    }`}
                  >
                    {pageStudents.map((stu) => {
                      const fallbackAvatar =
                        stu.gender === 'Female'
                          ? '/src/assets/images/student_avatar_girl_1796222289089.jpg'
                          : '/src/assets/images/student_avatar_boy_1796222287624.jpg';
                      const photoSrc = stu.photoUrl || fallbackAvatar;
                      const isCompact = deskLayoutPerPage === 12;

                      return (
                        <div
                          key={stu.id}
                          className={`border border-dashed border-slate-500 p-1 bg-white ${
                            deskLayoutPerPage === 6
                              ? 'min-h-[285px]'
                              : deskLayoutPerPage === 12
                              ? 'min-h-[210px]'
                              : 'min-h-[220px]'
                          } flex`}
                        >
                          <div className="w-full border-[1.5px] border-black bg-white flex flex-col justify-between text-black">
                            <div>
                              {/* School Header */}
                              <div className="flex items-center gap-2 px-2 py-1 border-b border-black bg-[#fef3c7]/70">
                                <img
                                  src={getSchoolLogoUrl(settings)}
                                  alt="School Logo"
                                  className={`${isCompact ? 'h-6 max-w-[34px]' : 'h-8 max-w-[46px]'} w-auto object-contain shrink-0`}
                                  referrerPolicy="no-referrer"
                                />
                                <div className="flex-1 min-w-0 leading-tight">
                                  <div
                                    className={`font-serif font-extrabold text-[#991b1b] truncate ${
                                      isCompact ? 'text-[11px]' : 'text-[13px]'
                                    }`}
                                  >
                                    {settings?.schoolName || 'Dream Academy Hazirhat'}
                                  </div>
                                  <div className="text-[8.5px] font-semibold text-slate-700 truncate">
                                    Session: {settings?.session || '2026–2027'}
                                    {settings?.phone ? ` · ${settings.phone}` : ''}
                                  </div>
                                </div>
                              </div>

                              {/* Dark Navy Exam & Room Banner */}
                              <div className="bg-[#0f172a] text-white px-2 py-1 flex items-center justify-between gap-1.5 border-b border-black">
                                <span className="text-[9.5px] font-bold uppercase tracking-wide truncate">
                                  DESK SLIP · {deskExamName}
                                </span>
                                {deskRoomNo.trim() && (
                                  <span className="bg-[#facc15] text-black px-1.5 py-0.5 text-[9px] font-extrabold uppercase shrink-0">
                                    {deskRoomNo.trim()}
                                  </span>
                                )}
                              </div>

                              {/* Student Roll, Name, Class, SID & Optional Photo */}
                              <div className="p-2 flex items-start gap-2">
                                <div className="flex-1 min-w-0 space-y-1">
                                  <div className="flex items-center justify-between gap-1.5">
                                    <div className="bg-slate-900 text-white px-2 py-0.5 font-mono font-extrabold text-xs tracking-wide shrink-0">
                                      ROLL: {stu.rollNo}
                                    </div>
                                    <div className="border border-black px-1.5 py-0.5 text-[10px] font-bold bg-slate-50 truncate">
                                      {stu.className} ({stu.section || 'A'})
                                    </div>
                                  </div>

                                  <div className="text-[11px] leading-snug pt-0.5">
                                    <div className="font-bold text-black uppercase truncate" title={stu.name}>
                                      {stu.name}
                                    </div>
                                    {deskShowFatherName && (
                                      <div className="text-[9.5px] text-slate-700 truncate">
                                        <span className="font-semibold">S/O, D/O:</span> {stu.fatherName.toUpperCase()}
                                      </div>
                                    )}
                                    <div className="text-[10px] font-mono text-slate-800 pt-0.5">
                                      <span className="font-semibold">Student ID:</span> {stu.admissionNo}
                                    </div>
                                  </div>
                                </div>

                                {deskShowPhoto && (
                                  <div
                                    className={`${
                                      isCompact ? 'w-10 h-12' : 'w-12 h-14'
                                    } border border-black shrink-0 overflow-hidden bg-slate-100`}
                                  >
                                    <img
                                      src={photoSrc}
                                      alt={stu.name}
                                      className="w-full h-full object-cover"
                                      referrerPolicy="no-referrer"
                                    />
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Bottom Cut / Signature Strip */}
                            <div className="px-2 py-1 border-t border-dotted border-slate-500 bg-slate-50/70 flex items-center justify-between text-[8.5px] font-semibold text-slate-700">
                              <span>EXAM HALL BENCH LABEL</span>
                              <span>Invigilator / Controller</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {deskPages.length === 0 && (
                <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
                  Select at least one student above to generate cut-ready A4 Exam Desk Slips.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: RESULTS & MARKSHEETS */}
      {tab === 'results' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-blue-700" />
              <span>Class-wise Result & Merit Position</span>
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Rank</th>
                  <th className="py-2.5 px-4">Adm No</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Class</th>
                  <th className="py-2.5 px-4 text-right">Marks</th>
                  <th className="py-2.5 px-4 text-right">%</th>
                  <th className="py-2.5 px-4">Grade</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Marksheet</th>
                </tr>
              </thead>
              <tbody>
                {visibleResults.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100">
                    <td className="py-2.5 px-4 font-mono font-bold text-blue-700">#{r.position}</td>
                    <td className="py-2.5 px-4 font-mono">{r.admissionNo}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{r.studentName}</td>
                    <td className="py-2.5 px-4">
                      {r.className} - {r.section}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {r.totalObtained} / {r.totalMax}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{r.percentage}%</td>
                    <td className="py-2.5 px-4 font-semibold">{r.grade}</td>
                    <td className={`py-2.5 px-4 font-medium ${r.status === 'Pass' ? 'text-emerald-700' : 'text-red-600'}`}>
                      {r.status}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setReportCardResult(r)}
                        className="text-blue-700 font-medium hover:underline"
                      >
                        Print Card
                      </button>
                    </td>
                  </tr>
                ))}
                {visibleResults.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-500">
                      No published marks found for this class and examination yet. Use Marks Entry to enter subject marks.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: MARKS ENTRY */}
      {tab === 'marks' && canEditMarks && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Subject-wise Marks Entry — {selectedClass}
              </h3>
              <p className="text-xs text-slate-500">
                Pass threshold: {passPctDraft}% · Absent indicator: {absentTextDraft}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleDownloadExcelTemplate(selectedExamId, selectedClass, 'All', classSubjects)
                }
                disabled={classStudents.length === 0 || classSubjects.length === 0}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                <span>Download Excel (.xlsx)</span>
              </button>
              <label className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-blue-700" />
                <span>Import Excel (.xlsx)</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleImportExcelFile(f, selectedExamId, selectedClass);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  setSyncExamId(selectedExamId);
                  setSyncClass(selectedClass);
                  setSyncSubjectId('All');
                  setTab('excel-sync');
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send to Teacher</span>
              </button>
              <button
                type="button"
                disabled={saving || classStudents.length === 0}
                onClick={handleSaveMarks}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{saving ? 'Calculating...' : 'Save Marks & Compute Ranks'}</span>
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Student</th>
                  {classSubjects.map((sub) => (
                    <th key={sub.id} className="py-2.5 px-3 text-right">
                      {sub.name} ({sub.maxMarks})
                    </th>
                  ))}
                  <th className="py-2.5 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {classStudents.map((stu) => {
                  const rowTotal = classSubjects.reduce(
                    (sum, sub) => sum + (isMarkAbsent(stu.id, sub.id) ? 0 : getMarkValue(stu.id, sub.id)),
                    0
                  );
                  return (
                    <tr key={stu.id} className="border-b border-slate-100">
                      <td className="py-2.5 px-4 font-medium">
                        <div>{stu.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          ID: {stu.admissionNo} · Roll {stu.rollNo}
                        </div>
                      </td>
                      {classSubjects.map((sub) => {
                        const key = `${stu.id}::${sub.id}`;
                        const isAbs = isMarkAbsent(stu.id, sub.id);
                        return (
                          <td key={sub.id} className="py-2 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="number"
                                min={0}
                                max={sub.maxMarks}
                                disabled={isAbs}
                                value={isAbs ? 0 : getMarkValue(stu.id, sub.id)}
                                onChange={(e) =>
                                  setMarksDraft((prev) => ({
                                    ...prev,
                                    [key]: Number(e.target.value),
                                  }))
                                }
                                className="w-16 text-right px-2 py-1 border border-slate-300 rounded font-mono text-xs disabled:bg-slate-100"
                              />
                              <button
                                type="button"
                                onClick={() => setAbsentDraft((prev) => ({ ...prev, [key]: !isAbs }))}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                                  isAbs
                                    ? 'bg-red-600 text-white border-red-600'
                                    : 'bg-white text-slate-500 border-slate-200'
                                }`}
                                title={`Mark ${absentTextDraft}`}
                              >
                                {absentTextDraft}
                              </button>
                            </div>
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">{rowTotal}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: EXCEL & LIVE TEACHER SHEET SYNC */}
      {tab === 'excel-sync' && canEditMarks && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Card: Send Excel or Live Teacher Sheet Link */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                    <span>Send Marks Sheet to Teacher (Live Link or Excel .xlsx)</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Send a Live Teacher Sheet Link for instant automatic ERP updates as the teacher types, or download a formatted Excel (.xlsx) sheet.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Examination *</label>
                  <select
                    value={syncExamId}
                    onChange={(e) => setSyncExamId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>{ex.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Class *</label>
                  <select
                    value={syncClass}
                    onChange={(e) => {
                      setSyncClass(e.target.value);
                      setSyncSubjectId('All');
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {classNames.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Section</label>
                  <select
                    value={syncSection}
                    onChange={(e) => setSyncSection(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="All">All Sections</option>
                    <option value="A">Section A</option>
                    <option value="B">Section B</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Subject Scope</label>
                  <select
                    value={syncSubjectId}
                    onChange={(e) => setSyncSubjectId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="All">All Subjects ({syncClassSubjects.length})</option>
                    {syncClassSubjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name} (Max {sub.maxMarks})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Select Teacher (Optional)</label>
                  <select
                    value={syncTeacherId}
                    onChange={(e) => {
                      const tid = e.target.value;
                      setSyncTeacherId(tid);
                      const t = teachers.find((x) => x.id === tid);
                      if (t) setSyncTeacherName(t.name);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Custom / Any Teacher --</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.staffCode})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Teacher Display Name</label>
                  <input
                    type="text"
                    value={syncTeacherName}
                    onChange={(e) => setSyncTeacherName(e.target.value)}
                    placeholder="e.g. Sultana Parbin"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Target Sheet: <strong className="text-slate-900">{syncTargetStudents.length} Students</strong> ·{' '}
                  <strong className="text-slate-900">{syncTargetSubjects.length} Subject(s)</strong>
                </span>
                <span className="text-[11px] text-emerald-700 font-medium">
                  Auto-calculates totals, grade &amp; rank on entry
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={saving || syncTargetStudents.length === 0 || syncTargetSubjects.length === 0}
                  onClick={() => handleCreateLiveTeacherSheet('live-link')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <Link2 className="w-4 h-4" />
                  <span>Generate &amp; Copy Live Teacher Sheet Link</span>
                </button>
                <button
                  type="button"
                  disabled={saving || syncTargetStudents.length === 0 || syncTargetSubjects.length === 0}
                  onClick={() => handleCreateLiveTeacherSheet('excel-file')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold disabled:opacity-50"
                >
                  <Download className="w-4 h-4 text-blue-700" />
                  <span>Download Excel (.xlsx) for Teacher</span>
                </button>
              </div>
            </div>

            {/* Right Card: Auto-Import Filled Excel (.xlsx) */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="border-b border-slate-200 pb-3">
                <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Upload className="w-4 h-4 text-blue-700" />
                  <span>Upload Filled Excel Sheet (.xlsx / .csv)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload the filled Excel marksheet returned by the teacher. Marks &amp; Results update automatically in ERP.
                </p>
              </div>

              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleImportExcelFile(f, syncExamId, syncClass);
                }}
                className="block border-2 border-dashed border-slate-300 hover:border-blue-500 bg-slate-50/70 rounded-xl p-6 text-center cursor-pointer transition-colors"
              >
                <Upload className="w-8 h-8 text-blue-700 mx-auto mb-2" />
                <div className="text-xs font-semibold text-slate-900">
                  Click or Drag &amp; Drop Teacher Excel (.xlsx) File Here
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Target: <strong>{exams.find((e) => e.id === syncExamId)?.name}</strong> · <strong>{syncClass}</strong>
                </div>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleImportExcelFile(f, syncExamId, syncClass);
                  }}
                />
              </label>

              {importSummary && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs space-y-1.5">
                  <div className="font-semibold text-emerald-900">
                    Synced {importSummary.fileName}
                  </div>
                  <div className="text-emerald-800">
                    Updated <strong>{importSummary.updatedCount}</strong> mark cell(s) · Skipped{' '}
                    <strong>{importSummary.skippedCount}</strong> blank/unmatched cell(s).
                  </div>
                  {importSummary.warnings.length > 0 && (
                    <ul className="list-disc pl-4 text-[11px] text-amber-800 space-y-0.5 max-h-24 overflow-y-auto">
                      {importSummary.warnings.slice(0, 6).map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Sent Teacher Marks Sheets & Live Auto-Sync Tracker */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Sent Teacher Marks Sheets &amp; Live ERP Sync Status ({marksSheets.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  When a teacher opens their Live Sheet link and types marks, this ERP updates automatically every few seconds.
                  {lastLiveRefresh ? ` Last checked: ${lastLiveRefresh}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoPollEnabled}
                    onChange={(e) => setAutoPollEnabled(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Live Auto-Refresh</span>
                </label>
                <button
                  type="button"
                  onClick={handleRefreshErpNow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh Now</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">Exam &amp; Class</th>
                    <th className="py-2.5 px-4">Subject</th>
                    <th className="py-2.5 px-4">Teacher</th>
                    <th className="py-2.5 px-4">Mode</th>
                    <th className="py-2.5 px-4">Sync Status</th>
                    <th className="py-2.5 px-4">Last Auto-Update</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {marksSheets.map((sh) => {
                    const shareUrl = buildSheetShareUrl(sh.shareToken);
                    const isCopied = copiedToken === sh.shareToken;
                    return (
                      <tr key={sh.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900">{sh.examName}</div>
                          <div className="text-[11px] text-slate-500">
                            {sh.className}{sh.section !== 'All' ? ` (${sh.section})` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-800">{sh.subjectName}</td>
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900">{sh.teacherName}</div>
                          {sh.teacherMobile && (
                            <div className="text-[11px] font-mono text-slate-500">{sh.teacherMobile}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium text-[11px]">
                            {sh.mode === 'excel-file' ? 'Excel (.xlsx)' : 'Live Sheet Link'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                              sh.status === 'Completed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : sh.status === 'In Progress'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {sh.status} ({sh.syncedEntriesCount} marks)
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">
                          {sh.lastSyncedAt
                            ? new Date(sh.lastSyncedAt).toLocaleString([], {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Waiting for teacher'}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(shareUrl).catch(() => undefined);
                                setCopiedToken(sh.shareToken);
                                window.setTimeout(() => setCopiedToken(null), 2000);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 font-medium"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{isCopied ? 'Copied!' : 'Copy Link'}</span>
                            </button>
                            <a
                              href={shareUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 font-medium"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Open Sheet</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => handleRevokeMarksSheet(sh.id)}
                              className="text-rose-600 hover:underline font-medium"
                            >
                              Revoke
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {marksSheets.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        No teacher marks sheets sent yet. Generate a Live Teacher Sheet Link or download an Excel (.xlsx) sheet above.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: GRADING & MARKING RULES */}
      {tab === 'grading' && isAdmin && (
        <form onSubmit={handleSaveGradingRules} className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Marking System, Grade by % &amp; Absent Rule
              </h3>
              <p className="text-xs text-slate-500">
                Configure grading thresholds and absent display rules applied to class results and report cards.
              </p>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              {saving ? 'Saving...' : 'Save Grading Rules'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Minimum Pass Percentage (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={passPctDraft}
                onChange={(e) => setPassPctDraft(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Absent Text Indicator</label>
              <input
                type="text"
                maxLength={6}
                value={absentTextDraft}
                onChange={(e) => setAbsentTextDraft(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4">Grade</th>
                  <th className="py-2.5 px-4">Min Percentage (%)</th>
                  <th className="py-2.5 px-4">Max Percentage (%)</th>
                  <th className="py-2.5 px-4">Remark</th>
                </tr>
              </thead>
              <tbody>
                {rulesDraft.map((rule, idx) => (
                  <tr key={idx} className="border-b border-slate-100">
                    <td className="py-2 px-4">
                      <input
                        type="text"
                        value={rule.grade}
                        onChange={(e) =>
                          setRulesDraft((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, grade: e.target.value } : r))
                          )
                        }
                        className="w-20 px-2 py-1 border border-slate-300 rounded font-bold"
                      />
                    </td>
                    <td className="py-2 px-4">
                      <input
                        type="number"
                        step="0.01"
                        value={rule.minPercentage}
                        onChange={(e) =>
                          setRulesDraft((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, minPercentage: Number(e.target.value) } : r))
                          )
                        }
                        className="w-28 px-2 py-1 border border-slate-300 rounded font-mono"
                      />
                    </td>
                    <td className="py-2 px-4">
                      <input
                        type="number"
                        step="0.01"
                        value={rule.maxPercentage}
                        onChange={(e) =>
                          setRulesDraft((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, maxPercentage: Number(e.target.value) } : r))
                          )
                        }
                        className="w-28 px-2 py-1 border border-slate-300 rounded font-mono"
                      />
                    </td>
                    <td className="py-2 px-4">
                      <input
                        type="text"
                        value={rule.remark}
                        onChange={(e) =>
                          setRulesDraft((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, remark: e.target.value } : r))
                          )
                        }
                        className="w-full px-2 py-1 border border-slate-300 rounded"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </form>
      )}

      {/* TAB: CREATE & MANAGE EXAMINATIONS */}
      {tab === 'create' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleCreateExam} className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <h3 className="font-display text-sm font-bold text-slate-900">Create New Examination</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Examination Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. SECOND UNIT TEST"
                value={newExam.name}
                onChange={(e) => setNewExam({ ...newExam, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={newExam.startDate}
                  onChange={(e) => setNewExam({ ...newExam, startDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">End Date</label>
                <input
                  type="date"
                  required
                  value={newExam.endDate}
                  onChange={(e) => setNewExam({ ...newExam, endDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              Create Examination
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 text-sm font-bold text-slate-900">
              Examination Directory ({exams.length})
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Examination</th>
                  <th className="py-2.5 px-4">Schedule</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {exams.map((ex) => (
                  <tr key={ex.id} className="border-b border-slate-100">
                    <td className="py-2.5 px-4 font-semibold">{ex.name}</td>
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                      {formatDateIN(ex.startDate)} – {formatDateIN(ex.endDate)}
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={ex.status}
                        onChange={(e) =>
                          handleUpdateExamStatus(ex.id, e.target.value as 'Scheduled' | 'Ongoing' | 'Published')
                        }
                        className="px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                      >
                        <option value="Scheduled">Scheduled</option>
                        <option value="Ongoing">Ongoing</option>
                        <option value="Published">Published</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setScheduleExamId(ex.id);
                            setTab('schedule');
                          }}
                          className="text-blue-700 hover:underline font-medium"
                        >
                          Schedule
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteExamTargetId(ex.id)}
                          className="text-red-600 hover:underline font-medium"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
