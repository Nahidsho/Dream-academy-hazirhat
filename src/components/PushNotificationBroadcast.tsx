import React, { useState } from 'react';
import { Bell, Check, Send, ShieldAlert, Sparkles, Users } from 'lucide-react';
import type { AuthUserPublic, ErpDatabase } from '../types/erp';
import { apiRequest } from '../utils/format';

interface PushNotificationBroadcastProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase>;
  token: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
}

export const PushNotificationBroadcast: React.FC<PushNotificationBroadcastProps> = ({
  user,
  data,
  token,
  onStateUpdate,
}) => {
  const isAdmin = user.role === 'admin';
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetRole, setTargetRole] = useState<'all' | 'parent' | 'teacher'>('all');
  const [sending, setSending] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSending(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      // 1. Register as Notice in DB so it shows up on Notice Boards
      const noticeRes = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/notices',
        {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            content: body.trim(),
            category: targetRole === 'parent' ? 'Parent Broadcast' : targetRole === 'teacher' ? 'Staff Broadcast' : 'General Broadcast',
            targetRole,
            date: new Date().toISOString().slice(0, 10),
          }),
        },
        token
      );
      onStateUpdate(noticeRes.state);

      // 2. Trigger Service Worker Background Sync & Push Notification Broadcast
      if ('serviceWorker' in navigator && 'SyncManager' in window) {
        try {
          const reg = await navigator.serviceWorker.ready;
          if (reg && 'sync' in reg) {
            await (reg as any).sync.register('sync-broadcast-notices');
          }
        } catch (syncErr) {
          console.warn('Background sync registration warning:', syncErr);
        }
      }

      // 3. Show native browser notification if permitted
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title.trim(), {
          body: body.trim(),
          icon: '/pwa-192x192.png',
        });
      } else if ('Notification' in window && Notification.permission !== 'denied') {
        await Notification.requestPermission();
      }

      setSuccessMsg(
        `Broadcast notice successfully dispatched to all ${targetRole === 'all' ? 'Parents, Teachers & Students' : targetRole.toUpperCase() + 's'}!`
      );
      setTitle('');
      setBody('');
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to send push broadcast.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-6">
      <div className="border-b border-slate-200 pb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
            <Bell className="w-5 h-5 text-blue-600" />
            <span>Push Notification &amp; Background Sync Center</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Broadcast emergency notices, fee reminders, and event announcements directly to Parent and Teacher mobile devices.
          </p>
        </div>
        <span className="bg-blue-100 text-blue-800 font-bold text-xs px-3 py-1 rounded-full flex items-center gap-1">
          <Sparkles className="w-3.5 h-3.5" />
          <span>PWA Push &amp; Sync Active</span>
        </span>
      </div>

      {successMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-center gap-2.5">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-semibold">{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900 flex items-center gap-2.5">
          <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSendBroadcast} className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700">Notice Title:</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Urgent: Fee Due Date Reminder"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 font-medium bg-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-slate-700">Target Audience:</label>
            <select
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value as any)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 font-medium bg-white"
            >
              <option value="all">All Portals (Parents, Teachers &amp; Students)</option>
              <option value="parent">Parents Only</option>
              <option value="teacher">Teachers &amp; Staff Only</option>
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="font-semibold text-slate-700">Message Body / Announcement:</label>
          <textarea
            required
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Type your broadcast notification message here..."
            className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-blue-600 font-medium bg-white"
          />
        </div>

        <div className="flex items-center justify-end pt-2">
          <button
            type="submit"
            disabled={sending || !title.trim() || !body.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{sending ? 'Broadcasting...' : 'Send Push Broadcast &amp; Sync'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
