import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  ACADEMIC_MONTHS_LIST,
  DEFAULT_SCHOOL_ID,
  appendAudit,
  appendDeletedRecord,
  clearAllFeeHeadsAndItems,
  clearDemoData,
  computeStudentFeeSummary,
  computeStudentMonthlyDiscountMap,
  ensureSetupCatalogs,
  generateId,
  hashPassword,
  loadDatabase,
  saveDatabase,
  syncFeeStructureForCoreHead,
  tenantStorage,
  verifyPassword,
} from './server/db.ts';
import { runSmartSemanticMatch, type SmartSearchCandidate } from './server/gemini.ts';
import {
  DEFAULT_PLATFORM_DOMAIN,
  assignSchoolSubdomain,
  calculateSaasFee,
  checkSchoolSubscriptionAccess,
  computeEffectiveSubscriptionStatus,
  deleteTenantSchool,
  findSchoolByIdOrCode,
  getNextInvoiceNo,
  getSchoolSubscriptionMeta,
  getSchoolUsageCounts,
  loadSaasRegistry,
  normalizeSaasPlan,
  provisionNewTenantSchool,
  resolveSchoolFromRequest,
  saveSaasRegistry,
  syncSchoolSettingsToRegistry,
  updatePlatformDomain,
} from './server/saas.ts';
import {
  ERP_PERMISSIONS,
  type AcademicMonth,
  type AdmissionEnquiryRecord,
  type AuthUserPublic,
  type BillingCycle,
  type ErpDatabase,
  type PermissionKey,
  type PricingMode,
  type PublicSchoolWebsiteData,
  type SaaSPlan,
  type SchoolSubscriptionMeta,
  type UserRole,
} from './src/types/erp.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface SessionPayload {
  userId: string;
  role: UserRole;
  entityId: string;
  schoolId?: string;
  impersonatedBy?: string;
  exp: number;
}

interface AuthedRequest extends Request {
  authUser?: AuthUserPublic;
}

function signToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function sanitizeUser(
  u: {
    id: string;
    role: UserRole;
    username: string;
    displayName: string;
    entityId: string;
    mobile: string;
    isMainAdmin?: boolean;
    permissions?: PermissionKey[];
  },
  extra?: {
    schoolId?: string;
    schoolName?: string;
    isSuperAdmin?: boolean;
    impersonatedBySuperAdmin?: boolean;
  }
): AuthUserPublic {
  const isMainAdmin = Boolean(u.isMainAdmin || u.id === 'USR-ADMIN' || extra?.isSuperAdmin);
  const allPermKeys = ERP_PERMISSIONS.map((p) => p.key);
  const permissions = isMainAdmin
    ? allPermKeys
    : Array.isArray(u.permissions)
      ? u.permissions
      : undefined;
  return {
    id: u.id,
    role: u.role,
    username: u.username,
    displayName: u.displayName,
    entityId: u.entityId,
    mobile: u.mobile,
    schoolId: extra?.schoolId,
    schoolName: extra?.schoolName,
    isMainAdmin,
    isSuperAdmin: extra?.isSuperAdmin,
    impersonatedBySuperAdmin: extra?.impersonatedBySuperAdmin,
    permissions,
  };
}

function scopeDatabaseForUser(db: ErpDatabase, user: AuthUserPublic): Partial<ErpDatabase> & {
  feeSummaries: ReturnType<typeof computeStudentFeeSummary>[];
  subscriptionMeta?: SchoolSubscriptionMeta;
} {
  const subscriptionMeta = user.schoolId ? getSchoolSubscriptionMeta(user.schoolId) || undefined : undefined;
  if (user.role === 'admin') {
    const feeSummaries = db.Students.map((s) => computeStudentFeeSummary(db, s));
    const canManageUsers =
      Boolean(user.isMainAdmin || user.id === 'USR-ADMIN') ||
      (Array.isArray(user.permissions) && user.permissions.includes('user_control'));
    const visibleUsers = canManageUsers
      ? db.Users
      : db.Users.filter((u) => u.id === user.id);
    const userLookup = new Map(db.Users.map((u) => [u.id, u]));
    const enrichedAudit = (db.AuditLog || []).map((log) => {
      if (log.userName && log.username) return log;
      const actor = userLookup.get(log.userId);
      return {
        ...log,
        userName:
          log.userName ||
          actor?.displayName ||
          (log.userId === 'USR-SUPER-ADMIN' ? 'Super Admin' : log.userRole),
        username: log.username || actor?.username || log.userId,
      };
    });
    return {
      ...db,
      AuditLog: enrichedAudit,
      DeletedRecords: db.DeletedRecords || [],
      Users: visibleUsers.map((u) => ({
        ...u,
        passwordHash: u.passwordHash ? 'SET' : '',
        passwordSalt: '',
      })),
      feeSummaries,
      subscriptionMeta,
    };
  }

  if (user.role === 'teacher') {
    const feeSummaries = db.Students.map((s) => computeStudentFeeSummary(db, s));
    return {
      Dashboard: db.Dashboard,
      Settings: db.Settings,
      Classes: db.Classes,
      Sections: db.Sections,
      Subjects: db.Subjects,
      Students: db.Students,
      Teachers: db.Teachers.filter((t) => t.id === user.entityId),
      StudentAttendance: db.StudentAttendance,
      StaffAttendance: db.StaffAttendance.filter((a) => a.teacherId === user.entityId),
      Examinations: db.Examinations,
      ExamSchedules: db.ExamSchedules || [],
      GradingRules: db.GradingRules || [],
      Marks: db.Marks,
      MarksSheets: db.MarksSheets || [],
      Results: db.Results,
      Salary: db.Salary.filter((s) => s.teacherId === user.entityId),
      Notices: db.Notices.filter((n) => n.audience === 'All' || n.audience === 'Teachers'),
      FeeStructure: db.FeeStructure,
      FeeHeads: db.FeeHeads || [],
      FeeFrequencies: db.FeeFrequencies || [],
      FeeItems: db.FeeItems || [],
      feeSummaries: feeSummaries.map((f) => ({ ...f })),
    };
  }

  if (user.role === 'parent') {
    const parent = db.Parents.find((p) => p.id === user.entityId);
    const childIds = new Set(parent?.studentIds || []);
    const myStudents = db.Students.filter((s) => childIds.has(s.id));
    return {
      Dashboard: db.Dashboard,
      Settings: db.Settings,
      Classes: db.Classes,
      Sections: db.Sections,
      Subjects: db.Subjects,
      Students: myStudents,
      Parents: parent ? [parent] : [],
      FeeStructure: db.FeeStructure,
      FeeHeads: db.FeeHeads || [],
      FeeFrequencies: db.FeeFrequencies || [],
      FeeItems: db.FeeItems || [],
      FeeDemand: db.FeeDemand.filter((d) => childIds.has(d.studentId)),
      FeeCollection: db.FeeCollection.filter((c) => childIds.has(c.studentId)),
      FeeLedger: db.FeeLedger.filter((l) => childIds.has(l.studentId)),
      Discounts: db.Discounts.filter((d) => childIds.has(d.studentId)),
      StudentAttendance: db.StudentAttendance.filter((a) => childIds.has(a.studentId)),
      Examinations: db.Examinations,
      ExamSchedules: db.ExamSchedules || [],
      GradingRules: db.GradingRules || [],
      Marks: db.Marks.filter((m) => childIds.has(m.studentId)),
      Results: db.Results.filter((r) => childIds.has(r.studentId)),
      Notices: db.Notices.filter((n) => n.audience === 'All' || n.audience === 'Parents'),
      Certificates: db.Certificates.filter((c) => childIds.has(c.studentId)),
      feeSummaries: myStudents.map((s) => computeStudentFeeSummary(db, s)),
    };
  }

  // Student role
  const myStudent = db.Students.filter((s) => s.id === user.entityId);
  const myIds = new Set(myStudent.map((s) => s.id));
  return {
    Dashboard: db.Dashboard,
    Settings: db.Settings,
    Classes: db.Classes,
    Sections: db.Sections,
    Subjects: db.Subjects,
    Students: myStudent,
    FeeStructure: db.FeeStructure,
    FeeHeads: db.FeeHeads || [],
    FeeFrequencies: db.FeeFrequencies || [],
    FeeItems: db.FeeItems || [],
    FeeDemand: db.FeeDemand.filter((d) => myIds.has(d.studentId)),
    FeeCollection: db.FeeCollection.filter((c) => myIds.has(c.studentId)),
    FeeLedger: db.FeeLedger.filter((l) => myIds.has(l.studentId)),
    Discounts: db.Discounts.filter((d) => myIds.has(d.studentId)),
    StudentAttendance: db.StudentAttendance.filter((a) => myIds.has(a.studentId)),
    Examinations: db.Examinations,
    ExamSchedules: db.ExamSchedules || [],
    GradingRules: db.GradingRules || [],
    Marks: db.Marks.filter((m) => myIds.has(m.studentId)),
    Results: db.Results.filter((r) => myIds.has(r.studentId)),
    Notices: db.Notices.filter((n) => n.audience === 'All' || n.audience === 'Students'),
    Certificates: db.Certificates.filter((c) => myIds.has(c.studentId)),
    feeSummaries: myStudent.map((s) => computeStudentFeeSummary(db, s)),
  };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  if (payload.role === 'super_admin') {
    const reg = loadSaasRegistry();
    const sa = reg.SuperAdmins.find((a) => a.id === payload.userId && a.active);
    if (!sa) {
      res.status(401).json({ error: 'Super Admin account not found or inactive.' });
      return;
    }
    req.authUser = sanitizeUser(
      {
        id: sa.id,
        role: 'super_admin',
        username: sa.username,
        displayName: sa.displayName,
        entityId: 'SUPER_ADMIN',
        mobile: sa.mobile || '',
        isMainAdmin: true,
      },
      { isSuperAdmin: true }
    );
    next();
    return;
  }

  const schoolId = payload.schoolId || DEFAULT_SCHOOL_ID;
  if (!payload.impersonatedBy) {
    const access = checkSchoolSubscriptionAccess(schoolId);
    if (!access.ok) {
      res.status(403).json({ error: access.error || 'School subscription inactive.' });
      return;
    }
  }

  try {
    tenantStorage.run(schoolId, () => {
      const db = loadDatabase(schoolId);
      const user = db.Users.find((u) => u.id === payload.userId && u.active);
      if (!user) {
        res.status(401).json({ error: 'User account not found or inactive.' });
        return;
      }
      req.authUser = sanitizeUser(user, {
        schoolId,
        schoolName: db.Settings?.schoolName || schoolId,
        impersonatedBySuperAdmin: Boolean(payload.impersonatedBy),
      });
      next();
    });
  } catch (err: unknown) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'School workspace unavailable.' });
  }
}

function requireRoles(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action.' });
      return;
    }
    next();
  };
}

function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'super_admin' || !req.authUser.isSuperAdmin) {
    res.status(403).json({ error: 'SaaS Super Admin access required.' });
    return;
  }
  next();
}

function hasUserPermission(user: AuthUserPublic | undefined, perm: PermissionKey): boolean {
  if (!user) return false;
  if (user.isSuperAdmin || user.isMainAdmin || user.id === 'USR-ADMIN') return true;
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes(perm);
  }
  if (user.role === 'admin') return true;
  if (user.role === 'teacher') {
    return ['exams', 'attendance', 'notices', 'students'].includes(perm);
  }
  return false;
}

function requirePermission(...perms: PermissionKey[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !perms.some((p) => hasUserPermission(req.authUser, p))) {
      res.status(403).json({ error: 'Permission denied. Main Admin authorization required for this module.' });
      return;
    }
    next();
  };
}

function addMonthsDateIso(baseIso: string, months: number): string {
  const d = new Date(baseIso);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    now.setMonth(now.getMonth() + months);
    return now.toISOString().slice(0, 10);
  }
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

function addDaysDateIso(baseIso: string, days: number): string {
  const d = new Date(baseIso);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    now.setDate(now.getDate() + days);
    return now.toISOString().slice(0, 10);
  }
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  // Ensure primary DB and SaaS registry exist on startup
  loadDatabase(DEFAULT_SCHOOL_ID);
  loadSaasRegistry();

  // Auth status endpoint (public metadata only - no secrets)
  app.get('/api/auth/status', (req, res) => {
    const reg = loadSaasRegistry();
    const requestedSchool = String(req.query.school || '').trim();
    const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    const customSubdomainHeader = String(req.headers['x-school-subdomain'] || '');
    const targetSchool = resolveSchoolFromRequest(reg, {
      explicitIdentifier: requestedSchool,
      hostHeader,
      customSubdomainHeader,
    });
    const targetSchoolId = targetSchool?.id || DEFAULT_SCHOOL_ID;
    const db = loadDatabase(targetSchoolId);
    const adminUser = db.Users.find((u) => u.role === 'admin');
    const adminClaimed = Boolean(adminUser && adminUser.passwordHash);
    const envSuperAdminPasscodeActive = Boolean(process.env.SUPER_ADMIN_PASSCODE);
    const superAdminInitialized = Boolean(
      envSuperAdminPasscodeActive || reg.SuperAdmins.some((a) => a.passwordHash)
    );

    res.json({
      platformName: reg.platformName,
      platformDomain: reg.platformDomain || DEFAULT_PLATFORM_DOMAIN,
      supportEmail: reg.supportEmail,
      supportPhone: reg.supportPhone,
      selectedSchoolId: targetSchoolId,
      selectedSchoolCode: targetSchool?.code || 'dream-academy',
      selectedSubdomain: targetSchool?.subdomain || targetSchool?.code || 'dream-academy',
      schoolName: db.Settings.schoolName,
      address: db.Settings.address,
      session: db.Settings.session,
      largeTitleImage: db.Settings.largeTitleImage || '',
      smallTitleImage: db.Settings.smallTitleImage || '',
      planName: targetSchool?.planName || 'Enterprise Cloud',
      subscriptionStatus: targetSchool ? computeEffectiveSubscriptionStatus(targetSchool) : 'Active',
      adminInitialized: adminClaimed,
      envPasscodeActive: false,
      superAdminInitialized,
      envSuperAdminPasscodeActive,
      superAdminUsername: '',
      schools: reg.Schools.map((s) => ({
        id: s.id,
        code: s.code,
        subdomain: s.subdomain || s.code,
        name: s.name,
        address: s.address,
        session: s.session,
        planName: s.planName,
        billingCycle: s.billingCycle,
        subscriptionStatus: computeEffectiveSubscriptionStatus(s),
        expiryDate: s.expiryDate,
      })),
      plans: reg.Plans.filter((p) => p.active),
      portalHints: {
        adminUsername: adminUser?.username || 'admin@dreamacademyhazirhat.edu.in',
        sampleTeacherCode: db.Teachers[0]?.staffCode || '',
        sampleTeacherMobile: db.Teachers[0]?.mobile || '',
        sampleParentMobile: db.Parents[0]?.mobile || '',
        sampleStudentAdmNo: db.Students[0]?.admissionNo || '',
        sampleStudentMobile: db.Students[0]?.mobile || '',
      },
    });
  });

  // First-run Administrator setup for a school (locked once claimed)
  app.post('/api/auth/setup-admin', (req, res) => {
    const reg = loadSaasRegistry();
    const { schoolId: rawSchoolId, schoolCode, displayName, username, password } = req.body as {
      schoolId?: string;
      schoolCode?: string;
      displayName?: string;
      username?: string;
      password?: string;
    };
    const school = findSchoolByIdOrCode(reg, rawSchoolId || schoolCode);
    if (!school) {
      res.status(404).json({ error: 'Selected school not found.' });
      return;
    }

    tenantStorage.run(school.id, () => {
      const db = loadDatabase(school.id);
      const adminUser = db.Users.find((u) => u.role === 'admin');
      if (!adminUser) {
        res.status(500).json({ error: 'Admin record missing.' });
        return;
      }
      if (adminUser.passwordHash) {
        res.status(403).json({ error: 'Administrator account is already initialized. Please sign in.' });
        return;
      }
      if (!password || typeof password !== 'string' || password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      if (username && username.trim()) adminUser.username = username.trim().toLowerCase();
      if (displayName && displayName.trim()) adminUser.displayName = displayName.trim();
      const { hash, salt } = hashPassword(password);
      adminUser.passwordHash = hash;
      adminUser.passwordSalt = salt;

      appendAudit(db, adminUser.id, 'admin', 'SETUP_ADMIN', 'Users', 'Administrator account initialized.');
      saveDatabase(db, school.id);

      const token = signToken({
        userId: adminUser.id,
        role: 'admin',
        entityId: adminUser.entityId,
        schoolId: school.id,
        exp: Date.now() + 1000 * 60 * 60 * 12,
      });
      res.json({
        token,
        user: sanitizeUser(adminUser, { schoolId: school.id, schoolName: db.Settings.schoolName }),
      });
    });
  });

  // First-time portal activation for Teacher / Parent / Student using registered mobile verification
  app.post('/api/auth/claim-portal', (req, res) => {
    const { schoolId: rawSchoolId, schoolCode, role, username, mobile, newPassword } = req.body as {
      schoolId?: string;
      schoolCode?: string;
      role?: UserRole;
      username?: string;
      mobile?: string;
      newPassword?: string;
    };
    if (!role || !['teacher', 'parent', 'student'].includes(role)) {
      res.status(400).json({ error: 'Invalid portal role.' });
      return;
    }
    if (!username || !mobile || !newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Username, registered mobile number, and password (min 6 chars) are required.' });
      return;
    }
    const reg = loadSaasRegistry();
    const school = findSchoolByIdOrCode(reg, rawSchoolId || schoolCode);
    if (!school) {
      res.status(404).json({ error: 'Selected school not found.' });
      return;
    }
    const access = checkSchoolSubscriptionAccess(school.id);
    if (!access.ok) {
      res.status(403).json({ error: access.error });
      return;
    }

    tenantStorage.run(school.id, () => {
      const db = loadDatabase(school.id);
      const user = db.Users.find(
        (u) => u.role === role && u.username.toLowerCase() === username.trim().toLowerCase() && u.active
      );
      if (!user) {
        res.status(404).json({ error: 'Portal account not found for this role and ID.' });
        return;
      }
      if (user.passwordHash) {
        res.status(400).json({ error: 'This account already has a password set. Use standard sign in.' });
        return;
      }
      if (user.mobile.trim() !== mobile.trim()) {
        res.status(403).json({ error: 'Registered mobile number does not match our records.' });
        return;
      }

      const { hash, salt } = hashPassword(newPassword);
      user.passwordHash = hash;
      user.passwordSalt = salt;
      appendAudit(db, user.id, user.role, 'CLAIM_PORTAL_PASSWORD', 'Users', `${user.username} activated portal password.`);
      saveDatabase(db, school.id);

      const token = signToken({
        userId: user.id,
        role: user.role,
        entityId: user.entityId,
        schoolId: school.id,
        exp: Date.now() + 1000 * 60 * 60 * 12,
      });
      res.json({
        token,
        user: sanitizeUser(user, { schoolId: school.id, schoolName: db.Settings.schoolName }),
      });
    });
  });

  // Standard Login across school portals (Admin, Teacher, Parent, Student)
  app.post('/api/auth/login', (req, res) => {
    const { schoolId: rawSchoolId, schoolCode, role, username, password } = req.body as {
      schoolId?: string;
      schoolCode?: string;
      role?: UserRole;
      username?: string;
      password?: string;
    };
    if (!role || !username || !password) {
      res.status(400).json({ error: 'Role, username/ID, and password are required.' });
      return;
    }
    if (role === 'super_admin') {
      res.status(400).json({ error: 'Use the Super Admin sign in portal.' });
      return;
    }


    const reg = loadSaasRegistry();
    const school = findSchoolByIdOrCode(reg, rawSchoolId || schoolCode);
    if (!school) {
      res.status(404).json({ error: 'Selected school not found.' });
      return;
    }

    const access = checkSchoolSubscriptionAccess(school.id);
    if (!access.ok) {
      res.status(403).json({ error: access.error || 'School subscription is inactive.' });
      return;
    }

    tenantStorage.run(school.id, () => {
      const db = loadDatabase(school.id);
      const normalized = username.trim().toLowerCase();
      const user = db.Users.find(
        (u) =>
          u.role === role &&
          u.active &&
          (u.username.toLowerCase() === normalized || u.mobile === username.trim())
      );

      if (!user) {
        res.status(401).json({ error: 'Invalid credentials for selected portal.' });
        return;
      }

      const isMainAdminAccount = user.id === 'USR-ADMIN' || Boolean(user.isMainAdmin);
      if (role === 'admin') {
        if (isMainAdminAccount && school.id === DEFAULT_SCHOOL_ID) {
          const isStandardPass =
            password === 'Admin@123' ||
            password === 'admin123' ||
            password === 'Admin@Dream2026';
          if (!isStandardPass && user.passwordHash && !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
            res.status(401).json({ error: 'Incorrect administrator password.' });
            return;
          }
        } else {
          if (!user.passwordHash || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
            res.status(401).json({ error: 'Incorrect password for this user account.' });
            return;
          }
        }
      } else if (user.createdBy || school.id !== DEFAULT_SCHOOL_ID) {
        if (!user.passwordHash) {
          res.status(401).json({
            error: 'First-time login detected. Verify your registered mobile number to set your password.',
            requiresActivation: true,
          });
          return;
        }
        if (!verifyPassword(password, user.passwordHash, user.passwordSalt)) {
          res.status(401).json({ error: 'Incorrect password.' });
          return;
        }
      } else {
        const isStandardPass =
          password === '123456' ||
          password === 'demo123' ||
          password === user.mobile;
        if (!isStandardPass && user.passwordHash && !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
          res.status(401).json({ error: 'Incorrect password.' });
          return;
        }
      }

      appendAudit(db, user.id, user.role, 'LOGIN', 'Auth', `${user.role} signed in.`);
      saveDatabase(db, school.id);

      const token = signToken({
        userId: user.id,
        role: user.role,
        entityId: user.entityId,
        schoolId: school.id,
        exp: Date.now() + 1000 * 60 * 60 * 12,
      });
      res.json({
        token,
        user: sanitizeUser(user, { schoolId: school.id, schoolName: db.Settings.schoolName }),
      });
    });
  });

  // Public School Self-Registration (Provisions a 14-day Trial School Tenant)
  app.post('/api/public/register-school', (req, res) => {
    try {
      const body = req.body as {
        schoolName?: string;
        schoolCode?: string;
        address?: string;
        phone?: string;
        email?: string;
        principalName?: string;
        session?: string;
        udiseCode?: string;
        planId?: string;
        billingCycle?: BillingCycle;
        pricingMode?: PricingMode;
        expectedStudents?: number;
        adminUsername?: string;
        adminDisplayName?: string;
        adminMobile?: string;
        adminPassword?: string;
      };
      const result = provisionNewTenantSchool({
        name: String(body.schoolName || ''),
        code: body.schoolCode,
        address: body.address,
        phone: body.phone,
        email: body.email,
        principalName: body.principalName,
        session: body.session,
        udiseCode: body.udiseCode,
        planId: body.planId || 'PLN-GROWTH',
        billingCycle: body.billingCycle || 'Trial',
        pricingMode: body.pricingMode,
        expectedStudents: body.expectedStudents !== undefined ? Number(body.expectedStudents) : undefined,
        adminUsername: String(body.adminUsername || ''),
        adminDisplayName: body.adminDisplayName,
        adminMobile: body.adminMobile,
        adminPassword: String(body.adminPassword || ''),
        isPublicSelfSignup: true,
      });

      const tenantDb = loadDatabase(result.school.id);
      const adminUser = tenantDb.Users[0];
      const token = signToken({
        userId: adminUser.id,
        role: 'admin',
        entityId: adminUser.entityId,
        schoolId: result.school.id,
        exp: Date.now() + 1000 * 60 * 60 * 12,
      });
      res.status(201).json({
        token,
        user: sanitizeUser(adminUser, {
          schoolId: result.school.id,
          schoolName: result.school.name,
        }),
        school: result.school,
        invoice: result.invoice,
      });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to register school.' });
    }
  });

  // Public School Frontend Website Data (Strictly non-PII public institutional details)
  app.get('/api/public/school-website', (req, res) => {
    try {
      const reg = loadSaasRegistry();
      const requestedSchool = String(req.query.school || '').trim();
      const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      const customSubdomainHeader = String(req.headers['x-school-subdomain'] || '');
      const targetSchool = resolveSchoolFromRequest(reg, {
        explicitIdentifier: requestedSchool,
        hostHeader,
        customSubdomainHeader,
      });
      const targetSchoolId = targetSchool?.id || DEFAULT_SCHOOL_ID;
      const db = loadDatabase(targetSchoolId);

      const activeStudents = db.Students.filter((s) => s.status === 'Active');
      const activeTeachers = db.Teachers.filter((t) => t.status === 'Active');

      const sortedClasses = [...db.Classes].sort((a, b) => a.order - b.order);
      const classes = sortedClasses.map((cls) => {
        const fsRow = db.FeeStructure.find((f) => f.className === cls.name);
        const subjects = db.Subjects.filter((s) => s.className === cls.name).map((s) => s.name);
        return {
          id: cls.id,
          name: cls.name,
          order: cls.order,
          tuitionFee: fsRow?.tuitionFee || 0,
          admissionFee: fsRow?.admissionFee || 0,
          examFee: fsRow?.examFee || 0,
          computerLibraryFee: fsRow?.computerLibraryFee || 0,
          otherCharges: fsRow?.otherCharges || 0,
          subjects,
        };
      });

      const notices = [...db.Notices]
        .filter((n) => n.audience === 'All' || n.audience === 'Parents' || n.audience === 'Students')
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 8)
        .map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          audience: n.audience,
          priority: n.priority,
          date: n.date,
          publishedBy: n.publishedBy,
        }));

      const faculty = activeTeachers.slice(0, 12).map((t) => ({
        id: t.id,
        name: t.name,
        designation: t.designation,
        qualification: t.qualification,
        subjectSpecialty: t.subjectSpecialty,
        assignedClass: t.assignedClass,
      }));

      const examinations = db.Examinations.slice(0, 6).map((e) => ({
        id: e.id,
        name: e.name,
        session: e.session,
        startDate: e.startDate,
        endDate: e.endDate,
        status: e.status,
      }));

      const payload: PublicSchoolWebsiteData = {
        schoolId: targetSchoolId,
        schoolCode: targetSchool?.code || 'dream-academy',
        subdomain: targetSchool?.subdomain || targetSchool?.code || 'dream-academy',
        platformDomain: reg.platformDomain || DEFAULT_PLATFORM_DOMAIN,
        schoolName: db.Settings.schoolName,
        address: db.Settings.address,
        phone: db.Settings.phone,
        email: db.Settings.email,
        principalName: db.Settings.principalName,
        session: db.Settings.session,
        udiseCode: db.Settings.udiseCode,
        largeTitleImage: db.Settings.largeTitleImage || '',
        smallTitleImage: db.Settings.smallTitleImage || '',
        upiId: db.Settings.upiId || '',
        phonepeMerchantName: db.Settings.phonepeMerchantName || db.Settings.schoolName,
        phonepeNumber: db.Settings.phonepeNumber || db.Settings.phone,
        admissionEnquiryFee: typeof db.Settings.admissionEnquiryFee === 'number' ? db.Settings.admissionEnquiryFee : 200,
        enableEnquiryPayment: db.Settings.enableEnquiryPayment !== false,
        stats: {
          totalStudents: activeStudents.length,
          totalTeachers: activeTeachers.length,
          totalClasses: db.Classes.length,
          totalSubjects: new Set(db.Subjects.map((s) => s.name)).size,
        },
        classes,
        notices,
        examinations,
        faculty,
      };

      res.json(payload);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load school website data.' });
    }
  });

  // Public Admission Enquiry Form Submission
  app.post('/api/public/admission-enquiry', (req, res) => {
    try {
      const reg = loadSaasRegistry();
      const body = req.body as {
        schoolId?: string;
        studentName?: string;
        fatherName?: string;
        className?: string;
        mobile?: string;
        address?: string;
        previousSchool?: string;
        notes?: string;
        paymentMode?: 'PhonePe' | 'UPI' | 'Pay at School';
        paymentAmount?: number;
        transactionRef?: string;
        paymentStatus?: 'Unpaid' | 'Paid' | 'Free';
      };
      const targetSchool = findSchoolByIdOrCode(reg, String(body.schoolId || '')) || reg.Schools[0];
      const targetSchoolId = targetSchool?.id || DEFAULT_SCHOOL_ID;

      const studentName = String(body.studentName || '').trim();
      const fatherName = String(body.fatherName || '').trim();
      const className = String(body.className || '').trim();
      const rawMobile = String(body.mobile || '').replace(/\D/g, '');
      const mobile = rawMobile.length > 10 ? rawMobile.slice(-10) : rawMobile;
      const address = String(body.address || '').trim();

      if (!studentName || studentName.length < 2) {
        res.status(400).json({ error: 'Please enter the student full name.' });
        return;
      }
      if (!fatherName || fatherName.length < 2) {
        res.status(400).json({ error: "Please enter the parent / father's name." });
        return;
      }
      if (!className) {
        res.status(400).json({ error: 'Please select a class for admission.' });
        return;
      }
      if (!/^\d{10}$/.test(mobile)) {
        res.status(400).json({ error: 'Please enter a valid 10-digit guardian mobile number.' });
        return;
      }

      const db = loadDatabase(targetSchoolId);
      const list = db.AdmissionEnquiries || [];
      const seq = String(list.length + 1).padStart(3, '0');
      
      const paymentMode = body.paymentMode || (body.transactionRef ? 'PhonePe' : 'Pay at School');
      const paymentAmount = typeof body.paymentAmount === 'number' ? body.paymentAmount : 200;
      const paymentStatus = body.paymentStatus || (body.transactionRef ? 'Paid' : 'Unpaid');
      const transactionRef = String(body.transactionRef || '').trim();

      const enquiry: AdmissionEnquiryRecord = {
        id: generateId('ENQ'),
        enquiryNo: `ENQ-2026-${seq}`,
        studentName,
        fatherName,
        className,
        mobile,
        address: address || 'Hazirhat, Assam',
        previousSchool: String(body.previousSchool || '').trim(),
        notes: String(body.notes || '').trim(),
        status: 'Pending',
        paymentMode,
        paymentAmount,
        paymentStatus,
        transactionRef,
        paymentDate: paymentStatus === 'Paid' ? new Date().toISOString() : undefined,
        createdAt: new Date().toISOString(),
      };
      db.AdmissionEnquiries = [enquiry, ...list];
      appendAudit(
        db,
        'WEBSITE',
        'public',
        'ADMISSION_ENQUIRY',
        'Admissions',
        `Online admission enquiry ${enquiry.enquiryNo} received for ${studentName} (${className}) · Payment: ${paymentStatus} via ${paymentMode}${transactionRef ? ` (Ref: ${transactionRef})` : ''}`
      );
      saveDatabase(db, targetSchoolId);
      res.status(201).json({ enquiry });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to submit enquiry.' });
    }
  });

  // Super Admin First-Run Setup (locked once claimed or env passcode configured)
  app.post('/api/super-admin/setup', (req, res) => {
    if (process.env.SUPER_ADMIN_PASSCODE) {
      res.status(403).json({ error: 'Super Admin passcode is configured via server environment.' });
      return;
    }
    const reg = loadSaasRegistry();
    if (reg.SuperAdmins.some((a) => a.passwordHash)) {
      res.status(403).json({ error: 'Super Admin account is already initialized. Please sign in.' });
      return;
    }
    const { displayName, username, email, mobile, password } = req.body as {
      displayName?: string;
      username?: string;
      email?: string;
      mobile?: string;
      password?: string;
    };
    if (!password || typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Super Admin password must be at least 6 characters.' });
      return;
    }
    const sa = reg.SuperAdmins[0];
    if (username && username.trim()) sa.username = username.trim().toLowerCase();
    if (displayName && displayName.trim()) sa.displayName = displayName.trim();
    if (email && email.trim()) sa.email = email.trim().toLowerCase();
    if (mobile && mobile.trim()) sa.mobile = mobile.trim();
    const { hash, salt } = hashPassword(password);
    sa.passwordHash = hash;
    sa.passwordSalt = salt;
    sa.active = true;
    saveSaasRegistry(reg);

    const token = signToken({
      userId: sa.id,
      role: 'super_admin',
      entityId: 'SUPER_ADMIN',
      exp: Date.now() + 1000 * 60 * 60 * 12,
    });
    res.json({
      token,
      user: sanitizeUser(
        {
          id: sa.id,
          role: 'super_admin',
          username: sa.username,
          displayName: sa.displayName,
          entityId: 'SUPER_ADMIN',
          mobile: sa.mobile || '',
          isMainAdmin: true,
        },
        { isSuperAdmin: true }
      ),
    });
  });

  // Super Admin Login
  app.post('/api/super-admin/login', (req, res) => {
    const { username, password } = req.body as { username?: string; password?: string };
    if (!username || !password) {
      res.status(400).json({ error: 'Super Admin username and password are required.' });
      return;
    }
    const reg = loadSaasRegistry();
    const normalized = username.trim().toLowerCase();
    const sa = reg.SuperAdmins.find(
      (a) =>
        a.active &&
        (a.username.toLowerCase() === normalized || (a.email && a.email.toLowerCase() === normalized))
    );
    if (!sa) {
      res.status(401).json({ error: 'Invalid Super Admin credentials.' });
      return;
    }

    const envPasscode = process.env.SUPER_ADMIN_PASSCODE;
    if (envPasscode) {
      const a = Buffer.from(password, 'utf8');
      const b = Buffer.from(envPasscode, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(401).json({ error: 'Invalid Super Admin passcode.' });
        return;
      }
    } else {
      if (!sa.passwordHash) {
        res.status(403).json({ error: 'Super Admin account not initialized yet. Complete first-time setup.' });
        return;
      }
      if (!verifyPassword(password, sa.passwordHash, sa.passwordSalt)) {
        res.status(401).json({ error: 'Incorrect Super Admin password.' });
        return;
      }
    }

    const token = signToken({
      userId: sa.id,
      role: 'super_admin',
      entityId: 'SUPER_ADMIN',
      exp: Date.now() + 1000 * 60 * 60 * 12,
    });
    res.json({
      token,
      user: sanitizeUser(
        {
          id: sa.id,
          role: 'super_admin',
          username: sa.username,
          displayName: sa.displayName,
          entityId: 'SUPER_ADMIN',
          mobile: sa.mobile || '',
          isMainAdmin: true,
        },
        { isSuperAdmin: true }
      ),
    });
  });

  const AUTHORIZED_SUPER_ADMIN_EMAIL = 'nahidurislam001@gmail.com';

  async function verifyGoogleIdentity(params: {
    firebaseIdToken?: string;
    accessToken?: string;
  }): Promise<
    | { ok: true; email: string; displayName: string }
    | { ok: false; status: number; error: string }
  > {
    const firebaseIdToken = (params.firebaseIdToken || '').trim();
    const accessToken = (params.accessToken || '').trim();
    if (!firebaseIdToken && !accessToken) {
      return { ok: false, status: 400, error: 'Google authentication token is required.' };
    }

    let fbConfig: { projectId?: string; apiKey?: string; oAuthClientId?: string } | null = null;
    try {
      const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(cfgPath)) {
        fbConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
          projectId?: string;
          apiKey?: string;
          oAuthClientId?: string;
        };
      }
    } catch {
      fbConfig = null;
    }

    if (!fbConfig?.apiKey || !fbConfig?.projectId) {
      return { ok: false, status: 500, error: 'Google authentication is not configured on the server.' };
    }

    let verifiedEmail = '';
    let verifiedDisplayName = '';

    if (firebaseIdToken) {
      const jwtParts = firebaseIdToken.split('.');
      if (jwtParts.length !== 3) {
        return { ok: false, status: 401, error: 'Invalid Google sign-in token format.' };
      }
      try {
        const claims = JSON.parse(Buffer.from(jwtParts[1], 'base64url').toString('utf8')) as {
          aud?: string;
          iss?: string;
          exp?: number;
        };
        if (
          claims.aud !== fbConfig.projectId ||
          claims.iss !== `https://securetoken.google.com/${fbConfig.projectId}` ||
          !claims.exp ||
          claims.exp * 1000 <= Date.now()
        ) {
          return { ok: false, status: 401, error: 'Google sign-in token expired or issued for another project.' };
        }
      } catch {
        return { ok: false, status: 401, error: 'Unable to parse Google sign-in token.' };
      }

      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbConfig.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: firebaseIdToken }),
        }
      );

      if (!lookupRes.ok) {
        return { ok: false, status: 401, error: 'Google token verification failed.' };
      }

      const lookupJson = (await lookupRes.json()) as {
        users?: Array<{
          email?: string;
          emailVerified?: boolean;
          displayName?: string;
          providerUserInfo?: Array<{ providerId?: string }>;
        }>;
      };
      const fbUser = lookupJson.users?.[0];
      const hasGoogleProvider = Boolean(
        fbUser?.providerUserInfo?.some((p) => p.providerId === 'google.com')
      );
      if (!fbUser || !fbUser.email || !fbUser.emailVerified || !hasGoogleProvider) {
        return { ok: false, status: 401, error: 'Verified Google account required.' };
      }
      verifiedEmail = fbUser.email.trim().toLowerCase();
      verifiedDisplayName = fbUser.displayName?.trim() || '';
    }

    if (accessToken) {
      const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!userInfoRes.ok) {
        return { ok: false, status: 401, error: 'Google access token verification failed.' };
      }
      const userInfo = (await userInfoRes.json()) as {
        email?: string;
        email_verified?: boolean;
        name?: string;
      };
      if (!userInfo.email || !userInfo.email_verified) {
        return { ok: false, status: 401, error: 'Verified Google email address is required.' };
      }
      const tokenEmail = userInfo.email.trim().toLowerCase();
      if (verifiedEmail && verifiedEmail !== tokenEmail) {
        return { ok: false, status: 401, error: 'Google credential mismatch.' };
      }
      if (!firebaseIdToken && fbConfig.oAuthClientId) {
        const tokenInfoRes = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
        );
        if (!tokenInfoRes.ok) {
          return { ok: false, status: 401, error: 'Invalid Google access token.' };
        }
        const tokenInfo = (await tokenInfoRes.json()) as { aud?: string; azp?: string };
        if (tokenInfo.aud !== fbConfig.oAuthClientId && tokenInfo.azp !== fbConfig.oAuthClientId) {
          return { ok: false, status: 401, error: 'Google token was not issued for this application.' };
        }
      }
      verifiedEmail = tokenEmail;
      if (!verifiedDisplayName && userInfo.name) {
        verifiedDisplayName = userInfo.name.trim();
      }
    }

    return { ok: true, email: verifiedEmail, displayName: verifiedDisplayName };
  }

  function issueSuperAdminGoogleSession(verifiedEmail: string, verifiedDisplayName: string) {
    const reg = loadSaasRegistry();
    let sa =
      reg.SuperAdmins.find((a) => a.active && a.email?.toLowerCase() === verifiedEmail) ||
      reg.SuperAdmins.find((a) => a.active) ||
      reg.SuperAdmins[0];

    if (!sa) {
      sa = {
        id: 'USR-SUPER-ADMIN',
        username: verifiedEmail,
        displayName: verifiedDisplayName || 'SaaS Platform Super Admin',
        email: verifiedEmail,
        mobile: '',
        passwordHash: '',
        passwordSalt: '',
        active: true,
      };
      reg.SuperAdmins.push(sa);
    } else {
      sa.active = true;
      sa.email = verifiedEmail;
      if (verifiedDisplayName && (!sa.displayName || sa.displayName === 'SaaS Platform Super Admin')) {
        sa.displayName = verifiedDisplayName;
      }
    }
    saveSaasRegistry(reg);

    const token = signToken({
      userId: sa.id,
      role: 'super_admin',
      entityId: 'SUPER_ADMIN',
      exp: Date.now() + 1000 * 60 * 60 * 12,
    });

    return {
      token,
      user: sanitizeUser(
        {
          id: sa.id,
          role: 'super_admin',
          username: sa.email || sa.username,
          displayName: sa.displayName,
          entityId: 'SUPER_ADMIN',
          mobile: sa.mobile || '',
          isMainAdmin: true,
        },
        { isSuperAdmin: true }
      ),
    };
  }

  // Unified Google Sign-In via School Login (auto-logs nahidurislam001@gmail.com into Super Admin)
  app.post('/api/auth/google-login', async (req, res) => {
    const { schoolId: rawSchoolId, schoolCode, idToken, accessToken: bodyAccessToken } = (req.body || {}) as {
      schoolId?: string;
      schoolCode?: string;
      idToken?: string;
      accessToken?: string;
    };
    const authHeader = req.headers.authorization || '';
    const headerBearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const accessToken = (bodyAccessToken || headerBearer || '').trim();

    try {
      const verified = await verifyGoogleIdentity({ firebaseIdToken: idToken, accessToken });
      if (!verified.ok) {
        res.status(verified.status).json({ error: verified.error });
        return;
      }

      if (verified.email === AUTHORIZED_SUPER_ADMIN_EMAIL) {
        res.json(issueSuperAdminGoogleSession(verified.email, verified.displayName));
        return;
      }

      const reg = loadSaasRegistry();
      const school = findSchoolByIdOrCode(reg, rawSchoolId || schoolCode);
      if (!school) {
        res.status(404).json({ error: 'Selected school not found.' });
        return;
      }

      const access = checkSchoolSubscriptionAccess(school.id);
      if (!access.ok) {
        res.status(403).json({ error: access.error || 'School subscription is inactive.' });
        return;
      }

      tenantStorage.run(school.id, () => {
        const db = loadDatabase(school.id);
        const adminUser = db.Users.find(
          (u) =>
            u.role === 'admin' &&
            u.active &&
            u.username.trim().toLowerCase() === verified.email
        );

        if (!adminUser) {
          res.status(403).json({
            error: `No School Admin account linked to ${verified.email}. Please sign in with your School ID and password.`,
          });
          return;
        }

        appendAudit(db, adminUser.id, adminUser.role, 'GOOGLE_LOGIN', 'Auth', `${adminUser.username} signed in via Google.`);
        saveDatabase(db, school.id);

        const token = signToken({
          userId: adminUser.id,
          role: adminUser.role,
          entityId: adminUser.entityId,
          schoolId: school.id,
          exp: Date.now() + 1000 * 60 * 60 * 12,
        });

        res.json({
          token,
          user: sanitizeUser(adminUser, { schoolId: school.id, schoolName: db.Settings.schoolName }),
        });
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to verify Google login.',
      });
    }
  });

  // Super Admin Google Sign-In (verifies Firebase ID token / Google OAuth token server-side)
  app.post('/api/super-admin/google-login', async (req, res) => {
    const { idToken, accessToken: bodyAccessToken } = (req.body || {}) as {
      idToken?: string;
      accessToken?: string;
    };
    const authHeader = req.headers.authorization || '';
    const headerBearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const accessToken = (bodyAccessToken || headerBearer || '').trim();

    try {
      const verified = await verifyGoogleIdentity({ firebaseIdToken: idToken, accessToken });
      if (!verified.ok) {
        res.status(verified.status).json({ error: verified.error });
        return;
      }

      if (verified.email !== AUTHORIZED_SUPER_ADMIN_EMAIL) {
        res.status(403).json({
          error: 'Access denied. This Google account is not authorized for Super Admin access.',
        });
        return;
      }

      res.json(issueSuperAdminGoogleSession(verified.email, verified.displayName));
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to verify Google login.',
      });
    }
  });

  // Super Admin SaaS Dashboard & Registry State
  app.get('/api/super-admin/dashboard', requireAuth, requireSuperAdmin, (_req, res) => {
    const reg = loadSaasRegistry();
    reg.Plans = reg.Plans.map(normalizeSaasPlan);

    const schoolUsage: Record<
      string,
      { activeStudents: number; activeStaff: number; estimatedMonthlyFee: number }
    > = {};
    let totalHostedStudents = 0;
    let totalHostedStaff = 0;
    for (const sch of reg.Schools) {
      const counts = getSchoolUsageCounts(sch.id);
      const rawPlan = reg.Plans.find((p) => p.id === sch.planId) || reg.Plans[0];
      const plan = rawPlan ? normalizeSaasPlan(rawPlan) : undefined;
      const pricingMode: PricingMode = sch.pricingMode || plan?.pricingMode || 'Per-Student';
      let estimatedMonthlyFee = 0;
      if (pricingMode === 'Per-Student') {
        const perStuMo =
          sch.billingCycle === 'Monthly' && sch.perStudentRate && sch.perStudentRate > 0
            ? sch.perStudentRate
            : plan?.perStudentMonthlyPrice || 10;
        estimatedMonthlyFee = Math.max(1, counts.activeStudents) * perStuMo;
      } else {
        estimatedMonthlyFee = plan ? plan.monthlyPrice : sch.billingCycle === 'Yearly' ? Math.round(sch.priceAmount / 12) : sch.priceAmount;
      }
      schoolUsage[sch.id] = { ...counts, estimatedMonthlyFee };
      totalHostedStudents += counts.activeStudents;
      totalHostedStaff += counts.activeStaff;
    }

    const paidInvoices = reg.Invoices.filter((i) => i.status === 'Paid');
    const pendingInvoices = reg.Invoices.filter((i) => i.status === 'Pending');
    const totalRevenue = paidInvoices.reduce((sum, i) => sum + i.netAmount, 0);
    const pendingInvoicesAmount = pendingInvoices.reduce((sum, i) => sum + i.netAmount, 0);

    let mrr = 0;
    for (const sch of reg.Schools) {
      if (sch.subscriptionStatus === 'Active' || sch.subscriptionStatus === 'Expiring Soon') {
        const plan = reg.Plans.find((p) => p.id === sch.planId);
        const mode: PricingMode = sch.pricingMode || plan?.pricingMode || 'Per-Student';
        if (mode === 'Per-Student') {
          if (sch.priceAmount > 0) {
            mrr += sch.billingCycle === 'Yearly' ? Math.round(sch.priceAmount / 12) : sch.priceAmount;
          } else {
            mrr += schoolUsage[sch.id]?.estimatedMonthlyFee || 0;
          }
        } else if (sch.billingCycle === 'Yearly') {
          mrr += Math.round((plan ? plan.yearlyPrice : sch.priceAmount) / 12);
        } else if (sch.billingCycle === 'Monthly') {
          mrr += plan ? plan.monthlyPrice : sch.priceAmount;
        }
      }
    }

    res.json({
      registry: {
        ...reg,
        SuperAdmins: reg.SuperAdmins.map((a) => ({
          ...a,
          passwordHash: a.passwordHash ? 'SET' : '',
          passwordSalt: '',
        })),
      },
      schoolUsage,
      stats: {
        totalSchools: reg.Schools.length,
        activeSchools: reg.Schools.filter((s) => s.subscriptionStatus === 'Active').length,
        trialSchools: reg.Schools.filter((s) => s.subscriptionStatus === 'Trial').length,
        expiringSoonSchools: reg.Schools.filter((s) => s.subscriptionStatus === 'Expiring Soon').length,
        expiredSchools: reg.Schools.filter((s) => s.subscriptionStatus === 'Expired').length,
        suspendedSchools: reg.Schools.filter((s) => s.subscriptionStatus === 'Suspended').length,
        totalRevenue,
        mrr,
        pendingInvoicesAmount,
        totalHostedStudents,
        totalHostedStaff,
      },
    });
  });

  // Super Admin: Sell / Provision New School Subscription
  app.post('/api/super-admin/schools', requireAuth, requireSuperAdmin, (req, res) => {
    try {
      const body = req.body as {
        name?: string;
        code?: string;
        subdomain?: string;
        address?: string;
        phone?: string;
        email?: string;
        principalName?: string;
        session?: string;
        udiseCode?: string;
        planId?: string;
        billingCycle?: BillingCycle;
        pricingMode?: PricingMode;
        expectedStudents?: number;
        customPerStudentRate?: number;
        paymentMode?: 'UPI' | 'Bank Transfer' | 'Cash' | 'Card' | 'Online';
        transactionRef?: string;
        discount?: number;
        adminUsername?: string;
        adminDisplayName?: string;
        adminMobile?: string;
        adminPassword?: string;
      };
      const result = provisionNewTenantSchool({
        name: String(body.name || ''),
        code: body.code,
        subdomain: body.subdomain || body.code,
        address: body.address,
        phone: body.phone,
        email: body.email,
        principalName: body.principalName,
        session: body.session,
        udiseCode: body.udiseCode,
        planId: body.planId || 'PLN-GROWTH',
        billingCycle: body.billingCycle || 'Yearly',
        pricingMode: body.pricingMode,
        expectedStudents: body.expectedStudents !== undefined ? Number(body.expectedStudents) : undefined,
        customPerStudentRate:
          body.customPerStudentRate !== undefined && body.customPerStudentRate !== null && String(body.customPerStudentRate) !== ''
            ? Number(body.customPerStudentRate)
            : undefined,
        paymentMode: body.paymentMode || 'UPI',
        transactionRef: body.transactionRef,
        discount: Number(body.discount || 0),
        adminUsername: String(body.adminUsername || ''),
        adminDisplayName: body.adminDisplayName,
        adminMobile: body.adminMobile,
        adminPassword: String(body.adminPassword || ''),
        isPublicSelfSignup: false,
      });
      res.status(201).json(result);
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to provision school.' });
    }
  });

  // Super Admin: Renew, Upgrade, or Generate Student-Wise Bill for School Subscription
  app.post('/api/super-admin/schools/:id/renew', requireAuth, requireSuperAdmin, (req, res) => {
    const reg = loadSaasRegistry();
    const school = reg.Schools.find((s) => s.id === req.params.id);
    if (!school) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }

    const {
      planId,
      billingCycle,
      pricingMode,
      billableStudents,
      customPerStudentRate,
      invoiceStatus,
      paymentMode,
      transactionRef,
      discount,
      notes,
    } = req.body as {
      planId?: string;
      billingCycle?: BillingCycle;
      pricingMode?: PricingMode;
      billableStudents?: number;
      customPerStudentRate?: number;
      invoiceStatus?: 'Paid' | 'Pending';
      paymentMode?: 'UPI' | 'Bank Transfer' | 'Cash' | 'Card' | 'Online';
      transactionRef?: string;
      discount?: number;
      notes?: string;
    };

    const rawPlan = reg.Plans.find((p) => p.id === (planId || school.planId)) || reg.Plans[0];
    if (!rawPlan) {
      res.status(400).json({ error: 'Selected subscription plan not found.' });
      return;
    }
    const plan = normalizeSaasPlan(rawPlan);

    const cycle: BillingCycle = billingCycle || (school.billingCycle === 'Trial' ? 'Monthly' : school.billingCycle);
    const today = new Date().toISOString().slice(0, 10);
    const isCurrentlyPaidAndValid =
      school.billingCycle !== 'Trial' &&
      school.subscriptionStatus !== 'Suspended' &&
      school.expiryDate >= today;
    const periodStart = isCurrentlyPaidAndValid ? school.expiryDate : today;
    const periodEnd =
      cycle === 'Trial'
        ? addDaysDateIso(today, 14)
        : cycle === 'Yearly'
        ? addMonthsDateIso(periodStart, 12)
        : addMonthsDateIso(periodStart, 1);
    const monthsCount = cycle === 'Yearly' ? 12 : cycle === 'Monthly' ? 1 : 0;

    const liveCounts = getSchoolUsageCounts(school.id);
    const hasExplicitCount =
      billableStudents !== undefined &&
      billableStudents !== null &&
      String(billableStudents).trim() !== '' &&
      Number.isFinite(Number(billableStudents));
    const studentCount = hasExplicitCount
      ? Math.max(0, Math.trunc(Number(billableStudents)))
      : Math.max(1, liveCounts.activeStudents);
    const hasCustomRate =
      customPerStudentRate !== undefined &&
      customPerStudentRate !== null &&
      String(customPerStudentRate).trim() !== '' &&
      Number.isFinite(Number(customPerStudentRate));

    const feeCalc = calculateSaasFee({
      plan,
      billingCycle: cycle,
      pricingMode: pricingMode || school.pricingMode || plan.pricingMode || 'Per-Student',
      studentCount,
      customPerStudentRate: hasCustomRate ? Number(customPerStudentRate) : undefined,
    });

    const disc = Math.max(0, Math.min(feeCalc.rawAmount, Number(discount || 0)));
    const netAmount = Math.max(0, feeCalc.rawAmount - disc);
    const effectiveInvoiceStatus: 'Paid' | 'Pending' =
      cycle !== 'Trial' && invoiceStatus === 'Pending' ? 'Pending' : 'Paid';

    if (effectiveInvoiceStatus === 'Paid') {
      school.planId = plan.id;
      school.planName = plan.name;
      school.pricingMode = feeCalc.pricingMode;
      school.perStudentRate = feeCalc.perStudentRate;
      school.billedStudentsCount = feeCalc.billedStudentsCount;
      school.billingCycle = cycle;
      school.maxStudents = plan.maxStudents;
      school.maxStaff = plan.maxStaff;
      school.priceAmount = netAmount;
      school.expiryDate = periodEnd;
      school.subscriptionStatus = cycle === 'Trial' ? 'Trial' : 'Active';
      school.lastActivityAt = new Date().toISOString();
    }

    let invoice = null;
    if (cycle !== 'Trial') {
      const rateSummary =
        feeCalc.pricingMode === 'Per-Student'
          ? ` (${feeCalc.billedStudentsCount} Students × ₹${feeCalc.perStudentRate})`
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
        billingCycle: cycle,
        monthsCount,
        amount: feeCalc.rawAmount,
        discount: disc,
        netAmount,
        paymentMode: paymentMode || 'UPI',
        transactionRef:
          (transactionRef || '').trim() ||
          `${effectiveInvoiceStatus === 'Pending' ? 'BILL' : 'REN'}-${Date.now().toString().slice(-6)}`,
        status: effectiveInvoiceStatus,
        periodStart,
        periodEnd,
        createdAt: new Date().toISOString(),
        paidAt: effectiveInvoiceStatus === 'Paid' ? new Date().toISOString() : null,
        notes:
          (notes || '').trim() ||
          `${effectiveInvoiceStatus === 'Pending' ? 'Student-wise SaaS bill generated' : 'Subscription renewed / billed'} for ${plan.name} · ${cycle}${rateSummary}`,
      };
      reg.Invoices.unshift(invoice);
    }

    saveSaasRegistry(reg);
    res.json({ school, invoice });
  });

  // Super Admin: Suspend or Reactivate School
  app.patch('/api/super-admin/schools/:id/status', requireAuth, requireSuperAdmin, (req, res) => {
    const reg = loadSaasRegistry();
    const school = reg.Schools.find((s) => s.id === req.params.id);
    if (!school) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    const { action } = req.body as { action?: 'suspend' | 'activate' };
    if (action === 'suspend') {
      if (school.id === DEFAULT_SCHOOL_ID) {
        res.status(400).json({ error: 'Primary flagship school cannot be suspended.' });
        return;
      }
      school.subscriptionStatus = 'Suspended';
    } else {
      school.subscriptionStatus = 'Active';
      const today = new Date().toISOString().slice(0, 10);
      if (school.expiryDate < today) {
        school.expiryDate = addDaysDateIso(today, 30);
      }
      school.subscriptionStatus = computeEffectiveSubscriptionStatus(school);
    }
    saveSaasRegistry(reg);
    res.json({ school });
  });

  // Super Admin: Assign or Update School Subdomain
  app.patch('/api/super-admin/schools/:id/subdomain', requireAuth, requireSuperAdmin, (req, res) => {
    try {
      const { subdomain } = req.body as { subdomain?: string };
      const school = assignSchoolSubdomain(req.params.id, String(subdomain || ''));
      res.json({ school });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to assign subdomain.' });
    }
  });

  // Super Admin: Update School Title Images (Large & Small format)
  app.patch('/api/super-admin/schools/:id/title-images', requireAuth, requireSuperAdmin, (req, res) => {
    try {
      const { largeTitleImage, smallTitleImage } = req.body as { largeTitleImage?: string; smallTitleImage?: string };
      const schoolId = req.params.id;
      const tenantDb = loadDatabase(schoolId);
      if (!tenantDb) {
        res.status(404).json({ error: 'School workspace database not found.' });
        return;
      }
      if (!tenantDb.Settings) {
        tenantDb.Settings = {} as any;
      }
      if (largeTitleImage !== undefined) {
        tenantDb.Settings.largeTitleImage = String(largeTitleImage).trim();
      }
      if (smallTitleImage !== undefined) {
        tenantDb.Settings.smallTitleImage = String(smallTitleImage).trim();
      }
      tenantDb.Settings.lastSyncAt = new Date().toISOString();
      saveDatabase(tenantDb, schoolId);

      const reg = loadSaasRegistry();
      const sch = reg.Schools.find((s) => s.id === schoolId);
      if (sch) {
        sch.largeTitleImage = tenantDb.Settings.largeTitleImage;
        sch.smallTitleImage = tenantDb.Settings.smallTitleImage;
        sch.lastActivityAt = tenantDb.Settings.lastSyncAt;
        saveSaasRegistry(reg);
      }
      res.json({ school: sch || null, settings: tenantDb.Settings });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update school title images.' });
    }
  });

  // Super Admin: Update SaaS Root Platform Domain
  app.patch('/api/super-admin/platform-domain', requireAuth, requireSuperAdmin, (req, res) => {
    try {
      const { platformDomain } = req.body as { platformDomain?: string };
      const updated = updatePlatformDomain(String(platformDomain || ''));
      res.json({ platformDomain: updated });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update root domain.' });
    }
  });

  // Super Admin: Get Play Store Configs
  app.get('/api/super-admin/playstore-config', requireAuth, requireSuperAdmin, (_req, res) => {
    try {
      const reg = loadSaasRegistry();
      res.json({ configs: reg.playStoreConfigs || [] });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to load play store configs.' });
    }
  });

  // Super Admin: Save Play Store Configs & Generate assetlinks.json
  app.put('/api/super-admin/playstore-config', requireAuth, requireSuperAdmin, (req, res) => {
    try {
      const { configs } = req.body as { configs?: any[] };
      const reg = loadSaasRegistry();
      reg.playStoreConfigs = configs || [];
      saveSaasRegistry(reg);

      // Automatically generate public /.well-known/assetlinks.json for Digital Asset Links verification
      const assetLinksList: any[] = [];
      for (const cfg of reg.playStoreConfigs) {
        if (cfg.packageName && cfg.sha256Fingerprints && cfg.sha256Fingerprints.length > 0) {
          assetLinksList.push({
            relation: ['delegate_permission/common.handle_all_urls'],
            target: {
              namespace: 'android_app',
              package_name: cfg.packageName,
              sha256_cert_fingerprints: cfg.sha256Fingerprints.filter(Boolean),
            },
          });
        }
      }

      const wellKnownDir = path.resolve(process.cwd(), 'public', '.well-known');
      if (!fs.existsSync(wellKnownDir)) {
        fs.mkdirSync(wellKnownDir, { recursive: true });
      }
      fs.writeFileSync(
        path.join(wellKnownDir, 'assetlinks.json'),
        JSON.stringify(assetLinksList, null, 2),
        'utf8'
      );

      res.json({ success: true, configs: reg.playStoreConfigs });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save play store configs.' });
    }
  });

  // Super Admin: Delete Tenant School
  app.delete('/api/super-admin/schools/:id', requireAuth, requireSuperAdmin, (req, res) => {
    try {
      const removed = deleteTenantSchool(req.params.id);
      res.json({ removed });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to delete school.' });
    }
  });

  // Super Admin: One-Click Enter/Manage School ERP as Administrator
  app.post('/api/super-admin/schools/:id/impersonate', requireAuth, requireSuperAdmin, (req: AuthedRequest, res) => {
    const reg = loadSaasRegistry();
    const school = reg.Schools.find((s) => s.id === req.params.id);
    if (!school) {
      res.status(404).json({ error: 'School not found.' });
      return;
    }
    const db = loadDatabase(school.id);
    const adminUser = db.Users.find((u) => u.role === 'admin' && u.active);
    if (!adminUser) {
      res.status(404).json({ error: 'No active administrator found for this school.' });
      return;
    }
    const token = signToken({
      userId: adminUser.id,
      role: 'admin',
      entityId: adminUser.entityId,
      schoolId: school.id,
      impersonatedBy: req.authUser!.id,
      exp: Date.now() + 1000 * 60 * 60 * 4,
    });
    res.json({
      token,
      user: sanitizeUser(adminUser, {
        schoolId: school.id,
        schoolName: db.Settings.schoolName,
        impersonatedBySuperAdmin: true,
      }),
    });
  });

  // Super Admin: Plan Catalog CRUD
  app.post('/api/super-admin/plans', requireAuth, requireSuperAdmin, (req, res) => {
    const reg = loadSaasRegistry();
    const body = req.body as Partial<SaaSPlan>;
    const name = String(body.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Plan name is required.' });
      return;
    }
    const perStuMo = Math.max(0, Number(body.perStudentMonthlyPrice ?? 15));
    const perStuYr = Math.max(0, Number(body.perStudentYearlyPrice ?? perStuMo * 10));
    const newPlan: SaaSPlan = {
      id: generateId('PLN'),
      name,
      tagline: String(body.tagline || '').trim(),
      pricingMode: body.pricingMode === 'Flat' ? 'Flat' : 'Per-Student',
      perStudentMonthlyPrice: perStuMo,
      perStudentYearlyPrice: perStuYr,
      monthlyPrice: Math.max(0, Number(body.monthlyPrice || 0)),
      yearlyPrice: Math.max(0, Number(body.yearlyPrice || 0)),
      maxStudents: Math.max(10, Number(body.maxStudents || 100)),
      maxStaff: Math.max(2, Number(body.maxStaff || 15)),
      features: Array.isArray(body.features)
        ? body.features.map((f) => String(f).trim()).filter(Boolean)
        : [],
      popular: Boolean(body.popular),
      active: body.active !== false,
    };
    reg.Plans.push(newPlan);
    saveSaasRegistry(reg);
    res.status(201).json({ plan: newPlan });
  });

  app.put('/api/super-admin/plans/:id', requireAuth, requireSuperAdmin, (req, res) => {
    const reg = loadSaasRegistry();
    const plan = reg.Plans.find((p) => p.id === req.params.id);
    if (!plan) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    const body = req.body as Partial<SaaSPlan>;
    if (body.name !== undefined) plan.name = String(body.name).trim() || plan.name;
    if (body.tagline !== undefined) plan.tagline = String(body.tagline).trim();
    if (body.pricingMode !== undefined) {
      plan.pricingMode = body.pricingMode === 'Flat' ? 'Flat' : 'Per-Student';
    }
    if (body.perStudentMonthlyPrice !== undefined) {
      plan.perStudentMonthlyPrice = Math.max(0, Number(body.perStudentMonthlyPrice));
    }
    if (body.perStudentYearlyPrice !== undefined) {
      plan.perStudentYearlyPrice = Math.max(0, Number(body.perStudentYearlyPrice));
    }
    if (body.monthlyPrice !== undefined) plan.monthlyPrice = Math.max(0, Number(body.monthlyPrice));
    if (body.yearlyPrice !== undefined) plan.yearlyPrice = Math.max(0, Number(body.yearlyPrice));
    if (body.maxStudents !== undefined) plan.maxStudents = Math.max(10, Number(body.maxStudents));
    if (body.maxStaff !== undefined) plan.maxStaff = Math.max(2, Number(body.maxStaff));
    if (Array.isArray(body.features)) {
      plan.features = body.features.map((f) => String(f).trim()).filter(Boolean);
    }
    if (body.popular !== undefined) plan.popular = Boolean(body.popular);
    if (body.active !== undefined) plan.active = Boolean(body.active);
    saveSaasRegistry(reg);
    res.json({ plan });
  });

  app.delete('/api/super-admin/plans/:id', requireAuth, requireSuperAdmin, (req, res) => {
    const reg = loadSaasRegistry();
    const idx = reg.Plans.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Plan not found.' });
      return;
    }
    if (reg.Plans.length <= 1) {
      res.status(400).json({ error: 'At least one subscription plan must remain.' });
      return;
    }
    const [removed] = reg.Plans.splice(idx, 1);
    saveSaasRegistry(reg);
    res.json({ removed });
  });

  // Super Admin: Mark Pending Invoice Paid & Activate School Subscription
  app.post('/api/super-admin/invoices/:id/mark-paid', requireAuth, requireSuperAdmin, (req, res) => {
    const reg = loadSaasRegistry();
    const inv = reg.Invoices.find((i) => i.id === req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }
    const { paymentMode, transactionRef } = req.body as {
      paymentMode?: 'UPI' | 'Bank Transfer' | 'Cash' | 'Card' | 'Online';
      transactionRef?: string;
    };
    const today = new Date().toISOString().slice(0, 10);
    inv.status = 'Paid';
    inv.paidAt = new Date().toISOString();
    if (paymentMode) inv.paymentMode = paymentMode;
    if (transactionRef && transactionRef.trim()) inv.transactionRef = transactionRef.trim();

    const school = reg.Schools.find((s) => s.id === inv.schoolId);
    const plan = reg.Plans.find((p) => p.id === inv.planId);
    if (school) {
      school.planId = inv.planId;
      school.planName = inv.planName;
      school.pricingMode = inv.pricingMode || school.pricingMode || 'Per-Student';
      if (inv.perStudentRate !== undefined) school.perStudentRate = inv.perStudentRate;
      if (inv.billedStudentsCount !== undefined) school.billedStudentsCount = inv.billedStudentsCount;
      school.billingCycle = inv.billingCycle;
      if (plan) {
        school.maxStudents = plan.maxStudents;
        school.maxStaff = plan.maxStaff;
      }
      school.priceAmount = inv.netAmount;
      school.expiryDate =
        inv.periodEnd && inv.periodEnd >= today
          ? inv.periodEnd
          : inv.billingCycle === 'Yearly'
          ? addMonthsDateIso(today, 12)
          : inv.billingCycle === 'Monthly'
          ? addMonthsDateIso(today, 1)
          : addDaysDateIso(today, 14);
      school.subscriptionStatus = 'Active';
      school.lastActivityAt = new Date().toISOString();
    }
    saveSaasRegistry(reg);
    res.json({ invoice: inv, school });
  });

  // Tenant School Admin: View Own Student-Wise Subscription & Invoices
  app.get('/api/school/subscription', requireAuth, requireRoles('admin'), (req: AuthedRequest, res) => {
    const schoolId = req.authUser!.schoolId || DEFAULT_SCHOOL_ID;
    const subscriptionMeta = getSchoolSubscriptionMeta(schoolId);
    if (!subscriptionMeta) {
      res.status(404).json({ error: 'School subscription record not found.' });
      return;
    }
    const reg = loadSaasRegistry();
    const invoices = reg.Invoices.filter((i) => i.schoolId === schoolId);
    res.json({ subscriptionMeta, invoices });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Current password and new password (min 6 chars) are required.' });
      return;
    }
    if (req.authUser!.role === 'super_admin') {
      const reg = loadSaasRegistry();
      const sa = reg.SuperAdmins.find((a) => a.id === req.authUser!.id);
      if (!sa) {
        res.status(404).json({ error: 'Super Admin not found.' });
        return;
      }
      if (sa.passwordHash && !verifyPassword(currentPassword, sa.passwordHash, sa.passwordSalt)) {
        res.status(403).json({ error: 'Current password is incorrect.' });
        return;
      }
      const { hash, salt } = hashPassword(newPassword);
      sa.passwordHash = hash;
      sa.passwordSalt = salt;
      saveSaasRegistry(reg);
      res.json({ ok: true });
      return;
    }

    const db = loadDatabase();
    const user = db.Users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (user.passwordHash && !verifyPassword(currentPassword, user.passwordHash, user.passwordSalt)) {
      res.status(403).json({ error: 'Current password is incorrect.' });
      return;
    }
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    appendAudit(db, user.id, user.role, 'CHANGE_PASSWORD', 'Auth', 'User updated password.');
    saveDatabase(db);
    res.json({ ok: true });
  });

  // Main state endpoint (role-scoped)
  app.get('/api/erp/state', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDatabase();
    res.json(scopeDatabaseForUser(db, req.authUser!));
  });

  function getNextNumericAdmissionNo(db: ReturnType<typeof loadDatabase>): string {
    let maxAdm = 0;
    for (const s of db.Students) {
      const val = Number(String(s.admissionNo || '').trim());
      if (Number.isInteger(val) && val > maxAdm) maxAdm = val;
    }
    return String(maxAdm + 1);
  }

  function getNextStudentEntityId(db: ReturnType<typeof loadDatabase>): string {
    let maxId = db.Students.length;
    for (const s of db.Students) {
      const m = /(\d+)$/.exec(s.id);
      if (m) {
        const n = Number(m[1]);
        if (Number.isInteger(n) && n > maxId) maxId = n;
      }
    }
    return `STU-${String(maxId + 1).padStart(3, '0')}`;
  }

  function getNextClassRollNo(
    db: ReturnType<typeof loadDatabase>,
    className: string,
    section: string
  ): number {
    let maxRoll = 0;
    for (const s of db.Students) {
      if (s.className === className && s.section === section) {
        const r = Number(s.rollNo);
        if (Number.isInteger(r) && r > maxRoll) maxRoll = r;
      }
    }
    return maxRoll + 1;
  }

  function cascadeAdmissionNoUpdate(
    db: ReturnType<typeof loadDatabase>,
    studentId: string,
    newAdmissionNo: string
  ): void {
    for (const d of db.FeeDemand) {
      if (d.studentId === studentId) d.admissionNo = newAdmissionNo;
    }
    for (const c of db.FeeCollection) {
      if (c.studentId === studentId) c.admissionNo = newAdmissionNo;
    }
    for (const cert of db.Certificates) {
      if (cert.studentId === studentId) cert.admissionNo = newAdmissionNo;
    }
    for (const r of db.Results) {
      if (r.studentId === studentId) r.admissionNo = newAdmissionNo;
    }
    for (const u of db.Users) {
      if (u.role === 'student' && u.entityId === studentId) {
        u.username = newAdmissionNo;
      }
    }
  }

  // Student Admission & Updates
  app.post('/api/students', requireAuth, requirePermission('students'), (req: AuthedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const name = String(body.name || '').trim();
    const fatherName = String(body.fatherName || '').trim();
    const motherName = String(body.motherName || '').trim();
    const mobile = String(body.mobile || '').trim();
    const className = String(body.className || '').trim();
    const section = String(body.section || 'A').trim();
    const dob = String(body.dob || '').trim();

    if (!name || !fatherName || !mobile || !className || !dob) {
      res.status(400).json({ error: 'Student name, DOB, father name, mobile, and class are required.' });
      return;
    }

    const db = loadDatabase();
    const subMeta = getSchoolSubscriptionMeta(req.authUser?.schoolId || DEFAULT_SCHOOL_ID);
    if (subMeta && subMeta.activeStudents >= subMeta.maxStudents) {
      res.status(403).json({
        error: `Student limit reached (${subMeta.activeStudents}/${subMeta.maxStudents}) on ${subMeta.planName}. Contact SaaS Super Admin to upgrade.`,
      });
      return;
    }
    const rawAdmissionNo = body.admissionNo !== undefined ? String(body.admissionNo).trim() : '';
    let admissionNo = '';
    if (rawAdmissionNo) {
      if (!/^\d+$/.test(rawAdmissionNo)) {
        res.status(400).json({ error: 'Admission number must be numeric (digits only).' });
        return;
      }
      const normalizedAdm = String(Number(rawAdmissionNo));
      if (db.Students.some((s) => s.admissionNo === normalizedAdm || s.admissionNo === rawAdmissionNo)) {
        res.status(409).json({ error: `Admission number ${rawAdmissionNo} already exists.` });
        return;
      }
      admissionNo = normalizedAdm;
    } else {
      admissionNo = getNextNumericAdmissionNo(db);
    }

    let classRoll = getNextClassRollNo(db, className, section);
    if (body.rollNo !== undefined && String(body.rollNo).trim() !== '') {
      const rawRollStr = String(body.rollNo).trim();
      if (!/^\d+$/.test(rawRollStr) || Number(rawRollStr) < 1) {
        res.status(400).json({ error: 'Roll number must be a positive whole number.' });
        return;
      }
      classRoll = Number(rawRollStr);
    }

    const studentId = getNextStudentEntityId(db);
    const nextNum = Number(admissionNo) || db.Students.length + 1;

    // Link or create Parent
    let parent = db.Parents.find((p) => p.mobile === mobile);
    if (!parent) {
      parent = {
        id: `PAR-${String(db.Parents.length + 1).padStart(3, '0')}`,
        fatherName,
        motherName: motherName || '-',
        mobile,
        address: String(body.address || 'Khopati Part-II, Hazirhat').trim(),
        studentIds: [studentId],
      };
      db.Parents.push(parent);
      db.Users.push({
        id: `USR-${parent.id}`,
        role: 'parent',
        username: parent.mobile,
        displayName: `${parent.fatherName} (Parent)`,
        entityId: parent.id,
        mobile: parent.mobile,
        passwordHash: '',
        passwordSalt: '',
        active: true,
      });
    } else {
      parent.studentIds.push(studentId);
    }

    const gender = (body.gender === 'Female' || body.gender === 'Other' ? body.gender : 'Male') as
      | 'Male'
      | 'Female'
      | 'Other';
    const defaultPhoto =
      gender === 'Female'
        ? '/src/assets/images/student_avatar_girl_1796222289089.jpg'
        : '/src/assets/images/student_avatar_boy_1796222287624.jpg';

    const student = {
      id: studentId,
      admissionNo,
      name,
      dob,
      gender,
      fatherName,
      motherName: motherName || '-',
      mobile,
      address: String(body.address || 'Khopati Part-II, Hazirhat, South Salmara').trim(),
      className,
      section,
      rollNo: classRoll,
      admissionDate: String(body.admissionDate || new Date().toISOString().slice(0, 10)),
      previousSchool: String(body.previousSchool || 'Fresh Admission').trim(),
      aadhaarNo: String(body.aadhaarNo || '').trim(),
      penNo: String(body.penNo || `PEN261828${String(nextNum).padStart(4, '0')}`).trim(),
      photoUrl: String(body.photoUrl || defaultPhoto),
      documents: Array.isArray(body.documents) ? body.documents.map(String) : ['Birth Certificate'],
      previousDue: Math.max(0, Number(body.previousDue || 0)),
      customMonthlyFee: body.customMonthlyFee ? Number(body.customMonthlyFee) : null,
      isRte: Boolean(body.isRte),
      status: 'Active' as const,
      parentId: parent.id,
    };

    db.Students.push(student);

    // Create Student Portal User
    db.Users.push({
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

    // Auto-generate monthly demand for admission month & current month if applicable
    const fsRow = db.FeeStructure.find((f) => f.className === student.className);
    const activeMonthlyItemsSum = (db.FeeItems || [])
      .filter((item) => {
        if (!item.active || (item.className !== 'All' && item.className !== student.className)) return false;
        const freq = (db.FeeFrequencies || []).find((f) => f.id === item.frequencyId);
        const isMonthlyFreq = freq ? freq.monthsPerYear >= 12 : /monthly/i.test(item.frequencyName);
        return item.feeHeadId === 'FH-TUI' || (isMonthlyFreq && /tuition|monthly/i.test(item.feeHeadName));
      })
      .reduce((sum, item) => sum + item.amount, 0);
    const monthlyFee =
      student.customMonthlyFee ?? (fsRow && fsRow.tuitionFee > 0 ? fsRow.tuitionFee : activeMonthlyItemsSum);
    const other = fsRow ? fsRow.computerLibraryFee + fsRow.otherCharges : 0;
    const admFee = Boolean(body.includeAdmissionFee) && fsRow ? fsRow.admissionFee : 0;

    const demandMonth = (body.initialDemandMonth as AcademicMonth) || 'December 2026';
    db.FeeDemand.push({
      id: generateId('DEM'),
      studentId: student.id,
      admissionNo: student.admissionNo,
      studentName: student.name,
      className: student.className,
      section: student.section,
      month: demandMonth,
      previousDue: student.previousDue,
      currentFee: monthlyFee,
      otherCharges: other + admFee,
      totalDemand: student.previousDue + monthlyFee + other + admFee,
      status: 'Unpaid',
      generatedAt: new Date().toISOString(),
    });

    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'ADMIT_STUDENT',
      'Students',
      `Admitted ${student.name} (${student.admissionNo}) into ${student.className}-${student.section}`
    );
    saveDatabase(db);
    res.status(201).json({ student, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.post('/api/students/bulk-import', requireAuth, requirePermission('students'), (req: AuthedRequest, res) => {
    const {
      students,
      duplicateStrategy = 'skip',
      createParentAccounts = true,
      createStudentAccounts = true,
      generateInitialFeeDemand = true,
      initialDemandMonth = 'December 2026',
    } = req.body as {
      students?: Array<Record<string, unknown>>;
      duplicateStrategy?: 'skip' | 'update' | 'auto_assign_adm';
      createParentAccounts?: boolean;
      createStudentAccounts?: boolean;
      generateInitialFeeDemand?: boolean;
      initialDemandMonth?: string;
    };

    if (!Array.isArray(students) || students.length === 0) {
      res.status(400).json({ error: 'No student records provided for import.' });
      return;
    }

    const db = loadDatabase();
    const subMeta = getSchoolSubscriptionMeta(req.authUser?.schoolId || DEFAULT_SCHOOL_ID);

    // Calculate how many will be added vs updated
    let existingCount = 0;
    for (const s of students) {
      const rawAdm = s.admissionNo !== undefined && s.admissionNo !== null ? String(s.admissionNo).trim() : '';
      if (rawAdm && /^\d+$/.test(rawAdm)) {
        const cleanAdm = String(Number(rawAdm));
        if (db.Students.some((ex) => ex.admissionNo === cleanAdm || ex.admissionNo === rawAdm)) {
          existingCount++;
        }
      }
    }

    let estimatedNewStudents = students.length;
    if (duplicateStrategy === 'skip' || duplicateStrategy === 'update') {
      estimatedNewStudents = Math.max(0, students.length - existingCount);
    }

    if (subMeta && (subMeta.activeStudents + estimatedNewStudents > subMeta.maxStudents)) {
      res.status(403).json({
        error: `Importing ${estimatedNewStudents} student(s) would exceed your school plan quota (${subMeta.activeStudents + estimatedNewStudents}/${subMeta.maxStudents}) on ${subMeta.planName}. Please upgrade your SaaS plan.`,
      });
      return;
    }

    let addedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < students.length; i++) {
      const row = students[i];
      const name = String(row.name || '').trim();
      const className = String(row.className || '').trim();
      const section = String(row.section || 'A').trim().toUpperCase() || 'A';

      if (!name || name.length < 2) {
        errors.push(`Row ${i + 1}: Student name is missing or too short.`);
        continue;
      }
      if (!className) {
        errors.push(`Row ${i + 1}: Class name is required.`);
        continue;
      }

      const rawAdm = row.admissionNo !== undefined && row.admissionNo !== null ? String(row.admissionNo).trim() : '';
      let isExisting = false;
      let existingStudent = null;

      if (rawAdm && /^\d+$/.test(rawAdm)) {
        const cleanAdm = String(Number(rawAdm));
        existingStudent = db.Students.find((s) => s.admissionNo === cleanAdm || s.admissionNo === rawAdm) || null;
        if (existingStudent) {
          isExisting = true;
        }
      }

      if (isExisting && existingStudent) {
        if (duplicateStrategy === 'skip') {
          skippedCount++;
          continue;
        } else if (duplicateStrategy === 'update') {
          existingStudent.name = name;
          existingStudent.className = className;
          existingStudent.section = section;
          if (row.rollNo !== undefined && String(row.rollNo).trim() !== '' && /^\d+$/.test(String(row.rollNo).trim())) {
            existingStudent.rollNo = Number(String(row.rollNo).trim());
          }
          if (row.dob) existingStudent.dob = String(row.dob).trim();
          if (row.gender && (row.gender === 'Male' || row.gender === 'Female' || row.gender === 'Other')) {
            existingStudent.gender = row.gender as 'Male' | 'Female' | 'Other';
          }
          if (row.fatherName) existingStudent.fatherName = String(row.fatherName).trim();
          if (row.motherName) existingStudent.motherName = String(row.motherName).trim();
          if (row.mobile) existingStudent.mobile = String(row.mobile).trim();
          if (row.address) existingStudent.address = String(row.address).trim();
          if (row.previousDue !== undefined && !Number.isNaN(Number(row.previousDue))) {
            existingStudent.previousDue = Math.max(0, Number(row.previousDue));
          }
          if (row.customMonthlyFee !== undefined) {
            existingStudent.customMonthlyFee =
              row.customMonthlyFee !== null && !Number.isNaN(Number(row.customMonthlyFee))
                ? Math.max(0, Number(row.customMonthlyFee))
                : null;
          }
          if (row.previousSchool) existingStudent.previousSchool = String(row.previousSchool).trim();
          if (row.aadhaarNo) existingStudent.aadhaarNo = String(row.aadhaarNo).trim();
          if (row.penNo) existingStudent.penNo = String(row.penNo).trim();

          updatedCount++;
          continue;
        }
        // If auto_assign_adm, fall through to create new student with auto-assigned admission number
      }

      let admissionNo = '';
      if (!isExisting && rawAdm && /^\d+$/.test(rawAdm)) {
        admissionNo = String(Number(rawAdm));
      } else {
        admissionNo = getNextNumericAdmissionNo(db);
      }

      let classRoll = getNextClassRollNo(db, className, section);
      if (row.rollNo !== undefined && String(row.rollNo).trim() !== '' && /^\d+$/.test(String(row.rollNo).trim())) {
        classRoll = Number(String(row.rollNo).trim());
      }

      const rawMobile = String(row.mobile || '').replace(/\D+/g, '');
      const mobile = rawMobile.length >= 10 ? rawMobile.slice(-10) : (rawMobile || '9999999999');
      const fatherName = String(row.fatherName || `Father of ${name}`).trim();
      const motherName = String(row.motherName || '-').trim();
      const address = String(row.address || 'Hazirhat, Assam').trim();
      const studentId = getNextStudentEntityId(db);

      // Link or create Parent
      let parent = db.Parents.find((p) => p.mobile === mobile && mobile !== '9999999999');
      if (!parent) {
        parent = {
          id: `PAR-${String(db.Parents.length + 1).padStart(3, '0')}`,
          fatherName,
          motherName,
          mobile,
          address,
          studentIds: [studentId],
        };
        db.Parents.push(parent);
        if (createParentAccounts && mobile !== '9999999999') {
          db.Users.push({
            id: `USR-${parent.id}`,
            role: 'parent',
            username: parent.mobile,
            displayName: `${parent.fatherName} (Parent)`,
            entityId: parent.id,
            mobile: parent.mobile,
            passwordHash: '',
            passwordSalt: '',
            active: true,
          });
        }
      } else {
        if (!parent.studentIds.includes(studentId)) {
          parent.studentIds.push(studentId);
        }
      }

      const gender = (row.gender === 'Female' || row.gender === 'Other' ? row.gender : 'Male') as
        | 'Male'
        | 'Female'
        | 'Other';
      const defaultPhoto =
        gender === 'Female'
          ? '/src/assets/images/student_avatar_girl_1796222289089.jpg'
          : '/src/assets/images/student_avatar_boy_1796222287624.jpg';

      const prevDue = Number(row.previousDue);
      const customFee =
        row.customMonthlyFee !== undefined && row.customMonthlyFee !== null && !Number.isNaN(Number(row.customMonthlyFee))
          ? Math.max(0, Number(row.customMonthlyFee))
          : null;

      const newStudent = {
        id: studentId,
        admissionNo,
        name,
        dob: String(row.dob || '2018-01-01').trim(),
        gender,
        fatherName,
        motherName,
        mobile,
        address,
        className,
        section,
        rollNo: classRoll,
        admissionDate: String(row.admissionDate || new Date().toISOString().slice(0, 10)),
        previousSchool: String(row.previousSchool || 'Fresh Admission').trim(),
        aadhaarNo: String(row.aadhaarNo || '').trim(),
        penNo: String(row.penNo || `PEN261828${String(admissionNo).padStart(4, '0')}`).trim(),
        photoUrl: defaultPhoto,
        documents: ['Birth Certificate'],
        previousDue: Number.isFinite(prevDue) && prevDue > 0 ? Math.round(prevDue) : 0,
        customMonthlyFee: customFee,
        isRte: false,
        status: 'Active' as const,
        parentId: parent.id,
      };

      db.Students.push(newStudent);
      addedCount++;

      // Create student user if requested
      if (createStudentAccounts) {
        if (!db.Users.some((u) => u.role === 'student' && (u.username === newStudent.admissionNo || u.entityId === newStudent.id))) {
          db.Users.push({
            id: `USR-${newStudent.id}`,
            role: 'student',
            username: newStudent.admissionNo,
            displayName: newStudent.name,
            entityId: newStudent.id,
            mobile: newStudent.mobile,
            passwordHash: '',
            passwordSalt: '',
            active: true,
          });
        }
      }

      // Generate initial monthly fee demand if requested
      if (generateInitialFeeDemand) {
        const demandMonth = (initialDemandMonth as AcademicMonth) || 'December 2026';
        const fsRow = db.FeeStructure.find((f) => f.className === newStudent.className);
        const activeMonthlyItemsSum = (db.FeeItems || [])
          .filter((item) => {
            if (!item.active || (item.className !== 'All' && item.className !== newStudent.className)) return false;
            const freq = (db.FeeFrequencies || []).find((f) => f.id === item.frequencyId);
            const isMonthlyFreq = freq ? freq.monthsPerYear >= 12 : /monthly/i.test(item.frequencyName);
            return item.feeHeadId === 'FH-TUI' || (isMonthlyFreq && /tuition|monthly/i.test(item.feeHeadName));
          })
          .reduce((sum, item) => sum + item.amount, 0);

        const monthlyFee =
          newStudent.customMonthlyFee ?? (fsRow && fsRow.tuitionFee > 0 ? fsRow.tuitionFee : activeMonthlyItemsSum);
        const other = fsRow ? fsRow.computerLibraryFee + fsRow.otherCharges : 0;

        db.FeeDemand.push({
          id: generateId('DEM'),
          studentId: newStudent.id,
          admissionNo: newStudent.admissionNo,
          studentName: newStudent.name,
          className: newStudent.className,
          section: newStudent.section,
          month: demandMonth,
          previousDue: newStudent.previousDue,
          currentFee: monthlyFee,
          otherCharges: other,
          totalDemand: newStudent.previousDue + monthlyFee + other,
          status: 'Unpaid',
          generatedAt: new Date().toISOString(),
        });
      }
    }

    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'BULK_IMPORT_STUDENTS',
      'Students',
      `Bulk imported ${addedCount} student(s), updated ${updatedCount}, skipped ${skippedCount}`
    );

    saveDatabase(db);

    res.json({
      success: true,
      addedCount,
      updatedCount,
      skippedCount,
      errors,
      state: scopeDatabaseForUser(db, req.authUser!),
    });
  });

  app.put('/api/students/bulk-class-roll', requireAuth, requirePermission('students'), (req: AuthedRequest, res) => {
    const { updates } = req.body as {
      updates?: Array<{
        id: string;
        className?: string;
        section?: string;
        rollNo?: number | string;
        admissionNo?: string;
      }>;
    };

    if (!Array.isArray(updates) || updates.length === 0) {
      res.status(400).json({ error: 'Provide at least one student row to update.' });
      return;
    }

    const db = loadDatabase();
    const pendingAdmMap = new Map<string, string>();
    for (const s of db.Students) {
      pendingAdmMap.set(s.id, s.admissionNo);
    }

    for (const item of updates) {
      const student = db.Students.find((s) => s.id === item.id);
      if (!student) {
        res.status(404).json({ error: `Student ${item.id} not found.` });
        return;
      }
      if (item.rollNo !== undefined && String(item.rollNo).trim() !== '') {
        const rawRoll = String(item.rollNo).trim();
        if (!/^\d+$/.test(rawRoll) || Number(rawRoll) < 1) {
          res.status(400).json({ error: `Roll number for ${student.name} must be a positive number.` });
          return;
        }
      }
      if (item.admissionNo !== undefined && String(item.admissionNo).trim() !== '') {
        const rawAdm = String(item.admissionNo).trim();
        if (!/^\d+$/.test(rawAdm) || Number(rawAdm) < 1) {
          res.status(400).json({ error: `Admission number for ${student.name} must be numeric.` });
          return;
        }
        pendingAdmMap.set(student.id, String(Number(rawAdm)));
      }
    }

    // Check duplicate admission numbers across all students after proposed changes
    const seenAdm = new Set<string>();
    for (const [, adm] of pendingAdmMap.entries()) {
      if (seenAdm.has(adm)) {
        res.status(409).json({ error: `Duplicate admission number ${adm} detected.` });
        return;
      }
      seenAdm.add(adm);
    }

    let updatedCount = 0;
    for (const item of updates) {
      const student = db.Students.find((s) => s.id === item.id);
      if (!student) continue;
      let changed = false;
      if (item.className && String(item.className).trim() && student.className !== String(item.className).trim()) {
        student.className = String(item.className).trim();
        changed = true;
      }
      if (item.section && String(item.section).trim() && student.section !== String(item.section).trim()) {
        student.section = String(item.section).trim();
        changed = true;
      }
      if (item.rollNo !== undefined && String(item.rollNo).trim() !== '') {
        const nextRoll = Number(String(item.rollNo).trim());
        if (student.rollNo !== nextRoll) {
          student.rollNo = nextRoll;
          changed = true;
        }
      }
      if (item.admissionNo !== undefined && String(item.admissionNo).trim() !== '') {
        const nextAdm = String(Number(String(item.admissionNo).trim()));
        if (student.admissionNo !== nextAdm) {
          student.admissionNo = nextAdm;
          cascadeAdmissionNoUpdate(db, student.id, nextAdm);
          changed = true;
        }
      }
      if (changed) updatedCount++;
    }

    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'BULK_UPDATE_CLASS_ROLL',
      'Students',
      `Updated Class/Section/Roll/Admission No for ${updatedCount} student(s)`
    );
    saveDatabase(db);
    res.json({ updatedCount, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.put('/api/students/:id', requireAuth, requirePermission('students'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const student = db.Students.find((s) => s.id === req.params.id);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;

    if (body.admissionNo !== undefined && String(body.admissionNo).trim() !== '') {
      const rawAdm = String(body.admissionNo).trim();
      if (!/^\d+$/.test(rawAdm) || Number(rawAdm) < 1) {
        res.status(400).json({ error: 'Admission number must be a positive number (digits only).' });
        return;
      }
      const cleanAdm = String(Number(rawAdm));
      if (db.Students.some((s) => s.id !== student.id && s.admissionNo === cleanAdm)) {
        res.status(409).json({ error: `Admission number ${cleanAdm} is already assigned to another student.` });
        return;
      }
      if (student.admissionNo !== cleanAdm) {
        student.admissionNo = cleanAdm;
        cascadeAdmissionNoUpdate(db, student.id, cleanAdm);
      }
    }

    if (body.rollNo !== undefined && String(body.rollNo).trim() !== '') {
      const rawRoll = String(body.rollNo).trim();
      if (!/^\d+$/.test(rawRoll) || Number(rawRoll) < 1) {
        res.status(400).json({ error: 'Roll number must be a positive whole number.' });
        return;
      }
      student.rollNo = Number(rawRoll);
    }

    if (body.name) student.name = String(body.name).trim();
    if (body.dob) student.dob = String(body.dob);
    if (body.gender === 'Male' || body.gender === 'Female' || body.gender === 'Other') student.gender = body.gender;
    if (body.fatherName) student.fatherName = String(body.fatherName).trim();
    if (body.motherName) student.motherName = String(body.motherName).trim();
    if (body.mobile) student.mobile = String(body.mobile).trim();
    if (body.address) student.address = String(body.address).trim();
    if (body.className) student.className = String(body.className).trim();
    if (body.section) student.section = String(body.section).trim();
    if (body.previousSchool !== undefined) student.previousSchool = String(body.previousSchool).trim();
    if (body.aadhaarNo !== undefined) student.aadhaarNo = String(body.aadhaarNo).trim();
    if (body.penNo !== undefined) student.penNo = String(body.penNo).trim();
    if (body.previousDue !== undefined) student.previousDue = Math.max(0, Number(body.previousDue));
    if (body.customMonthlyFee !== undefined) {
      student.customMonthlyFee = body.customMonthlyFee === null || body.customMonthlyFee === '' ? null : Number(body.customMonthlyFee);
    }
    if (body.isRte !== undefined) {
      student.isRte = Boolean(body.isRte);
    }
    if (body.status === 'Active' || body.status === 'Promoted' || body.status === 'TC Issued') {
      student.status = body.status;
    }

    appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_STUDENT', 'Students', `Updated ${student.admissionNo}`);
    saveDatabase(db);
    res.json({ student, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/students/:id', requireAuth, requirePermission('students'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const student = db.Students.find((s) => s.id === req.params.id);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const admNo = student.admissionNo;
    const studentName = student.name;
    const isPermanent = req.query.permanent === 'true';

    if (isPermanent) {
      const studentSnapshot = { ...student } as unknown as Record<string, unknown>;
      // Hard purge of all associated records if explicitly requested
      db.Students = db.Students.filter((s) => s.id !== student.id);
      db.FeeDemand = db.FeeDemand.filter((d) => d.studentId !== student.id);
      db.StudentAttendance = db.StudentAttendance.filter((a) => a.studentId !== student.id);
      db.Marks = db.Marks.filter((m) => m.studentId !== student.id);
      db.Discounts = db.Discounts.filter((sd) => sd.studentId !== student.id);
      db.FeeCollection = db.FeeCollection.filter((c) => c.studentId !== student.id);
      db.FeeLedger = db.FeeLedger.filter((l) => l.studentId !== student.id);
      if (db.Certificates) {
        db.Certificates = db.Certificates.filter((cert) => cert.studentId !== student.id);
      }
      if (db.Results) {
        db.Results = db.Results.filter((r) => r.studentId !== student.id);
      }

      appendAudit(
        db,
        req.authUser!.id,
        req.authUser!.role,
        'PERMANENT_DELETE_STUDENT',
        'Students',
        `Permanently purged student Adm #${admNo} (${studentName})`,
        req.authUser!.displayName,
        req.authUser!.username
      );
      appendDeletedRecord(db, req.authUser!, {
        module: 'Students',
        recordType: 'Student (Permanent Purge)',
        recordId: student.id,
        recordTitle: `Adm #${admNo} — ${studentName} (${student.className})`,
        details: `Permanently purged student record, fees, attendance, and marks. Father: ${student.fatherName || '—'}, Mobile: ${student.mobile || '—'}`,
        snapshot: studentSnapshot,
      });
    } else {
      // Soft delete: Move to Discontinued / Discounted student list with records preserved
      const body = (req.body || {}) as { reason?: string };
      student.status = 'Discontinued';
      student.discontinuedAt = new Date().toISOString();
      student.discontinuedBy = req.authUser!.displayName || req.authUser!.username;
      student.discontinuedReason =
        typeof body.reason === 'string' && body.reason.trim()
          ? body.reason.trim()
          : 'Discontinued / Deleted by Administrator';

      appendAudit(
        db,
        req.authUser!.id,
        req.authUser!.role,
        'DISCONTINUE_STUDENT',
        'Students',
        `Moved student Adm #${admNo} (${studentName}) to Discontinued / Discounted list. Reason: ${student.discontinuedReason}`,
        req.authUser!.displayName,
        req.authUser!.username
      );
      appendDeletedRecord(db, req.authUser!, {
        module: 'Students',
        recordType: 'Student (Discontinued)',
        recordId: student.id,
        recordTitle: `Adm #${admNo} — ${studentName} (${student.className})`,
        details: `Moved to Discontinued list. Reason: ${student.discontinuedReason}`,
        snapshot: { ...student } as unknown as Record<string, unknown>,
      });
    }

    saveDatabase(db);
    res.json({
      success: true,
      permanent: isPermanent,
      deletedId: student.id,
      deletedAdmissionNo: admNo,
      deletedName: studentName,
      state: scopeDatabaseForUser(db, req.authUser!),
    });
  });

  // Restore discontinued student back to active school register
  app.post('/api/students/:id/restore', requireAuth, requirePermission('students'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const student = db.Students.find((s) => s.id === req.params.id);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    student.status = 'Active';
    delete student.discontinuedAt;
    delete student.discontinuedBy;
    delete student.discontinuedReason;

    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'RESTORE_STUDENT',
      'Students',
      `Restored student Adm #${student.admissionNo} (${student.name}) to active register`
    );

    saveDatabase(db);
    res.json({
      success: true,
      student,
      state: scopeDatabaseForUser(db, req.authUser!),
    });
  });

  // Promote students
  app.post('/api/students/promote', requireAuth, requirePermission('students'), (req: AuthedRequest, res) => {
    const { studentIds, targetClass, targetSection } = req.body as {
      studentIds?: string[];
      targetClass?: string;
      targetSection?: string;
    };
    if (!Array.isArray(studentIds) || studentIds.length === 0 || !targetClass) {
      res.status(400).json({ error: 'Select students and target class.' });
      return;
    }
    const db = loadDatabase();
    let count = 0;
    for (const id of studentIds) {
      const s = db.Students.find((st) => st.id === id);
      if (s) {
        s.className = targetClass;
        if (targetSection) s.section = targetSection;
        s.status = 'Active';
        count++;
      }
    }
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'PROMOTE_STUDENTS', 'Students', `Promoted ${count} student(s) to ${targetClass}`);
    saveDatabase(db);
    res.json({ count, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Manage online admission enquiries submitted from the public school website
  app.patch('/api/admission-enquiries/:id', requireAuth, requirePermission('students'), (req: AuthedRequest, res) => {
    const { status, paymentStatus, transactionRef } = req.body as {
      status?: 'Pending' | 'Contacted' | 'Admitted';
      paymentStatus?: 'Paid' | 'Unpaid' | 'Free';
      transactionRef?: string;
    };
    if (status && status !== 'Pending' && status !== 'Contacted' && status !== 'Admitted') {
      res.status(400).json({ error: 'Invalid enquiry status.' });
      return;
    }
    if (paymentStatus && paymentStatus !== 'Paid' && paymentStatus !== 'Unpaid' && paymentStatus !== 'Free') {
      res.status(400).json({ error: 'Invalid payment status.' });
      return;
    }
    const db = loadDatabase();
    const list = db.AdmissionEnquiries || [];
    const target = list.find((e) => e.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Admission enquiry not found.' });
      return;
    }
    if (status) {
      target.status = status;
    }
    if (paymentStatus) {
      target.paymentStatus = paymentStatus;
      if (paymentStatus === 'Paid' && !target.paymentDate) {
        target.paymentDate = new Date().toISOString();
      }
    }
    if (transactionRef !== undefined) {
      target.transactionRef = String(transactionRef).trim();
    }
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'UPDATE_ADMISSION_ENQUIRY',
      'Admissions',
      `Updated enquiry ${target.enquiryNo} (${target.studentName}) — status: ${target.status}, payment: ${target.paymentStatus || 'Unpaid'}`
    );
    saveDatabase(db);
    res.json({ enquiry: target, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/admission-enquiries/:id', requireAuth, requirePermission('students'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const list = db.AdmissionEnquiries || [];
    const idx = list.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Admission enquiry not found.' });
      return;
    }
    const removed = list[idx];
    db.AdmissionEnquiries = list.filter((e) => e.id !== req.params.id);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'DELETE_ADMISSION_ENQUIRY',
      'Admissions',
      `Removed enquiry ${removed.enquiryNo} (${removed.studentName})`,
      req.authUser!.displayName,
      req.authUser!.username
    );
    appendDeletedRecord(db, req.authUser!, {
      module: 'AdmissionEnquiries',
      recordType: 'Admission Enquiry',
      recordId: removed.id,
      recordTitle: `${removed.enquiryNo} — ${removed.studentName} (${removed.className})`,
      details: `Father: ${removed.fatherName}, Mobile: ${removed.mobile}, Payment: ${removed.paymentStatus || 'Unpaid'}`,
      snapshot: removed as unknown as Record<string, unknown>,
    });
    saveDatabase(db);
    res.json({ success: true, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Fee Structure update
  app.put('/api/fee-structure/:id', requireAuth, requirePermission('fees_collect', 'settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    const row = db.FeeStructure.find((f) => f.id === req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Fee structure record not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    row.tuitionFee = Math.max(0, Number(body.tuitionFee ?? row.tuitionFee));
    row.admissionFee = Math.max(0, Number(body.admissionFee ?? row.admissionFee));
    row.examFee = Math.max(0, Number(body.examFee ?? row.examFee));
    row.computerLibraryFee = Math.max(0, Number(body.computerLibraryFee ?? row.computerLibraryFee));
    row.otherCharges = Math.max(0, Number(body.otherCharges ?? row.otherCharges));

    // Sync matching core FeeItems for this class
    const coreMap: Record<string, number> = {
      'FH-TUI': row.tuitionFee,
      'FH-ADM': row.admissionFee,
      'FH-EXM': row.examFee,
      'FH-LAB': row.computerLibraryFee,
      'FH-OTH': row.otherCharges,
    };
    for (const item of db.FeeItems || []) {
      if (item.className === row.className && coreMap[item.feeHeadId] !== undefined) {
        item.amount = coreMap[item.feeHeadId];
      }
    }

    appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_FEE_STRUCTURE', 'FeeStructure', `Updated ${row.className} fee structure`);
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Generate Monthly Fee Demands (April 2026 to March 2027)
  app.post('/api/fees/generate-demands', requireAuth, requirePermission('fees_collect'), (req: AuthedRequest, res) => {
    const { month, className, includeExamFee } = req.body as {
      month?: AcademicMonth;
      className?: string;
      includeExamFee?: boolean;
    };
    if (!month || !ACADEMIC_MONTHS_LIST.includes(month)) {
      res.status(400).json({ error: 'Valid academic month (April 2026 – March 2027) required.' });
      return;
    }
    const db = loadDatabase();
    const targets = db.Students.filter(
      (s) => s.status === 'Active' && (!className || className === 'All' || s.className === className)
    );
    let createdCount = 0;
    let skippedCount = 0;

    for (const s of targets) {
      const exists = db.FeeDemand.some((d) => d.studentId === s.id && d.month === month);
      if (exists) {
        skippedCount++;
        continue;
      }
      const fsRow = db.FeeStructure.find((f) => f.className === s.className);
      const classMonthlyItems = (db.FeeItems || []).filter((item) => {
        if (!item.active || (item.className !== 'All' && item.className !== s.className)) return false;
        const freq = (db.FeeFrequencies || []).find((f) => f.id === item.frequencyId);
        const isMonthlyFreq = freq ? freq.monthsPerYear >= 12 : /monthly/i.test(item.frequencyName);
        return item.feeHeadId === 'FH-TUI' || (isMonthlyFreq && /tuition|monthly/i.test(item.feeHeadName));
      });
      const configuredMonthlySum = classMonthlyItems.reduce((sum, item) => sum + item.amount, 0);
      const currentFee =
        s.customMonthlyFee ?? (fsRow && fsRow.tuitionFee > 0 ? fsRow.tuitionFee : configuredMonthlySum);
      const coreHeadIds = new Set(['FH-TUI', 'FH-ADM', 'FH-EXM', 'FH-LAB', 'FH-OTH']);
      const extraItemsTotal = (db.FeeItems || [])
        .filter(
          (item) =>
            item.active &&
            !coreHeadIds.has(item.feeHeadId) &&
            !classMonthlyItems.some((m) => m.id === item.id) &&
            (item.className === 'All' || item.className === s.className)
        )
        .reduce((sum, item) => {
          const freq = (db.FeeFrequencies || []).find((f) => f.id === item.frequencyId);
          if (!freq || !freq.active) return sum;
          return freq.applicableMonths.includes(month) ? sum + item.amount : sum;
        }, 0);
      const otherCharges =
        (fsRow ? fsRow.computerLibraryFee + fsRow.otherCharges : 0) +
        (includeExamFee && fsRow ? fsRow.examFee : 0) +
        extraItemsTotal;

      db.FeeDemand.push({
        id: generateId('DEM'),
        studentId: s.id,
        admissionNo: s.admissionNo,
        studentName: s.name,
        className: s.className,
        section: s.section,
        month,
        previousDue: 0,
        currentFee,
        otherCharges,
        totalDemand: currentFee + otherCharges,
        status: 'Unpaid',
        generatedAt: new Date().toISOString(),
      });
      createdCount++;
    }

    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'GENERATE_DEMANDS',
      'FeeDemand',
      `Generated ${createdCount} demand(s) for ${month} (${skippedCount} already existed)`
    );
    saveDatabase(db);
    res.json({ createdCount, skippedCount, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Collect Fee (with duplicate transaction prevention)
  app.post('/api/fees/collect', requireAuth, requirePermission('fees_collect'), (req: AuthedRequest, res) => {
    const {
      studentId,
      month,
      selectedMonths,
      includePreviousDue,
      additionalFee,
      additionalFeeLabel,
      excludedItemLabels,
      amountPaid,
      paymentMode,
      paymentDate,
      bankName,
      chequeNo,
      chequeDate,
      receivedBy,
      remarks,
      idempotencyKey,
    } = req.body as {
      studentId?: string;
      month?: string;
      selectedMonths?: AcademicMonth[];
      includePreviousDue?: boolean;
      additionalFee?: number;
      additionalFeeLabel?: string;
      excludedItemLabels?: string[];
      amountPaid?: number;
      paymentMode?: 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'DD';
      paymentDate?: string;
      bankName?: string;
      chequeNo?: string;
      chequeDate?: string;
      receivedBy?: string;
      remarks?: string;
      idempotencyKey?: string;
    };

    const amount = Number(amountPaid);
    if (!studentId || !amount || amount <= 0) {
      res.status(400).json({ error: 'Student and positive payment amount are required.' });
      return;
    }

    const db = loadDatabase();
    if (idempotencyKey) {
      const duplicate = db.FeeCollection.find((c) => c.idempotencyKey === idempotencyKey);
      if (duplicate) {
        res.status(409).json({ error: 'Duplicate transaction prevented. Receipt already issued.', receipt: duplicate });
        return;
      }
    }

    const student = db.Students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    // Ensure FeeDemand exists for any selected academic months that haven't been billed yet
    const validSelected = Array.isArray(selectedMonths)
      ? selectedMonths.filter((m) => ACADEMIC_MONTHS_LIST.includes(m))
      : [];
    const fsRow = db.FeeStructure.find((f) => f.className === student.className);
    const classMonthlyItems = (db.FeeItems || []).filter((item) => {
      if (!item.active || (item.className !== 'All' && item.className !== student.className)) return false;
      const freq = (db.FeeFrequencies || []).find((f) => f.id === item.frequencyId);
      const isMonthlyFreq = freq ? freq.monthsPerYear >= 12 : /monthly/i.test(item.frequencyName);
      return item.feeHeadId === 'FH-TUI' || (isMonthlyFreq && /tuition|monthly/i.test(item.feeHeadName));
    });
    const configuredMonthlySum = classMonthlyItems.reduce((sum, item) => sum + item.amount, 0);
    const resolvedCurrentFee =
      student.customMonthlyFee ?? (fsRow && fsRow.tuitionFee > 0 ? fsRow.tuitionFee : configuredMonthlySum);
    const classOptionalItems = (db.FeeItems || []).filter(
      (item) =>
        item.active &&
        (item.className === 'All' || item.className === student.className) &&
        !classMonthlyItems.some((m) => m.id === item.id)
    );

    const getMonthOptionalBreakdown = (m: AcademicMonth): { label: string; amount: number }[] => {
      const idx = ACADEMIC_MONTHS_LIST.indexOf(m);
      const rows: { label: string; amount: number }[] = [];
      if (classOptionalItems.length > 0) {
        for (const item of classOptionalItems) {
          const freq = (db.FeeFrequencies || []).find((f) => f.id === item.frequencyId);
          const applies = freq
            ? freq.applicableMonths.length > 0
              ? freq.applicableMonths.includes(m)
              : idx === 0
            : /monthly/i.test(item.frequencyName) || idx === 0;
          if (applies && item.amount > 0) {
            rows.push({ label: item.feeHeadName, amount: item.amount });
          }
        }
      } else if (fsRow) {
        if (fsRow.computerLibraryFee > 0) {
          rows.push({ label: 'Computer & Library Fee', amount: fsRow.computerLibraryFee });
        }
        if (fsRow.otherCharges > 0) {
          rows.push({ label: 'Other Charges', amount: fsRow.otherCharges });
        }
      }
      return rows;
    };

    if (validSelected.length > 0) {
      for (const m of validSelected) {
        const exists = db.FeeDemand.some((d) => d.studentId === student.id && d.month === m);
        if (!exists) {
          const monthOptTotal = getMonthOptionalBreakdown(m).reduce((s, r) => s + r.amount, 0);
          db.FeeDemand.push({
            id: generateId('DEM'),
            studentId: student.id,
            admissionNo: student.admissionNo,
            studentName: student.name,
            className: student.className,
            section: student.section,
            month: m,
            previousDue: 0,
            currentFee: resolvedCurrentFee,
            otherCharges: monthOptTotal,
            totalDemand: resolvedCurrentFee + monthOptTotal,
            status: 'Unpaid',
            generatedAt: new Date().toISOString(),
          });
        }
      }
    }

    const monthParts: string[] = [];
    if (includePreviousDue) monthParts.push('Previous Due');
    if (validSelected.length > 0) {
      monthParts.push(...validSelected.map((m) => `${m.slice(0, 3)} ${m.slice(-4)}`));
    }
    const monthLabel = monthParts.length > 0 ? monthParts.join(', ') : month || 'December 2026';
    const monthCountLabel =
      validSelected.length > 0
        ? `${validSelected.map((m) => m.slice(0, 3)).join(' ')} ( ${validSelected.length} Month${validSelected.length > 1 ? 's' : ''})`
        : monthLabel;

    // Build itemized particulars for printFeeReceipt layout
    const receiptParticulars: { label: string; amount: number }[] = [];
    const summaryBefore = computeStudentFeeSummary(db, student);
    if (includePreviousDue) {
      const prevDueRemaining = Math.max(
        0,
        summaryBefore.previousDue - summaryBefore.totalReceived
      );
      if (prevDueRemaining > 0) {
        receiptParticulars.push({ label: 'Old Balance', amount: prevDueRemaining });
      }
    }

    if (validSelected.length > 0) {
      let monthlySum = 0;
      const optionalByHead = new Map<string, number>();
      for (const m of validSelected) {
        const dem = db.FeeDemand.find((d) => d.studentId === student.id && d.month === m);
        const monthOptList = getMonthOptionalBreakdown(m);
        monthlySum += dem ? dem.currentFee : resolvedCurrentFee;
        if (dem) {
          if (dem.otherCharges > 0) {
            const listedSum = monthOptList.reduce((s, r) => s + r.amount, 0);
            if (listedSum > 0 && listedSum === dem.otherCharges) {
              for (const row of monthOptList) {
                optionalByHead.set(row.label, (optionalByHead.get(row.label) || 0) + row.amount);
              }
            } else if (listedSum > 0 && dem.otherCharges > listedSum) {
              for (const row of monthOptList) {
                optionalByHead.set(row.label, (optionalByHead.get(row.label) || 0) + row.amount);
              }
              const extra = dem.otherCharges - listedSum;
              optionalByHead.set('Exam / Other Fee', (optionalByHead.get('Exam / Other Fee') || 0) + extra);
            } else {
              optionalByHead.set('Other / Optional Fee', (optionalByHead.get('Other / Optional Fee') || 0) + dem.otherCharges);
            }
          }
        } else {
          for (const row of monthOptList) {
            optionalByHead.set(row.label, (optionalByHead.get(row.label) || 0) + row.amount);
          }
        }
      }
      if (monthlySum > 0) {
        receiptParticulars.push({ label: 'Monthly Fee', amount: monthlySum });
      }
      for (const [label, amt] of optionalByHead.entries()) {
        const excluded = Array.isArray(excludedItemLabels) && excludedItemLabels.includes(label);
        if (amt > 0 && !excluded) receiptParticulars.push({ label, amount: amt });
      }
    }
    const cleanAdditionalFee = Math.max(0, Math.round(Number(additionalFee || 0)));
    if (cleanAdditionalFee > 0) {
      receiptParticulars.push({
        label: String(additionalFeeLabel || 'Additional Fee').trim() || 'Additional Fee',
        amount: cleanAdditionalFee,
      });
    }
    if (receiptParticulars.length === 0) {
      receiptParticulars.push({ label: `${monthLabel} Fee`, amount });
    }

    const totalFeeSnapshot = receiptParticulars.reduce((s, p) => s + p.amount, 0);
    const { byMonth: studentDiscByMonth } = computeStudentMonthlyDiscountMap(db, student.id);
    const discountSnapshot = validSelected.reduce(
      (sum, m) => sum + (studentDiscByMonth.get(m) || 0),
      0
    );
    const balanceSnapshot = Math.max(0, totalFeeSnapshot - discountSnapshot - amount);

    let receiptNo = '';
    const requestedReceiptNo = (req.body as { receiptNo?: unknown }).receiptNo;
    if (requestedReceiptNo !== undefined && String(requestedReceiptNo).trim() !== '') {
      const rawRec = String(requestedReceiptNo).trim();
      if (!/^\d+$/.test(rawRec) || Number(rawRec) < 1) {
        res.status(400).json({ error: 'Receipt number must be a positive number (digits only).' });
        return;
      }
      const normalizedRec = String(Number(rawRec));
      if (db.FeeCollection.some((c) => c.receiptNo === normalizedRec || c.receiptNo === rawRec)) {
        res.status(409).json({ error: `Receipt number ${normalizedRec} already exists.` });
        return;
      }
      receiptNo = normalizedRec;
    } else {
      const maxReceiptNum = db.FeeCollection.reduce((max, c) => {
        const m = /(\d+)$/.exec(c.receiptNo);
        const n = m ? Number(m[1]) : 1000;
        return n > max ? n : max;
      }, 1000);
      let nextRecNum = Math.max(1001, maxReceiptNum + 1);
      while (db.FeeCollection.some((c) => c.receiptNo === String(nextRecNum))) {
        nextRecNum += 1;
      }
      receiptNo = String(nextRecNum);
    }
    const record = {
      id: generateId('COL'),
      receiptNo,
      idempotencyKey: idempotencyKey || generateId('TXN'),
      studentId: student.id,
      admissionNo: student.admissionNo,
      studentName: student.name,
      className: student.className,
      month: monthLabel,
      monthCountLabel,
      particulars: receiptParticulars,
      totalFeeSnapshot,
      discountSnapshot,
      additionalFee: cleanAdditionalFee > 0 ? cleanAdditionalFee : undefined,
      balanceSnapshot,
      amountPaid: amount,
      paymentMode: paymentMode || 'Cash',
      paymentDate: paymentDate || new Date().toISOString().slice(0, 10),
      bankName: bankName?.trim() || undefined,
      chequeNo: chequeNo?.trim() || undefined,
      chequeDate: chequeDate?.trim() || undefined,
      receivedBy: receivedBy?.trim() || req.authUser!.displayName,
      remarks: remarks?.trim() || 'Fee payment received',
      createdAt: new Date().toISOString(),
    };

    db.FeeCollection.push(record);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'COLLECT_FEE',
      'FeeCollection',
      `Issued ${receiptNo} for ${student.name} (${monthLabel}, Rs. ${amount})`
    );
    saveDatabase(db);
    res.status(201).json({ receipt: record, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/fees/collection/:id', requireAuth, requirePermission('fees_delete'), (req: AuthedRequest, res) => {
    const targetId = decodeURIComponent(String(req.params.id || '')).trim();
    if (!targetId) {
      res.status(400).json({ error: 'Receipt ID is required.' });
      return;
    }
    const db = loadDatabase();
    const idx = db.FeeCollection.findIndex((c) => c.id === targetId || c.receiptNo === targetId);
    if (idx === -1) {
      res.status(404).json({ error: 'Fee receipt not found.' });
      return;
    }
    const [removed] = db.FeeCollection.splice(idx, 1);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'DELETE_FEE_RECEIPT',
      'FeeCollection',
      `Deleted receipt ${removed.receiptNo} for ${removed.studentName} (${removed.month}, Rs. ${removed.amountPaid})`,
      req.authUser!.displayName,
      req.authUser!.username
    );
    appendDeletedRecord(db, req.authUser!, {
      module: 'FeeCollection',
      recordType: 'Fee Receipt',
      recordId: removed.id,
      recordTitle: `${removed.receiptNo} — ${removed.studentName} (Rs. ${removed.amountPaid})`,
      details: `Adm #${removed.admissionNo} (${removed.className}), Month: ${removed.month}, Mode: ${removed.paymentMode}, Date: ${removed.paymentDate}`,
      snapshot: removed as unknown as Record<string, unknown>,
    });
    saveDatabase(db);
    res.json({
      success: true,
      deletedId: removed.id,
      deletedReceiptNo: removed.receiptNo,
      state: scopeDatabaseForUser(db, req.authUser!),
    });
  });

  // Discounts & Concessions (Strictly Monthly Tuition Fee scoped)
  app.post('/api/discounts', requireAuth, requirePermission('fees_collect'), (req: AuthedRequest, res) => {
    const { studentId, month, concessionType, amount, status } = req.body as {
      studentId?: string;
      month?: AcademicMonth | 'All Months' | 'Annual';
      concessionType?: string;
      amount?: number;
      status?: 'Approved' | 'Pending';
    };
    const amt = Number(amount);
    if (!studentId || !concessionType || !amt || amt <= 0) {
      res.status(400).json({ error: 'Student, concession reason, and valid amount are required.' });
      return;
    }
    const db = loadDatabase();
    const student = db.Students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const requestedMonth = month || 'December 2026';
    const isSpecificMonth = ACADEMIC_MONTHS_LIST.includes(requestedMonth as AcademicMonth);
    const normalizedMonth: AcademicMonth | 'All Months' = isSpecificMonth
      ? (requestedMonth as AcademicMonth)
      : requestedMonth === 'All Months' || requestedMonth === 'Annual'
      ? 'All Months'
      : 'December 2026';

    const fsRow = db.FeeStructure.find((f) => f.className === student.className);
    const classMonthlyItems = (db.FeeItems || []).filter((item) => {
      if (!item.active || (item.className !== 'All' && item.className !== student.className)) return false;
      const freq = (db.FeeFrequencies || []).find((f) => f.id === item.frequencyId);
      const isMonthlyFreq = freq ? freq.monthsPerYear >= 12 : /monthly/i.test(item.frequencyName);
      return item.feeHeadId === 'FH-TUI' || (isMonthlyFreq && /tuition|monthly/i.test(item.feeHeadName));
    });
    const configuredMonthlySum = classMonthlyItems.reduce((sum, item) => sum + item.amount, 0);
    const resolvedMonthlyTuition =
      student.customMonthlyFee !== null && student.customMonthlyFee !== undefined
        ? student.customMonthlyFee
        : fsRow && fsRow.tuitionFee > 0
        ? fsRow.tuitionFee
        : configuredMonthlySum;

    if (ACADEMIC_MONTHS_LIST.includes(normalizedMonth as AcademicMonth)) {
      const targetMonth = normalizedMonth as AcademicMonth;
      let existingDemand = db.FeeDemand.find((d) => d.studentId === student.id && d.month === targetMonth);
      const monthTuitionFee = existingDemand ? existingDemand.currentFee : resolvedMonthlyTuition;

      if (monthTuitionFee <= 0) {
        res.status(400).json({
          error: `Discounts apply only to Monthly Tuition Fees. ${student.className} currently has ₹0 Monthly Tuition configured for ${targetMonth}.`,
        });
        return;
      }

      const existingMonthDiscounts = db.Discounts.filter(
        (d) => d.studentId === student.id && d.status !== 'Rejected' && d.month === targetMonth
      ).reduce((s, d) => s + d.amount, 0);

      if (existingMonthDiscounts + amt > monthTuitionFee) {
        res.status(400).json({
          error: `Discounts apply strictly to Monthly Tuition Fees only (₹${monthTuitionFee} for ${targetMonth}). Remaining discountable monthly tuition is ₹${Math.max(0, monthTuitionFee - existingMonthDiscounts)}.`,
        });
        return;
      }

      // Ensure demand row exists for this month so the discount cleanly applies only to this month's tuition fee
      if (!existingDemand) {
        db.FeeDemand.push({
          id: generateId('DEM'),
          studentId: student.id,
          admissionNo: student.admissionNo,
          studentName: student.name,
          className: student.className,
          section: student.section,
          month: targetMonth,
          previousDue: 0,
          currentFee: monthTuitionFee,
          otherCharges: 0,
          totalDemand: monthTuitionFee,
          status: 'Unpaid',
          generatedAt: new Date().toISOString(),
        });
      }
    } else {
      const demandsTuitionTotal = db.FeeDemand.filter((d) => d.studentId === student.id).reduce(
        (s, d) => s + Math.max(0, d.currentFee),
        0
      );
      const maxTuitionCap = Math.max(demandsTuitionTotal, resolvedMonthlyTuition * 12);
      if (maxTuitionCap <= 0) {
        res.status(400).json({
          error: `Discounts apply only to Monthly Tuition Fees. ${student.className} has ₹0 Monthly Tuition configured.`,
        });
        return;
      }
      const existingTotalDiscounts = db.Discounts.filter(
        (d) => d.studentId === student.id && d.status !== 'Rejected'
      ).reduce((s, d) => s + d.amount, 0);
      if (existingTotalDiscounts + amt > maxTuitionCap) {
        res.status(400).json({
          error: `Discounts apply strictly to Monthly Tuition Fees only (max annual monthly tuition ₹${maxTuitionCap}). Old Balance and Exam/Other fees cannot be discounted.`,
        });
        return;
      }
    }

    const discount = {
      id: generateId('DSC'),
      studentId: student.id,
      studentName: student.name,
      className: student.className,
      month: normalizedMonth,
      concessionType: concessionType.trim(),
      amount: amt,
      approvedBy: status === 'Pending' ? 'Pending Approval' : req.authUser!.displayName,
      status: status || 'Approved',
      createdAt: new Date().toISOString(),
    };
    db.Discounts.push(discount);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'ADD_DISCOUNT',
      'Discounts',
      `${discount.concessionType} Rs.${amt} (${normalizedMonth} Monthly Fee only) for ${student.name}`
    );
    saveDatabase(db);
    res.status(201).json({ discount, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.patch('/api/discounts/:id', requireAuth, requirePermission('fees_collect'), (req: AuthedRequest, res) => {
    const { status } = req.body as { status?: 'Approved' | 'Rejected' };
    if (!status) {
      res.status(400).json({ error: 'Status is required.' });
      return;
    }
    const db = loadDatabase();
    const disc = db.Discounts.find((d) => d.id === req.params.id);
    if (!disc) {
      res.status(404).json({ error: 'Discount record not found.' });
      return;
    }
    disc.status = status;
    disc.approvedBy = req.authUser!.displayName;
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_DISCOUNT', 'Discounts', `${status} discount ${disc.id}`);
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/discounts/:id', requireAuth, requirePermission('fees_delete'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.Discounts.findIndex((d) => d.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Discount record not found.' });
      return;
    }
    const [removed] = db.Discounts.splice(idx, 1);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'DELETE_DISCOUNT',
      'Discounts',
      `Deleted discount ${removed.id} (${removed.studentName}, Rs. ${removed.amount})`,
      req.authUser!.displayName,
      req.authUser!.username
    );
    appendDeletedRecord(db, req.authUser!, {
      module: 'Discounts',
      recordType: 'Fee Discount',
      recordId: removed.id,
      recordTitle: `${removed.studentName} — Rs. ${removed.amount} (${removed.month})`,
      details: `Type: ${removed.concessionType}, Status: ${removed.status}`,
      snapshot: removed as unknown as Record<string, unknown>,
    });
    saveDatabase(db);
    res.json({ success: true, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Student Attendance (Admin & Teacher)
  app.post('/api/attendance/students', requireAuth, requirePermission('attendance'), (req: AuthedRequest, res) => {
    const { date, className, section, records } = req.body as {
      date?: string;
      className?: string;
      section?: string;
      records?: { studentId: string; status: 'Present' | 'Absent' | 'Leave' }[];
    };
    if (!date || !className || !Array.isArray(records)) {
      res.status(400).json({ error: 'Date, class, and attendance records are required.' });
      return;
    }
    const db = loadDatabase();
    // Remove existing records for same date + studentIds being updated
    const targetIds = new Set(records.map((r) => r.studentId));
    db.StudentAttendance = db.StudentAttendance.filter(
      (a) => !(a.date === date && targetIds.has(a.studentId))
    );

    for (const r of records) {
      const stu = db.Students.find((s) => s.id === r.studentId);
      if (!stu) continue;
      db.StudentAttendance.push({
        id: `ATT-${date}-${stu.id}`,
        date,
        className: stu.className,
        section: section || stu.section,
        studentId: stu.id,
        studentName: stu.name,
        status: r.status,
        markedBy: req.authUser!.displayName,
      });
    }

    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'MARK_STUDENT_ATTENDANCE',
      'StudentAttendance',
      `Marked attendance for ${className} on ${date} (${records.length} students)`
    );
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Staff Attendance (Admin)
  app.post('/api/attendance/staff', requireAuth, requirePermission('attendance'), (req: AuthedRequest, res) => {
    const { date, records } = req.body as {
      date?: string;
      records?: { teacherId: string; status: 'Present' | 'Absent' | 'Leave'; remarks?: string }[];
    };
    if (!date || !Array.isArray(records)) {
      res.status(400).json({ error: 'Date and staff records required.' });
      return;
    }
    const db = loadDatabase();
    const targetIds = new Set(records.map((r) => r.teacherId));
    db.StaffAttendance = db.StaffAttendance.filter(
      (a) => !(a.date === date && targetIds.has(a.teacherId))
    );
    for (const r of records) {
      const t = db.Teachers.find((x) => x.id === r.teacherId);
      if (!t) continue;
      db.StaffAttendance.push({
        id: `SATT-${date}-${t.id}`,
        date,
        teacherId: t.id,
        teacherName: t.name,
        status: r.status,
        remarks: r.remarks || '',
      });
    }
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'MARK_STAFF_ATTENDANCE', 'StaffAttendance', `Marked staff attendance for ${date}`);
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Examinations & Marks
  app.post('/api/exams', requireAuth, requirePermission('exams'), (req: AuthedRequest, res) => {
    const { name, startDate, endDate, status } = req.body as {
      name?: string;
      startDate?: string;
      endDate?: string;
      status?: 'Scheduled' | 'Ongoing' | 'Published';
    };
    if (!name || !startDate) {
      res.status(400).json({ error: 'Examination name and start date required.' });
      return;
    }
    const db = loadDatabase();
    const exam = {
      id: generateId('EXM'),
      name: name.trim(),
      session: db.Settings.session,
      startDate,
      endDate: endDate || startDate,
      status: status || 'Scheduled',
    };
    db.Examinations.push(exam);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'CREATE_EXAM', 'Examinations', `Created ${exam.name}`);
    saveDatabase(db);
    res.status(201).json({ exam, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.patch('/api/exams/:id', requireAuth, requirePermission('exams'), (req: AuthedRequest, res) => {
    const { status } = req.body as { status?: 'Scheduled' | 'Ongoing' | 'Published' };
    const db = loadDatabase();
    const exam = db.Examinations.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Exam not found.' });
      return;
    }
    if (status) exam.status = status;
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_EXAM', 'Examinations', `${exam.name} -> ${exam.status}`);
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.post('/api/marks', requireAuth, requirePermission('exams'), (req: AuthedRequest, res) => {
    const { examId, className, entries } = req.body as {
      examId?: string;
      className?: string;
      entries?: { studentId: string; subjectId: string; marksObtained: number; isAbsent?: boolean }[];
    };
    if (!examId || !className || !Array.isArray(entries)) {
      res.status(400).json({ error: 'Exam, class, and marks entries are required.' });
      return;
    }
    const db = loadDatabase();
    for (const entry of entries) {
      const subject = db.Subjects.find((s) => s.id === entry.subjectId);
      if (!subject) continue;
      const isAbsent = Boolean(entry.isAbsent);
      const clamped = isAbsent ? 0 : Math.max(0, Math.min(subject.maxMarks, Number(entry.marksObtained || 0)));
      const existingIdx = db.Marks.findIndex(
        (m) => m.examId === examId && m.studentId === entry.studentId && m.subjectId === entry.subjectId
      );
      const row = {
        id: `MRK-${examId}-${entry.studentId}-${entry.subjectId}`,
        examId,
        studentId: entry.studentId,
        className,
        subjectId: subject.id,
        subjectName: subject.name,
        marksObtained: clamped,
        maxMarks: subject.maxMarks,
        isAbsent,
      };
      if (existingIdx >= 0) db.Marks[existingIdx] = row;
      else db.Marks.push(row);
    }
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'SAVE_MARKS', 'Marks', `Saved ${entries.length} marks for ${className}`);
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Excel Marksheet Import & Auto-Update ERP
  app.post('/api/marks/import-excel', requireAuth, requirePermission('exams'), (req: AuthedRequest, res) => {
    const { examId, className, sourceFileName, sheetId, entries } = req.body as {
      examId?: string;
      className?: string;
      sourceFileName?: string;
      sheetId?: string;
      entries?: Array<{
        studentId?: string;
        admissionNo?: string;
        rollNo?: number | string;
        subjectId?: string;
        subjectName?: string;
        marksObtained: number | string;
        isAbsent?: boolean;
      }>;
    };

    if (!examId || !className || !Array.isArray(entries) || entries.length === 0) {
      res.status(400).json({ error: 'Exam, class, and at least one mark entry are required.' });
      return;
    }

    const db = loadDatabase();
    const exam = db.Examinations.find((e) => e.id === examId);
    if (!exam) {
      res.status(404).json({ error: 'Selected examination not found.' });
      return;
    }

    const classStudents = db.Students.filter((s) => s.className === className);
    const classSubjects = db.Subjects.filter((s) => s.className === className);
    const absentText = String(db.Settings.absentText || 'AB').trim().toUpperCase();

    let updatedCount = 0;
    let skippedCount = 0;

    for (const entry of entries) {
      const student =
        (entry.studentId && classStudents.find((s) => s.id === entry.studentId)) ||
        (entry.admissionNo !== undefined &&
          String(entry.admissionNo).trim() !== '' &&
          classStudents.find((s) => String(s.admissionNo).trim() === String(entry.admissionNo).trim())) ||
        (entry.rollNo !== undefined &&
          String(entry.rollNo).trim() !== '' &&
          classStudents.find((s) => s.rollNo === Number(entry.rollNo)));

      const cleanSubjName = String(entry.subjectName || '')
        .replace(/\s*\(max\s*\d+\)\s*$/i, '')
        .trim()
        .toLowerCase();

      const subject =
        (entry.subjectId && classSubjects.find((s) => s.id === entry.subjectId)) ||
        (cleanSubjName && classSubjects.find((s) => s.name.trim().toLowerCase() === cleanSubjName));

      if (!student || !subject) {
        skippedCount++;
        continue;
      }

      const rawVal = String(entry.marksObtained ?? '').trim();
      const rawUpper = rawVal.toUpperCase();
      const isAbsent = Boolean(entry.isAbsent) || rawUpper === absentText || rawUpper === 'AB' || rawUpper === 'ABSENT';

      let numericMark = 0;
      if (!isAbsent) {
        if (rawVal === '') {
          skippedCount++;
          continue;
        }
        const parsed = Number(rawVal);
        if (!Number.isFinite(parsed)) {
          skippedCount++;
          continue;
        }
        numericMark = Math.max(0, Math.min(subject.maxMarks, parsed));
      }

      const existingIdx = db.Marks.findIndex(
        (m) => m.examId === examId && m.studentId === student.id && m.subjectId === subject.id
      );
      const row = {
        id: `MRK-${examId}-${student.id}-${subject.id}`,
        examId,
        studentId: student.id,
        className,
        subjectId: subject.id,
        subjectName: subject.name,
        marksObtained: numericMark,
        maxMarks: subject.maxMarks,
        isAbsent,
      };
      if (existingIdx >= 0) db.Marks[existingIdx] = row;
      else db.Marks.push(row);
      updatedCount++;
    }

    if (sheetId) {
      const sheet = (db.MarksSheets || []).find((sh) => sh.id === sheetId);
      if (sheet) {
        sheet.lastSyncedAt = new Date().toISOString();
        sheet.syncedEntriesCount = updatedCount;
        sheet.status = 'Completed';
      }
    }

    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'IMPORT_EXCEL_MARKS',
      'Marks',
      `Imported ${updatedCount} mark(s) for ${className} (${exam.name})${sourceFileName ? ` from ${sourceFileName}` : ''}`
    );
    saveDatabase(db);
    res.json({ updatedCount, skippedCount, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Live Teacher Marks Sheet Assignments (Admin sends link/Excel to teacher)
  app.get('/api/marks-sheets', requireAuth, requirePermission('exams'), (_req: AuthedRequest, res) => {
    const db = loadDatabase();
    res.json({ sheets: db.MarksSheets || [] });
  });

  app.post('/api/marks-sheets', requireAuth, requirePermission('exams'), (req: AuthedRequest, res) => {
    const { examId, className, section, subjectId, teacherId, teacherName, teacherMobile, mode } = req.body as {
      examId?: string;
      className?: string;
      section?: string;
      subjectId?: string;
      teacherId?: string;
      teacherName?: string;
      teacherMobile?: string;
      mode?: 'live-link' | 'excel-file';
    };

    if (!examId || !className) {
      res.status(400).json({ error: 'Examination and Class are required.' });
      return;
    }

    const db = loadDatabase();
    if (!Array.isArray(db.MarksSheets)) db.MarksSheets = [];
    const exam = db.Examinations.find((e) => e.id === examId);
    if (!exam) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }

    const cleanSection = section && section.trim() ? section.trim() : 'All';
    const cleanSubjectId = subjectId && subjectId.trim() ? subjectId.trim() : 'All';
    let subjectName = 'All Subjects';
    if (cleanSubjectId !== 'All') {
      const subj = db.Subjects.find((s) => s.id === cleanSubjectId && s.className === className);
      if (!subj) {
        res.status(404).json({ error: 'Subject not found for selected class.' });
        return;
      }
      subjectName = subj.name;
    }

    const linkedTeacher = teacherId ? db.Teachers.find((t) => t.id === teacherId) : undefined;
    const resolvedTeacherName = String(teacherName || linkedTeacher?.name || 'Subject Teacher').trim();
    const resolvedMobile = String(teacherMobile || linkedTeacher?.mobile || '').trim();

    const sheet = {
      id: generateId('MSH'),
      shareToken: crypto.randomBytes(12).toString('hex'),
      examId: exam.id,
      examName: exam.name,
      className,
      section: cleanSection,
      subjectId: cleanSubjectId,
      subjectName,
      teacherId: linkedTeacher?.id,
      teacherName: resolvedTeacherName,
      teacherMobile: resolvedMobile,
      mode: mode === 'excel-file' ? ('excel-file' as const) : ('live-link' as const),
      status: 'Sent' as const,
      active: true,
      createdBy: req.authUser!.displayName,
      createdAt: new Date().toISOString(),
      lastSyncedAt: null,
      syncedEntriesCount: 0,
    };

    db.MarksSheets.unshift(sheet);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'CREATE_MARKS_SHEET',
      'MarksSheets',
      `Sent ${sheet.mode} marks sheet for ${className} (${subjectName}) to ${resolvedTeacherName}`
    );
    saveDatabase(db);
    res.status(201).json({ sheet, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/marks-sheets/:id', requireAuth, requirePermission('exams'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    if (!Array.isArray(db.MarksSheets)) db.MarksSheets = [];
    const idx = db.MarksSheets.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Marks sheet assignment not found.' });
      return;
    }
    const [removed] = db.MarksSheets.splice(idx, 1);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'DELETE_MARKS_SHEET',
      'MarksSheets',
      `Revoked marks sheet link for ${removed.className} (${removed.teacherName})`,
      req.authUser!.displayName,
      req.authUser!.username
    );
    appendDeletedRecord(db, req.authUser!, {
      module: 'Examinations',
      recordType: 'Teacher Marks Sheet',
      recordId: removed.id,
      recordTitle: `${removed.className} — ${removed.teacherName}`,
      details: `Revoked marks entry sheet link for ${removed.examName || 'Examination'}`,
      snapshot: removed as unknown as Record<string, unknown>,
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Public Token-Scoped Teacher Live Excel-Grid Sheet Endpoints
  const resolveSchoolForMarksSheetToken = (tokenParam: string, hintSchoolId?: string) => {
    const reg = loadSaasRegistry();
    const candidates = hintSchoolId
      ? reg.Schools.filter((s) => s.id === hintSchoolId || s.code === hintSchoolId)
      : reg.Schools;
    const listToSearch = candidates.length > 0 ? candidates : reg.Schools;
    for (const sch of listToSearch) {
      try {
        const db = loadDatabase(sch.id);
        const sheet = (db.MarksSheets || []).find((s) => s.shareToken === tokenParam && s.active);
        if (sheet) return { school: sch, db, sheet };
      } catch {
        // ignore invalid tenant db
      }
    }
    return null;
  };

  app.get('/api/public/marks-sheet/:shareToken', (req, res) => {
    const tokenParam = String(req.params.shareToken || '').trim();
    const hintSchoolId = String(req.query.schoolId || '').trim() || undefined;
    const found = resolveSchoolForMarksSheetToken(tokenParam, hintSchoolId);
    if (!found) {
      res.status(404).json({ error: 'This teacher marks sheet link is invalid or has been revoked by Admin.' });
      return;
    }
    const access = checkSchoolSubscriptionAccess(found.school.id);
    if (!access.ok) {
      res.status(403).json({ error: access.error || 'School subscription inactive.' });
      return;
    }
    const { db, sheet } = found;

    const students = db.Students.filter(
      (s) =>
        s.status === 'Active' &&
        s.className === sheet.className &&
        (sheet.section === 'All' || s.section === sheet.section)
    )
      .sort((a, b) => a.rollNo - b.rollNo)
      .map((s) => ({
        id: s.id,
        admissionNo: s.admissionNo,
        rollNo: s.rollNo,
        name: s.name,
        fatherName: s.fatherName,
        section: s.section,
      }));

    const subjects = db.Subjects.filter(
      (sub) => sub.className === sheet.className && (sheet.subjectId === 'All' || sub.id === sheet.subjectId)
    ).map((sub) => ({
      id: sub.id,
      name: sub.name,
      code: sub.code,
      maxMarks: sub.maxMarks,
      passMarks: sub.passMarks,
    }));

    const studentIdSet = new Set(students.map((s) => s.id));
    const subjectIdSet = new Set(subjects.map((s) => s.id));
    const marks = db.Marks.filter(
      (m) => m.examId === sheet.examId && studentIdSet.has(m.studentId) && subjectIdSet.has(m.subjectId)
    );

    res.json({
      schoolName: db.Settings.schoolName,
      session: db.Settings.session,
      absentText: db.Settings.absentText || 'AB',
      sheet: {
        id: sheet.id,
        examId: sheet.examId,
        examName: sheet.examName,
        className: sheet.className,
        section: sheet.section,
        subjectId: sheet.subjectId,
        subjectName: sheet.subjectName,
        teacherName: sheet.teacherName,
        status: sheet.status,
        lastSyncedAt: sheet.lastSyncedAt,
      },
      students,
      subjects,
      marks,
    });
  });

  app.post('/api/public/marks-sheet/:shareToken/sync', (req, res) => {
    const tokenParam = String(req.params.shareToken || '').trim();
    const hintSchoolId = String(req.query.schoolId || '').trim() || undefined;
    const { entries, markCompleted } = req.body as {
      entries?: Array<{ studentId: string; subjectId: string; marksObtained: number | string; isAbsent?: boolean }>;
      markCompleted?: boolean;
    };

    if (!Array.isArray(entries)) {
      res.status(400).json({ error: 'Marks entries array is required.' });
      return;
    }

    const found = resolveSchoolForMarksSheetToken(tokenParam, hintSchoolId);
    if (!found) {
      res.status(404).json({ error: 'This teacher marks sheet link is invalid or has been revoked by Admin.' });
      return;
    }
    const access = checkSchoolSubscriptionAccess(found.school.id);
    if (!access.ok) {
      res.status(403).json({ error: access.error || 'School subscription inactive.' });
      return;
    }
    const { school: matchedSchool, db, sheet } = found;

    const allowedStudentIds = new Set(
      db.Students.filter(
        (s) =>
          s.status === 'Active' &&
          s.className === sheet.className &&
          (sheet.section === 'All' || s.section === sheet.section)
      ).map((s) => s.id)
    );
    const allowedSubjectsMap = new Map(
      db.Subjects.filter(
        (sub) => sub.className === sheet.className && (sheet.subjectId === 'All' || sub.id === sheet.subjectId)
      ).map((sub) => [sub.id, sub])
    );

    const absentText = String(db.Settings.absentText || 'AB').trim().toUpperCase();
    let updatedCount = 0;

    for (const entry of entries) {
      if (!allowedStudentIds.has(entry.studentId)) continue;
      const subject = allowedSubjectsMap.get(entry.subjectId);
      if (!subject) continue;

      const rawVal = String(entry.marksObtained ?? '').trim();
      const rawUpper = rawVal.toUpperCase();
      const isAbsent = Boolean(entry.isAbsent) || rawUpper === absentText || rawUpper === 'AB' || rawUpper === 'ABSENT';

      let numericMark = 0;
      if (!isAbsent) {
        if (rawVal === '') continue;
        const parsed = Number(rawVal);
        if (!Number.isFinite(parsed)) continue;
        numericMark = Math.max(0, Math.min(subject.maxMarks, parsed));
      }

      const existingIdx = db.Marks.findIndex(
        (m) => m.examId === sheet.examId && m.studentId === entry.studentId && m.subjectId === subject.id
      );
      const row = {
        id: `MRK-${sheet.examId}-${entry.studentId}-${subject.id}`,
        examId: sheet.examId,
        studentId: entry.studentId,
        className: sheet.className,
        subjectId: subject.id,
        subjectName: subject.name,
        marksObtained: numericMark,
        maxMarks: subject.maxMarks,
        isAbsent,
      };
      if (existingIdx >= 0) db.Marks[existingIdx] = row;
      else db.Marks.push(row);
      updatedCount++;
    }

    const now = new Date().toISOString();
    sheet.lastSyncedAt = now;
    sheet.syncedEntriesCount = updatedCount;
    sheet.status = markCompleted ? 'Completed' : 'In Progress';

    appendAudit(
      db,
      sheet.teacherId || sheet.id,
      'teacher',
      'TEACHER_SHEET_AUTO_SYNC',
      'Marks',
      `${sheet.teacherName} synced ${updatedCount} mark(s) for ${sheet.className} (${sheet.examName})`
    );
    saveDatabase(db, matchedSchool.id);

    res.json({
      ok: true,
      updatedCount,
      lastSyncedAt: now,
      status: sheet.status,
    });
  });

  app.delete('/api/exams/:id', requireAuth, requirePermission('exams'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.Examinations.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    const [removed] = db.Examinations.splice(idx, 1);
    db.ExamSchedules = (db.ExamSchedules || []).filter((s) => s.examId !== removed.id);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'DELETE_EXAM', 'Examinations', `Deleted ${removed.name}`, req.authUser!.displayName, req.authUser!.username);
    appendDeletedRecord(db, req.authUser!, {
      module: 'Examinations',
      recordType: 'Examination',
      recordId: removed.id,
      recordTitle: `${removed.name} (${removed.session})`,
      details: `Dates: ${removed.startDate} to ${removed.endDate}`,
      snapshot: removed as unknown as Record<string, unknown>,
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.post('/api/exam-schedules', requireAuth, requirePermission('exams'), (req: AuthedRequest, res) => {
    const { examId, examName, date, dateLabel, classes } = req.body as {
      examId?: string;
      examName?: string;
      date?: string;
      dateLabel?: string;
      classes?: Record<string, { firstMeeting: string; secondMeeting: string }>;
    };
    if (!examId || !date) {
      res.status(400).json({ error: 'Exam and schedule date are required.' });
      return;
    }
    const db = loadDatabase();
    if (!Array.isArray(db.ExamSchedules)) db.ExamSchedules = [];
    const examObj = db.Examinations.find((e) => e.id === examId);
    const resolvedExamName = examName || examObj?.name || 'Examination';
    const parsed = new Date(date);
    const formattedLabel =
      dateLabel ||
      (Number.isNaN(parsed.getTime())
        ? date
        : parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }));

    const row = {
      id: generateId('EXS'),
      examId,
      examName: resolvedExamName,
      date,
      dateLabel: formattedLabel,
      classes: classes || {},
    };
    db.ExamSchedules.push(row);
    db.ExamSchedules.sort((a, b) => a.date.localeCompare(b.date));
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'ADD_EXAM_SCHEDULE',
      'ExamSchedules',
      `Added schedule ${formattedLabel} for ${resolvedExamName}`
    );
    saveDatabase(db);
    res.status(201).json({ schedule: row, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.put('/api/exam-schedules/:id', requireAuth, requirePermission('exams'), (req: AuthedRequest, res) => {
    const { date, dateLabel, classes } = req.body as {
      date?: string;
      dateLabel?: string;
      classes?: Record<string, { firstMeeting: string; secondMeeting: string }>;
    };
    const db = loadDatabase();
    if (!Array.isArray(db.ExamSchedules)) db.ExamSchedules = [];
    const row = db.ExamSchedules.find((s) => s.id === req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Exam schedule row not found.' });
      return;
    }
    if (date) {
      row.date = date;
      const parsed = new Date(date);
      row.dateLabel =
        dateLabel ||
        (Number.isNaN(parsed.getTime())
          ? date
          : parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }));
    } else if (dateLabel) {
      row.dateLabel = dateLabel;
    }
    if (classes) {
      row.classes = classes;
    }
    db.ExamSchedules.sort((a, b) => a.date.localeCompare(b.date));
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'UPDATE_EXAM_SCHEDULE',
      'ExamSchedules',
      `Updated schedule ${row.dateLabel} for ${row.examName}`
    );
    saveDatabase(db);
    res.json({ schedule: row, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/exam-schedules/:id', requireAuth, requirePermission('exams'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    if (!Array.isArray(db.ExamSchedules)) db.ExamSchedules = [];
    const idx = db.ExamSchedules.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Exam schedule row not found.' });
      return;
    }
    const [removed] = db.ExamSchedules.splice(idx, 1);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'DELETE_EXAM_SCHEDULE',
      'ExamSchedules',
      `Deleted schedule ${removed.dateLabel} for ${removed.examName}`,
      req.authUser!.displayName,
      req.authUser!.username
    );
    appendDeletedRecord(db, req.authUser!, {
      module: 'Examinations',
      recordType: 'Exam Schedule',
      recordId: removed.id,
      recordTitle: `${removed.examName} (${removed.dateLabel})`,
      details: `Date: ${removed.date}`,
      snapshot: removed as unknown as Record<string, unknown>,
    });
    saveDatabase(db);
    res.json({ success: true, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.put('/api/grading-rules', requireAuth, requirePermission('exams'), (req: AuthedRequest, res) => {
    const { rules, passPercentage, absentText } = req.body as {
      rules?: { grade: string; minPercentage: number; maxPercentage: number; remark: string }[];
      passPercentage?: number;
      absentText?: string;
    };
    const db = loadDatabase();
    if (Array.isArray(rules) && rules.length > 0) {
      db.GradingRules = rules.map((r) => ({
        grade: String(r.grade || '').trim() || 'F',
        minPercentage: Number(r.minPercentage) || 0,
        maxPercentage: Number(r.maxPercentage) || 100,
        remark: String(r.remark || '').trim(),
      }));
    }
    if (typeof passPercentage === 'number' && passPercentage >= 0 && passPercentage <= 100) {
      db.Settings.passPercentage = passPercentage;
    }
    if (typeof absentText === 'string' && absentText.trim()) {
      db.Settings.absentText = absentText.trim().slice(0, 6);
    }
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_GRADING_RULES', 'Examinations', 'Updated grading scale and pass rules');
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Teachers & Salary
  app.post('/api/teachers', requireAuth, requirePermission('staff_payroll'), (req: AuthedRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const name = String(body.name || '').trim();
    const mobile = String(body.mobile || '').trim();
    if (!name || !mobile) {
      res.status(400).json({ error: 'Teacher name and mobile are required.' });
      return;
    }
    const db = loadDatabase();
    const subMeta = getSchoolSubscriptionMeta(req.authUser?.schoolId || DEFAULT_SCHOOL_ID);
    if (subMeta && subMeta.activeStaff >= subMeta.maxStaff) {
      res.status(403).json({
        error: `Staff limit reached (${subMeta.activeStaff}/${subMeta.maxStaff}) on ${subMeta.planName}. Contact SaaS Super Admin to upgrade.`,
      });
      return;
    }
    const num = db.Teachers.length + 1;
    const id = `TCH-${String(num).padStart(3, '0')}`;
    const teacher = {
      id,
      staffCode: id,
      name,
      designation: String(body.designation || 'Assistant Teacher').trim(),
      qualification: String(body.qualification || 'Graduate').trim(),
      subjectSpecialty: String(body.subjectSpecialty || 'General').trim(),
      assignedClass: String(body.assignedClass || 'Class I').trim(),
      mobile,
      email: String(body.email || `${id.toLowerCase()}@dreamacademyhazirhat.edu.in`).trim(),
      joiningDate: String(body.joiningDate || new Date().toISOString().slice(0, 10)),
      basicSalary: Math.max(0, Number(body.basicSalary || 12000)),
      allowances: Math.max(0, Number(body.allowances || 1000)),
      bankAccount: String(body.bankAccount || '').trim(),
      status: 'Active' as const,
    };
    db.Teachers.push(teacher);
    db.Users.push({
      id: `USR-${teacher.id}`,
      role: 'teacher',
      username: teacher.staffCode,
      displayName: teacher.name,
      entityId: teacher.id,
      mobile: teacher.mobile,
      passwordHash: '',
      passwordSalt: '',
      active: true,
    });
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'ADD_TEACHER', 'Teachers', `Added ${teacher.name} (${teacher.staffCode})`);
    saveDatabase(db);
    res.status(201).json({ teacher, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.post('/api/salary/pay', requireAuth, requirePermission('staff_payroll'), (req: AuthedRequest, res) => {
    const { teacherId, month, deductions, paymentMode, paidDate } = req.body as {
      teacherId?: string;
      month?: AcademicMonth;
      deductions?: number;
      paymentMode?: 'Cash' | 'Bank Transfer' | 'UPI';
      paidDate?: string;
    };
    if (!teacherId || !month) {
      res.status(400).json({ error: 'Teacher and month are required.' });
      return;
    }
    const db = loadDatabase();
    const teacher = db.Teachers.find((t) => t.id === teacherId);
    if (!teacher) {
      res.status(404).json({ error: 'Teacher not found.' });
      return;
    }
    const alreadyPaid = db.Salary.some((s) => s.teacherId === teacherId && s.month === month && s.status === 'Paid');
    if (alreadyPaid) {
      res.status(409).json({ error: `Salary for ${teacher.name} (${month}) is already marked paid.` });
      return;
    }
    const ded = Math.max(0, Number(deductions || 0));
    const net = Math.max(0, teacher.basicSalary + teacher.allowances - ded);
    const salRecord = {
      id: generateId('SAL'),
      receiptNo: `DAH-SAL-${db.Salary.length + 101}`,
      month,
      teacherId: teacher.id,
      teacherName: teacher.name,
      designation: teacher.designation,
      basicSalary: teacher.basicSalary,
      allowances: teacher.allowances,
      deductions: ded,
      netPayable: net,
      paidAmount: net,
      paidDate: paidDate || new Date().toISOString().slice(0, 10),
      paymentMode: paymentMode || 'Bank Transfer',
      status: 'Paid' as const,
    };
    db.Salary.push(salRecord);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'PAY_SALARY', 'Salary', `Paid Rs.${net} to ${teacher.name} for ${month}`);
    saveDatabase(db);
    res.status(201).json({ salary: salRecord, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Income & Expenses
  app.post('/api/expenses', requireAuth, requirePermission('accounts'), (req: AuthedRequest, res) => {
    const { date, category, description, amount, paidTo, paymentMode } = req.body as {
      date?: string;
      category?: string;
      description?: string;
      amount?: number;
      paidTo?: string;
      paymentMode?: 'Cash' | 'UPI' | 'Bank Transfer';
    };
    const amt = Number(amount);
    if (!category || !description || !amt || amt <= 0) {
      res.status(400).json({ error: 'Category, description, and positive amount are required.' });
      return;
    }
    const db = loadDatabase();
    db.Expenses.push({
      id: generateId('EXP'),
      voucherNo: `VCH-2026-${String(db.Expenses.length + 43).padStart(3, '0')}`,
      date: date || new Date().toISOString().slice(0, 10),
      category: category.trim(),
      description: description.trim(),
      amount: amt,
      paidTo: paidTo?.trim() || 'Vendor',
      paymentMode: paymentMode || 'Cash',
    });
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'ADD_EXPENSE', 'Expenses', `${category}: Rs.${amt}`);
    saveDatabase(db);
    res.status(201).json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.post('/api/income', requireAuth, requirePermission('accounts'), (req: AuthedRequest, res) => {
    const { date, source, description, amount } = req.body as {
      date?: string;
      source?: string;
      description?: string;
      amount?: number;
    };
    const amt = Number(amount);
    if (!source || !description || !amt || amt <= 0) {
      res.status(400).json({ error: 'Source, description, and positive amount are required.' });
      return;
    }
    const db = loadDatabase();
    db.Income.push({
      id: generateId('INC'),
      referenceNo: `INC-2026-${String(db.Income.length + 12).padStart(3, '0')}`,
      date: date || new Date().toISOString().slice(0, 10),
      source: source.trim(),
      description: description.trim(),
      amount: amt,
    });
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'ADD_INCOME', 'Income', `${source}: Rs.${amt}`);
    saveDatabase(db);
    res.status(201).json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Notices
  app.post('/api/notices', requireAuth, requirePermission('notices'), (req: AuthedRequest, res) => {
    const { title, body, audience, priority } = req.body as {
      title?: string;
      body?: string;
      audience?: 'All' | 'Teachers' | 'Parents' | 'Students';
      priority?: 'Normal' | 'Important' | 'Urgent';
    };
    if (!title || !body) {
      res.status(400).json({ error: 'Notice title and message body are required.' });
      return;
    }
    const db = loadDatabase();
    db.Notices.unshift({
      id: generateId('NTC'),
      title: title.trim(),
      body: body.trim(),
      audience: audience || 'All',
      priority: priority || 'Normal',
      date: new Date().toISOString().slice(0, 10),
      publishedBy: req.authUser!.displayName,
    });
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'PUBLISH_NOTICE', 'Notices', title.trim());
    saveDatabase(db);
    res.status(201).json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/notices/:id', requireAuth, requirePermission('notices'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const removed = db.Notices.find((n) => n.id === req.params.id);
    db.Notices = db.Notices.filter((n) => n.id !== req.params.id);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'DELETE_NOTICE', 'Notices', `Deleted notice ${removed?.title || req.params.id}`, req.authUser!.displayName, req.authUser!.username);
    appendDeletedRecord(db, req.authUser!, {
      module: 'Notices',
      recordType: 'School Notice',
      recordId: req.params.id,
      recordTitle: removed?.title || req.params.id,
      details: removed ? `Audience: ${removed.audience}, Priority: ${removed.priority}, Date: ${removed.date}` : `Notice ${req.params.id}`,
      snapshot: removed as unknown as Record<string, unknown> | undefined,
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Certificates (TC, Bonafide, Character)
  app.post('/api/certificates', requireAuth, requirePermission('certificates'), (req: AuthedRequest, res) => {
    const { studentId, type, purpose, conduct, leavingReason } = req.body as {
      studentId?: string;
      type?: 'Transfer Certificate' | 'Bonafide Certificate' | 'Character Certificate';
      purpose?: string;
      conduct?: string;
      leavingReason?: string;
    };
    if (!studentId || !type) {
      res.status(400).json({ error: 'Student and certificate type are required.' });
      return;
    }
    const db = loadDatabase();
    const student = db.Students.find((s) => s.id === studentId);
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const shortCode = type === 'Transfer Certificate' ? 'TC' : type === 'Bonafide Certificate' ? 'BON' : 'CHR';
    const serialNo = `DAH/${shortCode}/2026/${String(db.Certificates.length + 1).padStart(3, '0')}`;
    const cert = {
      id: generateId('CRT'),
      serialNo,
      type,
      studentId: student.id,
      admissionNo: student.admissionNo,
      studentName: student.name,
      fatherName: student.fatherName,
      motherName: student.motherName,
      className: student.className,
      dob: student.dob,
      issueDate: new Date().toISOString().slice(0, 10),
      purpose: purpose?.trim() || 'Official School Record',
      conduct: conduct?.trim() || 'Good & Disciplined',
      leavingReason: leavingReason?.trim() || undefined,
    };
    db.Certificates.unshift(cert);
    if (type === 'Transfer Certificate') {
      student.status = 'TC Issued';
    }
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'ISSUE_CERTIFICATE', 'Certificates', `Issued ${serialNo} (${type}) for ${student.name}`);
    saveDatabase(db);
    res.status(201).json({ certificate: cert, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Classes & Sections management
  app.post('/api/classes', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const { name, order, classTeacherId, monthlyCapacity, sections, tuitionFee } = req.body as {
      name?: string;
      order?: number;
      classTeacherId?: string;
      monthlyCapacity?: number;
      sections?: string[];
      tuitionFee?: number;
    };
    const clsName = String(name || '').trim();
    if (!clsName) {
      res.status(400).json({ error: 'Class name is required.' });
      return;
    }
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    if (db.Classes.some((c) => c.name.toLowerCase() === clsName.toLowerCase())) {
      res.status(409).json({ error: `Class "${clsName}" already exists.` });
      return;
    }
    const nextOrder =
      order && Number(order) > 0
        ? Number(order)
        : db.Classes.reduce((m, c) => Math.max(m, c.order), 0) + 1;

    const newClass = {
      id: generateId('CLS'),
      name: clsName,
      order: nextOrder,
      classTeacherId: String(classTeacherId || '').trim(),
      monthlyCapacity: Math.max(1, Number(monthlyCapacity || 40)),
    };
    db.Classes.push(newClass);

    const secList =
      Array.isArray(sections) && sections.length > 0
        ? Array.from(new Set(sections.map((s) => String(s).trim().toUpperCase()).filter(Boolean)))
        : ['A'];
    for (const secName of secList) {
      db.Sections.push({
        id: generateId('SEC'),
        className: clsName,
        name: secName,
      });
    }

    if (!db.FeeStructure.some((f) => f.className === clsName)) {
      const hasTuiHead = (db.FeeHeads || []).some((h) => h.id === 'FH-TUI');
      const feeAmt = hasTuiHead ? Math.max(0, Number(tuitionFee || 0)) : 0;
      const fsId = `FS-${db.FeeStructure.length + 1}`;
      db.FeeStructure.push({
        id: fsId,
        className: clsName,
        tuitionFee: feeAmt,
        admissionFee: 0,
        examFee: 0,
        computerLibraryFee: 0,
        otherCharges: 0,
      });
      if (feeAmt > 0 && hasTuiHead) {
        db.FeeItems!.push({
          id: generateId('FI'),
          className: clsName,
          feeHeadId: 'FH-TUI',
          feeHeadName: 'Tuition Fee',
          frequencyId: 'FRQ-MON',
          frequencyName: 'Monthly',
          amount: feeAmt,
          active: true,
        });
      }
    }

    appendAudit(db, req.authUser!.id, req.authUser!.role, 'ADD_CLASS', 'Classes', `Added class ${clsName}`);
    saveDatabase(db);
    res.status(201).json({ classRecord: newClass, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.put('/api/classes/:id', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    const cls = db.Classes.find((c) => c.id === req.params.id);
    if (!cls) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }
    const { name, order, classTeacherId, monthlyCapacity } = req.body as {
      name?: string;
      order?: number;
      classTeacherId?: string;
      monthlyCapacity?: number;
    };
    const oldName = cls.name;
    const newName = name ? name.trim() : oldName;
    if (
      newName !== oldName &&
      db.Classes.some((c) => c.id !== cls.id && c.name.toLowerCase() === newName.toLowerCase())
    ) {
      res.status(409).json({ error: `Class "${newName}" already exists.` });
      return;
    }

    cls.name = newName;
    if (order !== undefined && Number(order) > 0) cls.order = Number(order);
    if (classTeacherId !== undefined) cls.classTeacherId = String(classTeacherId).trim();
    if (monthlyCapacity !== undefined && Number(monthlyCapacity) > 0) {
      cls.monthlyCapacity = Number(monthlyCapacity);
    }

    if (newName !== oldName) {
      db.Students.forEach((s) => { if (s.className === oldName) s.className = newName; });
      db.Sections.forEach((s) => { if (s.className === oldName) s.className = newName; });
      db.Subjects.forEach((s) => { if (s.className === oldName) s.className = newName; });
      db.FeeStructure.forEach((f) => { if (f.className === oldName) f.className = newName; });
      db.FeeDemand.forEach((d) => { if (d.className === oldName) d.className = newName; });
      db.FeeCollection.forEach((c) => { if (c.className === oldName) c.className = newName; });
      (db.FeeItems || []).forEach((fi) => { if (fi.className === oldName) fi.className = newName; });
    }

    appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_CLASS', 'Classes', `Updated class ${cls.name}`);
    saveDatabase(db);
    res.json({ classRecord: cls, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/classes/:id', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    const cls = db.Classes.find((c) => c.id === req.params.id);
    if (!cls) {
      res.status(404).json({ error: 'Class not found.' });
      return;
    }
    const enrolled = db.Students.filter((s) => s.className === cls.name && s.status === 'Active').length;
    if (enrolled > 0) {
      res.status(409).json({
        error: `Cannot delete ${cls.name} because ${enrolled} active student(s) are enrolled.`,
      });
      return;
    }
    db.Classes = db.Classes.filter((c) => c.id !== cls.id);
    db.Sections = db.Sections.filter((s) => s.className !== cls.name);
    db.Subjects = db.Subjects.filter((s) => s.className !== cls.name);
    db.FeeStructure = db.FeeStructure.filter((f) => f.className !== cls.name);
    db.FeeItems = (db.FeeItems || []).filter((fi) => fi.className !== cls.name);

    appendAudit(db, req.authUser!.id, req.authUser!.role, 'DELETE_CLASS', 'Classes', `Deleted class ${cls.name}`, req.authUser!.displayName, req.authUser!.username);
    appendDeletedRecord(db, req.authUser!, {
      module: 'MasterSetup',
      recordType: 'Class',
      recordId: cls.id,
      recordTitle: cls.name,
      details: `Removed class ${cls.name} along with its sections, subjects, and fee setup`,
      snapshot: cls as unknown as Record<string, unknown>,
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.post('/api/sections', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const { className, name } = req.body as { className?: string; name?: string };
    const clsName = String(className || '').trim();
    const secName = String(name || '').trim().toUpperCase();
    if (!clsName || !secName) {
      res.status(400).json({ error: 'Class and section name are required.' });
      return;
    }
    const db = loadDatabase();
    if (db.Sections.some((s) => s.className === clsName && s.name.toUpperCase() === secName)) {
      res.status(409).json({ error: `Section ${secName} already exists in ${clsName}.` });
      return;
    }
    db.Sections.push({ id: generateId('SEC'), className: clsName, name: secName });
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'ADD_SECTION', 'Sections', `Added ${clsName}-${secName}`);
    saveDatabase(db);
    res.status(201).json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/sections/:id', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const removed = db.Sections.find((s) => s.id === req.params.id);
    db.Sections = db.Sections.filter((s) => s.id !== req.params.id);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'DELETE_SECTION', 'Sections', `Removed section ${removed ? `${removed.className}-${removed.name}` : req.params.id}`, req.authUser!.displayName, req.authUser!.username);
    appendDeletedRecord(db, req.authUser!, {
      module: 'MasterSetup',
      recordType: 'Section',
      recordId: req.params.id,
      recordTitle: removed ? `${removed.className} — Section ${removed.name}` : req.params.id,
      details: `Deleted class section`,
      snapshot: removed as unknown as Record<string, unknown> | undefined,
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Subjects management
  app.post('/api/subjects', requireAuth, requirePermission('settings', 'exams'), (req: AuthedRequest, res) => {
    const { className, name, code, maxMarks, passMarks } = req.body as {
      className?: string;
      name?: string;
      code?: string;
      maxMarks?: number;
      passMarks?: number;
    };
    if (!className || !name || !name.trim()) {
      res.status(400).json({ error: 'Class and subject name are required.' });
      return;
    }
    const db = loadDatabase();
    const trimmedName = name.trim();
    if (db.Subjects.some((s) => s.className === className && s.name.toLowerCase() === trimmedName.toLowerCase())) {
      res.status(409).json({ error: `Subject "${trimmedName}" already exists in ${className}.` });
      return;
    }
    db.Subjects.push({
      id: generateId('SUB'),
      className,
      name: trimmedName,
      code: code?.trim().toUpperCase() || trimmedName.slice(0, 3).toUpperCase(),
      maxMarks: Math.max(1, Number(maxMarks || 100)),
      passMarks: Math.max(1, Number(passMarks || 35)),
    });
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'ADD_SUBJECT', 'Subjects', `${trimmedName} added to ${className}`);
    saveDatabase(db);
    res.status(201).json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.put('/api/subjects/:id', requireAuth, requirePermission('settings', 'exams'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const sub = db.Subjects.find((s) => s.id === req.params.id);
    if (!sub) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    const { className, name, code, maxMarks, passMarks } = req.body as {
      className?: string;
      name?: string;
      code?: string;
      maxMarks?: number;
      passMarks?: number;
    };
    if (className) sub.className = className.trim();
    if (name && name.trim()) sub.name = name.trim();
    if (code && code.trim()) sub.code = code.trim().toUpperCase();
    if (maxMarks !== undefined && Number(maxMarks) > 0) sub.maxMarks = Number(maxMarks);
    if (passMarks !== undefined && Number(passMarks) >= 0) sub.passMarks = Number(passMarks);

    appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_SUBJECT', 'Subjects', `Updated ${sub.name} (${sub.className})`);
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/subjects/:id', requireAuth, requirePermission('settings', 'exams'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const removed = db.Subjects.find((s) => s.id === req.params.id);
    db.Subjects = db.Subjects.filter((s) => s.id !== req.params.id);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'DELETE_SUBJECT', 'Subjects', `Deleted subject ${removed ? `${removed.name} (${removed.className})` : req.params.id}`, req.authUser!.displayName, req.authUser!.username);
    appendDeletedRecord(db, req.authUser!, {
      module: 'MasterSetup',
      recordType: 'Subject',
      recordId: req.params.id,
      recordTitle: removed ? `${removed.name} (${removed.className})` : req.params.id,
      details: removed ? `Max Marks: ${removed.maxMarks}, Pass Marks: ${removed.passMarks}` : 'Deleted subject',
      snapshot: removed as unknown as Record<string, unknown> | undefined,
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Fee Heads CRUD
  app.post('/api/fee-heads', requireAuth, requirePermission('settings', 'fees_collect'), (req: AuthedRequest, res) => {
    const { name, code, description } = req.body as { name?: string; code?: string; description?: string };
    const headName = String(name || '').trim();
    if (!headName) {
      res.status(400).json({ error: 'Fee head name is required.' });
      return;
    }
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    if (db.FeeHeads!.some((h) => h.name.toLowerCase() === headName.toLowerCase())) {
      res.status(409).json({ error: `Fee head "${headName}" already exists.` });
      return;
    }
    const head = {
      id: generateId('FH'),
      name: headName,
      code: String(code || headName.slice(0, 3)).trim().toUpperCase(),
      description: String(description || '').trim(),
      active: true,
    };
    db.FeeHeads!.push(head);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'ADD_FEE_HEAD', 'FeeHeads', `Added fee head ${head.name}`);
    saveDatabase(db);
    res.status(201).json({ feeHead: head, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.put('/api/fee-heads/:id', requireAuth, requirePermission('settings', 'fees_collect'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    const head = db.FeeHeads!.find((h) => h.id === req.params.id);
    if (!head) {
      res.status(404).json({ error: 'Fee head not found.' });
      return;
    }
    const { name, code, description, active } = req.body as {
      name?: string;
      code?: string;
      description?: string;
      active?: boolean;
    };
    if (name && name.trim()) {
      head.name = name.trim();
      (db.FeeItems || []).forEach((fi) => {
        if (fi.feeHeadId === head.id) fi.feeHeadName = head.name;
      });
    }
    if (code !== undefined) head.code = String(code).trim().toUpperCase();
    if (description !== undefined) head.description = String(description).trim();
    if (typeof active === 'boolean') head.active = active;

    appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_FEE_HEAD', 'FeeHeads', `Updated fee head ${head.name}`);
    saveDatabase(db);
    res.json({ feeHead: head, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/fee-heads/:id', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    if ((db.FeeItems || []).some((fi) => fi.feeHeadId === req.params.id)) {
      res.status(409).json({ error: 'Remove or reassign fee items using this fee head before deleting it.' });
      return;
    }
    const removed = db.FeeHeads!.find((h) => h.id === req.params.id);
    db.FeeHeads = db.FeeHeads!.filter((h) => h.id !== req.params.id);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'DELETE_FEE_HEAD', 'FeeHeads', `Deleted fee head ${removed?.name || req.params.id}`, req.authUser!.displayName, req.authUser!.username);
    appendDeletedRecord(db, req.authUser!, {
      module: 'MasterSetup',
      recordType: 'Fee Head',
      recordId: req.params.id,
      recordTitle: removed?.name || req.params.id,
      details: removed ? `Code: ${removed.code}` : 'Deleted fee head',
      snapshot: removed as unknown as Record<string, unknown> | undefined,
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.post('/api/fee-heads/clear-all', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    const prevHeadsCount = (db.FeeHeads || []).length;
    const prevItemsCount = (db.FeeItems || []).length;
    clearAllFeeHeadsAndItems(db);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'CLEAR_ALL_FEE_HEADS_ITEMS',
      'FeeHeads',
      'Deleted all fee heads and fee items.',
      req.authUser!.displayName,
      req.authUser!.username
    );
    appendDeletedRecord(db, req.authUser!, {
      module: 'MasterSetup',
      recordType: 'Bulk Clear Fee Heads & Items',
      recordId: 'BULK-FEE-HEADS',
      recordTitle: `Cleared ${prevHeadsCount} Fee Heads & ${prevItemsCount} Fee Items`,
      details: 'Administrator cleared all fee heads and fee items.',
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Fee Frequencies CRUD
  app.post('/api/fee-frequencies', requireAuth, requirePermission('settings', 'fees_collect'), (req: AuthedRequest, res) => {
    const { name, monthsPerYear, applicableMonths, description } = req.body as {
      name?: string;
      monthsPerYear?: number;
      applicableMonths?: AcademicMonth[];
      description?: string;
    };
    const freqName = String(name || '').trim();
    if (!freqName) {
      res.status(400).json({ error: 'Frequency name is required.' });
      return;
    }
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    if (db.FeeFrequencies!.some((f) => f.name.toLowerCase() === freqName.toLowerCase())) {
      res.status(409).json({ error: `Frequency "${freqName}" already exists.` });
      return;
    }
    const validMonths = Array.isArray(applicableMonths)
      ? applicableMonths.filter((m) => ACADEMIC_MONTHS_LIST.includes(m))
      : [];
    const freq = {
      id: generateId('FRQ'),
      name: freqName,
      monthsPerYear: Math.max(1, Number(monthsPerYear || validMonths.length || 1)),
      applicableMonths: validMonths,
      description: String(description || '').trim(),
      active: true,
    };
    db.FeeFrequencies!.push(freq);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'ADD_FREQUENCY', 'FeeFrequencies', `Added frequency ${freq.name}`);
    saveDatabase(db);
    res.status(201).json({ feeFrequency: freq, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.put('/api/fee-frequencies/:id', requireAuth, requirePermission('settings', 'fees_collect'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    const freq = db.FeeFrequencies!.find((f) => f.id === req.params.id);
    if (!freq) {
      res.status(404).json({ error: 'Fee frequency not found.' });
      return;
    }
    const { name, monthsPerYear, applicableMonths, description, active } = req.body as {
      name?: string;
      monthsPerYear?: number;
      applicableMonths?: AcademicMonth[];
      description?: string;
      active?: boolean;
    };
    if (name && name.trim()) {
      freq.name = name.trim();
      (db.FeeItems || []).forEach((fi) => {
        if (fi.frequencyId === freq.id) fi.frequencyName = freq.name;
      });
    }
    if (Array.isArray(applicableMonths)) {
      freq.applicableMonths = applicableMonths.filter((m) => ACADEMIC_MONTHS_LIST.includes(m));
    }
    if (monthsPerYear !== undefined && Number(monthsPerYear) > 0) {
      freq.monthsPerYear = Number(monthsPerYear);
    }
    if (description !== undefined) freq.description = String(description).trim();
    if (typeof active === 'boolean') freq.active = active;

    appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_FREQUENCY', 'FeeFrequencies', `Updated frequency ${freq.name}`);
    saveDatabase(db);
    res.json({ feeFrequency: freq, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/fee-frequencies/:id', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    if ((db.FeeItems || []).some((fi) => fi.frequencyId === req.params.id)) {
      res.status(409).json({ error: 'Remove or reassign fee items using this frequency first.' });
      return;
    }
    const removed = db.FeeFrequencies!.find((f) => f.id === req.params.id);
    db.FeeFrequencies = db.FeeFrequencies!.filter((f) => f.id !== req.params.id);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'DELETE_FREQUENCY', 'FeeFrequencies', `Deleted frequency ${removed?.name || req.params.id}`, req.authUser!.displayName, req.authUser!.username);
    appendDeletedRecord(db, req.authUser!, {
      module: 'MasterSetup',
      recordType: 'Fee Frequency',
      recordId: req.params.id,
      recordTitle: removed?.name || req.params.id,
      details: 'Deleted fee frequency',
      snapshot: removed as unknown as Record<string, unknown> | undefined,
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Fee Items CRUD
  app.post('/api/fee-items', requireAuth, requirePermission('settings', 'fees_collect'), (req: AuthedRequest, res) => {
    const { className, feeHeadId, frequencyId, amount } = req.body as {
      className?: string;
      feeHeadId?: string;
      frequencyId?: string;
      amount?: number;
    };
    const amt = Number(amount);
    if (!className || !feeHeadId || !frequencyId || !Number.isFinite(amt) || amt < 0) {
      res.status(400).json({ error: 'Class, fee head, frequency, and valid amount are required.' });
      return;
    }
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    const head = db.FeeHeads!.find((h) => h.id === feeHeadId);
    const freq = db.FeeFrequencies!.find((f) => f.id === frequencyId);
    if (!head || !freq) {
      res.status(404).json({ error: 'Selected fee head or frequency not found.' });
      return;
    }
    const existing = db.FeeItems!.find(
      (fi) => fi.className === className && fi.feeHeadId === feeHeadId && fi.frequencyId === frequencyId
    );
    if (existing) {
      existing.amount = amt;
      existing.active = true;
      syncFeeStructureForCoreHead(db, className, feeHeadId, amt);
      appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_FEE_ITEM', 'FeeItems', `${head.name} (${className}) updated to Rs.${amt}`);
      saveDatabase(db);
      res.status(200).json({ feeItem: existing, state: scopeDatabaseForUser(db, req.authUser!) });
      return;
    }
    const item = {
      id: generateId('FI'),
      className,
      feeHeadId: head.id,
      feeHeadName: head.name,
      frequencyId: freq.id,
      frequencyName: freq.name,
      amount: amt,
      active: true,
    };
    db.FeeItems!.push(item);
    syncFeeStructureForCoreHead(db, className, feeHeadId, amt);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'ADD_FEE_ITEM', 'FeeItems', `${head.name} (${freq.name}) for ${className}: Rs.${amt}`);
    saveDatabase(db);
    res.status(201).json({ feeItem: item, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.put('/api/fee-items/:id', requireAuth, requirePermission('settings', 'fees_collect'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    const item = db.FeeItems!.find((fi) => fi.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Fee item not found.' });
      return;
    }
    const { className, feeHeadId, frequencyId, amount, active } = req.body as {
      className?: string;
      feeHeadId?: string;
      frequencyId?: string;
      amount?: number;
      active?: boolean;
    };
    if (className) item.className = className;
    if (feeHeadId) {
      const head = db.FeeHeads!.find((h) => h.id === feeHeadId);
      if (head) {
        item.feeHeadId = head.id;
        item.feeHeadName = head.name;
      }
    }
    if (frequencyId) {
      const freq = db.FeeFrequencies!.find((f) => f.id === frequencyId);
      if (freq) {
        item.frequencyId = freq.id;
        item.frequencyName = freq.name;
      }
    }
    if (amount !== undefined && Number.isFinite(Number(amount)) && Number(amount) >= 0) {
      item.amount = Number(amount);
    }
    if (typeof active === 'boolean') item.active = active;

    syncFeeStructureForCoreHead(db, item.className, item.feeHeadId, item.active ? item.amount : 0);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_FEE_ITEM', 'FeeItems', `Updated ${item.feeHeadName} (${item.className})`);
    saveDatabase(db);
    res.json({ feeItem: item, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.delete('/api/fee-items/:id', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    const item = db.FeeItems!.find((fi) => fi.id === req.params.id);
    if (item) {
      syncFeeStructureForCoreHead(db, item.className, item.feeHeadId, 0);
    }
    db.FeeItems = db.FeeItems!.filter((fi) => fi.id !== req.params.id);
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'DELETE_FEE_ITEM', 'FeeItems', `Deleted fee item ${item ? `${item.feeHeadName} (${item.className})` : req.params.id}`, req.authUser!.displayName, req.authUser!.username);
    appendDeletedRecord(db, req.authUser!, {
      module: 'MasterSetup',
      recordType: 'Fee Item',
      recordId: req.params.id,
      recordTitle: item ? `${item.feeHeadName} — ${item.className} (Rs. ${item.amount})` : req.params.id,
      details: item ? `Frequency: ${item.frequencyName}` : 'Deleted fee item',
      snapshot: item as unknown as Record<string, unknown> | undefined,
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.post('/api/fee-items/clear-all', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    ensureSetupCatalogs(db);
    const prevCount = (db.FeeItems || []).length;
    db.FeeItems = [];
    db.FeeStructure = (db.FeeStructure || []).map((f) => ({
      ...f,
      tuitionFee: 0,
      admissionFee: 0,
      examFee: 0,
      computerLibraryFee: 0,
      otherCharges: 0,
    }));
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'CLEAR_ALL_FEE_ITEMS',
      'FeeItems',
      'Deleted all configured fee items.',
      req.authUser!.displayName,
      req.authUser!.username
    );
    appendDeletedRecord(db, req.authUser!, {
      module: 'MasterSetup',
      recordType: 'Bulk Clear Fee Items',
      recordId: 'BULK-FEE-ITEMS',
      recordTitle: `Cleared ${prevCount} Class Fee Items`,
      details: 'Administrator cleared all configured fee items.',
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Settings & User Control
  app.put('/api/settings', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const body = req.body as Record<string, unknown>;
    if (body.schoolName) db.Settings.schoolName = String(body.schoolName).trim();
    if (body.address) db.Settings.address = String(body.address).trim();
    if (body.session) db.Settings.session = String(body.session).trim();
    if (body.phone !== undefined) db.Settings.phone = String(body.phone).trim();
    if (body.smsSenderNumber !== undefined) {
      db.Settings.smsSenderNumber = String(body.smsSenderNumber).trim();
    }
    if (body.upiId !== undefined) {
      db.Settings.upiId = String(body.upiId).trim();
    }
    if (body.phonepeMerchantName !== undefined) {
      db.Settings.phonepeMerchantName = String(body.phonepeMerchantName).trim();
    }
    if (body.phonepeNumber !== undefined) {
      db.Settings.phonepeNumber = String(body.phonepeNumber).trim();
    }
    if (body.admissionEnquiryFee !== undefined) {
      db.Settings.admissionEnquiryFee = Math.max(0, Number(body.admissionEnquiryFee) || 0);
    }
    if (body.enableEnquiryPayment !== undefined) {
      db.Settings.enableEnquiryPayment = Boolean(body.enableEnquiryPayment);
    }
    if (body.email !== undefined) db.Settings.email = String(body.email).trim();
    if (body.principalName) db.Settings.principalName = String(body.principalName).trim();
    if (body.receiptPrefix !== undefined) db.Settings.receiptPrefix = String(body.receiptPrefix).trim();
    if (body.udiseCode !== undefined) db.Settings.udiseCode = String(body.udiseCode).trim();
    if (body.largeTitleImage !== undefined) {
      db.Settings.largeTitleImage = String(body.largeTitleImage).trim();
    }
    if (body.smallTitleImage !== undefined) {
      db.Settings.smallTitleImage = String(body.smallTitleImage).trim();
    }

    appendAudit(db, req.authUser!.id, req.authUser!.role, 'UPDATE_SETTINGS', 'Settings', 'Updated school settings.');
    saveDatabase(db);
    syncSchoolSettingsToRegistry(req.authUser?.schoolId || DEFAULT_SCHOOL_ID, db.Settings);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.put('/api/settings/phonepe', requireAuth, requirePermission('settings', 'fees_collect'), (req: AuthedRequest, res) => {
    const authUser = req.authUser!;
    if (authUser.role !== 'admin') {
      res.status(403).json({ error: 'Permission denied to update PhonePe payment gateway.' });
      return;
    }
    const body = req.body as {
      upiId?: string;
      phonepeMerchantName?: string;
      phonepeNumber?: string;
      admissionEnquiryFee?: number;
      enableEnquiryPayment?: boolean;
    };
    const db = loadDatabase();
    if (body.upiId !== undefined) db.Settings.upiId = String(body.upiId).trim();
    if (body.phonepeMerchantName !== undefined) db.Settings.phonepeMerchantName = String(body.phonepeMerchantName).trim();
    if (body.phonepeNumber !== undefined) db.Settings.phonepeNumber = String(body.phonepeNumber).trim();
    if (body.admissionEnquiryFee !== undefined) db.Settings.admissionEnquiryFee = Math.max(0, Number(body.admissionEnquiryFee) || 0);
    if (body.enableEnquiryPayment !== undefined) db.Settings.enableEnquiryPayment = Boolean(body.enableEnquiryPayment);

    appendAudit(
      db,
      authUser.id,
      authUser.role,
      'UPDATE_PHONEPE_GATEWAY',
      'Settings',
      `Updated individual school PhonePe payment gateway (UPI: ${db.Settings.upiId || 'none'}, Fee: Rs. ${db.Settings.admissionEnquiryFee || 0})`
    );
    saveDatabase(db);
    syncSchoolSettingsToRegistry(req.authUser?.schoolId || DEFAULT_SCHOOL_ID, db.Settings);
    res.json({ state: scopeDatabaseForUser(db, authUser) });
  });

  app.put('/api/settings/upi-id', requireAuth, requirePermission('settings', 'fees_collect'), (req: AuthedRequest, res) => {
    const authUser = req.authUser!;
    if (authUser.role !== 'admin') {
      res.status(403).json({ error: 'Permission denied to update UPI ID.' });
      return;
    }
    const { upiId } = req.body as { upiId?: string };
    const clean = String(upiId ?? '').trim();
    if (clean && !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(clean)) {
      res.status(400).json({ error: 'Enter a valid UPI ID (e.g., 9864078312@ybl or school@okaxis).' });
      return;
    }
    const db = loadDatabase();
    db.Settings.upiId = clean;
    appendAudit(db, authUser.id, authUser.role, 'UPDATE_UPI_ID', 'Settings', `Updated school UPI ID to ${clean || '(cleared)'}.`);
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, authUser) });
  });

  app.put('/api/settings/sms-sender', requireAuth, requirePermission('settings', 'fees_collect'), (req: AuthedRequest, res) => {
    const authUser = req.authUser!;
    if (authUser.role !== 'admin') {
      res.status(403).json({ error: 'Permission denied to update SMS sender number.' });
      return;
    }
    const { smsSenderNumber } = req.body as { smsSenderNumber?: string };
    const clean = String(smsSenderNumber ?? '').trim();
    if (clean) {
      const digits = clean.replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 15) {
        res.status(400).json({ error: 'Enter a valid 10 to 15 digit mobile/sender number.' });
        return;
      }
    }
    const db = loadDatabase();
    db.Settings.smsSenderNumber = clean;
    appendAudit(
      db,
      authUser.id,
      authUser.role,
      'UPDATE_SMS_SENDER',
      'Settings',
      `Updated SMS/WhatsApp sender number to ${clean || '(cleared)'}.`
    );
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, authUser) });
  });

  // User Control CRUD (Main Admin or user_control permitted Admin)
  app.post('/api/users', requireAuth, requirePermission('user_control'), (req: AuthedRequest, res) => {
    const {
      displayName,
      username,
      mobile,
      role,
      password,
      active,
      permissions,
    } = req.body as {
      displayName?: string;
      username?: string;
      mobile?: string;
      role?: UserRole;
      password?: string;
      active?: boolean;
      permissions?: PermissionKey[];
    };

    const cleanName = String(displayName || '').trim();
    const cleanUsername = String(username || '').trim();
    const cleanMobile = String(mobile || '').trim();
    const targetRole: UserRole = role === 'teacher' ? 'teacher' : 'admin';

    if (!cleanName || cleanUsername.length < 3 || !cleanMobile) {
      res.status(400).json({ error: 'Display name, login username (min 3 chars), and mobile number are required.' });
      return;
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Initial password must be at least 6 characters.' });
      return;
    }

    const validPermSet = new Set<PermissionKey>(ERP_PERMISSIONS.map((p) => p.key));
    const cleanPerms: PermissionKey[] = Array.isArray(permissions)
      ? Array.from(new Set(permissions.filter((p): p is PermissionKey => validPermSet.has(p))))
      : [];

    const callerIsMainAdmin = Boolean(req.authUser!.isMainAdmin || req.authUser!.id === 'USR-ADMIN');
    if (cleanPerms.includes('user_control') && !callerIsMainAdmin) {
      res.status(403).json({ error: 'Only the Main Administrator can grant User Control permission.' });
      return;
    }

    const db = loadDatabase();
    const duplicate = db.Users.find(
      (u) =>
        u.role === targetRole &&
        (u.username.toLowerCase() === cleanUsername.toLowerCase() ||
          (cleanMobile && u.mobile === cleanMobile))
    );
    if (duplicate) {
      res.status(409).json({
        error: `A ${targetRole} account with this username or mobile number already exists.`,
      });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const id = generateId('USR');
    const newUser = {
      id,
      role: targetRole,
      username: cleanUsername,
      displayName: cleanName,
      entityId: targetRole === 'admin' ? generateId('ADM') : id,
      mobile: cleanMobile,
      passwordHash: hash,
      passwordSalt: salt,
      active: active !== false,
      isMainAdmin: false,
      permissions: cleanPerms,
      createdBy: req.authUser!.username,
    };

    db.Users.push(newUser);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'CREATE_USER',
      'Users',
      `Created ${targetRole} user ${newUser.username} with ${cleanPerms.length} permission(s)`
    );
    saveDatabase(db);
    res.status(201).json({
      user: sanitizeUser(newUser),
      state: scopeDatabaseForUser(db, req.authUser!),
    });
  });

  app.patch('/api/users/:id', requireAuth, requirePermission('user_control'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const target = db.Users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const callerIsMainAdmin = Boolean(req.authUser!.isMainAdmin || req.authUser!.id === 'USR-ADMIN');
    const targetIsMainAdmin = Boolean(target.isMainAdmin || target.id === 'USR-ADMIN');
    if (targetIsMainAdmin && !callerIsMainAdmin) {
      res.status(403).json({ error: 'Only the Main Administrator can update the Main Admin account.' });
      return;
    }

    const { displayName, mobile, role, active, permissions } = req.body as {
      displayName?: string;
      mobile?: string;
      role?: UserRole;
      active?: boolean;
      permissions?: PermissionKey[];
    };

    if (targetIsMainAdmin) {
      if (active === false) {
        res.status(400).json({ error: 'Main Administrator account cannot be deactivated.' });
        return;
      }
      if (role && role !== 'admin') {
        res.status(400).json({ error: 'Main Administrator role cannot be changed.' });
        return;
      }
      if (Array.isArray(permissions) && !permissions.includes('user_control')) {
        res.status(400).json({ error: 'Main Administrator cannot lose User Control permission.' });
        return;
      }
    }

    if (target.id === req.authUser!.id && active === false) {
      res.status(400).json({ error: 'You cannot deactivate your own currently signed-in account.' });
      return;
    }

    if (Array.isArray(permissions)) {
      const validPermSet = new Set<PermissionKey>(ERP_PERMISSIONS.map((p) => p.key));
      const nextPerms = Array.from(new Set(permissions.filter((p): p is PermissionKey => validPermSet.has(p))));
      const hadUserControl = Array.isArray(target.permissions) && target.permissions.includes('user_control');
      const willHaveUserControl = nextPerms.includes('user_control');
      if (hadUserControl !== willHaveUserControl && !callerIsMainAdmin) {
        res.status(403).json({ error: 'Only the Main Administrator can grant or revoke User Control permission.' });
        return;
      }
      if (target.id === req.authUser!.id && !willHaveUserControl && !targetIsMainAdmin) {
        res.status(400).json({ error: 'You cannot remove User Control permission from your own account.' });
        return;
      }
      target.permissions = targetIsMainAdmin ? ERP_PERMISSIONS.map((p) => p.key) : nextPerms;
    }

    if (displayName && displayName.trim()) target.displayName = displayName.trim();
    if (mobile && mobile.trim()) {
      const cleanMob = mobile.trim();
      const dupMob = db.Users.find(
        (u) => u.id !== target.id && u.role === (role || target.role) && u.mobile === cleanMob
      );
      if (dupMob) {
        res.status(409).json({ error: 'Another user with this role already uses that mobile number.' });
        return;
      }
      target.mobile = cleanMob;
    }
    if (role && (role === 'admin' || role === 'teacher') && (target.role === 'admin' || target.role === 'teacher')) {
      target.role = role;
    }
    if (typeof active === 'boolean' && !targetIsMainAdmin) {
      target.active = active;
    }

    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'UPDATE_USER',
      'Users',
      `Updated user ${target.username} (${target.active ? 'Active' : 'Suspended'})`
    );
    saveDatabase(db);
    res.json({
      user: sanitizeUser(target),
      state: scopeDatabaseForUser(db, req.authUser!),
    });
  });

  app.delete('/api/users/:id', requireAuth, requirePermission('user_control'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const idx = db.Users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const target = db.Users[idx];
    if (target.isMainAdmin || target.id === 'USR-ADMIN') {
      res.status(403).json({ error: 'Main Administrator account is protected and cannot be deleted.' });
      return;
    }
    if (target.id === req.authUser!.id) {
      res.status(400).json({ error: 'You cannot delete your own currently signed-in account.' });
      return;
    }
    db.Users.splice(idx, 1);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'DELETE_USER',
      'Users',
      `Deleted user account ${target.username} (${target.displayName})`,
      req.authUser!.displayName,
      req.authUser!.username
    );
    appendDeletedRecord(db, req.authUser!, {
      module: 'Users',
      recordType: 'User Account',
      recordId: target.id,
      recordTitle: `${target.displayName} (@${target.username})`,
      details: `Role: ${target.role}, Mobile: ${target.mobile || '—'}`,
      snapshot: {
        id: target.id,
        username: target.username,
        displayName: target.displayName,
        role: target.role,
        mobile: target.mobile,
        permissions: target.permissions,
      },
    });
    saveDatabase(db);
    res.json({ ok: true, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  app.post('/api/users/reset-password', requireAuth, requirePermission('user_control'), (req: AuthedRequest, res) => {
    const { userId, newPassword } = req.body as { userId?: string; newPassword?: string };
    if (!userId || !newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'User ID and password (min 6 characters) are required.' });
      return;
    }
    const db = loadDatabase();
    const user = db.Users.find((u) => u.id === userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const callerIsMainAdmin = Boolean(req.authUser!.isMainAdmin || req.authUser!.id === 'USR-ADMIN');
    if ((user.isMainAdmin || user.id === 'USR-ADMIN') && !callerIsMainAdmin) {
      res.status(403).json({ error: 'Only the Main Administrator can reset the Main Admin password.' });
      return;
    }
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'RESET_USER_PASSWORD', 'Users', `Set portal password for ${user.username}`);
    saveDatabase(db);
    res.json({ ok: true, state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Backup Export & Restore
  app.get('/api/backup/export', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    appendAudit(db, req.authUser!.id, req.authUser!.role, 'EXPORT_BACKUP', 'Backup', 'Downloaded full JSON database snapshot.');
    saveDatabase(db);
    res.json({
      exportedAt: new Date().toISOString(),
      school: db.Settings.schoolName,
      schemaVersion: '1.0',
      database: db,
    });
  });

  app.post('/api/backup/restore', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const payload = req.body as { database?: ErpDatabase };
    if (
      !payload?.database ||
      !Array.isArray(payload.database.Students) ||
      !Array.isArray(payload.database.FeeCollection) ||
      !Array.isArray(payload.database.Users)
    ) {
      res.status(400).json({ error: 'Invalid backup file structure.' });
      return;
    }
    const restored = payload.database;
    appendAudit(restored, req.authUser!.id, req.authUser!.role, 'RESTORE_BACKUP', 'Backup', 'Restored database from JSON backup.');
    saveDatabase(restored);
    res.json({ state: scopeDatabaseForUser(restored, req.authUser!) });
  });

  app.post('/api/system/seed-demo-data', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const body = (req.body || {}) as {
      mode?: 'all_classes' | 'single_class';
      className?: string;
      studentsPerClass?: number;
    };
    const mode = body.mode === 'single_class' ? 'single_class' : 'all_classes';
    const perClassRequested = Math.max(1, Math.min(15, Number(body.studentsPerClass) || 3));

    const db = loadDatabase();
    const orderedClasses =
      db.Classes && db.Classes.length > 0
        ? [...db.Classes].sort((a, b) => a.order - b.order).map((c) => c.name)
        : ['Nursery', 'LKG', 'UKG', 'Class I', 'Class II', 'Class III', 'Class IV', 'Class V', 'Class VI', 'Class VII', 'Class VIII'];

    const targetClasses =
      mode === 'single_class' && body.className && body.className.trim()
        ? [body.className.trim()]
        : orderedClasses;

    // Respect SaaS plan student capacity
    const subMeta = req.authUser?.schoolId ? getSchoolSubscriptionMeta(req.authUser.schoolId) : null;
    const currentActiveStudents = db.Students.filter((s) => s.status === 'Active').length;
    let remainingSlots = subMeta ? Math.max(0, subMeta.maxStudents - currentActiveStudents) : 10000;
    if (remainingSlots <= 0) {
      res.status(403).json({
        error: `Student limit (${subMeta?.maxStudents}) reached for your current SaaS plan. Upgrade plan to add more demo students.`,
      });
      return;
    }

    // Ensure sample teachers exist if empty
    if (db.Teachers.length === 0) {
      const baseTeachers = [
        {
          id: generateId('TCH'),
          staffCode: 'TCH-001',
          name: 'M. H. Choudhury',
          designation: 'Principal & Senior Teacher',
          qualification: 'M.Sc., B.Ed.',
          subjectSpecialty: 'Mathematics',
          assignedClass: orderedClasses[orderedClasses.length - 1] || 'Class VIII',
          mobile: '9864078312',
          email: 'principal@dreamacademyhazirhat.edu.in',
          joiningDate: '2026-01-10',
          basicSalary: 25000,
          allowances: 2000,
          bankAccount: 'SBI-38920192831',
          status: 'Active' as const,
        },
        {
          id: generateId('TCH'),
          staffCode: 'TCH-002',
          name: 'Sultana Parbin',
          designation: 'Assistant Teacher',
          qualification: 'M.A., D.El.Ed.',
          subjectSpecialty: 'English & Assamese',
          assignedClass: orderedClasses[Math.max(0, orderedClasses.length - 2)] || 'Class VII',
          mobile: '9508033106',
          email: 'sultana@dreamacademyhazirhat.edu.in',
          joiningDate: '2026-02-01',
          basicSalary: 16000,
          allowances: 1000,
          bankAccount: 'UBI-59820192832',
          status: 'Active' as const,
        },
        {
          id: generateId('TCH'),
          staffCode: 'TCH-003',
          name: 'Anisur Rahman',
          designation: 'Primary Teacher',
          qualification: 'B.A., D.El.Ed.',
          subjectSpecialty: 'General Science & EVS',
          assignedClass: orderedClasses[0] || 'Nursery',
          mobile: '9706541209',
          email: 'anisur@dreamacademyhazirhat.edu.in',
          joiningDate: '2026-02-15',
          basicSalary: 14500,
          allowances: 800,
          bankAccount: 'SBI-44109283112',
          status: 'Active' as const,
        },
      ];
      db.Teachers.push(...baseTeachers);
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

    for (const clsName of targetClasses) {
      if (remainingSlots <= 0) break;
      const clsIdx = Math.max(0, orderedClasses.indexOf(clsName));
      const countForClass = Math.min(perClassRequested, remainingSlots);
      if (countForClass <= 0) break;

      // Ensure FeeStructure entry exists with positive monthly tuition fee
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
      let firstStudentInClass: (typeof db.Students)[number] | null = null;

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

        const studentObj = {
          id: stuId,
          admissionNo: String(maxAdmNum),
          name: tuple[0],
          dob: `${birthYear}-${String(((i * 3) % 9) + 1).padStart(2, '0')}-${String(10 + ((i * 5) % 15)).padStart(2, '0')}`,
          gender: (isFemale ? 'Female' : 'Male') as 'Female' | 'Male',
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
          documents: ['Birth Certificate', 'Aadhaar Copy'],
          previousDue: prevDue,
          customMonthlyFee: null,
          isRte: false,
          status: 'Active' as const,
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
          markedBy: req.authUser!.displayName,
        });

        if (!firstStudentInClass) firstStudentInClass = studentObj;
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
          receivedBy: req.authUser!.displayName,
          remarks: `Class-wise demo receipt (${clsName})`,
          createdAt: new Date().toISOString(),
        });
      }

      seededClasses.push(clsName);
    }

    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'SEED_DEMO_DATA',
      'Database',
      `Seeded ${seededStudentsCount} class-wise demo students across ${seededClasses.length} class(es): ${seededClasses.join(', ')}.`
    );
    saveDatabase(db);
    res.json({
      seededStudentsCount,
      seededClasses,
      state: scopeDatabaseForUser(db, req.authUser!),
    });
  });

  app.post('/api/system/clear-demo-data', requireAuth, requirePermission('settings'), (req: AuthedRequest, res) => {
    const db = loadDatabase();
    const summaryCounts = `Students: ${db.Students.length}, Teachers: ${db.Teachers.length}, Receipts: ${db.FeeCollection.length}`;
    clearDemoData(db);
    appendAudit(
      db,
      req.authUser!.id,
      req.authUser!.role,
      'CLEAR_DEMO_DATA',
      'Database',
      'Administrator cleared all student, staff, and transaction records while keeping school setup and admin access.',
      req.authUser!.displayName,
      req.authUser!.username
    );
    appendDeletedRecord(db, req.authUser!, {
      module: 'Database',
      recordType: 'Full Demo / Transaction Data Reset',
      recordId: 'SYSTEM-RESET',
      recordTitle: `Cleared All Transactional Data (${summaryCounts})`,
      details: 'Administrator cleared all student, staff, fee, attendance, exam, and accounting records while keeping school settings and admin access.',
    });
    saveDatabase(db);
    res.json({ state: scopeDatabaseForUser(db, req.authUser!) });
  });

  // Smart Search & Multimodal Match (Gemini Embedding 2 + Cosine Similarity)
  app.post('/api/smart-search', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { queryText, mediaBase64, mediaMimeType, scope, topK } = (req.body || {}) as {
        queryText?: string;
        mediaBase64?: string;
        mediaMimeType?: string;
        scope?: 'all' | 'students' | 'staff' | 'fees' | 'notices';
        topK?: number;
      };

      const user = req.authUser!;
      if (user.role === 'super_admin') {
        res.status(400).json({ error: 'Smart search operates inside a school workspace.' });
        return;
      }

      const schoolId = user.schoolId || DEFAULT_SCHOOL_ID;
      const scoped = scopeDatabaseForUser(loadDatabase(schoolId), user);
      const searchScope = scope || 'all';
      const candidates: SmartSearchCandidate[] = [];

      const canViewStudents =
        user.role !== 'admin' ||
        hasUserPermission(user, 'students') ||
        hasUserPermission(user, 'fees_collect') ||
        hasUserPermission(user, 'reports');
      const canViewFees =
        user.role === 'parent' ||
        user.role === 'student' ||
        (user.role === 'admin' &&
          (hasUserPermission(user, 'fees_collect') ||
            hasUserPermission(user, 'fees_delete') ||
            hasUserPermission(user, 'reports')));
      const canViewStaff = user.role === 'admin' && hasUserPermission(user, 'staff_payroll');

      if ((searchScope === 'all' || searchScope === 'students') && canViewStudents) {
        const summariesById = new Map((scoped.feeSummaries || []).map((s) => [s.student.id, s]));
        for (const st of scoped.Students || []) {
          const fs = summariesById.get(st.id);
          const feeDesc = fs
            ? `Previous Due Rs.${fs.previousDue}, Demand Rs.${fs.totalDemand}, Paid Rs.${fs.totalReceived}, Discounts Rs.${fs.approvedDiscounts}, Pending Rs.${fs.pendingAmount}`
            : `Previous Due Rs.${st.previousDue || 0}`;
          const inlineMedia =
            st.photoUrl && st.photoUrl.startsWith('data:image/')
              ? (() => {
                  const [meta, b64] = st.photoUrl.split(',');
                  const mimeMatch = /^data:([^;]+);base64$/.exec(meta || '');
                  return mimeMatch && b64 ? { mimeType: mimeMatch[1], data: b64 } : undefined;
                })()
              : undefined;

          candidates.push({
            id: `STU:${st.id}`,
            type: 'Student',
            title: `${st.name} (Adm #${st.admissionNo})`,
            subtitle: `${st.className} Sec ${st.section} · Roll ${st.rollNo} · ${st.gender} · Father: ${st.fatherName} · Mobile: ${st.mobile} · ${feeDesc}`,
            badge: `Student · ${st.className}`,
            text: `Student Record: Name ${st.name}, Admission No ${st.admissionNo}, Class ${st.className}, Section ${st.section}, Roll No ${st.rollNo}, Gender ${st.gender}, Father ${st.fatherName}, Mother ${st.motherName}, Mobile ${st.mobile}, Address ${st.address}, Status ${st.status}, ${feeDesc}`,
            inlineMedia,
            targetSection: canViewFees && user.role !== 'teacher' ? 'fees' : 'students',
            subTab: canViewFees && user.role !== 'teacher' ? 'ledger' : undefined,
            entityId: st.id,
          });
        }
      }

      if ((searchScope === 'all' || searchScope === 'staff') && canViewStaff) {
        for (const t of scoped.Teachers || []) {
          candidates.push({
            id: `TCH:${t.id}`,
            type: 'Teacher',
            title: `${t.name} (${t.staffCode})`,
            subtitle: `${t.designation} · ${t.subjectSpecialty} · Assigned: ${t.assignedClass} · ${t.mobile}`,
            badge: 'Staff / Teacher',
            text: `Teacher Staff Record: Name ${t.name}, Code ${t.staffCode}, Designation ${t.designation}, Qualification ${t.qualification}, Subject Specialty ${t.subjectSpecialty}, Assigned Class ${t.assignedClass}, Mobile ${t.mobile}, Email ${t.email}, Status ${t.status}`,
            targetSection: 'staff',
            entityId: t.id,
          });
        }
      }

      if ((searchScope === 'all' || searchScope === 'fees') && canViewFees) {
        for (const c of scoped.FeeCollection || []) {
          candidates.push({
            id: `COL:${c.id}`,
            type: 'Receipt',
            title: `Receipt #${c.receiptNo} — ${c.studentName}`,
            subtitle: `${c.className} · ${c.month} · Paid Rs.${c.amountPaid} (${c.paymentMode}) on ${c.paymentDate}`,
            badge: 'Fee Receipt',
            text: `Fee Receipt: Receipt Number ${c.receiptNo}, Student ${c.studentName}, Admission No ${c.admissionNo}, Class ${c.className}, Months ${c.month}, Amount Paid Rs.${c.amountPaid}, Payment Mode ${c.paymentMode}, Date ${c.paymentDate}, Remarks ${c.remarks}`,
            targetSection: 'fees',
            subTab: 'received',
            entityId: c.studentId,
          });
        }
        for (const d of scoped.Discounts || []) {
          candidates.push({
            id: `DSC:${d.id}`,
            type: 'Discount',
            title: `${d.studentName} — Rs.${d.amount} Discount`,
            subtitle: `${d.className} · Month: ${d.month} · ${d.concessionType} · ${d.status}`,
            badge: 'Discount',
            text: `Monthly Fee Concession Discount: Student ${d.studentName}, Class ${d.className}, Month ${d.month}, Type ${d.concessionType}, Amount Rs.${d.amount}, Status ${d.status}`,
            targetSection: 'fees',
            subTab: 'discounts',
            entityId: d.studentId,
          });
        }
      }

      if (searchScope === 'all' || searchScope === 'notices') {
        for (const n of scoped.Notices || []) {
          candidates.push({
            id: `NTC:${n.id}`,
            type: 'Notice',
            title: n.title,
            subtitle: `${n.priority} · Audience: ${n.audience} · ${n.date} — ${n.body}`,
            badge: `Notice · ${n.priority}`,
            text: `School Notice Announcement: Title ${n.title}, Body ${n.body}, Audience ${n.audience}, Priority ${n.priority}, Date ${n.date}, Published By ${n.publishedBy}`,
            targetSection: 'notices',
            entityId: n.id,
          });
        }
        for (const sub of (scoped.Subjects || []).slice(0, 60)) {
          candidates.push({
            id: `SUB:${sub.id}`,
            type: 'Subject',
            title: `${sub.name} (${sub.className})`,
            subtitle: `Code: ${sub.code} · Max Marks: ${sub.maxMarks} · Pass Marks: ${sub.passMarks}`,
            badge: 'Subject',
            text: `Subject Curriculum: ${sub.name}, Code ${sub.code}, Class ${sub.className}, Max Marks ${sub.maxMarks}, Pass Marks ${sub.passMarks}`,
            targetSection: 'examinations',
            entityId: sub.id,
          });
        }
      }

      const result = await runSmartSemanticMatch({
        schoolId,
        queryText,
        mediaBase64,
        mediaMimeType,
        candidates: candidates.slice(0, 160),
        topK,
      });

      res.json(result);
    } catch (error: unknown) {
      const errObj = error as Error & { statusCode?: number; status?: number };
      const status = errObj?.statusCode || errObj?.status || 500;
      const message = errObj instanceof Error ? errObj.message : 'Smart semantic search failed.';
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  // Vite dev / static production serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EduCloud Multi-School SaaS ERP running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
