import fs from 'node:fs';
import path from 'node:path';
import type {
  BillingCycle,
  PricingMode,
  SaaSInvoiceRecord,
  SaaSPlan,
  SaaSRegistry,
  SchoolSettings,
  SchoolSubscriptionMeta,
  SubscriptionStatus,
  TenantSchoolRecord,
} from '../src/types/erp.ts';
import {
  DEFAULT_SCHOOL_ID,
  TENANTS_DIR,
  createBlankSchoolDatabase,
  generateId,
  hashPassword,
  loadDatabase,
  resolveTenantDbPath,
  sanitizeSchoolId,
  saveDatabase,
} from './db.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SAAS_REGISTRY_PATH = path.join(DATA_DIR, 'saas-registry.json');

export const DEFAULT_SAAS_PLANS: SaaSPlan[] = [
  {
    id: 'PLN-STARTER',
    name: 'Starter Plan',
    tagline: 'Ideal for primary & emerging schools',
    pricingMode: 'Per-Student',
    perStudentMonthlyPrice: 10,
    perStudentYearlyPrice: 100,
    monthlyPrice: 999,
    yearlyPrice: 9990,
    maxStudents: 300,
    maxStaff: 25,
    features: [
      'Student Admission & Roll Editor',
      'Fee Collection & Digital Receipts',
      'Attendance Register',
      'Notice Board & Parent Portal',
    ],
    popular: false,
    active: true,
  },
  {
    id: 'PLN-GROWTH',
    name: 'Growth Pro',
    tagline: 'Complete academics, exams & fee analytics',
    pricingMode: 'Per-Student',
    perStudentMonthlyPrice: 15,
    perStudentYearlyPrice: 150,
    monthlyPrice: 2499,
    yearlyPrice: 24990,
    maxStudents: 1000,
    maxStaff: 80,
    features: [
      'Everything in Starter Plan',
      'Exams, Admit Cards & Merit Results',
      'Teacher Live Excel Marks Sync',
      'PDF Fee Pending Reports & Demand Slips',
      'Sub-Admin User Control & Permissions',
    ],
    popular: true,
    active: true,
  },
  {
    id: 'PLN-ENTERPRISE',
    name: 'Enterprise Cloud',
    tagline: 'Multi-campus capacity & full financial ledger',
    pricingMode: 'Per-Student',
    perStudentMonthlyPrice: 20,
    perStudentYearlyPrice: 200,
    monthlyPrice: 4999,
    yearlyPrice: 49990,
    maxStudents: 5000,
    maxStaff: 300,
    features: [
      'Everything in Growth Pro',
      'Accounts, Income, Expenses & Staff Payroll',
      'TC, Bonafide & Character Certificates',
      'Custom Fee Heads & Unlimited Schedules',
      'Priority Onboarding & Cloud Backup',
    ],
    popular: false,
    active: true,
  },
];

export function normalizeSaasPlan(plan: SaaSPlan): SaaSPlan {
  const defaultMatch = DEFAULT_SAAS_PLANS.find((d) => d.id === plan.id);
  const perStudentMonthlyPrice =
    typeof plan.perStudentMonthlyPrice === 'number'
      ? plan.perStudentMonthlyPrice
      : defaultMatch?.perStudentMonthlyPrice ?? Math.max(1, Math.round(plan.monthlyPrice / 100));
  const perStudentYearlyPrice =
    typeof plan.perStudentYearlyPrice === 'number'
      ? plan.perStudentYearlyPrice
      : defaultMatch?.perStudentYearlyPrice ?? perStudentMonthlyPrice * 10;
  return {
    ...plan,
    pricingMode: plan.pricingMode || 'Per-Student',
    perStudentMonthlyPrice,
    perStudentYearlyPrice,
  };
}

export function calculateSaasFee(params: {
  plan: SaaSPlan;
  billingCycle: BillingCycle;
  pricingMode?: PricingMode;
  studentCount?: number;
  customPerStudentRate?: number;
}): {
  pricingMode: PricingMode;
  billedStudentsCount: number;
  perStudentRate: number;
  rawAmount: number;
} {
  const normalizedPlan = normalizeSaasPlan(params.plan);
  const effectiveMode: PricingMode = params.pricingMode || normalizedPlan.pricingMode || 'Per-Student';
  const count = Math.max(0, Math.trunc(Number(params.studentCount ?? 0)));

  if (params.billingCycle === 'Trial') {
    return {
      pricingMode: effectiveMode,
      billedStudentsCount: count,
      perStudentRate: 0,
      rawAmount: 0,
    };
  }

  if (effectiveMode === 'Per-Student') {
    const defaultRate =
      params.billingCycle === 'Yearly'
        ? normalizedPlan.perStudentYearlyPrice || 100
        : normalizedPlan.perStudentMonthlyPrice || 10;
    const rate =
      params.customPerStudentRate !== undefined && Number.isFinite(Number(params.customPerStudentRate))
        ? Math.max(0, Number(params.customPerStudentRate))
        : defaultRate;
    const billableCount = Math.max(1, count);
    return {
      pricingMode: 'Per-Student',
      billedStudentsCount: billableCount,
      perStudentRate: rate,
      rawAmount: billableCount * rate,
    };
  }

  return {
    pricingMode: 'Flat',
    billedStudentsCount: count,
    perStudentRate: 0,
    rawAmount: params.billingCycle === 'Yearly' ? normalizedPlan.yearlyPrice : normalizedPlan.monthlyPrice,
  };
}

function addDaysIso(baseIso: string, days: number): string {
  const d = new Date(baseIso);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    now.setDate(now.getDate() + days);
    return now.toISOString().slice(0, 10);
  }
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function addMonthsIso(baseIso: string, months: number): string {
  const d = new Date(baseIso);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    now.setMonth(now.getMonth() + months);
    return now.toISOString().slice(0, 10);
  }
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function computeEffectiveSubscriptionStatus(school: TenantSchoolRecord): SubscriptionStatus {
  if (school.subscriptionStatus === 'Suspended') return 'Suspended';
  const today = new Date().toISOString().slice(0, 10);
  if (school.expiryDate && school.expiryDate < today) {
    return 'Expired';
  }
  const expMs = new Date(`${school.expiryDate}T23:59:59Z`).getTime();
  const diffDays = Math.ceil((expMs - Date.now()) / (1000 * 60 * 60 * 24));
  if (school.billingCycle === 'Trial') {
    return diffDays <= 0 ? 'Expired' : 'Trial';
  }
  if (diffDays <= 7) {
    return 'Expiring Soon';
  }
  return 'Active';
}

export const DEFAULT_PLATFORM_DOMAIN = 'educlouderp.in';

export const RESERVED_SUBDOMAINS = new Set([
  'www',
  'app',
  'api',
  'admin',
  'superadmin',
  'mail',
  'smtp',
  'ftp',
  'cdn',
  'static',
  'assets',
  'localhost',
  'support',
  'help',
  'billing',
]);

export function sanitizeSubdomain(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split('.')[0]
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);

  if (!cleaned || cleaned.length < 3) {
    throw new Error('Subdomain must be at least 3 characters (letters, numbers, or hyphens).');
  }
  if (!/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(cleaned)) {
    throw new Error('Subdomain can only contain lowercase letters, numbers, and hyphens.');
  }
  if (RESERVED_SUBDOMAINS.has(cleaned)) {
    throw new Error(`Subdomain "${cleaned}" is reserved by the platform.`);
  }
  return cleaned;
}

export function sanitizePlatformDomain(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0]
    .replace(/^\*\./, '')
    .replace(/[^a-z0-9.-]/g, '')
    .replace(/^\.+|\.+$/g, '');
  if (!cleaned || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(cleaned)) {
    throw new Error('Enter a valid root domain name (e.g. educlouderp.in).');
  }
  return cleaned;
}

export function extractSubdomainFromHost(
  hostHeader: string | undefined,
  platformDomain = DEFAULT_PLATFORM_DOMAIN
): string | null {
  if (!hostHeader) return null;
  const host = String(hostHeader).split(',')[0].trim().toLowerCase().split(':')[0];
  if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    return null;
  }
  const root = platformDomain.toLowerCase();
  if (host === root) return null;
  if (host.endsWith(`.${root}`)) {
    const sub = host.slice(0, -(root.length + 1));
    if (sub && !sub.includes('.') && !RESERVED_SUBDOMAINS.has(sub)) {
      return sub;
    }
    return null;
  }
  // Ignore multi-tenant platform preview domains unless explicitly prefixed as <school>.<root>
  if (host.endsWith('.run.app') || host.endsWith('.web.app') || host.endsWith('.firebaseapp.com')) {
    return null;
  }
  const parts = host.split('.');
  if (parts.length >= 3 && !RESERVED_SUBDOMAINS.has(parts[0])) {
    return parts[0];
  }
  return null;
}

function slugifySchoolCode(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  if (!slug || slug.length < 3 || RESERVED_SUBDOMAINS.has(slug)) {
    return `${slug || 'school'}-erp`.slice(0, 24);
  }
  return slug;
}

function buildInitialRegistry(): SaaSRegistry {
  const primaryDb = loadDatabase(DEFAULT_SCHOOL_ID);
  const startDate = new Date().toISOString().slice(0, 10);
  const expiryDate = addMonthsIso(startDate, 12);
  const enterprise = DEFAULT_SAAS_PLANS[2];
  const initialStudentCount = Math.max(1, (primaryDb.Students || []).filter((s) => s.status === 'Active').length);
  const perStudentRate = enterprise.perStudentYearlyPrice || 200;
  const initialFee = initialStudentCount * perStudentRate;

  const primarySchool: TenantSchoolRecord = {
    id: DEFAULT_SCHOOL_ID,
    code: 'dream-academy',
    subdomain: 'dream-academy',
    name: primaryDb.Settings.schoolName || 'Dream Academy Hazirhat',
    address: primaryDb.Settings.address || 'Hazirhat, Assam',
    phone: primaryDb.Settings.phone || '+91 98640 78312',
    email: primaryDb.Settings.email || 'office@dreamacademyhazirhat.edu.in',
    principalName: primaryDb.Settings.principalName || 'M. H. Choudhury',
    session: primaryDb.Settings.session || '2026–2027',
    udiseCode: primaryDb.Settings.udiseCode || '',
    planId: enterprise.id,
    planName: enterprise.name,
    pricingMode: 'Per-Student',
    perStudentRate,
    billedStudentsCount: initialStudentCount,
    billingCycle: 'Yearly',
    subscriptionStatus: 'Active',
    startDate,
    expiryDate,
    priceAmount: initialFee,
    maxStudents: enterprise.maxStudents,
    maxStaff: enterprise.maxStaff,
    autoRenew: true,
    largeTitleImage: primaryDb.Settings.largeTitleImage || '',
    smallTitleImage: primaryDb.Settings.smallTitleImage || '',
    createdAt: new Date().toISOString(),
    lastActivityAt: primaryDb.Settings.lastSyncAt || new Date().toISOString(),
  };

  const initialInvoice: SaaSInvoiceRecord = {
    id: generateId('INV'),
    invoiceNo: '1001',
    schoolId: primarySchool.id,
    schoolName: primarySchool.name,
    schoolCode: primarySchool.code,
    planId: enterprise.id,
    planName: enterprise.name,
    pricingMode: 'Per-Student',
    billedStudentsCount: initialStudentCount,
    perStudentRate,
    billingCycle: 'Yearly',
    monthsCount: 12,
    amount: initialFee,
    discount: 0,
    netAmount: initialFee,
    paymentMode: 'UPI',
    transactionRef: 'SAAS-INIT-1001',
    status: 'Paid',
    periodStart: startDate,
    periodEnd: expiryDate,
    createdAt: new Date().toISOString(),
    paidAt: new Date().toISOString(),
    notes: `Initial flagship school subscription (${initialStudentCount} students × ₹${perStudentRate}/yr)`,
  };

  return {
    platformName: 'EduCloud SaaS — Multi-School ERP',
    platformDomain: DEFAULT_PLATFORM_DOMAIN,
    supportPhone: '+91 98640 78312',
    supportEmail: 'support@educlouderp.in',
    Plans: DEFAULT_SAAS_PLANS,
    Schools: [primarySchool],
    Invoices: [initialInvoice],
    SuperAdmins: [
      {
        id: 'USR-SUPER-ADMIN',
        username: 'superadmin@educlouderp.in',
        displayName: 'Platform Super Admin',
        email: 'superadmin@educlouderp.in',
        mobile: '',
        passwordHash: '',
        passwordSalt: '',
        active: true,
      },
    ],
  };
}

export function loadSaasRegistry(): SaaSRegistry {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(SAAS_REGISTRY_PATH)) {
    const initial = buildInitialRegistry();
    saveSaasRegistry(initial);
    return initial;
  }
  const raw = fs.readFileSync(SAAS_REGISTRY_PATH, 'utf8');
  const reg = JSON.parse(raw) as SaaSRegistry;
  if (!Array.isArray(reg.Plans) || reg.Plans.length === 0) reg.Plans = DEFAULT_SAAS_PLANS;
  else reg.Plans = reg.Plans.map(normalizeSaasPlan);
  if (!Array.isArray(reg.Schools)) reg.Schools = [];
  if (!Array.isArray(reg.Invoices)) reg.Invoices = [];
  if (!Array.isArray(reg.SuperAdmins) || reg.SuperAdmins.length === 0) {
    reg.SuperAdmins = [
      {
        id: 'USR-SUPER-ADMIN',
        username: 'superadmin@educlouderp.in',
        displayName: 'Platform Super Admin',
        email: 'superadmin@educlouderp.in',
        mobile: '',
        passwordHash: '',
        passwordSalt: '',
        active: true,
      },
    ];
  }
  if (!reg.platformDomain) {
    reg.platformDomain = DEFAULT_PLATFORM_DOMAIN;
  }
  reg.Schools = reg.Schools.map((s) => ({
    ...s,
    subdomain: s.subdomain || s.code,
    pricingMode: s.pricingMode || 'Per-Student',
    subscriptionStatus: computeEffectiveSubscriptionStatus(s),
  }));
  return reg;
}

export function saveSaasRegistry(reg: SaaSRegistry): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  reg.Schools = reg.Schools.map((s) => ({
    ...s,
    subdomain: s.subdomain || s.code,
    subscriptionStatus: computeEffectiveSubscriptionStatus(s),
  }));
  const tmpPath = `${SAAS_REGISTRY_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(reg, null, 2), 'utf8');
  fs.renameSync(tmpPath, SAAS_REGISTRY_PATH);
}

export function findSchoolByIdOrCode(reg: SaaSRegistry, identifier?: string): TenantSchoolRecord | undefined {
  const clean = String(identifier || '').trim().toLowerCase();
  if (!clean) return reg.Schools[0];
  return reg.Schools.find(
    (s) =>
      s.id.toLowerCase() === clean ||
      s.code.toLowerCase() === clean ||
      (s.subdomain || '').toLowerCase() === clean
  );
}

export function resolveSchoolFromRequest(
  reg: SaaSRegistry,
  params: { explicitIdentifier?: string; hostHeader?: string; customSubdomainHeader?: string }
): TenantSchoolRecord | undefined {
  const explicit = String(params.explicitIdentifier || '').trim();
  if (explicit) {
    return findSchoolByIdOrCode(reg, explicit) || reg.Schools[0];
  }
  const headerSub = String(params.customSubdomainHeader || '').trim().toLowerCase();
  if (headerSub) {
    const matchedHeader = findSchoolByIdOrCode(reg, headerSub);
    if (matchedHeader) return matchedHeader;
  }
  const hostSub = extractSubdomainFromHost(params.hostHeader, reg.platformDomain || DEFAULT_PLATFORM_DOMAIN);
  if (hostSub) {
    const matchedHost = findSchoolByIdOrCode(reg, hostSub);
    if (matchedHost) return matchedHost;
  }
  return reg.Schools[0];
}

export function getNextInvoiceNo(reg: SaaSRegistry): string {
  let maxNo = 1000;
  for (const inv of reg.Invoices) {
    const n = Number(String(inv.invoiceNo || '').replace(/\D+/g, ''));
    if (Number.isInteger(n) && n > maxNo) maxNo = n;
  }
  return String(maxNo + 1);
}

export function getNextSchoolId(reg: SaaSRegistry): string {
  let maxNum = 1;
  for (const sch of reg.Schools) {
    const m = /SCH-(\d+)/i.exec(sch.id);
    if (m) {
      const n = Number(m[1]);
      if (Number.isInteger(n) && n > maxNum) maxNum = n;
    }
  }
  return `SCH-${String(maxNum + 1).padStart(3, '0')}`;
}

export function getSchoolUsageCounts(schoolId: string): { activeStudents: number; activeStaff: number } {
  try {
    const db = loadDatabase(schoolId);
    return {
      activeStudents: (db.Students || []).filter((s) => s.status === 'Active').length,
      activeStaff: (db.Teachers || []).filter((t) => t.status === 'Active').length,
    };
  } catch {
    return { activeStudents: 0, activeStaff: 0 };
  }
}

export function getSchoolSubscriptionMeta(schoolId: string): SchoolSubscriptionMeta | null {
  const reg = loadSaasRegistry();
  const school = reg.Schools.find((s) => s.id === schoolId);
  if (!school) return null;
  const counts = getSchoolUsageCounts(school.id);
  const rawPlan = reg.Plans.find((p) => p.id === school.planId) || reg.Plans[0];
  const plan = rawPlan ? normalizeSaasPlan(rawPlan) : normalizeSaasPlan(DEFAULT_SAAS_PLANS[0]);
  const pricingMode: PricingMode = school.pricingMode || plan.pricingMode || 'Per-Student';
  const perStudentMonthlyPrice = plan.perStudentMonthlyPrice || 10;
  const perStudentYearlyPrice = plan.perStudentYearlyPrice || 100;
  const effectiveCycleForEstimate: BillingCycle = school.billingCycle === 'Trial' ? 'Monthly' : school.billingCycle;
  const rate =
    school.perStudentRate && school.perStudentRate > 0
      ? school.perStudentRate
      : effectiveCycleForEstimate === 'Yearly'
      ? perStudentYearlyPrice
      : perStudentMonthlyPrice;
  const estimatedCycleFee =
    pricingMode === 'Per-Student'
      ? Math.max(1, counts.activeStudents) * rate
      : effectiveCycleForEstimate === 'Yearly'
      ? plan.yearlyPrice
      : plan.monthlyPrice;

  return {
    schoolId: school.id,
    schoolCode: school.code,
    subdomain: school.subdomain || school.code,
    platformDomain: reg.platformDomain || DEFAULT_PLATFORM_DOMAIN,
    planId: school.planId,
    planName: school.planName,
    pricingMode,
    perStudentMonthlyPrice,
    perStudentYearlyPrice,
    perStudentRate: rate,
    estimatedCycleFee,
    billingCycle: school.billingCycle,
    subscriptionStatus: computeEffectiveSubscriptionStatus(school),
    expiryDate: school.expiryDate,
    maxStudents: school.maxStudents,
    maxStaff: school.maxStaff,
    activeStudents: counts.activeStudents,
    activeStaff: counts.activeStaff,
  };
}

export function syncSchoolSettingsToRegistry(schoolId: string, settings: SchoolSettings): void {
  const reg = loadSaasRegistry();
  const school = reg.Schools.find((s) => s.id === schoolId);
  if (!school) return;
  school.name = settings.schoolName;
  school.address = settings.address;
  school.phone = settings.phone;
  school.email = settings.email;
  school.principalName = settings.principalName;
  school.session = settings.session;
  school.udiseCode = settings.udiseCode;
  school.largeTitleImage = settings.largeTitleImage;
  school.smallTitleImage = settings.smallTitleImage;
  school.lastActivityAt = new Date().toISOString();
  saveSaasRegistry(reg);
}

export function checkSchoolSubscriptionAccess(schoolId: string): { ok: boolean; error?: string } {
  const reg = loadSaasRegistry();
  const school = reg.Schools.find((s) => s.id === schoolId);
  if (!school) {
    return { ok: false, error: 'School account does not exist in SaaS directory.' };
  }
  const status = computeEffectiveSubscriptionStatus(school);
  if (status === 'Suspended') {
    return {
      ok: false,
      error: `Subscription suspended for ${school.name}. Contact SaaS Super Admin (${reg.supportEmail}) to reactivate.`,
    };
  }
  if (status === 'Expired') {
    return {
      ok: false,
      error: `Subscription expired on ${school.expiryDate} for ${school.name}. Contact SaaS Super Admin (${reg.supportEmail}) to renew.`,
    };
  }
  return { ok: true };
}

export function provisionNewTenantSchool(params: {
  name: string;
  code?: string;
  subdomain?: string;
  address?: string;
  phone?: string;
  email?: string;
  principalName?: string;
  session?: string;
  udiseCode?: string;
  planId: string;
  billingCycle: BillingCycle;
  pricingMode?: PricingMode;
  expectedStudents?: number;
  customPerStudentRate?: number;
  paymentMode?: 'UPI' | 'Bank Transfer' | 'Cash' | 'Card' | 'Online';
  transactionRef?: string;
  discount?: number;
  adminUsername: string;
  adminDisplayName?: string;
  adminMobile?: string;
  adminPassword: string;
  isPublicSelfSignup?: boolean;
}): { school: TenantSchoolRecord; invoice: SaaSInvoiceRecord | null } {
  const reg = loadSaasRegistry();
  const rawPlan = reg.Plans.find((p) => p.id === params.planId && p.active) || reg.Plans[0];
  if (!rawPlan) {
    throw new Error('No active subscription plan available.');
  }
  const plan = normalizeSaasPlan(rawPlan);

  const cleanName = params.name.trim();
  if (!cleanName) throw new Error('School name is required.');
  if (!params.adminUsername.trim() || !params.adminPassword || params.adminPassword.length < 6) {
    throw new Error('School Admin username and password (min 6 chars) are required.');
  }

  const explicitSubRaw = (params.subdomain ?? params.code ?? '').trim();
  let candidateCode: string;
  if (explicitSubRaw && !params.isPublicSelfSignup) {
    candidateCode = sanitizeSubdomain(explicitSubRaw);
    const conflict = reg.Schools.find(
      (s) =>
        s.code.toLowerCase() === candidateCode ||
        (s.subdomain || '').toLowerCase() === candidateCode
    );
    if (conflict) {
      throw new Error(
        `Subdomain "${candidateCode}.${reg.platformDomain || DEFAULT_PLATFORM_DOMAIN}" is already assigned to ${conflict.name}.`
      );
    }
  } else {
    const baseCode = slugifySchoolCode(explicitSubRaw || cleanName);
    candidateCode = baseCode;
    let suffix = 2;
    while (
      reg.Schools.some(
        (s) =>
          s.code.toLowerCase() === candidateCode.toLowerCase() ||
          (s.subdomain || '').toLowerCase() === candidateCode.toLowerCase()
      )
    ) {
      candidateCode = `${baseCode.slice(0, 20)}-${suffix++}`;
    }
  }

  const schoolId = getNextSchoolId(reg);
  const startDate = new Date().toISOString().slice(0, 10);

  // Public self-signup always starts on a 14-day Trial (even if they pick a target plan to upgrade to)
  // Super Admin onboarding activates Paid Monthly/Yearly directly or Trial if requested.
  const effectiveCycle: BillingCycle = params.isPublicSelfSignup ? 'Trial' : params.billingCycle;
  const expiryDate =
    effectiveCycle === 'Trial'
      ? addDaysIso(startDate, 14)
      : effectiveCycle === 'Yearly'
      ? addMonthsIso(startDate, 12)
      : addMonthsIso(startDate, 1);

  const monthsCount = effectiveCycle === 'Yearly' ? 12 : effectiveCycle === 'Monthly' ? 1 : 0;
  const declaredStudents = Math.max(0, Math.trunc(Number(params.expectedStudents ?? 0)));

  const feeCalc = calculateSaasFee({
    plan,
    billingCycle: effectiveCycle,
    pricingMode: params.pricingMode || plan.pricingMode || 'Per-Student',
    studentCount: declaredStudents,
    customPerStudentRate: params.isPublicSelfSignup ? undefined : params.customPerStudentRate,
  });

  const discount = Math.max(0, Math.min(feeCalc.rawAmount, Number(params.discount || 0)));
  const netAmount = Math.max(0, feeCalc.rawAmount - discount);

  const { hash, salt } = hashPassword(params.adminPassword);

  const tenantDb = createBlankSchoolDatabase({
    schoolName: cleanName,
    address: params.address || 'India',
    phone: params.phone || params.adminMobile || '',
    email: params.email || params.adminUsername,
    principalName: params.principalName || params.adminDisplayName || 'Principal',
    session: params.session || '2026–2027',
    udiseCode: params.udiseCode || '',
    adminUsername: params.adminUsername,
    adminDisplayName: params.adminDisplayName || `${params.principalName || 'School'} (Admin)`,
    adminMobile: params.adminMobile || params.phone || '',
    adminPasswordHash: hash,
    adminPasswordSalt: salt,
  });

  saveDatabase(tenantDb, schoolId);

  const school: TenantSchoolRecord = {
    id: schoolId,
    code: candidateCode,
    subdomain: candidateCode,
    name: cleanName,
    address: tenantDb.Settings.address,
    phone: tenantDb.Settings.phone,
    email: tenantDb.Settings.email,
    principalName: tenantDb.Settings.principalName,
    session: tenantDb.Settings.session,
    udiseCode: tenantDb.Settings.udiseCode,
    planId: plan.id,
    planName: plan.name,
    pricingMode: feeCalc.pricingMode,
    perStudentRate: feeCalc.perStudentRate,
    billedStudentsCount: feeCalc.billedStudentsCount,
    billingCycle: effectiveCycle,
    subscriptionStatus: effectiveCycle === 'Trial' ? 'Trial' : 'Active',
    startDate,
    expiryDate,
    priceAmount: netAmount,
    maxStudents: plan.maxStudents,
    maxStaff: plan.maxStaff,
    autoRenew: effectiveCycle !== 'Trial',
    largeTitleImage: tenantDb.Settings.largeTitleImage || '',
    smallTitleImage: tenantDb.Settings.smallTitleImage || '',
    createdAt: new Date().toISOString(),
    lastActivityAt: new Date().toISOString(),
  };

  reg.Schools.push(school);

  let invoice: SaaSInvoiceRecord | null = null;
  if (effectiveCycle !== 'Trial' && netAmount > 0) {
    const rateNote =
      feeCalc.pricingMode === 'Per-Student'
        ? ` · ${feeCalc.billedStudentsCount} Students × ₹${feeCalc.perStudentRate}`
        : '';
    invoice = {
      id: generateId('INV'),
      invoiceNo: getNextInvoiceNo(reg),
      schoolId: school.id,
      schoolName: school.name,
      schoolCode: school.code,
      planId: plan.id,
      planName: plan.name,
      pricingMode: feeCalc.pricingMode,
      billedStudentsCount: feeCalc.billedStudentsCount,
      perStudentRate: feeCalc.perStudentRate,
      billingCycle: effectiveCycle,
      monthsCount,
      amount: feeCalc.rawAmount,
      discount,
      netAmount,
      paymentMode: params.paymentMode || 'UPI',
      transactionRef: (params.transactionRef || '').trim() || `SUB-${Date.now().toString().slice(-6)}`,
      status: 'Paid',
      periodStart: startDate,
      periodEnd: expiryDate,
      createdAt: new Date().toISOString(),
      paidAt: new Date().toISOString(),
      notes: `New school subscription (${plan.name} · ${effectiveCycle}${rateNote})`,
    };
    reg.Invoices.unshift(invoice);
  } else if (params.isPublicSelfSignup && params.billingCycle !== 'Trial') {
    // Record pending upgrade order for Super Admin follow-up using per-student or flat calculation
    const desiredMonths = params.billingCycle === 'Yearly' ? 12 : 1;
    const desiredCalc = calculateSaasFee({
      plan,
      billingCycle: params.billingCycle,
      pricingMode: params.pricingMode || plan.pricingMode || 'Per-Student',
      studentCount: Math.max(1, declaredStudents || 25),
    });
    const rateNote =
      desiredCalc.pricingMode === 'Per-Student'
        ? ` · ${desiredCalc.billedStudentsCount} Students × ₹${desiredCalc.perStudentRate}`
        : '';
    invoice = {
      id: generateId('INV'),
      invoiceNo: getNextInvoiceNo(reg),
      schoolId: school.id,
      schoolName: school.name,
      schoolCode: school.code,
      planId: plan.id,
      planName: plan.name,
      pricingMode: desiredCalc.pricingMode,
      billedStudentsCount: desiredCalc.billedStudentsCount,
      perStudentRate: desiredCalc.perStudentRate,
      billingCycle: params.billingCycle,
      monthsCount: desiredMonths,
      amount: desiredCalc.rawAmount,
      discount: 0,
      netAmount: desiredCalc.rawAmount,
      paymentMode: 'Online',
      transactionRef: 'TRIAL-PENDING-UPGRADE',
      status: 'Pending',
      periodStart: startDate,
      periodEnd: addMonthsIso(startDate, desiredMonths),
      createdAt: new Date().toISOString(),
      paidAt: null,
      notes: `Self-registered school on 14-day Trial; requested ${plan.name} (${params.billingCycle}${rateNote}).`,
    };
    reg.Invoices.unshift(invoice);
  }

  saveSaasRegistry(reg);
  return { school, invoice };
}

export function deleteTenantSchool(schoolId: string): TenantSchoolRecord {
  const cleanId = sanitizeSchoolId(schoolId);
  if (cleanId === DEFAULT_SCHOOL_ID) {
    throw new Error('Primary school cannot be deleted.');
  }
  const reg = loadSaasRegistry();
  const idx = reg.Schools.findIndex((s) => s.id === cleanId);
  if (idx === -1) {
    throw new Error('School not found.');
  }
  const [removed] = reg.Schools.splice(idx, 1);
  saveSaasRegistry(reg);

  const dbPath = resolveTenantDbPath(cleanId);
  if (dbPath.startsWith(TENANTS_DIR + path.sep) && fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
  return removed;
}

export function assignSchoolSubdomain(schoolId: string, rawSubdomain: string): TenantSchoolRecord {
  const cleanSub = sanitizeSubdomain(rawSubdomain);
  const reg = loadSaasRegistry();
  const school = reg.Schools.find((s) => s.id === schoolId);
  if (!school) {
    throw new Error('School not found.');
  }
  const conflict = reg.Schools.find(
    (s) =>
      s.id !== school.id &&
      (s.code.toLowerCase() === cleanSub || (s.subdomain || '').toLowerCase() === cleanSub)
  );
  if (conflict) {
    throw new Error(
      `Subdomain "${cleanSub}.${reg.platformDomain || DEFAULT_PLATFORM_DOMAIN}" is already assigned to ${conflict.name}.`
    );
  }
  school.subdomain = cleanSub;
  school.code = cleanSub;
  school.lastActivityAt = new Date().toISOString();
  saveSaasRegistry(reg);
  return school;
}

export function updatePlatformDomain(rawDomain: string): string {
  const cleanDomain = sanitizePlatformDomain(rawDomain);
  const reg = loadSaasRegistry();
  reg.platformDomain = cleanDomain;
  saveSaasRegistry(reg);
  return cleanDomain;
}
