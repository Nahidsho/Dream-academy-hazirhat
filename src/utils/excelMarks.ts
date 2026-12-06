import * as XLSX from 'xlsx';
import type { MarkRecord, StudentRecord, SubjectRecord } from '../types/erp';

export interface SimpleSheetStudent {
  id: string;
  admissionNo: string;
  rollNo: number;
  name: string;
  section: string;
}

export interface SimpleSheetSubject {
  id: string;
  name: string;
  maxMarks: number;
  passMarks: number;
}

export interface ParsedExcelMarkEntry {
  studentId: string;
  admissionNo: string;
  rollNo: number;
  studentName: string;
  subjectId: string;
  subjectName: string;
  marksObtained: number | string;
  isAbsent: boolean;
}

export interface ParsedExcelMarksResult {
  entries: ParsedExcelMarkEntry[];
  matchedStudentsCount: number;
  matchedSubjectsCount: number;
  warnings: string[];
}

export function exportMarksExcelWorkbook(params: {
  schoolName: string;
  examName: string;
  className: string;
  sectionLabel?: string;
  teacherName?: string;
  students: Pick<StudentRecord, 'id' | 'admissionNo' | 'rollNo' | 'name' | 'section'>[];
  subjects: Pick<SubjectRecord, 'id' | 'name' | 'maxMarks' | 'passMarks'>[];
  marks: Pick<MarkRecord, 'examId' | 'studentId' | 'subjectId' | 'marksObtained' | 'isAbsent'>[];
  examId: string;
  absentText?: string;
}): void {
  const {
    schoolName,
    examName,
    className,
    sectionLabel = 'All',
    teacherName = '',
    students,
    subjects,
    marks,
    examId,
    absentText = 'AB',
  } = params;

  const sortedStudents = [...students].sort((a, b) => (a.rollNo || 0) - (b.rollNo || 0));

  const headerRow = [
    'Adm No',
    'Roll No',
    'Student Name',
    'Section',
    ...subjects.map((sub) => `${sub.name} (Max ${sub.maxMarks})`),
  ];

  const rows: (string | number)[][] = [headerRow];

  for (const stu of sortedStudents) {
    const subjValues = subjects.map((sub) => {
      const existing = marks.find(
        (m) => m.examId === examId && m.studentId === stu.id && m.subjectId === sub.id
      );
      if (!existing) return '';
      if (existing.isAbsent) return absentText;
      return existing.marksObtained;
    });
    rows.push([stu.admissionNo, stu.rollNo, stu.name, stu.section, ...subjValues]);
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 10 },
    { wch: 10 },
    { wch: 26 },
    { wch: 10 },
    ...subjects.map((sub) => ({ wch: Math.max(18, sub.name.length + 12) })),
  ];

  const metaRows = [
    ['School', schoolName],
    ['Examination', examName],
    ['Class', className],
    ['Section', sectionLabel],
    ['Teacher', teacherName || 'Assigned Teacher'],
    ['Absent Code', absentText],
    ['Instructions', `Enter numeric marks (0 to Max Marks) or ${absentText} for absent. Save and upload back to ERP to auto-update results.`],
    [],
    ['Subject', 'Max Marks', 'Pass Marks'],
    ...subjects.map((s) => [s.name, s.maxMarks, s.passMarks]),
  ];
  const metaWs = XLSX.utils.aoa_to_sheet(metaRows);
  metaWs['!cols'] = [{ wch: 24 }, { wch: 36 }, { wch: 14 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Marks Entry');
  XLSX.utils.book_append_sheet(wb, metaWs, 'Instructions');

  const safeClass = className.replace(/\s+/g, '_');
  const safeExam = examName.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const safeSub = subjects.length === 1 ? `_${subjects[0].name.replace(/[^A-Za-z0-9]+/g, '_')}` : '';
  XLSX.writeFile(wb, `Marks_${safeClass}${safeSub}_${safeExam}.xlsx`);
}

function normalizeSubjectHeader(header: string): string {
  return String(header || '')
    .replace(/\s*\(max\s*\d+\)\s*$/i, '')
    .trim()
    .toLowerCase();
}

export async function parseMarksExcelFile(
  file: File,
  students: SimpleSheetStudent[],
  subjects: SimpleSheetSubject[],
  absentText = 'AB'
): Promise<ParsedExcelMarksResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('The uploaded Excel file contains no sheets.');
  }

  const ws = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<(string | number | undefined)[]>(ws, {
    header: 1,
    defval: '',
  });

  if (rawRows.length < 2) {
    throw new Error('The Excel sheet must have a header row and at least one student row.');
  }

  // Locate header row (handles optional title rows above the table)
  let headerRowIdx = 0;
  for (let i = 0; i < Math.min(5, rawRows.length); i++) {
    const lowerCells = rawRows[i].map((c) => String(c || '').trim().toLowerCase());
    if (
      lowerCells.some((c) => c === 'adm no' || c === 'admission no' || c === 'roll no' || c === 'student name')
    ) {
      headerRowIdx = i;
      break;
    }
  }

  const headers = rawRows[headerRowIdx].map((h) => String(h || '').trim());
  const lowerHeaders = headers.map((h) => h.toLowerCase());

  const admColIdx = lowerHeaders.findIndex((h) => h === 'adm no' || h === 'admission no' || h === 'adm');
  const rollColIdx = lowerHeaders.findIndex((h) => h === 'roll no' || h === 'roll');
  const nameColIdx = lowerHeaders.findIndex((h) => h === 'student name' || h === 'name');

  if (admColIdx === -1 && rollColIdx === -1 && nameColIdx === -1) {
    throw new Error('Could not find "Adm No", "Roll No", or "Student Name" column in the Excel sheet.');
  }

  const subjectColumns: { colIdx: number; subject: SimpleSheetSubject }[] = [];
  for (let c = 0; c < headers.length; c++) {
    if (c === admColIdx || c === rollColIdx || c === nameColIdx) continue;
    const norm = normalizeSubjectHeader(headers[c]);
    if (!norm) continue;
    const matchedSub = subjects.find((s) => s.name.trim().toLowerCase() === norm);
    if (matchedSub) {
      subjectColumns.push({ colIdx: c, subject: matchedSub });
    }
  }

  if (subjectColumns.length === 0) {
    throw new Error(
      'No matching subject columns found in the Excel header. Download the template from ERP to keep exact subject names.'
    );
  }

  const entries: ParsedExcelMarkEntry[] = [];
  const matchedStudentIds = new Set<string>();
  const warnings: string[] = [];
  const absentUpper = absentText.trim().toUpperCase();

  for (let r = headerRowIdx + 1; r < rawRows.length; r++) {
    const row = rawRows[r];
    if (!row || row.every((cell) => String(cell ?? '').trim() === '')) continue;

    const admVal = admColIdx >= 0 ? String(row[admColIdx] ?? '').trim() : '';
    const rollVal = rollColIdx >= 0 ? String(row[rollColIdx] ?? '').trim() : '';
    const nameVal = nameColIdx >= 0 ? String(row[nameColIdx] ?? '').trim() : '';

    const student =
      (admVal && students.find((s) => String(s.admissionNo).trim() === admVal)) ||
      (rollVal && students.find((s) => String(s.rollNo) === rollVal)) ||
      (nameVal && students.find((s) => s.name.trim().toLowerCase() === nameVal.toLowerCase()));

    if (!student) {
      if (nameVal || admVal || rollVal) {
        warnings.push(`Row ${r + 1}: Student "${nameVal || admVal || rollVal}" not found in selected class.`);
      }
      continue;
    }

    matchedStudentIds.add(student.id);

    for (const { colIdx, subject } of subjectColumns) {
      const rawCell = String(row[colIdx] ?? '').trim();
      if (rawCell === '') continue;

      const upper = rawCell.toUpperCase();
      const isAbsent = upper === absentUpper || upper === 'AB' || upper === 'ABSENT';

      if (isAbsent) {
        entries.push({
          studentId: student.id,
          admissionNo: student.admissionNo,
          rollNo: student.rollNo,
          studentName: student.name,
          subjectId: subject.id,
          subjectName: subject.name,
          marksObtained: 0,
          isAbsent: true,
        });
      } else {
        const parsed = Number(rawCell);
        if (!Number.isFinite(parsed) || parsed < 0) {
          warnings.push(`Row ${r + 1} (${student.name} · ${subject.name}): Invalid mark "${rawCell}" skipped.`);
          continue;
        }
        let finalMark = parsed;
        if (parsed > subject.maxMarks) {
          finalMark = subject.maxMarks;
          warnings.push(
            `Row ${r + 1} (${student.name} · ${subject.name}): ${parsed} clamped to Max Marks (${subject.maxMarks}).`
          );
        }
        entries.push({
          studentId: student.id,
          admissionNo: student.admissionNo,
          rollNo: student.rollNo,
          studentName: student.name,
          subjectId: subject.id,
          subjectName: subject.name,
          marksObtained: finalMark,
          isAbsent: false,
        });
      }
    }
  }

  return {
    entries,
    matchedStudentsCount: matchedStudentIds.size,
    matchedSubjectsCount: subjectColumns.length,
    warnings,
  };
}
