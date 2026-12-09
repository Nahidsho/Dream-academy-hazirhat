import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Crown,
  Globe,
  GraduationCap,
  KeyRound,
  Lock,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AuthUserPublic,
  BillingCycle,
  SaaSPlan,
  SubscriptionStatus,
  UserRole,
} from '../types/erp';
import { apiRequest, formatINR } from '../utils/format';
import { DynamicBackground } from './DynamicBackground';
import { buildSchoolPortalLinks, syncBrowserSchoolParam } from '../utils/subdomain';
import { getSchoolLogoUrl } from '../utils/schoolLogo';
import { signInWithGooglePopup, signOutGoogle } from '../utils/googleAuth';
import { PWAInstallButton } from './PWAInstallButton';

export interface PortalSchoolOption {
  id: string;
  code: string;
  subdomain?: string;
  name: string;
  address: string;
  session: string;
  planName: string;
  billingCycle: BillingCycle;
  subscriptionStatus: SubscriptionStatus;
  expiryDate: string;
}

export interface PortalStatus {
  platformName: string;
  platformDomain?: string;
  supportEmail: string;
  supportPhone: string;
  selectedSchoolId: string;
  selectedSchoolCode: string;
  selectedSubdomain?: string;
  schoolName: string;
  address: string;
  session: string;
  largeTitleImage?: string;
  smallTitleImage?: string;
  planName: string;
  subscriptionStatus: SubscriptionStatus;
  adminInitialized: boolean;
  envPasscodeActive: boolean;
  superAdminInitialized: boolean;
  envSuperAdminPasscodeActive: boolean;
  superAdminUsername: string;
  schools: PortalSchoolOption[];
  plans: SaaSPlan[];
  portalHints: {
    adminUsername: string;
    sampleTeacherCode: string;
    sampleTeacherMobile: string;
    sampleParentMobile: string;
    sampleStudentAdmNo: string;
    sampleStudentMobile: string;
  };
}

interface LoginViewProps {
  status: PortalStatus;
  initialRole?: Exclude<UserRole, 'super_admin'>;
  onAuthenticated: (token: string, user: AuthUserPublic) => void;
  onRefreshStatus: (schoolIdOrCode?: string) => void;
  onBackToWebsite?: () => void;
}

type AuthMode = 'school' | 'super_admin' | 'register_school';

const PORTALS: {
  id: Exclude<UserRole, 'super_admin'>;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'admin', label: 'School Admin', subtitle: 'Full school, fee & payroll control', icon: ShieldCheck },
  { id: 'teacher', label: 'Teacher', subtitle: 'Attendance, marks & notices', icon: UserCheck },
  { id: 'parent', label: 'Parent', subtitle: 'Ward fees, slips & attendance', icon: Users },
  { id: 'student', label: 'Student', subtitle: 'Profile, results & fee ledger', icon: GraduationCap },
];

export const LoginView: React.FC<LoginViewProps> = ({
  status,
  initialRole = 'admin',
  onAuthenticated,
  onRefreshStatus,
  onBackToWebsite,
}) => {
  const [superAdminUnlocked, setSuperAdminUnlocked] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('superadmin') === '1' || params.get('portal') === 'superadmin';
  });
  const [authMode, setAuthMode] = useState<AuthMode>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('superadmin') === '1' || params.get('portal') === 'superadmin'
      ? 'super_admin'
      : 'school';
  });
  const [role, setRole] = useState<Exclude<UserRole, 'super_admin'>>(initialRole);
  const [username, setUsername] = useState(status.portalHints.adminUsername);
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('School Administrator');
  const [mobile, setMobile] = useState('');
  const [activationMode, setActivationMode] = useState(false);

  // Super Admin login/setup fields (never prefilled with private admin IDs)
  const [saUsername, setSaUsername] = useState('');
  const [saDisplayName, setSaDisplayName] = useState('SaaS Platform Super Admin');
  const [saPassword, setSaPassword] = useState('');

  // Public School Self-Registration (14-Day Trial)
  const [regSchoolName, setRegSchoolName] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPrincipal, setRegPrincipal] = useState('');
  const [regPlanId, setRegPlanId] = useState(status.plans[1]?.id || status.plans[0]?.id || 'PLN-GROWTH');
  const [regCycle, setRegCycle] = useState<BillingCycle>('Trial');
  const [regExpectedStudents, setRegExpectedStudents] = useState<number>(50);
  const [regAdminEmail, setRegAdminEmail] = useState('');
  const [regAdminPassword, setRegAdminPassword] = useState('');

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    const handleSecretShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSuperAdminUnlocked(true);
        setAuthMode('super_admin');
        setError('');
      }
    };
    window.addEventListener('keydown', handleSecretShortcut);
    return () => window.removeEventListener('keydown', handleSecretShortcut);
  }, []);

  useEffect(() => {
    setRole(initialRole);
  }, [initialRole]);

  useEffect(() => {
    if (role === 'admin') setUsername(status.portalHints.adminUsername);
    else if (role === 'teacher') setUsername(status.portalHints.sampleTeacherCode || '');
    else if (role === 'parent') setUsername(status.portalHints.sampleParentMobile || '');
    else setUsername(status.portalHints.sampleStudentAdmNo || '');
  }, [status.selectedSchoolId, status.portalHints, role]);

  const handleRoleSwitch = (nextRole: Exclude<UserRole, 'super_admin'>) => {
    setRole(nextRole);
    setError('');
    setPassword('');
    setMobile('');
    setActivationMode(false);
    if (nextRole === 'admin') setUsername(status.portalHints.adminUsername);
    else if (nextRole === 'teacher') setUsername(status.portalHints.sampleTeacherCode || '');
    else if (nextRole === 'parent') setUsername(status.portalHints.sampleParentMobile || '');
    else setUsername(status.portalHints.sampleStudentAdmNo || '');
  };

  const handleSchoolSelect = (schoolId: string) => {
    setError('');
    setPassword('');
    setActivationMode(false);
    const chosen = status.schools.find((s) => s.id === schoolId || s.subdomain === schoolId || s.code === schoolId);
    const identifier = chosen?.subdomain || chosen?.code || schoolId;
    syncBrowserSchoolParam(identifier);
    onRefreshStatus(identifier);
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUserPublic }>('/api/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: status.selectedSchoolId,
          displayName,
          username,
          password,
        }),
      });
      onRefreshStatus(status.selectedSchoolId);
      onAuthenticated(res.token, res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to initialize administrator.');
    } finally {
      setLoading(false);
    }
  };

  const handleClaimPortal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUserPublic }>('/api/auth/claim-portal', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: status.selectedSchoolId,
          role,
          username,
          mobile,
          newPassword: password,
        }),
      });
      onAuthenticated(res.token, res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Portal activation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUserPublic }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: status.selectedSchoolId,
          role,
          username,
          password,
        }),
      });
      onAuthenticated(res.token, res.user);
    } catch (err: unknown) {
      const typed = err as Error & { requiresActivation?: boolean };
      if (typed.requiresActivation) {
        setActivationMode(true);
        setError('First-time login detected. Verify your registered mobile number below to set your password.');
      } else {
        setError(typed.message || 'Sign in failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSuperAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint =
        !status.superAdminInitialized && !status.envSuperAdminPasscodeActive
          ? '/api/super-admin/setup'
          : '/api/super-admin/login';
      const body =
        endpoint === '/api/super-admin/setup'
          ? { displayName: saDisplayName, username: saUsername, email: saUsername, password: saPassword }
          : { username: saUsername, password: saPassword };
      const res = await apiRequest<{ token: string; user: AuthUserPublic }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onRefreshStatus(status.selectedSchoolId);
      onAuthenticated(res.token, res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Super Admin authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSuperAdminLogin = async () => {
    setError('');
    setGoogleLoading(true);
    let sessionAcquired = false;
    try {
      const session = await signInWithGooglePopup();
      sessionAcquired = true;
      const res = await apiRequest<{ token: string; user: AuthUserPublic }>(
        '/api/super-admin/google-login',
        {
          method: 'POST',
          body: JSON.stringify({
            idToken: session.idToken,
            accessToken: session.accessToken,
          }),
        }
      );
      onRefreshStatus(status.selectedSchoolId);
      onAuthenticated(res.token, res.user);
    } catch (err: unknown) {
      if (sessionAcquired) {
        await signOutGoogle();
      }
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleSchoolLogin = async () => {
    setError('');
    setGoogleLoading(true);
    let sessionAcquired = false;
    try {
      const session = await signInWithGooglePopup();
      sessionAcquired = true;
      const res = await apiRequest<{ token: string; user: AuthUserPublic }>(
        '/api/auth/google-login',
        {
          method: 'POST',
          body: JSON.stringify({
            schoolId: status.selectedSchoolId,
            idToken: session.idToken,
            accessToken: session.accessToken,
          }),
        }
      );
      onRefreshStatus(status.selectedSchoolId);
      onAuthenticated(res.token, res.user);
    } catch (err: unknown) {
      if (sessionAcquired) {
        await signOutGoogle();
      }
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const selectedRegPlan = status.plans.find((p) => p.id === regPlanId) || status.plans[0];
  const regBillableStudents = Math.max(1, Math.trunc(Number(regExpectedStudents || 1)));
  const regIsPerStudent = selectedRegPlan?.pricingMode !== 'Flat';
  const regMonthlyRate = selectedRegPlan?.perStudentMonthlyPrice ?? 15;
  const regYearlyRate = selectedRegPlan?.perStudentYearlyPrice ?? regMonthlyRate * 10;
  const regEstimatedMonthly = selectedRegPlan
    ? regIsPerStudent
      ? regBillableStudents * regMonthlyRate
      : selectedRegPlan.monthlyPrice
    : 0;
  const regEstimatedYearly = selectedRegPlan
    ? regIsPerStudent
      ? regBillableStudents * regYearlyRate
      : selectedRegPlan.yearlyPrice
    : 0;

  const handleRegisterSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{
        token: string;
        user: AuthUserPublic;
        school?: { id: string; subdomain?: string; code?: string };
      }>('/api/public/register-school', {
        method: 'POST',
        body: JSON.stringify({
          schoolName: regSchoolName,
          address: regAddress,
          phone: regPhone,
          principalName: regPrincipal,
          planId: regPlanId,
          billingCycle: regCycle,
          pricingMode: selectedRegPlan?.pricingMode || 'Per-Student',
          expectedStudents: regBillableStudents,
          adminUsername: regAdminEmail,
          adminDisplayName: regPrincipal ? `${regPrincipal} (Admin)` : undefined,
          adminMobile: regPhone,
          adminPassword: regAdminPassword,
        }),
      });
      const sub = res.school?.subdomain || res.school?.code || res.user.schoolId;
      if (sub) syncBrowserSchoolParam(sub);
      onRefreshStatus(sub || res.user.schoolId);
      onAuthenticated(res.token, res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'School registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const activeSubdomainHost = buildSchoolPortalLinks(
    status.selectedSubdomain || status.selectedSchoolCode || 'dream-academy',
    status.platformDomain || 'educlouderp.in'
  ).productionHost;

  const showFirstRunAdminSetup = role === 'admin' && !status.adminInitialized && !status.envPasscodeActive;
  const subInactive = status.subscriptionStatus === 'Expired' || status.subscriptionStatus === 'Suspended';

  return (
    <div className="relative min-h-screen bg-slate-950 flex flex-col justify-center py-6 px-4 sm:px-6 lg:px-8 overflow-hidden">
      <DynamicBackground theme="midnight" variant="mesh" />
      <div className="relative z-10 max-w-6xl w-full mx-auto bg-white border border-slate-200/80 rounded-2xl shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Institutional & Multi-School SaaS Branding Column */}
        <div className="lg:col-span-5 bg-slate-900 text-white p-7 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-200 text-[11px] font-semibold mb-5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{status.platformName || 'EduCloud Multi-School SaaS ERP'}</span>
            </div>

            {authMode === 'super_admin' ? (
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
                    <Crown className="w-6 h-6 text-amber-300" />
                  </div>
                  <div>
                    <h1 className="font-display text-xl font-bold text-white leading-snug">
                      SaaS Super Admin Console
                    </h1>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Multi-Tenant Control Plane &amp; Subscriptions
                    </p>
                  </div>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed mb-6">
                  Onboard new schools, sell Monthly or Yearly SaaS plans, monitor student &amp; staff quotas, suspend or renew expired accounts, and launch directly into any school ERP.
                </p>
                <div className="border-t border-slate-800 pt-4 space-y-2 text-xs text-slate-300">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Hosted Schools</span>
                    <span className="font-bold text-white">{status.schools.length}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Active Subscription Plans</span>
                    <span className="font-bold text-white">{status.plans.length}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Access Method</span>
                    <span className="font-semibold text-amber-300">Google Sign-In / Restricted</span>
                  </div>
                </div>
              </div>
            ) : authMode === 'register_school' ? (
              <div>
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                    <Building2 className="w-6 h-6 text-emerald-300" />
                  </div>
                  <div>
                    <h1 className="font-display text-xl font-bold text-white leading-snug">
                      Launch Your School ERP
                    </h1>
                    <p className="text-xs text-emerald-300 mt-0.5">
                      14-Day Full-Featured Cloud Trial
                    </p>
                  </div>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed mb-5">
                  Every registered school receives an isolated cloud database, dedicated Admin, Teacher, Parent &amp; Student portals, Fee Ledgers, Demand Slips, and Live Excel Marks Sync.
                </p>
                <div className="space-y-2.5 text-xs text-slate-300 border-t border-slate-800 pt-4">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>100% isolated database per school tenant</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Instant setup with default classes &amp; fee masters</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Upgrade anytime via SaaS Super Admin billing</span>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                {status.largeTitleImage && (
                  <div className="mb-4 rounded-xl bg-white p-2 border border-slate-700/60 overflow-hidden">
                    <img
                      src={status.largeTitleImage}
                      alt={`${status.schoolName} Title Banner`}
                      className="w-full max-h-24 object-contain mx-auto"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}
                <div className="flex items-center gap-4 mb-5">
                  <div className="h-14 min-w-[56px] max-w-[84px] rounded-lg bg-white p-1 shrink-0 overflow-hidden flex items-center justify-center">
                    <img
                      src={getSchoolLogoUrl(status)}
                      alt={`${status.schoolName} Logo`}
                      className="max-h-full w-auto object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="min-w-0">
                    <h1 className="font-display text-xl font-bold tracking-tight text-white leading-snug">
                      {status.schoolName}
                    </h1>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Session {status.session} · <span className="font-mono text-blue-300">{status.selectedSchoolCode}</span>
                    </p>
                    <p className="text-[11px] text-sky-300 font-mono mt-1 flex items-center gap-1.5 truncate">
                      <Globe className="w-3 h-3 shrink-0" />
                      <span className="truncate">{activeSubdomainHost}</span>
                    </p>
                  </div>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed mb-5">{status.address}</p>

                <div className="mb-5 p-3 rounded-lg bg-slate-800/80 border border-slate-700 flex items-center justify-between text-xs">
                  <div>
                    <div className="text-slate-400 text-[11px]">SaaS Subscription</div>
                    <div className="font-semibold text-white">{status.planName}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                      status.subscriptionStatus === 'Active'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : status.subscriptionStatus === 'Trial'
                        ? 'bg-sky-500/20 text-sky-300'
                        : status.subscriptionStatus === 'Expiring Soon'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {status.subscriptionStatus}
                  </span>
                </div>

                <div className="border-t border-slate-800 pt-4 space-y-3 text-xs text-slate-300">
                  <div>
                    <div className="font-semibold text-white">Portal Access Hints</div>
                    <div className="mt-1 space-y-1 font-mono text-[11px] text-slate-300">
                      <div>Admin: {status.portalHints.adminUsername}</div>
                      {status.portalHints.sampleTeacherCode && (
                        <div>
                          Teacher: {status.portalHints.sampleTeacherCode} (Mob: {status.portalHints.sampleTeacherMobile})
                        </div>
                      )}
                      {status.portalHints.sampleParentMobile && (
                        <div>Parent Mobile: {status.portalHints.sampleParentMobile}</div>
                      )}
                      {status.portalHints.sampleStudentAdmNo && (
                        <div>
                          Student Adm No: {status.portalHints.sampleStudentAdmNo} (Mob: {status.portalHints.sampleStudentMobile})
                        </div>
                      )}
                      {!status.portalHints.sampleTeacherCode &&
                        !status.portalHints.sampleParentMobile &&
                        !status.portalHints.sampleStudentAdmNo && (
                          <div className="font-sans text-slate-400">
                            Fresh school workspace ready. Sign in as School Admin to admit students &amp; staff.
                          </div>
                        )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-8 pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>Multi-Tenant SaaS ERP</span>
            <span>Support: {status.supportEmail}</span>
          </div>
        </div>

        {/* Right Workspace / Auth Mode Column */}
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10">
          {/* Top Mode Switcher */}
          <div className="flex flex-wrap items-center gap-2 mb-6 pb-4 border-b border-slate-200">
            {onBackToWebsite && (
              <button
                type="button"
                onClick={onBackToWebsite}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>School Website</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setAuthMode('school');
                setError('');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                authMode === 'school'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>School Login</span>
            </button>

            {superAdminUnlocked && (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('super_admin');
                  setError('');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  authMode === 'super_admin'
                    ? 'bg-amber-600 text-white'
                    : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                }`}
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Super Admin (SaaS)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setAuthMode('register_school');
                setError('');
              }}
              className={`ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                authMode === 'register_school'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Register School (Trial)</span>
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* MODE 1: SUPER ADMIN (SaaS OWNER) PORTAL */}
          {authMode === 'super_admin' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  {!status.superAdminInitialized && !status.envSuperAdminPasscodeActive
                    ? 'Initialize SaaS Super Admin'
                    : 'SaaS Super Admin Sign In'}
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Manage multi-school tenants, sell subscription plans, and collect SaaS billing.
                </p>
              </div>

              {status.envSuperAdminPasscodeActive && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  Server-side <strong>SUPER_ADMIN_PASSCODE</strong> is active. Enter your configured passcode to unlock the SaaS Control Plane.
                </div>
              )}

              {!status.superAdminInitialized && !status.envSuperAdminPasscodeActive && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <strong>First-Time Super Admin Setup:</strong> Claim your master SaaS owner password once to secure the multi-school billing platform.
                </div>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleGoogleSuperAdminLogin}
                  disabled={googleLoading || loading}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        className="w-5 h-5 block"
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {googleLoading ? 'Signing in with Google...' : 'Sign in with Google'}
                    </span>
                  </div>
                </button>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-slate-200" />
                  <span className="shrink-0 mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    or use credentials
                  </span>
                  <div className="flex-grow border-t border-slate-200" />
                </div>
              </div>

              <form onSubmit={handleSuperAdminSubmit} className="space-y-4">
                {!status.superAdminInitialized && !status.envSuperAdminPasscodeActive && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Super Admin Name</label>
                    <input
                      type="text"
                      required
                      value={saDisplayName}
                      onChange={(e) => setSaDisplayName(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Super Admin Username / Email</label>
                  <input
                    type="text"
                    required
                    value={saUsername}
                    onChange={(e) => setSaUsername(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {status.envSuperAdminPasscodeActive
                      ? 'Super Admin Passcode'
                      : !status.superAdminInitialized
                      ? 'Create Master Password (min 6 chars)'
                      : 'Super Admin Password'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="password"
                      required
                      minLength={status.envSuperAdminPasscodeActive ? 1 : 6}
                      placeholder="Enter password"
                      value={saPassword}
                      onChange={(e) => setSaPassword(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors disabled:opacity-60 min-h-[44px]"
                >
                  <Crown className="w-4 h-4" />
                  <span>
                    {loading
                      ? 'Verifying...'
                      : !status.superAdminInitialized && !status.envSuperAdminPasscodeActive
                      ? 'Initialize & Open SaaS Super Admin Console'
                      : 'Sign In to SaaS Super Admin Console'}
                  </span>
                </button>
              </form>
            </div>
          )}

          {/* MODE 2: SELF-SERVICE REGISTER NEW SCHOOL (14-DAY FREE TRIAL) */}
          {authMode === 'register_school' && (
            <form onSubmit={handleRegisterSchool} className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">Start Your School SaaS Workspace</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Instant 14-day full-featured cloud trial. No data shared between schools.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">School Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Crescent Public School"
                    value={regSchoolName}
                    onChange={(e) => setRegSchoolName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Principal / Owner Name</label>
                  <input
                    type="text"
                    placeholder="e.g. A. Rahman"
                    value={regPrincipal}
                    onChange={(e) => setRegPrincipal(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mobile / Phone *</label>
                  <input
                    type="text"
                    required
                    placeholder="10-digit mobile number"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">City / Address</label>
                  <input
                    type="text"
                    placeholder="e.g. Guwahati, Assam"
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Choose SaaS Plan (Student-Wise Billing)
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-slate-600 font-medium">Total Students:</span>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={regExpectedStudents}
                        onChange={(e) => setRegExpectedStudents(Math.max(1, Number(e.target.value) || 1))}
                        className="w-20 px-2 py-1 text-xs border border-slate-300 rounded bg-white font-semibold"
                      />
                    </div>
                    <select
                      value={regCycle}
                      onChange={(e) => setRegCycle(e.target.value as BillingCycle)}
                      className="text-xs border border-slate-300 rounded px-2 py-1 bg-white"
                    >
                      <option value="Trial">14-Day Free Trial</option>
                      <option value="Monthly">Trial + Request Monthly Plan</option>
                      <option value="Yearly">Trial + Request Yearly Plan</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {status.plans.map((p) => {
                    const selected = regPlanId === p.id;
                    const isPerStu = p.pricingMode !== 'Flat';
                    const perStuMo = p.perStudentMonthlyPrice ?? 10;
                    const perStuYr = p.perStudentYearlyPrice ?? perStuMo * 10;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setRegPlanId(p.id)}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          selected
                            ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-900">{p.name}</span>
                          {p.popular && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-semibold">
                              Popular
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-emerald-700 mt-1">
                          {isPerStu ? `${formatINR(perStuMo)}/student/mo` : `${formatINR(p.monthlyPrice)}/mo Flat`}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {isPerStu
                            ? `${formatINR(perStuYr)}/stu/yr · Up to ${p.maxStudents} stu`
                            : `Up to ${p.maxStudents} students · ${p.maxStaff} staff`}
                        </div>
                      </button>
                    );
                  })}
                </div>
                {selectedRegPlan && (
                  <div className="mt-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {regIsPerStudent ? (
                        <>
                          Student-Wise Fee: <strong>{regBillableStudents}</strong> students ×{' '}
                          <strong>
                            {regCycle === 'Yearly' ? `${formatINR(regYearlyRate)}/yr` : `${formatINR(regMonthlyRate)}/mo`}
                          </strong>
                        </>
                      ) : (
                        <>Flat Plan Rate ({selectedRegPlan.name})</>
                      )}
                    </span>
                    <span className="font-bold text-emerald-800">
                      {regCycle === 'Yearly'
                        ? `${formatINR(regEstimatedYearly)}/year`
                        : `${formatINR(regEstimatedMonthly)}/month`}
                      {regCycle === 'Trial' && ` (after 14-day free trial)`}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Admin Login Email / Username *</label>
                  <input
                    type="text"
                    required
                    placeholder="admin@yourschool.edu.in"
                    value={regAdminEmail}
                    onChange={(e) => setRegAdminEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Admin Password (min 6 chars) *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Create admin password"
                    value={regAdminPassword}
                    onChange={(e) => setRegAdminPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors disabled:opacity-60 min-h-[44px]"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{loading ? 'Provisioning Isolated School Cloud...' : 'Create School Workspace & Enter ERP'}</span>
              </button>
            </form>
          )}

          {/* MODE 3: SCHOOL LOGIN PORTALS */}
          {authMode === 'school' && (
            <>
              <div className="mb-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select School Campus / Tenant ({status.schools.length} Available)
                </label>
                <select
                  value={status.selectedSchoolId}
                  onChange={(e) => handleSchoolSelect(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-medium bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {status.schools.map((sch) => (
                    <option key={sch.id} value={sch.id}>
                      {sch.name} ({sch.subdomain || sch.code}.{status.platformDomain || 'educlouderp.in'}) — {sch.planName} [{sch.subscriptionStatus}]
                    </option>
                  ))}
                </select>
              </div>

              {subInactive && (
                <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  <strong>Subscription {status.subscriptionStatus}:</strong> School portal logins are paused. Please contact the platform administrator to renew or reactivate {status.schoolName}.
                </div>
              )}

              <div className="mb-4">
                <h2 className="font-display text-xl font-bold text-slate-900">Select Login Portal</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sign in to <strong>{status.schoolName}</strong> with your role-assigned credentials.
                </p>
              </div>

              {/* 4 Portal Selector Tabs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-5">
                {PORTALS.map((p) => {
                  const Icon = p.icon;
                  const active = role === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleRoleSwitch(p.id)}
                      className={`flex flex-col items-start p-3 rounded-lg border text-left transition-colors min-h-[44px] ${
                        active
                          ? 'bg-blue-700 border-blue-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className={`w-4 h-4 mb-1.5 ${active ? 'text-white' : 'text-blue-700'}`} />
                      <span className="text-xs font-semibold whitespace-nowrap">{p.label}</span>
                    </button>
                  );
                })}
              </div>

              {showFirstRunAdminSetup ? (
                <form onSubmit={handleSetupAdmin} className="space-y-4">
                  <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
                    <div className="font-semibold">First-Time Administrator Setup</div>
                    <div className="mt-0.5 text-blue-800">
                      Create your administrator password once for <strong>{status.schoolName}</strong> to unlock the ERP.
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Administrator Name</label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Admin Username / Email</label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Set Administrator Password (min 6 chars)</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      placeholder="Enter a strong password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-60 min-h-[44px]"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{loading ? 'Initializing Account...' : 'Initialize Administrator & Enter ERP'}</span>
                  </button>
                </form>
              ) : activationMode && role !== 'admin' ? (
                <form onSubmit={handleClaimPortal} className="space-y-4">
                  <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
                    Verify your registered mobile number to activate your {role} portal password.
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {role === 'teacher' ? 'Staff Code' : role === 'parent' ? 'Registered Mobile' : 'Admission Number'}
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Registered Mobile Number</label>
                    <input
                      type="text"
                      required
                      placeholder="10-digit registered mobile"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Choose New Password (min 6 chars)</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      disabled={loading}
                      className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold min-h-[44px]"
                    >
                      <span>{loading ? 'Activating...' : 'Activate & Sign In'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActivationMode(false);
                        setError('');
                      }}
                      className="py-2.5 px-4 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50 min-h-[44px]"
                    >
                      Back
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  {role !== 'admin' && (
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setActivationMode(false);
                          setError('');
                        }}
                        className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors ${
                          !activationMode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        Sign In (Existing Password)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActivationMode(true);
                          setError('');
                        }}
                        className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors ${
                          activationMode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        First-Time Password Setup
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {role === 'admin'
                          ? 'Administrator Email / Username'
                          : role === 'teacher'
                          ? 'Staff Code (e.g. TCH-001) or Mobile'
                          : role === 'parent'
                          ? 'Registered Mobile Number'
                          : 'Admission Number (e.g. 2)'}
                      </label>
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="password"
                          required
                          placeholder="Enter password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading || googleLoading || subInactive}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-60 min-h-[44px]"
                    >
                      <span>{loading ? 'Verifying...' : `Sign In to ${PORTALS.find((p) => p.id === role)?.label} Portal`}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  {role === 'admin' && (
                    <div className="space-y-3 pt-1">
                      <div className="relative flex items-center py-1">
                        <div className="flex-grow border-t border-slate-200" />
                        <span className="shrink-0 mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                          or
                        </span>
                        <div className="flex-grow border-t border-slate-200" />
                      </div>

                      <button
                        type="button"
                        onClick={handleGoogleSchoolLogin}
                        disabled={googleLoading || loading}
                        className="gsi-material-button"
                      >
                        <div className="gsi-material-button-content-wrapper">
                          <div className="gsi-material-button-icon">
                            <svg
                              version="1.1"
                              xmlns="http://www.w3.org/2000/svg"
                              viewBox="0 0 48 48"
                              className="w-5 h-5 block"
                            >
                              <path
                                fill="#EA4335"
                                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                              />
                              <path
                                fill="#4285F4"
                                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                              />
                              <path
                                fill="#FBBC05"
                                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                              />
                              <path
                                fill="#34A853"
                                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                              />
                              <path fill="none" d="M0 0h48v48H0z" />
                            </svg>
                          </div>
                          <span className="gsi-material-button-contents">
                            {googleLoading ? 'Signing in with Google...' : 'Sign in with Google'}
                          </span>
                        </div>
                      </button>
                    </div>
                  )}

                  {/* Install Android PWA App */}
                  <div className="mt-4 pt-4 border-t border-slate-200">
                    <PWAInstallButton
                      variant="login"
                      schoolName={status.schoolName || 'Dream Academy'}
                    />
                    <div className="mt-3 text-center text-[11px] text-slate-400 font-mono">
                      ERP Version 1.0 · Academic Session {status.session || '2026–2027'}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
