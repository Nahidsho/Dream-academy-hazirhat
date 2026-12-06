import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import {
  ERP_PERMISSIONS,
  type AuthUserPublic,
  type ErpDatabase,
  type PermissionKey,
  type UserAccount,
  type UserRole,
} from '../types/erp';
import { apiRequest } from '../utils/format';
import { DeletedDataRecordPanel } from './DeletedDataRecordPanel';

interface UserControlViewProps {
  user: AuthUserPublic;
  data: Partial<ErpDatabase>;
  token: string;
  initialSubTab?: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
}

type UserControlTab = 'list' | 'create' | 'permissions' | 'deleted-records';

const SHORT_PERM_LABELS: Record<PermissionKey, string> = {
  students: 'Students',
  fees_collect: 'Collect Fee',
  fees_delete: 'Delete Fee',
  reports: 'Reports',
  exams: 'Exams',
  attendance: 'Attendance',
  staff_payroll: 'Staff/Pay',
  certificates: 'Certs/ID',
  notices: 'Notices',
  accounts: 'Accounts',
  settings: 'Setup',
  user_control: 'User Ctrl',
};

export const UserControlView: React.FC<UserControlViewProps> = ({
  user,
  data,
  token,
  initialSubTab,
  onStateUpdate,
}) => {
  const isMainAdmin = Boolean(user.isMainAdmin || user.id === 'USR-ADMIN');
  const canManageUsers =
    isMainAdmin || (Array.isArray(user.permissions) && user.permissions.includes('user_control'));

  const [tab, setTab] = useState<UserControlTab>(() => {
    if (
      initialSubTab === 'create' ||
      initialSubTab === 'permissions' ||
      initialSubTab === 'list' ||
      initialSubTab === 'deleted-records'
    ) {
      return initialSubTab;
    }
    return 'list';
  });

  useEffect(() => {
    if (
      initialSubTab === 'create' ||
      initialSubTab === 'permissions' ||
      initialSubTab === 'list' ||
      initialSubTab === 'deleted-records'
    ) {
      setTab(initialSubTab);
    }
  }, [initialSubTab]);

  const usersList = data.Users || [];

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Create User form state
  const [createForm, setCreateForm] = useState({
    displayName: '',
    username: '',
    mobile: '',
    role: 'admin' as 'admin' | 'teacher',
    password: '',
    active: true,
    permissions: ['students', 'fees_collect', 'reports'] as PermissionKey[],
  });
  const [showCreatePwd, setShowCreatePwd] = useState(false);

  // Edit user modal state
  const [editTarget, setEditTarget] = useState<UserAccount | null>(null);
  const [editForm, setEditForm] = useState({
    displayName: '',
    mobile: '',
    role: 'admin' as UserRole,
    active: true,
    permissions: [] as PermissionKey[],
  });

  // Reset password modal state
  const [pwdTarget, setPwdTarget] = useState<UserAccount | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<UserAccount | null>(null);

  // Matrix pending edits: userId -> PermissionKey[]
  const [matrixDrafts, setMatrixDrafts] = useState<Record<string, PermissionKey[]>>({});

  const stats = useMemo(() => {
    const total = usersList.length;
    const admins = usersList.filter((u) => u.role === 'admin').length;
    const active = usersList.filter((u) => u.active).length;
    const staffOrCreated = usersList.filter((u) => u.role === 'teacher' || Boolean(u.createdBy)).length;
    return { total, admins, active, staffOrCreated };
  }, [usersList]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return usersList.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.active) return false;
      if (statusFilter === 'suspended' && u.active) return false;
      if (q) {
        const match =
          u.displayName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.mobile.toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [usersList, roleFilter, statusFilter, search]);

  const matrixUsers = useMemo(() => {
    return usersList.filter((u) => u.role === 'admin' || u.role === 'teacher');
  }, [usersList]);

  if (!canManageUsers) {
    return (
      <div className="bg-white border border-rose-200 rounded-lg p-8 text-center max-w-xl mx-auto mt-8">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900">User Control Access Restricted</h2>
        <p className="text-xs text-slate-600 mt-1.5">
          Only the Main Administrator or an operator explicitly granted User Control permission by the Main Administrator can create or manage portal accounts.
        </p>
      </div>
    );
  }

  const toggleCreatePerm = (perm: PermissionKey) => {
    if (perm === 'user_control' && !isMainAdmin) return;
    setCreateForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const applyCreatePreset = (preset: 'full' | 'fee' | 'exam' | 'clear') => {
    if (preset === 'clear') {
      setCreateForm((prev) => ({ ...prev, permissions: [] }));
      return;
    }
    if (preset === 'fee') {
      setCreateForm((prev) => ({
        ...prev,
        role: 'admin',
        permissions: ['students', 'fees_collect', 'reports'],
      }));
      return;
    }
    if (preset === 'exam') {
      setCreateForm((prev) => ({
        ...prev,
        permissions: ['students', 'exams', 'attendance', 'notices'],
      }));
      return;
    }
    const allExceptControl = ERP_PERMISSIONS.map((p) => p.key).filter((k) => k !== 'user_control');
    setCreateForm((prev) => ({
      ...prev,
      role: 'admin',
      permissions: allExceptControl,
    }));
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!createForm.displayName.trim() || createForm.username.trim().length < 3 || !createForm.mobile.trim()) {
      setFeedback({ type: 'err', text: 'Full name, username (min 3 characters), and mobile number are required.' });
      return;
    }
    if (createForm.password.length < 6) {
      setFeedback({ type: 'err', text: 'Initial password must be at least 6 characters.' });
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ user: AuthUserPublic; state: Partial<ErpDatabase> }>(
        '/api/users',
        {
          method: 'POST',
          body: JSON.stringify(createForm),
        },
        token
      );
      onStateUpdate(res.state);
      setFeedback({
        type: 'ok',
        text: `Account created for ${res.user.displayName} (Login ID: ${res.user.username}).`,
      });
      setCreateForm({
        displayName: '',
        username: '',
        mobile: '',
        role: 'admin',
        password: '',
        active: true,
        permissions: ['students', 'fees_collect', 'reports'],
      });
      setTab('list');
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (target: UserAccount) => {
    setFeedback(null);
    const defaultTeacherPerms: PermissionKey[] = ['students', 'exams', 'attendance', 'notices'];
    const currentPerms: PermissionKey[] = Array.isArray(target.permissions)
      ? target.permissions
      : target.role === 'admin'
        ? ERP_PERMISSIONS.map((p) => p.key)
        : target.role === 'teacher'
          ? defaultTeacherPerms
          : [];
    setEditTarget(target);
    setEditForm({
      displayName: target.displayName,
      mobile: target.mobile,
      role: target.role,
      active: target.active,
      permissions: currentPerms,
    });
  };

  const toggleEditPerm = (perm: PermissionKey) => {
    if (perm === 'user_control' && !isMainAdmin) return;
    setEditForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ user: AuthUserPublic; state: Partial<ErpDatabase> }>(
        `/api/users/${encodeURIComponent(editTarget.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            displayName: editForm.displayName,
            mobile: editForm.mobile,
            role: editForm.role,
            active: editForm.active,
            permissions: editForm.permissions,
          }),
        },
        token
      );
      onStateUpdate(res.state);
      setFeedback({ type: 'ok', text: `Updated permissions & profile for ${editForm.displayName}.` });
      setEditTarget(null);
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (target: UserAccount) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ user: AuthUserPublic; state: Partial<ErpDatabase> }>(
        `/api/users/${encodeURIComponent(target.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ active: !target.active }),
        },
        token
      );
      onStateUpdate(res.state);
      setFeedback({
        type: 'ok',
        text: `${target.displayName} is now ${!target.active ? 'Active' : 'Suspended'}.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwdTarget || newPassword.length < 6) {
      setFeedback({ type: 'err', text: 'New password must be at least 6 characters.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ ok: boolean; state: Partial<ErpDatabase> }>(
        '/api/users/reset-password',
        {
          method: 'POST',
          body: JSON.stringify({ userId: pwdTarget.id, newPassword }),
        },
        token
      );
      onStateUpdate(res.state);
      setFeedback({ type: 'ok', text: `Password updated for ${pwdTarget.displayName}.` });
      setPwdTarget(null);
      setNewPassword('');
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ ok: boolean; state: Partial<ErpDatabase> }>(
        `/api/users/${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE' },
        token
      );
      onStateUpdate(res.state);
      setFeedback({ type: 'ok', text: `Deleted user account ${deleteTarget.username}.` });
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const getEffectivePermsForRow = (u: UserAccount): PermissionKey[] => {
    if (matrixDrafts[u.id]) return matrixDrafts[u.id];
    if (u.isMainAdmin || u.id === 'USR-ADMIN') return ERP_PERMISSIONS.map((p) => p.key);
    if (Array.isArray(u.permissions)) return u.permissions;
    if (u.role === 'teacher') return ['students', 'exams', 'attendance', 'notices'];
    if (u.role === 'admin') return ERP_PERMISSIONS.map((p) => p.key);
    return [];
  };

  const toggleMatrixCell = (u: UserAccount, perm: PermissionKey) => {
    if (u.isMainAdmin || u.id === 'USR-ADMIN') return;
    if (perm === 'user_control' && !isMainAdmin) return;
    const current = getEffectivePermsForRow(u);
    const next = current.includes(perm) ? current.filter((p) => p !== perm) : [...current, perm];
    setMatrixDrafts((prev) => ({ ...prev, [u.id]: next }));
  };

  const saveMatrixRow = async (u: UserAccount) => {
    const perms = matrixDrafts[u.id];
    if (!perms) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ user: AuthUserPublic; state: Partial<ErpDatabase> }>(
        `/api/users/${encodeURIComponent(u.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ permissions: perms }),
        },
        token
      );
      onStateUpdate(res.state);
      setMatrixDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.id];
        return copy;
      });
      setFeedback({ type: 'ok', text: `Saved module permissions for ${u.displayName}.` });
    } catch (err) {
      setFeedback({ type: 'err', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-blue-50 text-blue-700 shrink-0">
            <UserCog className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-display text-lg font-bold text-slate-900">
                User Control &amp; Access Permissions
              </h2>
              {isMainAdmin ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Main Administrator
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-semibold">
                  <Shield className="w-3.5 h-3.5" />
                  Authorized Operator
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Create sub-admin and staff logins, assign module permissions, suspend accounts, and manage passwords.
              {!isMainAdmin && ' Note: Only the Main Administrator can grant or revoke User Control access.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setFeedback(null);
            setTab('create');
          }}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>Create New User</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Total Portal Accounts</div>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1">{stats.total}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Admin &amp; Operators</div>
          <div className="text-2xl font-bold font-mono text-blue-700 mt-1">{stats.admins}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Active Accounts</div>
          <div className="text-2xl font-bold font-mono text-emerald-700 mt-1">{stats.active}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-[11px] font-semibold uppercase text-slate-500">Staff &amp; Created Users</div>
          <div className="text-2xl font-bold font-mono text-amber-700 mt-1">{stats.staffOrCreated}</div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setTab('list')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
            tab === 'list'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>All Users &amp; Permissions</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('create')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
            tab === 'create'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Create New User</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('permissions')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
            tab === 'permissions'
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Permission Matrix</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('deleted-records')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
            tab === 'deleted-records'
              ? 'bg-rose-700 text-white'
              : 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-50'
          }`}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Deleted Data Record</span>
        </button>
      </div>

      {/* Status Toast */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg text-xs font-medium flex items-center justify-between gap-3 border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="p-0.5 hover:opacity-75">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: All Users Directory */}
      {tab === 'list' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Search name, username, mobile..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-60 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">All Roles</option>
                <option value="admin">Admin &amp; Operators</option>
                <option value="teacher">Teachers / Staff</option>
                <option value="parent">Parents</option>
                <option value="student">Students</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">All Status</option>
                <option value="active">Active Only</option>
                <option value="suspended">Suspended Only</option>
              </select>
            </div>
            <div className="text-xs text-slate-500">
              Showing <span className="font-semibold text-slate-800">{filteredUsers.length}</span> account(s)
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="py-2.5 px-4">User / Display Name</th>
                  <th className="py-2.5 px-4">Login ID &amp; Mobile</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Module Permissions</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const rowIsMain = Boolean(u.isMainAdmin || u.id === 'USR-ADMIN');
                  const rowIsSelf = u.id === user.id;
                  const perms = Array.isArray(u.permissions)
                    ? u.permissions
                    : rowIsMain
                      ? ERP_PERMISSIONS.map((p) => p.key)
                      : null;

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span>{u.displayName}</span>
                          {rowIsMain && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              MAIN ADMIN
                            </span>
                          )}
                          {rowIsSelf && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">
                              YOU
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {u.id}
                          {u.createdBy ? ` · Created by ${u.createdBy}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-slate-800 font-medium">{u.username}</div>
                        <div className="text-[11px] text-slate-500">{u.mobile || '-'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                            rowIsMain
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : u.role === 'admin'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : u.role === 'teacher'
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {rowIsMain ? 'Main Admin' : u.role === 'admin' ? 'Sub-Admin' : u.role}
                        </span>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        {rowIsMain ? (
                          <span className="text-[11px] font-semibold text-emerald-700">
                            All 12 Modules (Protected)
                          </span>
                        ) : u.role === 'parent' || u.role === 'student' ? (
                          <span className="text-[11px] text-slate-400">Self-service portal scope</span>
                        ) : perms ? (
                          perms.length === 0 ? (
                            <span className="text-[11px] text-rose-600 font-medium">No module permissions</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {perms.slice(0, 4).map((pk) => (
                                <span
                                  key={pk}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium"
                                >
                                  {SHORT_PERM_LABELS[pk] || pk}
                                </span>
                              ))}
                              {perms.length > 4 && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-semibold">
                                  +{perms.length - 4} more
                                </span>
                              )}
                            </div>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-500">Default {u.role} access</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {u.active ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[11px] font-semibold">
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-700 text-[11px] font-semibold">
                            Suspended
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {(u.role === 'admin' || u.role === 'teacher') && !(rowIsMain && !isMainAdmin) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium text-[11px]"
                              title="Edit Permissions & Details"
                            >
                              Permissions
                            </button>
                          )}
                          {!(rowIsMain && !isMainAdmin) && (
                            <button
                              type="button"
                              onClick={() => {
                                setFeedback(null);
                                setNewPassword('');
                                setPwdTarget(u);
                              }}
                              className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                              title="Reset Password"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {!rowIsMain && !rowIsSelf && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleToggleActive(u)}
                                className={`p-1.5 rounded border text-[11px] ${
                                  u.active
                                    ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                }`}
                                title={u.active ? 'Suspend Account' : 'Activate Account'}
                              >
                                {u.active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(u)}
                                className="p-1.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                                title="Delete User"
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
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No portal accounts match your current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Create New User */}
      {tab === 'create' && (
        <form onSubmit={handleCreateUser} className="bg-white border border-slate-200 rounded-lg p-5 space-y-6">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-display text-sm font-bold text-slate-900">Create New Portal User</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Set login credentials and choose exactly which ERP modules this user is permitted to access.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Full Display Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Rahimuddin Ahmed (Fee Clerk)"
                value={createForm.displayName}
                onChange={(e) => setCreateForm((p) => ({ ...p, displayName: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Login Username / ID *</label>
              <input
                type="text"
                required
                placeholder="e.g. clerk.rahim"
                value={createForm.username}
                onChange={(e) => setCreateForm((p) => ({ ...p, username: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number *</label>
              <input
                type="text"
                required
                placeholder="10-digit mobile number"
                value={createForm.mobile}
                onChange={(e) => setCreateForm((p) => ({ ...p, mobile: e.target.value }))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Portal Role *</label>
              <select
                value={createForm.role}
                onChange={(e) =>
                  setCreateForm((p) => ({ ...p, role: e.target.value as 'admin' | 'teacher' }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="admin">Sub-Admin / Office Operator (Admin Portal)</option>
                <option value="teacher">Teacher / Exam Staff (Teacher Portal)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Initial Password (min 6 chars) *</label>
              <div className="relative">
                <input
                  type={showCreatePwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="Enter strong password"
                  value={createForm.password}
                  onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
                  className="w-full pl-3 pr-9 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowCreatePwd((s) => !s)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                >
                  {showCreatePwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createForm.active}
                  onChange={(e) => setCreateForm((p) => ({ ...p, active: e.target.checked }))}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span>Account Active Immediately</span>
              </label>
            </div>
          </div>

          {/* Permissions Picker */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-slate-900">Module Access Permissions</h4>
                <p className="text-[11px] text-slate-500">
                  Selected: <span className="font-semibold text-blue-700">{createForm.permissions.length}</span> of{' '}
                  {ERP_PERMISSIONS.length} modules
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyCreatePreset('full')}
                  className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                >
                  Full Operator
                </button>
                <button
                  type="button"
                  onClick={() => applyCreatePreset('fee')}
                  className="px-2.5 py-1 rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-700"
                >
                  Fee Counter
                </button>
                <button
                  type="button"
                  onClick={() => applyCreatePreset('exam')}
                  className="px-2.5 py-1 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[11px] font-semibold text-blue-700"
                >
                  Exam Desk
                </button>
                <button
                  type="button"
                  onClick={() => applyCreatePreset('clear')}
                  className="px-2.5 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-semibold text-rose-700"
                >
                  Clear All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {ERP_PERMISSIONS.map((perm) => {
                const checked = createForm.permissions.includes(perm.key);
                const lockedForCaller = perm.key === 'user_control' && !isMainAdmin;
                return (
                  <label
                    key={perm.key}
                    className={`flex items-start gap-2.5 p-3 rounded-lg border text-xs transition-colors ${
                      lockedForCaller
                        ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                        : checked
                          ? 'bg-blue-50/70 border-blue-300 cursor-pointer'
                          : 'bg-white border-slate-200 hover:bg-slate-50 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={lockedForCaller}
                      onChange={() => toggleCreatePerm(perm.key)}
                      className="mt-0.5 rounded border-slate-300 text-blue-700"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <span>{perm.label}</span>
                        {perm.key === 'user_control' && (
                          <Lock className="w-3 h-3 text-amber-600 shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{perm.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setTab('list')}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-semibold"
            >
              <UserPlus className="w-4 h-4" />
              <span>{busy ? 'Creating...' : 'Create User Account'}</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: Permission Matrix */}
      {tab === 'permissions' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Quick Permission Matrix (Admin &amp; Staff Users)
              </h3>
              <p className="text-[11px] text-slate-500">
                Toggle module checkboxes directly and click Save on a row to update permissions immediately.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[11px] text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                <tr>
                  <th className="py-2.5 px-3 sticky left-0 bg-slate-50 z-10 min-w-[180px]">User</th>
                  {ERP_PERMISSIONS.map((p) => (
                    <th key={p.key} className="py-2.5 px-2 text-center whitespace-nowrap" title={p.description}>
                      {SHORT_PERM_LABELS[p.key]}
                    </th>
                  ))}
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrixUsers.map((u) => {
                  const rowIsMain = Boolean(u.isMainAdmin || u.id === 'USR-ADMIN');
                  const effPerms = getEffectivePermsForRow(u);
                  const isDirty = Boolean(matrixDrafts[u.id]);

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3 sticky left-0 bg-white z-10 border-r border-slate-100">
                        <div className="font-semibold text-slate-900 truncate max-w-[170px]">{u.displayName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {u.username} · {rowIsMain ? 'MAIN' : u.role.toUpperCase()}
                        </div>
                      </td>
                      {ERP_PERMISSIONS.map((p) => {
                        const checked = effPerms.includes(p.key);
                        const disabled = rowIsMain || (p.key === 'user_control' && !isMainAdmin);
                        return (
                          <td key={p.key} className="py-2.5 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={disabled}
                              onChange={() => toggleMatrixCell(u, p.key)}
                              className="rounded border-slate-300 text-blue-700 disabled:opacity-50"
                            />
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {rowIsMain ? (
                          <span className="text-[10px] font-semibold text-emerald-700">Protected</span>
                        ) : isDirty ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => saveMatrixRow(u)}
                            className="px-2.5 py-1 rounded bg-blue-700 hover:bg-blue-800 text-white font-semibold text-[11px]"
                          >
                            Save
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400">Saved</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit User & Permissions Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Edit User &amp; Permissions — {editTarget.username}
                </h3>
                <p className="text-[11px] text-slate-500">Update profile details and module permissions</p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Display Name</label>
                  <input
                    type="text"
                    required
                    value={editForm.displayName}
                    onChange={(e) => setEditForm((p) => ({ ...p, displayName: e.target.value }))}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Mobile</label>
                  <input
                    type="text"
                    required
                    value={editForm.mobile}
                    onChange={(e) => setEditForm((p) => ({ ...p, mobile: e.target.value }))}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Role</label>
                  <select
                    disabled={Boolean(editTarget.isMainAdmin || editTarget.id === 'USR-ADMIN')}
                    value={editForm.role}
                    onChange={(e) => setEditForm((p) => ({ ...p, role: e.target.value as UserRole }))}
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                  >
                    <option value="admin">Sub-Admin / Operator</option>
                    <option value="teacher">Teacher / Staff</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ERP_PERMISSIONS.map((perm) => {
                  const targetIsMain = Boolean(editTarget.isMainAdmin || editTarget.id === 'USR-ADMIN');
                  const checked = editForm.permissions.includes(perm.key);
                  const locked = targetIsMain || (perm.key === 'user_control' && !isMainAdmin);
                  return (
                    <label
                      key={perm.key}
                      className={`flex items-start gap-2 p-2.5 rounded-lg border text-xs ${
                        locked
                          ? 'bg-slate-50 border-slate-200 opacity-65 cursor-not-allowed'
                          : checked
                            ? 'bg-blue-50/70 border-blue-300 cursor-pointer'
                            : 'bg-white border-slate-200 cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={locked}
                        onChange={() => toggleEditPerm(perm.key)}
                        className="mt-0.5 rounded border-slate-300 text-blue-700"
                      />
                      <div>
                        <div className="font-semibold text-slate-900">{perm.label}</div>
                        <div className="text-[11px] text-slate-500">{perm.description}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Password Modal */}
      {pwdTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPassword}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Reset Password — {pwdTarget.displayName}
              </h3>
              <button
                type="button"
                onClick={() => setPwdTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="text-xs text-slate-500">
                Login Username: <span className="font-mono font-semibold text-slate-800">{pwdTarget.username}</span>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  New Password (min 6 characters)
                </label>
                <div className="relative">
                  <input
                    type={showResetPwd ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full pl-3 pr-9 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPwd((s) => !s)}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                  >
                    {showResetPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPwdTarget(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? 'Updating...' : 'Set Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: Deleted Data Record */}
      {tab === 'deleted-records' && <DeletedDataRecordPanel data={data} />}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-rose-700">Delete User Account</h3>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-xs text-slate-600 space-y-2">
              <p>
                Are you sure you want to permanently delete the portal account for{' '}
                <strong className="text-slate-900">{deleteTarget.displayName}</strong> (
                <span className="font-mono">{deleteTarget.username}</span>)?
              </p>
              <p className="text-rose-600">This user will immediately lose access to the ERP.</p>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDeleteUser}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {busy ? 'Deleting...' : 'Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
