import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  KeyRound,
  MessageCircle,
  Radio,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  ErpDatabase,
  WhatsAppApiConfig,
  WhatsAppMessageLogRecord,
  WhatsAppProviderId,
} from '../types/erp';
import { apiRequest, getClassNames } from '../utils/format';

interface WhatsAppApiViewProps {
  data: Partial<ErpDatabase>;
  token: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
}

const PROVIDERS: Array<{
  id: WhatsAppProviderId;
  label: string;
  badge: string;
  hint: string;
}> = [
  {
    id: 'meta_cloud',
    label: 'Meta Cloud API',
    badge: 'Official',
    hint: 'Direct Meta WhatsApp Business Platform (graph.facebook.com) with Phone Number ID & System Token.',
  },
  {
    id: 'aisensy',
    label: 'AiSensy',
    badge: 'India BSP',
    hint: 'Indian WhatsApp BSP. Enter your AiSensy API Key and optional Campaign Name for broadcasts.',
  },
  {
    id: 'interakt',
    label: 'Interakt',
    badge: 'India BSP',
    hint: 'Jio Haptik Interakt API. Enter your Interakt Basic/Secret API Key and template name if needed.',
  },
  {
    id: 'wati',
    label: 'Wati',
    badge: 'India BSP',
    hint: 'Wati Tenant Endpoint (https://live-mt-server.wati.io/<tenant>) + Bearer API Token.',
  },
  {
    id: 'custom_webhook',
    label: 'Custom HTTPS API',
    badge: 'Webhook',
    hint: 'Send JSON payload { mobile, message, recipientName, category } to any HTTPS WhatsApp gateway.',
  },
];

export const WhatsAppApiView: React.FC<WhatsAppApiViewProps> = ({
  data,
  token,
  onStateUpdate,
}) => {
  const existingCfg: WhatsAppApiConfig = data.Settings?.whatsappApi || {
    enabled: false,
    provider: 'meta_cloud',
    apiVersion: 'v21.0',
    defaultCountryCode: '91',
    autoSendFeeReceipt: true,
    autoSendAbsentAlert: false,
    hasAccessToken: false,
  };

  const [enabled, setEnabled] = useState(Boolean(existingCfg.enabled));
  const [provider, setProvider] = useState<WhatsAppProviderId>(existingCfg.provider || 'meta_cloud');
  const [phoneNumberId, setPhoneNumberId] = useState(existingCfg.phoneNumberId || '');
  const [wabaId, setWabaId] = useState(existingCfg.wabaId || '');
  const [apiVersion, setApiVersion] = useState(existingCfg.apiVersion || 'v21.0');
  const [senderPhone, setSenderPhone] = useState(existingCfg.senderPhone || data.Settings?.smsSenderNumber || '');
  const [webhookUrl, setWebhookUrl] = useState(existingCfg.webhookUrl || '');
  const [defaultCountryCode, setDefaultCountryCode] = useState(existingCfg.defaultCountryCode || '91');
  const [defaultTemplateName, setDefaultTemplateName] = useState(existingCfg.defaultTemplateName || '');
  const [autoSendFeeReceipt, setAutoSendFeeReceipt] = useState(existingCfg.autoSendFeeReceipt ?? true);
  const [autoSendAbsentAlert, setAutoSendAbsentAlert] = useState(existingCfg.autoSendAbsentAlert ?? false);
  const [accessTokenInput, setAccessTokenInput] = useState('');
  const [showToken, setShowToken] = useState(false);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [broadcasting, setBroadcasting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Live API Test form
  const [testMobile, setTestMobile] = useState(data.Settings?.phone || '');
  const [testMessage, setTestMessage] = useState(
    `Hello from ${data.Settings?.schoolName || 'School ERP'}! Your WhatsApp Business API connection is active.`
  );
  const [testTemplateName, setTestTemplateName] = useState('');

  // Bulk Broadcast Composer
  const classNames = useMemo(() => getClassNames(data), [data]);
  const [audience, setAudience] = useState<'defaulters' | 'all_parents' | 'class_parents' | 'all_teachers' | 'custom'>('defaulters');
  const [selectedClass, setSelectedClass] = useState(classNames[0] || '');
  const [customNumbersText, setCustomNumbersText] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState(
    'Dear {parentName}, fee payment of {pendingAmount} is due for {studentName} ({className}) at {schoolName}. Please pay online via the Parent App or at the school office.'
  );
  const [broadcastTemplate, setBroadcastTemplate] = useState('');
  const [logFilter, setLogFilter] = useState<'ALL' | 'Sent' | 'Failed'>('ALL');

  useEffect(() => {
    const cfg = data.Settings?.whatsappApi;
    if (!cfg) return;
    setEnabled(Boolean(cfg.enabled));
    setProvider(cfg.provider || 'meta_cloud');
    setPhoneNumberId(cfg.phoneNumberId || '');
    setWabaId(cfg.wabaId || '');
    setApiVersion(cfg.apiVersion || 'v21.0');
    setSenderPhone(cfg.senderPhone || data.Settings?.smsSenderNumber || '');
    setWebhookUrl(cfg.webhookUrl || '');
    setDefaultCountryCode(cfg.defaultCountryCode || '91');
    setDefaultTemplateName(cfg.defaultTemplateName || '');
    setAutoSendFeeReceipt(cfg.autoSendFeeReceipt ?? true);
    setAutoSendAbsentAlert(cfg.autoSendAbsentAlert ?? false);
  }, [data.Settings?.whatsappApi, data.Settings?.smsSenderNumber]);

  const activeProviderMeta = useMemo(
    () => PROVIDERS.find((p) => p.id === provider) || PROVIDERS[0],
    [provider]
  );

  const hasSavedToken = Boolean(existingCfg.hasAccessToken);
  const whatsappLogs = useMemo(() => {
    const logs = data.WhatsAppLogs || [];
    if (logFilter === 'ALL') return logs;
    return logs.filter((l) => l.status === logFilter);
  }, [data.WhatsAppLogs, logFilter]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const payload: Record<string, unknown> = {
        enabled,
        provider,
        phoneNumberId: phoneNumberId.trim(),
        wabaId: wabaId.trim(),
        apiVersion: apiVersion.trim() || 'v21.0',
        senderPhone: senderPhone.trim(),
        webhookUrl: webhookUrl.trim(),
        defaultCountryCode: defaultCountryCode.trim() || '91',
        defaultTemplateName: defaultTemplateName.trim(),
        autoSendFeeReceipt,
        autoSendAbsentAlert,
      };
      if (accessTokenInput.trim()) {
        payload.accessToken = accessTokenInput.trim();
      }
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/settings/whatsapp',
        { method: 'PUT', body: JSON.stringify(payload) },
        token
      );
      onStateUpdate(res.state);
      setAccessTokenInput('');
      setMsg('WhatsApp Business API settings saved securely.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to save WhatsApp API settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearSavedToken = async () => {
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/settings/whatsapp',
        {
          method: 'PUT',
          body: JSON.stringify({
            clearAccessToken: true,
            enabled: false,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setAccessTokenInput('');
      setMsg('Saved WhatsApp API access token cleared.');
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Unable to clear access token.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setTesting(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        log: WhatsAppMessageLogRecord;
        error?: string;
        state: Partial<ErpDatabase>;
      }>(
        '/api/whatsapp/test',
        {
          method: 'POST',
          body: JSON.stringify({
            mobile: testMobile.trim(),
            message: testMessage.trim(),
            templateName: testTemplateName.trim() || undefined,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      if (res.ok) {
        setMsg(
          `Test WhatsApp sent via ${activeProviderMeta.label}! Ref: ${res.log.providerMessageId || 'Delivered'}`
        );
      } else {
        setErr(res.error || 'WhatsApp API test failed. Verify your token, Phone ID, and template settings.');
      }
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'WhatsApp test request failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setBroadcasting(true);
    setMsg(null);
    setErr(null);
    try {
      const customRecipients =
        audience === 'custom'
          ? customNumbersText
              .split(/[\n,]+/)
              .map((line) => line.trim())
              .filter(Boolean)
              .map((entry) => {
                const parts = entry.split(/[:|]/).map((s) => s.trim());
                return parts.length >= 2
                  ? { name: parts[0], mobile: parts[1] }
                  : { name: 'Parent', mobile: parts[0] };
              })
          : undefined;

      const res = await apiRequest<{
        ok: boolean;
        sentCount: number;
        failedCount: number;
        total: number;
        state: Partial<ErpDatabase>;
      }>(
        '/api/whatsapp/broadcast',
        {
          method: 'POST',
          body: JSON.stringify({
            audience,
            className: audience === 'class_parents' ? selectedClass : undefined,
            message: broadcastMessage.trim(),
            templateName: broadcastTemplate.trim() || undefined,
            customRecipients,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      if (res.sentCount > 0) {
        setMsg(
          `Broadcast complete: ${res.sentCount} of ${res.total} WhatsApp message(s) delivered${
            res.failedCount > 0 ? ` (${res.failedCount} failed — check delivery logs below)` : ''
          }.`
        );
      } else {
        setErr(
          `0 of ${res.total} message(s) delivered. Check the WhatsApp Delivery Logs below for the provider error.`
        );
      }
    } catch (error: unknown) {
      setErr(error instanceof Error ? error.message : 'Failed to send bulk WhatsApp broadcast.');
    } finally {
      setBroadcasting(false);
    }
  };

  const applyPreset = (type: 'defaulter' | 'app' | 'notice') => {
    if (type === 'defaulter') {
      setAudience('defaulters');
      setBroadcastMessage(
        'Dear {parentName}, fee payment of {pendingAmount} is due for {studentName} ({className}) at {schoolName}. Please pay online via the Parent App or at the school office.'
      );
    } else if (type === 'app') {
      setAudience('all_parents');
      const parentUrl = `${window.location.origin}/?role=parent`;
      setBroadcastMessage(
        `Dear {parentName}, install the official {schoolName} Parent App on your Android phone to view {studentName}'s attendance, marks & pay fees online: ${parentUrl}`
      );
    } else {
      setAudience('all_parents');
      setBroadcastMessage(
        'Dear {parentName}, important school notice from {schoolName} for {studentName} ({className}): '
      );
    }
  };

  const appendVariable = (variable: string) => {
    setBroadcastMessage((prev) => (prev.endsWith(' ') || prev.length === 0 ? `${prev}${variable}` : `${prev} ${variable}`));
  };

  return (
    <div className="space-y-6">
      {/* Status Overview Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <MessageCircle className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-bold text-slate-900">
                WhatsApp Business API &amp; Automated Alerts
              </h3>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded border whitespace-nowrap ${
                  existingCfg.enabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {existingCfg.enabled ? `Live: ${activeProviderMeta.label}` : 'API Off (Direct Link Mode)'}
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              Connect Official Meta WhatsApp Cloud API or Indian BSPs (AiSensy, Interakt, Wati) to auto-send fee receipts, absent alerts, and bulk parent broadcasts.
            </p>
            {existingCfg.lastTestMessage && (
              <div
                className={`mt-2 text-[11px] font-medium flex items-center gap-1.5 ${
                  existingCfg.lastTestStatus === 'success' ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {existingCfg.lastTestStatus === 'success' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  Last Test: {existingCfg.lastTestMessage}
                  {existingCfg.lastTestedAt ? ` (${existingCfg.lastTestedAt.slice(0, 16).replace('T', ' ')})` : ''}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2">
          <div className="text-right">
            <div className="text-[10px] font-bold uppercase text-slate-500">Total API Logs</div>
            <div className="text-sm font-bold font-mono text-slate-900 tabular-nums">
              {(data.WhatsAppLogs || []).length}
            </div>
          </div>
          <div className="h-7 w-px bg-slate-200" />
          <div className="text-right">
            <div className="text-[10px] font-bold uppercase text-slate-500">Token Vault</div>
            <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{hasSavedToken ? 'Saved' : 'Empty'}</span>
            </div>
          </div>
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          <span>{err}</span>
        </div>
      )}

      {/* Configuration & Live Test Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: API Credentials Form */}
        <form
          onSubmit={handleSaveConfig}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-emerald-700" />
              <h4 className="font-display text-sm font-bold text-slate-900">1. Provider &amp; API Credentials</h4>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-emerald-600"
              />
              <span className="text-xs font-semibold text-slate-800">Enable Live WhatsApp API</span>
            </label>
          </div>

          {/* Provider Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {PROVIDERS.map((p) => {
              const selected = provider === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProvider(p.id)}
                  className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-emerald-50 border-emerald-600 ring-1 ring-emerald-600'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-slate-900 truncate">{p.label}</span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap ${
                        selected ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {p.badge}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            {activeProviderMeta.hint}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {provider === 'meta_cloud' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Meta Phone Number ID *
                  </label>
                  <input
                    type="text"
                    value={phoneNumberId}
                    onChange={(e) => setPhoneNumberId(e.target.value)}
                    placeholder="e.g. 429105823618492"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp Business Account ID (WABA)
                  </label>
                  <input
                    type="text"
                    value={wabaId}
                    onChange={(e) => setWabaId(e.target.value)}
                    placeholder="Optional WABA ID"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </>
            )}

            {(provider === 'wati' || provider === 'custom_webhook') && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {provider === 'wati' ? 'Wati API Base Endpoint (HTTPS) *' : 'Custom HTTPS Webhook URL *'}
                </label>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder={
                    provider === 'wati'
                      ? 'https://live-mt-server.wati.io/123456'
                      : 'https://your-gateway.example.com/api/whatsapp/send'
                  }
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
            )}

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {provider === 'meta_cloud'
                    ? 'Permanent System User Access Token *'
                    : provider === 'custom_webhook'
                      ? 'Bearer Secret / API Token (Optional)'
                      : 'Provider API Key / Bearer Token *'}
                </label>
                {hasSavedToken && (
                  <button
                    type="button"
                    onClick={handleClearSavedToken}
                    disabled={saving}
                    className="text-[11px] font-semibold text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear Saved Token</span>
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showToken ? 'text' : 'password'}
                  value={accessTokenInput}
                  onChange={(e) => setAccessTokenInput(e.target.value)}
                  autoComplete="new-password"
                  placeholder={
                    hasSavedToken
                      ? '•••••••••••••••••••• (Saved on server — paste only to replace)'
                      : 'Paste your WhatsApp API secret key / token'
                  }
                  className="w-full pl-3 pr-10 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((s) => !s)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                  aria-label="Toggle token visibility"
                >
                  {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                School WhatsApp Sender No.
              </label>
              <input
                type="tel"
                value={senderPhone}
                onChange={(e) => setSenderPhone(e.target.value)}
                placeholder="e.g. 919876543210"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Country Code
                </label>
                <input
                  type="text"
                  value={defaultCountryCode}
                  onChange={(e) => setDefaultCountryCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="91"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>
              {provider === 'meta_cloud' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Graph API Ver.
                  </label>
                  <input
                    type="text"
                    value={apiVersion}
                    onChange={(e) => setApiVersion(e.target.value)}
                    placeholder="v21.0"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              )}
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {provider === 'aisensy'
                  ? 'Default AiSensy Campaign Name (Optional)'
                  : 'Default Approved Template Name (Optional)'}
              </label>
              <input
                type="text"
                value={defaultTemplateName}
                onChange={(e) => setDefaultTemplateName(e.target.value)}
                placeholder="Leave blank for free-form session text, or enter approved template/campaign name"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          {/* Automation Triggers */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-slate-800">Automatic Background Triggers</div>
            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSendFeeReceipt}
                onChange={(e) => setAutoSendFeeReceipt(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-emerald-600"
              />
              <span>
                <strong>Auto-send Fee Receipt</strong> via WhatsApp API immediately when office collects fee
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSendAbsentAlert}
                onChange={(e) => setAutoSendAbsentAlert(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-emerald-600"
              />
              <span>
                <strong>Auto-send Absent Alert</strong> to parent WhatsApp when student attendance is saved as Absent
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving Credentials...' : 'Save WhatsApp API Settings'}</span>
          </button>
        </form>

        {/* Right: Live Connection Test */}
        <form
          onSubmit={handleSendTest}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4 flex flex-col justify-between"
        >
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Sparkles className="w-4 h-4 text-blue-700" />
              <h4 className="font-display text-sm font-bold text-slate-900">2. Live API Test</h4>
            </div>

            <p className="text-xs text-slate-600">
              Save your API settings first, then send a test WhatsApp message to verify your credentials and number formatting.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Test Recipient Mobile *
              </label>
              <input
                type="tel"
                required
                value={testMobile}
                onChange={(e) => setTestMobile(e.target.value)}
                placeholder="10-digit number or 9198XXXXXXXX"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Template / Campaign Override (Optional)
              </label>
              <input
                type="text"
                value={testTemplateName}
                onChange={(e) => setTestTemplateName(e.target.value)}
                placeholder="e.g. hello_world or school_notice"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Test Message Text *
              </label>
              <textarea
                rows={4}
                required
                value={testMessage}
                onChange={(e) => setTestMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={testing}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{testing ? 'Sending Test Message...' : 'Send Test WhatsApp Message'}</span>
          </button>
        </form>
      </div>

      {/* Bulk WhatsApp Broadcast Studio */}
      <form
        onSubmit={handleSendBroadcast}
        className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-emerald-700" />
            <h4 className="font-display text-sm font-bold text-slate-900">
              3. Bulk WhatsApp API Broadcast Studio
            </h4>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('defaulter')}
              className="px-2.5 py-1 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              Preset: Fee Due Reminder
            </button>
            <button
              type="button"
              onClick={() => applyPreset('app')}
              className="px-2.5 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-900 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              Preset: Parent App Link
            </button>
            <button
              type="button"
              onClick={() => applyPreset('notice')}
              className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              Preset: School Notice
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Target Audience</label>
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value as typeof audience)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="defaulters">Fee Defaulters (Pending Fee Parents)</option>
              <option value="all_parents">All Active Parents</option>
              <option value="class_parents">Specific Class Parents</option>
              <option value="all_teachers">All Active Teachers &amp; Staff</option>
              <option value="custom">Custom Mobile Numbers</option>
            </select>
          </div>

          {audience === 'class_parents' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Select Class</label>
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {classNames.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Template / Campaign Name (Optional)
            </label>
            <input
              type="text"
              value={broadcastTemplate}
              onChange={(e) => setBroadcastTemplate(e.target.value)}
              placeholder="Uses default template if left blank"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
            />
          </div>
        </div>

        {audience === 'custom' && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mobile Numbers (comma or newline separated — optional Name:Mobile)
            </label>
            <textarea
              rows={2}
              value={customNumbersText}
              onChange={(e) => setCustomNumbersText(e.target.value)}
              placeholder="9876543210, Rajesh Kumar:919811223344"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
            />
          </div>
        )}

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-semibold text-slate-700">Message Content (supports variables)</label>
            <div className="flex flex-wrap items-center gap-1">
              {['{studentName}', '{parentName}', '{className}', '{pendingAmount}', '{schoolName}'].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => appendVariable(v)}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[10px] cursor-pointer"
                >
                  +{v}
                </button>
              ))}
            </div>
          </div>
          <textarea
            rows={3}
            required
            value={broadcastMessage}
            onChange={(e) => setBroadcastMessage(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-slate-500">
            Dispatches up to 120 unique parent/teacher numbers per batch via your configured WhatsApp API.
          </p>
          <button
            type="submit"
            disabled={broadcasting || !existingCfg.enabled}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>
              {!existingCfg.enabled
                ? 'Enable WhatsApp API Above First'
                : broadcasting
                  ? 'Sending Broadcast...'
                  : 'Send Bulk WhatsApp Broadcast'}
            </span>
          </button>
        </div>
      </form>

      {/* Delivery Logs Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-slate-700" />
            <h4 className="font-display text-sm font-bold text-slate-900">
              WhatsApp API Delivery Logs
            </h4>
          </div>
          <div className="flex items-center gap-1.5">
            {(['ALL', 'Sent', 'Failed'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setLogFilter(status)}
                className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                  logFilter === status
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4">Recipient</th>
                <th className="py-2.5 px-4">Mobile</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Message Preview</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {whatsappLogs.slice(0, 60).map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-2 px-4 font-mono text-slate-500 whitespace-nowrap">
                    {log.timestamp.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-2 px-4 font-semibold text-slate-900 whitespace-nowrap">
                    {log.recipientName}
                  </td>
                  <td className="py-2 px-4 font-mono text-slate-600 whitespace-nowrap">
                    {log.mobile}
                  </td>
                  <td className="py-2 px-4 whitespace-nowrap">{log.category}</td>
                  <td className="py-2 px-4 whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        log.status === 'Sent'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {log.status}
                    </span>
                    {log.providerMessageId && (
                      <div className="text-[10px] font-mono text-slate-400 truncate max-w-[140px]">
                        {log.providerMessageId}
                      </div>
                    )}
                    {log.errorMessage && (
                      <div className="text-[10px] text-rose-600 max-w-[200px] truncate" title={log.errorMessage}>
                        {log.errorMessage}
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-4 text-slate-600 max-w-xs truncate" title={log.messagePreview}>
                    {log.messagePreview}
                  </td>
                </tr>
              ))}
              {whatsappLogs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No WhatsApp API messages sent yet. Configure your provider above and run a live test.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
