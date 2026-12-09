import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AcademicMonth,
  AuditLogRecord,
  ClassRecord,
  DashboardSummary,
  ErpDatabase,
  ExamScheduleRecord,
  FeeLedgerEntry,
  FeeStructureRecord,
  GradeRuleRecord,
  MarkRecord,
  ResultRecord,
  SchoolSettings,
  SectionRecord,
  StudentFeeSummary,
  StudentRecord,
  SubjectRecord,
  UserAccount,
} from '../src/types/erp.ts';
import { ERP_PERMISSIONS } from '../src/types/erp.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const TENANTS_DIR = path.resolve(DATA_DIR, 'tenants');
export const DEFAULT_SCHOOL_ID = 'SCH-001';
const DB_PATH = path.join(DATA_DIR, 'erp-database.json');
export const tenantStorage = new AsyncLocalStorage<string>();

export function sanitizeSchoolId(raw?: string): string {
  const cleaned = String(raw || '').trim().toUpperCase();
  if (!cleaned || cleaned === DEFAULT_SCHOOL_ID) return DEFAULT_SCHOOL_ID;
  if (!/^[A-Z0-9_-]{3,32}$/.test(cleaned)) {
    throw new Error('Invalid school identifier.');
  }
  return cleaned;
}

export function resolveTenantDbPath(schoolId?: string): string {
  const activeId = sanitizeSchoolId(schoolId || tenantStorage.getStore() || DEFAULT_SCHOOL_ID);
  if (activeId === DEFAULT_SCHOOL_ID) {
    return DB_PATH;
  }
  const resolved = path.resolve(TENANTS_DIR, `${activeId}.json`);
  if (!resolved.startsWith(TENANTS_DIR + path.sep)) {
    throw new Error('Invalid tenant database path.');
  }
  return resolved;
}

export const ACADEMIC_MONTHS_LIST: AcademicMonth[] = [
  'April 2026',
  'May 2026',
  'June 2026',
  'July 2026',
  'August 2026',
  'September 2026',
  'October 2026',
  'November 2026',
  'December 2026',
  'January 2027',
  'February 2027',
  'March 2027',
];

const CLASS_NAMES = [
  'Nursery',
  'LKG',
  'UKG',
  'Class I',
  'Class II',
  'Class III',
  'Class IV',
  'Class V',
  'Class VI',
  'Class VII',
  'Class VIII',
];

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  if (!storedHash || !storedSalt) return false;
  const derived = crypto.scryptSync(password, storedSalt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export const DEFAULT_GRADING_RULES: GradeRuleRecord[] = [
  { grade: 'A+', minPercentage: 90, maxPercentage: 100, remark: 'Outstanding' },
  { grade: 'A', minPercentage: 80, maxPercentage: 89.99, remark: 'Excellent' },
  { grade: 'B+', minPercentage: 70, maxPercentage: 79.99, remark: 'Very Good' },
  { grade: 'B', minPercentage: 60, maxPercentage: 69.99, remark: 'Good' },
  { grade: 'C', minPercentage: 50, maxPercentage: 59.99, remark: 'Above Average' },
  { grade: 'D', minPercentage: 40, maxPercentage: 49.99, remark: 'Pass' },
  { grade: 'F', minPercentage: 0, maxPercentage: 39.99, remark: 'Needs Improvement' },
];

export function computeGrade(percentage: number, rules?: GradeRuleRecord[]): string {
  const list = rules && rules.length > 0 ? [...rules].sort((a, b) => b.minPercentage - a.minPercentage) : DEFAULT_GRADING_RULES;
  for (const r of list) {
    if (percentage >= r.minPercentage) return r.grade;
  }
  return 'F';
}

export function computeStudentMonthlyDiscountMap(
  db: ErpDatabase,
  studentId: string
): { byMonth: Map<AcademicMonth, number>; totalApplied: number } {
  const demands = db.FeeDemand.filter((d) => d.studentId === studentId).sort(
    (a, b) => ACADEMIC_MONTHS_LIST.indexOf(a.month) - ACADEMIC_MONTHS_LIST.indexOf(b.month)
  );
  const approvedDiscountsList = db.Discounts.filter(
    (d) => d.studentId === studentId && d.status === 'Approved'
  );

  const monthBaseTuition = new Map<AcademicMonth, number>();
  const monthTuitionRemaining = new Map<AcademicMonth, number>();
  const byMonth = new Map<AcademicMonth, number>();
  for (const d of demands) {
    const base = (monthBaseTuition.get(d.month) || 0) + Math.max(0, d.currentFee);
    monthBaseTuition.set(d.month, base);
    monthTuitionRemaining.set(d.month, base);
    if (!byMonth.has(d.month)) byMonth.set(d.month, 0);
  }

  let totalApplied = 0;

  // 1. Apply month-specific discounts strictly to that month's Monthly Tuition Fee (currentFee)
  for (const disc of approvedDiscountsList) {
    if (ACADEMIC_MONTHS_LIST.includes(disc.month as AcademicMonth)) {
      const m = disc.month as AcademicMonth;
      const avail = monthTuitionRemaining.get(m) || 0;
      const baseFee = monthBaseTuition.get(m) || 0;
      const targetDisc =
        disc.discountMode === 'percentage' && disc.discountValue && disc.discountValue > 0
          ? Math.round((baseFee * disc.discountValue) / 100)
          : Math.max(0, disc.amount);
      const applied = Math.min(targetDisc, avail);
      if (applied > 0) {
        monthTuitionRemaining.set(m, avail - applied);
        byMonth.set(m, (byMonth.get(m) || 0) + applied);
        totalApplied += applied;
      }
    }
  }

  // 2. Apply multi-month ('All Months' / 'Annual') discounts strictly across Monthly Tuition Fees
  for (const disc of approvedDiscountsList) {
    if (!ACADEMIC_MONTHS_LIST.includes(disc.month as AcademicMonth)) {
      if (disc.discountMode === 'percentage' && disc.discountValue && disc.discountValue > 0) {
        // Apply percentage evenly to every billed month's tuition fee
        for (const m of ACADEMIC_MONTHS_LIST) {
          const avail = monthTuitionRemaining.get(m) || 0;
          if (avail <= 0) continue;
          const baseFee = monthBaseTuition.get(m) || 0;
          const targetDisc = Math.round((baseFee * disc.discountValue) / 100);
          const applied = Math.min(targetDisc, avail);
          if (applied > 0) {
            monthTuitionRemaining.set(m, avail - applied);
            byMonth.set(m, (byMonth.get(m) || 0) + applied);
            totalApplied += applied;
          }
        }
      } else if (disc.perMonthAmount && disc.perMonthAmount > 0) {
        // Apply fixed per-month amount evenly to every billed month's tuition fee
        for (const m of ACADEMIC_MONTHS_LIST) {
          const avail = monthTuitionRemaining.get(m) || 0;
          if (avail <= 0) continue;
          const applied = Math.min(disc.perMonthAmount, avail);
          if (applied > 0) {
            monthTuitionRemaining.set(m, avail - applied);
            byMonth.set(m, (byMonth.get(m) || 0) + applied);
            totalApplied += applied;
          }
        }
      } else {
        // Legacy lump-sum annual/all-months discount pool
        let pool = Math.max(0, disc.amount);
        for (const m of ACADEMIC_MONTHS_LIST) {
          if (pool <= 0) break;
          const avail = monthTuitionRemaining.get(m) || 0;
          if (avail <= 0) continue;
          const applied = Math.min(pool, avail);
          monthTuitionRemaining.set(m, avail - applied);
          byMonth.set(m, (byMonth.get(m) || 0) + applied);
          totalApplied += applied;
          pool -= applied;
        }
      }
    }
  }

  return { byMonth, totalApplied };
}

export function computeStudentFeeSummary(db: ErpDatabase, student: StudentRecord): StudentFeeSummary {
  const demands = db.FeeDemand.filter((d) => d.studentId === student.id);
  const collections = db.FeeCollection.filter((c) => c.studentId === student.id).sort((a, b) =>
    b.paymentDate.localeCompare(a.paymentDate)
  );

  const currentFeeDemand = demands.reduce((sum, d) => sum + d.currentFee, 0);
  const demandOtherCharges = demands.reduce((sum, d) => sum + d.otherCharges, 0);
  const additionalCollectionCharges = collections.reduce(
    (sum, c) => sum + Math.max(0, Number(c.additionalFee || 0)),
    0
  );
  const otherCharges = demandOtherCharges + additionalCollectionCharges;
  const previousDue = student.previousDue || 0;
  const totalDemand = previousDue + currentFeeDemand + otherCharges;
  const totalReceived = collections.reduce((sum, c) => sum + c.amountPaid, 0);
  const { totalApplied: approvedDiscounts } = computeStudentMonthlyDiscountMap(db, student.id);

  const rawPending = totalDemand - totalReceived - approvedDiscounts;
  const pendingAmount = Math.max(0, rawPending);
  const advanceCredit = rawPending < 0 ? Math.abs(rawPending) : 0;

  return {
    student,
    previousDue,
    currentFeeDemand,
    otherCharges,
    totalDemand,
    totalReceived,
    approvedDiscounts,
    pendingAmount,
    advanceCredit,
    lastPaymentDate: collections[0]?.paymentDate || null,
    lastPaymentAmount: collections[0]?.amountPaid || 0,
    lastReceiptNo: collections[0]?.receiptNo || null,
  };
}

export function ensureSetupCatalogs(db: ErpDatabase): void {
  if (!Array.isArray(db.FeeHeads) || db.FeeHeads.length === 0) {
    db.FeeHeads = [
      { id: 'FH-ADM', name: 'Admission Fee', code: 'ADM', description: 'Admission Fee', active: true },
      { id: 'FH-EXM', name: 'Exam Fee', code: 'EXM', description: 'Exam Fee', active: true },
      { id: 'FH-MON', name: 'Monthly Fee', code: 'MON', description: 'Monthly Fee', active: true },
      { id: 'FH-DEV', name: 'Development Fee', code: 'DEV', description: 'Development Fee', active: true },
    ];
  }

  if (!Array.isArray(db.FeeFrequencies)) {
    db.FeeFrequencies = [
      {
        id: 'FRQ-MON',
        name: 'Monthly',
        monthsPerYear: 12,
        applicableMonths: [...ACADEMIC_MONTHS_LIST],
        description: 'Billed every month (April 2026 – March 2027)',
        active: true,
      },
      {
        id: 'FRQ-QTR',
        name: 'Quarterly',
        monthsPerYear: 4,
        applicableMonths: ['April 2026', 'July 2026', 'October 2026', 'January 2027'],
        description: 'Billed once per quarter (Apr, Jul, Oct, Jan)',
        active: true,
      },
      {
        id: 'FRQ-HLF',
        name: 'Half-Yearly',
        monthsPerYear: 2,
        applicableMonths: ['April 2026', 'October 2026'],
        description: 'Billed twice per academic year (Apr, Oct)',
        active: true,
      },
      {
        id: 'FRQ-ANN',
        name: 'Annual',
        monthsPerYear: 1,
        applicableMonths: ['April 2026'],
        description: 'Billed once at start of session (April 2026)',
        active: true,
      },
      {
        id: 'FRQ-ONE',
        name: 'One-Time',
        monthsPerYear: 1,
        applicableMonths: ['April 2026'],
        description: 'Charged once on admission or manual billing',
        active: true,
      },
    ];
  }

  if (!Array.isArray(db.FeeItems) || db.FeeItems.length === 0) {
    const headFreqMap: Record<string, { freqId: string; freqName: string; amount: number }> = {
      'FH-ADM': { freqId: 'FRQ-ANN', freqName: 'Annual', amount: 500 },
      'FH-EXM': { freqId: 'FRQ-QTR', freqName: 'Quarterly', amount: 400 },
      'FH-MON': { freqId: 'FRQ-MON', freqName: 'Monthly', amount: 600 },
      'FH-DEV': { freqId: 'FRQ-ANN', freqName: 'Annual', amount: 300 },
    };
    db.FeeItems = (db.FeeHeads || []).map((h) => {
      const match = headFreqMap[h.id] || { freqId: 'FRQ-ANN', freqName: 'Annual', amount: 0 };
      return {
        id: `FI-${h.id}-ALL`,
        className: 'All',
        feeHeadId: h.id,
        feeHeadName: h.name,
        frequencyId: match.freqId,
        frequencyName: match.freqName,
        amount: match.amount,
        active: true,
      };
    });
  }

  if (!Array.isArray(db.MarksSheets)) {
    db.MarksSheets = [];
  }

  if (!Array.isArray(db.AdmissionEnquiries)) {
    db.AdmissionEnquiries = [];
  }

  if (!Array.isArray(db.GradingRules) || db.GradingRules.length === 0) {
    db.GradingRules = DEFAULT_GRADING_RULES.map((r) => ({ ...r }));
  }

  if (typeof db.Settings.passPercentage !== 'number') {
    db.Settings.passPercentage = 35;
  }
  if (!db.Settings.absentText) {
    db.Settings.absentText = 'AB';
  }

  if (typeof db.Settings.smsSenderNumber !== 'string') {
    db.Settings.smsSenderNumber = '';
  }
  if (typeof db.Settings.upiId !== 'string') {
    db.Settings.upiId = '';
  }

  if (db.Settings.receiptPrefix === 'DAH-REC') {
    db.Settings.receiptPrefix = '';
  }

  // Normalize receipt numbers to pure digits (no prefix)
  const usedReceiptNos = new Set<string>();
  for (const col of db.FeeCollection || []) {
    const raw = String(col.receiptNo || '').trim();
    if (/^\d+$/.test(raw) && !usedReceiptNos.has(raw)) {
      col.receiptNo = raw;
      usedReceiptNos.add(raw);
      continue;
    }
    const match = /(\d+)$/.exec(raw);
    let num = match ? Number(match[1]) : 1001;
    if (!Number.isFinite(num) || num < 1) num = 1001;
    while (usedReceiptNos.has(String(num))) {
      num += 1;
    }
    col.receiptNo = String(num);
    usedReceiptNos.add(col.receiptNo);
  }

  // Normalize student admission numbers (pure digits) and roll numbers (positive integers)
  const usedAdmissionNos = new Set<string>();
  for (const stu of db.Students || []) {
    stu.rollNo = Math.max(1, Math.trunc(Number(stu.rollNo)) || 1);
    const rawAdm = String(stu.admissionNo || '').trim();
    if (/^\d+$/.test(rawAdm) && !usedAdmissionNos.has(rawAdm)) {
      stu.admissionNo = rawAdm;
      usedAdmissionNos.add(rawAdm);
      continue;
    }
    const match = /(\d+)$/.exec(rawAdm);
    let num = match ? Number(match[1]) : 1;
    if (!Number.isFinite(num) || num < 1) num = 1;
    while (usedAdmissionNos.has(String(num))) {
      num += 1;
    }
    const nextAdm = String(num);
    if (stu.admissionNo !== nextAdm) {
      stu.admissionNo = nextAdm;
      for (const d of db.FeeDemand || []) {
        if (d.studentId === stu.id) d.admissionNo = nextAdm;
      }
      for (const c of db.FeeCollection || []) {
        if (c.studentId === stu.id) c.admissionNo = nextAdm;
      }
      for (const cert of db.Certificates || []) {
        if (cert.studentId === stu.id) cert.admissionNo = nextAdm;
      }
      for (const res of db.Results || []) {
        if (res.studentId === stu.id) res.admissionNo = nextAdm;
      }
      for (const u of db.Users || []) {
        if (u.role === 'student' && u.entityId === stu.id) {
          u.username = nextAdm;
        }
      }
    }
    usedAdmissionNos.add(nextAdm);
  }

  const allPerms = ERP_PERMISSIONS.map((p) => p.key);
  for (const u of db.Users || []) {
    if (u.id === 'USR-ADMIN') {
      u.isMainAdmin = true;
      u.permissions = [...allPerms];
    }
  }

  if (!Array.isArray(db.Examinations)) {
    db.Examinations = [];
  }

  if (!Array.isArray(db.ExamSchedules)) {
    db.ExamSchedules = [];
  }
}

export function clearAllFeeHeadsAndItems(db: ErpDatabase): void {
  db.FeeHeads = [];
  db.FeeItems = [];
  db.FeeStructure = (db.FeeStructure || []).map((f) => ({
    ...f,
    tuitionFee: 0,
    admissionFee: 0,
    examFee: 0,
    computerLibraryFee: 0,
    otherCharges: 0,
  }));
}

export function syncFeeStructureForCoreHead(
  db: ErpDatabase,
  className: string,
  feeHeadId: string,
  amount: number
): void {
  if (className === 'All') return;
  const fsRow = db.FeeStructure.find((f) => f.className === className);
  if (!fsRow) return;
  if (feeHeadId === 'FH-TUI') fsRow.tuitionFee = amount;
  else if (feeHeadId === 'FH-ADM') fsRow.admissionFee = amount;
  else if (feeHeadId === 'FH-EXM') fsRow.examFee = amount;
  else if (feeHeadId === 'FH-LAB') fsRow.computerLibraryFee = amount;
  else if (feeHeadId === 'FH-OTH') fsRow.otherCharges = amount;
}

export function rebuildFeeLedgerAndDemandStatuses(db: ErpDatabase): void {
  const entries: FeeLedgerEntry[] = [];

  for (const student of db.Students) {
    if (student.previousDue > 0) {
      entries.push({
        id: `LDG-PREV-${student.id}`,
        studentId: student.id,
        date: student.admissionDate,
        entryType: 'Previous Due',
        referenceNo: `PREV-${student.admissionNo}`,
        month: 'Opening Balance',
        debit: student.previousDue,
        credit: 0,
        description: 'Previous academic session balance brought forward',
      });
    }
  }

  for (const demand of db.FeeDemand) {
    const demandValue = demand.currentFee + demand.otherCharges;
    entries.push({
      id: `LDG-DEM-${demand.id}`,
      studentId: demand.studentId,
      date: demand.generatedAt.slice(0, 10),
      entryType: 'Demand',
      referenceNo: demand.id,
      month: demand.month,
      debit: demandValue,
      credit: 0,
      description: `Monthly fee demand (${demand.month})`,
    });
  }

  for (const disc of db.Discounts) {
    if (disc.status !== 'Approved') continue;
    const monthLabel =
      disc.month === 'Annual' || disc.month === 'All Months' ? 'Monthly Fees' : disc.month;
    entries.push({
      id: `LDG-DSC-${disc.id}`,
      studentId: disc.studentId,
      date: disc.createdAt.slice(0, 10),
      entryType: 'Discount',
      referenceNo: disc.id,
      month: monthLabel,
      debit: 0,
      credit: disc.amount,
      description: `Monthly fee concession (${monthLabel}): ${disc.concessionType}`,
    });
  }

  for (const col of db.FeeCollection) {
    const extraAmt = Math.max(0, Number(col.additionalFee || 0));
    if (extraAmt > 0) {
      entries.push({
        id: `LDG-ADD-${col.id}`,
        studentId: col.studentId,
        date: col.paymentDate,
        entryType: 'Demand',
        referenceNo: col.receiptNo,
        month: col.month,
        debit: extraAmt,
        credit: 0,
        description: `Additional fee charged on receipt ${col.receiptNo}`,
      });
    }
    entries.push({
      id: `LDG-COL-${col.id}`,
      studentId: col.studentId,
      date: col.paymentDate,
      entryType: col.month === 'Advance' ? 'Advance' : 'Payment',
      referenceNo: col.receiptNo,
      month: col.month,
      debit: 0,
      credit: col.amountPaid,
      description: `Fee paid via ${col.paymentMode} (Received by ${col.receivedBy})`,
    });
  }

  entries.sort((a, b) => a.date.localeCompare(b.date));
  db.FeeLedger = entries;

  // Update each FeeDemand status: cash pays previousDue and receipt additionalFee first, then remaining cash covers (currentFee - monthlyDiscount) + otherCharges
  for (const student of db.Students) {
    const summary = computeStudentFeeSummary(db, student);
    const { byMonth: discountByMonth } = computeStudentMonthlyDiscountMap(db, student.id);
    const extraCharges = db.FeeCollection.filter((c) => c.studentId === student.id).reduce(
      (sum, c) => sum + Math.max(0, Number(c.additionalFee || 0)),
      0
    );
    let remainingCash = Math.max(0, summary.totalReceived - summary.previousDue - extraCharges);
    const studentDemands = db.FeeDemand.filter((d) => d.studentId === student.id).sort(
      (a, b) => ACADEMIC_MONTHS_LIST.indexOf(a.month) - ACADEMIC_MONTHS_LIST.indexOf(b.month)
    );
    const remainingMonthDisc = new Map(discountByMonth);
    for (const d of studentDemands) {
      const availDisc = remainingMonthDisc.get(d.month) || 0;
      const discForRow = Math.min(Math.max(0, d.currentFee), availDisc);
      remainingMonthDisc.set(d.month, Math.max(0, availDisc - discForRow));

      const netCharge = Math.max(0, d.currentFee - discForRow) + d.otherCharges;
      if (remainingCash >= netCharge) {
        d.status = 'Paid';
        remainingCash -= netCharge;
      } else if (remainingCash > 0 || discForRow > 0) {
        d.status = 'Partial';
        remainingCash = 0;
      } else {
        d.status = 'Unpaid';
      }
    }
  }
}

export function rebuildExamResults(db: ErpDatabase): void {
  const results: ResultRecord[] = [];
  for (const exam of db.Examinations) {
    const marksForExam = db.Marks.filter((m) => m.examId === exam.id);
    const byStudent = new Map<string, MarkRecord[]>();
    for (const m of marksForExam) {
      const arr = byStudent.get(m.studentId) || [];
      arr.push(m);
      byStudent.set(m.studentId, arr);
    }

    const tempResults: ResultRecord[] = [];
    for (const [studentId, marks] of byStudent.entries()) {
      const student = db.Students.find((s) => s.id === studentId);
      if (!student) continue;
      const totalObtained = marks.reduce((s, m) => s + m.marksObtained, 0);
      const totalMax = marks.reduce((s, m) => s + m.maxMarks, 0);
      const percentage = totalMax > 0 ? Number(((totalObtained / totalMax) * 100).toFixed(2)) : 0;
      const subjectFail = marks.some((m) => {
        const subj = db.Subjects.find((sub) => sub.id === m.subjectId);
        const passThreshold = subj ? subj.passMarks : Math.round(m.maxMarks * 0.35);
        return m.marksObtained < passThreshold;
      });
      const passPct = db.Settings.passPercentage ?? 35;
      tempResults.push({
        id: `RES-${exam.id}-${studentId}`,
        examId: exam.id,
        examName: exam.name,
        studentId,
        admissionNo: student.admissionNo,
        studentName: student.name,
        className: student.className,
        section: student.section,
        totalObtained,
        totalMax,
        percentage,
        grade: subjectFail || percentage < passPct ? 'F' : computeGrade(percentage, db.GradingRules),
        position: 0,
        status: subjectFail || percentage < passPct ? 'Fail' : 'Pass',
      });
    }

    // Compute class-wise rank/position across configured + active classes
    const allClassNames = Array.from(
      new Set([...db.Classes.map((c) => c.name), ...tempResults.map((r) => r.className)])
    );
    for (const cls of allClassNames) {
      const classRes = tempResults
        .filter((r) => r.className === cls)
        .sort((a, b) => b.totalObtained - a.totalObtained);
      classRes.forEach((r, idx) => {
        r.position = idx + 1;
      });
    }
    results.push(...tempResults);
  }
  db.Results = results;
}

export function computeDashboardSummary(db: ErpDatabase): DashboardSummary {
  const activeStudents = db.Students.filter((s) => s.status === 'Active');
  const activeTeachers = db.Teachers.filter((t) => t.status === 'Active');

  // Determine today's date string or latest attendance date
  const todayStr = new Date().toISOString().slice(0, 10);
  let todayAtt = db.StudentAttendance.filter((a) => a.date === todayStr);
  if (todayAtt.length === 0 && db.StudentAttendance.length > 0) {
    const latestDate = db.StudentAttendance.map((a) => a.date).sort().reverse()[0];
    todayAtt = db.StudentAttendance.filter((a) => a.date === latestDate);
  }
  const todayPresentCount = todayAtt.filter((a) => a.status === 'Present').length;
  const todayMarkedCount = todayAtt.length;
  const todayAttendancePct =
    todayMarkedCount > 0 ? Number(((todayPresentCount / todayMarkedCount) * 100).toFixed(1)) : 0;

  let totalFeeDemand = 0;
  let totalFeeReceived = 0;
  let totalApprovedDiscounts = 0;
  let totalFeePending = 0;

  for (const s of db.Students) {
    const summary = computeStudentFeeSummary(db, s);
    totalFeeDemand += summary.totalDemand;
    totalFeeReceived += summary.totalReceived;
    totalApprovedDiscounts += summary.approvedDiscounts;
    totalFeePending += summary.pendingAmount;
  }

  const currentMonthName: AcademicMonth = 'December 2026';
  const currentMonthCollection = db.FeeCollection.filter((c) => c.month === currentMonthName).reduce(
    (sum, c) => sum + c.amountPaid,
    0
  );

  const recentAdmissions = [...db.Students]
    .sort((a, b) => b.admissionDate.localeCompare(a.admissionDate))
    .slice(0, 5);
  const recentTransactions = [...db.FeeCollection]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);
  const upcomingExams = db.Examinations.slice(0, 4);
  const importantNotices = [...db.Notices].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);

  return {
    totalStudents: activeStudents.length,
    totalTeachers: activeTeachers.length,
    totalClasses: db.Classes.length,
    todayAttendancePct,
    todayPresentCount,
    todayMarkedCount,
    totalFeeDemand,
    totalFeeReceived,
    totalApprovedDiscounts,
    totalFeePending,
    currentMonthCollection,
    currentMonthName,
    recentAdmissions,
    recentTransactions,
    upcomingExams,
    importantNotices,
  };
}

export function clearDemoData(db: ErpDatabase): void {
  db.Students = [];
  db.Teachers = [];
  db.Parents = [];
  db.FeeDemand = [];
  db.FeeCollection = [];
  db.FeeLedger = [];
  db.Discounts = [];
  db.StudentAttendance = [];
  db.StaffAttendance = [];
  db.Examinations = [];
  db.Marks = [];
  db.MarksSheets = [];
  db.Results = [];
  db.Salary = [];
  db.Expenses = [];
  db.Income = [];
  db.Notices = [];
  db.Certificates = [];
  db.AdmissionEnquiries = [];
  db.Classes = [];
  db.Sections = [];
  db.Subjects = [];
  db.FeeStructure = [];
  db.ExamSchedules = [];
  db.OnlinePaymentOrders = [];
  db.FeePaymentLinks = [];
  db.WhatsAppLogs = [];
  db.FeeItems = [];
  if (db.Settings) {
    db.Settings.demoDataActive = false;
  }

  const existingAdmins = (db.Users || []).filter((u) => u.role === 'admin');
  if (existingAdmins.length > 0) {
    db.Users = existingAdmins;
  } else {
    db.Users = [
      {
        id: 'USR-ADMIN',
        role: 'admin',
        username: 'admin@dreamacademyhazirhat.edu.in',
        displayName: 'M. H. Choudhury (Administrator)',
        entityId: 'ADMIN',
        mobile: '9864078312',
        passwordHash: '',
        passwordSalt: '',
        active: true,
      },
    ];
  }

  db.AuditLog = [
    {
      id: generateId('LOG'),
      timestamp: new Date().toISOString(),
      userId: 'SYSTEM',
      userRole: 'system',
      action: 'CLEAR_DEMO_DATA',
      module: 'Database',
      details: 'Removed all demo classes, students, teachers, transactions, and sample records. School settings and admin access preserved.',
    },
  ];
}

export function createInitialDatabase(): ErpDatabase {
  const settings: SchoolSettings = {
    schoolName: 'Dream Academy Hazirhat',
    address: 'Khopati Part-II, Hazirhat, South Salmara Mankachar, Assam – 783128',
    session: '2026–2027',
    phone: '+91 98640 78312',
    smsSenderNumber: '+91 98640 78312',
    email: 'office@dreamacademyhazirhat.edu.in',
    principalName: 'M. H. Choudhury',
    receiptPrefix: '',
    udiseCode: '18280304501',
    lastSyncAt: new Date().toISOString(),
  };

  const classes: ClassRecord[] = [];
  const sections: SectionRecord[] = [];
  const subjects: SubjectRecord[] = [];
  const feeStructure: FeeStructureRecord[] = [];

  // Build Administrator account (password unclaimed initially until setup-admin)
  const users: UserAccount[] = [
    {
      id: 'USR-ADMIN',
      role: 'admin',
      username: 'admin@dreamacademyhazirhat.edu.in',
      displayName: 'M. H. Choudhury (Administrator)',
      entityId: 'ADMIN',
      mobile: '9864078312',
      passwordHash: '',
      passwordSalt: '',
      active: true,
    },
  ];

  const auditLog: AuditLogRecord[] = [
    {
      id: 'LOG-001',
      timestamp: new Date().toISOString(),
      userId: 'SYSTEM',
      userRole: 'system',
      action: 'INIT_DATABASE',
      module: 'Database',
      details: 'Initialized clean ERP database schema for Dream Academy Hazirhat (Session 2026–2027).',
    },
  ];

  const db: ErpDatabase = {
    Dashboard: {} as DashboardSummary,
    Students: [],
    Teachers: [],
    Parents: [],
    Classes: classes,
    Sections: sections,
    Subjects: subjects,
    FeeStructure: feeStructure,
    FeeDemand: [],
    FeeCollection: [],
    FeeLedger: [],
    Discounts: [],
    StudentAttendance: [],
    StaffAttendance: [],
    Examinations: [],
    Marks: [],
    Results: [],
    Salary: [],
    Expenses: [],
    Income: [],
    Notices: [],
    Certificates: [],
    Settings: settings,
    Users: users,
    AuditLog: auditLog,
  };

  ensureSetupCatalogs(db);
  rebuildFeeLedgerAndDemandStatuses(db);
  rebuildExamResults(db);
  db.Dashboard = computeDashboardSummary(db);
  return db;
}

export function createBlankSchoolDatabase(params: {
  schoolName: string;
  address: string;
  phone: string;
  email: string;
  principalName: string;
  session: string;
  udiseCode: string;
  adminUsername: string;
  adminDisplayName: string;
  adminMobile: string;
  adminPasswordHash: string;
  adminPasswordSalt: string;
}): ErpDatabase {
  const settings: SchoolSettings = {
    schoolName: params.schoolName.trim(),
    address: params.address.trim() || 'India',
    session: params.session.trim() || '2026–2027',
    phone: params.phone.trim(),
    smsSenderNumber: params.phone.trim(),
    email: params.email.trim(),
    principalName: params.principalName.trim() || 'Principal',
    receiptPrefix: '',
    udiseCode: params.udiseCode.trim(),
    lastSyncAt: new Date().toISOString(),
  };

  const allPermKeys = ERP_PERMISSIONS.map((p) => p.key);
  const users: UserAccount[] = [
    {
      id: 'USR-ADMIN',
      role: 'admin',
      username: params.adminUsername.trim().toLowerCase(),
      displayName: params.adminDisplayName.trim() || `${params.principalName} (Administrator)`,
      entityId: 'ADMIN',
      mobile: params.adminMobile.trim(),
      passwordHash: params.adminPasswordHash,
      passwordSalt: params.adminPasswordSalt,
      active: true,
      isMainAdmin: true,
      permissions: allPermKeys,
    },
  ];

  const db: ErpDatabase = {
    Dashboard: {} as DashboardSummary,
    Students: [],
    Teachers: [],
    Parents: [],
    Classes: [],
    Sections: [],
    Subjects: [],
    FeeStructure: [],
    FeeDemand: [],
    FeeCollection: [],
    FeeLedger: [],
    Discounts: [],
    StudentAttendance: [],
    StaffAttendance: [],
    Examinations: [],
    ExamSchedules: [],
    Marks: [],
    MarksSheets: [],
    Results: [],
    Salary: [],
    Expenses: [],
    Income: [],
    Notices: [],
    Certificates: [],
    AdmissionEnquiries: [],
    DeletedRecords: [],
    Settings: settings,
    Users: users,
    AuditLog: [
      {
        id: 'LOG-001',
        timestamp: new Date().toISOString(),
        userId: 'SYSTEM',
        userRole: 'system',
        action: 'INIT_TENANT_SCHOOL',
        module: 'SaaS',
        details: `Provisioned clean, isolated ERP workspace for ${settings.schoolName}.`,
      },
    ],
  };

  ensureSetupCatalogs(db);
  rebuildFeeLedgerAndDemandStatuses(db);
  rebuildExamResults(db);
  db.Dashboard = computeDashboardSummary(db);
  return db;
}

export function loadDatabase(schoolId?: string): ErpDatabase {
  const targetPath = resolveTenantDbPath(schoolId);
  const targetDir = path.dirname(targetPath);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  if (!fs.existsSync(targetPath)) {
    const activeId = sanitizeSchoolId(schoolId || tenantStorage.getStore() || DEFAULT_SCHOOL_ID);
    if (activeId !== DEFAULT_SCHOOL_ID) {
      throw new Error(`Tenant database not found for school ${activeId}.`);
    }
    const initial = createInitialDatabase();
    saveDatabase(initial, DEFAULT_SCHOOL_ID);
    return initial;
  }
  const raw = fs.readFileSync(targetPath, 'utf8');
  const db = JSON.parse(raw) as ErpDatabase;
  const needsNumericSave =
    db.Settings?.receiptPrefix === 'DAH-REC' ||
    (db.FeeCollection || []).some((c) => !/^\d+$/.test(String(c.receiptNo || ''))) ||
    (db.Students || []).some(
      (s) => !/^\d+$/.test(String(s.admissionNo || '')) || !Number.isInteger(Number(s.rollNo)) || Number(s.rollNo) < 1
    );
  ensureSetupCatalogs(db);
  if (needsNumericSave) {
    saveDatabase(db, schoolId);
  } else {
    rebuildFeeLedgerAndDemandStatuses(db);
    rebuildExamResults(db);
    db.Dashboard = computeDashboardSummary(db);
  }
  return db;
}

export function saveDatabase(db: ErpDatabase, schoolId?: string): void {
  const targetPath = resolveTenantDbPath(schoolId);
  const targetDir = path.dirname(targetPath);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  rebuildFeeLedgerAndDemandStatuses(db);
  rebuildExamResults(db);
  db.Settings.lastSyncAt = new Date().toISOString();
  db.Dashboard = computeDashboardSummary(db);

  const tmpPath = `${targetPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, targetPath);
}

export function appendAudit(
  db: ErpDatabase,
  userId: string,
  userRole: string,
  action: string,
  moduleName: string,
  details: string,
  actorDisplayName?: string,
  actorUsername?: string
): void {
  const actor = db.Users?.find((u) => u.id === userId);
  db.AuditLog.unshift({
    id: generateId('LOG'),
    timestamp: new Date().toISOString(),
    userId,
    userName: actorDisplayName || actor?.displayName || (userId === 'USR-SUPER-ADMIN' ? 'Super Admin' : userRole),
    username: actorUsername || actor?.username || userId,
    userRole,
    action,
    module: moduleName,
    details,
  });
  if (db.AuditLog.length > 500) {
    db.AuditLog = db.AuditLog.slice(0, 500);
  }
}

export function appendDeletedRecord(
  db: ErpDatabase,
  actor: {
    id: string;
    role: string;
    username: string;
    displayName: string;
    impersonatedBySuperAdmin?: boolean;
  },
  entry: {
    module: string;
    recordType: string;
    recordId: string;
    recordTitle: string;
    details: string;
    snapshot?: Record<string, unknown>;
  }
): void {
  if (!Array.isArray(db.DeletedRecords)) {
    db.DeletedRecords = [];
  }
  const resolvedUser = db.Users?.find((u) => u.id === actor.id);
  const deletedByName = actor.impersonatedBySuperAdmin
    ? `${actor.displayName || resolvedUser?.displayName || 'Administrator'} (via Super Admin)`
    : actor.displayName || resolvedUser?.displayName || actor.username || actor.role;

  db.DeletedRecords.unshift({
    id: generateId('DEL'),
    deletedAt: new Date().toISOString(),
    deletedById: actor.id,
    deletedByName,
    deletedByUsername: actor.username || resolvedUser?.username || actor.id,
    deletedByRole: actor.role,
    module: entry.module,
    recordType: entry.recordType,
    recordId: entry.recordId,
    recordTitle: entry.recordTitle,
    details: entry.details,
    snapshot: entry.snapshot,
  });
  if (db.DeletedRecords.length > 1000) {
    db.DeletedRecords = db.DeletedRecords.slice(0, 1000);
  }
}
