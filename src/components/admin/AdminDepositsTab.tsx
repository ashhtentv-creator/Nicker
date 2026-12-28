import { useMemo, useState } from 'react';
import { Check, Loader2, Search, X } from 'lucide-react';
import { reviewAdminDeposit } from '../../lib/api';
import { useTheme } from '../../lib/theme';
import type { AdminDepositRow } from '../../lib/types';
import { useToast } from '../Toast';

interface AdminDepositsTabProps {
  deposits: AdminDepositRow[];
  onUpdated: (next: AdminDepositRow) => void;
}

type DepositFilter = 'Pending' | 'Completed' | 'Rejected' | 'All';
const FILTERS: DepositFilter[] = ['Pending', 'Completed', 'Rejected', 'All'];

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function AdminDepositsTab({ deposits, onUpdated }: AdminDepositsTabProps) {
  const { isDark } = useTheme();
  const toast = useToast();
  const [filter, setFilter] = useState<DepositFilter>('Pending');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return deposits.filter((tx) => {
      if (filter !== 'All' && tx.status !== filter) return false;
      if (!q) return true;
      return (
        tx.username.toLowerCase().includes(q) ||
        (tx.referenceId ?? '').toLowerCase().includes(q) ||
        (tx.senderTag ?? '').toLowerCase().includes(q) ||
        (tx.method ?? '').toLowerCase().includes(q)
      );
    });
  }, [deposits, filter, query]);

  const handleReview = async (tx: AdminDepositRow, action: 'approve' | 'reject') => {
    setBusyId(tx.id);
    try {
      const note = (noteById[tx.id] ?? '').trim();
      const res = await reviewAdminDeposit(tx.id, { action, note: note || undefined });
      onUpdated(res.deposit);
      setNoteById((prev) => {
        const next = { ...prev };
        delete next[tx.id];
        return next;
      });
      if (action === 'approve') {
        toast.success(
          res.referralRewardCredited
            ? `Approved ${formatUsd(tx.amount)} for ${tx.username} (referral bonus credited).`
            : `Approved ${formatUsd(tx.amount)} for ${tx.username}.`
        );
      } else {
        toast.success(`Rejected deposit for ${tx.username}.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to review deposit.');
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
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search username, sender tag, ref..."
            className={`h-10 w-full rounded-xl border pl-9 pr-3 text-[13.5px] focus:outline-none ${inputClass}`}
          />
        </div>

        <div
          role="tablist"
          className={`inline-flex w-fit items-center gap-1 rounded-xl border p-1 ${
            isDark ? 'border-white/[0.08] bg-[#121215]' : 'border-zinc-200 bg-zinc-100'
          }`}
        >
          {FILTERS.map((f) => {
            const active = filter === f;
            return (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f)}
                className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                  active
                    ? isDark
                      ? 'bg-zinc-800 text-white'
                      : 'bg-white text-zinc-950 shadow-xs'
                    : isDark
                      ? 'text-zinc-400 hover:text-white'
                      : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {f}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed px-6 py-12 text-center text-[14px] ${
            isDark ? 'border-white/[0.12] text-zinc-400' : 'border-zinc-300 text-zinc-600'
          }`}
        >
          No {filter === 'All' ? '' : filter.toLowerCase() + ' '}deposits found.
        </div>
      ) : (
        <div className={`overflow-hidden rounded-2xl border ${cardClass}`}>
          <ul className={`divide-y ${isDark ? 'divide-white/[0.08]' : 'divide-zinc-200'}`}>
            {filtered.map((tx) => {
              const isPending = tx.status === 'Pending';
              const busy = busyId === tx.id;
              return (
                <li key={tx.id} className="space-y-3 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span
                          className={`text-[15px] font-semibold ${
                            isDark ? 'text-white' : 'text-zinc-950'
                          }`}
                        >
                          {tx.username}
                        </span>
                        <span aria-hidden="true" className="text-zinc-500">
                          ·
                        </span>
                        <span className={`text-[13px] ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>
                          {tx.method || 'Deposit'}
                        </span>
                        <span aria-hidden="true" className="text-zinc-500">
                          ·
                        </span>
                        <span
                          className={`text-[12.5px] font-medium ${
                            tx.status === 'Completed'
                              ? isDark
                                ? 'text-emerald-400'
                                : 'text-emerald-700'
                              : tx.status === 'Rejected'
                                ? isDark
                                  ? 'text-red-400'
                                  : 'text-red-700'
                                : isDark
                                  ? 'text-amber-400'
                                  : 'text-amber-700'
                          }`}
                        >
                          {tx.status}
                        </span>
                      </div>

                      <div
                        className={`mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] tabular-nums ${
                          isDark ? 'text-zinc-400' : 'text-zinc-500'
                        }`}
                      >
                        {tx.senderTag && <span>From: {tx.senderTag}</span>}
                        {tx.referenceId && (
                          <span className="font-mono">Ref: {tx.referenceId}</span>
                        )}
                        <span>{formatDateTime(tx.createdAt)}</span>
                      </div>
                      {tx.description && (
                        <p className={`mt-1 text-[12.5px] ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                          {tx.description}
                        </p>
                      )}
                    </div>

                    <div
                      className={`shrink-0 font-mono text-[18px] font-semibold tabular-nums ${
                        isDark ? 'text-white' : 'text-zinc-950'
                      }`}
                    >
                      {formatUsd(tx.amount)}
                    </div>
                  </div>

                  {isPending && (
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        maxLength={200}
                        value={noteById[tx.id] ?? ''}
                        onChange={(e) =>
                          setNoteById((prev) => ({ ...prev, [tx.id]: e.target.value }))
                        }
                        placeholder="Optional review note..."
                        className={`h-9 flex-1 rounded-lg border px-3 text-[13px] focus:outline-none ${inputClass}`}
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReview(tx, 'approve')}
                          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReview(tx, 'reject')}
                          className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-[13px] font-medium transition-colors disabled:opacity-50 ${
                            isDark
                              ? 'border-white/[0.12] text-red-400 hover:bg-red-950/30'
                              : 'border-zinc-300 text-red-600 hover:bg-red-50'
                          }`}
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
