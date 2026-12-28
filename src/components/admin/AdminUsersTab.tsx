import { useMemo, useState } from 'react';
import { Loader2, Search, ShieldCheck, ShieldOff, ShieldPlus } from 'lucide-react';
import {
  adjustAdminUserBalance,
  reviewAdminUserDeletion,
  updateAdminUserRole,
} from '../../lib/api';
import { useTheme } from '../../lib/theme';
import type { AdminUserRow } from '../../lib/types';
import { useToast } from '../Toast';

interface AdminUsersTabProps {
  currentUserId: string;
  users: AdminUserRow[];
  onRefresh: () => Promise<void>;
}

export function AdminUsersTab({ currentUserId, users, onRefresh }: AdminUsersTabProps) {
  const { isDark } = useTheme();
  const toast = useToast();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'admins' | 'deletion'>('all');
  const [adjustingUserId, setAdjustingUserId] = useState<string | null>(null);
  const [confirmRoleUserId, setConfirmRoleUserId] = useState<string | null>(null);
  const [deltaInput, setDeltaInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (filter === 'admins' && u.role !== 'admin') return false;
      if (filter === 'deletion' && !u.deletionRequestedAt) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        (u.email ?? '').toLowerCase().includes(q) ||
        (u.telegramHandle ?? '').toLowerCase().includes(q)
      );
    });
  }, [users, query, filter]);

  const handleAdjustBalance = async (userId: string) => {
    const delta = Number(deltaInput);
    if (!Number.isFinite(delta) || delta === 0) {
      toast.error('Enter a non-zero amount (use negative to deduct).');
      return;
    }
    setBusyId(userId);
    try {
      await adjustAdminUserBalance(userId, {
        delta,
        reason: reasonInput.trim() || undefined,
      });
      setAdjustingUserId(null);
      setDeltaInput('');
      setReasonInput('');
      toast.success('Balance updated.');
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to adjust balance.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRoleToggle = async (u: AdminUserRow) => {
    const nextRole = u.role === 'admin' ? 'user' : 'admin';
    setBusyId(u.id);
    try {
      await updateAdminUserRole(u.id, nextRole);
      setConfirmRoleUserId(null);
      toast.success(
        nextRole === 'admin'
          ? `${u.username} now has admin access.`
          : `Removed admin access from ${u.username}.`
      );
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to change role.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletionReview = async (u: AdminUserRow, action: 'approve' | 'dismiss') => {
    setBusyId(u.id);
    try {
      await reviewAdminUserDeletion(u.id, action);
      toast.success(
        action === 'approve'
          ? `${u.username} deactivated and signed out.`
          : `Deletion request dismissed for ${u.username}.`
      );
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to review deletion request.');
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

  const pendingDeletionsCount = users.filter((u) => Boolean(u.deletionRequestedAt)).length;
  const adminsCount = users.filter((u) => u.role === 'admin').length;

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
            placeholder="Search username, email, Telegram..."
            className={`h-10 w-full rounded-xl border pl-9 pr-3 text-[13.5px] focus:outline-none ${inputClass}`}
          />
        </div>

        <div
          role="tablist"
          className={`inline-flex w-fit flex-wrap items-center gap-1 rounded-xl border p-1 ${
            isDark ? 'border-white/[0.08] bg-[#121215]' : 'border-zinc-200 bg-zinc-100'
          }`}
        >
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'all'}
            onClick={() => setFilter('all')}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium ${
              filter === 'all'
                ? isDark
                  ? 'bg-zinc-800 text-white'
                  : 'bg-white text-zinc-950 shadow-xs'
                : isDark
                  ? 'text-zinc-400 hover:text-white'
                  : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            All users ({users.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'admins'}
            onClick={() => setFilter('admins')}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium ${
              filter === 'admins'
                ? isDark
                  ? 'bg-zinc-800 text-white'
                  : 'bg-white text-zinc-950 shadow-xs'
                : isDark
                  ? 'text-zinc-400 hover:text-white'
                  : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Admins ({adminsCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filter === 'deletion'}
            onClick={() => setFilter('deletion')}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-[12.5px] font-medium ${
              filter === 'deletion'
                ? isDark
                  ? 'bg-zinc-800 text-white'
                  : 'bg-white text-zinc-950 shadow-xs'
                : isDark
                  ? 'text-zinc-400 hover:text-white'
                  : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            Deletion requests ({pendingDeletionsCount})
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed px-6 py-12 text-center text-[14px] ${
            isDark ? 'border-white/[0.12] text-zinc-400' : 'border-zinc-300 text-zinc-600'
          }`}
        >
          No matching accounts found.
        </div>
      ) : (
        <div className={`overflow-hidden rounded-2xl border ${cardClass}`}>
          <ul className={`divide-y ${isDark ? 'divide-white/[0.08]' : 'divide-zinc-200'}`}>
            {filtered.map((u) => {
              const isSelf = u.id === currentUserId;
              const isDeleted = Boolean(u.deletedAt);
              const busy = busyId === u.id;
              const adjusting = adjustingUserId === u.id;
              return (
                <li key={u.id} className="space-y-3 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="text-[15px] font-semibold">{u.username}</span>
                        {isSelf && (
                          <span className="text-[12px] text-zinc-500">(You)</span>
                        )}
                        {u.role === 'admin' && (
                          <span
                            className={`inline-flex items-center gap-1 text-[12px] font-medium ${
                              isDark ? 'text-amber-400' : 'text-amber-700'
                            }`}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Admin
                          </span>
                        )}
                        {isDeleted && (
                          <span className="text-[12px] font-medium text-red-400">Deactivated</span>
                        )}
                        {u.twoFactorEnabled && (
                          <span className="text-[12px] text-emerald-500">2FA on</span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-zinc-400">
                        <span>{u.email ?? 'No email'}</span>
                        {u.telegramHandle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{u.telegramHandle}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{u.ordersCount} orders</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{u.openTicketsCount} open tickets</span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="font-mono text-[16px] font-semibold tabular-nums">
                        ${u.balance.toFixed(2)}
                      </div>
                      <div className="text-[11.5px] text-zinc-500">balance</div>
                    </div>
                  </div>

                  {u.deletionRequestedAt && !isDeleted && (
                    <div
                      className={`flex flex-col gap-2.5 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                        isDark
                          ? 'border-red-500/35 bg-red-950/20'
                          : 'border-red-200 bg-red-50'
                      }`}
                    >
                      <div className="text-[13px]">
                        <span className={isDark ? 'font-medium text-red-300' : 'font-medium text-red-800'}>
                          Pending deletion request
                        </span>
                        {u.deletionReason && (
                          <p className="mt-0.5 text-zinc-400">Reason: {u.deletionReason}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy || isSelf}
                          onClick={() => void handleDeletionReview(u, 'approve')}
                          className="h-8 cursor-pointer rounded-lg bg-red-600 px-3 text-[12px] font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                        >
                          Approve deletion
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeletionReview(u, 'dismiss')}
                          className={`h-8 cursor-pointer rounded-lg border px-3 text-[12px] font-medium ${
                            isDark ? 'border-white/[0.15] text-zinc-200' : 'border-zinc-300 bg-white'
                          }`}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}

                  {!isDeleted && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustingUserId(adjusting ? null : u.id);
                          setDeltaInput('');
                          setReasonInput('');
                        }}
                        className={`h-8 cursor-pointer rounded-lg border px-3 text-[12px] font-medium ${
                          isDark
                            ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                            : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        Adjust balance
                      </button>

                      {!isSelf &&
                        (confirmRoleUserId === u.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRoleToggle(u)}
                              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold disabled:opacity-50 ${
                                u.role === 'admin'
                                  ? 'bg-red-600 text-white hover:bg-red-500'
                                  : isDark
                                    ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                                    : 'bg-zinc-900 text-white hover:bg-zinc-800'
                              }`}
                            >
                              {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                              <span>
                                {u.role === 'admin' ? 'Confirm remove admin' : 'Confirm make admin'}
                              </span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmRoleUserId(null)}
                              className={`h-8 cursor-pointer rounded-lg border px-2.5 text-[12px] font-medium ${
                                isDark
                                  ? 'border-white/[0.12] text-zinc-300 hover:bg-white/[0.06]'
                                  : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                              }`}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmRoleUserId(u.id)}
                            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[12px] font-medium disabled:opacity-50 ${
                              u.role === 'admin'
                                ? isDark
                                  ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                                  : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                                : isDark
                                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                            }`}
                          >
                            {u.role === 'admin' ? (
                              <ShieldOff className="h-3.5 w-3.5" />
                            ) : (
                              <ShieldPlus className="h-3.5 w-3.5" />
                            )}
                            <span>{u.role === 'admin' ? 'Remove admin' : 'Make admin'}</span>
                          </button>
                        ))}
                    </div>
                  )}

                  {adjusting && (
                    <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
                      <input
                        type="number"
                        step="0.01"
                        value={deltaInput}
                        onChange={(e) => setDeltaInput(e.target.value)}
                        placeholder="+25.00 or -10.00"
                        className={`h-9 w-full rounded-lg border px-3 font-mono text-[13px] tabular-nums focus:outline-none sm:w-40 ${inputClass}`}
                      />
                      <input
                        type="text"
                        maxLength={120}
                        value={reasonInput}
                        onChange={(e) => setReasonInput(e.target.value)}
                        placeholder="Reason (optional)"
                        className={`h-9 flex-1 rounded-lg border px-3 text-[13px] focus:outline-none ${inputClass}`}
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAdjustBalance(u.id)}
                        className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-semibold disabled:opacity-50 ${
                          isDark
                            ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                            : 'bg-zinc-900 text-white hover:bg-zinc-800'
                        }`}
                      >
                        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>Apply</span>
                      </button>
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
