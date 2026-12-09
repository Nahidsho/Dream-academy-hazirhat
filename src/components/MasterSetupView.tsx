import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Layers, ListChecks, Plus, Repeat, Tags, Trash2 } from 'lucide-react';
import { ACADEMIC_MONTHS } from '../types/erp';
import type {
  AcademicMonth,
  ErpDatabase,
  FeeFrequencyRecord,
  FeeHeadRecord,
  FeeItemRecord,
  StudentFeeSummary,
  SubjectRecord,
} from '../types/erp';
import { apiRequest, formatINR, getClassNames } from '../utils/format';
import { getShortMonthLabel } from '../utils/feeMonths';

export type SetupSubTab = 'classes' | 'subjects' | 'fee-heads' | 'frequencies' | 'fee-items';

interface MasterSetupViewProps {
  data: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] };
  token: string;
  initialTab?: SetupSubTab;
  onStateUpdate: (next: Partial<ErpDatabase> & { feeSummaries?: StudentFeeSummary[] }) => void;
}

export const MasterSetupView: React.FC<MasterSetupViewProps> = ({
  data,
  token,
  initialTab,
  onStateUpdate,
}) => {
  const classNames = useMemo(() => getClassNames(data), [data]);
  const classes = useMemo(
    () => [...(data.Classes || [])].sort((a, b) => a.order - b.order),
    [data.Classes]
  );
  const sections = data.Sections || [];
  const teachers = data.Teachers || [];
  const subjects = data.Subjects || [];
  const students = data.Students || [];
  const feeHeads = data.FeeHeads || [];
  const feeFrequencies = data.FeeFrequencies || [];
  const feeItems = data.FeeItems || [];

  const [tab, setTab] = useState<SetupSubTab>(initialTab || 'classes');
  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // 1) Add Class State
  const [classForm, setClassForm] = useState({
    name: '',
    order: String((data.Classes?.length ?? 0) + 1),
    sections: 'A, B',
    classTeacherId: '',
    monthlyCapacity: '40',
    tuitionFee: '850',
  });
  const [newSectionByClass, setNewSectionByClass] = useState<Record<string, string>>({});

  // 2) Add Subject State
  const [subjectClassFilter, setSubjectClassFilter] = useState<string>('All');
  const [subjectForm, setSubjectForm] = useState({
    className: classNames[0] || '',
    name: '',
    code: '',
    maxMarks: '100',
    passMarks: '35',
  });
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editSubjectDraft, setEditSubjectDraft] = useState<Partial<SubjectRecord>>({});

  // 3) Add Fee Head State
  const [headForm, setHeadForm] = useState({ name: '', code: '', description: '' });

  // 4) Add Frequency State
  const [freqForm, setFreqForm] = useState({
    name: '',
    monthsPerYear: '1',
    description: '',
    applicableMonths: ['April 2026'] as AcademicMonth[],
  });

  // 5) Add Fee Item State
  const [itemClassFilter, setItemClassFilter] = useState<string>('All');
  const [itemHeadFilter, setItemHeadFilter] = useState<string>('All');
  const [itemForm, setItemForm] = useState({
    className: classNames[0] || '',
    feeHeadId: feeHeads.find((h) => h.active)?.id || '',
    frequencyId: feeFrequencies.find((f) => f.active)?.id || '',
    amount: '',
  });
  const [confirmClearHeads, setConfirmClearHeads] = useState(false);
  const [confirmClearItems, setConfirmClearItems] = useState(false);
  const [showClassRatesOverride, setShowClassRatesOverride] = useState(false);

  // Fee Item & Main Ledger Matrix State (matching user's Fee Item screenshot)
  const [matrixSelectedHeadName, setMatrixSelectedHeadName] = useState<string>('Development Fee');
  const [matrixCustomHeadName, setMatrixCustomHeadName] = useState<string>('');
  const [matrixFrequency, setMatrixFrequency] = useState<string>('Annual');
  const [matrixApplicableMonths, setMatrixApplicableMonths] = useState<AcademicMonth[]>(['April 2026']);
  const [matrixSearch, setMatrixSearch] = useState<string>('');
  const [matrixEntriesPerPage, setMatrixEntriesPerPage] = useState<number>(10);
  const [matrixCurrentPage, setMatrixCurrentPage] = useState<number>(1);

  const SHORT_MONTH_NAMES: { short: string; full: AcademicMonth }[] = [
    { short: 'Apr', full: 'April 2026' },
    { short: 'May', full: 'May 2026' },
    { short: 'Jun', full: 'June 2026' },
    { short: 'Jul', full: 'July 2026' },
    { short: 'Aug', full: 'August 2026' },
    { short: 'Sep', full: 'September 2026' },
    { short: 'Oct', full: 'October 2026' },
    { short: 'Nov', full: 'November 2026' },
    { short: 'Dec', full: 'December 2026' },
    { short: 'Jan', full: 'January 2027' },
    { short: 'Feb', full: 'February 2027' },
    { short: 'Mar', full: 'March 2027' },
  ];

  const getMonthsForFrequency = (freqName: string): AcademicMonth[] => {
    switch (freqName) {
      case 'Annual':
      case 'One Time':
        return ['April 2026'];
      case 'Monthly':
        return [...ACADEMIC_MONTHS];
      case 'Quarterly':
        return ['April 2026', 'July 2026', 'October 2026', 'January 2027'];
      case 'Semi-Annual':
      case 'Half-Yearly':
        return ['April 2026', 'October 2026'];
      case 'Bi-Monthly':
        return [
          'April 2026',
          'June 2026',
          'August 2026',
          'October 2026',
          'December 2026',
          'February 2027',
        ];
      default:
        return ['April 2026'];
    }
  };

  const handleFrequencyChange = (freq: string) => {
    setMatrixFrequency(freq);
    if (freq !== 'Custom') {
      setMatrixApplicableMonths(getMonthsForFrequency(freq));
    }
  };

  const handleToggleMatrixMonth = (m: AcademicMonth) => {
    setMatrixApplicableMonths((prev) => {
      const exists = prev.includes(m);
      const next = exists ? prev.filter((item) => item !== m) : [...prev, m];
      return ACADEMIC_MONTHS.filter((month) => next.includes(month));
    });
  };

  const availableFeeHeadOptions = useMemo(() => {
    const list = Array.from(new Set([
      'Development Fee',
      'Admission Fee',
      'Exam Fee',
      'Monthly Fee',
      ...(feeHeads || []).map((h) => h.name),
    ]));
    return list;
  }, [feeHeads]);

  const feeLedgerRows = useMemo(() => {
    const heads = feeHeads || [];
    const items = feeItems || [];
    const freqs = feeFrequencies || [];

    const defaultScreenshotItems = ['Admission Fee', 'Exam Fee', 'Monthly Fee', 'Development Fee'];
    const rowMap = new Map<string, { id: string; name: string; code: string; freqName: string; applicableMonths: AcademicMonth[] }>();

    heads.forEach((h) => {
      const item = items.find((fi) => fi.feeHeadId === h.id);
      const freq = item
        ? freqs.find((f) => f.id === item.frequencyId)
        : freqs.find(
            (f) =>
              f.name.toLowerCase() === h.name.toLowerCase() ||
              (h.name.toLowerCase().includes('annual') && f.name === 'Annual') ||
              (h.name.toLowerCase().includes('monthly') && f.name === 'Monthly') ||
              (h.name.toLowerCase().includes('exam') && f.name === 'Quarterly')
          );

      let applicable = freq?.applicableMonths || [];
      if (applicable.length === 0) {
        if (h.name.toLowerCase().includes('monthly')) applicable = [...ACADEMIC_MONTHS];
        else if (h.name.toLowerCase().includes('exam'))
          applicable = ['April 2026', 'July 2026', 'October 2026', 'January 2027'];
        else applicable = ['April 2026'];
      }
      const freqName = freq?.name || (applicable.length === 12 ? 'Monthly' : applicable.length === 4 ? 'Quarterly' : 'Annual');

      rowMap.set(h.name.toLowerCase(), {
        id: h.id,
        name: h.name,
        code: h.code,
        freqName,
        applicableMonths: applicable,
      });
    });

    defaultScreenshotItems.forEach((name) => {
      if (!rowMap.has(name.toLowerCase())) {
        let app: AcademicMonth[] = ['April 2026'];
        let fn = 'Annual';
        if (name === 'Exam Fee') {
          app = ['April 2026', 'July 2026', 'October 2026', 'January 2027'];
          fn = 'Quarterly';
        } else if (name === 'Monthly Fee') {
          app = [...ACADEMIC_MONTHS];
          fn = 'Monthly';
        }
        rowMap.set(name.toLowerCase(), {
          id: `FH-${name.slice(0, 3).toUpperCase()}`,
          name,
          code: name.slice(0, 3).toUpperCase(),
          freqName: fn,
          applicableMonths: app,
        });
      }
    });

    return Array.from(rowMap.values());
  }, [feeHeads, feeItems, feeFrequencies]);

  const filteredLedgerRows = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    if (!q) return feeLedgerRows;
    return feeLedgerRows.filter((r) => r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q));
  }, [feeLedgerRows, matrixSearch]);

  const totalLedgerPages = Math.max(1, Math.ceil(filteredLedgerRows.length / matrixEntriesPerPage));
  const paginatedLedgerRows = useMemo(() => {
    const start = (matrixCurrentPage - 1) * matrixEntriesPerPage;
    return filteredLedgerRows.slice(start, start + matrixEntriesPerPage);
  }, [filteredLedgerRows, matrixCurrentPage, matrixEntriesPerPage]);

  const handleSaveMatrixItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveName = (
      matrixSelectedHeadName === '__NEW__' ? matrixCustomHeadName : matrixSelectedHeadName
    ).trim();

    if (!effectiveName) {
      setErr('Please select or enter a Fee Item Name.');
      return;
    }

    setBusy(true);
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/fee-ledger-matrix/save',
        {
          method: 'POST',
          body: JSON.stringify({
            feeItemName: effectiveName,
            frequencyName: matrixFrequency,
            applicableMonths: matrixApplicableMonths,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Saved "${effectiveName}" with ${matrixFrequency} frequency (${matrixApplicableMonths.length} billing month(s)).`);
      if (matrixSelectedHeadName === '__NEW__') {
        setMatrixSelectedHeadName(effectiveName);
        setMatrixCustomHeadName('');
      }
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to save fee item.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRowMonthDirectly = async (headId: string, month: AcademicMonth, enabled: boolean) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/fee-ledger-matrix/toggle-month',
        {
          method: 'POST',
          body: JSON.stringify({
            feeHeadId: headId,
            month,
            enabled,
          }),
        },
        token
      );
      onStateUpdate(res.state);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to toggle month.');
    }
  };

  const handleLoadRowToForm = (row: { name: string; freqName: string; applicableMonths: AcademicMonth[] }) => {
    setMatrixSelectedHeadName(row.name);
    setMatrixFrequency(row.freqName);
    setMatrixApplicableMonths(row.applicableMonths);
    setMsg(`Loaded "${row.name}" into Fee Item configuration form.`);
  };

  useEffect(() => {
    setSubjectForm((prev) =>
      classNames.length > 0 && !classNames.includes(prev.className)
        ? { ...prev, className: classNames[0] }
        : prev
    );
    setItemForm((prev) =>
      classNames.length > 0 && !classNames.includes(prev.className)
        ? { ...prev, className: classNames[0] }
        : prev
    );
  }, [classNames]);

  useEffect(() => {
    const activeHeads = feeHeads.filter((h) => h.active);
    const activeFreqs = feeFrequencies.filter((f) => f.active);
    setItemForm((prev) => {
      const nextHead = activeHeads.some((h) => h.id === prev.feeHeadId)
        ? prev.feeHeadId
        : activeHeads[0]?.id || '';
      const nextFreq = activeFreqs.some((f) => f.id === prev.frequencyId)
        ? prev.frequencyId
        : activeFreqs[0]?.id || '';
      if (nextHead === prev.feeHeadId && nextFreq === prev.frequencyId) return prev;
      return { ...prev, feeHeadId: nextHead, frequencyId: nextFreq };
    });
  }, [feeHeads, feeFrequencies]);

  const clearBanner = () => {
    setMsg('');
    setErr('');
  };

  // --- Handlers: Classes & Sections ---
  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    clearBanner();
    try {
      const secArr = classForm.sections
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/classes',
        {
          method: 'POST',
          body: JSON.stringify({
            name: classForm.name,
            order: Number(classForm.order) || undefined,
            classTeacherId: classForm.classTeacherId,
            monthlyCapacity: Number(classForm.monthlyCapacity) || 40,
            sections: secArr,
            tuitionFee: Number(classForm.tuitionFee || 0),
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Class "${classForm.name}" added with sections and default fee structure.`);
      setClassForm({
        name: '',
        order: String((res.state.Classes?.length || classes.length) + 1),
        sections: 'A, B',
        classTeacherId: '',
        monthlyCapacity: '40',
        tuitionFee: '850',
      });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to add class.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateClassTeacher = async (classId: string, teacherId: string) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/classes/${classId}`,
        { method: 'PUT', body: JSON.stringify({ classTeacherId: teacherId }) },
        token
      );
      onStateUpdate(res.state);
      setMsg('Assigned class teacher updated.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Update failed.');
    }
  };

  const handleDeleteClass = async (classId: string, clsName: string) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/classes/${classId}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Removed class "${clsName}".`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to delete class.');
    }
  };

  const handleAddSection = async (clsName: string) => {
    const secName = (newSectionByClass[clsName] || '').trim().toUpperCase();
    if (!secName) return;
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/sections',
        { method: 'POST', body: JSON.stringify({ className: clsName, name: secName }) },
        token
      );
      onStateUpdate(res.state);
      setNewSectionByClass((prev) => ({ ...prev, [clsName]: '' }));
      setMsg(`Added section ${secName} to ${clsName}.`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to add section.');
    }
  };

  const handleDeleteSection = async (secId: string) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/sections/${secId}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to delete section.');
    }
  };

  // --- Handlers: Subjects ---
  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/subjects',
        {
          method: 'POST',
          body: JSON.stringify({
            className: subjectForm.className,
            name: subjectForm.name,
            code: subjectForm.code,
            maxMarks: Number(subjectForm.maxMarks) || 100,
            passMarks: Number(subjectForm.passMarks) || 35,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Subject "${subjectForm.name}" added to ${subjectForm.className}.`);
      setSubjectForm((prev) => ({ ...prev, name: '', code: '' }));
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to add subject.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSubjectEdit = async (subId: string) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/subjects/${subId}`,
        { method: 'PUT', body: JSON.stringify(editSubjectDraft) },
        token
      );
      onStateUpdate(res.state);
      setEditingSubjectId(null);
      setMsg('Subject updated.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to update subject.');
    }
  };

  const handleDeleteSubject = async (subId: string) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/subjects/${subId}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
      setMsg('Subject deleted.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to delete subject.');
    }
  };

  // --- Handlers: Fee Heads ---
  const handleAddFeeHead = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/fee-heads',
        { method: 'POST', body: JSON.stringify(headForm) },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Fee head "${headForm.name}" added.`);
      setHeadForm({ name: '', code: '', description: '' });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to add fee head.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFeeHead = async (h: FeeHeadRecord) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/fee-heads/${h.id}`,
        { method: 'PUT', body: JSON.stringify({ active: !h.active }) },
        token
      );
      onStateUpdate(res.state);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to update fee head.');
    }
  };

  const handleDeleteFeeHead = async (headId: string) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/fee-heads/${headId}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
      setMsg('Fee head deleted.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to delete fee head.');
    }
  };

  const handleClearAllFeeHeads = async () => {
    setBusy(true);
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/fee-heads/clear-all',
        { method: 'POST' },
        token
      );
      onStateUpdate(res.state);
      setConfirmClearHeads(false);
      setMsg('All fee heads and fee items have been deleted.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to delete fee heads and items.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearAllFeeItems = async () => {
    setBusy(true);
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/fee-items/clear-all',
        { method: 'POST' },
        token
      );
      onStateUpdate(res.state);
      setConfirmClearItems(false);
      setMsg('All fee items have been deleted.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to delete fee items.');
    } finally {
      setBusy(false);
    }
  };

  // --- Handlers: Frequencies ---
  const toggleFreqMonth = (month: AcademicMonth) => {
    setFreqForm((prev) => {
      const exists = prev.applicableMonths.includes(month);
      const next = exists
        ? prev.applicableMonths.filter((m) => m !== month)
        : [...prev.applicableMonths, month];
      const ordered = ACADEMIC_MONTHS.filter((m) => next.includes(m));
      return {
        ...prev,
        applicableMonths: ordered,
        monthsPerYear: String(Math.max(1, ordered.length)),
      };
    });
  };

  const handleAddFrequency = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/fee-frequencies',
        {
          method: 'POST',
          body: JSON.stringify({
            name: freqForm.name,
            monthsPerYear: Number(freqForm.monthsPerYear) || 1,
            applicableMonths: freqForm.applicableMonths,
            description: freqForm.description,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Frequency "${freqForm.name}" created.`);
      setFreqForm({
        name: '',
        monthsPerYear: '1',
        description: '',
        applicableMonths: ['April 2026'],
      });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to create frequency.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFrequency = async (f: FeeFrequencyRecord) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/fee-frequencies/${f.id}`,
        { method: 'PUT', body: JSON.stringify({ active: !f.active }) },
        token
      );
      onStateUpdate(res.state);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to update frequency.');
    }
  };

  const handleDeleteFrequency = async (freqId: string) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/fee-frequencies/${freqId}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
      setMsg('Frequency deleted.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to delete frequency.');
    }
  };

  // --- Handlers: Fee Items ---
  const handleAddFeeItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/fee-items',
        {
          method: 'POST',
          body: JSON.stringify({
            className: itemForm.className,
            feeHeadId: itemForm.feeHeadId,
            frequencyId: itemForm.frequencyId,
            amount: Number(itemForm.amount),
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setMsg('Fee item saved.');
      setItemForm((prev) => ({ ...prev, amount: '' }));
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to save fee item.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateFeeItemAmount = async (item: FeeItemRecord, amount: number) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/fee-items/${item.id}`,
        { method: 'PUT', body: JSON.stringify({ amount }) },
        token
      );
      onStateUpdate(res.state);
      setMsg(`Updated ${item.feeHeadName} (${item.className}) to ${formatINR(amount)}.`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to update fee item.');
    }
  };

  const handleToggleFeeItem = async (item: FeeItemRecord) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/fee-items/${item.id}`,
        { method: 'PUT', body: JSON.stringify({ active: !item.active }) },
        token
      );
      onStateUpdate(res.state);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to toggle fee item.');
    }
  };

  const handleDeleteFeeItem = async (itemId: string) => {
    clearBanner();
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        `/api/fee-items/${itemId}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
      setMsg('Fee item removed.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to delete fee item.');
    }
  };

  const filteredSubjects = useMemo(() => {
    if (subjectClassFilter === 'All') return subjects;
    return subjects.filter((s) => s.className === subjectClassFilter);
  }, [subjects, subjectClassFilter]);

  const filteredFeeItems = useMemo(() => {
    return feeItems.filter((fi) => {
      if (itemClassFilter !== 'All' && fi.className !== itemClassFilter) return false;
      if (itemHeadFilter !== 'All' && fi.feeHeadId !== itemHeadFilter) return false;
      return true;
    });
  }, [feeItems, itemClassFilter, itemHeadFilter]);

  return (
    <div className="space-y-5">
      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => { setTab('classes'); clearBanner(); }}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'classes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Classes ({classes.length})</span>
          </button>
          <button
            type="button"
            onClick={() => { setTab('subjects'); clearBanner(); }}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'subjects' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Subjects ({subjects.length})</span>
          </button>
          <button
            type="button"
            onClick={() => { setTab('fee-heads'); clearBanner(); }}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'fee-heads' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Tags className="w-3.5 h-3.5" />
            <span>Fee Heads ({feeHeads.length})</span>
          </button>
          <button
            type="button"
            onClick={() => { setTab('frequencies'); clearBanner(); }}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'frequencies' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            <span>Frequency ({feeFrequencies.length})</span>
          </button>
          <button
            type="button"
            onClick={() => { setTab('fee-items'); clearBanner(); }}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md whitespace-nowrap ${
              tab === 'fee-items' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Fee Item &amp; Main Ledger ({feeLedgerRows.length})</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {err}
        </div>
      )}

      {/* TAB 1: CLASSES & SECTIONS */}
      {tab === 'classes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleAddClass}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4 h-fit"
          >
            <h3 className="font-display text-sm font-bold text-slate-900">Add New Class</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Playgroup or Class IX"
                value={classForm.name}
                onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Display Order</label>
                <input
                  type="number"
                  min={1}
                  value={classForm.order}
                  onChange={(e) => setClassForm({ ...classForm, order: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Seat Capacity</label>
                <input
                  type="number"
                  min={1}
                  value={classForm.monthlyCapacity}
                  onChange={(e) => setClassForm({ ...classForm, monthlyCapacity: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sections (comma-separated)</label>
              <input
                type="text"
                placeholder="A, B"
                value={classForm.sections}
                onChange={(e) => setClassForm({ ...classForm, sections: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Teacher</label>
              <select
                value={classForm.classTeacherId}
                onChange={(e) => setClassForm({ ...classForm, classTeacherId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Assign later</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.staffCode})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Class</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Configured Classes & Sections ({classes.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">#</th>
                    <th className="py-2.5 px-4">Class</th>
                    <th className="py-2.5 px-4">Sections</th>
                    <th className="py-2.5 px-4">Class Teacher</th>
                    <th className="py-2.5 px-4 text-right">Students</th>
                    <th className="py-2.5 px-4 text-right">Delete</th>
                  </tr>
                </thead>
                <tbody>
                  {classes.map((cls) => {
                    const clsSections = sections.filter((s) => s.className === cls.name);
                    const enrolled = students.filter(
                      (s) => s.className === cls.name && s.status === 'Active'
                    ).length;
                    return (
                      <tr key={cls.id} className="border-b border-slate-100">
                        <td className="py-2.5 px-4 font-mono text-slate-500">{cls.order}</td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{cls.name}</td>
                        <td className="py-2.5 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {clsSections.map((sec) => (
                              <span
                                key={sec.id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 border border-slate-200 rounded bg-slate-50 font-mono text-[11px]"
                              >
                                <span>{sec.name}</span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSection(sec.id)}
                                  className="text-slate-400 hover:text-red-600"
                                  title="Remove section"
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="text"
                                placeholder="+"
                                maxLength={3}
                                value={newSectionByClass[cls.name] || ''}
                                onChange={(e) =>
                                  setNewSectionByClass((p) => ({ ...p, [cls.name]: e.target.value }))
                                }
                                className="w-10 px-1.5 py-0.5 text-[11px] border border-slate-300 rounded font-mono uppercase"
                              />
                              <button
                                type="button"
                                onClick={() => handleAddSection(cls.name)}
                                className="text-[11px] font-semibold text-blue-700 hover:underline"
                              >
                                Add
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-4">
                          <select
                            value={cls.classTeacherId || ''}
                            onChange={(e) => handleUpdateClassTeacher(cls.id, e.target.value)}
                            className="px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                          >
                            <option value="">Unassigned</option>
                            {teachers.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {enrolled} / {cls.monthlyCapacity}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteClass(cls.id, cls.name)}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                            title="Delete class (only if no active students)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SUBJECTS */}
      {tab === 'subjects' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleAddSubject}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4 h-fit"
          >
            <h3 className="font-display text-sm font-bold text-slate-900">Add Subject</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
              <select
                value={subjectForm.className}
                onChange={(e) => setSubjectForm({ ...subjectForm, className: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {classNames.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Computer Science"
                  value={subjectForm.name}
                  onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Code</label>
                <input
                  type="text"
                  placeholder="CSC"
                  maxLength={6}
                  value={subjectForm.code}
                  onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono uppercase"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Max Marks</label>
                <input
                  type="number"
                  min={1}
                  value={subjectForm.maxMarks}
                  onChange={(e) => setSubjectForm({ ...subjectForm, maxMarks: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Pass Marks</label>
                <input
                  type="number"
                  min={0}
                  value={subjectForm.passMarks}
                  onChange={(e) => setSubjectForm({ ...subjectForm, passMarks: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Subject</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Subject Curriculum ({filteredSubjects.length})
              </h3>
              <select
                value={subjectClassFilter}
                onChange={(e) => setSubjectClassFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="All">All Classes</option>
                {classNames.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">Class</th>
                    <th className="py-2.5 px-4">Code</th>
                    <th className="py-2.5 px-4">Subject Name</th>
                    <th className="py-2.5 px-4 text-right">Max Marks</th>
                    <th className="py-2.5 px-4 text-right">Pass Marks</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSubjects.map((sub) => {
                    const isEdit = editingSubjectId === sub.id;
                    return (
                      <tr key={sub.id} className="border-b border-slate-100">
                        <td className="py-2 px-4 font-medium text-slate-900">{sub.className}</td>
                        <td className="py-2 px-4 font-mono text-slate-600">
                          {isEdit ? (
                            <input
                              type="text"
                              value={editSubjectDraft.code ?? sub.code}
                              onChange={(e) =>
                                setEditSubjectDraft({ ...editSubjectDraft, code: e.target.value })
                              }
                              className="w-16 px-2 py-1 border border-slate-300 rounded font-mono text-xs uppercase"
                            />
                          ) : (
                            sub.code
                          )}
                        </td>
                        <td className="py-2 px-4 font-semibold text-slate-900">
                          {isEdit ? (
                            <input
                              type="text"
                              value={editSubjectDraft.name ?? sub.name}
                              onChange={(e) =>
                                setEditSubjectDraft({ ...editSubjectDraft, name: e.target.value })
                              }
                              className="w-40 px-2 py-1 border border-slate-300 rounded text-xs"
                            />
                          ) : (
                            sub.name
                          )}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums">
                          {isEdit ? (
                            <input
                              type="number"
                              value={editSubjectDraft.maxMarks ?? sub.maxMarks}
                              onChange={(e) =>
                                setEditSubjectDraft({
                                  ...editSubjectDraft,
                                  maxMarks: Number(e.target.value),
                                })
                              }
                              className="w-16 text-right px-2 py-1 border border-slate-300 rounded font-mono text-xs"
                            />
                          ) : (
                            sub.maxMarks
                          )}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums">
                          {isEdit ? (
                            <input
                              type="number"
                              value={editSubjectDraft.passMarks ?? sub.passMarks}
                              onChange={(e) =>
                                setEditSubjectDraft({
                                  ...editSubjectDraft,
                                  passMarks: Number(e.target.value),
                                })
                              }
                              className="w-16 text-right px-2 py-1 border border-slate-300 rounded font-mono text-xs"
                            />
                          ) : (
                            sub.passMarks
                          )}
                        </td>
                        <td className="py-2 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {isEdit ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleSaveSubjectEdit(sub.id)}
                                  className="text-emerald-700 font-semibold hover:underline"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingSubjectId(null)}
                                  className="text-slate-500 hover:underline"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSubjectId(sub.id);
                                  setEditSubjectDraft(sub);
                                }}
                                className="text-blue-700 font-medium hover:underline"
                              >
                                Edit
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteSubject(sub.id)}
                              className="p-1 text-slate-400 hover:text-red-600"
                              title="Delete subject"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: FEE HEADS */}
      {tab === 'fee-heads' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleAddFeeHead}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4 h-fit"
          >
            <h3 className="font-display text-sm font-bold text-slate-900">Add Fee Head</h3>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Fee Head Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sports & Activity Fee"
                  value={headForm.name}
                  onChange={(e) => setHeadForm({ ...headForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Code</label>
                <input
                  type="text"
                  placeholder="SPT"
                  maxLength={6}
                  value={headForm.code}
                  onChange={(e) => setHeadForm({ ...headForm, code: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono uppercase"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                placeholder="Billing description..."
                value={headForm.description}
                onChange={(e) => setHeadForm({ ...headForm, description: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Fee Head</span>
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-sm font-bold text-slate-900">
                School Fee Heads ({feeHeads.length})
              </h3>
              {(feeHeads.length > 0 || feeItems.length > 0) && (
                !confirmClearHeads ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmClearHeads(true)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-300 bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete All Heads &amp; Items</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleClearAllFeeHeads}
                      className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                    >
                      Confirm Delete All
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmClearHeads(false)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-600 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                )
              )}
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Fee Head Name</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {feeHeads.map((h) => (
                  <tr key={h.id} className="border-b border-slate-100">
                    <td className="py-2.5 px-4 font-mono text-slate-600">{h.code}</td>
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{h.name}</td>
                    <td className="py-2.5 px-4 text-slate-600">{h.description || '—'}</td>
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => handleToggleFeeHead(h)}
                        className={`text-xs font-semibold hover:underline ${
                          h.active ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {h.active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteFeeHead(h.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                        title="Delete fee head"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {feeHeads.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No fee heads configured yet. Add a fee head using the form on the left.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: FREQUENCIES */}
      {tab === 'frequencies' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleAddFrequency}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4 h-fit"
          >
            <h3 className="font-display text-sm font-bold text-slate-900">Add Billing Frequency</h3>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Frequency Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Bi-Monthly or Term-Wise"
                  value={freqForm.name}
                  onChange={(e) => setFreqForm({ ...freqForm, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Cycles / Yr</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={freqForm.monthsPerYear}
                  onChange={(e) => setFreqForm({ ...freqForm, monthsPerYear: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                placeholder="When this frequency bills students..."
                value={freqForm.description}
                onChange={(e) => setFreqForm({ ...freqForm, description: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Tick Applicable Months (Apr 2026 – Mar 2027)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ACADEMIC_MONTHS.map((m) => {
                  const checked = freqForm.applicableMonths.includes(m);
                  return (
                    <label
                      key={m}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                        checked
                          ? 'bg-blue-700 border-blue-700 text-white'
                          : 'bg-white border-slate-300 text-slate-700 hover:border-blue-500'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFreqMonth(m)}
                        className="w-3 h-3 rounded cursor-pointer"
                      />
                      <span>{getShortMonthLabel(m)}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Frequency</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Billing Frequencies ({feeFrequencies.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-4">Frequency</th>
                    <th className="py-2.5 px-4 text-right">Cycles/Yr</th>
                    <th className="py-2.5 px-4">Applicable Months</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Delete</th>
                  </tr>
                </thead>
                <tbody>
                  {feeFrequencies.map((f) => (
                    <tr key={f.id} className="border-b border-slate-100">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900">{f.name}</div>
                        <div className="text-[11px] text-slate-500">{f.description}</div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{f.monthsPerYear}</td>
                      <td className="py-2.5 px-4 text-[11px] text-slate-700">
                        {f.applicableMonths.length === 12
                          ? 'All 12 Months'
                          : f.applicableMonths.length === 0
                          ? 'Admission / Manual'
                          : f.applicableMonths.map(getShortMonthLabel).join(', ')}
                      </td>
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => handleToggleFrequency(f)}
                          className={`text-xs font-semibold hover:underline ${
                            f.active ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {f.active ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteFrequency(f.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600"
                          title="Delete frequency"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: FEE ITEM & FEE MAIN LEDGER MATRIX (Screenshot Design) */}
      {tab === 'fee-items' && (
        <div className="space-y-6">
          {/* Card 1: Fee Item (Configuration Card) */}
          <div className="bg-white border border-slate-200 rounded shadow-xs overflow-hidden">
            <div className="h-1 bg-sky-600 w-full" />
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-800">Fee Item</h3>
            </div>

            <form onSubmit={handleSaveMatrixItem} className="p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Fee Item Name
                  </label>
                  <div className="space-y-1.5">
                    <select
                      value={matrixSelectedHeadName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMatrixSelectedHeadName(val);
                        if (val !== '__NEW__') {
                          const found = feeLedgerRows.find((r) => r.name.toLowerCase() === val.toLowerCase());
                          if (found) {
                            setMatrixApplicableMonths(found.applicableMonths);
                            setMatrixFrequency(found.freqName);
                          }
                        }
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-500"
                    >
                      {availableFeeHeadOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                      <option value="__NEW__">+ Add Custom Fee Item...</option>
                    </select>

                    {matrixSelectedHeadName === '__NEW__' && (
                      <input
                        type="text"
                        required
                        placeholder="Type new fee item name (e.g. Transport Fee)"
                        value={matrixCustomHeadName}
                        onChange={(e) => setMatrixCustomHeadName(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-sky-400 rounded bg-sky-50/40 text-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-500"
                      />
                    )}
                  </div>
                </div>

                <div className="md:col-span-5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Payment Frequency
                  </label>
                  <select
                    value={matrixFrequency}
                    onChange={(e) => handleFrequencyChange(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-sky-500"
                  >
                    <option value="Annual">Annual</option>
                    <option value="Monthly">Monthly</option>
                    <option value="Quarterly">Quarterly</option>
                    <option value="Semi-Annual">Semi-Annual</option>
                    <option value="One Time">One Time</option>
                    <option value="Bi-Monthly">Bi-Monthly</option>
                    <option value="Custom">Custom</option>
                  </select>
                </div>

                <div className="md:col-span-2 flex justify-start md:justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-6 py-2 bg-[#337ab7] hover:bg-[#286090] text-white text-xs font-semibold rounded shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {busy ? 'Saving...' : 'Save'}
                  </button>
                </div>
              </div>

              {/* 12-Month Checkboxes (3 rows x 4 columns) */}
              <div className="pt-2 border-t border-slate-100">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-2.5 gap-x-6">
                  {SHORT_MONTH_NAMES.map((m) => {
                    const isChecked = matrixApplicableMonths.includes(m.full);
                    return (
                      <label
                        key={m.short}
                        className="inline-flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleMatrixMonth(m.full)}
                          className="w-4 h-4 rounded text-blue-600 accent-blue-600 cursor-pointer"
                        />
                        <span>{m.short}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </form>
          </div>

          {/* Card 2: Fee Main Ledger Item List (Matrix Table Card) */}
          <div className="bg-white border border-slate-200 rounded shadow-xs overflow-hidden">
            <div className="h-1 bg-sky-600 w-full" />
            <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-800">Fee Main Ledger Item List</h3>
            </div>

            <div className="p-5 space-y-4">
              {/* Top Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                <div className="flex items-center gap-1.5">
                  <span>Show</span>
                  <select
                    value={matrixEntriesPerPage}
                    onChange={(e) => {
                      setMatrixEntriesPerPage(Number(e.target.value));
                      setMatrixCurrentPage(1);
                    }}
                    className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                  <span>entries</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <label htmlFor="matrix-search-input" className="font-medium">Search:</label>
                  <input
                    id="matrix-search-input"
                    type="text"
                    value={matrixSearch}
                    onChange={(e) => {
                      setMatrixSearch(e.target.value);
                      setMatrixCurrentPage(1);
                    }}
                    placeholder=""
                    className="px-2.5 py-1 border border-slate-300 rounded text-xs bg-white focus:outline-none focus:ring-1 focus:ring-sky-500 w-44"
                  />
                </div>
              </div>

              {/* Matrix Data Table */}
              <div className="overflow-x-auto border border-slate-200 rounded">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3 border-r border-slate-200 min-w-[140px]">Fee Item</th>
                      {SHORT_MONTH_NAMES.map((m) => (
                        <th key={m.short} className="py-2.5 px-2 text-center border-r border-slate-200 min-w-[42px]">
                          {m.short}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedLedgerRows.map((row) => (
                      <tr key={row.id} className="border-b border-slate-100 hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-3 border-r border-slate-100">
                          <button
                            type="button"
                            onClick={() => handleLoadRowToForm(row)}
                            className="inline-block px-2.5 py-1 rounded text-xs font-semibold text-white bg-[#d9534f] hover:bg-[#c9302c] shadow-2xs transition-colors cursor-pointer text-left"
                            title="Click to edit in form above"
                          >
                            {row.name}
                          </button>
                        </td>
                        {SHORT_MONTH_NAMES.map((m) => {
                          const isChecked = row.applicableMonths.includes(m.full);
                          return (
                            <td key={m.short} className="py-2.5 px-2 text-center border-r border-slate-100">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleRowMonthDirectly(row.id, m.full, !isChecked)}
                                className={`w-4 h-4 rounded text-blue-600 accent-blue-600 cursor-pointer ${
                                  isChecked ? 'opacity-100' : 'opacity-35 hover:opacity-100'
                                }`}
                                title={`${row.name} — ${m.short}: ${isChecked ? 'Checked (Click to uncheck)' : 'Unchecked (Click to check)'}`}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                    {paginatedLedgerRows.length === 0 && (
                      <tr>
                        <td colSpan={13} className="py-8 text-center text-slate-500">
                          No fee items found. Add a fee item in the form above.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50/80 border-t border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3 border-r border-slate-200">Fee Item</th>
                      {SHORT_MONTH_NAMES.map((m) => (
                        <th key={m.short} className="py-2.5 px-2 text-center border-r border-slate-200">
                          {m.short}
                        </th>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Pagination Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 pt-1">
                <div>
                  Showing {filteredLedgerRows.length === 0 ? 0 : (matrixCurrentPage - 1) * matrixEntriesPerPage + 1} to{' '}
                  {Math.min(matrixCurrentPage * matrixEntriesPerPage, filteredLedgerRows.length)} of{' '}
                  {filteredLedgerRows.length} entries
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={matrixCurrentPage <= 1}
                    onClick={() => setMatrixCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 border border-slate-300 rounded bg-white hover:bg-slate-50 disabled:opacity-50 cursor-pointer text-xs"
                  >
                    Previous
                  </button>
                  {Array.from({ length: totalLedgerPages }, (_, i) => i + 1).map((pg) => (
                    <button
                      key={pg}
                      type="button"
                      onClick={() => setMatrixCurrentPage(pg)}
                      className={`px-2.5 py-1 border rounded text-xs cursor-pointer ${
                        pg === matrixCurrentPage
                          ? 'bg-[#337ab7] text-white border-[#337ab7] font-bold'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {pg}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={matrixCurrentPage >= totalLedgerPages}
                    onClick={() => setMatrixCurrentPage((p) => Math.min(totalLedgerPages, p + 1))}
                    className="px-2.5 py-1 border border-slate-300 rounded bg-white hover:bg-slate-50 disabled:opacity-50 cursor-pointer text-xs"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Optional Class-Wise Rate Breakdown Toggle */}
          <div className="border border-slate-200 rounded-lg bg-slate-50 p-4">
            <button
              type="button"
              onClick={() => setShowClassRatesOverride((prev) => !prev)}
              className="flex items-center justify-between w-full text-xs font-semibold text-slate-700 hover:text-blue-700"
            >
              <span>Class-Wise Fee Rate Breakdown &amp; Custom Amounts ({filteredFeeItems.length} items configured)</span>
              <span>{showClassRatesOverride ? '▲ Hide Breakdown' : '▼ View / Edit Class-Wise Amounts'}</span>
            </button>

            {showClassRatesOverride && (
              <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-5">
                <form
                  onSubmit={handleAddFeeItem}
                  className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-3"
                >
                  <h4 className="font-bold text-xs text-slate-800">Add Class-Specific Rate</h4>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">Class *</label>
                    <select
                      value={itemForm.className}
                      onChange={(e) => setItemForm({ ...itemForm, className: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white"
                    >
                      <option value="All">All Classes</option>
                      {classNames.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">Fee Item / Head *</label>
                    <select
                      required
                      value={itemForm.feeHeadId}
                      onChange={(e) => setItemForm({ ...itemForm, feeHeadId: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white"
                    >
                      {feeHeads.map((h) => (
                        <option key={h.id} value={h.id}>{h.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">Fee Amount (₹) *</label>
                    <input
                      type="number"
                      required
                      min={0}
                      placeholder="e.g. 500"
                      value={itemForm.amount}
                      onChange={(e) => setItemForm({ ...itemForm, amount: e.target.value })}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded"
                  >
                    Assign Class Fee
                  </button>
                </form>

                <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="p-3 border-b border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Configured Rates</span>
                    <select
                      value={itemClassFilter}
                      onChange={(e) => setItemClassFilter(e.target.value)}
                      className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                    >
                      <option value="All">All Classes</option>
                      {classNames.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-3">Class</th>
                        <th className="py-2 px-3">Fee Item</th>
                        <th className="py-2 px-3">Frequency</th>
                        <th className="py-2 px-3 text-right">Amount (₹)</th>
                        <th className="py-2 px-3 text-right">Delete</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredFeeItems.map((fi) => (
                        <tr key={fi.id} className="border-b border-slate-100">
                          <td className="py-2 px-3 font-semibold text-slate-900">{fi.className}</td>
                          <td className="py-2 px-3 font-medium text-slate-800">{fi.feeHeadName}</td>
                          <td className="py-2 px-3 text-slate-600">{fi.frequencyName}</td>
                          <td className="py-2 px-3 text-right font-mono">{formatINR(fi.amount)}</td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteFeeItem(fi.id)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
      )}
    </div>
  );
};
