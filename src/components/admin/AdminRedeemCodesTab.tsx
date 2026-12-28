import { useState, type FormEvent } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import {
  createAdminRedeemCode,
  deleteAdminRedeemCode,
  updateAdminRedeemCode,
} from '../../lib/api';
import { useTheme } from '../../lib/theme';
import type { AdminRedeemCodeRow } from '../../lib/types';
import { useToast } from '../Toast';

interface AdminRedeemCodesTabProps {
  codes: AdminRedeemCodeRow[];
  onCodesChange: (codes: AdminRedeemCodeRow[]) => void;
}

export function AdminRedeemCodesTab({ codes, onCodesChange }: AdminRedeemCodesTabProps) {
  const { isDark } = useTheme();
  const toast = useToast();

  const [codeInput, setCodeInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [maxUsesInput, setMaxUsesInput] = useState('1');
  const [expiresInput, setExpiresInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(amountInput);
    const maxUses = Math.floor(Number(maxUsesInput));
    if (!codeInput.trim() || !Number.isFinite(amount) || amount <= 0 || maxUses < 1) {
      toast.error('Enter a valid code, positive amount, and max uses.');
      return;
    }
    setCreating(true);
    try {
      const res = await createAdminRedeemCode({
        code: codeInput.trim().toUpperCase(),
        amount,
        label: labelInput.trim() || 'Promo Credit',
        maxUses,
        expiresAt: expiresInput.trim() ? expiresInput.trim() : null,
      });
      onCodesChange([res.code, ...codes]);
      setCodeInput('');
      setAmountInput('');
      setLabelInput('');
      setMaxUsesInput('1');
      setExpiresInput('');
      toast.success(`Redeem code ${res.code.code} created.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create redeem code.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleDisabled = async (record: AdminRedeemCodeRow) => {
    setBusyId(record.id);
    try {
      const res = await updateAdminRedeemCode(record.id, { disabled: !record.disabled });
      onCodesChange(codes.map((c) => (c.id === res.code.id ? res.code : c)));
      toast.success(res.code.disabled ? 'Code disabled.' : 'Code enabled.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update code.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await deleteAdminRedeemCode(id);
      onCodesChange(codes.filter((c) => c.id !== id));
      toast.success('Redeem code deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete code.');
    } finally {
      setBusyId(null);
    }
  };

  const cardClass = isDark
    ? 'border-white/[0.1] bg-[#141416]/95'
    : 'border-zinc-200 bg-white shadow-xs';
  const inputClass = isDark
    ? 'border-white/[0.12] bg-[#0f0f12] text-white placeholder-zinc-500 focus:border-white/25'
    : 'border-zinc-300 bg-white text-zinc-950 placeholder-zinc-400 focus:border-zinc-500';

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => void handleCreate(e)}
        className={`rounded-2xl border p-5 ${cardClass}`}
      >
        <h2 className={`text-[16px] font-semibold ${isDark ? 'text-white' : 'text-zinc-950'}`}>
          Create redeem code
        </h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            placeholder="CODE (e.g. DROP25)"
            maxLength={40}
            className={`h-10 rounded-xl border px-3 font-mono text-[13.5px] focus:outline-none ${inputClass}`}
          />
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            placeholder="Amount ($)"
            className={`h-10 rounded-xl border px-3 font-mono text-[13.5px] tabular-nums focus:outline-none ${inputClass}`}
          />
          <input
            type="text"
            value={labelInput}
            onChange={(e) => setLabelInput(e.target.value)}
            placeholder="Label (optional)"
            maxLength={80}
            className={`h-10 rounded-xl border px-3 text-[13.5px] focus:outline-none ${inputClass}`}
          />
          <input
            type="number"
            min="1"
            step="1"
            value={maxUsesInput}
            onChange={(e) => setMaxUsesInput(e.target.value)}
            placeholder="Max uses"
            className={`h-10 rounded-xl border px-3 font-mono text-[13.5px] tabular-nums focus:outline-none ${inputClass}`}
          />
          <input
            type="date"
            value={expiresInput}
            onChange={(e) => setExpiresInput(e.target.value)}
            aria-label="Expiration date"
            className={`h-10 rounded-xl border px-3 text-[13.5px] focus:outline-none ${inputClass}`}
          />
        </div>
        <div className="mt-4">
          <button
            type="submit"
            disabled={creating}
            className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold transition-colors disabled:opacity-50 ${
              isDark
                ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                : 'bg-zinc-900 text-white hover:bg-zinc-800'
            }`}
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            <span>Create code</span>
          </button>
        </div>
      </form>

      {codes.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed px-6 py-12 text-center text-[14px] ${
            isDark ? 'border-white/[0.12] text-zinc-400' : 'border-zinc-300 text-zinc-600'
          }`}
        >
          No admin redeem codes yet.
        </div>
      ) : (
        <div className={`overflow-x-auto rounded-2xl border ${cardClass}`}>
          <table className="w-full min-w-[620px] text-left text-[13.5px]">
            <thead
              className={`border-b text-[12px] font-medium ${
                isDark ? 'border-white/[0.08] text-zinc-400' : 'border-zinc-200 text-zinc-500'
              }`}
            >
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Label</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3 text-right">Uses</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${isDark ? 'divide-white/[0.06]' : 'divide-zinc-100'}`}>
              {codes.map((c) => {
                const expired = Boolean(c.expiresAt && Date.parse(c.expiresAt) <= Date.now());
                const depleted = c.usedCount >= c.maxUses;
                const statusLabel = c.disabled
                  ? 'Disabled'
                  : expired
                    ? 'Expired'
                    : depleted
                      ? 'Used up'
                      : 'Active';
                const busy = busyId === c.id;
                return (
                  <tr key={c.id}>
                    <td className="px-4 py-3 font-mono font-semibold">{c.code}</td>
                    <td className={`px-4 py-3 ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>
                      {c.label}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      ${c.amount.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {c.usedCount}/{c.maxUses}
                    </td>
                    <td
                      className={`px-4 py-3 font-medium ${
                        statusLabel === 'Active'
                          ? isDark
                            ? 'text-emerald-400'
                            : 'text-emerald-700'
                          : isDark
                            ? 'text-zinc-400'
                            : 'text-zinc-500'
                      }`}
                    >
                      {statusLabel}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleDisabled(c)}
                          className={`h-8 cursor-pointer rounded-lg border px-2.5 text-[12px] font-medium ${
                            isDark
                              ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                              : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                          }`}
                        >
                          {c.disabled ? 'Enable' : 'Disable'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Delete ${c.code}`}
                          onClick={() => void handleDelete(c.id)}
                          className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border ${
                            isDark
                              ? 'border-white/[0.12] text-red-400 hover:bg-red-950/30'
                              : 'border-zinc-300 text-red-600 hover:bg-red-50'
                          }`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
