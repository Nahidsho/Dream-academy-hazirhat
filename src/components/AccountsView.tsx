import React, { useMemo, useRef, useState } from 'react';
import type { ErpDatabase } from '../types/erp';
import { apiRequest, formatDateIN, formatINR } from '../utils/format';
import { PrintToolbar } from './PrintToolbar';

interface AccountsViewProps {
  data: Partial<ErpDatabase>;
  token: string;
  onStateUpdate: (next: Partial<ErpDatabase>) => void;
}

export const AccountsView: React.FC<AccountsViewProps> = ({ data, token, onStateUpdate }) => {
  const collections = data.FeeCollection || [];
  const salaries = data.Salary || [];
  const expenses = data.Expenses || [];
  const otherIncome = data.Income || [];

  const [expForm, setExpForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    category: 'Electricity & Utilities',
    description: '',
    amount: '',
    paidTo: '',
    paymentMode: 'Cash' as 'Cash' | 'UPI' | 'Bank Transfer',
  });
  const [incForm, setIncForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    source: 'Books & Uniform',
    description: '',
    amount: '',
  });
  const [saving, setSaving] = useState(false);
  const statementPrintRef = useRef<HTMLDivElement | null>(null);

  const totals = useMemo(() => {
    const feeIn = collections.reduce((s, c) => s + c.amountPaid, 0);
    const miscIn = otherIncome.reduce((s, i) => s + i.amount, 0);
    const salOut = salaries.reduce((s, x) => s + x.paidAmount, 0);
    const expOut = expenses.reduce((s, e) => s + e.amount, 0);
    const totalIncome = feeIn + miscIn;
    const totalExpense = salOut + expOut;
    return { feeIn, miscIn, salOut, expOut, totalIncome, totalExpense, netBalance: totalIncome - totalExpense };
  }, [collections, otherIncome, salaries, expenses]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/expenses',
        { method: 'POST', body: JSON.stringify({ ...expForm, amount: Number(expForm.amount) }) },
        token
      );
      onStateUpdate(res.state);
      setExpForm({ ...expForm, description: '', amount: '', paidTo: '' });
    } finally {
      setSaving(false);
    }
  };

  const handleAddIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ state: Partial<ErpDatabase> }>(
        '/api/income',
        { method: 'POST', body: JSON.stringify({ ...incForm, amount: Number(incForm.amount) }) },
        token
      );
      onStateUpdate(res.state);
      setIncForm({ ...incForm, description: '', amount: '' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print flex justify-end">
        <PrintToolbar
          targetRef={statementPrintRef}
          filename={`School_Accounting_Statement_${data.Settings?.session || '2026-2027'}`}
          format="a4"
          printLabel="Print Accounting Statement"
          pdfLabel="Save PDF"
          compact
        />
      </div>

      <div ref={statementPrintRef} className="print-sheet space-y-5">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs text-slate-500">Total School Income</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {formatINR(totals.totalIncome)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Fees: {formatINR(totals.feeIn)} · Other: {formatINR(totals.miscIn)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs text-slate-500">Total Expenditure</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-red-600">
            {formatINR(totals.totalExpense)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Salaries: {formatINR(totals.salOut)} · Bills: {formatINR(totals.expOut)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs text-slate-500">Net Cash / Bank Surplus</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-blue-700">
            {formatINR(totals.netBalance)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Session {data.Settings?.session}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs text-slate-500">Vouchers & Receipts</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {collections.length + otherIncome.length + expenses.length + salaries.length}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Audited entries</div>
        </div>
      </div>

      {/* Add Income & Add Expense Forms */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={handleAddExpense} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">Record School Expenditure</h3>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="date"
              required
              value={expForm.date}
              onChange={(e) => setExpForm({ ...expForm, date: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Category (e.g. Maintenance)"
              value={expForm.category}
              onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Paid To"
              value={expForm.paidTo}
              onChange={(e) => setExpForm({ ...expForm, paidTo: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              required
              min={1}
              placeholder="Amount (₹)"
              value={expForm.amount}
              onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <input
            type="text"
            required
            placeholder="Expense Description"
            value={expForm.description}
            onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
          >
            Add Expense Voucher
          </button>
        </form>

        <form onSubmit={handleAddIncome} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">Record Other School Income</h3>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="date"
              required
              value={incForm.date}
              onChange={(e) => setIncForm({ ...incForm, date: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Source (e.g. Grant / Uniform)"
              value={incForm.source}
              onChange={(e) => setIncForm({ ...incForm, source: e.target.value })}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <input
            type="text"
            required
            placeholder="Income Description"
            value={incForm.description}
            onChange={(e) => setIncForm({ ...incForm, description: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <div className="flex items-center gap-3">
            <input
              type="number"
              required
              min={1}
              placeholder="Amount (₹)"
              value={incForm.amount}
              onChange={(e) => setIncForm({ ...incForm, amount: e.target.value })}
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              Add Income Entry
            </button>
          </div>
        </form>
      </div>

      {/* Expense & Income Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 text-xs font-bold text-slate-900">
            School Expenses Register
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-2 px-4">Voucher</th>
                <th className="py-2 px-4">Category & Details</th>
                <th className="py-2 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {[...expenses].reverse().map((ex) => (
                <tr key={ex.id} className="border-b border-slate-100">
                  <td className="py-2 px-4 font-mono">
                    <div>{ex.voucherNo}</div>
                    <div className="text-[11px] text-slate-400">{formatDateIN(ex.date)}</div>
                  </td>
                  <td className="py-2 px-4">
                    <div className="font-medium text-slate-900">{ex.category}</div>
                    <div className="text-[11px] text-slate-500">{ex.description} ({ex.paidTo})</div>
                  </td>
                  <td className="py-2 px-4 text-right font-mono font-semibold text-red-600">
                    {formatINR(ex.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 text-xs font-bold text-slate-900">
            Other Income Register
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <th className="py-2 px-4">Ref</th>
                <th className="py-2 px-4">Source & Details</th>
                <th className="py-2 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {[...otherIncome].reverse().map((inc) => (
                <tr key={inc.id} className="border-b border-slate-100">
                  <td className="py-2 px-4 font-mono">
                    <div>{inc.referenceNo}</div>
                    <div className="text-[11px] text-slate-400">{formatDateIN(inc.date)}</div>
                  </td>
                  <td className="py-2 px-4">
                    <div className="font-medium text-slate-900">{inc.source}</div>
                    <div className="text-[11px] text-slate-500">{inc.description}</div>
                  </td>
                  <td className="py-2 px-4 text-right font-mono font-semibold text-emerald-700">
                    {formatINR(inc.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      </div>
    </div>
  );
};
