import {
  ACADEMIC_MONTHS_LIST,
  computeStudentFeeSummary,
  generateId,
  rebuildExamResults,
  rebuildFeeLedgerAndDemandStatuses,
} from './db.ts';
import type {
  AcademicMonth,
  DiscountRecord,
  ErpDatabase,
  FeeCollectionRecord,
  FeeDemandRecord,
  ParentRecord,
  StudentRecord,
  SubjectRecord,
  TeacherRecord,
  UserAccount,
} from '../src/types/erp.ts';

export interface SeedDemoOptions {
  mode?: 'all_classes' | 'single_class';
  className?: string;
  studentsPerClass?: number;
  actorName?: string;
  maxAllowedNewStudents?: number;
}

export interface SeedDemoResult {
  seededStudentsCount: number;
  seededClasses: string[];
}

export function seedClassWiseDemoData(
  db: ErpDatabase,
  options: SeedDemoOptions = {}
): SeedDemoResult {
  const mode = options.mode === 'single_class' ? 'single_class' : 'all_classes';
  const perClassRequested = Math.max(1, Math.min(15, Number(options.studentsPerClass) || 3));
  const actorName = options.actorName || db.Settings?.principalName || 'Administrator';
  let remainingSlots = Math.max(0, options.maxAllowedNewStudents ?? 10000);

  const defaultClassNames = [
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

  // 1. Ensure Teachers exist if empty
  if (!Array.isArray(db.Teachers)) db.Teachers = [];
  if (db.Teachers.length === 0) {
    const baseTeachers: TeacherRecord[] = [
      {
        id: generateId('TCH'),
        staffCode: 'TCH-001',
        name: 'M. H. Choudhury',
        designation: 'Principal & Senior Teacher',
        qualification: 'M.Sc., B.Ed.',
        subjectSpecialty: 'Mathematics',
        assignedClass: 'Class VIII',
        mobile: '9864078312',
        email: 'principal@dreamacademyhazirhat.edu.in',
        joiningDate: '2026-01-10',
        basicSalary: 25000,
        allowances: 2000,
        bankAccount: 'SBI-38920192831',
        status: 'Active',
      },
      {
        id: generateId('TCH'),
        staffCode: 'TCH-002',
        name: 'Sultana Parbin',
        designation: 'Assistant Teacher',
        qualification: 'M.A., D.El.Ed.',
        subjectSpecialty: 'English & Assamese',
        assignedClass: 'Class VII',
        mobile: '9508033106',
        email: 'sultana@dreamacademyhazirhat.edu.in',
        joiningDate: '2026-02-01',
        basicSalary: 16000,
        allowances: 1000,
        bankAccount: 'UBI-59820192832',
        status: 'Active',
      },
      {
        id: generateId('TCH'),
        staffCode: 'TCH-003',
        name: 'Anisur Rahman',
        designation: 'Primary Teacher',
        qualification: 'B.A., D.El.Ed.',
        subjectSpecialty: 'General Science & EVS',
        assignedClass: 'Nursery',
        mobile: '9706541209',
        email: 'anisur@dreamacademyhazirhat.edu.in',
        joiningDate: '2026-02-15',
        basicSalary: 14500,
        allowances: 800,
        bankAccount: 'SBI-44109283112',
        status: 'Active',
      },
    ];
    db.Teachers.push(...baseTeachers);
    if (!Array.isArray(db.Users)) db.Users = [];
    for (const tch of baseTeachers) {
      const exists = db.Users.some((u) => u.role === 'teacher' && u.entityId === tch.id);
      if (!exists) {
        db.Users.push({
          id: `USR-${tch.id}`,
          role: 'teacher',
          username: tch.staffCode,
          displayName: tch.name,
          entityId: tch.id,
          mobile: tch.mobile,
          passwordHash: '',
          passwordSalt: '',
          active: true,
        });
      }
    }
  }

  // 2. Ensure Classes, Sections, and Subjects exist when empty
  if (!Array.isArray(db.Classes)) db.Classes = [];
  if (!Array.isArray(db.Sections)) db.Sections = [];
  if (!Array.isArray(db.Subjects)) db.Subjects = [];

  if (db.Classes.length === 0) {
    defaultClassNames.forEach((clsName, idx) => {
      const matchedTeacher =
        db.Teachers.find((t) => t.assignedClass === clsName) || db.Teachers[idx % Math.max(1, db.Teachers.length)];
      db.Classes.push({
        id: generateId('CLS'),
        name: clsName,
        order: idx + 1,
        classTeacherId: matchedTeacher?.id || '',
        monthlyCapacity: 40,
      });
    });
  }

  const orderedClasses = [...db.Classes].sort((a, b) => a.order - b.order).map((c) => c.name);
  const targetClasses =
    mode === 'single_class' && options.className && options.className.trim()
      ? [options.className.trim()]
      : orderedClasses;

  if (db.Sections.length === 0) {
    orderedClasses.forEach((clsName, idx) => {
      db.Sections.push({
        id: generateId('SEC'),
        className: clsName,
        name: 'A',
      });
      if (idx >= 3) {
        db.Sections.push({
          id: generateId('SEC'),
          className: clsName,
          name: 'B',
        });
      }
    });
  }

  if (db.Subjects.length === 0) {
    const coreSubjects: { name: string; code: string; minIdx: number }[] = [
      { name: 'English', code: 'ENG', minIdx: 0 },
      { name: 'Mathematics', code: 'MATH', minIdx: 0 },
      { name: 'Assamese', code: 'ASM', minIdx: 0 },
      { name: 'General Science / EVS', code: 'SCI', minIdx: 2 },
      { name: 'Social Studies', code: 'SST', minIdx: 4 },
    ];
    orderedClasses.forEach((clsName, idx) => {
      coreSubjects.forEach((subj) => {
        if (idx >= subj.minIdx) {
          db.Subjects.push({
            id: generateId('SUB'),
            className: clsName,
            name: subj.name,
            code: `${subj.code}-${idx + 1}`,
            maxMarks: 100,
            passMarks: 35,
          });
        }
      });
    });
  }

  const boyNames = [
    ['NURSHAHID ISLAM', 'ROFIKUL ISLAM', 'AMINA BEGUM'],
    ['MIZANUR ALOM', 'JOYNAL ABEDIN', 'RAHIMA KHATUN'],
    ['MD EMRAN HUSSAIN', 'TALEB ALI', 'JAHANARA BEGUM'],
    ['RAFIQUL HOQUE', 'ABDUL KADER', 'HALIMA BEGUM'],
    ['ARIFUL ISLAM', 'MOZAMMEL HOQUE', 'SAHIDA KHATUN'],
    ['TANVIR AHMED', 'ZAKIR HUSSAIN', 'NAZMA BEGUM'],
    ['SAHIDUL ISLAM', 'HASEN ALI', 'MOMOTAJ BEGUM'],
    ['RIYAZ UDDIN', 'SHAH ALOM', 'FARIDA KHATUN'],
    ['TOUFIK AHMED', 'ISMAIL HOQUE', 'RUKSANA BEGUM'],
    ['FARHAN ALI', 'KAMRUL ISLAM', 'HASINA BEGUM'],
  ] as const;

  const girlNames = [
    ['SHEIKH JENIFA WAHIDA', 'IRSHAD HUSSAIN SHEIKH', 'NASIMA BEGUM'],
    ['TASLIMA KHATUN', 'NURUL ISLAM', 'ROKEYA BEGUM'],
    ['NAFISA BEGUM', 'SAFIQUL ALOM', 'ANOWARA KHATUN'],
    ['SUMIYA AKHTAR', 'ASHRAFUL HOQUE', 'REHANA BEGUM'],
    ['AYESHA SIDDIKA', 'MIZANUR RAHMAN', 'SALMA KHATUN'],
    ['TANIA PARVIN', 'FIROZ AHMED', 'SHAMIMA BEGUM'],
    ['FARZANA YESMIN', 'MAJIBUR RAHMAN', 'ASMA KHATUN'],
    ['SABINA YASMIN', 'KHALILUR RAHMAN', 'MONOWARA BEGUM'],
  ] as const;

  const localities = [
    'Khopati Part-II, Hazirhat',
    'Hazirhat South',
    'Khopati Part-I',
    'Mankachar Road, Hazirhat',
    'Fulerchar Bazar',
    'Sukhchar Chariali',
  ];

  let maxAdmNum = db.Students.reduce((max, s) => {
    const n = Number(String(s.admissionNo || '').replace(/\D/g, ''));
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);

  let maxReceiptNum = db.FeeCollection.reduce((max, c) => {
    const m = /(\d+)$/.exec(c.receiptNo);
    const n = m ? Number(m[1]) : 1000;
    return n > max ? n : max;
  }, 1000);

  const todayStr = new Date().toISOString().slice(0, 10);
  let seededStudentsCount = 0;
  const seededClasses: string[] = [];
  let nameCounter = db.Students.length;

  const defaultTuitionForClass = (clsName: string, clsIndex: number): number => {
    const lower = clsName.toLowerCase();
    if (/nursery|lkg|ukg|kg|prep/.test(lower)) return 400;
    if (/class i$|class ii$|class 1$|class 2$/.test(lower)) return 450;
    if (/class iii|class iv|class v|class 3|class 4|class 5/.test(lower)) return 500;
    if (/class vi|class vii|class 6|class 7/.test(lower)) return 550;
    if (/class viii|class ix|class x|class 8|class 9|class 10/.test(lower)) return 600;
    return 400 + Math.min(4, Math.floor(clsIndex / 2)) * 50;
  };

  const newlySeededStudents: { student: StudentRecord; tuitionFee: number }[] = [];

  for (const clsName of targetClasses) {
    if (remainingSlots <= 0) break;
    const clsIdx = Math.max(0, orderedClasses.indexOf(clsName));
    const countForClass = Math.min(perClassRequested, remainingSlots);
    if (countForClass <= 0) break;

    let fsRow = db.FeeStructure.find((f) => f.className === clsName);
    if (!fsRow) {
      fsRow = {
        id: generateId('FS'),
        className: clsName,
        tuitionFee: defaultTuitionForClass(clsName, clsIdx),
        admissionFee: 500,
        examFee: 200,
        computerLibraryFee: 0,
        otherCharges: 0,
      };
      db.FeeStructure.push(fsRow);
    } else if (fsRow.tuitionFee <= 0) {
      fsRow.tuitionFee = defaultTuitionForClass(clsName, clsIdx);
      if (fsRow.examFee <= 0) fsRow.examFee = 200;
    }

    const classSections = (db.Sections || []).filter((sec) => sec.className === clsName).map((sec) => sec.name);
    const secPool = classSections.length > 0 ? classSections : ['A'];
    const currentMaxRoll = db.Students.filter((s) => s.className === clsName).reduce(
      (m, s) => Math.max(m, s.rollNo || 0),
      0
    );

    const birthYear = Math.min(2023, Math.max(2011, 2022 - clsIdx));
    let firstStudentInClass: StudentRecord | null = null;

    for (let i = 0; i < countForClass; i++) {
      maxAdmNum += 1;
      nameCounter += 1;
      const isFemale = i % 2 === 1;
      const tuple = isFemale
        ? girlNames[(nameCounter + i) % girlNames.length]
        : boyNames[(nameCounter + i) % boyNames.length];

      const section = secPool[i % secPool.length];
      const rollNo = currentMaxRoll + i + 1;
      const stuId = generateId('STU');
      const parId = generateId('PAR');
      const mobileSuffix = String(100000 + ((maxAdmNum * 7919) % 899999)).padStart(6, '0');
      const mobile = `9864${mobileSuffix}`;
      const prevDue = i === 0 ? 300 : i === 2 ? 500 : 0;

      const studentObj: StudentRecord = {
        id: stuId,
        admissionNo: String(maxAdmNum),
        name: tuple[0],
        dob: `${birthYear}-${String(((i * 3) % 9) + 1).padStart(2, '0')}-${String(10 + ((i * 5) % 15)).padStart(2, '0')}`,
        gender: isFemale ? 'Female' : 'Male',
        fatherName: tuple[1],
        motherName: tuple[2],
        mobile,
        address: localities[(clsIdx + i) % localities.length],
        className: clsName,
        section,
        rollNo,
        admissionDate: '2026-04-02',
        previousSchool: clsIdx <= 2 ? 'Anganwadi / Home' : 'Hazirhat Primary School',
        aadhaarNo: `987654${String(100000 + maxAdmNum).slice(-6)}`,
        penNo: `PEN261828${String(maxAdmNum).padStart(4, '0')}`,
        photoUrl: isFemale
          ? '/src/assets/images/student_avatar_girl_1796222289089.jpg'
          : '/src/assets/images/student_avatar_boy_1796222287624.jpg',
        documents: ['Birth Certificate', 'Aadhaar Card'],
        previousDue: prevDue,
        customMonthlyFee: null,
        isRte: false,
        status: 'Active',
        parentId: parId,
      };

      db.Students.push(studentObj);
      db.Parents.push({
        id: parId,
        fatherName: tuple[1],
        motherName: tuple[2],
        mobile,
        address: studentObj.address,
        studentIds: [stuId],
      });

      if (!Array.isArray(db.Users)) db.Users = [];
      db.Users.push({
        id: `USR-${stuId}`,
        role: 'student',
        username: studentObj.admissionNo,
        displayName: studentObj.name,
        entityId: stuId,
        mobile: studentObj.mobile,
        passwordHash: '',
        passwordSalt: '',
        active: true,
      });
      db.Users.push({
        id: `USR-${parId}`,
        role: 'parent',
        username: studentObj.mobile,
        displayName: `${tuple[1]} (Parent)`,
        entityId: parId,
        mobile: studentObj.mobile,
        passwordHash: '',
        passwordSalt: '',
        active: true,
      });

      // Generate 9 months of FeeDemands (April 2026 – December 2026)
      ACADEMIC_MONTHS_LIST.slice(0, 9).forEach((m, mIdx) => {
        const examExtra = (mIdx === 3 || mIdx === 6) && fsRow!.examFee > 0 ? fsRow!.examFee : 0;
        db.FeeDemand.push({
          id: generateId('DEM'),
          studentId: stuId,
          admissionNo: studentObj.admissionNo,
          studentName: studentObj.name,
          className: studentObj.className,
          section: studentObj.section,
          month: m,
          previousDue: mIdx === 0 ? prevDue : 0,
          currentFee: fsRow!.tuitionFee,
          otherCharges: examExtra,
          totalDemand: fsRow!.tuitionFee + examExtra,
          status: 'Unpaid',
          generatedAt: '2026-04-01T00:00:00.000Z',
        });
      });

      // Mark sample attendance entry for today
      db.StudentAttendance.push({
        id: generateId('ATT'),
        date: todayStr,
        className: clsName,
        section,
        studentId: stuId,
        studentName: studentObj.name,
        status: i % 5 === 4 ? 'Absent' : 'Present',
        markedBy: actorName,
      });

      if (!firstStudentInClass) firstStudentInClass = studentObj;
      newlySeededStudents.push({ student: studentObj, tuitionFee: fsRow.tuitionFee });
      seededStudentsCount += 1;
      remainingSlots -= 1;
    }

    // Issue 1 sample FeeCollection receipt for the first newly seeded student in this class
    if (firstStudentInClass) {
      maxReceiptNum = Math.max(1001, maxReceiptNum + 1);
      const monthlyTotal = fsRow.tuitionFee * 3;
      const paidTotal = firstStudentInClass.previousDue + monthlyTotal;
      db.FeeCollection.push({
        id: generateId('COL'),
        receiptNo: String(maxReceiptNum),
        idempotencyKey: generateId('TXN'),
        studentId: firstStudentInClass.id,
        admissionNo: firstStudentInClass.admissionNo,
        studentName: firstStudentInClass.name,
        className: clsName,
        month: 'Apr 2026, May 2026, Jun 2026',
        monthCountLabel: 'Apr May Jun ( 3 Months)',
        particulars: [
          ...(firstStudentInClass.previousDue > 0
            ? [{ label: 'Old Balance', amount: firstStudentInClass.previousDue }]
            : []),
          { label: 'Monthly Fee', amount: monthlyTotal },
        ],
        totalFeeSnapshot: paidTotal,
        discountSnapshot: 0,
        balanceSnapshot: 0,
        amountPaid: paidTotal,
        paymentMode: 'Cash',
        paymentDate: '2026-06-10',
        receivedBy: actorName,
        remarks: `Class-wise demo receipt (${clsName})`,
        createdAt: new Date().toISOString(),
      });
    }

    seededClasses.push(clsName);
  }

  // 3. Seed sample Fixed & Percentage Monthly Fee Discounts if none exist
  if (!Array.isArray(db.Discounts)) db.Discounts = [];
  if (db.Discounts.length === 0 && newlySeededStudents.length >= 2) {
    const s1 = newlySeededStudents[1];
    db.Discounts.push({
      id: generateId('DSC'),
      studentId: s1.student.id,
      studentName: s1.student.name,
      className: s1.student.className,
      month: 'Annual',
      concessionType: 'Sibling Scholarship (25% / mo)',
      discountMode: 'percentage',
      discountValue: 25,
      perMonthAmount: Math.round((s1.tuitionFee * 25) / 100),
      amount: Math.round((s1.tuitionFee * 25) / 100) * 9,
      approvedBy: actorName,
      status: 'Approved',
      createdAt: new Date().toISOString(),
    });

    if (newlySeededStudents.length >= 3) {
      const s2 = newlySeededStudents[2];
      const fixedPerMonth = Math.min(150, s2.tuitionFee);
      db.Discounts.push({
        id: generateId('DSC'),
        studentId: s2.student.id,
        studentName: s2.student.name,
        className: s2.student.className,
        month: 'Annual',
        concessionType: `Merit Fixed Concession (₹${fixedPerMonth}/mo)`,
        discountMode: 'fixed',
        discountValue: fixedPerMonth,
        perMonthAmount: fixedPerMonth,
        amount: fixedPerMonth * 9,
        approvedBy: actorName,
        status: 'Approved',
        createdAt: new Date().toISOString(),
      });
    }

    if (newlySeededStudents.length >= 4) {
      const s3 = newlySeededStudents[3];
      const targetMonth: AcademicMonth = 'July 2026';
      db.Discounts.push({
        id: generateId('DSC'),
        studentId: s3.student.id,
        studentName: s3.student.name,
        className: s3.student.className,
        month: targetMonth,
        concessionType: 'Single Month Fee Waiver (50%)',
        discountMode: 'percentage',
        discountValue: 50,
        amount: Math.round((s3.tuitionFee * 50) / 100),
        approvedBy: actorName,
        status: 'Approved',
        createdAt: new Date().toISOString(),
      });
    }
  }

  // 4. Seed sample Notices, Enquiries, Income, Expenses, Salary, and Examination if empty
  if (!Array.isArray(db.Notices)) db.Notices = [];
  if (db.Notices.length === 0) {
    db.Notices.push(
      {
        id: generateId('NTC'),
        title: 'Academic Session 2026–2027 Fee Schedule & Concession Window',
        body: 'Parents are requested to clear monthly tuition fees by the 10th of each month. Merit and sibling fee concessions (fixed or percentage) can be availed at the school office.',
        audience: 'All',
        priority: 'Important',
        date: todayStr,
        publishedBy: actorName,
      },
      {
        id: generateId('NTC'),
        title: 'First Unit Assessment Schedule Published',
        body: 'First Unit Test for Classes I to VIII starts next month. Students should collect their admit cards after clearing pending dues.',
        audience: 'Parents',
        priority: 'Normal',
        date: todayStr,
        publishedBy: actorName,
      }
    );
  }

  if (!Array.isArray(db.AdmissionEnquiries)) db.AdmissionEnquiries = [];
  if (db.AdmissionEnquiries.length === 0) {
    db.AdmissionEnquiries.push(
      {
        id: generateId('ENQ'),
        enquiryNo: 'ENQ-101',
        studentName: 'ARMAN ALI',
        fatherName: 'SAJID ALI',
        className: orderedClasses[3] || 'Class I',
        mobile: '9864112233',
        address: 'Hazirhat South',
        previousSchool: 'Little Star Kindergarten',
        notes: 'Demo enquiry — can be cleared anytime',
        status: 'Pending',
        paymentStatus: 'Free',
        createdAt: new Date().toISOString(),
      },
      {
        id: generateId('ENQ'),
        enquiryNo: 'ENQ-102',
        studentName: 'MEHZABIN KHATUN',
        fatherName: 'RAFIQUL HOQUE',
        className: orderedClasses[0] || 'Nursery',
        mobile: '9864223344',
        address: 'Khopati Part-II',
        previousSchool: 'Home',
        notes: 'Demo enquiry — parent contacted',
        status: 'Contacted',
        paymentStatus: 'Free',
        createdAt: new Date().toISOString(),
      }
    );
  }

  if (!Array.isArray(db.Income)) db.Income = [];
  if (db.Income.length === 0) {
    db.Income.push({
      id: generateId('INC'),
      referenceNo: 'INC-1001',
      date: todayStr,
      source: 'Uniform & Books Counter',
      description: 'Demo sample miscellaneous school counter income',
      amount: 4500,
    });
  }

  if (!Array.isArray(db.Expenses)) db.Expenses = [];
  if (db.Expenses.length === 0) {
    db.Expenses.push(
      {
        id: generateId('EXP'),
        voucherNo: 'VCH-1001',
        date: todayStr,
        category: 'Stationery & Printing',
        description: 'Demo chalk, register books & exam sheet printing',
        amount: 2200,
        paidTo: 'Hazirhat Book Depot',
        paymentMode: 'Cash',
      },
      {
        id: generateId('EXP'),
        voucherNo: 'VCH-1002',
        date: todayStr,
        category: 'Electricity & Utilities',
        description: 'Demo monthly campus electricity bill',
        amount: 1850,
        paidTo: 'APDCL Hazirhat',
        paymentMode: 'UPI',
      }
    );
  }

  if (!Array.isArray(db.Salary)) db.Salary = [];
  if (db.Salary.length === 0 && db.Teachers.length > 0) {
    const t = db.Teachers[0];
    const net = t.basicSalary + t.allowances;
    db.Salary.push({
      id: generateId('SAL'),
      receiptNo: 'SAL-1001',
      month: 'May 2026',
      teacherId: t.id,
      teacherName: t.name,
      designation: t.designation,
      basicSalary: t.basicSalary,
      allowances: t.allowances,
      deductions: 0,
      netPayable: net,
      paidAmount: net,
      paidDate: '2026-06-02',
      paymentMode: 'Bank Transfer',
      status: 'Paid',
    });
  }

  if (!Array.isArray(db.Examinations)) db.Examinations = [];
  if (db.Examinations.length === 0) {
    const examId = generateId('EXM');
    db.Examinations.push({
      id: examId,
      name: 'First Unit Test 2026',
      session: db.Settings?.session || '2026–2027',
      startDate: '2026-07-15',
      endDate: '2026-07-22',
      status: 'Published',
    });

    const sampleStudents = newlySeededStudents.slice(0, 6);
    sampleStudents.forEach(({ student }, sIdx) => {
      const clsSubjects: SubjectRecord[] = db.Subjects.filter((s) => s.className === student.className).slice(0, 3);
      clsSubjects.forEach((subj, subjIdx) => {
        db.Marks.push({
          id: generateId('MRK'),
          examId,
          studentId: student.id,
          className: student.className,
          subjectId: subj.id,
          subjectName: subj.name,
          marksObtained: Math.min(subj.maxMarks, 68 + ((sIdx * 7 + subjIdx * 5) % 28)),
          maxMarks: subj.maxMarks,
          isAbsent: false,
        });
      });
    });
  }

  const examSchedules = (db.ExamSchedules = Array.isArray(db.ExamSchedules) ? db.ExamSchedules : []);
  if (examSchedules.length === 0 && db.Examinations.length > 0) {
    const primaryExam = db.Examinations[0];
    const routineDates: { date: string; dateLabel: string; slotByOrder: (idx: number) => { firstMeeting: string; secondMeeting: string } }[] = [
      {
        date: '2026-07-15',
        dateLabel: '15 Jul 2026',
        slotByOrder: (idx) => ({
          firstMeeting: 'English',
          secondMeeting: idx >= 3 ? 'Drawing / Reading' : 'Oral Rhymes',
        }),
      },
      {
        date: '2026-07-17',
        dateLabel: '17 Jul 2026',
        slotByOrder: (idx) => ({
          firstMeeting: 'Mathematics',
          secondMeeting: idx >= 4 ? 'General Knowledge' : '---',
        }),
      },
      {
        date: '2026-07-19',
        dateLabel: '19 Jul 2026',
        slotByOrder: () => ({
          firstMeeting: 'Assamese',
          secondMeeting: '---',
        }),
      },
      {
        date: '2026-07-21',
        dateLabel: '21 Jul 2026',
        slotByOrder: (idx) => ({
          firstMeeting: idx >= 2 ? 'General Science / EVS' : 'Oral & Writing Practice',
          secondMeeting: idx >= 4 ? 'Social Studies' : '---',
        }),
      },
    ];

    routineDates.forEach((rd) => {
      const classesMap: Record<string, { firstMeeting: string; secondMeeting: string }> = {};
      orderedClasses.forEach((clsName, idx) => {
        classesMap[clsName] = rd.slotByOrder(idx);
      });
      examSchedules.push({
        id: generateId('EXS'),
        examId: primaryExam.id,
        examName: primaryExam.name,
        date: rd.date,
        dateLabel: rd.dateLabel,
        classes: classesMap,
      });
    });
  }

  if (db.Settings) {
    db.Settings.demoDataActive = true;
  }

  return { seededStudentsCount, seededClasses };
}

export function seedClassEightDemoData(db: ErpDatabase): void {
  // Clear any existing students, parents, teachers, and demands to ensure clean consistency
  db.Students = [];
  db.Parents = [];
  db.Teachers = [];
  db.FeeDemand = [];
  db.FeeCollection = [];
  db.Discounts = [];
  db.StudentAttendance = [];
  db.Examinations = [];
  db.Marks = [];
  db.Results = [];

  // Update Class VIII FeeStructure
  const fsEight = db.FeeStructure.find((f) => f.className === 'Class VIII');
  if (fsEight) {
    fsEight.tuitionFee = 600;
    fsEight.admissionFee = 500;
    fsEight.examFee = 200;
    fsEight.computerLibraryFee = 100;
    fsEight.otherCharges = 0;
  }

  // 12 Students exactly from user's live system screenshot
  const rawStudents: {
    id: string;
    admissionNo: string;
    name: string;
    fatherName: string;
    mobile: string;
    rollNo: number;
    previousDue: number;
    isRte: boolean;
    gender: 'Male' | 'Female';
    paidAmount: number;
  }[] = [
    {
      id: 'STU-002',
      admissionNo: '2',
      name: 'NURSHAHID ISLAM',
      fatherName: 'ROFIKUL ISLAM',
      mobile: '6000293917',
      rollNo: 1,
      previousDue: 300,
      isRte: false,
      gender: 'Male',
      paidAmount: 3500,
    },
    {
      id: 'STU-003',
      admissionNo: '3',
      name: 'MIZANUR ALOM',
      fatherName: 'JOYNAL ABEDIN',
      mobile: '6003964815',
      rollNo: 2,
      previousDue: 100,
      isRte: true,
      gender: 'Male',
      paidAmount: 700,
    },
    {
      id: 'STU-006',
      admissionNo: '6',
      name: 'SHEIKH JENIFA WAHIDA',
      fatherName: 'IRSHAD HUSSAIN SHEIKH',
      mobile: '9957237543',
      rollNo: 5,
      previousDue: 1300,
      isRte: false,
      gender: 'Female',
      paidAmount: 2500,
    },
    {
      id: 'STU-007',
      admissionNo: '7',
      name: 'MD EMRAN HUSSAIN',
      fatherName: 'TALEB ALI',
      mobile: '9678526160',
      rollNo: 4,
      previousDue: 800,
      isRte: false,
      gender: 'Male',
      paidAmount: 3000,
    },
    {
      id: 'STU-169',
      admissionNo: '169',
      name: 'MD MOKIDUR ISLAM',
      fatherName: 'MANIK LAL',
      mobile: '9957574503',
      rollNo: 13,
      previousDue: 800,
      isRte: false,
      gender: 'Male',
      paidAmount: 1000,
    },
    {
      id: 'STU-218',
      admissionNo: '218',
      name: 'KHADIZA BEGUM',
      fatherName: 'ALI HUSAAIN',
      mobile: '9954245266',
      rollNo: 8,
      previousDue: 868,
      isRte: false,
      gender: 'Female',
      paidAmount: 1500,
    },
    {
      id: 'STU-385',
      admissionNo: '385',
      name: 'MD.ALIUL MODAL',
      fatherName: 'ABUL HUSSAIN MONDAL',
      mobile: '9864437199',
      rollNo: 14,
      previousDue: 100,
      isRte: false,
      gender: 'Male',
      paidAmount: 2500,
    },
    {
      id: 'STU-004',
      admissionNo: '4',
      name: 'ALFERUS',
      fatherName: 'SHOHIDUR ISLAM',
      mobile: '7636840865',
      rollNo: 9,
      previousDue: 0,
      isRte: false,
      gender: 'Male',
      paidAmount: 0,
    },
    {
      id: 'STU-005',
      admissionNo: '5',
      name: 'MOUSHINA BEGUM',
      fatherName: 'MOHIDUR RAHMAN',
      mobile: '8638793663',
      rollNo: 6,
      previousDue: 0,
      isRte: false,
      gender: 'Female',
      paidAmount: 0,
    },
    {
      id: 'STU-008',
      admissionNo: '8',
      name: 'HADISUL ISLAM',
      fatherName: 'NURUL ISLAM',
      mobile: '6003557351',
      rollNo: 3,
      previousDue: 0,
      isRte: true,
      gender: 'Male',
      paidAmount: 0,
    },
    {
      id: 'STU-286',
      admissionNo: '286',
      name: 'RAKIBUZZAMAN AKAND',
      fatherName: 'MONIRUZZAMAN AKAND',
      mobile: '9365708025',
      rollNo: 12,
      previousDue: 0,
      isRte: true,
      gender: 'Male',
      paidAmount: 0,
    },
    {
      id: 'STU-305',
      admissionNo: '305',
      name: 'RAHIMUL ISLAM',
      fatherName: 'ASRAFUL ALOM',
      mobile: '8011861219',
      rollNo: 10,
      previousDue: 0,
      isRte: true,
      gender: 'Male',
      paidAmount: 0,
    },
  ];

  const students: StudentRecord[] = [];
  const parents: ParentRecord[] = [];
  const users: UserAccount[] = db.Users.filter((u) => u.role === 'admin');

  rawStudents.forEach((r, idx) => {
    const parentId = `PAR-${String(idx + 1).padStart(3, '0')}`;
    const student: StudentRecord = {
      id: r.id,
      admissionNo: r.admissionNo,
      name: r.name,
      dob: `2012-0${(idx % 8) + 1}-15`,
      gender: r.gender,
      fatherName: r.fatherName,
      motherName: `${r.fatherName.split(' ')[0]} Begum`,
      mobile: r.mobile,
      address: 'Khopati Part-II, Hazirhat, South Salmara',
      className: 'Class VIII',
      section: 'A',
      rollNo: r.rollNo,
      admissionDate: '2026-04-02',
      previousSchool: 'Hazirhat Academy',
      aadhaarNo: `9876543210${String(idx + 10).padStart(2, '0')}`,
      penNo: `PEN261828${String(r.admissionNo).padStart(4, '0')}`,
      photoUrl:
        r.gender === 'Female'
          ? '/src/assets/images/student_avatar_girl_1796222289089.jpg'
          : '/src/assets/images/student_avatar_boy_1796222287624.jpg',
      documents: ['Birth Certificate', 'Aadhaar Card'],
      previousDue: r.previousDue,
      customMonthlyFee: null,
      isRte: r.isRte,
      status: 'Active',
      parentId,
    };
    students.push(student);

    parents.push({
      id: parentId,
      fatherName: r.fatherName,
      motherName: student.motherName,
      mobile: r.mobile,
      address: student.address,
      studentIds: [student.id],
    });

    users.push({
      id: `USR-${student.id}`,
      role: 'student',
      username: student.admissionNo,
      displayName: student.name,
      entityId: student.id,
      mobile: student.mobile,
      passwordHash: '',
      passwordSalt: '',
      active: true,
    });

    users.push({
      id: `USR-${parentId}`,
      role: 'parent',
      username: student.mobile,
      displayName: `${r.fatherName} (Parent)`,
      entityId: parentId,
      mobile: student.mobile,
      passwordHash: '',
      passwordSalt: '',
      active: true,
    });
  });

  db.Students = students;
  db.Parents = parents;
  db.Users = users;

  // Teachers
  const teachers: TeacherRecord[] = [
    {
      id: 'TCH-001',
      staffCode: 'TCH-001',
      name: 'M. H. Choudhury',
      designation: 'Principal & Senior Teacher',
      qualification: 'M.Sc., B.Ed.',
      subjectSpecialty: 'Mathematics',
      assignedClass: 'Class VIII',
      mobile: '9864078312',
      email: 'principal@dreamacademyhazirhat.edu.in',
      joiningDate: '2026-01-10',
      basicSalary: 28000,
      allowances: 2000,
      bankAccount: 'SBI-38920192831',
      status: 'Active',
    },
    {
      id: 'TCH-002',
      staffCode: 'TCH-002',
      name: 'Sultana Parbin',
      designation: 'Assistant Teacher',
      qualification: 'M.A., D.El.Ed.',
      subjectSpecialty: 'English & Assamese',
      assignedClass: 'Class VII',
      mobile: '9508033106',
      email: 'sultana@dreamacademyhazirhat.edu.in',
      joiningDate: '2026-02-01',
      basicSalary: 18000,
      allowances: 1000,
      bankAccount: 'UBI-59820192832',
      status: 'Active',
    },
    {
      id: 'TCH-003',
      staffCode: 'TCH-003',
      name: 'Anowar Hussain',
      designation: 'Science Teacher',
      qualification: 'B.Sc. (Physics), B.Ed.',
      subjectSpecialty: 'General Science',
      assignedClass: 'Class VI',
      mobile: '7896835041',
      email: 'anowar@dreamacademyhazirhat.edu.in',
      joiningDate: '2026-02-15',
      basicSalary: 17500,
      allowances: 1000,
      bankAccount: 'PNB-78210928312',
      status: 'Active',
    },
  ];
  db.Teachers = teachers;

  // Assign class teacher for Class VIII
  const classEight = db.Classes.find((c) => c.name === 'Class VIII');
  if (classEight) {
    classEight.classTeacherId = 'TCH-001';
  }

  // Monthly Demands matching the exact breakdown across the session:
  // Apr: 600 tuition + 200 exam + 500 admission = 1300
  // May, Jun, Aug, Nov, Dec, Feb: 600 tuition + 200 exam (on exam months) = 800 or 600
  // Jul, Oct, Jan: 600 tuition + 100 library = 700
  // Sep, Nov, Mar: 600 tuition + 200 exam = 800
  const feeDemands: FeeDemandRecord[] = [];
  const monthTuitionTuples: { month: (typeof ACADEMIC_MONTHS_LIST)[number]; other: number }[] = [
    { month: 'April 2026', other: 700 }, // 1300 total
    { month: 'May 2026', other: 200 }, // 800 total
    { month: 'June 2026', other: 200 }, // 800 total
    { month: 'July 2026', other: 100 }, // 700 total
    { month: 'August 2026', other: 200 }, // 800 total
    { month: 'September 2026', other: 200 }, // 800 total
    { month: 'October 2026', other: 100 }, // 700 total
    { month: 'November 2026', other: 200 }, // 800 total
    { month: 'December 2026', other: 200 }, // 800 total
    { month: 'January 2027', other: 100 }, // 700 total
    { month: 'February 2027', other: 200 }, // 800 total
    { month: 'March 2027', other: 200 }, // 800 total
  ];

  for (const st of students) {
    monthTuitionTuples.forEach((tuple, mIdx) => {
      feeDemands.push({
        id: `DEM-2026-${st.admissionNo}-${mIdx + 1}`,
        studentId: st.id,
        admissionNo: st.admissionNo,
        studentName: st.name,
        className: st.className,
        section: st.section,
        month: tuple.month,
        previousDue: mIdx === 0 ? st.previousDue : 0,
        currentFee: 600,
        otherCharges: tuple.other,
        totalDemand: 600 + tuple.other,
        status: 'Unpaid',
        generatedAt: '2026-04-01T00:00:00.000Z',
      });
    });
  }
  db.FeeDemand = feeDemands;

  // Discounts
  const discounts: DiscountRecord[] = [
    {
      id: 'DSC-001',
      studentId: 'STU-003', // Mizanur Alom
      studentName: 'MIZANUR ALOM',
      className: 'Class VIII',
      month: 'Annual',
      concessionType: 'Tuition Fee Discount Rs.600 per month * 12 months',
      amount: 7200,
      approvedBy: 'M. H. Choudhury',
      status: 'Approved',
      createdAt: '2026-04-02T10:00:00.000Z',
    },
    {
      id: 'DSC-002',
      studentId: 'STU-218', // Khadiza Begum
      studentName: 'KHADIZA BEGUM',
      className: 'Class VIII',
      month: 'Annual',
      concessionType: 'Tuition Fee Discount Rs.48 per month * 9 months',
      amount: 432,
      approvedBy: 'M. H. Choudhury',
      status: 'Approved',
      createdAt: '2026-04-02T10:00:00.000Z',
    },
    {
      id: 'DSC-003',
      studentId: 'STU-385', // Md. Aliul Modal
      studentName: 'MD.ALIUL MODAL',
      className: 'Class VIII',
      month: 'Annual',
      concessionType: 'Tuition Fee Discount Rs.150 per month * 8 months',
      amount: 1200,
      approvedBy: 'M. H. Choudhury',
      status: 'Approved',
      createdAt: '2026-04-02T10:00:00.000Z',
    },
    {
      id: 'DSC-004',
      studentId: 'STU-008', // Hadisul Islam
      studentName: 'HADISUL ISLAM',
      className: 'Class VIII',
      month: 'Annual',
      concessionType: 'RTE 100% Tuition Fee Concession',
      amount: 7200,
      approvedBy: 'M. H. Choudhury',
      status: 'Approved',
      createdAt: '2026-04-02T10:00:00.000Z',
    },
    {
      id: 'DSC-005',
      studentId: 'STU-286', // Rakibuzzaman Akand
      studentName: 'RAKIBUZZAMAN AKAND',
      className: 'Class VIII',
      month: 'Annual',
      concessionType: 'RTE 100% Tuition Fee Concession',
      amount: 7200,
      approvedBy: 'M. H. Choudhury',
      status: 'Approved',
      createdAt: '2026-04-02T10:00:00.000Z',
    },
    {
      id: 'DSC-006',
      studentId: 'STU-305', // Rahimul Islam
      studentName: 'RAHIMUL ISLAM',
      className: 'Class VIII',
      month: 'Annual',
      concessionType: 'RTE 100% Tuition Fee Concession',
      amount: 7200,
      approvedBy: 'M. H. Choudhury',
      status: 'Approved',
      createdAt: '2026-04-02T10:00:00.000Z',
    },
  ];
  db.Discounts = discounts;

  // Fee Collections (Receipts) - exactly producing the Paid column and total of ₹ 14,700!
  const collections: FeeCollectionRecord[] = [
    {
      id: 'COL-1001',
      receiptNo: '1001',
      idempotencyKey: 'TXN-1001',
      studentId: 'STU-002',
      admissionNo: '2',
      studentName: 'NURSHAHID ISLAM',
      className: 'Class VIII',
      month: 'Apr, May, Jun, Jul, Aug',
      monthCountLabel: 'Apr May Jun Jul Aug ( 5 Months)',
      particulars: [
        { label: 'Old Balance', amount: 300 },
        { label: 'Monthly Fee', amount: 2400 },
        { label: 'Exam / Admission Fee', amount: 800 },
      ],
      totalFeeSnapshot: 3500,
      discountSnapshot: 0,
      balanceSnapshot: 4700,
      amountPaid: 3500,
      paymentMode: 'Cash',
      paymentDate: '2026-08-10',
      receivedBy: 'M. H. Choudhury',
      remarks: 'Fees received up to August 2026',
      createdAt: '2026-08-10T11:00:00.000Z',
    },
    {
      id: 'COL-1002',
      receiptNo: '1002',
      idempotencyKey: 'TXN-1002',
      studentId: 'STU-003',
      admissionNo: '3',
      studentName: 'MIZANUR ALOM',
      className: 'Class VIII',
      month: 'April 2026',
      monthCountLabel: 'Apr ( 1 Month)',
      particulars: [
        { label: 'Exam / Admission Fee', amount: 700 },
      ],
      totalFeeSnapshot: 700,
      discountSnapshot: 0,
      balanceSnapshot: 300,
      amountPaid: 700,
      paymentMode: 'Cash',
      paymentDate: '2026-04-12',
      receivedBy: 'M. H. Choudhury',
      remarks: 'April charges paid',
      createdAt: '2026-04-12T10:30:00.000Z',
    },
    {
      id: 'COL-1003',
      receiptNo: '1003',
      idempotencyKey: 'TXN-1003',
      studentId: 'STU-006',
      admissionNo: '6',
      studentName: 'SHEIKH JENIFA WAHIDA',
      className: 'Class VIII',
      month: 'Apr, May, Jun',
      monthCountLabel: 'Apr May Jun ( 3 Months)',
      particulars: [
        { label: 'Monthly Fee', amount: 1800 },
        { label: 'Other Charges', amount: 700 },
      ],
      totalFeeSnapshot: 2500,
      discountSnapshot: 0,
      balanceSnapshot: 6700,
      amountPaid: 2500,
      paymentMode: 'Cash',
      paymentDate: '2026-06-15',
      receivedBy: 'M. H. Choudhury',
      remarks: 'Payment received',
      createdAt: '2026-06-15T09:45:00.000Z',
    },
    {
      id: 'COL-1004',
      receiptNo: '1004',
      idempotencyKey: 'TXN-1004',
      studentId: 'STU-007',
      admissionNo: '7',
      studentName: 'MD EMRAN HUSSAIN',
      className: 'Class VIII',
      month: 'Apr, May, Jun, Jul',
      monthCountLabel: 'Apr May Jun Jul ( 4 Months)',
      particulars: [
        { label: 'Monthly Fee', amount: 2400 },
        { label: 'Admission Fee', amount: 600 },
      ],
      totalFeeSnapshot: 3000,
      discountSnapshot: 0,
      balanceSnapshot: 6200,
      amountPaid: 3000,
      paymentMode: 'Cash',
      paymentDate: '2026-07-20',
      receivedBy: 'M. H. Choudhury',
      remarks: 'Cash counter collection',
      createdAt: '2026-07-20T12:00:00.000Z',
    },
    {
      id: 'COL-1005',
      receiptNo: '1005',
      idempotencyKey: 'TXN-1005',
      studentId: 'STU-169',
      admissionNo: '169',
      studentName: 'MD MOKIDUR ISLAM',
      className: 'Class VIII',
      month: 'Apr, May (Part)',
      monthCountLabel: 'Apr May ( 2 Months)',
      particulars: [
        { label: 'Monthly Fee', amount: 1000 },
      ],
      totalFeeSnapshot: 1000,
      discountSnapshot: 0,
      balanceSnapshot: 7200,
      amountPaid: 1000,
      paymentMode: 'Cash',
      paymentDate: '2026-05-18',
      receivedBy: 'M. H. Choudhury',
      remarks: 'Part payment',
      createdAt: '2026-05-18T10:15:00.000Z',
    },
    {
      id: 'COL-1006',
      receiptNo: '1006',
      idempotencyKey: 'TXN-1006',
      studentId: 'STU-218',
      admissionNo: '218',
      studentName: 'KHADIZA BEGUM',
      className: 'Class VIII',
      month: 'Apr, May, Jun',
      monthCountLabel: 'Apr May Jun ( 3 Months)',
      particulars: [
        { label: 'Monthly Fee (Net)', amount: 1500 },
      ],
      totalFeeSnapshot: 1500,
      discountSnapshot: 0,
      balanceSnapshot: 6124,
      amountPaid: 1500,
      paymentMode: 'Cash',
      paymentDate: '2026-06-22',
      receivedBy: 'M. H. Choudhury',
      remarks: 'Paid via cash',
      createdAt: '2026-06-22T11:30:00.000Z',
    },
    {
      id: 'COL-1007',
      receiptNo: '1007',
      idempotencyKey: 'TXN-1007',
      studentId: 'STU-385',
      admissionNo: '385',
      studentName: 'MD.ALIUL MODAL',
      className: 'Class VIII',
      month: 'Apr, May, Jun, Jul',
      monthCountLabel: 'Apr May Jun Jul ( 4 Months)',
      particulars: [
        { label: 'Monthly Fee (Net)', amount: 2000 },
        { label: 'Other Charges', amount: 500 },
      ],
      totalFeeSnapshot: 2500,
      discountSnapshot: 0,
      balanceSnapshot: 3800,
      amountPaid: 2500,
      paymentMode: 'Cash',
      paymentDate: '2026-07-25',
      receivedBy: 'M. H. Choudhury',
      remarks: 'Cleared up to July',
      createdAt: '2026-07-25T14:00:00.000Z',
    },
  ];
  db.FeeCollection = collections;

  // Rebuild ledgers, demand statuses, and summaries
  rebuildFeeLedgerAndDemandStatuses(db);
  rebuildExamResults(db);
}
