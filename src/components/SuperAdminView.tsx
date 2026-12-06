import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Ban,
  Building2,
  CheckCircle2,
  Copy,
  Crown,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  IndianRupee,
  Layers,
  LayoutDashboard,
  Link2,
  LogOut,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  AuthUserPublic,
  BillingCycle,
  PricingMode,
  SaaSInvoiceRecord,
  SaaSPlan,
  SaaSRegistry,
  SubscriptionStatus,
  TenantSchoolRecord,
} from '../types/erp';
import { amountInWordsINR, apiRequest, formatDateIN, formatINR } from '../utils/format';
import { optimizeImageFileToDataUrl } from '../utils/schoolLogo';
import { buildSchoolPortalLinks, slugifySubdomainDraft } from '../utils/subdomain';
import { PrintToolbar } from './PrintToolbar';
import { PlayStorePublisherView } from './PlayStorePublisherView';

interface SuperAdminDashboardResponse {
  registry: SaaSRegistry;
  schoolUsage: Record<
    string,
    { activeStudents: number; activeStaff: number; estimatedMonthlyFee?: number }
  >;
  stats: {
    totalSchools: number;
    activeSchools: number;
    trialSchools: number;
    expiringSoonSchools: number;
    expiredSchools: number;
    suspendedSchools: number;
    totalRevenue: number;
    mrr: number;
    pendingInvoicesAmount: number;
    totalHostedStudents: number;
    totalHostedStaff: number;
  };
}

interface SuperAdminViewProps {
  token: string;
  user: AuthUserPublic;
  onSignOut: () => void;
  onImpersonateSchool: (schoolToken: string, schoolUser: AuthUserPublic) => Promise<void>;
}

type SuperAdminTab = 'overview' | 'schools' | 'plans' | 'invoices' | 'playstore';

const STATUS_BADGE_MAP: Record<SubscriptionStatus, string> = {
  Active: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Trial: 'bg-sky-100 text-sky-800 border-sky-200',
  'Expiring Soon': 'bg-amber-100 text-amber-800 border-amber-200',
  Expired: 'bg-rose-100 text-rose-800 border-rose-200',
  Suspended: 'bg-slate-200 text-slate-700 border-slate-300',
};

export const SuperAdminView: React.FC<SuperAdminViewProps> = ({
  token,
  user,
  onSignOut,
  onImpersonateSchool,
}) => {
  const [tab, setTab] = useState<SuperAdminTab>('overview');
  const [data, setData] = useState<SuperAdminDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [schoolSearch, setSchoolSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [invoiceFilter, setInvoiceFilter] = useState<'ALL' | 'Paid' | 'Pending'>('ALL');

  // Sell / Onboard New School Modal
  const [sellOpen, setSellOpen] = useState(false);
  const [sellSubdomainTouched, setSellSubdomainTouched] = useState(false);
  const [sellForm, setSellForm] = useState({
    name: '',
    code: '',
    subdomain: '',
    address: '',
    phone: '',
    email: '',
    principalName: '',
    session: '2026–2027',
    udiseCode: '',
    planId: 'PLN-GROWTH',
    billingCycle: 'Yearly' as BillingCycle,
    pricingMode: 'Per-Student' as PricingMode,
    expectedStudents: 100,
    customPerStudentRate: '',
    paymentMode: 'UPI' as 'UPI' | 'Bank Transfer' | 'Cash' | 'Card' | 'Online',
    transactionRef: '',
    discount: 0,
    adminUsername: '',
    adminDisplayName: '',
    adminMobile: '',
    adminPassword: '',
  });

  // Assign / Update School Subdomain Modal & Platform Domain Config
  const [subdomainTarget, setSubdomainTarget] = useState<TenantSchoolRecord | null>(null);
  const [subdomainDraft, setSubdomainDraft] = useState('');
  const [platformDomainDraft, setPlatformDomainDraft] = useState('educlouderp.in');
  const [editingPlatformDomain, setEditingPlatformDomain] = useState(false);

  // Title Images Modal state
  const [titleImageTarget, setTitleImageTarget] = useState<TenantSchoolRecord | null>(null);
  const [largeTitleImageDraft, setLargeTitleImageDraft] = useState('');
  const [smallTitleImageDraft, setSmallTitleImageDraft] = useState('');
  const [confirmUpdateTitle, setConfirmUpdateTitle] = useState(false);
  const [updatingTitleImages, setUpdatingTitleImages] = useState(false);

  const handleUpdateTitleImages = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleImageTarget) return;
    if (!confirmUpdateTitle) {
      setError('Please check "Confirm... Update Title" to proceed.');
      return;
    }
    setUpdatingTitleImages(true);
    setError('');
    try {
      await apiRequest(`/api/super-admin/schools/${encodeURIComponent(titleImageTarget.id)}/title-images`, {
        method: 'PATCH',
        body: JSON.stringify({
          largeTitleImage: largeTitleImageDraft,
          smallTitleImage: smallTitleImageDraft,
        }),
      }, token);
      setNotice(`Successfully updated title images for ${titleImageTarget.name}.`);
      setTitleImageTarget(null);
      await loadDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update title images.');
    } finally {
      setUpdatingTitleImages(false);
    }
  };

  // Renew / Upgrade / Student-Wise Bill Modal
  const [renewTarget, setRenewTarget] = useState<TenantSchoolRecord | null>(null);
  const [renewForm, setRenewForm] = useState({
    planId: '',
    billingCycle: 'Yearly' as BillingCycle,
    pricingMode: 'Per-Student' as PricingMode,
    billableStudents: 1,
    customPerStudentRate: '',
    invoiceStatus: 'Paid' as 'Paid' | 'Pending',
    paymentMode: 'UPI' as 'UPI' | 'Bank Transfer' | 'Cash' | 'Card' | 'Online',
    transactionRef: '',
    discount: 0,
    notes: '',
  });

  // Delete School Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<TenantSchoolRecord | null>(null);

  // Plan Editor Modal
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planForm, setPlanForm] = useState({
    name: '',
    tagline: '',
    pricingMode: 'Per-Student' as PricingMode,
    perStudentMonthlyPrice: 15,
    perStudentYearlyPrice: 150,
    monthlyPrice: 999,
    yearlyPrice: 9990,
    maxStudents: 250,
    maxStaff: 25,
    featuresText: '',
    popular: false,
    active: true,
  });

  // Printable SaaS Invoice Modal
  const [viewInvoice, setViewInvoice] = useState<SaaSInvoiceRecord | null>(null);
  const invoicePrintRef = useRef<HTMLDivElement | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<SuperAdminDashboardResponse>(
        '/api/super-admin/dashboard',
        {},
        token
      );
      setData(res);
      setPlatformDomainDraft(res.registry.platformDomain || 'educlouderp.in');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load SaaS Super Admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const platformDomain = data?.registry.platformDomain || 'educlouderp.in';
  const plans = data?.registry.Plans || [];
  const schools = data?.registry.Schools || [];
  const invoices = data?.registry.Invoices || [];
  const usageMap = data?.schoolUsage || {};

  const filteredSchools = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    return schools.filter((s) => {
      if (statusFilter !== 'ALL' && s.subscriptionStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.principalName.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
      );
    });
  }, [schools, schoolSearch, statusFilter]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => invoiceFilter === 'ALL' || inv.status === invoiceFilter);
  }, [invoices, invoiceFilter]);

  const selectedSellPlan = useMemo(
    () => plans.find((p) => p.id === sellForm.planId) || plans[0],
    [plans, sellForm.planId]
  );

  const sellDefaultRate = useMemo(() => {
    if (!selectedSellPlan) return 0;
    if (sellForm.billingCycle === 'Trial') return 0;
    return sellForm.billingCycle === 'Yearly'
      ? selectedSellPlan.perStudentYearlyPrice ?? 150
      : selectedSellPlan.perStudentMonthlyPrice ?? 15;
  }, [selectedSellPlan, sellForm.billingCycle]);

  const sellEffectiveRate = useMemo(() => {
    if (sellForm.billingCycle === 'Trial' || sellForm.pricingMode !== 'Per-Student') return 0;
    if (sellForm.customPerStudentRate.trim() !== '') {
      return Math.max(0, Number(sellForm.customPerStudentRate) || 0);
    }
    return sellDefaultRate;
  }, [sellForm.billingCycle, sellForm.pricingMode, sellForm.customPerStudentRate, sellDefaultRate]);

  const sellRawAmount = useMemo(() => {
    if (!selectedSellPlan || sellForm.billingCycle === 'Trial') return 0;
    if (sellForm.pricingMode === 'Per-Student') {
      const stu = Math.max(1, Math.trunc(Number(sellForm.expectedStudents || 1)));
      return stu * sellEffectiveRate;
    }
    return sellForm.billingCycle === 'Yearly' ? selectedSellPlan.yearlyPrice : selectedSellPlan.monthlyPrice;
  }, [selectedSellPlan, sellForm.billingCycle, sellForm.pricingMode, sellForm.expectedStudents, sellEffectiveRate]);

  const selectedRenewPlan = useMemo(
    () => plans.find((p) => p.id === renewForm.planId) || plans[0],
    [plans, renewForm.planId]
  );

  const renewDefaultRate = useMemo(() => {
    if (!selectedRenewPlan || renewForm.billingCycle === 'Trial') return 0;
    return renewForm.billingCycle === 'Yearly'
      ? selectedRenewPlan.perStudentYearlyPrice ?? 150
      : selectedRenewPlan.perStudentMonthlyPrice ?? 15;
  }, [selectedRenewPlan, renewForm.billingCycle]);

  const renewEffectiveRate = useMemo(() => {
    if (renewForm.billingCycle === 'Trial' || renewForm.pricingMode !== 'Per-Student') return 0;
    if (renewForm.customPerStudentRate.trim() !== '') {
      return Math.max(0, Number(renewForm.customPerStudentRate) || 0);
    }
    return renewDefaultRate;
  }, [renewForm.billingCycle, renewForm.pricingMode, renewForm.customPerStudentRate, renewDefaultRate]);

  const renewRawAmount = useMemo(() => {
    if (!selectedRenewPlan || renewForm.billingCycle === 'Trial') return 0;
    if (renewForm.pricingMode === 'Per-Student') {
      const stu = Math.max(1, Math.trunc(Number(renewForm.billableStudents || 1)));
      return stu * renewEffectiveRate;
    }
    return renewForm.billingCycle === 'Yearly' ? selectedRenewPlan.yearlyPrice : selectedRenewPlan.monthlyPrice;
  }, [selectedRenewPlan, renewForm.billingCycle, renewForm.pricingMode, renewForm.billableStudents, renewEffectiveRate]);

  const openSellModal = (overridePlan?: SaaSPlan) => {
    setError('');
    setNotice('');
    setSellSubdomainTouched(false);
    setSellForm({
      name: '',
      code: '',
      subdomain: '',
      address: '',
      phone: '',
      email: '',
      principalName: '',
      session: '2026–2027',
      udiseCode: '',
      planId: overridePlan?.id || plans[1]?.id || plans[0]?.id || 'PLN-GROWTH',
      billingCycle: 'Yearly',
      pricingMode: overridePlan?.pricingMode || 'Per-Student',
      expectedStudents: 100,
      customPerStudentRate: '',
      paymentMode: 'UPI',
      transactionRef: '',
      discount: 0,
      adminUsername: '',
      adminDisplayName: '',
      adminMobile: '',
      adminPassword: '',
    });
    setSellOpen(true);
  };

  const handleSellSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyMsg('Provisioning isolated school cloud & subscription...');
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ school: TenantSchoolRecord; invoice: SaaSInvoiceRecord | null }>(
        '/api/super-admin/schools',
        {
          method: 'POST',
          body: JSON.stringify({
            ...sellForm,
            code: sellForm.subdomain || sellForm.code,
            subdomain: sellForm.subdomain || sellForm.code,
            expectedStudents: Math.max(0, Math.trunc(Number(sellForm.expectedStudents || 0))),
            customPerStudentRate:
              sellForm.customPerStudentRate.trim() !== ''
                ? Number(sellForm.customPerStudentRate)
                : undefined,
          }),
        },
        token
      );
      setSellOpen(false);
      setSellSubdomainTouched(false);
      setSellForm({
        name: '',
        code: '',
        subdomain: '',
        address: '',
        phone: '',
        email: '',
        principalName: '',
        session: '2026–2027',
        udiseCode: '',
        planId: plans[1]?.id || plans[0]?.id || 'PLN-GROWTH',
        billingCycle: 'Yearly',
        pricingMode: 'Per-Student',
        expectedStudents: 100,
        customPerStudentRate: '',
        paymentMode: 'UPI',
        transactionRef: '',
        discount: 0,
        adminUsername: '',
        adminDisplayName: '',
        adminMobile: '',
        adminPassword: '',
      });
      setNotice(
        `Provisioned ${res.school.name} on subdomain https://${res.school.subdomain || res.school.code}.${platformDomain} (${res.school.planName} · ${res.school.billingCycle}).`
      );
      await loadDashboard();
      if (res.invoice) setViewInvoice(res.invoice);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to provision school.');
    } finally {
      setBusyMsg(null);
    }
  };

  const openSubdomainModal = (sch: TenantSchoolRecord) => {
    setSubdomainTarget(sch);
    setSubdomainDraft(sch.subdomain || sch.code);
    setError('');
  };

  const handleAssignSubdomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subdomainTarget) return;
    setBusyMsg(`Assigning subdomain to ${subdomainTarget.name}...`);
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ school: TenantSchoolRecord }>(
        `/api/super-admin/schools/${encodeURIComponent(subdomainTarget.id)}/subdomain`,
        {
          method: 'PATCH',
          body: JSON.stringify({ subdomain: subdomainDraft }),
        },
        token
      );
      setSubdomainTarget(null);
      setNotice(
        `Assigned subdomain https://${res.school.subdomain || res.school.code}.${platformDomain} to ${res.school.name}.`
      );
      await loadDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to assign subdomain.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSavePlatformDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyMsg('Updating SaaS platform root domain...');
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ platformDomain: string }>(
        '/api/super-admin/platform-domain',
        {
          method: 'PATCH',
          body: JSON.stringify({ platformDomain: platformDomainDraft }),
        },
        token
      );
      setEditingPlatformDomain(false);
      setNotice(`Platform root domain updated to *.${res.platformDomain}.`);
      await loadDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update root domain.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleCopyPortalUrl = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setNotice(`Copied ${label}: ${url}`);
    } catch {
      setNotice(`${label}: ${url}`);
    }
  };

  const openRenewModal = (sch: TenantSchoolRecord) => {
    const usage = usageMap[sch.id] || { activeStudents: 0, activeStaff: 0 };
    const matchedPlan = plans.find((p) => p.id === sch.planId) || plans[0];
    setRenewTarget(sch);
    setRenewForm({
      planId: sch.planId,
      billingCycle: sch.billingCycle === 'Trial' ? 'Yearly' : sch.billingCycle,
      pricingMode: sch.pricingMode || matchedPlan?.pricingMode || 'Per-Student',
      billableStudents: Math.max(1, usage.activeStudents || sch.billedStudentsCount || 1),
      customPerStudentRate: '',
      invoiceStatus: 'Paid',
      paymentMode: 'UPI',
      transactionRef: '',
      discount: 0,
      notes: '',
    });
  };

  const handleRenewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) return;
    setBusyMsg(
      renewForm.invoiceStatus === 'Pending'
        ? `Generating student-wise SaaS bill for ${renewTarget.name}...`
        : `Renewing subscription for ${renewTarget.name}...`
    );
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ school: TenantSchoolRecord; invoice: SaaSInvoiceRecord | null }>(
        `/api/super-admin/schools/${encodeURIComponent(renewTarget.id)}/renew`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...renewForm,
            billableStudents: Math.max(0, Math.trunc(Number(renewForm.billableStudents || 0))),
            customPerStudentRate:
              renewForm.customPerStudentRate.trim() !== ''
                ? Number(renewForm.customPerStudentRate)
                : undefined,
          }),
        },
        token
      );
      setRenewTarget(null);
      setNotice(
        renewForm.invoiceStatus === 'Pending' && res.invoice
          ? `Pending student-wise bill #${res.invoice.invoiceNo} (${formatINR(res.invoice.netAmount)}) generated for ${res.school.name}.`
          : `Subscription updated for ${res.school.name}. Valid through ${res.school.expiryDate}.`
      );
      await loadDashboard();
      if (res.invoice) setViewInvoice(res.invoice);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Renewal failed.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleToggleSuspend = async (sch: TenantSchoolRecord) => {
    const action = sch.subscriptionStatus === 'Suspended' ? 'activate' : 'suspend';
    setBusyMsg(`${action === 'suspend' ? 'Suspending' : 'Reactivating'} ${sch.name}...`);
    setError('');
    setNotice('');
    try {
      await apiRequest(
        `/api/super-admin/schools/${encodeURIComponent(sch.id)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ action }),
        },
        token
      );
      setNotice(
        action === 'suspend'
          ? `${sch.name} has been suspended. Logins are blocked until reactivated.`
          : `${sch.name} has been reactivated.`
      );
      await loadDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleDeleteSchool = async () => {
    if (!deleteTarget) return;
    setBusyMsg(`Deleting tenant workspace ${deleteTarget.name}...`);
    setError('');
    setNotice('');
    try {
      await apiRequest(
        `/api/super-admin/schools/${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE' },
        token
      );
      setNotice(`Deleted tenant school ${deleteTarget.name} (${deleteTarget.id}).`);
      setDeleteTarget(null);
      await loadDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleImpersonate = async (sch: TenantSchoolRecord) => {
    setBusyMsg(`Launching ${sch.name} Admin ERP...`);
    setError('');
    try {
      const res = await apiRequest<{ token: string; user: AuthUserPublic }>(
        `/api/super-admin/schools/${encodeURIComponent(sch.id)}/impersonate`,
        { method: 'POST' },
        token
      );
      await onImpersonateSchool(res.token, res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to launch school ERP.');
    } finally {
      setBusyMsg(null);
    }
  };

  const openNewPlanModal = () => {
    setEditingPlanId(null);
    setPlanForm({
      name: '',
      tagline: '',
      pricingMode: 'Per-Student',
      perStudentMonthlyPrice: 15,
      perStudentYearlyPrice: 150,
      monthlyPrice: 1499,
      yearlyPrice: 14990,
      maxStudents: 300,
      maxStaff: 30,
      featuresText: 'Student Management\nFee Collection & Receipts\nExams & Live Excel Marks Sync',
      popular: false,
      active: true,
    });
    setPlanModalOpen(true);
  };

  const openEditPlanModal = (plan: SaaSPlan) => {
    setEditingPlanId(plan.id);
    setPlanForm({
      name: plan.name,
      tagline: plan.tagline,
      pricingMode: plan.pricingMode || 'Per-Student',
      perStudentMonthlyPrice: plan.perStudentMonthlyPrice ?? 15,
      perStudentYearlyPrice: plan.perStudentYearlyPrice ?? 150,
      monthlyPrice: plan.monthlyPrice,
      yearlyPrice: plan.yearlyPrice,
      maxStudents: plan.maxStudents,
      maxStaff: plan.maxStaff,
      featuresText: plan.features.join('\n'),
      popular: Boolean(plan.popular),
      active: plan.active,
    });
    setPlanModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyMsg('Saving SaaS subscription plan...');
    setError('');
    try {
      const payload = {
        name: planForm.name,
        tagline: planForm.tagline,
        pricingMode: planForm.pricingMode,
        perStudentMonthlyPrice: Number(planForm.perStudentMonthlyPrice),
        perStudentYearlyPrice: Number(planForm.perStudentYearlyPrice),
        monthlyPrice: Number(planForm.monthlyPrice),
        yearlyPrice: Number(planForm.yearlyPrice),
        maxStudents: Number(planForm.maxStudents),
        maxStaff: Number(planForm.maxStaff),
        features: planForm.featuresText
          .split('\n')
          .map((f) => f.trim())
          .filter(Boolean),
        popular: planForm.popular,
        active: planForm.active,
      };
      if (editingPlanId) {
        await apiRequest(
          `/api/super-admin/plans/${encodeURIComponent(editingPlanId)}`,
          { method: 'PUT', body: JSON.stringify(payload) },
          token
        );
        setNotice(`Updated plan "${planForm.name}".`);
      } else {
        await apiRequest(
          '/api/super-admin/plans',
          { method: 'POST', body: JSON.stringify(payload) },
          token
        );
        setNotice(`Created new plan "${planForm.name}".`);
      }
      setPlanModalOpen(false);
      await loadDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save plan.');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleMarkInvoicePaid = async (inv: SaaSInvoiceRecord) => {
    setBusyMsg(`Activating subscription & marking Invoice #${inv.invoiceNo} Paid...`);
    setError('');
    try {
      await apiRequest(
        `/api/super-admin/invoices/${encodeURIComponent(inv.id)}/mark-paid`,
        { method: 'POST', body: JSON.stringify({ paymentMode: 'UPI' }) },
        token
      );
      setNotice(`Invoice #${inv.invoiceNo} marked Paid and ${inv.schoolName} activated.`);
      await loadDashboard();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to mark invoice paid.');
    } finally {
      setBusyMsg(null);
    }
  };

  const NAV_TABS: { id: SuperAdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'SaaS Overview', icon: LayoutDashboard },
    { id: 'schools', label: 'Schools & Subscriptions', icon: Building2 },
    { id: 'plans', label: 'Subscription Plans', icon: Layers },
    { id: 'invoices', label: 'Invoices & Billing', icon: Receipt },
    { id: 'playstore', label: 'Play Store Apps', icon: Smartphone },
  ];

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top SaaS Control Bar */}
      <header className="no-print bg-slate-900 text-white border-b border-slate-800 px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <div className="font-display font-bold text-sm sm:text-base text-white truncate">
              {data?.registry.platformName || 'EduCloud SaaS — Super Admin Console'}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              Multi-School Subscription &amp; Tenant Management
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => openSellModal()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Sell / Onboard School</span>
          </button>

          <button
            type="button"
            onClick={loadDashboard}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            title="Refresh SaaS Registry"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <div className="hidden md:block text-right px-2 border-l border-slate-800">
            <div className="text-xs font-semibold text-white">{user.displayName}</div>
            <div className="text-[10px] text-amber-300 uppercase tracking-wider">Super Admin</div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600 text-rose-200 hover:text-white text-xs font-semibold transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log Out</span>
          </button>
        </div>
      </header>

      {/* Secondary Navigation Tabs */}
      <div className="no-print bg-white border-b border-slate-200 px-4 sm:px-6">
        <div className="max-w-[1440px] mx-auto flex items-center gap-1 overflow-x-auto py-2">
          {NAV_TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <main className="flex-1 max-w-[1440px] w-full mx-auto p-4 sm:p-6 space-y-5">
        {busyMsg && (
          <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800 font-medium">
            {busyMsg}
          </div>
        )}
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} className="text-red-500 hover:text-red-700">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {notice && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice('')} className="text-emerald-600 hover:text-emerald-800">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* OVERVIEW TAB */}
        {tab === 'overview' && data && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Monthly Recurring Revenue (MRR)</span>
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="mt-2 font-display text-2xl font-bold text-slate-900">
                  {formatINR(data.stats.mrr)}
                </div>
                <div className="mt-1 text-[11px] text-emerald-700 font-medium">
                  Total Collected: {formatINR(data.stats.totalRevenue)}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Hosted School Tenants</span>
                  <Building2 className="w-4 h-4 text-blue-600" />
                </div>
                <div className="mt-2 font-display text-2xl font-bold text-slate-900">
                  {data.stats.totalSchools}
                </div>
                <div className="mt-1 text-[11px] text-slate-600">
                  {data.stats.activeSchools} Active · {data.stats.trialSchools} Trial ·{' '}
                  {data.stats.suspendedSchools + data.stats.expiredSchools} Inactive
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Hosted Students &amp; Staff</span>
                  <Users className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="mt-2 font-display text-2xl font-bold text-slate-900">
                  {data.stats.totalHostedStudents}
                </div>
                <div className="mt-1 text-[11px] text-slate-600">
                  Across all schools · {data.stats.totalHostedStaff} Teachers/Staff
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Pending Upgrade Invoices</span>
                  <IndianRupee className="w-4 h-4 text-amber-600" />
                </div>
                <div className="mt-2 font-display text-2xl font-bold text-slate-900">
                  {formatINR(data.stats.pendingInvoicesAmount)}
                </div>
                <div className="mt-1 text-[11px] text-amber-700">
                  {data.stats.expiringSoonSchools} school(s) expiring within 7 days
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Subscribed Schools Snapshot
                    </h3>
                    <p className="text-xs text-slate-500">
                      One-click launch into any tenant school ERP workspace
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('schools')}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Manage All ({schools.length})
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {schools.slice(0, 6).map((sch) => {
                    const usage = usageMap[sch.id] || { activeStudents: 0, activeStaff: 0 };
                    const isPerStu = (sch.pricingMode || 'Per-Student') === 'Per-Student';
                    const sub = sch.subdomain || sch.code;
                    const links = buildSchoolPortalLinks(sub, platformDomain);
                    return (
                      <div key={sch.id} className="px-5 py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-slate-900 truncate">
                              {sch.name}
                            </span>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${STATUS_BADGE_MAP[sch.subscriptionStatus]}`}
                            >
                              {sch.subscriptionStatus}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            <span className="font-mono text-blue-700 font-medium">{links.productionHost}</span>
                            {' · '}
                            {sch.planName} ({sch.billingCycle}) · {usage.activeStudents} Active Stu
                            {isPerStu && usage.estimatedMonthlyFee !== undefined
                              ? ` · Est. ${formatINR(usage.estimatedMonthlyFee)}/mo`
                              : ''}{' '}
                            · Exp {formatDateIN(sch.expiryDate)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openSubdomainModal(sch)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            title="Assign or change school subdomain"
                          >
                            Subdomain
                          </button>
                          <button
                            type="button"
                            onClick={() => openRenewModal(sch)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Renew / Bill
                          </button>
                          <button
                            type="button"
                            onClick={() => handleImpersonate(sch)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                          >
                            <span>Open ERP</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Recent SaaS Billing Invoices
                    </h3>
                    <p className="text-xs text-slate-500">Latest plan sales &amp; renewals</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('invoices')}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Full Ledger
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {invoices.slice(0, 6).map((inv) => (
                    <div key={inv.id} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          #{inv.invoiceNo} — {inv.schoolName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {inv.planName} ({inv.billingCycle}) · {formatDateIN(inv.createdAt)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold text-slate-900">{formatINR(inv.netAmount)}</div>
                        <button
                          type="button"
                          onClick={() => setViewInvoice(inv)}
                          className="text-[11px] text-blue-700 hover:underline font-medium"
                        >
                          {inv.status} · Receipt
                        </button>
                      </div>
                    </div>
                  ))}
                  {invoices.length === 0 && (
                    <div className="p-6 text-center text-xs text-slate-500">
                      No SaaS invoices recorded yet.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SCHOOLS & SUBSCRIPTIONS TAB */}
        {tab === 'schools' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Multi-School Tenants &amp; Subscriptions ({filteredSchools.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Each school runs on an isolated database with strict plan quota &amp; expiry enforcement.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search school, code, mobile..."
                    value={schoolSearch}
                    onChange={(e) => setSchoolSearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Active">Active</option>
                  <option value="Trial">Trial</option>
                  <option value="Expiring Soon">Expiring Soon</option>
                  <option value="Expired">Expired</option>
                  <option value="Suspended">Suspended</option>
                </select>
                <button
                  type="button"
                  onClick={() => openSellModal()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Sell New School</span>
                </button>
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-700">
                <Globe className="w-4 h-4 text-blue-700 shrink-0" />
                <span>
                  SaaS Subdomain Wildcard Root: <strong className="font-mono">*.{platformDomain}</strong>
                </span>
              </div>
              {editingPlatformDomain ? (
                <form onSubmit={handleSavePlatformDomain} className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={platformDomainDraft}
                    onChange={(e) => setPlatformDomainDraft(e.target.value)}
                    placeholder="educlouderp.in"
                    className="px-2.5 py-1 text-xs border border-slate-300 rounded font-mono bg-white"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                  >
                    Save Domain
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPlatformDomain(false);
                      setPlatformDomainDraft(platformDomain);
                    }}
                    className="px-2 py-1 rounded border border-slate-300 text-xs text-slate-600 bg-white"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingPlatformDomain(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Configure Root Domain</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-800 text-white text-[11px] uppercase tracking-wider">
                    <th className="py-2.5 px-3">School &amp; Assigned Subdomain</th>
                    <th className="py-2.5 px-3">Contact &amp; Principal</th>
                    <th className="py-2.5 px-3">Plan &amp; Cycle</th>
                    <th className="py-2.5 px-3">Quota Usage</th>
                    <th className="py-2.5 px-3">Validity</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredSchools.map((sch) => {
                    const usage = usageMap[sch.id] || { activeStudents: 0, activeStaff: 0 };
                    const stuPct = Math.min(100, Math.round((usage.activeStudents / Math.max(1, sch.maxStudents)) * 100));
                    const isSuspended = sch.subscriptionStatus === 'Suspended';
                    const sub = sch.subdomain || sch.code;
                    const links = buildSchoolPortalLinks(sub, platformDomain);
                    return (
                      <tr key={sch.id} className="hover:bg-slate-50">
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900">{sch.name}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="font-mono font-semibold text-blue-700">
                              {links.productionHost}
                            </span>
                            <button
                              type="button"
                              onClick={() => openSubdomainModal(sch)}
                              className="px-1.5 py-0.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-[10px] font-semibold"
                              title="Assign or edit subdomain"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyPortalUrl(links.previewWebsiteUrl, `${sch.name} Subdomain URL`)}
                              className="p-0.5 text-slate-500 hover:text-slate-900"
                              title="Copy access URL"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <a
                              href={links.previewWebsiteUrl}
                              className="text-[10px] font-semibold text-emerald-700 hover:underline"
                            >
                              Visit Site
                            </a>
                          </div>
                          <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                            Tenant ID: {sch.id}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-800">{sch.principalName || '—'}</div>
                          <div className="text-[11px] text-slate-500">
                            {sch.phone} · {sch.email}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">{sch.planName}</div>
                          <div className="text-[11px] text-slate-500">
                            {sch.billingCycle} ·{' '}
                            {(sch.pricingMode || 'Per-Student') === 'Per-Student' ? (
                              <>
                                {sch.perStudentRate ? `${formatINR(sch.perStudentRate)}/stu` : 'Per-Student'} ·{' '}
                                {usage.estimatedMonthlyFee !== undefined
                                  ? `Est ${formatINR(usage.estimatedMonthlyFee)}/mo`
                                  : formatINR(sch.priceAmount)}
                              </>
                            ) : (
                              <>Flat · {formatINR(sch.priceAmount)}</>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 min-w-[150px]">
                          <div className="flex items-center justify-between text-[11px]">
                            <span>Students</span>
                            <span className="font-semibold">
                              {usage.activeStudents}/{sch.maxStudents}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden my-1">
                            <div
                              className={`h-full ${stuPct >= 90 ? 'bg-rose-600' : 'bg-blue-600'}`}
                              style={{ width: `${stuPct}%` }}
                            />
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Staff: {usage.activeStaff}/{sch.maxStaff}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="text-slate-900 font-medium">Exp: {formatDateIN(sch.expiryDate)}</div>
                          <div className="text-[11px] text-slate-500">Start: {formatDateIN(sch.startDate)}</div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${STATUS_BADGE_MAP[sch.subscriptionStatus]}`}
                          >
                            {sch.subscriptionStatus}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openSubdomainModal(sch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 text-[11px] font-semibold"
                              title="Assign Custom Subdomain"
                            >
                              <Link2 className="w-3 h-3" />
                              <span>Subdomain</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTitleImageTarget(sch);
                                setLargeTitleImageDraft(sch.largeTitleImage || '');
                                setSmallTitleImageDraft(sch.smallTitleImage || '');
                                setConfirmUpdateTitle(false);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 text-[11px] font-semibold"
                              title="Change / Edit Title Image (Large & Small format)"
                            >
                              <Layers className="w-3 h-3" />
                              <span>Title Images</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleImpersonate(sch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold"
                              title="Enter School ERP as Administrator"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Manage ERP</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openRenewModal(sch)}
                              className="px-2.5 py-1 rounded border border-emerald-600 text-emerald-700 hover:bg-emerald-50 text-[11px] font-semibold"
                            >
                              Renew / Student Bill
                            </button>
                            {sch.id !== 'SCH-001' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleToggleSuspend(sch)}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-semibold ${
                                    isSuspended
                                      ? 'border-emerald-600 text-emerald-700 hover:bg-emerald-50'
                                      : 'border-amber-500 text-amber-700 hover:bg-amber-50'
                                  }`}
                                >
                                  <Ban className="w-3 h-3" />
                                  <span>{isSuspended ? 'Reactivate' : 'Suspend'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(sch)}
                                  className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50"
                                  title="Delete Tenant School"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SUBSCRIPTION PLANS TAB */}
        {tab === 'plans' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  SaaS Pricing Plans &amp; Quota Tiers
                </h2>
                <p className="text-xs text-slate-500">
                  Configure Monthly/Yearly pricing and Student/Staff quotas offered to schools.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewPlanModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Subscription Plan</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className={`bg-white rounded-xl border p-5 flex flex-col justify-between ${
                    plan.popular ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-200'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-lg font-bold text-slate-900">{plan.name}</h3>
                        <p className="text-xs text-slate-500 mt-0.5">{plan.tagline}</p>
                      </div>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                          plan.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {plan.active ? 'Active' : 'Hidden'}
                      </span>
                    </div>

                    <div className="mt-4 pb-4 border-b border-slate-100">
                      {plan.pricingMode !== 'Flat' ? (
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div>
                            <span className="font-display text-2xl font-bold text-slate-900">
                              {formatINR(plan.perStudentMonthlyPrice ?? 15)}
                            </span>
                            <span className="text-xs text-slate-500"> /student/mo</span>
                          </div>
                          <div className="text-xs text-emerald-700 font-semibold">
                            {formatINR(plan.perStudentYearlyPrice ?? 150)}/stu/yr
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-baseline gap-3">
                          <div>
                            <span className="font-display text-2xl font-bold text-slate-900">
                              {formatINR(plan.monthlyPrice)}
                            </span>
                            <span className="text-xs text-slate-500"> /month (Flat)</span>
                          </div>
                          <div className="text-xs text-emerald-700 font-semibold">
                            or {formatINR(plan.yearlyPrice)}/yr
                          </div>
                        </div>
                      )}
                      <div className="mt-1 text-[11px] text-slate-500">
                        Billing Mode: <strong>{plan.pricingMode || 'Per-Student'}</strong>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-4 text-xs font-semibold text-slate-700">
                      <span>Up to {plan.maxStudents} Students</span>
                      <span>·</span>
                      <span>{plan.maxStaff} Staff</span>
                    </div>

                    <ul className="mt-4 space-y-2 text-xs text-slate-600">
                      {plan.features.map((f, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openEditPlanModal(plan)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Plan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openSellModal(plan)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Sell This Plan</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* INVOICES & BILLING TAB */}
        {tab === 'invoices' && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  SaaS Subscription Invoices ({filteredInvoices.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Track subscription payments, activate trial upgrade requests, and print tax invoices.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {(['ALL', 'Paid', 'Pending'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setInvoiceFilter(f)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      invoiceFilter === f
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-800 text-white text-[11px] uppercase tracking-wider">
                    <th className="py-2.5 px-3">Invoice #</th>
                    <th className="py-2.5 px-3">School</th>
                    <th className="py-2.5 px-3">Plan &amp; Cycle</th>
                    <th className="py-2.5 px-3">Period</th>
                    <th className="py-2.5 px-3">Payment</th>
                    <th className="py-2.5 px-3 text-right">Net Amount</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="py-3 px-3 font-mono font-bold text-slate-900">#{inv.invoiceNo}</td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">{inv.schoolName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{inv.schoolId}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">{inv.planName}</div>
                        <div className="text-[11px] text-slate-500">
                          {inv.billingCycle}
                          {inv.pricingMode === 'Per-Student' && inv.billedStudentsCount
                            ? ` · ${inv.billedStudentsCount} Stu × ${formatINR(inv.perStudentRate || 0)}`
                            : inv.pricingMode === 'Flat'
                            ? ' · Flat'
                            : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-[11px] text-slate-600">
                        {formatDateIN(inv.periodStart)} → {formatDateIN(inv.periodEnd)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-800">{inv.paymentMode}</div>
                        <div className="font-mono text-[11px] text-slate-500">{inv.transactionRef}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-slate-900">
                        {formatINR(inv.netAmount)}
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            inv.status === 'Paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : inv.status === 'Pending'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {inv.status === 'Pending' && (
                            <button
                              type="button"
                              onClick={() => handleMarkInvoicePaid(inv)}
                              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                            >
                              Collect &amp; Activate
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setViewInvoice(inv)}
                            className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 text-[11px] font-semibold"
                          >
                            View / Print
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* PLAY STORE APPS TAB */}
        {tab === 'playstore' && data && (
          <PlayStorePublisherView
            token={token}
            schools={data.registry.Schools || []}
            platformDomain={data.registry.platformDomain}
          />
        )}
      </main>

      {/* MODAL: SELL / ONBOARD NEW SCHOOL */}
      {sellOpen && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full p-6 my-8 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Sell SaaS Subscription &amp; Provision New School
                </h3>
                <p className="text-xs text-slate-500">
                  Creates an isolated ERP database, School Admin login, and subscription invoice.
                </p>
              </div>
              <button type="button" onClick={() => setSellOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSellSchool} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">School Name *</label>
                  <input
                    type="text"
                    required
                    value={sellForm.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setSellForm((f) => ({
                        ...f,
                        name: nextName,
                        subdomain: sellSubdomainTouched ? f.subdomain : slugifySubdomainDraft(nextName),
                      }));
                    }}
                    placeholder="e.g. Greenfield Academy"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assign Subdomain *
                  </label>
                  <div className="flex items-stretch border border-slate-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-600">
                    <input
                      type="text"
                      required
                      value={sellForm.subdomain}
                      onChange={(e) => {
                        setSellSubdomainTouched(true);
                        setSellForm((f) => ({
                          ...f,
                          subdomain: slugifySubdomainDraft(e.target.value),
                        }));
                      }}
                      placeholder="greenfield"
                      className="flex-1 min-w-0 px-3 py-2 text-sm font-mono focus:outline-none"
                    />
                    <span className="px-2.5 bg-slate-100 border-l border-slate-300 text-xs font-mono text-slate-600 flex items-center whitespace-nowrap">
                      .{platformDomain}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 font-mono truncate">
                    Live URL: https://{sellForm.subdomain || 'school'}.{platformDomain}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Principal / Owner Name</label>
                  <input
                    type="text"
                    value={sellForm.principalName}
                    onChange={(e) => setSellForm((f) => ({ ...f, principalName: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">School Phone *</label>
                  <input
                    type="text"
                    required
                    value={sellForm.phone}
                    onChange={(e) => setSellForm((f) => ({ ...f, phone: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">School Address</label>
                  <input
                    type="text"
                    value={sellForm.address}
                    onChange={(e) => setSellForm((f) => ({ ...f, address: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                <div className="text-xs font-bold text-slate-800">
                  Student-Wise Subscription Plan &amp; Payment
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Plan</label>
                    <select
                      value={sellForm.planId}
                      onChange={(e) => {
                        const nextPlan = plans.find((p) => p.id === e.target.value);
                        setSellForm((f) => ({
                          ...f,
                          planId: e.target.value,
                          pricingMode: nextPlan?.pricingMode || f.pricingMode,
                        }));
                      }}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (
                          {p.pricingMode !== 'Flat'
                            ? `${formatINR(p.perStudentMonthlyPrice ?? 15)}/stu/mo`
                            : `${formatINR(p.monthlyPrice)}/mo`}
                          )
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Billing Cycle</label>
                    <select
                      value={sellForm.billingCycle}
                      onChange={(e) => setSellForm((f) => ({ ...f, billingCycle: e.target.value as BillingCycle }))}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Yearly">Yearly (12 Months)</option>
                      <option value="Monthly">Monthly (1 Month)</option>
                      <option value="Trial">14-Day Free Trial</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Pricing Mode</label>
                    <select
                      value={sellForm.pricingMode}
                      onChange={(e) => setSellForm((f) => ({ ...f, pricingMode: e.target.value as PricingMode }))}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Per-Student">Per-Student (Total Student Wise)</option>
                      <option value="Flat">Flat Plan Price</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Billable / Total Students
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={sellForm.expectedStudents}
                      onChange={(e) =>
                        setSellForm((f) => ({ ...f, expectedStudents: Math.max(1, Number(e.target.value) || 1) }))
                      }
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
                    />
                  </div>
                  {sellForm.pricingMode === 'Per-Student' && sellForm.billingCycle !== 'Trial' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Rate / Student (INR)
                      </label>
                      <input
                        type="number"
                        min={0}
                        placeholder={`Default: ${sellDefaultRate}`}
                        value={sellForm.customPerStudentRate}
                        onChange={(e) => setSellForm((f) => ({ ...f, customPerStudentRate: e.target.value }))}
                        className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Payment Mode</label>
                    <select
                      value={sellForm.paymentMode}
                      onChange={(e) =>
                        setSellForm((f) => ({
                          ...f,
                          paymentMode: e.target.value as 'UPI' | 'Bank Transfer' | 'Cash' | 'Card' | 'Online',
                        }))
                      }
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="UPI">UPI</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Card">Card</option>
                      <option value="Cash">Cash</option>
                      <option value="Online">Online</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Discount (INR)</label>
                    <input
                      type="number"
                      min={0}
                      max={sellRawAmount}
                      value={sellForm.discount}
                      onChange={(e) => setSellForm((f) => ({ ...f, discount: Number(e.target.value) || 0 }))}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Transaction Ref / UTR</label>
                    <input
                      type="text"
                      value={sellForm.transactionRef}
                      onChange={(e) => setSellForm((f) => ({ ...f, transactionRef: e.target.value }))}
                      placeholder="Optional UTR / Reference"
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {sellForm.billingCycle === 'Trial'
                      ? '14-Day Free Trial (₹0)'
                      : sellForm.pricingMode === 'Per-Student'
                      ? `${Math.max(1, sellForm.expectedStudents || 1)} Students × ${formatINR(sellEffectiveRate)} = ${formatINR(sellRawAmount)}`
                      : `Flat Rate = ${formatINR(sellRawAmount)}`}
                  </span>
                  <span className="font-bold text-emerald-800">
                    Net Receivable: {formatINR(Math.max(0, sellRawAmount - (sellForm.discount || 0)))}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">School Admin Username / Email *</label>
                  <input
                    type="text"
                    required
                    value={sellForm.adminUsername}
                    onChange={(e) => setSellForm((f) => ({ ...f, adminUsername: e.target.value }))}
                    placeholder="admin@school.edu.in"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">School Admin Initial Password (min 6) *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={sellForm.adminPassword}
                    onChange={(e) => setSellForm((f) => ({ ...f, adminPassword: e.target.value }))}
                    placeholder="Set school admin password"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSellOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                >
                  Provision School &amp; Generate Invoice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ASSIGN / EDIT SCHOOL SUBDOMAIN */}
      {subdomainTarget && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Assign School Subdomain
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {subdomainTarget.name} ({subdomainTarget.id})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubdomainTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAssignSubdomain} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Subdomain Prefix (lowercase letters, numbers &amp; hyphens) *
                </label>
                <div className="flex items-stretch border border-slate-300 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-600">
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={subdomainDraft}
                    onChange={(e) => setSubdomainDraft(slugifySubdomainDraft(e.target.value))}
                    placeholder="e.g. greenfield"
                    className="flex-1 min-w-0 px-3 py-2.5 text-sm font-mono focus:outline-none"
                  />
                  <span className="px-3 bg-slate-100 border-l border-slate-300 text-xs font-mono text-slate-600 flex items-center whitespace-nowrap">
                    .{platformDomain}
                  </span>
                </div>
              </div>

              {(() => {
                const links = buildSchoolPortalLinks(subdomainDraft || subdomainTarget.code, platformDomain);
                return (
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                    <div>
                      <div className="text-[11px] text-slate-500">Assigned Production Subdomain URL</div>
                      <div className="font-mono font-semibold text-blue-700 break-all mt-0.5">
                        {links.productionUrl}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Preview / Direct School Link</div>
                      <div className="font-mono text-slate-700 break-all mt-0.5">
                        {links.previewWebsiteUrl}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubdomainTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                >
                  Save Assigned Subdomain
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RENEW / STUDENT-WISE BILL */}
      {renewTarget && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 max-w-xl w-full p-6 my-8 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Student-Wise SaaS Billing / Renew: {renewTarget.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Current: {renewTarget.planName} ({renewTarget.subscriptionStatus}) · Exp {renewTarget.expiryDate}
                </p>
              </div>
              <button type="button" onClick={() => setRenewTarget(null)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mb-3 px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between gap-2">
              <span>
                Live Enrolled Students in School DB:{' '}
                <strong>{usageMap[renewTarget.id]?.activeStudents ?? 0} Active Students</strong>
              </span>
              <button
                type="button"
                onClick={() =>
                  setRenewForm((f) => ({
                    ...f,
                    billableStudents: Math.max(1, usageMap[renewTarget.id]?.activeStudents ?? 1),
                  }))
                }
                className="px-2 py-1 rounded bg-blue-700 text-white text-[11px] font-semibold hover:bg-blue-800"
              >
                Sync Live Count
              </button>
            </div>

            <form onSubmit={handleRenewSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Subscription Plan</label>
                  <select
                    value={renewForm.planId}
                    onChange={(e) => {
                      const nextPlan = plans.find((p) => p.id === e.target.value);
                      setRenewForm((f) => ({
                        ...f,
                        planId: e.target.value,
                        pricingMode: nextPlan?.pricingMode || f.pricingMode,
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (
                        {p.pricingMode !== 'Flat'
                          ? `${formatINR(p.perStudentMonthlyPrice ?? 15)}/stu/mo`
                          : `${formatINR(p.monthlyPrice)}/mo`}
                        )
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Billing Cycle</label>
                  <select
                    value={renewForm.billingCycle}
                    onChange={(e) => setRenewForm((f) => ({ ...f, billingCycle: e.target.value as BillingCycle }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Yearly">Yearly (12 Months)</option>
                    <option value="Monthly">Monthly (1 Month)</option>
                    <option value="Trial">14-Day Trial Extension</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Pricing Mode</label>
                  <select
                    value={renewForm.pricingMode}
                    onChange={(e) => setRenewForm((f) => ({ ...f, pricingMode: e.target.value as PricingMode }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Per-Student">Per-Student (Total Student Wise)</option>
                    <option value="Flat">Flat Plan Price</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Billable Students Count</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={renewForm.billableStudents}
                    onChange={(e) =>
                      setRenewForm((f) => ({
                        ...f,
                        billableStudents: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-semibold"
                  />
                </div>
                {renewForm.pricingMode === 'Per-Student' && renewForm.billingCycle !== 'Trial' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Rate per Student (INR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder={`Plan default: ${renewDefaultRate}`}
                      value={renewForm.customPerStudentRate}
                      onChange={(e) => setRenewForm((f) => ({ ...f, customPerStudentRate: e.target.value }))}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                {renewForm.billingCycle !== 'Trial' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Invoice Action</label>
                    <select
                      value={renewForm.invoiceStatus}
                      onChange={(e) =>
                        setRenewForm((f) => ({
                          ...f,
                          invoiceStatus: e.target.value as 'Paid' | 'Pending',
                        }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Paid">Paid Now (Activate / Extend)</option>
                      <option value="Pending">Pending Bill (Send Invoice)</option>
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={renewForm.paymentMode}
                    onChange={(e) =>
                      setRenewForm((f) => ({
                        ...f,
                        paymentMode: e.target.value as 'UPI' | 'Bank Transfer' | 'Cash' | 'Card' | 'Online',
                      }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Card">Card</option>
                    <option value="Cash">Cash</option>
                    <option value="Online">Online</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Discount (INR)</label>
                  <input
                    type="number"
                    min={0}
                    max={renewRawAmount}
                    value={renewForm.discount}
                    onChange={(e) => setRenewForm((f) => ({ ...f, discount: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Transaction Ref / UTR</label>
                <input
                  type="text"
                  value={renewForm.transactionRef}
                  onChange={(e) => setRenewForm((f) => ({ ...f, transactionRef: e.target.value }))}
                  placeholder="Optional payment reference"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {renewForm.billingCycle === 'Trial'
                    ? '14-Day Trial Extension (₹0)'
                    : renewForm.pricingMode === 'Per-Student'
                    ? `${Math.max(1, renewForm.billableStudents || 1)} Students × ${formatINR(renewEffectiveRate)} = ${formatINR(renewRawAmount)}`
                    : `Flat Rate = ${formatINR(renewRawAmount)}`}
                </span>
                <span className="font-bold text-emerald-800">
                  Collectable Fee: {formatINR(Math.max(0, renewRawAmount - (renewForm.discount || 0)))}
                </span>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRenewTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                >
                  {renewForm.invoiceStatus === 'Pending' && renewForm.billingCycle !== 'Trial'
                    ? 'Generate Pending Student Bill'
                    : 'Confirm & Extend Subscription'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DELETE CONFIRMATION */}
      {deleteTarget && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 shadow-xl">
            <h3 className="font-display text-base font-bold text-rose-700">Delete Tenant School?</h3>
            <p className="text-xs text-slate-600 mt-2">
              This will permanently remove <strong>{deleteTarget.name}</strong> ({deleteTarget.id}) and its isolated school database. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteSchool}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                Delete School Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT SUBSCRIPTION PLAN */}
      {planModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
              <h3 className="font-display text-base font-bold text-slate-900">
                {editingPlanId ? 'Edit Subscription Plan' : 'Create Subscription Plan'}
              </h3>
              <button type="button" onClick={() => setPlanModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSavePlan} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Plan Name *</label>
                  <input
                    type="text"
                    required
                    value={planForm.name}
                    onChange={(e) => setPlanForm((f) => ({ ...f, name: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Pricing Mode</label>
                  <select
                    value={planForm.pricingMode}
                    onChange={(e) => setPlanForm((f) => ({ ...f, pricingMode: e.target.value as PricingMode }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Per-Student">Per-Student (Student Wise)</option>
                    <option value="Flat">Flat School Fee</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tagline</label>
                  <input
                    type="text"
                    value={planForm.tagline}
                    onChange={(e) => setPlanForm((f) => ({ ...f, tagline: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Per-Student Monthly Rate (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={planForm.perStudentMonthlyPrice}
                    onChange={(e) =>
                      setPlanForm((f) => ({ ...f, perStudentMonthlyPrice: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Per-Student Yearly Rate (INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={planForm.perStudentYearlyPrice}
                    onChange={(e) =>
                      setPlanForm((f) => ({ ...f, perStudentYearlyPrice: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Flat Monthly Price (INR)</label>
                  <input
                    type="number"
                    min={0}
                    value={planForm.monthlyPrice}
                    onChange={(e) => setPlanForm((f) => ({ ...f, monthlyPrice: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Flat Yearly Price (INR)</label>
                  <input
                    type="number"
                    min={0}
                    value={planForm.yearlyPrice}
                    onChange={(e) => setPlanForm((f) => ({ ...f, yearlyPrice: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Max Students</label>
                  <input
                    type="number"
                    min={10}
                    value={planForm.maxStudents}
                    onChange={(e) => setPlanForm((f) => ({ ...f, maxStudents: Number(e.target.value) || 50 }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Max Staff</label>
                  <input
                    type="number"
                    min={2}
                    value={planForm.maxStaff}
                    onChange={(e) => setPlanForm((f) => ({ ...f, maxStaff: Number(e.target.value) || 5 }))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Features (one per line)</label>
                <textarea
                  rows={4}
                  value={planForm.featuresText}
                  onChange={(e) => setPlanForm((f) => ({ ...f, featuresText: e.target.value }))}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={planForm.popular}
                    onChange={(e) => setPlanForm((f) => ({ ...f, popular: e.target.checked }))}
                  />
                  <span>Mark as Popular</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={planForm.active}
                    onChange={(e) => setPlanForm((f) => ({ ...f, active: e.target.checked }))}
                  />
                  <span>Active for Signup</span>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  Save Plan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PRINTABLE SAAS SUBSCRIPTION INVOICE */}
      {viewInvoice && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-2xl w-full p-6 my-8 shadow-2xl space-y-4">
            <div className="no-print flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="text-sm font-bold text-slate-900">
                SaaS Subscription Invoice #{viewInvoice.invoiceNo}
              </div>
              <PrintToolbar
                targetRef={invoicePrintRef}
                filename={`SaaS-Invoice-${viewInvoice.invoiceNo}`}
                format="a4"
                onClose={() => setViewInvoice(null)}
              />
            </div>

            <div ref={invoicePrintRef} className="p-6 border border-slate-300 rounded-lg bg-white text-slate-900">
              <div className="flex items-start justify-between border-b-2 border-slate-800 pb-4 mb-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900">
                    {data?.registry.platformName || 'EduCloud SaaS — Multi-School ERP'}
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Support: {data?.registry.supportEmail} · {data?.registry.supportPhone}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Subscription Invoice
                  </div>
                  <div className="font-mono text-lg font-bold text-slate-900">#{viewInvoice.invoiceNo}</div>
                  <div className="text-[11px] text-slate-500">
                    Date: {formatDateIN(viewInvoice.createdAt)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs mb-5">
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">Billed To School</div>
                  <div className="font-bold text-slate-900 text-sm">{viewInvoice.schoolName}</div>
                  <div className="font-mono text-[11px] text-slate-600">
                    Tenant ID: {viewInvoice.schoolId} ({viewInvoice.schoolCode})
                  </div>
                </div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">
                  <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">Payment Details</div>
                  <div>
                    Status: <strong>{viewInvoice.status}</strong>
                  </div>
                  <div>
                    Mode: <strong>{viewInvoice.paymentMode}</strong> · Ref:{' '}
                    <span className="font-mono">{viewInvoice.transactionRef}</span>
                  </div>
                </div>
              </div>

              <table className="w-full text-xs border border-slate-300 border-collapse mb-4">
                <thead>
                  <tr className="bg-slate-800 text-white">
                    <th className="py-2 px-3 text-left">Plan Description</th>
                    <th className="py-2 px-3 text-left">Students × Rate</th>
                    <th className="py-2 px-3 text-left">Subscription Period</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-slate-200">
                    <td className="py-2.5 px-3">
                      <div className="font-semibold">{viewInvoice.planName}</div>
                      <div className="text-[11px] text-slate-500">{viewInvoice.billingCycle}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      {viewInvoice.pricingMode === 'Per-Student' && viewInvoice.billedStudentsCount ? (
                        <span>
                          <strong>{viewInvoice.billedStudentsCount}</strong> Stu ×{' '}
                          {formatINR(viewInvoice.perStudentRate || 0)}
                        </span>
                      ) : (
                        <span>Flat Plan Rate</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {formatDateIN(viewInvoice.periodStart)} to {formatDateIN(viewInvoice.periodEnd)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold">{formatINR(viewInvoice.amount)}</td>
                  </tr>
                  {viewInvoice.discount > 0 && (
                    <tr className="border-b border-slate-200 text-emerald-700">
                      <td colSpan={3} className="py-2 px-3 text-right font-medium">
                        SaaS Promotional Discount
                      </td>
                      <td className="py-2 px-3 text-right font-semibold">- {formatINR(viewInvoice.discount)}</td>
                    </tr>
                  )}
                  <tr className="bg-slate-100 font-bold text-sm">
                    <td colSpan={3} className="py-2.5 px-3 text-right">
                      Net Payable Total
                    </td>
                    <td className="py-2.5 px-3 text-right">{formatINR(viewInvoice.netAmount)}</td>
                  </tr>
                </tbody>
              </table>

              <div className="text-xs text-slate-700 mb-4">
                <strong>Amount in Words:</strong> Rupees {amountInWordsINR(viewInvoice.netAmount)}
              </div>

              {viewInvoice.notes && (
                <div className="text-[11px] text-slate-500 border-t border-slate-200 pt-3">
                  Notes: {viewInvoice.notes}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Change / Edit Title Image Modal */}
      {titleImageTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in duration-200">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold">
                  Change / Edit Title Image — {titleImageTarget.name}
                </h3>
                <p className="text-xs text-slate-400">Total Title Allowed : 2 (Large Format &amp; Small Format)</p>
              </div>
              <button
                type="button"
                onClick={() => setTitleImageTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpdateTitleImages} className="p-6 space-y-5">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}
              
              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">1. Large Format</span>
                    <span className="text-[11px] text-slate-500 font-mono">Header Banner / Banner Image</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    <div className="sm:col-span-2 space-y-2">
                      <input
                        type="text"
                        value={largeTitleImageDraft}
                        onChange={(e) => setLargeTitleImageDraft(e.target.value)}
                        placeholder="Paste image URL (https://...) or upload file"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                      />
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-semibold cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Banner File</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            try {
                              setError('');
                              const dataUrl = await optimizeImageFileToDataUrl(file, {
                                maxWidth: 960,
                                maxHeight: 280,
                                quality: 0.88,
                              });
                              setLargeTitleImageDraft(dataUrl);
                            } catch (err: unknown) {
                              setError(err instanceof Error ? err.message : 'Unable to process image.');
                            }
                          }}
                        />
                      </label>
                    </div>
                    <div>
                      {largeTitleImageDraft ? (
                        <img
                          src={largeTitleImageDraft}
                          alt="Large Format Preview"
                          className="w-full h-14 object-contain bg-white rounded border border-slate-200 p-1"
                        />
                      ) : (
                        <div className="w-full h-14 flex items-center justify-center text-[10px] text-slate-400 border border-dashed border-slate-300 rounded bg-white">
                          No Image
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">2. Small Format</span>
                    <span className="text-[11px] text-slate-500 font-mono">Logo / Compact Badge</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    <div className="sm:col-span-2 space-y-2">
                      <input
                        type="text"
                        value={smallTitleImageDraft}
                        onChange={(e) => setSmallTitleImageDraft(e.target.value)}
                        placeholder="Paste image URL (https://...) or upload file"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                      />
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Logo File</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            try {
                              setError('');
                              const dataUrl = await optimizeImageFileToDataUrl(file, {
                                maxWidth: 360,
                                maxHeight: 360,
                                quality: 0.9,
                              });
                              setSmallTitleImageDraft(dataUrl);
                            } catch (err: unknown) {
                              setError(err instanceof Error ? err.message : 'Unable to process image.');
                            }
                          }}
                        />
                      </label>
                    </div>
                    <div>
                      {smallTitleImageDraft ? (
                        <img
                          src={smallTitleImageDraft}
                          alt="Small Format Preview"
                          className="w-full h-14 object-contain bg-white rounded border border-slate-200 p-1"
                        />
                      ) : (
                        <div className="w-full h-14 flex items-center justify-center text-[10px] text-slate-400 border border-dashed border-slate-300 rounded bg-white">
                          No Image
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="confirmUpdateTitle"
                  checked={confirmUpdateTitle}
                  onChange={(e) => setConfirmUpdateTitle(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 w-4 h-4"
                />
                <label htmlFor="confirmUpdateTitle" className="text-xs font-semibold text-red-600 cursor-pointer">
                  Confirm... Update Title
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setTitleImageTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!confirmUpdateTitle || updatingTitleImages}
                  className="px-6 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {updatingTitleImages ? 'Updating Title...' : 'Update Title'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
