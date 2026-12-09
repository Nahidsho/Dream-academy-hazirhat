import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Columns3,
  Copy,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  FileUp,
  HelpCircle,
  Info,
  ListOrdered,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  UploadCloud,
  UserPlus,
  UserX,
  Wand2,
  XCircle,
} from 'lucide-react';
import { ACADEMIC_MONTHS } from '../types/erp';
import type {
  AcademicMonth,
  AdmissionEnquiryRecord,
  AuthUserPublic,
  ErpDatabase,
  StudentFeeSummary,
  StudentRecord,
} from '../types/erp';
import { apiRequest, formatDateIN, formatINR, getClassNames, toCsv } from '../utils/format';
import { getSchoolLogoUrl } from '../utils/schoolLogo';
import { hasClientPermission } from '../utils/permissions';
import {
  downloadStudentSampleTemplate,
  exportStudentsToExcel,
  parseStudentExcelFile,
  type ParsedStudentRow,
} from '../utils/studentExcel';
import { PrintToolbar } from './PrintToolbar';

interface StudentsViewProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] };
  token: string;
  initialSubTab?: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
  onOpenLedger?: (studentId: string) => void;
  onCollectFee?: (studentId: string) => void;
}

type StudentTab = 'directory' | 'admit' | 'enquiries' | 'promote' | 'class-roll' | 'import-export' | 'discontinued';

interface BulkClassRollDraft {
  className: string;
  section: string;
  rollNo: string;
  admissionNo: string;
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  user,
  data,
  token,
  initialSubTab,
  onStateUpdate,
  onOpenLedger,
  onCollectFee,
}) => {
  const isAdmin = user.role === 'admin';
  const canManageStudents = hasClientPermission(user, 'students');
  const students = data.Students || [];
  const activeStudents = useMemo(() => students.filter((s) => s.status !== 'Discontinued'), [students]);
  const discontinuedStudents = useMemo(() => students.filter((s) => s.status === 'Discontinued'), [students]);
  const enquiries = data.AdmissionEnquiries || [];
  const settings = data.Settings;
  const classNames = useMemo(() => getClassNames(data), [data]);

  const sectionsByClass = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const sec of data.Sections || []) {
      const arr = map.get(sec.className) || [];
      if (!arr.includes(sec.name)) arr.push(sec.name);
      map.set(sec.className, arr);
    }
    return map;
  }, [data.Sections]);

  const getSectionsForClass = (cls: string): string[] => {
    const list = sectionsByClass.get(cls);
    return list && list.length > 0 ? list : ['A', 'B'];
  };

  const resolveInitialTab = (sub?: string): StudentTab => {
    if (sub === 'discontinued') return 'discontinued';
    if (sub === 'admit' && isAdmin && canManageStudents) return 'admit';
    if (sub === 'enquiries' && isAdmin && canManageStudents) return 'enquiries';
    if (sub === 'promote' && isAdmin && canManageStudents) return 'promote';
    if (sub === 'class-roll' && canManageStudents) return 'class-roll';
    if (sub === 'import-export' && canManageStudents) return 'import-export';
    return 'directory';
  };

  const [tab, setTab] = useState<StudentTab>(() => resolveInitialTab(initialSubTab));

  useEffect(() => {
    if (initialSubTab !== undefined) {
      setTab(resolveInitialTab(initialSubTab));
    } else {
      setTab('directory');
    }
  }, [initialSubTab]);

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [selectedStudent, setSelectedStudent] = useState<StudentRecord | null>(null);
  const [printMode, setPrintMode] = useState<'none' | 'idcard' | 'admission'>('none');
  const printRef = useRef<HTMLDivElement | null>(null);

  // Student Admission Register controls
  const [registerPrintFormat, setRegisterPrintFormat] = useState<'large' | 'compact'>('large');
  const [showColMenu, setShowColMenu] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    rollNo: true,
    fatherName: true,
    className: true,
    section: true,
    gender: true,
    mobile: true,
  });
  const [copiedRegister, setCopiedRegister] = useState(false);

  // Inline student profile edit state
  const [editingClass, setEditingClass] = useState(false);
  const [editClassName, setEditClassName] = useState('');
  const [editSection, setEditSection] = useState('');
  const [editRollNo, setEditRollNo] = useState('');
  const [editAdmissionNo, setEditAdmissionNo] = useState('');
  const [editName, setEditName] = useState('');
  const [editFatherName, setEditFatherName] = useState('');
  const [editMotherName, setEditMotherName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const startEditingClass = (s: StudentRecord) => {
    setEditClassName(s.className);
    setEditSection(s.section);
    setEditRollNo(String(s.rollNo || 1));
    setEditAdmissionNo(String(s.admissionNo || ''));
    setEditName(s.name);
    setEditFatherName(s.fatherName);
    setEditMotherName(s.motherName || '');
    setEditMobile(s.mobile || '');
    setEditingClass(true);
  };

  const handleSaveStudentClass = async (studentId: string) => {
    const cleanAdm = editAdmissionNo.trim();
    const cleanRoll = editRollNo.trim();
    if (!/^\d+$/.test(cleanAdm) || Number(cleanAdm) < 1) {
      setError('Admission number must be a positive number (digits only).');
      return;
    }
    if (!/^\d+$/.test(cleanRoll) || Number(cleanRoll) < 1) {
      setError('Roll number must be a positive whole number.');
      return;
    }
    setSavingEdit(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{ student: StudentRecord; state: Partial<ErpDatabase> }>(
        `/api/students/${studentId}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            name: editName.trim() || undefined,
            fatherName: editFatherName.trim() || undefined,
            motherName: editMotherName.trim() || undefined,
            mobile: editMobile.trim() || undefined,
            className: editClassName,
            section: editSection,
            rollNo: Number(cleanRoll),
            admissionNo: cleanAdm,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setSelectedStudent(res.student);
      setEditingClass(false);
      setMessage(
        `Updated ${res.student.name}: ${res.student.className}-${res.student.section}, Roll ${res.student.rollNo}, Adm No ${res.student.admissionNo}`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update student record.');
    } finally {
      setSavingEdit(false);
    }
  };

  const nextAutoAdmissionNo = useMemo(() => {
    let maxAdm = 0;
    for (const s of students) {
      const n = Number(String(s.admissionNo || '').trim());
      if (Number.isInteger(n) && n > maxAdm) maxAdm = n;
    }
    return String(maxAdm + 1);
  }, [students]);

  // Admission form state
  const [form, setForm] = useState({
    admissionNo: '',
    rollNo: '',
    name: '',
    dob: '',
    gender: 'Male' as 'Male' | 'Female' | 'Other',
    fatherName: '',
    motherName: '',
    mobile: '',
    address: '',
    className: classNames[0] || '',
    section: 'A',
    admissionDate: new Date().toISOString().slice(0, 10),
    previousSchool: '',
    aadhaarNo: '',
    penNo: '',
    previousDue: '0',
    includeAdmissionFee: true,
    isRte: false,
    initialDemandMonth: 'December 2026',
    documents: ['Birth Certificate', 'Passport Photo'] as string[],
    photoUrl: '',
  });

  useEffect(() => {
    setForm((prev) => {
      if (classNames.length === 0) return prev.className ? { ...prev, className: '' } : prev;
      if (classNames.includes(prev.className)) return prev;
      return { ...prev, className: classNames[0] };
    });
  }, [classNames]);
  const [saving, setSaving] = useState(false);
  const [activeEnquiryId, setActiveEnquiryId] = useState<string | null>(null);
  const [enquiryActionId, setEnquiryActionId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Promotion state
  const [promoteFrom, setPromoteFrom] = useState('Class I');
  const [promoteTo, setPromoteTo] = useState('Class II');
  const [promoteIds, setPromoteIds] = useState<string[]>([]);

  // Bulk Class & Roll No Edit state
  const [bulkClassFilter, setBulkClassFilter] = useState<string>('All');
  const [bulkSectionFilter, setBulkSectionFilter] = useState<string>('All');
  const [bulkSearch, setBulkSearch] = useState<string>('');
  const [bulkDrafts, setBulkDrafts] = useState<Record<string, BulkClassRollDraft>>({});
  const [savingBulk, setSavingBulk] = useState(false);

  const bulkFilteredStudents = useMemo(() => {
    const q = bulkSearch.trim().toLowerCase();
    return [...activeStudents]
      .filter((s) => {
        const draft = bulkDrafts[s.id];
        const effectiveClass = draft ? draft.className : s.className;
        const effectiveSection = draft ? draft.section : s.section;
        if (bulkClassFilter !== 'All' && effectiveClass !== bulkClassFilter && s.className !== bulkClassFilter) {
          return false;
        }
        if (bulkSectionFilter !== 'All' && effectiveSection !== bulkSectionFilter && s.section !== bulkSectionFilter) {
          return false;
        }
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.admissionNo.toLowerCase().includes(q) ||
          String(s.rollNo).includes(q) ||
          s.fatherName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.className !== b.className) return a.className.localeCompare(b.className);
        if (a.section !== b.section) return a.section.localeCompare(b.section);
        return (a.rollNo || 0) - (b.rollNo || 0) || a.name.localeCompare(b.name);
      });
  }, [students, bulkClassFilter, bulkSectionFilter, bulkSearch, bulkDrafts]);

  const getDraftRow = (s: StudentRecord): BulkClassRollDraft => {
    return (
      bulkDrafts[s.id] || {
        className: s.className,
        section: s.section,
        rollNo: String(s.rollNo || 1),
        admissionNo: String(s.admissionNo || ''),
      }
    );
  };

  const updateBulkDraft = (s: StudentRecord, patch: Partial<BulkClassRollDraft>) => {
    setBulkDrafts((prev) => {
      const current = prev[s.id] || {
        className: s.className,
        section: s.section,
        rollNo: String(s.rollNo || 1),
        admissionNo: String(s.admissionNo || ''),
      };
      return {
        ...prev,
        [s.id]: { ...current, ...patch },
      };
    });
  };

  const changedBulkIds = useMemo(() => {
    const changed: string[] = [];
    for (const s of students) {
      const d = bulkDrafts[s.id];
      if (!d) continue;
      if (
        d.className !== s.className ||
        d.section !== s.section ||
        d.rollNo.trim() !== String(s.rollNo) ||
        d.admissionNo.trim() !== String(s.admissionNo)
      ) {
        changed.push(s.id);
      }
    }
    return changed;
  }, [students, bulkDrafts]);

  const duplicateRollKeys = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of students) {
      const d = getDraftRow(s);
      const key = `${d.className}::${d.section}::${d.rollNo.trim()}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [k, count] of counts.entries()) {
      if (count > 1) dups.add(k);
    }
    return dups;
  }, [students, bulkDrafts]);

  const handleAutoAssignRollNumbers = () => {
    const grouped = new Map<string, StudentRecord[]>();
    for (const s of bulkFilteredStudents) {
      const d = getDraftRow(s);
      const key = `${d.className}::${d.section}`;
      const arr = grouped.get(key) || [];
      arr.push(s);
      grouped.set(key, arr);
    }
    setBulkDrafts((prev) => {
      const next = { ...prev };
      for (const list of grouped.values()) {
        const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name));
        sorted.forEach((stu, idx) => {
          const base = next[stu.id] || {
            className: stu.className,
            section: stu.section,
            rollNo: String(stu.rollNo || 1),
            admissionNo: String(stu.admissionNo || ''),
          };
          next[stu.id] = { ...base, rollNo: String(idx + 1) };
        });
      }
      return next;
    });
    setError('');
    setMessage('Assigned sequential Roll Numbers (1, 2, 3...) alphabetically per Class & Section. Click "Save All Changes" to confirm.');
  };

  const handleSaveBulkClassRoll = async () => {
    if (changedBulkIds.length === 0) {
      setError('No changes to save.');
      return;
    }
    const updates = changedBulkIds.map((id) => {
      const d = bulkDrafts[id];
      return {
        id,
        className: d.className,
        section: d.section,
        rollNo: d.rollNo.trim(),
        admissionNo: d.admissionNo.trim(),
      };
    });
    for (const u of updates) {
      if (!/^\d+$/.test(u.rollNo) || Number(u.rollNo) < 1) {
        setError('Every Roll No must be a positive whole number.');
        return;
      }
      if (!/^\d+$/.test(u.admissionNo) || Number(u.admissionNo) < 1) {
        setError('Every Admission No must be numeric (digits only).');
        return;
      }
    }
    setSavingBulk(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{ updatedCount: number; state: Partial<ErpDatabase> }>(
        '/api/students/bulk-class-roll',
        {
          method: 'PUT',
          body: JSON.stringify({ updates }),
        },
        token
      );
      onStateUpdate(res.state);
      setBulkDrafts({});
      setMessage(`Saved Class & Roll No updates for ${res.updatedCount} student(s).`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save bulk class & roll updates.');
    } finally {
      setSavingBulk(false);
    }
  };

  // Import / Export state & handlers
  const [importExportMode, setImportExportMode] = useState<'import' | 'export'>('import');
  const [exportClassFilter, setExportClassFilter] = useState<string>('All');
  const [exportSectionFilter, setExportSectionFilter] = useState<string>('All');
  const [exportFormat, setExportFormat] = useState<'xlsx' | 'csv'>('xlsx');

  const [importFile, setImportFile] = useState<File | null>(null);
  const [isParsingFile, setIsParsingFile] = useState<boolean>(false);
  const [parsedData, setParsedData] = useState<{
    rows: ParsedStudentRow[];
    totalRows: number;
    validCount: number;
    errorCount: number;
  } | null>(null);
  const [, setParseError] = useState<string | null>(null);
  const [duplicateStrategy, setDuplicateStrategy] = useState<'skip' | 'update' | 'auto_assign_adm'>('skip');
  const [createParentAccounts, setCreateParentAccounts] = useState<boolean>(true);
  const [createStudentAccounts, setCreateStudentAccounts] = useState<boolean>(true);
  const [generateInitialDemand, setGenerateInitialDemand] = useState<boolean>(true);
  const [initialDemandMonth, setInitialDemandMonth] = useState<AcademicMonth>('December 2026');
  const [previewFilter, setPreviewFilter] = useState<'all' | 'valid' | 'errors'>('all');
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [importSuccessResult, setImportSuccessResult] = useState<{
    addedCount: number;
    updatedCount: number;
    skippedCount: number;
    errors: string[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFile(file);
    setIsParsingFile(true);
    setParseError(null);
    setImportSuccessResult(null);
    try {
      const buffer = await file.arrayBuffer();
      const res = parseStudentExcelFile(buffer);
      setParsedData(res);
      if (res.errorCount > 0) {
        setError(`${res.errorCount} row(s) contain validation errors. Please review the preview before importing.`);
      } else {
        setMessage(`Successfully parsed ${res.totalRows} student rows from ${file.name}.`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to parse Excel file.';
      setParseError(msg);
      setError(msg);
      setParsedData(null);
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleClearImportFile = () => {
    setImportFile(null);
    setParsedData(null);
    setParseError(null);
    setImportSuccessResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRunBulkImport = async () => {
    if (!parsedData || parsedData.validCount === 0) {
      setError('No valid student rows available to import.');
      return;
    }
    const validRows = parsedData.rows.filter((r) => r.isValid);
    setIsImporting(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{
        success: boolean;
        addedCount: number;
        updatedCount: number;
        skippedCount: number;
        errors: string[];
        state: Partial<ErpDatabase>;
      }>(
        '/api/students/bulk-import',
        {
          method: 'POST',
          body: JSON.stringify({
            students: validRows.map((r) => ({
              admissionNo: r.admissionNo,
              name: r.name,
              className: r.className,
              section: r.section,
              rollNo: r.rollNo,
              dob: r.dob,
              gender: r.gender,
              fatherName: r.fatherName,
              motherName: r.motherName,
              mobile: r.mobile,
              address: r.address,
              previousDue: r.previousDue,
              customMonthlyFee: r.customMonthlyFee,
              previousSchool: r.previousSchool,
              aadhaarNo: r.aadhaarNo,
              penNo: r.penNo,
            })),
            duplicateStrategy,
            createParentAccounts,
            createStudentAccounts,
            generateInitialFeeDemand: generateInitialDemand,
            initialDemandMonth,
          }),
        },
        token
      );

      onStateUpdate(res.state);
      setImportSuccessResult({
        addedCount: res.addedCount,
        updatedCount: res.updatedCount,
        skippedCount: res.skippedCount,
        errors: res.errors || [],
      });
      setMessage(
        `Import completed successfully: ${res.addedCount} student(s) added, ${res.updatedCount} updated, ${res.skippedCount} skipped.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to import students.');
    } finally {
      setIsImporting(false);
    }
  };

  const exportFilteredStudents = useMemo(() => {
    return activeStudents.filter((s) => {
      if (exportClassFilter !== 'All' && s.className !== exportClassFilter) return false;
      if (exportSectionFilter !== 'All' && s.section !== exportSectionFilter) return false;
      return true;
    });
  }, [activeStudents, exportClassFilter, exportSectionFilter]);

  const handleExportRoster = () => {
    exportStudentsToExcel(activeStudents, {
      className: exportClassFilter,
      section: exportSectionFilter,
    });
    setMessage(`Exported ${exportFilteredStudents.length} student records.`);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeStudents.filter((s) => {
      if (classFilter !== 'All' && s.className !== classFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.admissionNo.toLowerCase().includes(q) ||
        s.fatherName.toLowerCase().includes(q) ||
        s.mobile.includes(q)
      );
    });
  }, [activeStudents, search, classFilter]);

  // Discontinued / Discounted Students list state & actions
  const [discontinuedSearch, setDiscontinuedSearch] = useState('');
  const [discontinuedClassFilter, setDiscontinuedClassFilter] = useState('All');
  const [deleteModalStudent, setDeleteModalStudent] = useState<StudentRecord | null>(null);
  const [deleteReason, setDeleteReason] = useState('Left school / Discontinued studies');
  const [isDeleting, setIsDeleting] = useState(false);
  const [restoreActionId, setRestoreActionId] = useState<string | null>(null);
  const [permanentPurgeModalStudent, setPermanentPurgeModalStudent] = useState<StudentRecord | null>(null);
  const [isPurging, setIsPurging] = useState(false);

  const filteredDiscontinued = useMemo(() => {
    const q = discontinuedSearch.trim().toLowerCase();
    return discontinuedStudents.filter((s) => {
      if (discontinuedClassFilter !== 'All' && s.className !== discontinuedClassFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.admissionNo.toLowerCase().includes(q) ||
        s.fatherName.toLowerCase().includes(q) ||
        s.mobile.includes(q) ||
        (s.discontinuedReason && s.discontinuedReason.toLowerCase().includes(q)) ||
        (s.discontinuedBy && s.discontinuedBy.toLowerCase().includes(q))
      );
    });
  }, [discontinuedStudents, discontinuedSearch, discontinuedClassFilter]);

  const handleDiscontinueStudent = async () => {
    if (!deleteModalStudent) return;
    setIsDeleting(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/students/${deleteModalStudent.id}`,
        {
          method: 'DELETE',
          body: JSON.stringify({ reason: deleteReason }),
        },
        token
      );
      onStateUpdate(res.state);
      setMessage(
        `Student ${deleteModalStudent.name} (Adm #${deleteModalStudent.admissionNo}) has been moved to the Discontinued / Discounted Student List.`
      );
      if (selectedStudent?.id === deleteModalStudent.id) {
        setSelectedStudent(null);
      }
      setDeleteModalStudent(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete student.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRestoreStudent = async (student: StudentRecord) => {
    setRestoreActionId(student.id);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{ student: StudentRecord; state: Partial<ErpDatabase> }>(
        `/api/students/${student.id}/restore`,
        { method: 'POST' },
        token
      );
      onStateUpdate(res.state);
      setMessage(
        `Student ${student.name} (Adm #${student.admissionNo}) restored to active Admission Register successfully.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to restore student.');
    } finally {
      setRestoreActionId(null);
    }
  };

  const handlePermanentPurgeStudent = async () => {
    if (!permanentPurgeModalStudent) return;
    setIsPurging(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/students/${permanentPurgeModalStudent.id}?permanent=true`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
      setMessage(`Student ${permanentPurgeModalStudent.name} permanently purged from database.`);
      setPermanentPurgeModalStudent(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to permanently purge student.');
    } finally {
      setIsPurging(false);
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, photoUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleDoc = (doc: string) => {
    setForm((prev) => ({
      ...prev,
      documents: prev.documents.includes(doc)
        ? prev.documents.filter((d) => d !== doc)
        : [...prev.documents, doc],
    }));
  };

  const handleAdmitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAdm = form.admissionNo.trim();
    const cleanRoll = form.rollNo.trim();
    if (cleanAdm && (!/^\d+$/.test(cleanAdm) || Number(cleanAdm) < 1)) {
      setError('Admission number must be a positive number (digits only).');
      return;
    }
    if (cleanRoll && (!/^\d+$/.test(cleanRoll) || Number(cleanRoll) < 1)) {
      setError('Roll number must be a positive whole number.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{ student: StudentRecord; state: Partial<ErpDatabase> }>(
        '/api/students',
        {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            admissionNo: cleanAdm || undefined,
            rollNo: cleanRoll ? Number(cleanRoll) : undefined,
            previousDue: Number(form.previousDue || 0),
          }),
        },
        token
      );
      onStateUpdate(res.state);
      if (activeEnquiryId) {
        try {
          const enqRes = await apiRequest<{ state: Partial<ErpDatabase> }>(
            `/api/admission-enquiries/${activeEnquiryId}`,
            {
              method: 'PATCH',
              body: JSON.stringify({ status: 'Admitted' }),
            },
            token
          );
          onStateUpdate(enqRes.state);
        } catch {
          // keep admission success even if status update fails
        }
        setActiveEnquiryId(null);
      }
      setMessage(`Admission confirmed: ${res.student.name} (Adm No: ${res.student.admissionNo}, Roll No: ${res.student.rollNo})`);
      setSelectedStudent(res.student);
      setTab('directory');
      setForm({
        ...form,
        admissionNo: '',
        rollNo: '',
        name: '',
        dob: '',
        fatherName: '',
        motherName: '',
        mobile: '',
        previousSchool: '',
        aadhaarNo: '',
        penNo: '',
        previousDue: '0',
        isRte: false,
        photoUrl: '',
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to admit student.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateEnquiryStatus = async (
    enquiryId: string,
    status: 'Pending' | 'Contacted' | 'Admitted'
  ) => {
    setEnquiryActionId(enquiryId);
    setError('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/admission-enquiries/${enquiryId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        },
        token
      );
      onStateUpdate(res.state);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update enquiry status.');
    } finally {
      setEnquiryActionId(null);
    }
  };

  const handleUpdateEnquiryPaymentStatus = async (
    enquiryId: string,
    paymentStatus: 'Paid' | 'Unpaid' | 'Free'
  ) => {
    setEnquiryActionId(enquiryId);
    setError('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/admission-enquiries/${enquiryId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ paymentStatus }),
        },
        token
      );
      onStateUpdate(res.state);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update payment verification.');
    } finally {
      setEnquiryActionId(null);
    }
  };

  const handleDeleteEnquiry = async (enquiryId: string) => {
    setEnquiryActionId(enquiryId);
    setError('');
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/admission-enquiries/${enquiryId}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete enquiry.');
    } finally {
      setEnquiryActionId(null);
    }
  };

  const handleAdmitFromEnquiry = (enq: AdmissionEnquiryRecord) => {
    setActiveEnquiryId(enq.id);
    setForm((prev) => ({
      ...prev,
      name: enq.studentName,
      fatherName: enq.fatherName,
      mobile: enq.mobile,
      className: classNames.includes(enq.className) ? enq.className : prev.className,
      address: enq.address || prev.address,
      previousSchool: enq.previousSchool || '',
    }));
    setError('');
    setMessage(`Loaded details from enquiry ${enq.enquiryNo}. Complete remaining fields to confirm admission.`);
    setTab('admit');
  };

  const handlePromote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (promoteIds.length === 0) {
      setError('Select at least one student to promote.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{ count: number; state: Partial<ErpDatabase> }>(
        '/api/students/promote',
        {
          method: 'POST',
          body: JSON.stringify({ studentIds: promoteIds, targetClass: promoteTo }),
        },
        token
      );
      onStateUpdate(res.state);
      setMessage(`Promoted ${res.count} student(s) to ${promoteTo}.`);
      setPromoteIds([]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Promotion failed.');
    } finally {
      setSaving(false);
    }
  };

  if (selectedStudent && printMode !== 'none') {
    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-sm font-medium text-slate-800">
            Print & PDF Preview — {printMode === 'idcard' ? 'Student ID Card' : 'Admission Form (A4)'}
          </div>
          <PrintToolbar
            targetRef={printRef}
            filename={
              printMode === 'idcard'
                ? `ID_Card_${selectedStudent.admissionNo}`
                : `Admission_Form_${selectedStudent.admissionNo}`
            }
            format={printMode === 'idcard' ? 'card' : 'a4'}
            printLabel="Print"
            pdfLabel="Save PDF"
            onClose={() => setPrintMode('none')}
            closeLabel="Close Preview"
          />
        </div>

        <div ref={printRef}>
        {printMode === 'idcard' ? (
          <div className="print-sheet max-w-sm mx-auto bg-white border-2 border-blue-900 rounded-xl overflow-hidden">
            <div className="bg-blue-900 text-white p-4 flex items-center gap-3">
              <img
                src={getSchoolLogoUrl(settings)}
                alt="School Logo"
                className="h-10 w-auto max-w-[64px] rounded bg-white p-0.5 object-contain shrink-0"
                referrerPolicy="no-referrer"
              />
              <div>
                <div className="font-display font-bold text-sm">{settings?.schoolName}</div>
                <div className="text-[10px] text-blue-100">{settings?.address || ''}</div>
              </div>
            </div>
            <div className="p-5 text-center">
              <div className="text-[11px] font-semibold text-blue-800 uppercase tracking-wider mb-3">
                Student Identity Card · {settings?.session}
              </div>
              <img
                src={selectedStudent.photoUrl}
                alt={selectedStudent.name}
                className="w-24 h-28 mx-auto rounded-lg border border-slate-300 object-cover mb-3"
                referrerPolicy="no-referrer"
              />
              <div className="font-display text-lg font-bold text-slate-900">{selectedStudent.name}</div>
              <div className="text-xs font-mono text-blue-700 font-semibold mt-0.5">
                Adm No: {selectedStudent.admissionNo}
              </div>

              <div className="mt-4 text-left text-xs space-y-1.5 border-t border-slate-200 pt-3">
                <div className="flex justify-between">
                  <span className="text-slate-500">Class & Section:</span>
                  <span className="font-semibold text-slate-900">
                    {selectedStudent.className} ({selectedStudent.section})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Father&apos;s Name:</span>
                  <span className="font-medium text-slate-900">{selectedStudent.fatherName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Date of Birth:</span>
                  <span className="font-mono text-slate-900">{formatDateIN(selectedStudent.dob)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Mobile:</span>
                  <span className="font-mono text-slate-900">{selectedStudent.mobile}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Address:</span>
                  <span className="text-slate-900 text-right max-w-[180px]">{selectedStudent.address}</span>
                </div>
              </div>

              <div className="mt-6 pt-3 border-t border-slate-200 flex justify-between items-end text-[10px] text-slate-500">
                <span>Valid for {settings?.session}</span>
                <span className="font-semibold text-slate-800 border-t border-slate-400 pt-1">
                  Principal Signature
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="print-sheet max-w-3xl mx-auto bg-white border border-slate-300 p-8">
            <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4 mb-6">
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
                  <p className="text-xs text-slate-600">
                    Phone: {settings?.phone} · UDISE: {settings?.udiseCode}
                  </p>
                </div>
              </div>
              <img
                src={selectedStudent.photoUrl}
                alt={selectedStudent.name}
                className="w-24 h-28 border border-slate-400 object-cover"
                referrerPolicy="no-referrer"
              />
            </div>

            <div className="text-center font-display text-base font-bold uppercase tracking-wide border-b border-slate-300 pb-2 mb-5">
              Student Admission Record — Session {settings?.session}
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              <div><span className="text-slate-500">Admission No:</span> <strong className="font-mono">{selectedStudent.admissionNo}</strong></div>
              <div><span className="text-slate-500">Admission Date:</span> <strong className="font-mono">{formatDateIN(selectedStudent.admissionDate)}</strong></div>
              <div><span className="text-slate-500">Student Name:</span> <strong>{selectedStudent.name}</strong></div>
              <div><span className="text-slate-500">Date of Birth:</span> <strong className="font-mono">{formatDateIN(selectedStudent.dob)}</strong></div>
              <div><span className="text-slate-500">Gender:</span> <strong>{selectedStudent.gender}</strong></div>
              <div><span className="text-slate-500">Class & Section:</span> <strong>{selectedStudent.className} - {selectedStudent.section} (Roll {selectedStudent.rollNo})</strong></div>
              <div><span className="text-slate-500">Father&apos;s Name:</span> <strong>{selectedStudent.fatherName}</strong></div>
              <div><span className="text-slate-500">Mother&apos;s Name:</span> <strong>{selectedStudent.motherName}</strong></div>
              <div><span className="text-slate-500">Mobile Number:</span> <strong className="font-mono">{selectedStudent.mobile}</strong></div>
              <div><span className="text-slate-500">Previous School:</span> <strong>{selectedStudent.previousSchool || '—'}</strong></div>
              <div><span className="text-slate-500">PEN Number:</span> <strong className="font-mono">{selectedStudent.penNo || '—'}</strong></div>
              <div><span className="text-slate-500">Aadhaar No:</span> <strong className="font-mono">{selectedStudent.aadhaarNo || '—'}</strong></div>
              <div className="col-span-2"><span className="text-slate-500">Residential Address:</span> <strong>{selectedStudent.address}</strong></div>
              <div className="col-span-2"><span className="text-slate-500">Documents Submitted:</span> <strong>{selectedStudent.documents.join(', ')}</strong></div>
            </div>

            <div className="mt-16 pt-6 flex justify-between text-xs text-slate-700">
              <div className="border-t border-slate-500 pt-1 w-44 text-center">Parent / Guardian Signature</div>
              <div className="border-t border-slate-500 pt-1 w-44 text-center">Office Clerk</div>
              <div className="border-t border-slate-500 pt-1 w-44 text-center">Principal ({settings?.principalName})</div>
            </div>
          </div>
        )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('directory')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
              tab === 'directory' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Student Directory ({activeStudents.length})
          </button>
          {canManageStudents && (
            <button
              type="button"
              onClick={() => setTab('discontinued')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                tab === 'discontinued' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserX className="w-3.5 h-3.5 text-rose-600" />
              <span>Discontinued Students</span>
              <span
                className={`ml-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                  discontinuedStudents.length > 0 ? 'bg-rose-100 text-rose-700' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {discontinuedStudents.length}
              </span>
            </button>
          )}
          {canManageStudents && (
            <button
              type="button"
              onClick={() => setTab('class-roll')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                tab === 'class-roll' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>Class &amp; Roll No Edit</span>
            </button>
          )}
          {isAdmin && canManageStudents && (
            <>
              <button
                type="button"
                onClick={() => setTab('admit')}
                className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  tab === 'admit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>New Admission</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('enquiries')}
                className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  tab === 'enquiries' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Phone className="w-3.5 h-3.5 text-blue-700" />
                <span>Website Enquiries ({enquiries.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('promote')}
                className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  tab === 'promote' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Promote Class</span>
              </button>
            </>
          )}
          {canManageStudents && (
            <button
              type="button"
              onClick={() => setTab('import-export')}
              className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                tab === 'import-export' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Import / Export (Excel)</span>
            </button>
          )}
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {tab === 'directory' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className={`${selectedStudent ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white border border-slate-200 rounded-lg overflow-hidden`}>
            {/* Admission Register Top Header */}
            <div className="no-print px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Student Admission Register
                </h3>
                {isAdmin && canManageStudents && (
                  <button
                    type="button"
                    onClick={() => setTab('admit')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Admission</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-600">Print Format:</span>
                <select
                  value={registerPrintFormat}
                  onChange={(e) => setRegisterPrintFormat(e.target.value as 'large' | 'compact')}
                  className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white font-medium text-slate-800"
                >
                  <option value="large">Large Format (A4 Form)</option>
                  <option value="compact">Compact Format (ID Card)</option>
                </select>
              </div>
            </div>

            {/* Export, Column Visibility & Search Toolbar */}
            <div className="no-print p-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 relative">
                <button
                  type="button"
                  onClick={() => setShowColMenu((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
                >
                  <Columns3 className="w-3.5 h-3.5" />
                  <span>Column visibility</span>
                </button>
                {showColMenu && (
                  <div className="absolute left-0 top-9 z-30 bg-white border border-slate-200 rounded-lg shadow-lg p-2.5 w-48 space-y-1.5 text-xs">
                    {([
                      ['rollNo', 'Roll No'],
                      ['fatherName', 'Father Name'],
                      ['className', 'Class'],
                      ['section', 'Section'],
                      ['gender', 'Gender'],
                      ['mobile', 'Mobile'],
                    ] as const).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          checked={visibleCols[key]}
                          onChange={(e) =>
                            setVisibleCols((prev) => ({ ...prev, [key]: e.target.checked }))
                          }
                          className="rounded border-slate-300"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    const header = ['Sr.', 'ID', 'Roll No', 'Name', 'Father Name', 'Class', 'Section', 'Gender', 'Mobile'];
                    const lines = [
                      header.join('\t'),
                      ...filtered.map((s, idx) =>
                        [
                          idx + 1,
                          s.admissionNo,
                          s.rollNo,
                          s.name,
                          s.fatherName,
                          s.className,
                          s.section,
                          s.gender === 'Male' ? 'M' : s.gender === 'Female' ? 'F' : s.gender,
                          s.mobile,
                        ].join('\t')
                      ),
                    ];
                    try {
                      await navigator.clipboard.writeText(lines.join('\n'));
                      setCopiedRegister(true);
                      window.setTimeout(() => setCopiedRegister(false), 2000);
                    } catch {
                      // ignore
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
                >
                  <Copy className="w-3 h-3" />
                  <span>{copiedRegister ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportStudentsToExcel(students, { className: classFilter })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
                >
                  <FileSpreadsheet className="w-3 h-3 text-emerald-700" />
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const csv = toCsv(
                      filtered.map((s, idx) => ({
                        Sr: idx + 1,
                        ID: s.admissionNo,
                        RollNo: s.rollNo,
                        Name: s.name,
                        FatherName: s.fatherName,
                        Class: s.className,
                        Section: s.section,
                        Gender: s.gender,
                        Mobile: s.mobile,
                      }))
                    );
                    if (!csv) return;
                    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `Student_Admission_Register_${classFilter}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
                >
                  <Download className="w-3 h-3" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700"
                >
                  <Printer className="w-3 h-3" />
                  <span>Print</span>
                </button>
                {canManageStudents && (
                  <button
                    type="button"
                    onClick={() => setTab('import-export')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-medium text-blue-700"
                  >
                    <FileUp className="w-3 h-3" />
                    <span>Import</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  <option value="All">All Classes ({students.length})</option>
                  {classNames.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <div className="relative min-w-[190px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    placeholder="Search name, ID, father, mobile..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2 px-3 font-semibold">Sr.</th>
                    <th className="py-2 px-3 font-semibold">ID</th>
                    {visibleCols.rollNo && <th className="py-2 px-3 font-semibold">Roll No</th>}
                    <th className="py-2 px-3 font-semibold">Name</th>
                    {visibleCols.fatherName && <th className="py-2 px-3 font-semibold">Father Name</th>}
                    {visibleCols.className && <th className="py-2 px-3 font-semibold">Class</th>}
                    {visibleCols.section && <th className="py-2 px-3 font-semibold">Sec</th>}
                    {visibleCols.gender && <th className="py-2 px-3 font-semibold">Gender</th>}
                    {visibleCols.mobile && <th className="py-2 px-3 font-semibold">Mobile</th>}
                    <th className="no-print py-2 px-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s, idx) => (
                    <tr
                      key={s.id}
                      onClick={() => {
                        setSelectedStudent(s);
                        setEditingClass(false);
                      }}
                      className={`border-b border-slate-100 cursor-pointer hover:bg-blue-50/40 ${
                        selectedStudent?.id === s.id ? 'bg-blue-50/70' : ''
                      }`}
                    >
                      <td className="py-2 px-3 font-mono text-slate-500">{idx + 1}</td>
                      <td className="py-2 px-3 font-mono font-medium text-slate-800">{s.admissionNo}</td>
                      {visibleCols.rollNo && (
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900">{s.rollNo}</td>
                      )}
                      <td className="py-2 px-3">
                        <div className="font-semibold text-slate-900 uppercase tracking-tight">{s.name}</div>
                      </td>
                      {visibleCols.fatherName && (
                        <td className="py-2 px-3 text-slate-700">{s.fatherName}</td>
                      )}
                      {visibleCols.className && (
                        <td className="py-2 px-3 text-slate-800 whitespace-nowrap">{s.className}</td>
                      )}
                      {visibleCols.section && (
                        <td className="py-2 px-3 text-slate-700">{s.section}</td>
                      )}
                      {visibleCols.gender && (
                        <td className="py-2 px-3 font-medium text-slate-700">
                          {s.gender === 'Male' ? 'M' : s.gender === 'Female' ? 'F' : s.gender}
                        </td>
                      )}
                      {visibleCols.mobile && (
                        <td className="py-2 px-3 font-mono text-slate-700">{s.mobile}</td>
                      )}
                      <td className="no-print py-2 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1 whitespace-nowrap">
                          <button
                            type="button"
                            title="View Student Profile"
                            onClick={() => {
                              setSelectedStudent(s);
                              setEditingClass(false);
                            }}
                            className="px-1.5 py-0.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold"
                          >
                            V
                          </button>
                          <button
                            type="button"
                            title={registerPrintFormat === 'compact' ? 'Print ID Card' : 'Print Admission Form'}
                            onClick={() => {
                              setSelectedStudent(s);
                              setPrintMode(registerPrintFormat === 'compact' ? 'idcard' : 'admission');
                            }}
                            className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                          >
                            P
                          </button>
                          <button
                            type="button"
                            title="Print Student ID Card"
                            onClick={() => {
                              setSelectedStudent(s);
                              setPrintMode('idcard');
                            }}
                            className="px-1.5 py-0.5 rounded bg-green-700 hover:bg-green-800 text-white text-[11px] font-bold"
                          >
                            P1
                          </button>
                          {canManageStudents && (
                            <button
                              type="button"
                              title="Edit Student Details"
                              onClick={() => {
                                setSelectedStudent(s);
                                startEditingClass(s);
                              }}
                              className="px-1.5 py-0.5 rounded bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold"
                            >
                              Edit
                            </button>
                          )}
                          {canManageStudents && (
                            <button
                              type="button"
                              title="Delete / Move to Discontinued List"
                              onClick={() => {
                                setDeleteModalStudent(s);
                                setDeleteReason('Left school / Discontinued studies');
                              }}
                              className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold"
                            >
                              Del
                            </button>
                          )}
                          {onCollectFee && (
                            <button
                              type="button"
                              title={`Collect Fee / Open Fee Receipt Desk for ${s.name}`}
                              onClick={() => onCollectFee(s.id)}
                              className="px-2 py-0.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold"
                            >
                              Fee
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-slate-500">
                        No students match your current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {selectedStudent && (
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-start gap-4">
                <img
                  src={selectedStudent.photoUrl}
                  alt={selectedStudent.name}
                  className="w-16 h-20 rounded-lg border border-slate-200 object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-slate-900 truncate">
                      {selectedStudent.name}
                    </h3>
                    {canManageStudents && !editingClass && (
                      <button
                        type="button"
                        onClick={() => startEditingClass(selectedStudent)}
                        className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0"
                      >
                        Edit Class &amp; Roll
                      </button>
                    )}
                  </div>
                  <div className="text-xs font-mono text-blue-700">Adm No: {selectedStudent.admissionNo}</div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {selectedStudent.className} · Section {selectedStudent.section} · Roll {selectedStudent.rollNo}
                  </div>
                </div>
              </div>

              {editingClass && canManageStudents && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-2.5 text-xs">
                  <div className="font-semibold text-blue-900">Edit Student Profile</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[10px] font-medium text-slate-600 mb-0.5">Student Name</label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600 mb-0.5">Father Name</label>
                      <input
                        type="text"
                        value={editFatherName}
                        onChange={(e) => setEditFatherName(e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600 mb-0.5">Mobile</label>
                      <input
                        type="tel"
                        value={editMobile}
                        onChange={(e) => setEditMobile(e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600 mb-0.5">Class</label>
                      <select
                        value={editClassName}
                        onChange={(e) => setEditClassName(e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-medium"
                      >
                        {classNames.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600 mb-0.5">Section</label>
                      <select
                        value={editSection}
                        onChange={(e) => setEditSection(e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-medium"
                      >
                        {getSectionsForClass(editClassName).map((sec) => (
                          <option key={sec} value={sec}>Section {sec}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600 mb-0.5">Roll No (Number)</label>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={editRollNo}
                        onChange={(e) => setEditRollNo(e.target.value.replace(/\D/g, ''))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600 mb-0.5">Adm. No (Number)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editAdmissionNo}
                        onChange={(e) => setEditAdmissionNo(e.target.value.replace(/\D/g, ''))}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white font-mono"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEditingClass(false)}
                      className="px-2.5 py-1 rounded border border-slate-300 text-slate-600 hover:bg-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={savingEdit}
                      onClick={() => handleSaveStudentClass(selectedStudent.id)}
                      className="px-3 py-1 rounded bg-blue-700 hover:bg-blue-800 text-white font-semibold disabled:opacity-50"
                    >
                      {savingEdit ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </div>
              )}

              <div className="border-t border-slate-200 pt-3 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Father&apos;s Name</span>
                  <span className="font-medium text-slate-900">{selectedStudent.fatherName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Mother&apos;s Name</span>
                  <span className="font-medium text-slate-900">{selectedStudent.motherName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">DOB</span>
                  <span className="font-mono text-slate-900">{formatDateIN(selectedStudent.dob)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Mobile</span>
                  <span className="font-mono text-slate-900">{selectedStudent.mobile}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">PEN Number</span>
                  <span className="font-mono text-slate-900">{selectedStudent.penNo || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Aadhaar (Opt.)</span>
                  <span className="font-mono text-slate-900">{selectedStudent.aadhaarNo || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Previous Due</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatINR(selectedStudent.previousDue)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Fee Category</span>
                  <span className="font-medium text-slate-900">
                    {selectedStudent.isRte ? 'RTE' : 'Non RTE'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Address</span>
                  <span className="text-slate-900">{selectedStudent.address}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Documents</span>
                  <span className="text-slate-900">{selectedStudent.documents.join(' · ')}</span>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPrintMode('idcard')}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Print ID Card</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintMode('admission')}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Print Form</span>
                </button>
                {onCollectFee && (
                  <button
                    type="button"
                    onClick={() => onCollectFee(selectedStudent.id)}
                    className="col-span-2 py-2 px-3 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                  >
                    Collect Fee / Open Fee Receipt Desk
                  </button>
                )}
                {onOpenLedger && (
                  <button
                    type="button"
                    onClick={() => onOpenLedger(selectedStudent.id)}
                    className="col-span-2 py-2 px-3 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                  >
                    Open Student Fee Ledger
                  </button>
                )}
                {canManageStudents && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteModalStudent(selectedStudent);
                      setDeleteReason('Left school / Discontinued studies');
                    }}
                    className="col-span-2 py-2 px-3 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete / Move to Discontinued List</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'class-roll' && canManageStudents && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Class &amp; Roll No Edit
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Filter by class or section to edit Class, Section, numeric Roll No, and numeric Admission No in bulk.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoAssignRollNumbers}
                disabled={bulkFilteredStudents.length === 0}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
              >
                <Wand2 className="w-3.5 h-3.5 text-blue-700" />
                <span>Auto-Assign Roll 1, 2, 3...</span>
              </button>
              {changedBulkIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBulkDrafts({})}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSaveBulkClassRoll}
                disabled={savingBulk || changedBulkIds.length === 0}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingBulk ? 'Saving...' : `Save All Changes (${changedBulkIds.length})`}
                </span>
              </button>
            </div>
          </div>

          <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-3">
            <select
              value={bulkClassFilter}
              onChange={(e) => setBulkClassFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-medium"
            >
              <option value="All">All Classes</option>
              {classNames.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={bulkSectionFilter}
              onChange={(e) => setBulkSectionFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-medium"
            >
              <option value="All">All Sections</option>
              <option value="A">Section A</option>
              <option value="B">Section B</option>
            </select>

            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search by student name, adm no, roll no..."
                value={bulkSearch}
                onChange={(e) => setBulkSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>

            {duplicateRollKeys.size > 0 && (
              <div className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg">
                Warning: Duplicate Roll No detected within same Class &amp; Section
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="py-2.5 px-4 font-medium w-12">#</th>
                  <th className="py-2.5 px-4 font-medium w-32">Adm. No</th>
                  <th className="py-2.5 px-4 font-medium">Student &amp; Father</th>
                  <th className="py-2.5 px-4 font-medium w-40">Class</th>
                  <th className="py-2.5 px-4 font-medium w-28">Section</th>
                  <th className="py-2.5 px-4 font-medium w-32">Roll No</th>
                </tr>
              </thead>
              <tbody>
                {bulkFilteredStudents.map((s, idx) => {
                  const draft = getDraftRow(s);
                  const isDirty = Boolean(
                    bulkDrafts[s.id] &&
                      (draft.className !== s.className ||
                        draft.section !== s.section ||
                        draft.rollNo.trim() !== String(s.rollNo) ||
                        draft.admissionNo.trim() !== String(s.admissionNo))
                  );
                  const dupKey = `${draft.className}::${draft.section}::${draft.rollNo.trim()}`;
                  const hasDupRoll = duplicateRollKeys.has(dupKey);
                  return (
                    <tr
                      key={s.id}
                      className={`border-b border-slate-100 ${
                        hasDupRoll ? 'bg-amber-50/70' : isDirty ? 'bg-blue-50/60' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-2 px-4 text-slate-500 font-mono">{idx + 1}</td>
                      <td className="py-2 px-4">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={draft.admissionNo}
                          onChange={(e) =>
                            updateBulkDraft(s, { admissionNo: e.target.value.replace(/\D/g, '') })
                          }
                          className="w-24 px-2 py-1.5 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                      </td>
                      <td className="py-2 px-4">
                        <div className="font-semibold text-slate-900">{s.name}</div>
                        <div className="text-[11px] text-slate-500">Father: {s.fatherName}</div>
                      </td>
                      <td className="py-2 px-4">
                        <select
                          value={draft.className}
                          onChange={(e) => {
                            const nextCls = e.target.value;
                            const avail = getSectionsForClass(nextCls);
                            const nextSec = avail.includes(draft.section) ? draft.section : avail[0];
                            updateBulkDraft(s, { className: nextCls, section: nextSec });
                          }}
                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white font-medium"
                        >
                          {classNames.map((c) => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-4">
                        <select
                          value={draft.section}
                          onChange={(e) => updateBulkDraft(s, { section: e.target.value })}
                          className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white font-medium"
                        >
                          {getSectionsForClass(draft.className).map((sec) => (
                            <option key={sec} value={sec}>{sec}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-4">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          value={draft.rollNo}
                          onChange={(e) =>
                            updateBulkDraft(s, { rollNo: e.target.value.replace(/\D/g, '') })
                          }
                          className={`w-24 px-2 py-1.5 text-xs font-mono font-semibold border rounded bg-white ${
                            hasDupRoll ? 'border-amber-500 text-amber-900' : 'border-slate-300 text-slate-900'
                          }`}
                        />
                      </td>
                    </tr>
                  );
                })}
                {bulkFilteredStudents.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No students match the selected class or filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'admit' && isAdmin && canManageStudents && (
        <form onSubmit={handleAdmitSubmit} className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Student Admission Form (Numeric Admission No &amp; Roll No)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Next automatic admission number: <strong className="font-mono">{nextAutoAdmissionNo}</strong> (or enter a custom number below)
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admission No (Numeric, Optional)</label>
              <input
                type="text"
                inputMode="numeric"
                placeholder={`Auto (${nextAutoAdmissionNo})`}
                value={form.admissionNo}
                onChange={(e) => setForm({ ...form, admissionNo: e.target.value.replace(/\D/g, '') })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Roll No (Numeric, Optional)</label>
              <input
                type="number"
                min={1}
                step={1}
                placeholder="Auto next roll in class"
                value={form.rollNo}
                onChange={(e) => setForm({ ...form, rollNo: e.target.value.replace(/\D/g, '') })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div className="hidden md:block" />

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Full Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth *</label>
              <input
                type="date"
                required
                value={form.dob}
                onChange={(e) => setForm({ ...form, dob: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gender</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as 'Male' | 'Female' | 'Other' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Father&apos;s Name *</label>
              <input
                type="text"
                required
                value={form.fatherName}
                onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mother&apos;s Name (Optional)</label>
              <input
                type="text"
                value={form.motherName}
                onChange={(e) => setForm({ ...form, motherName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number *</label>
              <input
                type="tel"
                required
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
              <select
                required
                value={form.className}
                onChange={(e) => setForm({ ...form, className: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {classNames.length === 0 ? (
                  <option value="">-- Add a Class first in Software Setting → Class --</option>
                ) : (
                  classNames.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
              <select
                value={form.section}
                onChange={(e) => setForm({ ...form, section: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="A">Section A</option>
                <option value="B">Section B</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Admission Date (Optional)</label>
              <input
                type="date"
                value={form.admissionDate}
                onChange={(e) => setForm({ ...form, admissionDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Previous School</label>
              <input
                type="text"
                value={form.previousSchool}
                onChange={(e) => setForm({ ...form, previousSchool: e.target.value })}
                placeholder="Fresh Admission / School name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Aadhaar Number (Optional)</label>
              <input
                type="text"
                value={form.aadhaarNo}
                onChange={(e) => setForm({ ...form, aadhaarNo: e.target.value })}
                placeholder="XXXX-XXXX-XXXX"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">PEN Number</label>
              <input
                type="text"
                value={form.penNo}
                onChange={(e) => setForm({ ...form, penNo: e.target.value })}
                placeholder="Auto-assigned if blank"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Residential Address (Optional)</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Previous Balance / Opening Due (₹)</label>
              <input
                type="number"
                min={0}
                value={form.previousDue}
                onChange={(e) => setForm({ ...form, previousDue: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Demand Month</label>
              <select
                value={form.initialDemandMonth}
                onChange={(e) => setForm({ ...form, initialDemandMonth: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {ACADEMIC_MONTHS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Photograph (Optional)</label>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="w-full text-xs text-slate-600 py-1.5"
              />
            </div>
            <div className="flex flex-col gap-2 justify-end pb-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.includeAdmissionFee}
                  onChange={(e) => setForm({ ...form, includeAdmissionFee: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span>Include class Admission Fee in initial demand</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isRte}
                  onChange={(e) => setForm({ ...form, isRte: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <span>RTE Category Student</span>
              </label>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 mb-2">Submitted Documents Checklist</div>
            <div className="flex flex-wrap gap-4 text-xs text-slate-700">
              {['Birth Certificate', 'Aadhaar Copy', 'Transfer Certificate', 'Previous Marksheet', 'Passport Photo'].map(
                (doc) => (
                  <label key={doc} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.documents.includes(doc)}
                      onChange={() => toggleDoc(doc)}
                    />
                    <span>{doc}</span>
                  </label>
                )
              )}
            </div>
          </div>

          <div className="pt-2 flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Saving Admission...' : 'Confirm Student Admission'}</span>
            </button>
          </div>
        </form>
      )}

      {tab === 'enquiries' && isAdmin && canManageStudents && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Online Admission Enquiries (From Public Website)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Review parent enquiries submitted online, update follow-up status, or convert directly into a student admission.
              </p>
            </div>
          </div>

          {enquiries.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No online admission enquiries submitted yet from the public school website.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <th className="py-2.5 px-4 font-medium">Enquiry No</th>
                    <th className="py-2.5 px-4 font-medium">Student &amp; Guardian</th>
                    <th className="py-2.5 px-4 font-medium">Class</th>
                    <th className="py-2.5 px-4 font-medium">Mobile &amp; Address</th>
                    <th className="py-2.5 px-4 font-medium">Gateway / Payment</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {enquiries.map((enq) => (
                    <tr key={enq.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-semibold text-blue-700 whitespace-nowrap">
                        <div>{enq.enquiryNo}</div>
                        <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                          {formatDateIN(enq.createdAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{enq.studentName}</div>
                        <div className="text-[11px] text-slate-600">Father: {enq.fatherName}</div>
                        {enq.previousSchool && (
                          <div className="text-[11px] text-slate-500">Prev: {enq.previousSchool}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                        {enq.className}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-slate-900">{enq.mobile}</div>
                        <div className="text-[11px] text-slate-500 max-w-xs truncate">{enq.address}</div>
                        {enq.notes && (
                          <div className="text-[11px] text-slate-600 italic mt-0.5">{enq.notes}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {enq.paymentStatus === 'Free' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium">
                            Free Enquiry
                          </span>
                        ) : (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5">
                              {enq.paymentStatus === 'Paid' ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                                  Paid ({enq.paymentMode || 'PhonePe'}) · {formatINR(enq.paymentAmount || 0)}
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-semibold">
                                  Unpaid ({enq.paymentMode || 'Pay at School'}) · {formatINR(enq.paymentAmount || 0)}
                                </span>
                              )}
                            </div>
                            {enq.transactionRef && (
                              <div className="text-[11px] font-mono text-purple-900">
                                UTR: {enq.transactionRef}
                              </div>
                            )}
                            <div>
                              <button
                                type="button"
                                disabled={enquiryActionId === enq.id}
                                onClick={() =>
                                  handleUpdateEnquiryPaymentStatus(
                                    enq.id,
                                    enq.paymentStatus === 'Paid' ? 'Unpaid' : 'Paid'
                                  )
                                }
                                className="text-[11px] font-medium text-blue-700 hover:underline"
                              >
                                {enq.paymentStatus === 'Paid' ? 'Mark Unpaid' : 'Verify & Mark Paid'}
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={enq.status}
                          disabled={enquiryActionId === enq.id}
                          onChange={(e) =>
                            handleUpdateEnquiryStatus(
                              enq.id,
                              e.target.value as 'Pending' | 'Contacted' | 'Admitted'
                            )
                          }
                          className="px-2 py-1 text-xs border border-slate-300 rounded bg-white font-medium"
                        >
                          <option value="Pending">Pending</option>
                          <option value="Contacted">Contacted</option>
                          <option value="Admitted">Admitted</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {enq.status !== 'Admitted' && (
                          <button
                            type="button"
                            onClick={() => handleAdmitFromEnquiry(enq)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                          >
                            <UserPlus className="w-3 h-3" />
                            <span>Admit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={enquiryActionId === enq.id}
                          onClick={() => handleDeleteEnquiry(enq.id)}
                          title="Delete enquiry"
                          className="inline-flex items-center p-1.5 rounded border border-slate-200 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'promote' && isAdmin && canManageStudents && (
        <form onSubmit={handlePromote} className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">Student Class Promotion</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Select students from a current class and promote them to the next academic class.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">From Class</label>
              <select
                value={promoteFrom}
                onChange={(e) => {
                  setPromoteFrom(e.target.value);
                  setPromoteIds([]);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {classNames.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Promote To Class</label>
              <select
                value={promoteTo}
                onChange={(e) => setPromoteTo(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {classNames.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4 w-10">
                    <input
                      type="checkbox"
                      onChange={(e) => {
                        const list = students.filter((s) => s.className === promoteFrom).map((s) => s.id);
                        setPromoteIds(e.target.checked ? list : []);
                      }}
                    />
                  </th>
                  <th className="py-2.5 px-4">Adm No</th>
                  <th className="py-2.5 px-4">Student Name</th>
                  <th className="py-2.5 px-4">Current Class</th>
                </tr>
              </thead>
              <tbody>
                {students
                  .filter((s) => s.className === promoteFrom)
                  .map((s) => (
                    <tr key={s.id} className="border-b border-slate-100">
                      <td className="py-2.5 px-4">
                        <input
                          type="checkbox"
                          checked={promoteIds.includes(s.id)}
                          onChange={(e) =>
                            setPromoteIds((prev) =>
                              e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                            )
                          }
                        />
                      </td>
                      <td className="py-2.5 px-4 font-mono">{s.admissionNo}</td>
                      <td className="py-2.5 px-4 font-medium">{s.name}</td>
                      <td className="py-2.5 px-4">{s.className} - {s.section}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          <button
            type="submit"
            disabled={saving || promoteIds.length === 0}
            className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold disabled:opacity-50"
          >
            Promote {promoteIds.length} Selected Student(s) to {promoteTo}
          </button>
        </form>
      )}

      {tab === 'import-export' && (
        <div className="space-y-6">
          {/* Top Title & Submode switcher */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-emerald-100 text-emerald-700 rounded-lg">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Student Excel Import &amp; Export</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Batch import new students with auto account creation &amp; fee demands, or export full rosters to Excel.
                    </p>
                  </div>
                </div>
              </div>

              {/* Sub-toggle: Import vs Export */}
              <div className="flex items-center bg-slate-100 p-1 rounded-lg self-start md:self-auto">
                <button
                  type="button"
                  onClick={() => setImportExportMode('import')}
                  className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-all ${
                    importExportMode === 'import'
                      ? 'bg-white text-blue-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileUp className="w-4 h-4" />
                  <span>Bulk Import (Upload Excel)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImportExportMode('export')}
                  className={`flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-all ${
                    importExportMode === 'export'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Download className="w-4 h-4" />
                  <span>Export Roster (Download)</span>
                </button>
              </div>
            </div>
          </div>

          {importExportMode === 'import' && (
            <div className="space-y-6">
              {/* Step 1 & 2 Cards Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Step 1: Download Sample Excel Template */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                        Step 1
                      </span>
                      <span className="text-xs text-slate-400">Standardized Format</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">Download Excel Template</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Download our pre-formatted spreadsheet template. It includes columns for Student Name, Class, Section, Roll No, Admission No, Parents, Mobile, and Opening Dues, plus a reference sheet of all valid classes in this school.
                    </p>
                    <div className="mt-3 p-3 bg-slate-50 rounded-lg border border-slate-100 text-[11px] text-slate-600 space-y-1">
                      <div className="flex items-center gap-1.5 font-medium text-slate-700">
                        <Info className="w-3.5 h-3.5 text-blue-500" />
                        <span>Quick Tips:</span>
                      </div>
                      <p>• <strong>Student Name</strong> and <strong>Class</strong> are mandatory.</p>
                      <p>• If <strong>Admission No</strong> is omitted, the system auto-assigns next numeric number.</p>
                      <p>• <strong>Mobile Number</strong> will be used for Parent Portal login.</p>
                    </div>
                  </div>

                  <div className="mt-5">
                    <button
                      type="button"
                      onClick={() => downloadStudentSampleTemplate(classNames)}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
                    >
                      <Download className="w-4 h-4 text-emerald-400" />
                      <span>Download Sample Template (.xlsx)</span>
                    </button>
                  </div>
                </div>

                {/* Step 2: Upload Excel File */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                        Step 2
                      </span>
                      <span className="text-xs text-slate-400">Supported: .xlsx, .xls, .csv</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">Upload Filled Spreadsheet</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Select your prepared Excel file or CSV roster. The system automatically reads headers, cleans phone numbers and dates, and validates each student.
                    </p>

                    <div className="mt-4">
                      <label
                        htmlFor="student-excel-upload"
                        className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-5 cursor-pointer transition-colors ${
                          importFile
                            ? 'border-emerald-300 bg-emerald-50/50'
                            : 'border-slate-300 hover:border-blue-400 bg-slate-50/60'
                        }`}
                      >
                        <UploadCloud className={`w-8 h-8 mb-2 ${importFile ? 'text-emerald-600' : 'text-slate-400'}`} />
                        {importFile ? (
                          <div className="text-center">
                            <p className="text-xs font-semibold text-slate-800 break-all">{importFile.name}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {(importFile.size / 1024).toFixed(1)} KB • Click to choose a different file
                            </p>
                          </div>
                        ) : (
                          <div className="text-center">
                            <p className="text-xs font-semibold text-slate-700">Click to browse or drop any student file here</p>
                            <p className="text-[11px] text-slate-400 mt-0.5">.xlsx, .xls, .csv, .tsv, .txt, .ods, .json or any roster file</p>
                          </div>
                        )}
                        <input
                          id="student-excel-upload"
                          ref={fileInputRef}
                          type="file"
                          accept=".xlsx,.xls,.csv,.tsv,.txt,.ods,.json,*"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  {importFile && (
                    <div className="mt-4 flex items-center justify-between text-xs">
                      <span className="text-slate-500">
                        {isParsingFile ? 'Parsing spreadsheet...' : `${parsedData?.totalRows || 0} rows found`}
                      </span>
                      <button
                        type="button"
                        onClick={handleClearImportFile}
                        className="text-red-600 hover:text-red-800 font-medium"
                      >
                        Remove file
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Step 3: Conflict Strategy & Accounts Provisioning */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-purple-600 bg-purple-50 px-2 py-0.5 rounded">
                      Step 3
                    </span>
                    <h3 className="text-sm font-semibold text-slate-900">Import Options &amp; Conflict Strategy</h3>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
                  {/* Duplicate Admission No Strategy */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-slate-700 block">
                      When Admission Number Already Exists:
                    </label>
                    <div className="space-y-2">
                      <label className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                        duplicateStrategy === 'skip' ? 'bg-blue-50/50 border-blue-300 text-blue-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}>
                        <input
                          type="radio"
                          name="duplicateStrategy"
                          value="skip"
                          checked={duplicateStrategy === 'skip'}
                          onChange={() => setDuplicateStrategy('skip')}
                          className="mt-0.5 text-blue-600"
                        />
                        <div>
                          <span className="font-semibold block">Skip Existing Records</span>
                          <span className="text-[11px] text-slate-500">Keep existing student untouched; ignore duplicate rows.</span>
                        </div>
                      </label>

                      <label className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                        duplicateStrategy === 'update' ? 'bg-blue-50/50 border-blue-300 text-blue-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}>
                        <input
                          type="radio"
                          name="duplicateStrategy"
                          value="update"
                          checked={duplicateStrategy === 'update'}
                          onChange={() => setDuplicateStrategy('update')}
                          className="mt-0.5 text-blue-600"
                        />
                        <div>
                          <span className="font-semibold block">Update Existing Records</span>
                          <span className="text-[11px] text-slate-500">Overwrite student name, class, roll, mobile, and fees with Excel values.</span>
                        </div>
                      </label>

                      <label className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                        duplicateStrategy === 'auto_assign_adm' ? 'bg-blue-50/50 border-blue-300 text-blue-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}>
                        <input
                          type="radio"
                          name="duplicateStrategy"
                          value="auto_assign_adm"
                          checked={duplicateStrategy === 'auto_assign_adm'}
                          onChange={() => setDuplicateStrategy('auto_assign_adm')}
                          className="mt-0.5 text-blue-600"
                        />
                        <div>
                          <span className="font-semibold block">Auto-Assign New Admission No</span>
                          <span className="text-[11px] text-slate-500">Always import as new student by giving next available numeric number.</span>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Account Creation & Fee Demands */}
                  <div className="space-y-3">
                    <label className="text-xs font-semibold text-slate-700 block">
                      Automated Provisioning &amp; Portals:
                    </label>
                    <div className="space-y-2.5 bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={createStudentAccounts}
                          onChange={(e) => setCreateStudentAccounts(e.target.checked)}
                          className="rounded text-blue-600"
                        />
                        <span>Create Student portal user accounts (Username = Admission No)</span>
                      </label>

                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={createParentAccounts}
                          onChange={(e) => setCreateParentAccounts(e.target.checked)}
                          className="rounded text-blue-600"
                        />
                        <span>Create Parent portal user accounts (Username = Mobile No)</span>
                      </label>

                      <div className="pt-2 border-t border-slate-200 space-y-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={generateInitialDemand}
                            onChange={(e) => setGenerateInitialDemand(e.target.checked)}
                            className="rounded text-blue-600"
                          />
                          <span>Generate initial monthly fee demand for imported students</span>
                        </label>

                        {generateInitialDemand && (
                          <div className="ml-5 flex items-center gap-2">
                            <span className="text-[11px] text-slate-500">Fee Demand Month:</span>
                            <select
                              value={initialDemandMonth}
                              onChange={(e) => setInitialDemandMonth(e.target.value as AcademicMonth)}
                              className="px-2.5 py-1 text-xs border border-slate-300 rounded bg-white"
                            >
                              {ACADEMIC_MONTHS.map((m) => (
                                <option key={m} value={m}>{m}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 4: Live Data Preview & Validation Table */}
              {parsedData && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 bg-amber-50 px-2 py-0.5 rounded">
                          Step 4
                        </span>
                        <h3 className="text-sm font-semibold text-slate-900">Parsed Spreadsheet Preview &amp; Validation</h3>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Inspect parsed student records. Only rows marked valid will be imported into the database.
                      </p>
                    </div>

                    {/* Filter tabs */}
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs">
                      <button
                        type="button"
                        onClick={() => setPreviewFilter('all')}
                        className={`px-3 py-1 font-medium rounded ${previewFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
                      >
                        All ({parsedData.totalRows})
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewFilter('valid')}
                        className={`px-3 py-1 font-medium rounded ${previewFilter === 'valid' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600'}`}
                      >
                        Valid ({parsedData.validCount})
                      </button>
                      {parsedData.errorCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setPreviewFilter('errors')}
                          className={`px-3 py-1 font-medium rounded ${previewFilter === 'errors' ? 'bg-white text-red-700 shadow-sm' : 'text-slate-600'}`}
                        >
                          Errors ({parsedData.errorCount})
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Summary Metric Pills */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <span className="text-[11px] text-slate-500 block">Total Rows</span>
                      <span className="text-lg font-bold text-slate-900">{parsedData.totalRows}</span>
                    </div>
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                      <span className="text-[11px] text-emerald-700 block">Valid &amp; Ready</span>
                      <span className="text-lg font-bold text-emerald-700">{parsedData.validCount}</span>
                    </div>
                    <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                      <span className="text-[11px] text-red-700 block">Errors Found</span>
                      <span className="text-lg font-bold text-red-700">{parsedData.errorCount}</span>
                    </div>
                    <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg">
                      <span className="text-[11px] text-blue-700 block">Conflict Strategy</span>
                      <span className="text-xs font-bold text-blue-800 uppercase mt-1 block">
                        {duplicateStrategy === 'skip' ? 'Skip Existing' : duplicateStrategy === 'update' ? 'Update Existing' : 'Auto Assign New'}
                      </span>
                    </div>
                  </div>

                  {/* Table */}
                  <div className="border border-slate-200 rounded-lg overflow-x-auto max-h-[420px] overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold z-10">
                        <tr>
                          <th className="py-2.5 px-3">Row</th>
                          <th className="py-2.5 px-3">Adm No</th>
                          <th className="py-2.5 px-3">Student Name</th>
                          <th className="py-2.5 px-3">Class</th>
                          <th className="py-2.5 px-3">Sec</th>
                          <th className="py-2.5 px-3">Roll</th>
                          <th className="py-2.5 px-3">Father Name</th>
                          <th className="py-2.5 px-3">Mobile</th>
                          <th className="py-2.5 px-3 text-right">Opening Due</th>
                          <th className="py-2.5 px-3">Status / Notes</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedData.rows
                          .filter((r) => {
                            if (previewFilter === 'valid') return r.isValid;
                            if (previewFilter === 'errors') return !r.isValid;
                            return true;
                          })
                          .slice(0, 100)
                          .map((row) => (
                            <tr
                              key={row.rowNum}
                              className={`transition-colors ${!row.isValid ? 'bg-red-50/40' : 'hover:bg-slate-50'}`}
                            >
                              <td className="py-2 px-3 text-slate-400 font-mono text-[11px]">#{row.rowNum}</td>
                              <td className="py-2 px-3 font-mono font-medium text-slate-800">
                                {row.admissionNo || <span className="text-slate-400 italic">Auto</span>}
                              </td>
                              <td className="py-2 px-3 font-medium text-slate-900">{row.name}</td>
                              <td className="py-2 px-3 text-slate-700">{row.className}</td>
                              <td className="py-2 px-3 text-slate-600">{row.section}</td>
                              <td className="py-2 px-3 text-slate-600">{row.rollNo || '-'}</td>
                              <td className="py-2 px-3 text-slate-600">{row.fatherName}</td>
                              <td className="py-2 px-3 font-mono text-[11px] text-slate-600">{row.mobile}</td>
                              <td className="py-2 px-3 text-right font-medium text-slate-700">
                                {formatINR(row.previousDue || 0)}
                              </td>
                              <td className="py-2 px-3">
                                {row.isValid ? (
                                  <div className="flex items-center gap-1.5 text-emerald-700 text-[11px]">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Ready</span>
                                    {row.warnings.length > 0 && (
                                      <span className="text-amber-600 text-[10px]" title={row.warnings.join(', ')}>
                                        ({row.warnings.length} warning)
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1 text-red-600 text-[11px]" title={row.errors.join(', ')}>
                                    <XCircle className="w-3.5 h-3.5 flex-shrink-0" />
                                    <span className="truncate max-w-[150px]">{row.errors[0]}</span>
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>

                  {parsedData.rows.length > 100 && (
                    <p className="text-[11px] text-slate-400 text-center">
                      Showing first 100 of {parsedData.rows.length} rows. All {parsedData.validCount} valid rows will be imported.
                    </p>
                  )}

                  {/* Step 5: Execute Import Button */}
                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="text-xs text-slate-500">
                      Ready to process: <strong className="text-slate-800">{parsedData.validCount}</strong> valid student records.
                    </div>
                    <button
                      type="button"
                      onClick={handleRunBulkImport}
                      disabled={isImporting || parsedData.validCount === 0}
                      className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-semibold shadow transition-colors disabled:opacity-50"
                    >
                      {isImporting ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Importing Students to Database...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Import {parsedData.validCount} Students Now</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Import Completion Card */}
              {importSuccessResult && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 shadow-sm space-y-3">
                  <div className="flex items-center gap-2 text-emerald-800 font-semibold text-sm">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    <span>Import Successfully Finished!</span>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="bg-white p-3 rounded-lg border border-emerald-100">
                      <span className="text-slate-500 block">New Students Added</span>
                      <span className="text-base font-bold text-emerald-700">{importSuccessResult.addedCount}</span>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-emerald-100">
                      <span className="text-slate-500 block">Existing Students Updated</span>
                      <span className="text-base font-bold text-blue-700">{importSuccessResult.updatedCount}</span>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-emerald-100">
                      <span className="text-slate-500 block">Skipped / Duplicates</span>
                      <span className="text-base font-bold text-slate-600">{importSuccessResult.skippedCount}</span>
                    </div>
                  </div>
                  <div className="pt-2 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setTab('directory')}
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold"
                    >
                      View in Student Directory
                    </button>
                    <button
                      type="button"
                      onClick={handleClearImportFile}
                      className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold"
                    >
                      Import Another File
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {importExportMode === 'export' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-5">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Export Student Records to Excel</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Export your complete student roster with comprehensive demographics, admission numbers, roll numbers, opening dues, and custom monthly fees.
                  </p>
                </div>

                {/* Filter Options */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1.5">Class Filter</label>
                    <select
                      value={exportClassFilter}
                      onChange={(e) => setExportClassFilter(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="All">All Classes ({students.length} students)</option>
                      {classNames.map((c) => (
                        <option key={c} value={c}>
                          {c} ({students.filter((s) => s.className === c).length})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1.5">Section Filter</label>
                    <select
                      value={exportSectionFilter}
                      onChange={(e) => setExportSectionFilter(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="All">All Sections</option>
                      <option value="A">Section A</option>
                      <option value="B">Section B</option>
                      <option value="C">Section C</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700 block mb-1.5">File Format</label>
                    <div className="flex items-center gap-2 mt-1">
                      <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="radio"
                          name="exportFormat"
                          value="xlsx"
                          checked={exportFormat === 'xlsx'}
                          onChange={() => setExportFormat('xlsx')}
                          className="text-emerald-600"
                        />
                        <span>Excel (.xlsx)</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer ml-3">
                        <input
                          type="radio"
                          name="exportFormat"
                          value="csv"
                          checked={exportFormat === 'csv'}
                          onChange={() => setExportFormat('csv')}
                          className="text-emerald-600"
                        />
                        <span>CSV (.csv)</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Summary banner */}
                <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-emerald-900">
                      {exportFilteredStudents.length} student record(s) ready to export
                    </p>
                    <p className="text-[11px] text-emerald-700 mt-0.5">
                      Includes 19 columns: Sr No, Admission No, Class, Section, Roll No, Name, DOB, Gender, Father, Mother, Mobile, Address, Opening Due, Custom Fee, Admission Date, PEN No, Aadhaar No, and Previous School.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleExportRoster}
                    disabled={exportFilteredStudents.length === 0}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold shadow transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download {exportFilteredStudents.length} Students (.xlsx)</span>
                  </button>
                </div>

                {/* Export Column Spec Preview */}
                <div className="pt-2">
                  <h4 className="text-xs font-semibold text-slate-700 mb-2">Included Export Columns</h4>
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {[
                      'Sr. No',
                      'Admission No',
                      'Class',
                      'Section',
                      'Roll No',
                      'Student Name',
                      'Date of Birth',
                      'Gender',
                      'Father Name',
                      'Mother Name',
                      'Mobile Number',
                      'Village / Address',
                      'Opening Due (INR)',
                      'Custom Monthly Fee',
                      'Admission Date',
                      'Status',
                      'PEN No',
                      'Aadhaar No',
                      'Previous School',
                    ].map((col) => (
                      <span key={col} className="px-2.5 py-1 bg-slate-100 border border-slate-200 text-slate-600 rounded">
                        {col}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'discontinued' && (
        <div className="space-y-4">
          {/* Header banner */}
          <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-900">
            <div className="flex items-start gap-3">
              <UserX className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-sm text-slate-900">
                  Discontinued / Discounted Students List ({discontinuedStudents.length})
                </div>
                <div className="text-slate-600 mt-0.5">
                  Students removed or deleted from active school registers are safely retained here. They do not generate monthly fee demands or count in daily attendance, but historical fee collections, balance ledgers, and academic results remain fully intact.
                </div>
              </div>
            </div>
            {discontinuedStudents.length > 0 && (
              <span className="font-mono text-xs px-2.5 py-1 rounded bg-amber-100 text-amber-800 font-semibold whitespace-nowrap">
                {discontinuedStudents.length} Discontinued Account{discontinuedStudents.length > 1 ? 's' : ''}
              </span>
            )}
          </div>

          {/* Search & Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search by Name, Adm No, Father, Mobile, Reason, By..."
                  value={discontinuedSearch}
                  onChange={(e) => setDiscontinuedSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <select
                value={discontinuedClassFilter}
                onChange={(e) => setDiscontinuedClassFilter(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-medium"
              >
                <option value="All">All Classes ({classNames.length})</option>
                {classNames.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </div>

            <div className="text-xs text-slate-500 font-mono">
              Showing <strong>{filteredDiscontinued.length}</strong> of <strong>{discontinuedStudents.length}</strong> discontinued students
            </div>
          </div>

          {/* Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-semibold">Sr.</th>
                    <th className="py-2.5 px-3 font-semibold">Adm No</th>
                    <th className="py-2.5 px-3 font-semibold">Student Name</th>
                    <th className="py-2.5 px-3 font-semibold">Class / Sec</th>
                    <th className="py-2.5 px-3 font-semibold">Father Name &amp; Mobile</th>
                    <th className="py-2.5 px-3 font-semibold">Discontinued Date</th>
                    <th className="py-2.5 px-3 font-semibold">Reason / By</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Fee Balance</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDiscontinued.map((s, idx) => {
                    const summary = data.feeSummaries?.find((f) => f.student.id === s.id);
                    const pending = summary?.pendingAmount ?? 0;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-mono text-slate-500">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-800">{s.admissionNo}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <img
                              src={s.photoUrl}
                              alt={s.name}
                              className="w-7 h-7 rounded border border-slate-200 object-cover shrink-0"
                              referrerPolicy="no-referrer"
                            />
                            <div>
                              <div className="font-bold text-slate-900 uppercase">{s.name}</div>
                              <div className="text-[11px] text-slate-500 font-mono">Roll: {s.rollNo}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">
                          {s.className} ({s.section})
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{s.fatherName}</div>
                          <div className="text-[11px] font-mono text-slate-500">{s.mobile}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">
                          {s.discontinuedAt ? formatDateIN(s.discontinuedAt.slice(0, 10)) : 'Earlier'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-slate-900 font-medium">{s.discontinuedReason || 'Deleted by admin'}</div>
                          {s.discontinuedBy && (
                            <div className="text-[10px] text-slate-500">By: {s.discontinuedBy}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-700">
                          {pending > 0 ? formatINR(pending) : '₹0'}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              disabled={restoreActionId === s.id}
                              onClick={() => handleRestoreStudent(s)}
                              title="Restore student to active school register"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors disabled:opacity-50"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{restoreActionId === s.id ? 'Restoring...' : 'Restore'}</span>
                            </button>
                            {onOpenLedger && (
                              <button
                                type="button"
                                onClick={() => onOpenLedger(s.id)}
                                title="View historical fee ledger"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-medium"
                              >
                                <FileText className="w-3 h-3 text-blue-700" />
                                <span>Ledger</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedStudent(s);
                                setPrintMode('admission');
                              }}
                              title="Print student record"
                              className="p-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPermanentPurgeModalStudent(s)}
                              title="Permanently purge student from database"
                              className="p-1 rounded border border-rose-200 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredDiscontinued.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-500">
                        {discontinuedStudents.length === 0
                          ? 'No discontinued students. Any student deleted from the active register will be safely preserved here.'
                          : 'No discontinued students match your current search/class filter.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Move Student to Discontinued / Discounted List */}
      {deleteModalStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-xl shadow-lg border border-slate-200 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-700" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Move to Discontinued / Discounted List
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Safe deletion preserves fee ledgers and examination history.
                </p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <div>
                <span className="text-slate-500">Student Name:</span>{' '}
                <strong className="text-slate-900">{deleteModalStudent.name}</strong>
              </div>
              <div>
                <span className="text-slate-500">Admission No:</span>{' '}
                <strong className="font-mono text-blue-700">{deleteModalStudent.admissionNo}</strong> · Class{' '}
                <strong>{deleteModalStudent.className}</strong> (Roll {deleteModalStudent.rollNo})
              </div>
              <div>
                <span className="text-slate-500">Father&apos;s Name:</span>{' '}
                <strong className="text-slate-900">{deleteModalStudent.fatherName}</strong> ({deleteModalStudent.mobile})
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason for Discontinuation / Deletion *
              </label>
              <select
                value={
                  [
                    'Left school / Discontinued studies',
                    'TC Issued / Transferred to another institution',
                    'Parent / Guardian relocation',
                    'Long unexcused absence / Struck off',
                    'Fee default / Inactive',
                  ].includes(deleteReason)
                    ? deleteReason
                    : 'Other'
                }
                onChange={(e) => {
                  if (e.target.value !== 'Other') {
                    setDeleteReason(e.target.value);
                  } else {
                    setDeleteReason('');
                  }
                }}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white mb-2"
              >
                <option value="Left school / Discontinued studies">Left school / Discontinued studies</option>
                <option value="TC Issued / Transferred to another institution">
                  TC Issued / Transferred to another institution
                </option>
                <option value="Parent / Guardian relocation">Parent / Guardian relocation</option>
                <option value="Long unexcused absence / Struck off">Long unexcused absence / Struck off</option>
                <option value="Fee default / Inactive">Fee default / Inactive</option>
                <option value="Other">Other (Custom Reason)</option>
              </select>

              <input
                type="text"
                placeholder="Specific reason or notes..."
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
              This removes <strong>{deleteModalStudent.name}</strong> from active class lists, daily attendance, and future monthly fee generations. All past receipts and dues will be safely preserved in the <strong>Discontinued Students</strong> tab, where they can be reviewed or restored at any time.
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteModalStudent(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting || !deleteReason.trim()}
                onClick={handleDiscontinueStudent}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeleting ? 'Moving...' : 'Yes, Move to Discontinued List'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Permanent Purge Confirmation */}
      {permanentPurgeModalStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-xl shadow-lg border border-red-300 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-100 border border-red-200 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-700" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-red-900">
                  Permanently Delete Student Record?
                </h3>
                <p className="text-xs text-red-600 mt-0.5">
                  WARNING: This action is irreversible and purges all student history.
                </p>
              </div>
            </div>

            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-900">
              Permanently delete <strong>{permanentPurgeModalStudent.name}</strong> (Adm #{permanentPurgeModalStudent.admissionNo}) and completely erase all associated fee collection receipts, balance ledgers, and exam marks.
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={isPurging}
                onClick={() => setPermanentPurgeModalStudent(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPurging}
                onClick={handlePermanentPurgeStudent}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isPurging ? 'Purging...' : 'Permanently Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
