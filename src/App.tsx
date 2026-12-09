/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Anchor,
  Award,
  Banknote,
  BarChart3,
  Bell,
  BookOpenCheck,
  Building2,
  Calendar,
  CalendarCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Contact,
  CreditCard,
  Crown,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  IndianRupee,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Palette,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type {
  AuthUserPublic,
  ErpDatabase,
  PermissionKey,
  SaaSInvoiceRecord,
  SchoolSubscriptionMeta,
  StudentFeeSummary,
} from './types/erp';
import { apiRequest, formatDateIN, formatINR } from './utils/format';
import { hasAnyClientPermission, hasClientPermission } from './utils/permissions';
import { detectRequestedSchoolFromBrowser, syncBrowserSchoolParam } from './utils/subdomain';
import { getSchoolLogoUrl } from './utils/schoolLogo';
import { AUTHORIZED_SUPER_ADMIN_EMAIL, initGoogleAuth, signOutGoogle } from './utils/googleAuth';
import { LoginView, type PortalStatus } from './components/LoginView';
import { SchoolWebsiteView } from './components/SchoolWebsiteView';
import { DynamicBackground, type DynamicBackgroundVariant } from './components/DynamicBackground';
import { DashboardView, type NavSection } from './components/DashboardView';
import { StudentsView } from './components/StudentsView';
import { FeesView } from './components/FeesView';
import { DemandSlipsView } from './components/DemandSlipsView';
import { AttendanceView } from './components/AttendanceView';
import { ExaminationsView } from './components/ExaminationsView';
import { StaffView } from './components/StaffView';
import { CertificatesView, NoticesView } from './components/CertificatesAndNoticesView';
import { AccountsView } from './components/AccountsView';
import { SettingsAndBackupView } from './components/SettingsAndBackupView';
import { ReportsView } from './components/ReportsView';
import { MasterSetupView, type SetupSubTab } from './components/MasterSetupView';
import { FeePaymentStatusView } from './components/FeePaymentStatusView';
import { SmartSearchModal, type SmartMatchItem } from './components/SmartSearchModal';
import { UserControlView } from './components/UserControlView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { TeacherMarksSheetPage } from './components/TeacherMarksSheetPage';
import { PublicFeePaymentView } from './components/PublicFeePaymentView';
import { SuperAdminView } from './components/SuperAdminView';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: ('admin' | 'teacher' | 'parent' | 'student')[];
  permission?: PermissionKey | PermissionKey[];
}

export interface SubMenuItem {
  label: string;
  target: NavSection;
  subTab?: string;
  permission?: PermissionKey | PermissionKey[];
}

export interface MenuGroup {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  subIconType: 'anchor' | 'banknote' | 'card' | 'dot';
  roles: ('admin' | 'teacher' | 'parent' | 'student')[];
  permission?: PermissionKey | PermissionKey[];
  defaultTarget: NavSection;
  items: SubMenuItem[];
}

const MENU_GROUPS: MenuGroup[] = [
  {
    id: 'student-group',
    title: 'Student',
    icon: GraduationCap,
    subIconType: 'card',
    roles: ['admin', 'teacher', 'parent', 'student'],
    permission: ['students', 'fees_collect', 'certificates'],
    defaultTarget: 'students',
    items: [
      { label: 'All Student', target: 'students', subTab: 'directory', permission: 'students' },
      { label: 'Online Admission Enquiries', target: 'students', subTab: 'enquiries', permission: 'students' },
      { label: 'Import / Export Students', target: 'students', subTab: 'import-export', permission: 'students' },
      { label: 'Class & Roll No Edit', target: 'students', subTab: 'class-roll', permission: 'students' },
      { label: 'Session Admission List', target: 'students', subTab: 'admit', permission: 'students' },
      { label: 'Discontinued / Discounted List', target: 'students', subTab: 'discontinued', permission: 'students' },
      { label: 'Student List with Photo', target: 'students', subTab: 'directory', permission: 'students' },
      { label: 'Student Opening Balance', target: 'students', subTab: 'directory', permission: 'students' },
      { label: 'Fee Discount List', target: 'fees', subTab: 'discounts', permission: 'fees_collect' },
      { label: 'Old Student', target: 'students', subTab: 'directory', permission: 'students' },
      { label: 'ID Card', target: 'certificates', permission: 'certificates' },
      { label: 'Gate Pass', target: 'certificates', permission: 'certificates' },
      { label: 'Fee Card/Conveyance Pass', target: 'demand-slips', permission: ['fees_collect', 'reports'] },
      { label: 'Student Advance List', target: 'fees', subTab: 'overview', permission: ['fees_collect', 'reports'] },
      { label: 'Student List with Roll No', target: 'students', subTab: 'directory', permission: 'students' },
      { label: 'First Fee Student List', target: 'fees', subTab: 'collect', permission: 'fees_collect' },
      { label: 'All Student Advance List', target: 'fees', subTab: 'overview', permission: ['fees_collect', 'reports'] },
      { label: 'Check / Update Roll No.', target: 'students', subTab: 'class-roll', permission: 'students' },
      { label: 'Bonafide Certificate', target: 'certificates', permission: 'certificates' },
      { label: 'Student Remark List', target: 'students', subTab: 'directory', permission: 'students' },
    ],
  },
  {
    id: 'fee-section-group',
    title: 'Fee Section',
    icon: Banknote,
    subIconType: 'banknote',
    roles: ['admin', 'parent', 'student'],
    permission: ['fees_collect', 'fees_delete', 'reports', 'accounts', 'settings'],
    defaultTarget: 'fees',
    items: [
      { label: 'Receive Fee', target: 'fees', subTab: 'collect', permission: 'fees_collect' },
      { label: 'My Fee Receipt Book', target: 'report-receipts', permission: ['reports', 'fees_collect'] },
      { label: 'Fee Receipt Book All', target: 'report-receipts', permission: ['reports', 'fees_collect'] },
      { label: 'Fee Collection Report', target: 'fees', subTab: 'overview', permission: ['reports', 'fees_collect'] },
      { label: 'Fee Item Receipt Report', target: 'report-receipts', permission: ['reports', 'fees_collect'] },
      { label: 'Fee Setting', target: 'master-setup', subTab: 'fee-heads', permission: ['settings', 'fees_collect'] },
      { label: 'Fee Item', target: 'master-setup', subTab: 'fee-items', permission: ['settings', 'fees_collect'] },
      { label: 'Discounted Student List', target: 'fees', subTab: 'discounts', permission: 'fees_collect' },
      { label: 'Delete Fee Receipt', target: 'fees', subTab: 'delete-receipt', permission: 'fees_delete' },
      { label: 'Account Books', target: 'accounts', permission: 'accounts' },
    ],
  },
  {
    id: 'reports-group',
    title: 'Reports',
    icon: BarChart3,
    subIconType: 'dot',
    roles: ['admin', 'teacher', 'parent', 'student'],
    permission: ['reports', 'fees_collect', 'settings'],
    defaultTarget: 'fee-payment-status',
    items: [
      { label: 'Fee Payment Status', target: 'fee-payment-status', permission: 'reports' },
      { label: 'Class List', target: 'total-classes', permission: ['reports', 'students'] },
      { label: 'Fee Pending Report (Class wise)', target: 'class-pending-fee', permission: 'reports' },
      { label: 'Fee Pending Report (NEW)', target: 'class-pending-fee', permission: 'reports' },
      { label: 'Fee Pending Report (All Class)', target: 'all-class-report', permission: 'reports' },
      { label: 'Fee Pending Summary', target: 'class-pending-fee', permission: 'reports' },
      { label: 'Annual Collection Report', target: 'report-receipts', permission: 'reports' },
      { label: 'Transport Report', target: 'master-setup', subTab: 'fee-frequencies', permission: ['settings', 'reports'] },
      { label: 'Fee Demand Slip', target: 'demand-slips', permission: ['fees_collect', 'reports'] },
    ],
  },
  {
    id: 'exam-group',
    title: 'Exam Result System',
    icon: Anchor,
    subIconType: 'anchor',
    roles: ['admin', 'teacher', 'parent', 'student'],
    permission: 'exams',
    defaultTarget: 'examinations',
    items: [
      { label: '1: Subject', target: 'master-setup', subTab: 'subjects', permission: ['settings', 'exams'] },
      { label: '2: Exam Name', target: 'examinations', subTab: 'create', permission: 'exams' },
      { label: '3: Marking System', target: 'examinations', subTab: 'grading', permission: 'exams' },
      { label: '3 a: Set Examiner', target: 'examinations', subTab: 'marks', permission: 'exams' },
      { label: '4: Make/Edit Copy Checker', target: 'examinations', subTab: 'marks', permission: 'exams' },
      { label: '5: Add Exam Mark', target: 'examinations', subTab: 'marks', permission: 'exams' },
      { label: 'Excel / Teacher Marks Sync', target: 'examinations', subTab: 'excel-sync', permission: 'exams' },
      { label: '6: Add/Edit Activity Item', target: 'examinations', subTab: 'marks', permission: 'exams' },
      { label: '7: Make/Edit Final Result', target: 'examinations', subTab: 'results', permission: 'exams' },
      { label: 'Set/Edit Signature', target: 'examinations', subTab: 'admit-card', permission: 'exams' },
      { label: 'Set/Edit Grade by %', target: 'examinations', subTab: 'grading', permission: 'exams' },
      { label: 'Set/Edit Grading', target: 'examinations', subTab: 'grading', permission: 'exams' },
      { label: 'Set/Edit Exam Schedule', target: 'examinations', subTab: 'schedule', permission: 'exams' },
      { label: 'Exam Schedule PDF (4 / A4)', target: 'examinations', subTab: 'routine', permission: 'exams' },
      { label: 'Set Absent Text/Marks', target: 'examinations', subTab: 'grading', permission: 'exams' },
      { label: 'Exam Admit Card', target: 'examinations', subTab: 'admit-card', permission: 'exams' },
      { label: 'PRINT Desk Slip', target: 'examinations', subTab: 'desk-slip', permission: 'exams' },
      { label: 'PRINT OLD Results', target: 'examinations', subTab: 'results', permission: 'exams' },
      { label: 'Transfer Number : Best of 2 Ex...', target: 'examinations', subTab: 'results', permission: 'exams' },
    ],
  },
  {
    id: 'user-control-group',
    title: 'User Control',
    icon: UserCog,
    subIconType: 'dot',
    roles: ['admin'],
    permission: 'user_control',
    defaultTarget: 'user-control',
    items: [
      { label: 'Create New User', target: 'user-control', subTab: 'create', permission: 'user_control' },
      { label: 'Manage Users & Permissions', target: 'user-control', subTab: 'list', permission: 'user_control' },
      { label: 'Permission Matrix', target: 'user-control', subTab: 'permissions', permission: 'user_control' },
      { label: 'Deleted Data Record', target: 'user-control', subTab: 'deleted-records', permission: 'user_control' },
    ],
  },
  {
    id: 'software-setting-group',
    title: 'Software Setting',
    icon: Anchor,
    subIconType: 'anchor',
    roles: ['admin'],
    permission: ['settings', 'user_control', 'accounts'],
    defaultTarget: 'settings',
    items: [
      { label: 'User Control & Permissions', target: 'user-control', subTab: 'list', permission: 'user_control' },
      { label: 'Deleted Data Record', target: 'settings', subTab: 'deleted', permission: 'settings' },
      { label: 'School Master Record', target: 'settings', subTab: 'school', permission: 'settings' },
      { label: 'Class', target: 'master-setup', subTab: 'classes', permission: 'settings' },
      { label: 'Section', target: 'master-setup', subTab: 'sections', permission: 'settings' },
      { label: 'House', target: 'master-setup', subTab: 'classes', permission: 'settings' },
      { label: 'Title Image', target: 'settings', subTab: 'school', permission: 'settings' },
      { label: 'Caste Category', target: 'master-setup', subTab: 'classes', permission: 'settings' },
      { label: 'Discount Category', target: 'fees', subTab: 'discounts', permission: ['fees_collect', 'settings'] },
      { label: 'Caste', target: 'master-setup', subTab: 'classes', permission: 'settings' },
      { label: 'Religion', target: 'master-setup', subTab: 'classes', permission: 'settings' },
      { label: 'Transport Management', target: 'master-setup', subTab: 'fee-frequencies', permission: 'settings' },
      { label: 'Account Ledger', target: 'accounts', permission: 'accounts' },
      { label: 'Account Group', target: 'accounts', permission: 'accounts' },
      { label: 'Subject', target: 'master-setup', subTab: 'subjects', permission: ['settings', 'exams'] },
      { label: 'Set Holiday', target: 'master-setup', subTab: 'classes', permission: 'settings' },
    ],
  },
];

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'teacher', 'parent', 'student'] },
  { id: 'fee-payment-status', label: 'Fee Payment Status', icon: FileSpreadsheet, roles: ['admin', 'teacher', 'parent', 'student'], permission: 'reports' },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck, roles: ['admin', 'teacher', 'parent', 'student'], permission: 'attendance' },
  { id: 'staff', label: 'Staff & Payroll', icon: Users, roles: ['admin', 'teacher'], permission: 'staff_payroll' },
  { id: 'certificates', label: 'Certificates & Cards', icon: Award, roles: ['admin', 'parent', 'student'], permission: 'certificates' },
  { id: 'notices', label: 'Notice Board', icon: Megaphone, roles: ['admin', 'teacher', 'parent', 'student'], permission: 'notices' },
  { id: 'accounts', label: 'School Accounts', icon: Building2, roles: ['admin'], permission: 'accounts' },
  { id: 'user-control', label: 'User Control', icon: UserCog, roles: ['admin'], permission: 'user_control' },
  { id: 'settings', label: 'Settings & Backup', icon: Settings, roles: ['admin', 'teacher', 'parent', 'student'], permission: 'settings' },
];

export default function App() {
  const [marksSheetToken, setMarksSheetToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const tok = params.get('marksSheet');
    return tok && tok.trim() ? tok.trim() : null;
  });
  const [marksSheetSchoolId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const sid = params.get('schoolId');
    return sid && sid.trim() ? sid.trim() : null;
  });
  const [payLinkToken, setPayLinkToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const tok = params.get('pay');
    return tok && tok.trim() ? tok.trim() : null;
  });
  const [paymentReturnOrderId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const ord = params.get('paymentReturn') || params.get('order_id');
    return ord && ord.trim() ? ord.trim() : null;
  });
  const [paySchoolParam] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const sch = params.get('school') || params.get('schoolId');
    return sch && sch.trim() ? sch.trim() : null;
  });

  const [portalStatus, setPortalStatus] = useState<PortalStatus | null>(null);
  const [loginDefaultRole, setLoginDefaultRole] = useState<'admin' | 'teacher' | 'parent' | 'student'>(() => {
    const params = new URLSearchParams(window.location.search);
    const r = (params.get('role') || '').trim().toLowerCase();
    if (r === 'teacher' || r === 'parent' || r === 'student' || r === 'admin') {
      return r;
    }
    return 'admin';
  });
  const [publicView, setPublicView] = useState<'website' | 'login'>(() => {
    const params = new URLSearchParams(window.location.search);
    const portal = (params.get('portal') || '').trim().toLowerCase();
    const role = (params.get('role') || '').trim().toLowerCase();
    if (portal === 'website') return 'website';
    if (
      portal === 'login' ||
      portal === 'superadmin' ||
      params.get('superadmin') === '1' ||
      role === 'parent' ||
      role === 'teacher' ||
      role === 'student'
    ) {
      return 'login';
    }
    return 'website';
  });
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUserPublic | null>(null);
  const [superAdminReturnSession, setSuperAdminReturnSession] = useState<{
    token: string;
    user: AuthUserPublic;
  } | null>(null);
  const [erpData, setErpData] = useState<
    (Partial<ErpDatabase> & {
      feeSummaries?: StudentFeeSummary[];
      subscriptionMeta?: SchoolSubscriptionMeta;
    }) | null
  >(null);

  const [section, setSection] = useState<NavSection>('dashboard');
  const [studentSubTab, setStudentSubTab] = useState<string | undefined>(undefined);
  const [feeSubTab, setFeeSubTab] = useState<string | undefined>(undefined);
  const [examSubTab, setExamSubTab] = useState<string | undefined>(undefined);
  const [setupSubTab, setSetupSubTab] = useState<SetupSubTab | undefined>(undefined);
  const [userControlSubTab, setUserControlSubTab] = useState<string | undefined>(undefined);
  const [settingsSubTab, setSettingsSubTab] = useState<string | undefined>(undefined);
  const [ledgerStudentId, setLedgerStudentId] = useState<string | null>(null);
  const [activeSidebarItemKey, setActiveSidebarItemKey] = useState<string | null>(null);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<'classic' | 'emerald' | 'midnight' | 'sunset'>(() => {
    const saved = localStorage.getItem('dah_erp_theme_mode');
    return saved === 'emerald' || saved === 'midnight' || saved === 'sunset' ? saved : 'classic';
  });
  const [bgStyle, setBgStyle] = useState<DynamicBackgroundVariant>(() => {
    const saved = localStorage.getItem('dah_erp_bg_style');
    return saved === 'mesh' || saved === 'grid' || saved === 'clean' ? saved : 'aurora';
  });

  useEffect(() => {
    localStorage.setItem('dah_erp_theme_mode', themeMode);
  }, [themeMode]);

  useEffect(() => {
    localStorage.setItem('dah_erp_bg_style', bgStyle);
  }, [bgStyle]);

  const cycleBgStyle = () => {
    const order: DynamicBackgroundVariant[] = ['aurora', 'mesh', 'grid', 'clean'];
    const next = order[(order.indexOf(bgStyle) + 1) % order.length];
    setBgStyle(next);
  };
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subBillingLoading, setSubBillingLoading] = useState(false);
  const [subBillingError, setSubBillingError] = useState('');
  const [subBillingData, setSubBillingData] = useState<{
    subscriptionMeta: SchoolSubscriptionMeta;
    invoices: SaaSInvoiceRecord[];
  } | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [smartSearchOpen, setSmartSearchOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement | null>(null);
  const userMenuRef = useRef<HTMLDivElement | null>(null);
  const manualSignedOutRef = useRef(false);
  const activeTokenRef = useRef<string | null>(null);
  activeTokenRef.current = token;

  const [openGroupIds, setOpenGroupIds] = useState<Record<string, boolean>>({
    'reports-group': true,
    'fee-section-group': true,
    'student-group': false,
    'exam-group': false,
    'user-control-group': true,
    'software-setting-group': false,
  });

  const toggleGroup = (groupId: string) => {
    if (sidebarCollapsed) {
      setSidebarCollapsed(false);
    }
    setOpenGroupIds((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  };

  const loadPortalStatus = useCallback(async (schoolIdOrCode?: string) => {
    try {
      const target = schoolIdOrCode || detectRequestedSchoolFromBrowser();
      const qs = target ? `?school=${encodeURIComponent(target)}` : '';
      const status = await apiRequest<PortalStatus>(`/api/auth/status${qs}`);
      setPortalStatus(status);
    } catch (err) {
      console.error('Status check failed:', err);
    }
  }, []);

  useEffect(() => {
    loadPortalStatus();
  }, [loadPortalStatus]);

  useEffect(() => {
    const slug =
      portalStatus?.selectedSubdomain ||
      portalStatus?.selectedSchoolCode ||
      portalStatus?.selectedSchoolId;
    if (!slug) return;
    const params = new URLSearchParams(window.location.search);
    const urlRole = (params.get('role') || '').trim().toLowerCase();
    const manifestRole =
      urlRole === 'parent' || urlRole === 'teacher'
        ? urlRole
        : user?.role === 'parent' || user?.role === 'teacher'
        ? user.role
        : 'all';

    let manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!manifestLink) {
      manifestLink = document.createElement('link');
      manifestLink.rel = 'manifest';
      document.head.appendChild(manifestLink);
    }
    manifestLink.href = `/api/apps/${encodeURIComponent(slug)}/${manifestRole}/manifest.webmanifest`;

    const appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (appleIcon) {
      appleIcon.href = `/api/apps/${encodeURIComponent(slug)}/icon-512.png`;
    }
  }, [portalStatus?.selectedSubdomain, portalStatus?.selectedSchoolCode, portalStatus?.selectedSchoolId, user?.role]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setUserMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotifOpen(false);
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const loadErpState = useCallback(async (authToken: string) => {
    const state = await apiRequest<
      Partial<ErpDatabase> & {
        feeSummaries?: StudentFeeSummary[];
        subscriptionMeta?: SchoolSubscriptionMeta;
      }
    >('/api/erp/state', {}, authToken);
    setErpData(state);
  }, []);

  const resetSubTabStates = useCallback(() => {
    setStudentSubTab(undefined);
    setFeeSubTab(undefined);
    setExamSubTab(undefined);
    setSetupSubTab(undefined);
    setUserControlSubTab(undefined);
    setSettingsSubTab(undefined);
    setLedgerStudentId(null);
    setActiveSidebarItemKey(null);
  }, []);

  const handleAuthenticated = useCallback(async (newToken: string, authedUser: AuthUserPublic) => {
    manualSignedOutRef.current = false;
    setToken(newToken);
    setUser(authedUser);
    setSection('dashboard');
    resetSubTabStates();
    setUserMenuOpen(false);
    if (authedUser.role === 'super_admin') {
      setErpData(null);
      return;
    }
    setErpData(null);
    await loadErpState(newToken);
  }, [loadErpState, resetSubTabStates]);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(async (session) => {
      if (manualSignedOutRef.current || activeTokenRef.current) return;
      const email = session.user.email?.trim().toLowerCase() || '';
      if (email !== AUTHORIZED_SUPER_ADMIN_EMAIL) return;
      try {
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
        if (!manualSignedOutRef.current && !activeTokenRef.current) {
          await handleAuthenticated(res.token, res.user);
        }
      } catch {
        // Ignore auto-login errors on background session check
      }
    });
    return () => unsubscribe();
  }, [handleAuthenticated]);

  const handleImpersonateSchool = async (schoolToken: string, schoolUser: AuthUserPublic) => {
    if (token && user && user.role === 'super_admin') {
      setSuperAdminReturnSession({ token, user });
    }
    setErpData(null);
    resetSubTabStates();
    setToken(schoolToken);
    setUser(schoolUser);
    setSection('dashboard');
    setUserMenuOpen(false);
    await loadErpState(schoolToken);
  };

  const handleReturnToSuperAdmin = () => {
    if (!superAdminReturnSession) return;
    setToken(superAdminReturnSession.token);
    setUser(superAdminReturnSession.user);
    setSuperAdminReturnSession(null);
    setErpData(null);
    resetSubTabStates();
    setSection('dashboard');
    setUserMenuOpen(false);
    setMobileMenuOpen(false);
  };

  const handleSignOut = () => {
    manualSignedOutRef.current = true;
    void signOutGoogle();
    setToken(null);
    setUser(null);
    setSuperAdminReturnSession(null);
    setErpData(null);
    resetSubTabStates();
    setSubModalOpen(false);
    setSubBillingData(null);
    setSection('dashboard');
    setNotifOpen(false);
    setUserMenuOpen(false);
    setMobileMenuOpen(false);
    setGlobalSearch('');
    loadPortalStatus();
  };

  const openSubscriptionModal = async () => {
    if (!token || !user || user.role !== 'admin') return;
    setUserMenuOpen(false);
    setSubModalOpen(true);
    setSubBillingLoading(true);
    setSubBillingError('');
    try {
      const res = await apiRequest<{
        subscriptionMeta: SchoolSubscriptionMeta;
        invoices: SaaSInvoiceRecord[];
      }>('/api/school/subscription', {}, token);
      setSubBillingData(res);
    } catch (err: unknown) {
      setSubBillingError(err instanceof Error ? err.message : 'Unable to load subscription billing details.');
    } finally {
      setSubBillingLoading(false);
    }
  };

  const handleNavigate = (target: NavSection, subTab?: string, clickedKey?: string) => {
    setSection(target);
    setActiveSidebarItemKey(clickedKey || null);
    if (target === 'students') {
      setStudentSubTab(subTab);
    } else if (target === 'master-setup') {
      setSetupSubTab(subTab as SetupSubTab | undefined);
    } else if (target === 'examinations') {
      setExamSubTab(subTab);
    } else if (target === 'user-control') {
      setUserControlSubTab(subTab);
    } else if (target === 'settings') {
      setSettingsSubTab(subTab);
    } else {
      setFeeSubTab(subTab);
    }
    if (target !== 'fees') setLedgerStudentId(null);
    setMobileMenuOpen(false);
    setUserMenuOpen(false);
  };

  const isSidebarSubItemActive = (groupId: string, subItem: SubMenuItem): boolean => {
    if (section !== subItem.target) return false;
    if (activeSidebarItemKey) {
      return activeSidebarItemKey === `${groupId}::${subItem.label}`;
    }
    if (subItem.target === 'students') {
      return (subItem.subTab || 'directory') === (studentSubTab || 'directory');
    }
    if (subItem.target === 'examinations') {
      return (subItem.subTab || 'results') === (examSubTab || 'results');
    }
    if (subItem.target === 'fees') {
      return (subItem.subTab || 'overview') === (feeSubTab || 'overview');
    }
    if (subItem.target === 'master-setup') {
      return (subItem.subTab || 'classes') === (setupSubTab || 'classes');
    }
    if (subItem.target === 'user-control') {
      return (subItem.subTab || 'list') === (userControlSubTab || 'list');
    }
    if (subItem.target === 'settings') {
      return (subItem.subTab || 'backup') === (settingsSubTab || 'backup');
    }
    return false;
  };

  const handleOpenLedger = (studentId: string) => {
    setActiveSidebarItemKey(null);
    setLedgerStudentId(studentId);
    setFeeSubTab('ledger');
    setSection('fees');
  };

  const handleOpenCollectFee = (studentId: string) => {
    setActiveSidebarItemKey(null);
    setLedgerStudentId(studentId);
    setFeeSubTab('collect');
    setSection('fees');
  };

  const handleSmartSearchSelect = (match: SmartMatchItem) => {
    setSmartSearchOpen(false);
    if (match.type === 'Student' && match.targetSection === 'fees' && match.entityId) {
      handleOpenLedger(match.entityId);
      return;
    }
    handleNavigate(match.targetSection as NavSection, match.subTab);
  };

  const allowedNav = useMemo(() => {
    if (!user || user.role === 'super_admin') return [];
    const schoolRole = user.role;
    return NAV_ITEMS.filter((item) => {
      if (!item.roles.includes(schoolRole)) return false;
      if (schoolRole === 'parent' || schoolRole === 'student') return true;
      if (item.id === 'settings' && schoolRole !== 'admin') return true;
      return hasAnyClientPermission(user, item.permission);
    });
  }, [user]);

  const allowedGroups = useMemo(() => {
    if (!user || user.role === 'super_admin') return [];
    const schoolRole = user.role;
    const isPortalFamily = schoolRole === 'parent' || schoolRole === 'student';
    return MENU_GROUPS.filter((g) => g.roles.includes(schoolRole))
      .filter((g) => isPortalFamily || hasAnyClientPermission(user, g.permission))
      .map((g) => ({
        ...g,
        items: isPortalFamily
          ? g.items
          : g.items.filter((sub) => hasAnyClientPermission(user, sub.permission)),
      }))
      .filter((g) => g.items.length > 0);
  }, [user]);

  const searchMatches = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q || !erpData || !user) return [];
    const out: { label: string; sub: string; action: () => void }[] = [];
    const canViewStudents = user.role !== 'admin' || hasClientPermission(user, 'students');
    const canViewFeeReceipts =
      user.role !== 'admin' ||
      hasAnyClientPermission(user, ['fees_collect', 'fees_delete', 'reports']);

    if (canViewStudents || canViewFeeReceipts) {
      for (const s of erpData.Students || []) {
        if (s.name.toLowerCase().includes(q) || s.admissionNo.toLowerCase().includes(q)) {
          out.push({
            label: `${s.name} (${s.admissionNo})`,
            sub: `${s.className} · ${canViewFeeReceipts ? 'Fee Ledger' : 'Student Directory'}`,
            action: () => {
              setGlobalSearch('');
              if (user.role === 'teacher' || !canViewFeeReceipts) handleNavigate('students');
              else handleOpenLedger(s.id);
            },
          });
        }
      }
    }
    if (canViewFeeReceipts) {
      for (const c of erpData.FeeCollection || []) {
        if (c.receiptNo.toLowerCase().includes(q)) {
          out.push({
            label: `${c.receiptNo} — ${c.studentName}`,
            sub: `Fee Receipt · ₹${c.amountPaid}`,
            action: () => {
              setGlobalSearch('');
              handleNavigate('fees', 'received');
            },
          });
        }
      }
    }
    return out.slice(0, 6);
  }, [globalSearch, erpData, user]);

  const activeNavLabel = useMemo(() => {
    if (section === 'students') {
      if (studentSubTab === 'discontinued') return 'Discontinued / Discounted Students';
      if (studentSubTab === 'enquiries') return 'Online Admission Enquiries';
      if (studentSubTab === 'import-export') return 'Import / Export Students';
      if (studentSubTab === 'class-roll') return 'Class & Roll No Edit';
      if (studentSubTab === 'admit') return 'Student Admission';
      return 'Students & Directory';
    }
    if (section === 'fees' && feeSubTab === 'delete-receipt') return 'Delete Fee Receipt';
    if (section === 'user-control') return 'User Control & Permissions';
    if (section === 'fee-payment-status') return 'Fee Payment Status';
    if (section === 'demand-slips') return 'Fee Demand Slip';
    if (section === 'report-receipts') return 'Fee Receipt Book All';
    if (section === 'all-class-report') return 'Fee Pending Report (All Class)';
    if (section === 'class-pending-fee') return 'Fee Pending Report (Class wise)';
    if (section === 'total-classes') return 'Class List';
    const found = NAV_ITEMS.find((i) => i.id === section);
    return found?.label || 'Dashboard';
  }, [section, studentSubTab, feeSubTab]);

  if (payLinkToken) {
    return (
      <PublicFeePaymentView
        linkToken={payLinkToken}
        schoolParam={paySchoolParam || undefined}
        paymentReturnOrderId={paymentReturnOrderId || undefined}
        onExitToPortal={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('pay');
          url.searchParams.delete('paymentReturn');
          url.searchParams.delete('order_id');
          window.history.replaceState({}, '', url.pathname + url.search);
          setPayLinkToken(null);
        }}
      />
    );
  }

  if (marksSheetToken) {
    return (
      <TeacherMarksSheetPage
        shareToken={marksSheetToken}
        schoolId={marksSheetSchoolId}
        onExitToPortal={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('marksSheet');
          url.searchParams.delete('schoolId');
          window.history.replaceState({}, '', url.pathname + url.search);
          setMarksSheetToken(null);
        }}
      />
    );
  }

  if (!portalStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
        Initializing EduCloud Multi-School SaaS ERP...
      </div>
    );
  }

  if (token && user && user.role === 'super_admin') {
    return (
      <SuperAdminView
        token={token}
        user={user}
        onSignOut={handleSignOut}
        onImpersonateSchool={handleImpersonateSchool}
      />
    );
  }

  if (!token || !user || !erpData) {
    if (publicView === 'website') {
      return (
        <SchoolWebsiteView
          status={portalStatus}
          onSelectSchool={(schoolIdOrCode) => {
            syncBrowserSchoolParam(schoolIdOrCode);
            loadPortalStatus(schoolIdOrCode);
          }}
          onOpenLogin={(defaultRole = 'admin') => {
            setLoginDefaultRole(defaultRole);
            setPublicView('login');
          }}
        />
      );
    }
    return (
      <LoginView
        status={portalStatus}
        initialRole={loginDefaultRole}
        onAuthenticated={handleAuthenticated}
        onRefreshStatus={loadPortalStatus}
        onBackToWebsite={() => setPublicView('website')}
      />
    );
  }

  const activeSchoolName = erpData.Settings?.schoolName || user.schoolName || portalStatus.schoolName;
  const activeSchoolAddress = erpData.Settings?.address || portalStatus.address;
  const subMeta = erpData.subscriptionMeta;

  const themeClasses = {
    classic: {
      sidebar: 'bg-slate-900 text-slate-100',
      header: 'bg-white/95 text-slate-900 border-slate-200',
      main: 'bg-slate-50 text-slate-900',
      accent: 'bg-blue-700 hover:bg-blue-800 text-white',
    },
    emerald: {
      sidebar: 'bg-emerald-950 text-emerald-50',
      header: 'bg-emerald-50/95 text-emerald-950 border-emerald-200',
      main: 'bg-emerald-50/30 text-emerald-950',
      accent: 'bg-emerald-700 hover:bg-emerald-800 text-white',
    },
    midnight: {
      sidebar: 'bg-zinc-950 text-zinc-100',
      header: 'bg-zinc-900/95 text-zinc-100 border-zinc-800',
      main: 'bg-zinc-900 text-zinc-100',
      accent: 'bg-violet-600 hover:bg-violet-700 text-white',
    },
    sunset: {
      sidebar: 'bg-stone-900 text-stone-100',
      header: 'bg-amber-50/95 text-stone-900 border-amber-200',
      main: 'bg-amber-50/30 text-stone-900',
      accent: 'bg-amber-600 hover:bg-amber-700 text-white',
    },
  }[themeMode];

  return (
    <div className={`app-shell min-h-screen flex ${themeClasses.main}`}>
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col shrink-0 transition-[width] duration-200 ${
          themeClasses.sidebar
        } ${sidebarCollapsed ? 'w-[72px]' : 'w-[252px]'}`}
      >
        <div className="h-16 px-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={getSchoolLogoUrl(erpData?.Settings)}
              alt={`${activeSchoolName} Logo`}
              className="h-9 w-auto max-w-[46px] rounded bg-white p-0.5 object-contain shrink-0"
              referrerPolicy="no-referrer"
            />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="font-display text-sm font-bold text-white truncate">
                  {activeSchoolName}
                </div>
                <div className="text-[11px] text-slate-400 truncate">{activeSchoolAddress}</div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-1.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white shrink-0"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-2 space-y-1 overflow-y-auto">
          {/* Collapsed Mode */}
          {sidebarCollapsed ? (
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                title="Dashboard"
                className={`w-full flex items-center justify-center p-2 rounded-lg text-xs font-medium transition-colors ${
                  section === 'dashboard'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" />
              </button>

              {allowedGroups.map((g) => {
                const Icon = g.icon;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setSidebarCollapsed(false);
                      setOpenGroupIds((prev) => ({ ...prev, [g.id]: true }));
                    }}
                    title={g.title}
                    className="w-full flex items-center justify-center p-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                  </button>
                );
              })}

              <div className="border-t border-slate-800 my-1.5" />

              {allowedNav
                .filter((item) => item.id !== 'dashboard' && item.id !== 'fee-payment-status')
                .map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      title={item.label}
                      className={`w-full flex items-center justify-center p-2 rounded-lg text-xs font-medium transition-colors ${
                        active
                          ? 'bg-blue-700 text-white'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                    </button>
                  );
                })}
            </div>
          ) : (
            /* Expanded Mode */
            <div className="space-y-0.5 pb-4">
              {/* Dashboard */}
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  section === 'dashboard'
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <LayoutDashboard className="w-4 h-4 shrink-0 text-slate-300" />
                <span className="truncate">Dashboard</span>
              </button>

              {/* 5 Dropdown Menu Groups from Screenshots */}
              {allowedGroups.map((group) => {
                const Icon = group.icon;
                const isOpen = Boolean(openGroupIds[group.id]);

                return (
                  <div key={group.id} className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                        isOpen
                          ? 'bg-slate-800/90 text-white'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{group.title}</span>
                      </div>
                      {isOpen ? (
                        <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="mt-0.5 ml-2 pl-2 border-l border-slate-800 space-y-0.5">
                        {group.items.map((subItem, idx) => {
                          const itemKey = `${group.id}::${subItem.label}`;
                          const active = isSidebarSubItemActive(group.id, subItem);
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleNavigate(subItem.target, subItem.subTab, itemKey)}
                              className={`w-full flex items-center gap-2 px-2 py-1 rounded text-[11px] text-left transition-colors truncate ${
                                active
                                  ? 'bg-blue-700 text-white font-medium'
                                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                              }`}
                            >
                              {group.subIconType === 'anchor' && (
                                <Anchor className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                              )}
                              {group.subIconType === 'banknote' && (
                                <Banknote className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                              )}
                              {group.subIconType === 'card' && (
                                <CreditCard className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                              )}
                              {group.subIconType === 'dot' && (
                                <span className="w-1 h-1 rounded-full bg-slate-400 shrink-0" />
                              )}
                              <span className="truncate">{subItem.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="border-t border-slate-800 my-1 pt-1">
                <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Operations
                </div>
                {allowedNav
                  .filter((item) => item.id !== 'dashboard' && item.id !== 'fee-payment-status')
                  .map((item) => {
                    const Icon = item.icon;
                    const active = section === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNavigate(item.id)}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                          active
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0 text-slate-300" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2">
          {!sidebarCollapsed && (
            <div className="px-2 text-[11px] text-slate-400 truncate">
              <div className="font-semibold text-slate-200 truncate">{user.displayName}</div>
              <div className="text-[10px] text-slate-400 uppercase tracking-wide">
                {user.isMainAdmin ? 'Main Admin' : user.role}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            title="Log Out"
            className="w-full flex items-center justify-center sm:justify-start gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold bg-rose-600/15 text-rose-300 hover:bg-rose-600 hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Log Out</span>}
          </button>
          {!sidebarCollapsed && (
            <div className="px-2 pt-1 border-t border-slate-800/60 flex items-center justify-between text-[10px] text-slate-500 font-mono">
              <span>ERP Version 1.0</span>
              <span className="text-emerald-400 font-semibold">● Core v1.0.4</span>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-slate-900 text-white flex flex-col h-full">
            <div className="h-14 px-4 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={getSchoolLogoUrl(erpData?.Settings)}
                  alt={`${activeSchoolName} Logo`}
                  className="h-8 w-auto max-w-[40px] rounded bg-white p-0.5 object-contain shrink-0"
                  referrerPolicy="no-referrer"
                />
                <span className="font-display font-bold text-sm truncate pr-2">{activeSchoolName}</span>
              </div>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium ${
                  section === 'dashboard' ? 'bg-blue-700 text-white' : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                <span>Dashboard</span>
              </button>

              {allowedGroups.map((group) => {
                const Icon = group.icon;
                const isOpen = Boolean(openGroupIds[group.id]);
                return (
                  <div key={group.id} className="pt-1">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
                    >
                      <div className="flex items-center gap-2">
                        <Icon className="w-4 h-4 text-slate-400" />
                        <span>{group.title}</span>
                      </div>
                      {isOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="ml-3 pl-2 border-l border-slate-800 space-y-0.5 mt-0.5">
                        {group.items.map((sub, sIdx) => {
                          const itemKey = `${group.id}::${sub.label}`;
                          const active = isSidebarSubItemActive(group.id, sub);
                          return (
                          <button
                            key={sIdx}
                            type="button"
                            onClick={() => handleNavigate(sub.target, sub.subTab, itemKey)}
                            className={`w-full text-left py-1 px-2 rounded text-[11px] truncate block ${
                              active
                                ? 'bg-blue-700 text-white font-medium'
                                : 'text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            {sub.label}
                          </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="border-t border-slate-800 my-2 pt-1">
                {allowedNav
                  .filter((item) => item.id !== 'dashboard' && item.id !== 'fee-payment-status')
                  .map((item) => {
                    const Icon = item.icon;
                    const active = section === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNavigate(item.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium ${
                          active ? 'bg-blue-700 text-white' : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
              </div>
            </nav>
            <div className="p-3 border-t border-slate-800 space-y-2">
              <div className="px-2 text-[11px] text-slate-400 truncate">
                {user.displayName} · {user.isMainAdmin ? 'MAIN ADMIN' : user.role.toUpperCase()}
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-rose-600/20 text-rose-300 hover:bg-rose-600 hover:text-white transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Log Out</span>
              </button>
            </div>
          </div>
          <div className="flex-1 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="app-main-col relative flex-1 flex flex-col min-w-0 overflow-x-clip">
        <DynamicBackground theme={themeMode} variant={bgStyle} />

        {superAdminReturnSession && (
          <div className="no-print relative z-30 bg-amber-500 text-slate-950 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <div className="flex items-center gap-2">
              <Crown className="w-4 h-4 shrink-0" />
              <span>
                Super Admin Session Active — Managing <strong>{activeSchoolName}</strong> ({user.schoolId})
              </span>
            </div>
            <button
              type="button"
              onClick={handleReturnToSuperAdmin}
              className="px-3 py-1 rounded bg-slate-900 text-white hover:bg-slate-800 text-[11px] font-semibold"
            >
              Return to Super Admin Console
            </button>
          </div>
        )}

        {/* Top Bar */}
        <header className="no-print h-16 bg-white/90 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0 flex items-center gap-2.5 flex-1">
              <h1 className="font-display text-base font-bold text-slate-900 truncate">
                {activeNavLabel}
              </h1>
              <span className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 text-blue-900 border border-blue-200 text-[10px] font-bold tracking-tight shrink-0 font-mono">
                ERP v1.0
              </span>
              <button
                type="button"
                onClick={() => handleNavigate('settings', 'session')}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-xs font-semibold shadow-2xs transition-colors shrink-0 cursor-pointer"
                title="Active Academic Session — Click to open Session Settings"
              >
                <Calendar className="w-3.5 h-3.5 text-amber-600" />
                <span>Session: {erpData.Settings?.session || '2026–2027'}</span>
              </button>
              {subMeta && user.role === 'admin' && (
                <button
                  type="button"
                  onClick={openSubscriptionModal}
                  className={`hidden 2xl:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-85 ${
                    subMeta.subscriptionStatus === 'Active'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : subMeta.subscriptionStatus === 'Trial'
                      ? 'bg-sky-50 border-sky-200 text-sky-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                  title={`Click to view student-wise SaaS billing & invoices (valid until ${subMeta.expiryDate})`}
                >
                  <span>{subMeta.planName}</span>
                  <span>·</span>
                  <span>{subMeta.activeStudents} Stu</span>
                  {subMeta.pricingMode === 'Per-Student' && (
                    <>
                      <span>·</span>
                      <span>
                        {formatINR(subMeta.perStudentRate)}/stu ({formatINR(subMeta.estimatedCycleFee)}/
                        {subMeta.billingCycle === 'Yearly' ? 'yr' : 'mo'})
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Search & Notifications & User */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative hidden md:flex items-center w-60 lg:w-72 shrink-0 border border-slate-300 rounded-lg bg-white focus-within:ring-2 focus-within:ring-blue-600 focus-within:border-blue-600">
              <Search className="w-3.5 h-3.5 text-slate-400 ml-2.5 shrink-0 pointer-events-none" />
              <input
                type="text"
                placeholder="Search student, adm no, receipt..."
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                className="flex-1 min-w-0 px-2 py-1.5 text-xs bg-transparent focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSmartSearchOpen(true)}
                className="mr-1 px-2 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-semibold hover:bg-blue-100 whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                title="Smart Semantic & Multimodal Search (Text, Image, Audio)"
              >
                <Sparkles className="w-3 h-3" />
                <span>AI Match</span>
              </button>
              {!smartSearchOpen && searchMatches.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden z-40">
                  {searchMatches.map((m, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={m.action}
                      className="w-full text-left px-3 py-2 hover:bg-slate-50 border-b border-slate-100 last:border-none"
                    >
                      <div className="text-xs font-semibold text-slate-900">{m.label}</div>
                      <div className="text-[11px] text-slate-500">{m.sub}</div>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setSmartSearchOpen(true);
                    }}
                    className="w-full text-left px-3 py-2 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-700 flex items-center gap-1.5 border-t border-blue-100"
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Deep AI Match for &ldquo;{globalSearch.trim()}&rdquo;</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSmartSearchOpen(true)}
              className="md:hidden flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 text-xs font-semibold hover:bg-blue-100 whitespace-nowrap shrink-0"
              title="Smart Semantic & Multimodal Search (Text, Image, Audio)"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Smart Match</span>
            </button>

            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setNotifOpen((o) => !o);
                }}
                className="p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                title="Notifications & Notices"
              >
                <Bell className="w-4 h-4" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-lg shadow-lg z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">School Notices</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        handleNavigate('notices');
                      }}
                      className="text-[11px] font-medium text-blue-700 hover:underline"
                    >
                      View All
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                    {(erpData.Notices || []).slice(0, 4).map((n) => (
                      <div key={n.id} className="px-4 py-2.5 text-xs">
                        <div className="font-semibold text-slate-900">{n.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{n.body}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {user.role === 'admin' && hasAnyClientPermission(user, ['fees_collect', 'reports']) && (
              <button
                type="button"
                onClick={() => handleNavigate('demand-slips')}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Demand Slips</span>
              </button>
            )}

            {/* Theme & Dynamic Background Switcher */}
            <div className="hidden sm:flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
              {(
                [
                  ['classic', 'Classic Blue'],
                  ['emerald', 'Emerald Green'],
                  ['midnight', 'Midnight Dark'],
                  ['sunset', 'Sunset Warm'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setThemeMode(key)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold transition-all ${
                    themeMode === key
                      ? 'bg-blue-700 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                  title={`Switch to ${label} Theme`}
                >
                  {label.split(' ')[0]}
                </button>
              ))}
              <span className="h-4 w-px bg-slate-300 mx-0.5" aria-hidden="true" />
              <button
                type="button"
                onClick={cycleBgStyle}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                  bgStyle === 'clean'
                    ? 'text-slate-600 hover:bg-white/60'
                    : 'bg-white text-blue-700 shadow-2xs border border-blue-200'
                }`}
                title="Cycle Dynamic Background (Aurora → Mesh → Grid → Clean)"
              >
                <Palette className="w-3 h-3" />
                <span className="capitalize">{bgStyle}</span>
              </button>
            </div>

            {/* PWA Install Button for Android/Mobile */}
            <PWAInstallButton variant="header" schoolName={activeSchoolName} />

            {/* Account & Log Out Dropdown Menu */}
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  setUserMenuOpen((o) => !o);
                }}
                className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors"
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
              >
                <span className="w-7 h-7 rounded-md bg-blue-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {(user.displayName || user.username || 'U').trim().charAt(0).toUpperCase()}
                </span>
                <div className="hidden sm:block text-left min-w-0 max-w-[140px]">
                  <div className="text-xs font-semibold text-slate-900 truncate leading-tight">
                    {user.displayName}
                  </div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-wide leading-tight">
                    {user.isMainAdmin ? 'Main Admin' : user.role === 'admin' ? 'Sub-Admin' : user.role}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>

              {userMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 bg-white border border-slate-200 rounded-lg shadow-lg z-40 overflow-hidden"
                >
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
                    <div className="text-xs font-bold text-slate-900 truncate">{user.displayName}</div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">{user.username}</div>
                    <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-semibold">
                      <ShieldCheck className="w-3 h-3" />
                      <span>
                        {user.isMainAdmin
                          ? 'Main Administrator'
                          : user.role === 'admin'
                            ? 'Sub-Admin Operator'
                            : `${user.role.charAt(0).toUpperCase()}${user.role.slice(1)} Portal`}
                      </span>
                    </div>
                  </div>

                  <div className="py-1">
                    {user.role === 'admin' && hasClientPermission(user, 'user_control') && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleNavigate('user-control', 'list')}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 text-left"
                      >
                        <UserCog className="w-3.5 h-3.5 text-slate-500" />
                        <span>User Control &amp; Permissions</span>
                      </button>
                    )}

                    {user.role === 'admin' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={openSubscriptionModal}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 text-left"
                      >
                        <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                        <span>SaaS Plan &amp; Student Billing</span>
                      </button>
                    )}

                    {(user.role !== 'admin' || hasClientPermission(user, 'settings')) && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleNavigate('settings')}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 text-left"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                        <span>Password &amp; Settings</span>
                      </button>
                    )}

                    <div className="my-1 border-t border-slate-100" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleSignOut}
                      className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 text-left"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Log Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="relative z-10 flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {section === 'dashboard' && (
            <DashboardView
              user={user}
              data={erpData}
              token={token}
              onStateUpdate={setErpData}
              onNavigate={handleNavigate}
            />
          )}
          {section === 'students' && (
            <StudentsView
              user={user}
              data={erpData}
              token={token}
              initialSubTab={studentSubTab}
              onStateUpdate={setErpData}
              onOpenLedger={user.role !== 'teacher' ? handleOpenLedger : undefined}
              onCollectFee={
                user.role === 'admin' && hasClientPermission(user, 'fees_collect')
                  ? handleOpenCollectFee
                  : undefined
              }
            />
          )}
          {section === 'fees' && (
            <FeesView
              user={user}
              data={erpData}
              token={token}
              initialSubTab={feeSubTab}
              initialStudentId={ledgerStudentId}
              onStateUpdate={setErpData}
              onOpenSetup={(sub) => handleNavigate('master-setup', sub)}
            />
          )}
          {section === 'demand-slips' && <DemandSlipsView data={erpData} />}
          {section === 'fee-payment-status' && (
            <FeePaymentStatusView
              user={user}
              data={erpData}
              onNavigate={handleNavigate}
              onOpenLedger={handleOpenLedger}
            />
          )}
          {(section === 'report-receipts' ||
            section === 'all-class-report' ||
            section === 'class-pending-fee' ||
            section === 'total-classes') && (
            <ReportsView
              mode={section}
              user={user}
              data={erpData}
              token={token}
              onStateUpdate={setErpData}
              onNavigate={handleNavigate}
              onOpenLedger={handleOpenLedger}
            />
          )}
          {section === 'master-setup' &&
            user.role === 'admin' &&
            hasAnyClientPermission(user, ['settings', 'fees_collect', 'exams']) && (
              <MasterSetupView
                data={erpData}
                token={token}
                initialTab={setupSubTab}
                onStateUpdate={setErpData}
              />
            )}
          {section === 'attendance' && (
            <AttendanceView user={user} data={erpData} token={token} onStateUpdate={setErpData} />
          )}
          {section === 'examinations' && (
            <ExaminationsView
              user={user}
              data={erpData}
              token={token}
              initialSubTab={examSubTab}
              onStateUpdate={setErpData}
            />
          )}
          {section === 'staff' && (
            <StaffView user={user} data={erpData} token={token} onStateUpdate={setErpData} />
          )}
          {section === 'certificates' && (
            <CertificatesView user={user} data={erpData} token={token} onStateUpdate={setErpData} />
          )}
          {section === 'notices' && (
            <NoticesView user={user} data={erpData} token={token} onStateUpdate={setErpData} />
          )}
          {section === 'accounts' && hasClientPermission(user, 'accounts') && (
            <AccountsView data={erpData} token={token} onStateUpdate={setErpData} />
          )}
          {section === 'user-control' && user.role === 'admin' && (
            <UserControlView
              user={user}
              data={erpData}
              token={token}
              initialSubTab={userControlSubTab}
              onStateUpdate={setErpData}
            />
          )}
          {section === 'settings' && (
            <SettingsAndBackupView
              user={user}
              data={erpData}
              token={token}
              initialSubTab={settingsSubTab}
              onStateUpdate={setErpData}
            />
          )}
        </main>
      </div>

      {/* School Admin: Student-Wise SaaS Subscription & Billing Modal */}
      {subModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full p-6 my-8 shadow-xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Subscription &amp; Total Student-Wise SaaS Billing
                </h3>
                <p className="text-xs text-slate-500">
                  {activeSchoolName} · Tenant {user.schoolId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {subBillingLoading && (
              <div className="py-8 text-center text-xs text-slate-500">
                Loading student-wise subscription summary...
              </div>
            )}

            {subBillingError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {subBillingError}
              </div>
            )}

            {!subBillingLoading && (subBillingData?.subscriptionMeta || subMeta) && (
              <>
                {(() => {
                  const meta = subBillingData?.subscriptionMeta || subMeta!;
                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-[11px] text-slate-500">Active Plan</div>
                        <div className="text-xs font-bold text-slate-900 mt-0.5">{meta.planName}</div>
                        <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                          {meta.subscriptionStatus} ({meta.billingCycle})
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-[11px] text-slate-500">Active Students</div>
                        <div className="text-sm font-bold text-slate-900 mt-0.5">
                          {meta.activeStudents} / {meta.maxStudents}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Staff: {meta.activeStaff} / {meta.maxStaff}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-[11px] text-slate-500">Student-Wise Rate</div>
                        <div className="text-xs font-bold text-slate-900 mt-0.5">
                          {meta.pricingMode === 'Per-Student'
                            ? `${formatINR(meta.perStudentRate)} / student`
                            : 'Flat Plan Rate'}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {formatINR(meta.perStudentMonthlyPrice)}/mo · {formatINR(meta.perStudentYearlyPrice)}/yr
                        </div>
                      </div>
                      <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                        <div className="text-[11px] text-emerald-700">Estimated Cycle Fee</div>
                        <div className="text-sm font-bold text-emerald-900 mt-0.5">
                          {formatINR(meta.estimatedCycleFee)}
                        </div>
                        <div className="text-[11px] text-emerald-700 mt-0.5">
                          Valid till {formatDateIN(meta.expiryDate)}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <h4 className="text-xs font-bold text-slate-800 mb-2">School SaaS Billing Invoices</h4>
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-800 text-white text-[11px]">
                          <th className="py-2 px-3">Invoice #</th>
                          <th className="py-2 px-3">Plan &amp; Calculation</th>
                          <th className="py-2 px-3">Period</th>
                          <th className="py-2 px-3 text-right">Amount</th>
                          <th className="py-2 px-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {(subBillingData?.invoices || []).map((inv) => (
                          <tr key={inv.id}>
                            <td className="py-2 px-3 font-mono font-bold">#{inv.invoiceNo}</td>
                            <td className="py-2 px-3">
                              <div className="font-semibold text-slate-900">
                                {inv.planName} ({inv.billingCycle})
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {inv.pricingMode === 'Per-Student' && inv.billedStudentsCount
                                  ? `${inv.billedStudentsCount} Students × ${formatINR(inv.perStudentRate || 0)}`
                                  : 'Flat Plan Rate'}
                              </div>
                            </td>
                            <td className="py-2 px-3 text-[11px] text-slate-600 whitespace-nowrap">
                              {formatDateIN(inv.periodStart)} → {formatDateIN(inv.periodEnd)}
                            </td>
                            <td className="py-2 px-3 text-right font-bold">{formatINR(inv.netAmount)}</td>
                            <td className="py-2 px-3">
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                  inv.status === 'Paid'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {inv.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                        {(subBillingData?.invoices || []).length === 0 && (
                          <tr>
                            <td colSpan={5} className="py-4 text-center text-slate-500">
                              No SaaS invoices issued yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {smartSearchOpen && (
        <SmartSearchModal
          open={smartSearchOpen}
          token={token}
          initialQuery={globalSearch}
          onClose={() => setSmartSearchOpen(false)}
          onSelectMatch={handleSmartSearchSelect}
        />
      )}

      {/* PWA Network Offline Detection */}
      <OfflineIndicator />
    </div>
  );
}
