import React, { useMemo, useState } from 'react';
import {
  Download,
  Eye,
  Filter,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { AuditLogRecord, DeletedDataRecord, ErpDatabase } from '../types/erp';
import { toCsv } from '../utils/format';

interface DeletedDataRecordPanelProps {
  data: Partial<ErpDatabase>;
}

const DELETE_ACTION_PATTERN = /DELETE|DISCONTINUE|CLEAR/i;

export const DeletedDataRecordPanel: React.FC<DeletedDataRecordPanelProps> = ({ data }) => {
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState<string>('ALL');
  const [actorFilter, setActorFilter] = useState<string>('ALL');
  const [snapshotRecord, setSnapshotRecord] = useState<DeletedDataRecord | null>(null);

  const combinedRecords: DeletedDataRecord[] = useMemo(() => {
    const explicit = Array.isArray(data.DeletedRecords) ? data.DeletedRecords : [];
    const usersById = new Map((data.Users || []).map((u) => [u.id, u]));

    // Include legacy AuditLog delete entries that predate DeletedRecords
    const auditLogs: AuditLogRecord[] = Array.isArray(data.AuditLog) ? data.AuditLog : [];
    const legacyFromAudit: DeletedDataRecord[] = [];

    for (const log of auditLogs) {
      if (!DELETE_ACTION_PATTERN.test(log.action)) continue;
      // Skip if an explicit DeletedDataRecord was created within 3s by the same user for same module
      const logTime = new Date(log.timestamp).getTime();
      const alreadyTracked = explicit.some((ex) => {
        const exTime = new Date(ex.deletedAt).getTime();
        return (
          ex.deletedById === log.userId &&
          Math.abs(exTime - logTime) <= 3000 &&
          (ex.details.includes(log.details) || log.details.includes(ex.recordId) || ex.recordTitle.includes(log.details))
        );
      });
      if (alreadyTracked) continue;

      const userObj = usersById.get(log.userId);
      legacyFromAudit.push({
        id: `LEGACY-${log.id}`,
        deletedAt: log.timestamp,
        deletedById: log.userId,
        deletedByName:
          log.userName ||
          userObj?.displayName ||
          (log.userId === 'USR-SUPER-ADMIN' ? 'Super Admin' : log.userRole),
        deletedByUsername: log.username || userObj?.username || log.userId,
        deletedByRole: log.userRole,
        module: log.module,
        recordType: log.action.replace(/_/g, ' '),
        recordId: log.id,
        recordTitle: log.details,
        details: `Recorded via Audit Log (${log.action})`,
      });
    }

    return [...explicit, ...legacyFromAudit].sort((a, b) =>
      b.deletedAt.localeCompare(a.deletedAt)
    );
  }, [data.DeletedRecords, data.AuditLog, data.Users]);

  const moduleOptions = useMemo(() => {
    const mods = new Set(combinedRecords.map((r) => r.module).filter(Boolean));
    return ['ALL', ...Array.from(mods).sort()];
  }, [combinedRecords]);

  const actorOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const r of combinedRecords) {
      const key = r.deletedByUsername || r.deletedById;
      if (!map.has(key)) {
        map.set(key, {
          id: key,
          label: `${r.deletedByName} (@${r.deletedByUsername})`,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [combinedRecords]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return combinedRecords.filter((rec) => {
      if (moduleFilter !== 'ALL' && rec.module !== moduleFilter) return false;
      const actorKey = rec.deletedByUsername || rec.deletedById;
      if (actorFilter !== 'ALL' && actorKey !== actorFilter) return false;
      if (!q) return true;
      return (
        rec.recordTitle.toLowerCase().includes(q) ||
        rec.details.toLowerCase().includes(q) ||
        rec.deletedByName.toLowerCase().includes(q) ||
        rec.deletedByUsername.toLowerCase().includes(q) ||
        rec.deletedByRole.toLowerCase().includes(q) ||
        rec.recordType.toLowerCase().includes(q) ||
        rec.module.toLowerCase().includes(q) ||
        rec.recordId.toLowerCase().includes(q)
      );
    });
  }, [combinedRecords, moduleFilter, actorFilter, search]);

  const summaryStats = useMemo(() => {
    const feeDeletes = combinedRecords.filter(
      (r) => r.module === 'FeeCollection' || r.module === 'Discounts'
    ).length;
    const studentDeletes = combinedRecords.filter((r) => r.module === 'Students').length;
    const uniqueActors = new Set(
      combinedRecords.map((r) => r.deletedByUsername || r.deletedById)
    ).size;
    return {
      total: combinedRecords.length,
      feeDeletes,
      studentDeletes,
      uniqueActors,
    };
  }, [combinedRecords]);

  const handleExportCsv = () => {
    const rows = filtered.map((r) => ({
      DeletedAt: r.deletedAt.slice(0, 19).replace('T', ' '),
      DeletedByName: r.deletedByName,
      DeletedByUsername: r.deletedByUsername,
      DeletedByRole: r.deletedByRole,
      Module: r.module,
      RecordType: r.recordType,
      RecordID: r.recordId,
      RecordTitle: r.recordTitle,
      Details: r.details,
    }));
    const csv = toCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Deleted_Data_Records_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                Deleted Data Record &amp; Accountability Log
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Permanent record of every deleted or discontinued entry, showing which Admin or User deleted it and when.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500 uppercase">Total Deleted Records</div>
            <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">{summaryStats.total}</div>
          </div>
          <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200">
            <div className="text-[11px] font-semibold text-rose-800 uppercase">Student Deletions</div>
            <div className="text-xl font-bold font-mono text-rose-700 mt-0.5">{summaryStats.studentDeletes}</div>
          </div>
          <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200">
            <div className="text-[11px] font-semibold text-amber-800 uppercase">Fee / Discount Deletes</div>
            <div className="text-xl font-bold font-mono text-amber-700 mt-0.5">{summaryStats.feeDeletes}</div>
          </div>
          <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200">
            <div className="text-[11px] font-semibold text-blue-800 uppercase">Admins / Users Involved</div>
            <div className="text-xl font-bold font-mono text-blue-700 mt-0.5">{summaryStats.uniqueActors}</div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search deleted item, student, receipt, or admin/user name..."
              className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              {moduleOptions.map((mod) => (
                <option key={mod} value={mod}>
                  {mod === 'ALL' ? 'All Modules' : mod}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">All Admins / Users</option>
              {actorOptions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto max-h-[560px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
              <tr>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Deleted Date &amp; Time</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Deleted By (Admin / User)</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Module &amp; Type</th>
                <th className="py-3 px-4 font-semibold">Deleted Data / Record</th>
                <th className="py-3 px-4 font-semibold">Details</th>
                <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">Snapshot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    <ShieldAlert className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <div className="font-semibold text-slate-700">No deleted data records found</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Whenever an admin or staff user deletes any student, fee receipt, discount, exam, or setup record, it will be permanently logged here with their name and username.
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      <div>{rec.deletedAt.slice(0, 10)}</div>
                      <div className="text-slate-400">{rec.deletedAt.slice(11, 19)}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{rec.deletedByName}</div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono text-[11px] text-blue-700">@{rec.deletedByUsername}</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-bold uppercase text-slate-700">
                          {rec.deletedByRole}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="inline-block px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 font-semibold text-[11px]">
                        {rec.recordType}
                      </span>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">{rec.module}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{rec.recordTitle}</div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">ID: {rec.recordId}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-sm">
                      {rec.details}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {rec.snapshot ? (
                        <button
                          type="button"
                          onClick={() => setSnapshotRecord(rec)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-medium"
                        >
                          <Eye className="w-3 h-3" />
                          <span>View Data</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Snapshot Preview Modal */}
      {snapshotRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-xl w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h4 className="font-display text-sm font-bold text-slate-900">
                  Deleted Record Snapshot — {snapshotRecord.recordType}
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Deleted by <strong>{snapshotRecord.deletedByName}</strong> (@{snapshotRecord.deletedByUsername}) on{' '}
                  <span className="font-mono">{snapshotRecord.deletedAt.slice(0, 19).replace('T', ' ')}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSnapshotRecord(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900">
                <div><strong>Record:</strong> {snapshotRecord.recordTitle}</div>
                <div className="mt-0.5"><strong>Details:</strong> {snapshotRecord.details}</div>
              </div>
              <div className="bg-slate-950 text-slate-100 rounded-lg p-3 font-mono text-[11px] overflow-x-auto">
                <pre>{JSON.stringify(snapshotRecord.snapshot, null, 2)}</pre>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setSnapshotRecord(null)}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
