import * as XLSX from 'xlsx';
import type { StudentRecord } from '../types/erp';

export interface ParsedStudentRow {
  rowNum: number;
  admissionNo: string;
  name: string;
  className: string;
  section: string;
  rollNo: string;
  dob: string;
  gender: 'Male' | 'Female' | 'Other';
  fatherName: string;
  motherName: string;
  mobile: string;
  address: string;
  previousDue: number;
  customMonthlyFee: number | null;
  previousSchool: string;
  aadhaarNo: string;
  penNo: string;
  isValid: boolean;
  errors: string[];
  warnings: string[];
  raw: Record<string, unknown>;
}

export function exportStudentsToExcel(
  students: StudentRecord[],
  options?: {
    filename?: string;
    className?: string;
    section?: string;
  }
): void {
  const filtered = students.filter((s) => {
    if (options?.className && options.className !== 'All' && s.className !== options.className) {
      return false;
    }
    if (options?.section && options.section !== 'All' && s.section !== options.section) {
      return false;
    }
    return true;
  });

  const rows = filtered.map((s, idx) => ({
    'Sr. No': idx + 1,
    'Admission No': s.admissionNo,
    'Class': s.className,
    'Section': s.section,
    'Roll No': s.rollNo,
    'Student Name': s.name,
    'Date of Birth': s.dob,
    'Gender': s.gender,
    'Father Name': s.fatherName,
    'Mother Name': s.motherName || '-',
    'Mobile Number': s.mobile,
    'Village / Address': s.address,
    'Opening Due (INR)': s.previousDue || 0,
    'Custom Monthly Fee': s.customMonthlyFee !== null ? s.customMonthlyFee : '',
    'Admission Date': s.admissionDate,
    'Status': s.status,
    'PEN No': s.penNo || '',
    'Aadhaar No': s.aadhaarNo || '',
    'Previous School': s.previousSchool || '',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);

  // Set generous column widths
  ws['!cols'] = [
    { wch: 8 },  // Sr. No
    { wch: 14 }, // Admission No
    { wch: 12 }, // Class
    { wch: 8 },  // Section
    { wch: 8 },  // Roll No
    { wch: 24 }, // Student Name
    { wch: 14 }, // DOB
    { wch: 10 }, // Gender
    { wch: 22 }, // Father Name
    { wch: 20 }, // Mother Name
    { wch: 16 }, // Mobile
    { wch: 32 }, // Address
    { wch: 16 }, // Opening Due
    { wch: 18 }, // Custom Monthly Fee
    { wch: 14 }, // Admission Date
    { wch: 10 }, // Status
    { wch: 18 }, // PEN No
    { wch: 18 }, // Aadhaar No
    { wch: 22 }, // Previous School
  ];

  const sheetName = options?.className && options.className !== 'All'
    ? `${options.className.slice(0, 20)}_Students`
    : 'All_Students';
  XLSX.utils.book_append_sheet(wb, ws, sheetName);

  const defaultFilename = options?.className && options.className !== 'All'
    ? `Students_${options.className.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.xlsx`
    : `Students_Roster_${new Date().toISOString().slice(0, 10)}.xlsx`;

  XLSX.writeFile(wb, options?.filename || defaultFilename);
}

export function downloadStudentSampleTemplate(availableClasses: string[] = []): void {
  const classesList =
    availableClasses.length > 0
      ? availableClasses
      : [
          'Nursery A1',
          'Nursery A2',
          'Nursery A3',
          'K.G',
          'One',
          'Two',
          'Three',
          'Four',
          'Five',
          'Six',
          'Seven',
          'Eight',
        ];

  // Sample student rows modeled after real school data (Hazirhat)
  const sampleData = [
    {
      'Admission No': 338,
      'Student Name': 'UR KHADIJA',
      'Class': classesList[0] || 'Nursery A1',
      'Section': 'A',
      'Roll No': 1,
      'Date of Birth': '2019-03-12',
      'Gender': 'Female',
      'Father Name': 'Nur azim',
      'Mother Name': 'Rashida Begum',
      'Mobile Number': '9954971233',
      'Village / Address': 'Khopati Part-II, Hazirhat',
      'Opening Due (INR)': 50,
      'Custom Monthly Fee': '',
      'Admission Date': '2026-01-10',
      'Previous School': 'Fresh Admission',
      'Aadhaar No': '',
      'PEN No': '',
    },
    {
      'Admission No': 321,
      'Student Name': 'ZUNAID ALOM',
      'Class': classesList[0] || 'Nursery A1',
      'Section': 'A',
      'Roll No': 2,
      'Date of Birth': '2019-05-20',
      'Gender': 'Male',
      'Father Name': 'ASHRAFUL ALOM',
      'Mother Name': 'Majeda Khatun',
      'Mobile Number': '9181459621',
      'Village / Address': 'Hazirhat Bazar',
      'Opening Due (INR)': 0,
      'Custom Monthly Fee': 400,
      'Admission Date': '2026-01-10',
      'Previous School': 'Fresh Admission',
      'Aadhaar No': '',
      'PEN No': '',
    },
    {
      'Admission No': 26,
      'Student Name': 'ARVIND ALOM',
      'Class': classesList[4] || 'One',
      'Section': 'A',
      'Roll No': 1,
      'Date of Birth': '2018-02-14',
      'Gender': 'Male',
      'Father Name': 'MD RIAZUL ALOM',
      'Mother Name': 'Hasina Parbin',
      'Mobile Number': '9957127908',
      'Village / Address': 'Hazirhat Town',
      'Opening Due (INR)': 600,
      'Custom Monthly Fee': '',
      'Admission Date': '2026-01-10',
      'Previous School': 'Dream Academy KG',
      'Aadhaar No': '',
      'PEN No': '',
    },
    {
      'Admission No': 4,
      'Student Name': 'ALFERUS',
      'Class': classesList[classesList.length - 1] || 'Eight',
      'Section': 'A',
      'Roll No': 1,
      'Date of Birth': '2012-08-04',
      'Gender': 'Male',
      'Father Name': 'SHOHIDUR ISLAM',
      'Mother Name': 'Momtaz Begum',
      'Mobile Number': '7636840865',
      'Village / Address': 'Khopati, Hazirhat',
      'Opening Due (INR)': 0,
      'Custom Monthly Fee': 600,
      'Admission Date': '2026-01-10',
      'Previous School': 'Hazirhat ME School',
      'Aadhaar No': '',
      'PEN No': '',
    },
  ];

  const wb = XLSX.utils.book_new();

  // 1. Data Sheet
  const wsData = XLSX.utils.json_to_sheet(sampleData);
  wsData['!cols'] = [
    { wch: 14 }, // Admission No
    { wch: 24 }, // Student Name
    { wch: 14 }, // Class
    { wch: 8 },  // Section
    { wch: 8 },  // Roll No
    { wch: 14 }, // DOB
    { wch: 10 }, // Gender
    { wch: 22 }, // Father Name
    { wch: 20 }, // Mother Name
    { wch: 16 }, // Mobile
    { wch: 32 }, // Address
    { wch: 16 }, // Opening Due
    { wch: 18 }, // Custom Monthly Fee
    { wch: 14 }, // Admission Date
    { wch: 20 }, // Previous School
    { wch: 18 }, // Aadhaar No
    { wch: 18 }, // PEN No
  ];
  XLSX.utils.book_append_sheet(wb, wsData, 'Students_Template');

  // 2. Instructions & Valid Classes Sheet
  const instructions = [
    { 'Column Header': 'Student Name', 'Requirement': 'MANDATORY', 'Description': 'Full name of the student' },
    { 'Column Header': 'Class', 'Requirement': 'MANDATORY', 'Description': 'Must match an existing class in school' },
    { 'Column Header': 'Section', 'Requirement': 'OPTIONAL', 'Description': 'Defaults to A if blank' },
    { 'Column Header': 'Admission No', 'Requirement': 'OPTIONAL (Recommended)', 'Description': 'Numeric digits only. If blank, auto-generated' },
    { 'Column Header': 'Roll No', 'Requirement': 'OPTIONAL', 'Description': 'Class roll number. If blank, assigned next available' },
    { 'Column Header': 'Gender', 'Requirement': 'OPTIONAL', 'Description': 'Male, Female, or Other. Defaults to Male' },
    { 'Column Header': 'Date of Birth', 'Requirement': 'OPTIONAL', 'Description': 'Format: YYYY-MM-DD or DD/MM/YYYY' },
    { 'Column Header': 'Father Name', 'Requirement': 'OPTIONAL', 'Description': 'Name of father or primary guardian' },
    { 'Column Header': 'Mother Name', 'Requirement': 'OPTIONAL', 'Description': 'Name of mother' },
    { 'Column Header': 'Mobile Number', 'Requirement': 'OPTIONAL', 'Description': '10-digit mobile number for parent SMS & login' },
    { 'Column Header': 'Village / Address', 'Requirement': 'OPTIONAL', 'Description': 'Residential locality or village' },
    { 'Column Header': 'Opening Due (INR)', 'Requirement': 'OPTIONAL', 'Description': 'Carried over pending fee balance from previous session' },
    { 'Column Header': 'Custom Monthly Fee', 'Requirement': 'OPTIONAL', 'Description': 'Leave blank to use class default tuition fee' },
    { 'Column Header': 'Admission Date', 'Requirement': 'OPTIONAL', 'Description': 'Date enrolled (YYYY-MM-DD)' },
  ];
  const wsInst = XLSX.utils.json_to_sheet(instructions);
  wsInst['!cols'] = [{ wch: 22 }, { wch: 16 }, { wch: 50 }];
  XLSX.utils.book_append_sheet(wb, wsInst, 'Instructions');

  // 3. Reference Classes Sheet
  const classRows = classesList.map((c, i) => ({ 'Index': i + 1, 'Valid Class Name': c }));
  const wsClasses = XLSX.utils.json_to_sheet(classRows);
  wsClasses['!cols'] = [{ wch: 8 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, wsClasses, 'Available_Classes');

  XLSX.writeFile(wb, 'Student_Import_Template.xlsx');
}

function parseExcelDate(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'number') {
    // Excel serial number date
    const d = new Date(Math.round((raw - 25569) * 86400 * 1000));
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const str = String(raw).trim();
  if (!str) return '';

  // Check YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  // Check DD/MM/YYYY or DD-MM-YYYY
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(str);
  if (m) {
    const day = m[1].padStart(2, '0');
    const month = m[2].padStart(2, '0');
    const year = m[3];
    return `${year}-${month}-${day}`;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

function normalizeHeaderKey(key: string): string {
  return key
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function parseStudentExcelFile(
  fileBuffer: ArrayBuffer,
  options?: {
    defaultClassName?: string;
    defaultSection?: string;
  }
): {
  rows: ParsedStudentRow[];
  totalRows: number;
  validCount: number;
  errorCount: number;
} {
  let rawJson: Record<string, unknown>[] = [];

  try {
    const wb = XLSX.read(fileBuffer, { type: 'array' });
    const firstSheetName = wb.SheetNames[0];
    if (firstSheetName) {
      const ws = wb.Sheets[firstSheetName];
      rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
    }
  } catch {
    // Fallback: try decoding as text for JSON or plain CSV/TSV
    try {
      const decoder = new TextDecoder('utf-8');
      const text = decoder.decode(fileBuffer).trim();
      if (text.startsWith('[') || text.startsWith('{')) {
        const parsed = JSON.parse(text);
        rawJson = Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [parsed as Record<string, unknown>];
      } else {
        const wb = XLSX.read(text, { type: 'string' });
        const firstSheetName = wb.SheetNames[0];
        if (firstSheetName) {
          rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[firstSheetName], { defval: '' });
        }
      }
    } catch {
      throw new Error('Unable to parse file. Please upload an Excel, CSV, TSV, JSON, or roster text file.');
    }
  }

  if (rawJson.length === 0) {
    throw new Error('The selected file contains no data rows.');
  }

  const parsedRows: ParsedStudentRow[] = [];
  let validCount = 0;
  let errorCount = 0;

  rawJson.forEach((row, index) => {
    // Map headers dynamically regardless of exact casing/spacing
    const normalizedRow: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      normalizedRow[normalizeHeaderKey(k)] = v;
    }

    const name = String(
      normalizedRow['studentname'] ||
        normalizedRow['name'] ||
        normalizedRow['fullname'] ||
        normalizedRow['student'] ||
        ''
    ).trim();

    const className = String(
      normalizedRow['class'] ||
        normalizedRow['classname'] ||
        normalizedRow['standard'] ||
        options?.defaultClassName ||
        ''
    ).trim();

    const section = String(
      normalizedRow['section'] ||
        normalizedRow['sec'] ||
        options?.defaultSection ||
        'A'
    ).trim().toUpperCase() || 'A';

    const rawAdm = String(
      normalizedRow['admissionno'] ||
        normalizedRow['admno'] ||
        normalizedRow['admission'] ||
        normalizedRow['id'] ||
        normalizedRow['srno'] ||
        ''
    ).trim();

    const rawRoll = String(
      normalizedRow['rollno'] ||
        normalizedRow['roll'] ||
        normalizedRow['classroll'] ||
        ''
    ).trim();

    const rawDob =
      normalizedRow['dateofbirth'] ||
      normalizedRow['dob'] ||
      normalizedRow['birthdate'];
    const dob = parseExcelDate(rawDob);

    const rawGender = String(
      normalizedRow['gender'] || normalizedRow['sex'] || ''
    ).trim().toLowerCase();
    let gender: 'Male' | 'Female' | 'Other' = 'Male';
    if (rawGender.startsWith('f') || rawGender.includes('girl')) {
      gender = 'Female';
    } else if (rawGender.startsWith('o')) {
      gender = 'Other';
    }

    const fatherName = String(
      normalizedRow['fathername'] ||
        normalizedRow['father'] ||
        normalizedRow['guardian'] ||
        normalizedRow['guardianname'] ||
        ''
    ).trim();

    const motherName = String(
      normalizedRow['mothername'] || normalizedRow['mother'] || ''
    ).trim();

    const rawMobile = String(
      normalizedRow['mobilenumber'] ||
        normalizedRow['mobile'] ||
        normalizedRow['phone'] ||
        normalizedRow['contact'] ||
        normalizedRow['phonenumber'] ||
        ''
    ).replace(/\D+/g, '');

    const mobile = rawMobile.length >= 10 ? rawMobile.slice(-10) : rawMobile;

    const address = String(
      normalizedRow['villageaddress'] ||
        normalizedRow['address'] ||
        normalizedRow['village'] ||
        normalizedRow['city'] ||
        ''
    ).trim();

    const rawDue = Number(
      normalizedRow['openingdueinr'] ||
        normalizedRow['openingdue'] ||
        normalizedRow['due'] ||
        normalizedRow['balance'] ||
        normalizedRow['previousdue'] ||
        0
    );
    const previousDue = Number.isFinite(rawDue) && rawDue > 0 ? Math.round(rawDue) : 0;

    const rawMonthlyFee = normalizedRow['custommonthlyfee'] || normalizedRow['monthlyfee'] || normalizedRow['tuitionfee'];
    const customMonthlyFee =
      rawMonthlyFee !== '' && rawMonthlyFee !== null && !Number.isNaN(Number(rawMonthlyFee))
        ? Math.max(0, Number(rawMonthlyFee))
        : null;

    const previousSchool = String(
      normalizedRow['previousschool'] || normalizedRow['oldschool'] || ''
    ).trim();

    const aadhaarNo = String(
      normalizedRow['aadhaarno'] || normalizedRow['aadhaar'] || ''
    ).trim();

    const penNo = String(
      normalizedRow['penno'] || normalizedRow['pen'] || ''
    ).trim();

    // Validation
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!name || name.length < 2) {
      errors.push('Student name is required (min 2 chars).');
    }
    if (!className) {
      errors.push('Class name is required.');
    }
    if (rawAdm && !/^\d+$/.test(rawAdm)) {
      errors.push(`Admission No "${rawAdm}" must contain digits only.`);
    }
    if (rawRoll && (!/^\d+$/.test(rawRoll) || Number(rawRoll) < 1)) {
      warnings.push(`Roll No "${rawRoll}" should be a positive number; next available roll will be assigned if omitted.`);
    }
    if (!mobile) {
      warnings.push('Mobile number is empty; parent portal access will require later assignment.');
    } else if (mobile.length !== 10) {
      warnings.push(`Mobile "${mobile}" is not 10 digits.`);
    }

    const isValid = errors.length === 0;
    if (isValid) validCount++;
    else errorCount++;

    parsedRows.push({
      rowNum: index + 2, // 1-indexed Excel row after header
      admissionNo: rawAdm ? String(Number(rawAdm)) : '',
      name,
      className,
      section,
      rollNo: rawRoll && /^\d+$/.test(rawRoll) ? String(Number(rawRoll)) : '',
      dob,
      gender,
      fatherName,
      motherName,
      mobile,
      address,
      previousDue,
      customMonthlyFee,
      previousSchool,
      aadhaarNo,
      penNo,
      isValid,
      errors,
      warnings,
      raw: row,
    });
  });

  return {
    rows: parsedRows,
    totalRows: parsedRows.length,
    validCount,
    errorCount,
  };
}
