import {
  ACADEMIC_MONTHS_LIST,
  computeStudentFeeSummary,
  rebuildExamResults,
  rebuildFeeLedgerAndDemandStatuses,
} from './db.ts';
import type {
  DiscountRecord,
  ErpDatabase,
  FeeCollectionRecord,
  FeeDemandRecord,
  ParentRecord,
  StudentRecord,
  TeacherRecord,
  UserAccount,
} from '../src/types/erp.ts';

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
