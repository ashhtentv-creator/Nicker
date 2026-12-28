import { useEffect, useState, type FormEvent } from 'react';
import {
  Gift,
  History,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Timer,
  Zap,
} from 'lucide-react';
import { ApiError, fetchRedeemHistory, redeemPromoCode } from '../lib/api';
import { useTheme } from '../lib/theme';
import type { TransactionRecord, UserProfile } from '../lib/types';
import { useToast } from './Toast';

interface RedeemCodePageProps {
  user: UserProfile;
  onUserChange: (user: UserProfile) => void;
  onOpenLegal: (kind: 'privacy' | 'terms') => void;
}

function formatUsd(amount: number): string {
  return `US$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatCountdown(remainingSeconds: number): string {
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function RedeemCodePage({ user, onUserChange, onOpenLegal }: RedeemCodePageProps) {
  const { isDark } = useTheme();
  const toast = useToast();

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [redemptions, setRedemptions] = useState<TransactionRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [cooldownEndsAt, setCooldownEndsAt] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const loadHistory = async (isManual = false) => {
    if (isManual) {
      setRefreshing(true);
    } else {
      setLoadingHistory(true);
    }
    try {
      const data = await fetchRedeemHistory();
      setRedemptions(data.redemptions);
      setCooldownEndsAt(data.cooldownEndsAt);
      if (data.user.balance !== user.balance) {
        onUserChange(data.user);
      }
      if (isManual) {
        toast.success('Redeem history updated.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load redeem history.');
    } finally {
      setLoadingHistory(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadHistory(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!cooldownEndsAt) {
      setRemainingSeconds(0);
      return;
    }

    const tick = () => {
      const diff = Math.max(0, Math.ceil((Date.parse(cooldownEndsAt) - Date.now()) / 1000));
      setRemainingSeconds(diff);
      if (diff === 0) {
        setCooldownEndsAt(null);
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [cooldownEndsAt]);

  const trimmedCode = code.trim();
  const onCooldown = remainingSeconds > 0;
  const canSubmit = trimmedCode.length > 0 && !submitting && !onCooldown;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!trimmedCode || submitting) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await redeemPromoCode(trimmedCode);
      setCode('');
      onUserChange(result.user);
      setRedemptions((prev) => [result.transaction, ...prev]);
      setCooldownEndsAt(result.cooldownEndsAt);
      toast.success(result.message);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        void loadHistory(false);
      }
      toast.error(err instanceof Error ? err.message : 'Unable to redeem code.');
    } finally {
      setSubmitting(false);
    }
  };

  const cardClass = isDark
    ? 'rounded-2xl border border-white/[0.09] bg-[#111113]'
    : 'rounded-2xl border border-zinc-200 bg-white';

  const metaItemClass = `inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12.5px] font-medium ${
    isDark
      ? 'border-white/[0.08] bg-white/[0.03] text-zinc-300'
      : 'border-zinc-200 bg-zinc-50 text-zinc-700'
  }`;

  return (
    <div className="animate-pcc-fade space-y-6">
      {/* Page Header */}
      <header>
        <h1
          className={`text-[30px] font-bold leading-tight tracking-tight sm:text-[34px] ${
            isDark ? 'text-white' : 'text-zinc-950'
          }`}
        >
          Redeem Code
        </h1>
        <p className={`mt-1.5 text-[15px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
          Redeem a one-time code to credit your balance
        </p>
      </header>

      {/* Hero Intro Card */}
      <section className={`${cardClass} p-6 sm:p-7`}>
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div
            className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border ${
              isDark
                ? 'border-white/[0.12] bg-gradient-to-br from-white/[0.14] to-white/[0.04] text-white'
                : 'border-zinc-200 bg-gradient-to-br from-zinc-100 to-zinc-50 text-zinc-900'
            }`}
            aria-hidden="true"
          >
            <Gift className="h-7 w-7" strokeWidth={1.75} />
          </div>

          <div className="min-w-0 flex-1">
            <h2
              className={`text-[24px] font-bold tracking-tight ${
                isDark ? 'text-white' : 'text-zinc-950'
              }`}
            >
              Redeem a code
            </h2>
            <p
              className={`mt-1.5 max-w-2xl text-[15px] leading-relaxed ${
                isDark ? 'text-zinc-400' : 'text-zinc-600'
              }`}
            >
              Got a promo or drop code? Cash it in for instant balance - first come, first served.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className={metaItemClass}>
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>One-time use</span>
              </span>
              <span className={metaItemClass}>
                <Zap className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Instant credit</span>
              </span>
              <span className={metaItemClass}>
                <Timer className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>5 min cooldown</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Grid: Enter Code + Redeem History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:items-start">
        {/* Enter Your Code Card */}
        <section className={`${cardClass} p-6 sm:p-7`}>
          <div className="flex items-center gap-2">
            <Sparkles
              className={`h-5 w-5 shrink-0 ${isDark ? 'text-white' : 'text-zinc-950'}`}
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <h2
              className={`text-[19px] font-semibold tracking-tight ${
                isDark ? 'text-white' : 'text-zinc-950'
              }`}
            >
              Enter your code
            </h2>
          </div>
          <p
            className={`mt-2 text-[14.5px] leading-relaxed ${
              isDark ? 'text-zinc-400' : 'text-zinc-600'
            }`}
          >
            Paste or type the code exactly as it was shared. Codes are case-insensitive.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="redeem-code-input"
                className={`mb-2 block text-[14px] font-medium ${
                  isDark ? 'text-zinc-200' : 'text-zinc-700'
                }`}
              >
                Code
              </label>
              <div className="relative">
                <Gift
                  className={`pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 ${
                    isDark ? 'text-zinc-400' : 'text-zinc-500'
                  }`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id="redeem-code-input"
                  type="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 64))}
                  placeholder="A1B2C3D4E5F6"
                  className={`h-12 w-full rounded-xl border pl-11 pr-4 font-mono text-[15px] tracking-[0.14em] uppercase transition-colors focus:outline-none focus:ring-2 focus:ring-red-500/40 ${
                    isDark
                      ? 'border-white/[0.12] bg-[#0a0a0c] text-white placeholder:text-zinc-500 focus:border-red-500/60'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-950 placeholder:text-zinc-400 focus:border-red-500/60'
                  }`}
                />
              </div>
            </div>

            <div
              className={`flex items-start gap-2.5 text-[13.5px] leading-snug ${
                isDark ? 'text-zinc-400' : 'text-zinc-500'
              }`}
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Each code can only be used once, by the first person to redeem it.</span>
            </div>

            <button
              type="submit"
              disabled={!canSubmit}
              className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14.5px] font-semibold transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                canSubmit
                  ? 'cursor-pointer bg-red-600 text-white hover:bg-red-500 active:scale-[0.99]'
                  : isDark
                    ? 'cursor-not-allowed bg-zinc-700/75 text-zinc-300'
                    : 'cursor-not-allowed bg-zinc-200 text-zinc-500'
              }`}
            >
              {submitting ? (
                <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
              ) : onCooldown ? (
                <Timer className="h-4.5 w-4.5" strokeWidth={1.9} aria-hidden="true" />
              ) : (
                <Gift className="h-4.5 w-4.5" strokeWidth={1.9} aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? 'Redeeming...'
                  : onCooldown
                    ? `Cooldown · ${formatCountdown(remainingSeconds)}`
                    : 'Redeem code'}
              </span>
            </button>

            <p className={`text-[13.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
              Your balance updates immediately after a successful redeem.
            </p>
          </form>
        </section>

        {/* Redeem History Card */}
        <section className={`${cardClass} p-6 sm:p-7`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <History
                  className={`h-5 w-5 shrink-0 ${isDark ? 'text-white' : 'text-zinc-950'}`}
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <h2
                  className={`text-[19px] font-semibold tracking-tight ${
                    isDark ? 'text-white' : 'text-zinc-950'
                  }`}
                >
                  Redeem history
                </h2>
              </div>
              <p className={`mt-1.5 text-[14.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
                Codes you have successfully claimed.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void loadHistory(true)}
              disabled={refreshing}
              className={`inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-[13.5px] font-medium transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                isDark
                  ? 'border-white/[0.12] bg-[#151518] text-zinc-100 hover:border-white/[0.22] hover:bg-[#1b1b1f]'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-800 hover:border-zinc-300 hover:bg-zinc-100'
              }`}
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>

          <div className="mt-5">
            {loadingHistory ? (
              <div className="space-y-3" aria-busy="true">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className={`h-16 rounded-xl ${isDark ? 'bg-white/[0.04]' : 'bg-zinc-100'}`}
                  />
                ))}
              </div>
            ) : redemptions.length === 0 ? (
              <div
                className={`flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-12 text-center ${
                  isDark
                    ? 'border-white/[0.12] bg-[#0b0b0e]'
                    : 'border-zinc-300 bg-zinc-50/70'
                }`}
              >
                <div
                  className={`flex h-14 w-14 items-center justify-center rounded-full ${
                    isDark ? 'bg-white/[0.08] text-white' : 'bg-zinc-200 text-zinc-900'
                  }`}
                  aria-hidden="true"
                >
                  <Gift className="h-6 w-6" strokeWidth={1.75} />
                </div>
                <h3
                  className={`mt-4 text-[17px] font-semibold tracking-tight ${
                    isDark ? 'text-white' : 'text-zinc-950'
                  }`}
                >
                  No redemptions yet
                </h3>
                <p
                  className={`mt-2 max-w-xs text-[14px] leading-relaxed ${
                    isDark ? 'text-zinc-400' : 'text-zinc-500'
                  }`}
                >
                  Once you claim a code, it will show up here with the amount and the exact time it
                  was credited to your wallet.
                </p>
              </div>
            ) : (
              <ul
                className={`divide-y rounded-xl border ${
                  isDark
                    ? 'divide-white/[0.06] border-white/[0.08] bg-[#0b0b0e]'
                    : 'divide-zinc-200 border-zinc-200 bg-zinc-50/50'
                }`}
              >
                {redemptions.map((item) => {
                  const displayCode =
                    item.referenceId ||
                    item.description.match(/Redeemed\s+([A-Z0-9_-]+)/i)?.[1]?.toUpperCase() ||
                    'CODE';
                  return (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-4 px-4 py-3.5"
                    >
                      <div className="min-w-0">
                        <div
                          className={`truncate font-mono text-[14px] font-semibold tracking-wide ${
                            isDark ? 'text-white' : 'text-zinc-950'
                          }`}
                        >
                          {displayCode}
                        </div>
                        <div
                          className={`mt-0.5 truncate text-[12.5px] ${
                            isDark ? 'text-zinc-400' : 'text-zinc-500'
                          }`}
                        >
                          {formatDateTime(item.createdAt)}
                        </div>
                      </div>
                      <div
                        className={`shrink-0 font-mono text-[14.5px] font-semibold tabular-nums ${
                          isDark ? 'text-emerald-400' : 'text-emerald-600'
                        }`}
                      >
                        +{formatUsd(item.amount)}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Clean Footer */}
      <footer
        className={`mt-8 border-t pt-6 pb-2 text-center ${
          isDark ? 'border-white/[0.08]' : 'border-zinc-200'
        }`}
      >
        <div
          className={`flex items-center justify-center gap-3 text-[13px] ${
            isDark ? 'text-zinc-400' : 'text-zinc-500'
          }`}
        >
          <button
            type="button"
            onClick={() => onOpenLegal('privacy')}
            className={`cursor-pointer transition-colors focus:outline-none focus-visible:underline ${
              isDark ? 'hover:text-white' : 'hover:text-zinc-950'
            }`}
          >
            Privacy Policy
          </button>
          <span className={isDark ? 'text-zinc-700' : 'text-zinc-300'} aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            onClick={() => onOpenLegal('terms')}
            className={`cursor-pointer transition-colors focus:outline-none focus-visible:underline ${
              isDark ? 'hover:text-white' : 'hover:text-zinc-950'
            }`}
          >
            Terms of Service
          </button>
        </div>
        <p className={`mt-2.5 text-[12px] ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>
          © 2026 PokemonCC.xyz. All rights reserved.
        </p>
      </footer>
    </div>
  );
}
