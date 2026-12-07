import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  GraduationCap,
  Lock,
  Mail,
  MapPin,
  Menu,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import type {
  AdmissionEnquiryRecord,
  IndianGatewayId,
  PublicSchoolWebsiteData,
} from '../types/erp';
import type { PortalStatus } from './LoginView';
import { apiRequest, formatDateIN, formatINR } from '../utils/format';
import { getSchoolLogoUrl } from '../utils/schoolLogo';
import {
  type CreateOrderResponse,
  INDIAN_GATEWAY_LABELS,
  launchCashfreeCheckout,
  launchRazorpayCheckout,
} from '../utils/paymentCheckout';
import { DynamicBackground } from './DynamicBackground';

interface SchoolWebsiteViewProps {
  status: PortalStatus;
  onOpenLogin: (defaultRole?: 'admin' | 'teacher' | 'parent' | 'student') => void;
  onSelectSchool: (schoolIdOrCode: string) => void;
}

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}

const ResilientImage: React.FC<ResilientImageProps> = ({ src, alt, className = '', fallbackTitle }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 border border-slate-200 text-slate-500 p-6 text-center ${className}`}
      >
        <Building2 className="w-8 h-8 text-slate-400 mb-2" />
        <span className="text-xs font-medium text-slate-600">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const SchoolWebsiteView: React.FC<SchoolWebsiteViewProps> = ({
  status,
  onOpenLogin,
  onSelectSchool,
}) => {
  const [siteData, setSiteData] = useState<PublicSchoolWebsiteData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Interactive Academics & Fee Explorer state
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [noticeFilter, setNoticeFilter] = useState<'All' | 'Parents' | 'Students'>('All');

  // Admission Enquiry form state
  const [studentName, setStudentName] = useState('');
  const [dob, setDob] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [className, setClassName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [previousSchool, setPreviousSchool] = useState('');
  const [notes, setNotes] = useState('');
  const [submittingEnquiry, setSubmittingEnquiry] = useState(false);
  const [enquiryError, setEnquiryError] = useState('');
  const [submittedEnquiry, setSubmittedEnquiry] = useState<AdmissionEnquiryRecord | null>(null);

  // Indian payment gateway state for Admission Enquiry
  const [selectedGateway, setSelectedGateway] = useState<IndianGatewayId>('direct_upi');
  const [transactionRef, setTransactionRef] = useState('');
  const [phonepeQrDataUrl, setPhonepeQrDataUrl] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [gatewayBusy, setGatewayBusy] = useState(false);
  const [sandboxOrder, setSandboxOrder] = useState<CreateOrderResponse | null>(null);
  const [verifiedEnquiryPayment, setVerifiedEnquiryPayment] = useState<{
    orderId: string;
    paymentId: string;
    paymentMode: string;
  } | null>(null);

  const loadWebsiteData = useCallback(async (schoolIdOrCode: string) => {
    setLoading(true);
    setLoadError('');
    try {
      const qs = schoolIdOrCode ? `?school=${encodeURIComponent(schoolIdOrCode)}` : '';
      const payload = await apiRequest<PublicSchoolWebsiteData>(`/api/public/school-website${qs}`);
      setSiteData(payload);
      if (payload.classes.length > 0) {
        setSelectedClassId((prev) =>
          prev && payload.classes.some((c) => c.id === prev) ? prev : payload.classes[0].id
        );
        setClassName((prev) =>
          prev && payload.classes.some((c) => c.name === prev) ? prev : payload.classes[0].name
        );
      }
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load school website information.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWebsiteData(status.selectedSchoolId);
  }, [status.selectedSchoolId, loadWebsiteData]);

  const activeClass = useMemo(() => {
    if (!siteData || siteData.classes.length === 0) return null;
    return siteData.classes.find((c) => c.id === selectedClassId) || siteData.classes[0];
  }, [siteData, selectedClassId]);

  const filteredNotices = useMemo(() => {
    if (!siteData) return [];
    if (noticeFilter === 'All') return siteData.notices;
    return siteData.notices.filter((n) => n.audience === 'All' || n.audience === noticeFilter);
  }, [siteData, noticeFilter]);

  const scrollToSection = (id: string) => {
    setMobileNavOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const schoolTitle = siteData?.schoolName || status.schoolName;
  const schoolAddress = siteData?.address || status.address;
  const schoolSession = siteData?.session || status.session;
  const enquiryFee = siteData?.admissionEnquiryFee ?? 200;
  const gwInfo = siteData?.paymentGateways;
  const schoolUpi = (gwInfo?.directUpi?.upiId || siteData?.upiId || '').trim();
  const schoolPhonepeName = (
    gwInfo?.directUpi?.merchantName ||
    siteData?.phonepeMerchantName ||
    siteData?.schoolName ||
    status.schoolName
  ).trim();
  const schoolLogoUrl = getSchoolLogoUrl(siteData || status);
  const schoolBannerUrl = (siteData?.largeTitleImage || status.largeTitleImage || '').trim();

  const availableGateways = useMemo<IndianGatewayId[]>(() => {
    if (!gwInfo) return schoolUpi ? ['direct_upi'] : [];
    const list: IndianGatewayId[] = [];
    if (gwInfo.razorpay?.enabled) list.push('razorpay');
    if (gwInfo.phonepePg?.enabled) list.push('phonepe_pg');
    if (gwInfo.cashfree?.enabled) list.push('cashfree');
    if (gwInfo.paytm?.enabled) list.push('paytm');
    if (gwInfo.directUpi?.enabled && schoolUpi) list.push('direct_upi');
    if (list.length === 0 && schoolUpi) list.push('direct_upi');
    return list;
  }, [gwInfo, schoolUpi]);

  useEffect(() => {
    if (availableGateways.length === 0) return;
    if (!availableGateways.includes(selectedGateway)) {
      const def = gwInfo?.defaultGateway;
      setSelectedGateway(def && availableGateways.includes(def) ? def : availableGateways[0]);
    }
  }, [availableGateways, gwInfo?.defaultGateway, selectedGateway]);

  useEffect(() => {
    if (!schoolUpi || enquiryFee <= 0 || selectedGateway !== 'direct_upi') {
      setPhonepeQrDataUrl('');
      return;
    }
    const upiUri = `upi://pay?pa=${encodeURIComponent(schoolUpi)}&pn=${encodeURIComponent(schoolPhonepeName)}&am=${enquiryFee.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Admission Enquiry - ${studentName || 'Student'}`)}`;
    QRCode.toDataURL(upiUri, { width: 140, margin: 1 })
      .then((url) => setPhonepeQrDataUrl(url))
      .catch(() => setPhonepeQrDataUrl(''));
  }, [schoolUpi, schoolPhonepeName, enquiryFee, studentName, selectedGateway]);

  const phonepeIntentUrl = useMemo(() => {
    return `phonepe://pay?pa=${encodeURIComponent(schoolUpi)}&pn=${encodeURIComponent(schoolPhonepeName)}&am=${enquiryFee.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Admission Enquiry - ${studentName || 'Student'}`)}`;
  }, [schoolUpi, schoolPhonepeName, enquiryFee, studentName]);

  const genericUpiUrl = useMemo(() => {
    return `upi://pay?pa=${encodeURIComponent(schoolUpi)}&pn=${encodeURIComponent(schoolPhonepeName)}&am=${enquiryFee.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Admission Enquiry - ${studentName || 'Student'}`)}`;
  }, [schoolUpi, schoolPhonepeName, enquiryFee, studentName]);

  const handleCopyUpi = () => {
    if (!schoolUpi) return;
    try {
      navigator.clipboard?.writeText(schoolUpi);
    } catch {
      // ignore
    }
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const verifyEnquiryGatewayPayment = async (params: {
    orderId: string;
    schoolId: string;
    gatewayOrderId?: string;
    gatewayPaymentId?: string;
    gatewaySignature?: string;
    sandboxToken?: string;
    fallbackGatewayName: string;
  }) => {
    setGatewayBusy(true);
    setEnquiryError('');
    try {
      const res = await apiRequest<{
        verified: boolean;
        gatewayOrderId: string;
        gatewayPaymentId: string;
        paymentMode: string;
      }>('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: params.schoolId,
          orderId: params.orderId,
          gatewayOrderId: params.gatewayOrderId,
          gatewayPaymentId: params.gatewayPaymentId,
          gatewaySignature: params.gatewaySignature,
          sandboxToken: params.sandboxToken,
        }),
      });
      setSandboxOrder(null);
      setVerifiedEnquiryPayment({
        orderId: res.gatewayOrderId || params.orderId,
        paymentId: res.gatewayPaymentId,
        paymentMode: res.paymentMode || params.fallbackGatewayName,
      });
      setTransactionRef(res.gatewayPaymentId);
    } catch (err: unknown) {
      setEnquiryError(err instanceof Error ? err.message : 'Unable to verify enquiry payment.');
    } finally {
      setGatewayBusy(false);
    }
  };

  const handleStartEnquiryGatewayPay = async () => {
    setEnquiryError('');
    setGatewayBusy(true);
    try {
      const order = await apiRequest<CreateOrderResponse>('/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: siteData?.schoolId || status.selectedSchoolId,
          purpose: 'admission_enquiry',
          gateway: selectedGateway,
          payerName: fatherName || studentName || 'Applicant Guardian',
          payerMobile: mobile.replace(/\D/g, '').slice(-10),
        }),
      });

      if (order.checkoutMode === 'razorpay_sdk') {
        setGatewayBusy(false);
        await launchRazorpayCheckout({
          order,
          description: `Admission Enquiry Fee · ${studentName || 'Applicant'}`,
          payerName: fatherName || studentName || 'Applicant Guardian',
          payerMobile: mobile.replace(/\D/g, '').slice(-10),
          onSuccess: (proof) => {
            verifyEnquiryGatewayPayment({
              orderId: order.orderId,
              schoolId: order.schoolId,
              gatewayOrderId: proof.gatewayOrderId,
              gatewayPaymentId: proof.gatewayPaymentId,
              gatewaySignature: proof.gatewaySignature,
              fallbackGatewayName: 'Razorpay',
            });
          },
          onFailure: (msg) => setEnquiryError(msg),
        });
        return;
      }

      if (order.checkoutMode === 'cashfree_sdk') {
        setGatewayBusy(false);
        await launchCashfreeCheckout({
          order,
          mode: gwInfo?.cashfree?.mode === 'production' ? 'production' : 'sandbox',
          onSuccess: () => {
            verifyEnquiryGatewayPayment({
              orderId: order.orderId,
              schoolId: order.schoolId,
              gatewayOrderId: order.providerOrderId,
              fallbackGatewayName: 'Cashfree',
            });
          },
          onFailure: (msg) => setEnquiryError(msg),
        });
        return;
      }

      if (order.checkoutMode === 'redirect_url' && order.redirectUrl) {
        window.location.assign(order.redirectUrl);
        return;
      }

      if (order.checkoutMode === 'sandbox_modal') {
        setSandboxOrder(order);
        setGatewayBusy(false);
        return;
      }
      setGatewayBusy(false);
    } catch (err: unknown) {
      setEnquiryError(err instanceof Error ? err.message : 'Unable to initiate gateway payment.');
      setGatewayBusy(false);
    }
  };

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnquiryError('');

    const cleanMob = mobile.replace(/\D/g, '');
    if (cleanMob.length !== 10) {
      setEnquiryError('Please enter a valid 10-digit guardian mobile number.');
      return;
    }

    setSubmittingEnquiry(true);
    try {
      const paymentEnabled = siteData?.enableEnquiryPayment !== false && enquiryFee > 0;
      const activeGatewayLabel =
        verifiedEnquiryPayment?.paymentMode ||
        (selectedGateway === 'direct_upi'
          ? 'PhonePe'
          : INDIAN_GATEWAY_LABELS[selectedGateway]?.title || 'UPI');
      const res = await apiRequest<{ enquiry: AdmissionEnquiryRecord }>('/api/public/admission-enquiry', {
        method: 'POST',
        body: JSON.stringify({
          schoolId: siteData?.schoolId || status.selectedSchoolId,
          studentName,
          dob,
          fatherName,
          className,
          mobile: cleanMob,
          address,
          previousSchool,
          notes,
          paymentMode: paymentEnabled ? activeGatewayLabel : 'Pay at School',
          paymentAmount: paymentEnabled ? enquiryFee : 0,
          transactionRef: paymentEnabled ? transactionRef : '',
          gatewayOrderId: verifiedEnquiryPayment?.orderId,
          gatewayPaymentId: verifiedEnquiryPayment?.paymentId,
          paymentStatus: !paymentEnabled
            ? 'Free'
            : verifiedEnquiryPayment || transactionRef
              ? 'Paid'
              : 'Unpaid',
        }),
      });
      setSubmittedEnquiry(res.enquiry);
      setStudentName('');
      setDob('');
      setFatherName('');
      setMobile('');
      setAddress('');
      setPreviousSchool('');
      setNotes('');
      setTransactionRef('');
      setVerifiedEnquiryPayment(null);
      setSandboxOrder(null);
    } catch (err: unknown) {
      setEnquiryError(err instanceof Error ? err.message : 'Unable to submit admission enquiry.');
    } finally {
      setSubmittingEnquiry(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Navigation Bar — 3-Zone Contract */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-[1200px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Logo & Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded min-w-0 max-w-[280px] sm:max-w-[340px]"
          >
            <img
              src={schoolLogoUrl}
              alt={`${schoolTitle} Logo`}
              referrerPolicy="no-referrer"
              className="h-9 w-auto max-w-[48px] rounded border border-slate-200 bg-white p-0.5 object-contain shrink-0"
            />
            <span className="truncate">{schoolTitle}</span>
          </a>

          {/* Zone 2: 5 Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#campus"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('campus');
              }}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Campus
            </a>
            <a
              href="#academics"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('academics');
              }}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Academics
            </a>
            <a
              href="#faculty"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('faculty');
              }}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Faculty
            </a>
            <a
              href="#notices"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('notices');
              }}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Notices
            </a>
            <a
              href="#admissions"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('admissions');
              }}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Admissions
            </a>
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden p-2.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 min-h-[44px] min-w-[44px] flex items-center justify-center"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenLogin('admin')}
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              ERP Login
            </button>
          </div>
        </div>

        {/* Clean Mobile Drawer Below Header */}
        {mobileNavOpen && (
          <div className="md:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-1 shadow-sm">
            {[
              ['campus', 'Campus & Leadership'],
              ['academics', 'Academics & Fee Structure'],
              ['faculty', 'Teaching Faculty'],
              ['notices', 'Notices & Circulars'],
              ['admissions', 'Online Admission Enquiry'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => scrollToSection(id)}
                className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 min-h-[44px]"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </header>

      <main id="top" className="flex-1">
        {/* 1. Hero Section */}
        <section className="relative overflow-hidden bg-slate-50 border-b border-slate-200">
          <DynamicBackground theme="classic" variant="mesh" />
          <div className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 py-12 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                {schoolBannerUrl && (
                  <div className="mb-4 rounded-xl border border-slate-200 bg-white p-2 shadow-2xs max-w-md">
                    <img
                      src={schoolBannerUrl}
                      alt={`${schoolTitle} Header`}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-20 object-contain"
                    />
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mb-4">
                  <span>Session {schoolSession}</span>
                  <span aria-hidden="true">·</span>
                  <span>{schoolAddress || 'School Campus'}</span>
                  {siteData?.udiseCode && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">UDISE {siteData.udiseCode}</span>
                    </>
                  )}
                </div>

                <h1 className="font-display text-[clamp(2.25rem,4vw,3.5rem)] font-bold tracking-tight text-slate-900 leading-[1.1] [text-wrap:balance]">
                  Foundational schooling built on clarity, discipline, and steady progress.
                </h1>

                <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-xl">
                  {schoolTitle} delivers structured classroom instruction, transparent fee administration, published examination results, and direct parent communication.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => scrollToSection('admissions')}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                  >
                    <span>Apply for Admission</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('academics')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
                  >
                    <span>View Fee Structure</span>
                  </button>
                </div>

                <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{schoolAddress}</span>
                  </span>
                  {siteData?.phone && (
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{siteData.phone}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="h-full min-h-[300px] lg:min-h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  <ResilientImage
                    src="/src/assets/images/school_campus_hero_1796377519355.jpg"
                    alt={`${schoolTitle} Campus`}
                    fallbackTitle={`${schoolTitle} Campus`}
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>

            {/* Full-Width 4-Column Institutional Proof Strip */}
            <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
              <div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                  {loading ? '—' : siteData?.stats.totalStudents ?? 0}
                </div>
                <div className="text-xs text-slate-600 mt-1">Active Enrolled Students · {schoolSession}</div>
              </div>
              <div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                  {loading ? '—' : siteData?.stats.totalTeachers ?? 0}
                </div>
                <div className="text-xs text-slate-600 mt-1">Full-Time Teaching Faculty</div>
              </div>
              <div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                  {loading ? '—' : siteData?.stats.totalClasses ?? 0}
                </div>
                <div className="text-xs text-slate-600 mt-1">Academic Grades &amp; Classes</div>
              </div>
              <div>
                <div className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                  {loading ? '—' : siteData?.stats.totalSubjects ?? 0}
                </div>
                <div className="text-xs text-slate-600 mt-1">Core &amp; Co-Curricular Subjects</div>
              </div>
            </div>
          </div>
        </section>

        {loadError && (
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-8">
            <div className="p-4 rounded-lg bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-3 text-sm text-red-800">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => loadWebsiteData(status.selectedSchoolId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-red-300 text-xs font-semibold text-red-800 hover:bg-red-100"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          </div>
        )}

        {/* 2. Principal's Message & Campus Facilities (Asymmetric Bento Grid) */}
        <section id="campus" className="py-16 lg:py-20 border-b border-slate-200 bg-white">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
            <div className="max-w-2xl mb-10">
              <div className="text-xs font-medium text-slate-500 mb-2">
                01. Campus &amp; Institutional Leadership
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                Structured learning environments guided by experienced leadership.
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Principal Message Feature Card */}
              <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="flex flex-col sm:flex-row gap-6 items-start">
                  <div className="w-28 h-32 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                    <ResilientImage
                      src="/src/assets/images/principal_portrait_1796377520652.jpg"
                      alt={`Principal ${siteData?.principalName || 'School Principal'}`}
                      fallbackTitle="Principal Portrait"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 mb-1">
                      From the Principal&apos;s Desk · {schoolTitle}
                    </div>
                    <h3 className="font-display text-xl font-bold text-slate-900">
                      {siteData?.principalName || 'School Principal'}
                    </h3>
                    <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                      Every child deserves regular personal attention, clear academic feedback, and a respectful school environment. Our faculty pairs daily classroom instruction with parent-accessible attendance tracking, scheduled examinations, and straightforward fee records.
                    </p>
                  </div>
                </div>

                <div className="pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
                  <div className="flex items-center gap-3">
                    <img
                      src={schoolLogoUrl}
                      alt={`${schoolTitle} Emblem`}
                      referrerPolicy="no-referrer"
                      className="h-9 w-auto max-w-[54px] rounded border border-slate-200 bg-white p-0.5 object-contain shrink-0"
                    />
                    <div>
                      <div className="font-semibold text-slate-900">{schoolTitle}</div>
                      <div className="text-slate-500">Academic Session {schoolSession}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenLogin('parent')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>Parent &amp; Student Portal</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Classroom Card */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                  <ResilientImage
                    src="/src/assets/images/classroom_learning_1796377520173.jpg"
                    alt="Students inside bright classroom"
                    fallbackTitle="Interactive Classrooms"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      02. Guided Classroom Instruction
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                      Section-wise classroom batches focused on Languages, Mathematics, Science, Social Studies, and Co-Curricular foundations.
                    </p>
                  </div>
                </div>
              </div>

              {/* Library Card */}
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-12 items-stretch">
                <div className="sm:col-span-5 aspect-[4/3] sm:aspect-auto bg-slate-100">
                  <ResilientImage
                    src="/src/assets/images/library_study_1796377519745.jpg"
                    alt="School reading and study library"
                    fallbackTitle="Reading & Reference Library"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="sm:col-span-7 p-5 flex flex-col justify-center">
                  <div className="text-xs text-slate-500 mb-1">Academic Resource</div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    03. Reading &amp; Reference Library
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Quiet study tables stocked with bilingual textbooks, reference encyclopedias, and foundational reading sets for primary and middle grades.
                  </p>
                </div>
              </div>

              {/* Science & Computer Lab Card */}
              <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-12 items-stretch">
                <div className="sm:col-span-5 aspect-[4/3] sm:aspect-auto bg-slate-100">
                  <ResilientImage
                    src="/src/assets/images/science_computer_lab_1796377521064.jpg"
                    alt="Science and computer learning laboratory"
                    fallbackTitle="Science & Computer Lab"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="sm:col-span-7 p-5 flex flex-col justify-center">
                  <div className="text-xs text-slate-500 mb-1">Practical Learning</div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    04. Science &amp; Computer Lab
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Dedicated science apparatus and computer literacy workstations introducing digital skills and practical demonstrations from Class IV onward.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Academics, Curriculum & Transparent Fee Schedule */}
        <section id="academics" className="py-16 lg:py-20 border-b border-slate-200 bg-slate-50">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
              <div className="max-w-2xl">
                <div className="text-xs font-medium text-slate-500 mb-2">
                  02. Academics &amp; Transparent Fee Structure
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                  Class-wise syllabus subjects and published monthly fees.
                </h2>
              </div>
              <button
                type="button"
                onClick={() => scrollToSection('admissions')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
              >
                <span>Enquire for a seat</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {loading ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
                Loading class curriculum and fee schedule...
              </div>
            ) : !siteData || siteData.classes.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
                Class curriculum records are being updated by the school office.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left: Class Selector List */}
                <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-3">
                  <div className="px-3 py-2 text-xs font-semibold text-slate-500 border-b border-slate-100 mb-2">
                    Select Class ({siteData.classes.length} Grades)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1">
                    {siteData.classes.map((cls) => {
                      const active = activeClass?.id === cls.id;
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => setSelectedClassId(cls.id)}
                          className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left min-h-[42px] ${
                            active
                              ? 'bg-blue-700 text-white'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <span className="truncate">{cls.name}</span>
                          <span
                            className={`text-xs font-mono tabular-nums whitespace-nowrap shrink-0 ${
                              active ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {cls.tuitionFee > 0 ? `${formatINR(cls.tuitionFee)}/mo` : `${cls.subjects.length} subj`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right: Selected Class Fee Breakdown & Subjects */}
                {activeClass && (
                  <div className="lg:col-span-8 space-y-6">
                    <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
                      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
                        <div>
                          <div className="text-xs text-slate-500">
                            Session {schoolSession} · {activeClass.subjects.length} Subjects
                          </div>
                          <h3 className="font-display text-2xl font-bold text-slate-900 mt-1">
                            {activeClass.name}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setClassName(activeClass.name);
                            scrollToSection('admissions');
                          }}
                          className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
                        >
                          Enquire for {activeClass.name}
                        </button>
                      </div>

                      {/* Fee Table */}
                      <div className="mt-6">
                        <h4 className="text-xs font-semibold text-slate-700 mb-3">
                          Published Fee Structure (INR)
                        </h4>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                            <div className="text-xs text-slate-500">Monthly Tuition</div>
                            <div className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">
                              {activeClass.tuitionFee > 0 ? formatINR(activeClass.tuitionFee) : 'On Enquiry'}
                            </div>
                          </div>
                          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                            <div className="text-xs text-slate-500">Admission Fee</div>
                            <div className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">
                              {activeClass.admissionFee > 0 ? formatINR(activeClass.admissionFee) : 'On Enquiry'}
                            </div>
                          </div>
                          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                            <div className="text-xs text-slate-500">Examination Fee</div>
                            <div className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">
                              {activeClass.examFee > 0 ? formatINR(activeClass.examFee) : 'Included / Office'}
                            </div>
                          </div>
                          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                            <div className="text-xs text-slate-500">Computer &amp; Library</div>
                            <div className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">
                              {activeClass.computerLibraryFee > 0
                                ? formatINR(activeClass.computerLibraryFee)
                                : '—'}
                            </div>
                          </div>
                          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 col-span-2 sm:col-span-2">
                            <div className="text-xs text-slate-500">Other Annual Charges</div>
                            <div className="mt-1 font-display text-xl font-bold text-slate-900 tabular-nums">
                              {activeClass.otherCharges > 0 ? formatINR(activeClass.otherCharges) : 'No Extra Charges'}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Subjects Table/Grid */}
                      <div className="mt-7 pt-6 border-t border-slate-200">
                        <h4 className="text-xs font-semibold text-slate-700 mb-3">
                          Curriculum Subjects for {activeClass.name}
                        </h4>
                        {activeClass.subjects.length === 0 ? (
                          <div className="text-sm text-slate-500">
                            Subjects will be published prior to term commencement.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {activeClass.subjects.map((subj, idx) => (
                              <div
                                key={subj}
                                className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white text-sm"
                              >
                                <span className="font-medium text-slate-900">{subj}</span>
                                <span className="text-xs font-mono tabular-nums text-slate-500">
                                  Subject {String(idx + 1).padStart(2, '0')}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Upcoming Examinations Strip */}
                    <div className="bg-white border border-slate-200 rounded-xl p-6">
                      <div className="flex items-center justify-between gap-3 mb-4">
                        <h4 className="font-display text-base font-bold text-slate-900">
                          Academic Examinations Schedule
                        </h4>
                        <button
                          type="button"
                          onClick={() => onOpenLogin('student')}
                          className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                        >
                          Check Results in Student Portal
                        </button>
                      </div>
                      {siteData.examinations.length === 0 ? (
                        <div className="text-sm text-slate-500">
                          No examination dates have been published for the current term yet.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-200">
                          {siteData.examinations.map((ex) => (
                            <div
                              key={ex.id}
                              className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2 text-sm"
                            >
                              <div>
                                <div className="font-semibold text-slate-900">{ex.name}</div>
                                <div className="text-xs text-slate-500 mt-0.5">
                                  Session {ex.session} · Status: {ex.status}
                                </div>
                              </div>
                              <div className="text-xs font-mono tabular-nums text-slate-600">
                                {formatDateIN(ex.startDate)} – {formatDateIN(ex.endDate)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* 4. Teaching Faculty & Notice Board */}
        <section id="faculty" className="py-16 lg:py-20 border-b border-slate-200 bg-white">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-16">
            {/* Faculty Directory */}
            <div>
              <div className="max-w-2xl mb-8">
                <div className="text-xs font-medium text-slate-500 mb-2">
                  03. Teaching Faculty
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                  Qualified educators dedicated to classroom consistency.
                </h2>
              </div>

              {loading ? (
                <div className="p-6 rounded-xl border border-slate-200 text-sm text-slate-500">
                  Loading faculty roster...
                </div>
              ) : !siteData || siteData.faculty.length === 0 ? (
                <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600">
                  Faculty directory details are managed inside the school staff register.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {siteData.faculty.map((teacher) => (
                    <div
                      key={teacher.id}
                      className="p-5 rounded-xl border border-slate-200 bg-white flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs text-slate-500">
                          {teacher.designation}
                          {teacher.assignedClass ? ` · ${teacher.assignedClass}` : ''}
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-900 mt-1">
                          {teacher.name}
                        </h3>
                      </div>
                      <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 flex flex-wrap items-center gap-2">
                        <span>{teacher.subjectSpecialty}</span>
                        {teacher.qualification && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{teacher.qualification}</span>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Public Notice Board */}
            <div id="notices" className="pt-10 border-t border-slate-200">
              <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
                <div>
                  <div className="text-xs font-medium text-slate-500 mb-2">
                    04. School Notice Board &amp; Circulars
                  </div>
                  <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                    Official announcements for parents and students
                  </h2>
                </div>

                {/* Working Audience Filter */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['All', 'Parents', 'Students'] as const).map((aud) => (
                    <button
                      key={aud}
                      type="button"
                      onClick={() => setNoticeFilter(aud)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        noticeFilter === aud
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {aud}
                    </button>
                  ))}
                </div>
              </div>

              {loading ? (
                <div className="p-6 rounded-xl border border-slate-200 text-sm text-slate-500">
                  Loading school notices...
                </div>
              ) : filteredNotices.length === 0 ? (
                <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600">
                  No public notices published under this category right now.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white overflow-hidden">
                  {filteredNotices.map((notice) => (
                    <article key={notice.id} className="p-5 sm:p-6">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
                        <span
                          className={
                            notice.priority === 'Urgent'
                              ? 'font-semibold text-rose-700'
                              : notice.priority === 'Important'
                              ? 'font-semibold text-amber-700'
                              : 'text-slate-600'
                          }
                        >
                          {notice.priority} Notice
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Audience: {notice.audience}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{formatDateIN(notice.date)}</span>
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {notice.title}
                      </h3>
                      <p className="mt-1.5 text-sm text-slate-600 leading-relaxed max-w-3xl">
                        {notice.body}
                      </p>
                      <div className="mt-2 text-xs text-slate-500">
                        Issued by {notice.publishedBy}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 5. Online Admission Enquiry Desk */}
        <section id="admissions" className="py-16 lg:py-20 bg-slate-50">
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
              <div className="lg:col-span-5">
                <div className="text-xs font-medium text-slate-500 mb-2">
                  05. Admissions · Session {schoolSession}
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                  Submit an online admission enquiry directly to the school office.
                </h2>
                <p className="mt-4 text-sm text-slate-600 leading-relaxed">
                  Complete this form with guardian contact details and preferred class. Our admission desk reviews every enquiry in the ERP register and follows up by phone to schedule document verification.
                </p>

                <div className="mt-8 space-y-4 border-t border-slate-200 pt-6 text-sm text-slate-700">
                  <div className="flex items-start gap-3">
                    <BookOpen className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-900">Grades Open for Enrolment</div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        {siteData && siteData.classes.length > 0
                          ? siteData.classes.map((c) => c.name).join(', ')
                          : 'Classes & grades configured by school administration'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Calendar className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-900">Required Admission Documents</div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        Birth certificate copy, Aadhaar copy, 2 passport photos, and previous Transfer Certificate where applicable
                      </div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Phone className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-900">Direct Admission Helpline</div>
                      <div className="text-xs text-slate-600 font-mono tabular-nums mt-0.5">
                        {siteData?.phone || 'Contact School Office'}
                        {siteData?.email ? ` · ${siteData.email}` : ''}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
                {submittedEnquiry ? (
                  <div className="space-y-5">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
                      <div>
                        <h3 className="font-display text-xl font-bold text-slate-900">
                          Admission Enquiry Registered
                        </h3>
                        <p className="text-sm text-slate-600 mt-1">
                          Your enquiry has been recorded in the {schoolTitle} admission office register.
                        </p>
                      </div>
                    </div>

                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-slate-500">Enquiry Reference No.</div>
                        <div className="font-mono font-bold text-sm text-blue-700 mt-0.5">
                          {submittedEnquiry.enquiryNo}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Student &amp; Class</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {submittedEnquiry.studentName} · {submittedEnquiry.className}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Guardian Name</div>
                        <div className="font-medium text-slate-900 mt-0.5">
                          {submittedEnquiry.fatherName}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Guardian Mobile</div>
                        <div className="font-mono tabular-nums text-slate-900 mt-0.5">
                          {submittedEnquiry.mobile}
                        </div>
                      </div>
                    </div>

                    {/* Online Payment Status Confirmation */}
                    {submittedEnquiry.paymentStatus !== 'Free' && (
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center font-bold text-xs shrink-0">
                            <CreditCard className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="font-bold text-slate-900">
                              {submittedEnquiry.paymentMode || 'Online'} ·{' '}
                              <span
                                className={
                                  submittedEnquiry.paymentStatus === 'Paid'
                                    ? 'text-emerald-700'
                                    : 'text-amber-700'
                                }
                              >
                                {submittedEnquiry.paymentStatus === 'Paid'
                                  ? 'Payment Recorded'
                                  : 'Pay at School / Pending'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 mt-0.5">
                              Registration Fee: <strong>{formatINR(submittedEnquiry.paymentAmount || enquiryFee)}</strong>
                              {submittedEnquiry.transactionRef && (
                                <> · Ref: <span className="font-mono font-semibold text-slate-900">{submittedEnquiry.transactionRef}</span></>
                              )}
                            </div>
                          </div>
                        </div>
                        {schoolUpi && (
                          <div className="text-right shrink-0">
                            <div className="text-[10px] text-slate-500 font-medium">School Account</div>
                            <div className="font-mono text-slate-800 font-semibold">{schoolUpi}</div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setSubmittedEnquiry(null)}
                        className="px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors min-h-[40px]"
                      >
                        Submit Another Enquiry
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenLogin('parent')}
                        className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors min-h-[40px]"
                      >
                        Go to Parent Portal Login
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleEnquirySubmit} className="space-y-4">
                    <div className="pb-3 border-b border-slate-200">
                      <h3 className="font-display text-lg font-bold text-slate-900">
                        Admission Enquiry Form
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Fields marked with * are required.
                      </p>
                    </div>

                    {enquiryError && (
                      <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                        {enquiryError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Student Full Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={studentName}
                          onChange={(e) => setStudentName(e.target.value)}
                          placeholder="e.g. Arif Ahmed"
                          className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Date of Birth *
                        </label>
                        <input
                          type="date"
                          required
                          value={dob}
                          onChange={(e) => setDob(e.target.value)}
                          className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Father / Guardian Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={fatherName}
                          onChange={(e) => setFatherName(e.target.value)}
                          placeholder="e.g. Rashidul Islam"
                          className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Applying for Class *
                        </label>
                        <select
                          required
                          value={className}
                          onChange={(e) => setClassName(e.target.value)}
                          className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-700"
                        >
                          {(siteData?.classes || []).map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          10-Digit Guardian Mobile *
                        </label>
                        <input
                          type="tel"
                          required
                          value={mobile}
                          onChange={(e) => setMobile(e.target.value)}
                          placeholder="10-digit mobile number"
                          className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Village / Full Residential Address
                        </label>
                        <input
                          type="text"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Village, Post Office, District"
                          className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Previous School (Optional)
                        </label>
                        <input
                          type="text"
                          value={previousSchool}
                          onChange={(e) => setPreviousSchool(e.target.value)}
                          placeholder="Leave blank if fresh admission"
                          className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Notes / Transport Query (Optional)
                        </label>
                        <input
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Any question for the office"
                          className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                      </div>
                    </div>

                    {/* Popular Indian Payment Gateways for Admission Registration Fee */}
                    {siteData?.enableEnquiryPayment !== false && enquiryFee > 0 && availableGateways.length > 0 && (
                      <div className="pt-4 border-t border-slate-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="text-xs font-bold text-slate-900 block">
                              Admission Enquiry Registration Fee
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Pay online via Razorpay, PhonePe, Cashfree, Paytm, or Direct UPI
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-base font-bold font-mono tabular-nums text-blue-700">
                              {formatINR(enquiryFee)}
                            </span>
                          </div>
                        </div>

                        {verifiedEnquiryPayment ? (
                          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3 text-xs">
                            <div className="flex items-center gap-2.5">
                              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                              <div>
                                <div className="font-bold text-slate-900">
                                  Payment Verified via {verifiedEnquiryPayment.paymentMode}
                                </div>
                                <div className="text-[11px] text-slate-600 font-mono">
                                  Txn ID: {verifiedEnquiryPayment.paymentId}
                                </div>
                              </div>
                            </div>
                            <span className="text-xs font-bold text-emerald-800 font-mono tabular-nums">
                              {formatINR(enquiryFee)} Paid
                            </span>
                          </div>
                        ) : sandboxOrder ? (
                          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                            <div className="flex items-center justify-between text-xs">
                              <div>
                                <span className="font-bold text-slate-900">
                                  {INDIAN_GATEWAY_LABELS[sandboxOrder.gateway].title} Checkout
                                </span>
                                <span className="text-slate-500 ml-2 font-mono">
                                  Order {sandboxOrder.orderId}
                                </span>
                              </div>
                              <span className="font-mono font-bold text-blue-700">
                                {formatINR(sandboxOrder.amount)}
                              </span>
                            </div>
                            {sandboxOrder.warningNote && (
                              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                                {sandboxOrder.warningNote}
                              </p>
                            )}
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={gatewayBusy}
                                onClick={() =>
                                  verifyEnquiryGatewayPayment({
                                    orderId: sandboxOrder.orderId,
                                    schoolId: sandboxOrder.schoolId,
                                    gatewayOrderId: sandboxOrder.providerOrderId,
                                    sandboxToken: sandboxOrder.sandboxToken,
                                    fallbackGatewayName: INDIAN_GATEWAY_LABELS[sandboxOrder.gateway].title,
                                  })
                                }
                                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                <Lock className="w-3.5 h-3.5" />
                                <span>
                                  {gatewayBusy
                                    ? 'Verifying...'
                                    : `Authorize & Pay ${formatINR(sandboxOrder.amount)}`}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setSandboxOrder(null)}
                                className="px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700 hover:bg-slate-100"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {/* Gateway Selector Buttons */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {availableGateways.map((gwId) => {
                                const info = INDIAN_GATEWAY_LABELS[gwId];
                                const active = selectedGateway === gwId;
                                return (
                                  <button
                                    key={gwId}
                                    type="button"
                                    onClick={() => setSelectedGateway(gwId)}
                                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                                      active
                                        ? 'border-blue-700 bg-blue-50/70 text-slate-900'
                                        : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                                    }`}
                                  >
                                    <div className="text-xs font-bold">{info.title}</div>
                                    <div className="text-[10px] text-slate-500 truncate">
                                      {info.methods}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>

                            {selectedGateway !== 'direct_upi' ? (
                              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                                <button
                                  type="button"
                                  disabled={gatewayBusy}
                                  onClick={handleStartEnquiryGatewayPay}
                                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  <CreditCard className="w-4 h-4" />
                                  <span>
                                    {gatewayBusy
                                      ? 'Starting Checkout...'
                                      : `Pay ${formatINR(enquiryFee)} with ${INDIAN_GATEWAY_LABELS[selectedGateway].title}`}
                                  </span>
                                </button>
                                <p className="text-[11px] text-slate-500 text-center">
                                  Complete payment first, or submit enquiry now to pay at the school admission desk.
                                </p>
                              </div>
                            ) : (
                              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4">
                                <div className="flex flex-wrap sm:flex-nowrap items-center gap-4">
                                  <div className="p-2 bg-white rounded-lg border border-slate-200 shrink-0 flex flex-col items-center">
                                    {phonepeQrDataUrl ? (
                                      <img
                                        src={phonepeQrDataUrl}
                                        alt={`UPI QR Code for ${schoolTitle}`}
                                        className="w-28 h-28 object-contain"
                                      />
                                    ) : (
                                      <div className="w-28 h-28 flex items-center justify-center text-xs text-slate-400 bg-slate-50 rounded">
                                        Loading QR...
                                      </div>
                                    )}
                                    <span className="text-[10px] font-semibold text-slate-700 mt-1">
                                      Scan to Pay {formatINR(enquiryFee)}
                                    </span>
                                  </div>

                                  <div className="space-y-2 text-xs flex-1 min-w-0">
                                    <div>
                                      <div className="text-[11px] text-slate-500 font-medium">
                                        School Payee Account:
                                      </div>
                                      <div className="font-bold text-slate-900 truncate">
                                        {schoolPhonepeName}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] text-slate-500 font-medium shrink-0">
                                        UPI ID:
                                      </span>
                                      <span className="font-mono font-bold text-slate-900 bg-white border border-slate-200 px-2 py-0.5 rounded truncate">
                                        {schoolUpi}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={handleCopyUpi}
                                        className="p-1 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-200 transition-colors"
                                        title="Copy UPI ID"
                                      >
                                        {copiedUpi ? (
                                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    </div>

                                    <div className="pt-1 flex flex-wrap items-center gap-2">
                                      <a
                                        href={phonepeIntentUrl}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5f259f] hover:bg-[#4d1d84] text-white text-xs font-semibold transition-colors"
                                      >
                                        <Smartphone className="w-3.5 h-3.5" />
                                        <span>Pay with PhonePe</span>
                                      </a>
                                      <a
                                        href={genericUpiUrl}
                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium transition-colors"
                                      >
                                        <span>GPay / Paytm / BHIM</span>
                                        <ExternalLink className="w-3 h-3 text-slate-500" />
                                      </a>
                                    </div>
                                  </div>
                                </div>

                                <div className="pt-2 border-t border-slate-200">
                                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                                    12-Digit UTR / UPI Reference ID (Optional)
                                  </label>
                                  <div className="flex gap-2">
                                    <input
                                      type="text"
                                      value={transactionRef}
                                      onChange={(e) => setTransactionRef(e.target.value.replace(/\s+/g, ''))}
                                      placeholder="e.g. 434526718290 or UPI Ref No"
                                      className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono focus:outline-none focus:ring-2 focus:ring-blue-700"
                                    />
                                    {transactionRef && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-semibold">
                                        <Check className="w-3 h-3" />
                                        <span>Attached</span>
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-slate-500">
                        Instant registration with Reference ID for school follow-up.
                      </span>
                      <button
                        type="submit"
                        disabled={submittingEnquiry}
                        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 min-h-[44px]"
                      >
                        <Send className="w-4 h-4" />
                        <span>{submittingEnquiry ? 'Submitting...' : 'Submit Admission Enquiry'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="bg-slate-900 text-slate-300 border-t border-slate-800">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-slate-800">
            <div className="md:col-span-5 space-y-3">
              <div className="flex items-center gap-3">
                <img
                  src={schoolLogoUrl}
                  alt={`${schoolTitle} Logo`}
                  referrerPolicy="no-referrer"
                  className="h-10 w-auto max-w-[60px] rounded bg-white p-0.5 object-contain shrink-0"
                />
                <div>
                  <div className="font-display text-base font-bold text-white">{schoolTitle}</div>
                  <div className="text-xs text-slate-400">
                    Session {schoolSession}
                    {siteData?.udiseCode ? ` · UDISE ${siteData.udiseCode}` : ''}
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
                {schoolAddress}
              </p>
              <div className="space-y-1 text-xs text-slate-300">
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-slate-500" />
                  <span>{siteData?.phone || 'Contact Office'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-slate-500" />
                  <span>{siteData?.email || 'Not configured'}</span>
                </div>
                <div className="pt-1 text-slate-400 font-mono text-[11px]">
                  {(siteData?.subdomain || status.selectedSubdomain || siteData?.schoolCode || status.selectedSchoolCode)}.
                  {siteData?.platformDomain || status.platformDomain || 'educlouderp.in'}
                </div>
              </div>
            </div>

            <div className="md:col-span-3 space-y-2 text-xs">
              <div className="font-semibold text-white mb-2">School Sections</div>
              <button type="button" onClick={() => scrollToSection('campus')} className="block text-slate-400 hover:text-white">
                Campus &amp; Leadership
              </button>
              <button type="button" onClick={() => scrollToSection('academics')} className="block text-slate-400 hover:text-white">
                Curriculum &amp; Fees
              </button>
              <button type="button" onClick={() => scrollToSection('faculty')} className="block text-slate-400 hover:text-white">
                Teaching Faculty
              </button>
              <button type="button" onClick={() => scrollToSection('notices')} className="block text-slate-400 hover:text-white">
                Notice Board
              </button>
              <button type="button" onClick={() => scrollToSection('admissions')} className="block text-slate-400 hover:text-white">
                Online Admission Enquiry
              </button>
            </div>

            <div className="md:col-span-4 space-y-2 text-xs">
              <div className="font-semibold text-white mb-2">School ERP Portals</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenLogin('admin')}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-left text-slate-200 font-medium transition-colors flex items-center gap-1.5"
                >
                  <GraduationCap className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span>Admin ERP</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLogin('teacher')}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-left text-slate-200 font-medium transition-colors"
                >
                  Teacher Portal
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLogin('parent')}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-left text-slate-200 font-medium transition-colors"
                >
                  Parent Portal
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLogin('student')}
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-left text-slate-200 font-medium transition-colors"
                >
                  Student Portal
                </button>
              </div>

              {status.schools.length > 1 && (
                <div className="pt-3">
                  <label className="block text-[11px] text-slate-400 mb-1">Switch Hosted School</label>
                  <select
                    value={status.selectedSchoolId}
                    onChange={(e) => {
                      const picked = status.schools.find((s) => s.id === e.target.value);
                      onSelectSchool(picked?.subdomain || picked?.code || e.target.value);
                    }}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-800 border border-slate-700 text-xs text-slate-200"
                  >
                    {status.schools.map((sch) => (
                      <option key={sch.id} value={sch.id}>
                        {sch.name} ({sch.subdomain || sch.code}.{siteData?.platformDomain || status.platformDomain || 'educlouderp.in'})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          <div className="pt-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
            <span>
              © {new Date().getFullYear()} {schoolTitle}. All rights reserved.
            </span>
            <span>School Management &amp; Fee ERP</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
