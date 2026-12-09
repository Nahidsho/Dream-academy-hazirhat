import { ACADEMIC_MONTHS } from '../types/erp.ts';
import type {
  AcademicMonth,
  DiscountRecord,
  FeeDemandRecord,
  FeeFrequencyRecord,
  FeeItemRecord,
  FeeStructureRecord,
  StudentFeeSummary,
} from '../types/erp.ts';

export interface OptionalFeeLine {
  label: string;
  amount: number;
}

export interface StudentMonthStatus {
  month: AcademicMonth;
  shortLabel: string;
  shortMonthOnly: string;
  tuitionAmount: number;
  discountApplied: number;
  optionalAmount: number;
  optionalItems: OptionalFeeLine[];
  billedAmount: number;
  paidAmount: number;
  balance: number;
  balanceWithoutOptional: number;
  isPaid: boolean;
  isPartial: boolean;
  isBilled: boolean;
}

export interface StudentMonthsBreakdown {
  previousDueRemaining: number;
  months: StudentMonthStatus[];
  unpaidMonths: StudentMonthStatus[];
  paidMonths: StudentMonthStatus[];
}

export function getShortMonthLabel(month: AcademicMonth): string {
  const [name, year] = month.split(' ');
  return `${name.slice(0, 3)} ${year.slice(-2)}`;
}

export function getShortMonthOnly(month: AcademicMonth): string {
  return month.split(' ')[0].slice(0, 3);
}

export function getStudentMonthsBreakdown(
  summary: StudentFeeSummary,
  feeDemands: FeeDemandRecord[],
  feeStructure: FeeStructureRecord[],
  feeItems: FeeItemRecord[] = [],
  feeFrequencies: FeeFrequencyRecord[] = [],
  discounts: DiscountRecord[] = []
): StudentMonthsBreakdown {
  const student = summary.student;
  const studentDemands = feeDemands.filter((d) => d.studentId === student.id);
  const fsRow = feeStructure.find((f) => f.className === student.className);
  const classFeeItems = feeItems.filter(
    (item) => item.active && (item.className === 'All' || item.className === student.className)
  );

  // Split active configured fee items into monthly tuition vs periodic/optional fee heads
  const monthlyConfiguredItems = classFeeItems.filter((item) => {
    const freq = feeFrequencies.find((f) => f.id === item.frequencyId);
    const isMonthlyFreq = freq ? freq.monthsPerYear >= 12 : /monthly/i.test(item.frequencyName);
    return item.feeHeadId === 'FH-TUI' || (isMonthlyFreq && /tuition|monthly/i.test(item.feeHeadName));
  });

  const optionalConfiguredItems = classFeeItems.filter(
    (item) => !monthlyConfiguredItems.some((m) => m.id === item.id)
  );

  // Discounts apply ONLY to Monthly Tuition Fees, NEVER to Previous Due (Old Balance) or Optional/Exam charges
  const previousDueRemaining = Math.max(0, summary.previousDue - summary.totalReceived);
  let remainingCashCredit = Math.max(0, summary.totalReceived - summary.previousDue);

  // First compute base monthly amounts per month so discounts can be allocated strictly to Monthly Tuition
  const baseMonths = ACADEMIC_MONTHS.map((month, idx) => {
    const demand = studentDemands.find((d) => d.month === month);

    const configuredMonthlySum = monthlyConfiguredItems.reduce((sum, item) => sum + item.amount, 0);
    const fallbackTuition =
      student.customMonthlyFee !== null && student.customMonthlyFee !== undefined
        ? student.customMonthlyFee
        : fsRow && fsRow.tuitionFee > 0
        ? fsRow.tuitionFee
        : configuredMonthlySum;

    const monthOptionalItems: OptionalFeeLine[] = [];

    if (optionalConfiguredItems.length > 0) {
      for (const item of optionalConfiguredItems) {
        const freq = feeFrequencies.find((f) => f.id === item.frequencyId);
        const applies = freq
          ? freq.applicableMonths.length > 0
            ? freq.applicableMonths.includes(month)
            : idx === 0
          : /monthly/i.test(item.frequencyName) || idx === 0;
        if (applies && item.amount > 0) {
          monthOptionalItems.push({ label: item.feeHeadName, amount: item.amount });
        }
      }
    } else if (fsRow) {
      if (fsRow.computerLibraryFee > 0) {
        monthOptionalItems.push({ label: 'Computer & Library Fee', amount: fsRow.computerLibraryFee });
      }
      if (fsRow.otherCharges > 0) {
        monthOptionalItems.push({ label: 'Other Charges', amount: fsRow.otherCharges });
      }
    }

    const tuitionAmount = demand ? demand.currentFee : fallbackTuition;
    let optionalAmount = demand
      ? demand.otherCharges
      : monthOptionalItems.reduce((sum, item) => sum + item.amount, 0);

    const listedOptionalSum = monthOptionalItems.reduce((sum, item) => sum + item.amount, 0);
    if (demand && demand.otherCharges > listedOptionalSum) {
      const diff = demand.otherCharges - listedOptionalSum;
      if (fsRow && fsRow.examFee === diff) {
        monthOptionalItems.push({ label: 'Exam Fee', amount: diff });
      } else if (fsRow && fsRow.admissionFee === diff) {
        monthOptionalItems.push({ label: 'Admission Fee', amount: diff });
      } else {
        monthOptionalItems.push({ label: 'Exam / Other Fee', amount: diff });
      }
    } else if (demand && demand.otherCharges === 0) {
      monthOptionalItems.length = 0;
      optionalAmount = 0;
    }

    return {
      month,
      demand,
      tuitionAmount,
      optionalAmount,
      monthOptionalItems,
    };
  });

  // Allocate approved discounts strictly to monthly tuition fees
  const monthDiscountMap = new Map<AcademicMonth, number>();
  const studentApprovedDiscounts = discounts.filter(
    (d) => d.studentId === student.id && d.status === 'Approved'
  );

  if (studentApprovedDiscounts.length > 0) {
    const baseTuitionMap = new Map<AcademicMonth, number>();
    const tuitionAvail = new Map<AcademicMonth, number>();
    for (const bm of baseMonths) {
      const base = Math.max(0, bm.tuitionAmount);
      baseTuitionMap.set(bm.month, base);
      tuitionAvail.set(bm.month, base);
      monthDiscountMap.set(bm.month, 0);
    }

    for (const disc of studentApprovedDiscounts) {
      if (ACADEMIC_MONTHS.includes(disc.month as AcademicMonth)) {
        const m = disc.month as AcademicMonth;
        const avail = tuitionAvail.get(m) || 0;
        const base = baseTuitionMap.get(m) || 0;
        const targetDisc =
          disc.discountMode === 'percentage' && disc.discountValue && disc.discountValue > 0
            ? Math.round((base * disc.discountValue) / 100)
            : Math.max(0, disc.amount);
        const applied = Math.min(targetDisc, avail);
        tuitionAvail.set(m, avail - applied);
        monthDiscountMap.set(m, (monthDiscountMap.get(m) || 0) + applied);
      }
    }

    for (const disc of studentApprovedDiscounts) {
      if (!ACADEMIC_MONTHS.includes(disc.month as AcademicMonth)) {
        if (disc.discountMode === 'percentage' && disc.discountValue && disc.discountValue > 0) {
          for (const bm of baseMonths) {
            const avail = tuitionAvail.get(bm.month) || 0;
            if (avail <= 0) continue;
            const base = baseTuitionMap.get(bm.month) || 0;
            const targetDisc = Math.round((base * disc.discountValue) / 100);
            const applied = Math.min(targetDisc, avail);
            if (applied > 0) {
              tuitionAvail.set(bm.month, avail - applied);
              monthDiscountMap.set(bm.month, (monthDiscountMap.get(bm.month) || 0) + applied);
            }
          }
        } else if (disc.perMonthAmount && disc.perMonthAmount > 0) {
          for (const bm of baseMonths) {
            const avail = tuitionAvail.get(bm.month) || 0;
            if (avail <= 0) continue;
            const applied = Math.min(disc.perMonthAmount, avail);
            if (applied > 0) {
              tuitionAvail.set(bm.month, avail - applied);
              monthDiscountMap.set(bm.month, (monthDiscountMap.get(bm.month) || 0) + applied);
            }
          }
        } else {
          let pool = Math.max(0, disc.amount);
          for (const bm of baseMonths) {
            if (pool <= 0) break;
            const avail = tuitionAvail.get(bm.month) || 0;
            if (avail <= 0) continue;
            const applied = Math.min(pool, avail);
            tuitionAvail.set(bm.month, avail - applied);
            monthDiscountMap.set(bm.month, (monthDiscountMap.get(bm.month) || 0) + applied);
            pool -= applied;
          }
        }
      }
    }
  } else if (summary.approvedDiscounts > 0) {
    let pool = summary.approvedDiscounts;
    for (const bm of baseMonths) {
      if (pool <= 0) break;
      const applied = Math.min(pool, Math.max(0, bm.tuitionAmount));
      monthDiscountMap.set(bm.month, applied);
      pool -= applied;
    }
  }

  const months: StudentMonthStatus[] = baseMonths.map((bm) => {
    const discountApplied = Math.min(bm.tuitionAmount, monthDiscountMap.get(bm.month) || 0);
    const netTuition = Math.max(0, bm.tuitionAmount - discountApplied);
    const billedAmount = netTuition + bm.optionalAmount;
    const paidAmount = Math.min(billedAmount, remainingCashCredit);
    remainingCashCredit = Math.max(0, remainingCashCredit - paidAmount);
    const balance = Math.max(0, billedAmount - paidAmount);
    const balanceWithoutOptional = Math.max(0, netTuition - Math.min(netTuition, paidAmount));

    return {
      month: bm.month,
      shortLabel: getShortMonthLabel(bm.month),
      shortMonthOnly: getShortMonthOnly(bm.month),
      tuitionAmount: bm.tuitionAmount,
      discountApplied,
      optionalAmount: bm.optionalAmount,
      optionalItems: bm.monthOptionalItems,
      billedAmount,
      paidAmount,
      balance,
      balanceWithoutOptional,
      isPaid: balance === 0 && (billedAmount > 0 || bm.tuitionAmount > 0 || bm.demand !== undefined),
      isPartial: (paidAmount > 0 || discountApplied > 0) && balance > 0,
      isBilled: Boolean(bm.demand),
    };
  });

  return {
    previousDueRemaining,
    months,
    unpaidMonths: months.filter((m) => !m.isPaid),
    paidMonths: months.filter((m) => m.isPaid),
  };
}
