export type UserRole = 'super_admin' | 'admin' | 'teacher' | 'parent' | 'student';

export type PermissionKey =
  | 'students'
  | 'fees_collect'
  | 'fees_delete'
  | 'reports'
  | 'exams'
  | 'attendance'
  | 'staff_payroll'
  | 'certificates'
  | 'notices'
  | 'accounts'
  | 'settings'
  | 'user_control';

export const ERP_PERMISSIONS: { key: PermissionKey; label: string; description: string }[] = [
  { key: 'students', label: 'Student Management', description: 'Admit students, edit records, view directory' },
  { key: 'fees_collect', label: 'Collect Fees & Slips', description: 'Receive payments, generate demands, print slips' },
  { key: 'fees_delete', label: 'Delete Fee Receipts', description: 'Delete fee receipts and fee concessions' },
  { key: 'reports', label: 'Fee Reports & Status', description: 'Fee payment status, pending & collection reports' },
  { key: 'exams', label: 'Exam Result System', description: 'Exam schedules, admit cards, marks, results & grading' },
  { key: 'attendance', label: 'Attendance Register', description: 'Mark and view student/staff attendance' },
  { key: 'staff_payroll', label: 'Staff & Payroll', description: 'Manage teachers and salary vouchers' },
  { key: 'certificates', label: 'Certificates & ID Cards', description: 'Issue bonafide, TC, ID cards & gate passes' },
  { key: 'notices', label: 'Notice Board', description: 'Publish and manage school announcements' },
  { key: 'accounts', label: 'School Accounts', description: 'Manage income, expenses & account ledgers' },
  { key: 'settings', label: 'Master Setup & Backup', description: 'School settings, classes, subjects, backup/restore' },
  { key: 'user_control', label: 'User Control (Admin)', description: 'Create users, reset passwords & grant permissions' },
];

export type AcademicMonth =
  | 'April 2026'
  | 'May 2026'
  | 'June 2026'
  | 'July 2026'
  | 'August 2026'
  | 'September 2026'
  | 'October 2026'
  | 'November 2026'
  | 'December 2026'
  | 'January 2027'
  | 'February 2027'
  | 'March 2027';

export const ACADEMIC_MONTHS: AcademicMonth[] = [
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

export const SCHOOL_CLASSES = [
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
] as const;

export interface StudentRecord {
  id: string;
  admissionNo: string;
  name: string;
  dob: string;
  gender: 'Male' | 'Female' | 'Other';
  fatherName: string;
  motherName: string;
  mobile: string;
  address: string;
  className: string;
  section: string;
  rollNo: number;
  admissionDate: string;
  previousSchool: string;
  aadhaarNo: string;
  penNo: string;
  photoUrl: string;
  documents: string[];
  previousDue: number;
  customMonthlyFee: number | null;
  isRte?: boolean;
  status: 'Active' | 'Promoted' | 'TC Issued' | 'Discontinued';
  discontinuedAt?: string;
  discontinuedBy?: string;
  discontinuedReason?: string;
  parentId: string;
}

export interface TeacherRecord {
  id: string;
  staffCode: string;
  name: string;
  designation: string;
  qualification: string;
  subjectSpecialty: string;
  assignedClass: string;
  mobile: string;
  email: string;
  joiningDate: string;
  basicSalary: number;
  allowances: number;
  bankAccount: string;
  status: 'Active' | 'On Leave' | 'Inactive';
}

export interface ParentRecord {
  id: string;
  fatherName: string;
  motherName: string;
  mobile: string;
  address: string;
  studentIds: string[];
}

export interface ClassRecord {
  id: string;
  name: string;
  order: number;
  classTeacherId: string;
  monthlyCapacity: number;
}

export interface SectionRecord {
  id: string;
  className: string;
  name: string;
}

export interface SubjectRecord {
  id: string;
  className: string;
  name: string;
  code: string;
  maxMarks: number;
  passMarks: number;
}

export interface FeeStructureRecord {
  id: string;
  className: string;
  tuitionFee: number;
  admissionFee: number;
  examFee: number;
  computerLibraryFee: number;
  otherCharges: number;
}

export interface FeeHeadRecord {
  id: string;
  name: string;
  code: string;
  description: string;
  active: boolean;
}

export interface FeeFrequencyRecord {
  id: string;
  name: string;
  monthsPerYear: number;
  applicableMonths: AcademicMonth[];
  description: string;
  active: boolean;
}

export interface FeeItemRecord {
  id: string;
  className: string;
  feeHeadId: string;
  feeHeadName: string;
  frequencyId: string;
  frequencyName: string;
  amount: number;
  active: boolean;
}

export interface FeeDemandRecord {
  id: string;
  studentId: string;
  admissionNo: string;
  studentName: string;
  className: string;
  section: string;
  month: AcademicMonth;
  previousDue: number;
  currentFee: number;
  otherCharges: number;
  totalDemand: number;
  status: 'Unpaid' | 'Partial' | 'Paid';
  generatedAt: string;
}

export interface FeeReceiptParticular {
  label: string;
  amount: number;
}

export interface FeeCollectionRecord {
  id: string;
  receiptNo: string;
  idempotencyKey: string;
  studentId: string;
  admissionNo: string;
  studentName: string;
  className: string;
  month: string;
  monthCountLabel?: string;
  particulars?: FeeReceiptParticular[];
  totalFeeSnapshot?: number;
  discountSnapshot?: number;
  additionalFee?: number;
  balanceSnapshot?: number;
  amountPaid: number;
  paymentMode:
    | 'Cash'
    | 'UPI'
    | 'Razorpay'
    | 'PhonePe PG'
    | 'Cashfree'
    | 'Paytm'
    | 'Bank Transfer'
    | 'Cheque'
    | 'DD';
  paymentDate: string;
  bankName?: string;
  chequeNo?: string;
  chequeDate?: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  gatewayProvider?: IndianGatewayId;
  receivedBy: string;
  remarks: string;
  createdAt: string;
}

export type IndianGatewayId =
  | 'razorpay'
  | 'phonepe_pg'
  | 'cashfree'
  | 'paytm'
  | 'direct_upi';

export interface RazorpayGatewayConfig {
  enabled: boolean;
  mode: 'test' | 'live';
  keyId: string;
  keySecret?: string;
  hasKeySecret?: boolean;
}

export interface PhonePePgGatewayConfig {
  enabled: boolean;
  mode: 'uat' | 'prod';
  merchantId: string;
  saltKey?: string;
  saltIndex?: string;
  hasSaltKey?: boolean;
}

export interface CashfreeGatewayConfig {
  enabled: boolean;
  mode: 'sandbox' | 'production';
  appId: string;
  secretKey?: string;
  hasSecretKey?: boolean;
}

export interface PaytmGatewayConfig {
  enabled: boolean;
  mode: 'staging' | 'production';
  merchantId: string;
  merchantKey?: string;
  website?: string;
  hasMerchantKey?: boolean;
}

export interface DirectUpiGatewayConfig {
  enabled: boolean;
  upiId: string;
  merchantName: string;
  phonepeNumber?: string;
}

export interface PaymentGatewaysConfig {
  enableOnlineFeePayment: boolean;
  enableEnquiryPayment: boolean;
  defaultGateway: IndianGatewayId;
  directUpi: DirectUpiGatewayConfig;
  razorpay: RazorpayGatewayConfig;
  phonepePg: PhonePePgGatewayConfig;
  cashfree: CashfreeGatewayConfig;
  paytm: PaytmGatewayConfig;
}

export interface PublicPaymentGatewayInfo {
  enableOnlineFeePayment: boolean;
  enableEnquiryPayment: boolean;
  defaultGateway: IndianGatewayId;
  directUpi: DirectUpiGatewayConfig;
  razorpay: {
    enabled: boolean;
    mode: 'test' | 'live';
    keyId: string;
    hasKeySecret?: boolean;
  };
  phonepePg: {
    enabled: boolean;
    mode: 'uat' | 'prod';
    merchantId: string;
    saltIndex?: string;
    hasSaltKey?: boolean;
  };
  cashfree: {
    enabled: boolean;
    mode: 'sandbox' | 'production';
    appId: string;
    hasSecretKey?: boolean;
  };
  paytm: {
    enabled: boolean;
    mode: 'staging' | 'production';
    merchantId: string;
    website?: string;
    hasMerchantKey?: boolean;
  };
}

export interface OnlinePaymentOrderRecord {
  id: string;
  orderId: string;
  schoolId: string;
  purpose: 'fee_payment' | 'admission_enquiry';
  gateway: IndianGatewayId;
  amount: number;
  currency: 'INR';
  status: 'created' | 'paid' | 'pending_verification' | 'failed';
  isSandboxSimulation?: boolean;
  studentId?: string;
  studentName?: string;
  admissionNo?: string;
  enquiryTempId?: string;
  payerName?: string;
  payerMobile?: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  transactionRef?: string;
  receiptNo?: string;
  paymentLinkToken?: string;
  createdByUserId?: string;
  createdAt: string;
  verifiedAt?: string;
}

export interface FeePaymentLinkRecord {
  id: string;
  token: string;
  schoolId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  className: string;
  parentName?: string;
  parentMobile: string;
  amount: number;
  note?: string;
  status: 'Active' | 'Paid' | 'Expired';
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  paidAt?: string;
  receiptNo?: string;
  receiptId?: string;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
}

export interface FeeLedgerEntry {
  id: string;
  studentId: string;
  date: string;
  entryType: 'Demand' | 'Payment' | 'Discount' | 'Previous Due' | 'Advance';
  referenceNo: string;
  month: string;
  debit: number;
  credit: number;
  description: string;
}

export type DiscountMode = 'fixed' | 'percentage';

export interface DiscountRecord {
  id: string;
  studentId: string;
  studentName: string;
  className: string;
  month: AcademicMonth | 'All Months' | 'Annual';
  concessionType: string;
  discountMode?: DiscountMode;
  discountValue?: number;
  perMonthAmount?: number;
  amount: number;
  approvedBy: string;
  status: 'Approved' | 'Pending' | 'Rejected';
  createdAt: string;
}

export interface StudentAttendanceRecord {
  id: string;
  date: string;
  className: string;
  section: string;
  studentId: string;
  studentName: string;
  status: 'Present' | 'Absent' | 'Leave';
  markedBy: string;
}

export interface StaffAttendanceRecord {
  id: string;
  date: string;
  teacherId: string;
  teacherName: string;
  status: 'Present' | 'Absent' | 'Leave';
  remarks: string;
}

export interface ExaminationRecord {
  id: string;
  name: string;
  session: string;
  startDate: string;
  endDate: string;
  status: 'Scheduled' | 'Ongoing' | 'Published';
}

export interface MarkRecord {
  id: string;
  examId: string;
  studentId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  marksObtained: number;
  maxMarks: number;
  isAbsent?: boolean;
}

export interface MarksSheetAssignment {
  id: string;
  shareToken: string;
  examId: string;
  examName: string;
  className: string;
  section: string;
  subjectId: string;
  subjectName: string;
  teacherId?: string;
  teacherName: string;
  teacherMobile?: string;
  mode: 'live-link' | 'excel-file';
  status: 'Sent' | 'In Progress' | 'Completed';
  active: boolean;
  createdBy: string;
  createdAt: string;
  lastSyncedAt: string | null;
  syncedEntriesCount: number;
}

export interface ResultRecord {
  id: string;
  examId: string;
  examName: string;
  studentId: string;
  admissionNo: string;
  studentName: string;
  className: string;
  section: string;
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: string;
  position: number;
  status: 'Pass' | 'Fail';
}

export interface ExamScheduleClassEntry {
  firstMeeting: string;
  secondMeeting: string;
}

export interface ExamScheduleRecord {
  id: string;
  examId: string;
  examName: string;
  date: string;
  dateLabel: string;
  classes: Record<string, ExamScheduleClassEntry>;
}

export interface GradeRuleRecord {
  grade: string;
  minPercentage: number;
  maxPercentage: number;
  remark: string;
}

export interface SalaryRecord {
  id: string;
  receiptNo: string;
  month: AcademicMonth;
  teacherId: string;
  teacherName: string;
  designation: string;
  basicSalary: number;
  allowances: number;
  deductions: number;
  netPayable: number;
  paidAmount: number;
  paidDate: string;
  paymentMode: 'Cash' | 'Bank Transfer' | 'UPI';
  status: 'Paid' | 'Pending';
}

export interface ExpenseRecord {
  id: string;
  voucherNo: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  paidTo: string;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer';
}

export interface IncomeRecord {
  id: string;
  referenceNo: string;
  date: string;
  source: string;
  description: string;
  amount: number;
}

export interface NoticeRecord {
  id: string;
  title: string;
  body: string;
  audience: 'All' | 'Teachers' | 'Parents' | 'Students';
  priority: 'Normal' | 'Important' | 'Urgent';
  date: string;
  publishedBy: string;
}

export interface CertificateRecord {
  id: string;
  serialNo: string;
  type: 'Transfer Certificate' | 'Bonafide Certificate' | 'Character Certificate';
  studentId: string;
  admissionNo: string;
  studentName: string;
  fatherName: string;
  motherName: string;
  className: string;
  dob: string;
  issueDate: string;
  purpose: string;
  conduct: string;
  leavingReason?: string;
}

export interface AcademicSessionRecord {
  id: string;
  name: string;
  startDate?: string;
  endDate?: string;
  status: 'Active' | 'Archived' | 'Upcoming';
  termStructure?: 'Annual' | '2 Semesters' | '3 Terms' | '4 Quarters';
  remarks?: string;
  isDefault?: boolean;
}

export interface SchoolSettings {
  schoolName: string;
  address: string;
  session: string;
  sessionStartDate?: string;
  sessionEndDate?: string;
  sessionsList?: AcademicSessionRecord[];
  sessionTermStructure?: 'Annual' | '2 Semesters' | '3 Terms' | '4 Quarters';
  autoCarryForwardFee?: boolean;
  lockCompletedSessions?: boolean;
  erpVersion?: string;
  phone: string;
  smsSenderNumber?: string;
  upiId?: string;
  phonepeMerchantName?: string;
  phonepeNumber?: string;
  admissionEnquiryFee?: number;
  enableEnquiryPayment?: boolean;
  paymentGateways?: PaymentGatewaysConfig;
  email: string;
  principalName: string;
  receiptPrefix: string;
  udiseCode: string;
  passPercentage?: number;
  absentText?: string;
  largeTitleImage?: string;
  smallTitleImage?: string;
  appIconImage?: string;
  whatsappApi?: WhatsAppApiConfig;
  demoDataActive?: boolean;
  lastSyncAt: string;
}

export type WhatsAppProviderId =
  | 'meta_cloud'
  | 'aisensy'
  | 'interakt'
  | 'wati'
  | 'custom_webhook';

export interface WhatsAppApiConfig {
  enabled: boolean;
  provider: WhatsAppProviderId;
  phoneNumberId?: string;
  wabaId?: string;
  accessToken?: string;
  hasAccessToken?: boolean;
  apiVersion?: string;
  senderPhone?: string;
  webhookUrl?: string;
  defaultCountryCode?: string;
  defaultTemplateName?: string;
  autoSendFeeReceipt?: boolean;
  autoSendAbsentAlert?: boolean;
  lastTestedAt?: string;
  lastTestStatus?: 'success' | 'error';
  lastTestMessage?: string;
}

export interface WhatsAppMessageLogRecord {
  id: string;
  timestamp: string;
  recipientName: string;
  mobile: string;
  category: 'Fee Receipt' | 'Payment Link' | 'Fee Reminder' | 'Attendance' | 'App Link' | 'Notice' | 'Broadcast' | 'Test';
  provider: WhatsAppProviderId;
  messagePreview: string;
  documentUrl?: string;
  status: 'Sent' | 'Failed';
  providerMessageId?: string;
  errorMessage?: string;
  sentBy: string;
}

export interface UserAccount {
  id: string;
  role: UserRole;
  username: string;
  displayName: string;
  entityId: string;
  mobile: string;
  passwordHash: string;
  passwordSalt: string;
  active: boolean;
  isMainAdmin?: boolean;
  permissions?: PermissionKey[];
  createdBy?: string;
}

export interface AuditLogRecord {
  id: string;
  timestamp: string;
  userId: string;
  userName?: string;
  username?: string;
  userRole: string;
  action: string;
  module: string;
  details: string;
}

export interface DeletedDataRecord {
  id: string;
  deletedAt: string;
  deletedById: string;
  deletedByName: string;
  deletedByUsername: string;
  deletedByRole: string;
  module: string;
  recordType: string;
  recordId: string;
  recordTitle: string;
  details: string;
  snapshot?: Record<string, unknown>;
}

export interface DashboardSummary {
  totalStudents: number;
  totalTeachers: number;
  totalClasses: number;
  todayAttendancePct: number;
  todayPresentCount: number;
  todayMarkedCount: number;
  totalFeeDemand: number;
  totalFeeReceived: number;
  totalApprovedDiscounts: number;
  totalFeePending: number;
  currentMonthCollection: number;
  currentMonthName: AcademicMonth;
  recentAdmissions: StudentRecord[];
  recentTransactions: FeeCollectionRecord[];
  upcomingExams: ExaminationRecord[];
  importantNotices: NoticeRecord[];
}

export interface ErpDatabase {
  Dashboard: DashboardSummary;
  Students: StudentRecord[];
  Teachers: TeacherRecord[];
  Parents: ParentRecord[];
  Classes: ClassRecord[];
  Sections: SectionRecord[];
  Subjects: SubjectRecord[];
  FeeStructure: FeeStructureRecord[];
  FeeHeads?: FeeHeadRecord[];
  FeeFrequencies?: FeeFrequencyRecord[];
  FeeItems?: FeeItemRecord[];
  FeeDemand: FeeDemandRecord[];
  FeeCollection: FeeCollectionRecord[];
  FeeLedger: FeeLedgerEntry[];
  Discounts: DiscountRecord[];
  StudentAttendance: StudentAttendanceRecord[];
  StaffAttendance: StaffAttendanceRecord[];
  Examinations: ExaminationRecord[];
  ExamSchedules?: ExamScheduleRecord[];
  GradingRules?: GradeRuleRecord[];
  Marks: MarkRecord[];
  MarksSheets?: MarksSheetAssignment[];
  Results: ResultRecord[];
  Salary: SalaryRecord[];
  Expenses: ExpenseRecord[];
  Income: IncomeRecord[];
  Notices: NoticeRecord[];
  Certificates: CertificateRecord[];
  AdmissionEnquiries?: AdmissionEnquiryRecord[];
  OnlinePaymentOrders?: OnlinePaymentOrderRecord[];
  FeePaymentLinks?: FeePaymentLinkRecord[];
  WhatsAppLogs?: WhatsAppMessageLogRecord[];
  Settings: SchoolSettings;
  Users: UserAccount[];
  AuditLog: AuditLogRecord[];
  DeletedRecords?: DeletedDataRecord[];
}

export interface AdmissionEnquiryRecord {
  id: string;
  enquiryNo: string;
  studentName: string;
  fatherName: string;
  className: string;
  mobile: string;
  address: string;
  previousSchool?: string;
  notes?: string;
  status: 'Pending' | 'Contacted' | 'Admitted';
  paymentStatus?: 'Unpaid' | 'Paid' | 'Free';
  paymentAmount?: number;
  paymentMode?:
    | 'Razorpay'
    | 'PhonePe PG'
    | 'Cashfree'
    | 'Paytm'
    | 'PhonePe'
    | 'UPI'
    | 'Pay at School';
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  transactionRef?: string;
  paymentDate?: string;
  createdAt: string;
}

export interface PublicSchoolWebsiteData {
  schoolId: string;
  schoolCode: string;
  subdomain?: string;
  platformDomain?: string;
  schoolName: string;
  address: string;
  phone: string;
  email: string;
  principalName: string;
  session: string;
  udiseCode: string;
  largeTitleImage?: string;
  smallTitleImage?: string;
  upiId?: string;
  phonepeMerchantName?: string;
  phonepeNumber?: string;
  admissionEnquiryFee?: number;
  enableEnquiryPayment?: boolean;
  paymentGateways?: PublicPaymentGatewayInfo;
  stats: {
    totalStudents: number;
    totalTeachers: number;
    totalClasses: number;
    totalSubjects: number;
  };
  classes: {
    id: string;
    name: string;
    order: number;
    tuitionFee: number;
    admissionFee: number;
    examFee: number;
    computerLibraryFee: number;
    otherCharges: number;
    subjects: string[];
  }[];
  notices: {
    id: string;
    title: string;
    body: string;
    audience: NoticeRecord['audience'];
    priority: NoticeRecord['priority'];
    date: string;
    publishedBy: string;
  }[];
  examinations: {
    id: string;
    name: string;
    session: string;
    startDate: string;
    endDate: string;
    status: ExaminationRecord['status'];
  }[];
  faculty: {
    id: string;
    name: string;
    designation: string;
    qualification: string;
    subjectSpecialty: string;
    assignedClass: string;
  }[];
}

export interface StudentFeeSummary {
  student: StudentRecord;
  previousDue: number;
  currentFeeDemand: number;
  otherCharges: number;
  totalDemand: number;
  totalReceived: number;
  approvedDiscounts: number;
  pendingAmount: number;
  advanceCredit: number;
  lastPaymentDate: string | null;
  lastPaymentAmount: number;
  lastReceiptNo: string | null;
}

export type BillingCycle = 'Trial' | 'Monthly' | 'Yearly';

export type PricingMode = 'Per-Student' | 'Flat';

export type SubscriptionStatus = 'Active' | 'Trial' | 'Expiring Soon' | 'Expired' | 'Suspended';

export interface SaaSPlan {
  id: string;
  name: string;
  tagline: string;
  pricingMode?: PricingMode;
  perStudentMonthlyPrice?: number;
  perStudentYearlyPrice?: number;
  monthlyPrice: number;
  yearlyPrice: number;
  maxStudents: number;
  maxStaff: number;
  features: string[];
  popular?: boolean;
  active: boolean;
}

export interface TenantSchoolRecord {
  id: string;
  code: string;
  subdomain?: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  principalName: string;
  session: string;
  udiseCode: string;
  planId: string;
  planName: string;
  pricingMode?: PricingMode;
  perStudentRate?: number;
  billedStudentsCount?: number;
  billingCycle: BillingCycle;
  subscriptionStatus: SubscriptionStatus;
  startDate: string;
  expiryDate: string;
  priceAmount: number;
  maxStudents: number;
  maxStaff: number;
  autoRenew: boolean;
  largeTitleImage?: string;
  smallTitleImage?: string;
  createdAt: string;
  lastActivityAt: string;
}

export interface SaaSInvoiceRecord {
  id: string;
  invoiceNo: string;
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  planId: string;
  planName: string;
  pricingMode?: PricingMode;
  billedStudentsCount?: number;
  perStudentRate?: number;
  billingCycle: BillingCycle;
  monthsCount: number;
  amount: number;
  discount: number;
  netAmount: number;
  paymentMode: 'UPI' | 'Bank Transfer' | 'Cash' | 'Card' | 'Online';
  transactionRef: string;
  status: 'Paid' | 'Pending' | 'Cancelled';
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  paidAt: string | null;
  notes: string;
}

export interface SuperAdminAccount {
  id: string;
  username: string;
  displayName: string;
  email: string;
  mobile: string;
  passwordHash: string;
  passwordSalt: string;
  active: boolean;
}

export interface PlayStoreAppConfig {
  id: string;
  targetRole: 'parent' | 'teacher' | 'all';
  schoolId?: string;
  appName: string;
  shortName: string;
  packageName: string;
  startUrl: string;
  themeColor: string;
  backgroundColor: string;
  versionName: string;
  versionCode: number;
  sha256Fingerprints: string[];
  shortDescription?: string;
  fullDescription?: string;
  playStoreUrl?: string;
  publishStatus?: 'Draft' | 'Testing' | 'In Review' | 'Published';
  privacyPolicyUrl?: string;
  lastUpdated?: string;
}

export interface SaaSRegistry {
  platformName: string;
  platformDomain?: string;
  supportPhone: string;
  supportEmail: string;
  Plans: SaaSPlan[];
  Schools: TenantSchoolRecord[];
  Invoices: SaaSInvoiceRecord[];
  SuperAdmins: SuperAdminAccount[];
  playStoreConfigs?: PlayStoreAppConfig[];
}

export interface SchoolSubscriptionMeta {
  schoolId: string;
  schoolCode: string;
  subdomain?: string;
  platformDomain?: string;
  planId: string;
  planName: string;
  pricingMode: PricingMode;
  perStudentMonthlyPrice: number;
  perStudentYearlyPrice: number;
  perStudentRate: number;
  estimatedCycleFee: number;
  billingCycle: BillingCycle;
  subscriptionStatus: SubscriptionStatus;
  expiryDate: string;
  maxStudents: number;
  maxStaff: number;
  activeStudents: number;
  activeStaff: number;
}

export interface AuthUserPublic {
  id: string;
  role: UserRole;
  username: string;
  displayName: string;
  entityId: string;
  mobile: string;
  schoolId?: string;
  schoolName?: string;
  isMainAdmin?: boolean;
  isSuperAdmin?: boolean;
  impersonatedBySuperAdmin?: boolean;
  permissions?: PermissionKey[];
}

