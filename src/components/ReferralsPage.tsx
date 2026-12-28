import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  DollarSign,
  Gift,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import { fetchReferrals } from '../lib/api';
import { useTheme } from '../lib/theme';
import type { ReferralSummary, UserProfile } from '../lib/types';
import { useToast } from './Toast';

interface ReferralsPageProps {
  user: UserProfile;
  onUserChange: (user: UserProfile) => void;
  onOpenLegal: (kind: 'privacy' | 'terms') => void;
}

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function ReferralsPage({ user, onUserChange, onOpenLegal }: ReferralsPageProps) {
  const { isDark } = useTheme();
  const toast = useToast();

  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedField, setCopiedField] = useState<'url' | 'code' | null>(null);

  const loadReferrals = async (isManual = false) => {
    if (isManual) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const data = await fetchReferrals();
      setSummary(data);
      if (data.user.balance !== user.balance) {
        onUserChange(data.user);
      }
      if (isManual) {
        toast.success('Referral stats refreshed.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load referral program.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadReferrals(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const referralCode = summary?.referralCode || user.referralCode;
  const referralUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://pokemoncc.xyz';
    return `${origin}/?ref=${encodeURIComponent(referralCode)}`;
  }, [referralCode]);

  const totalReferrals = summary?.totalReferrals ?? 0;
  const paidReferrals = summary?.paidReferrals ?? 0;
  const pendingReferrals = summary?.pendingReferrals ?? 0;
  const totalRewards = summary?.totalRewards ?? 0;
  const totalDeposits = summary?.totalDeposits ?? 0;
  const referredUsers = summary?.referredUsers ?? [];
  const minDeposit = summary?.minQualifyingDeposit ?? 100;
  const commissionPct = Math.round((summary?.commissionRate ?? 0.05) * 100);

  const handleCopy = async (value: string, field: 'url' | 'code', label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      toast.success(`${label} copied.`);
      window.setTimeout(() => {
        setCopiedField((current) => (current === field ? null : current));
      }, 1600);
    } catch {
      toast.info(`${label}: ${value}`);
    }
  };

  const cardClass = isDark
    ? 'rounded-2xl border border-white/[0.09] bg-[#111113]'
    : 'rounded-2xl border border-zinc-200 bg-white';

  const inputClass = `h-12 w-full rounded-xl border px-3.5 text-[14.5px] font-medium focus:outline-none ${
    isDark
      ? 'border-white/[0.1] bg-[#0a0a0c] text-white'
      : 'border-zinc-200 bg-zinc-50 text-zinc-950'
  }`;

  const copyBtnClass = `flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
    isDark
      ? 'border-white/[0.12] bg-[#151518] text-zinc-200 hover:border-white/[0.24] hover:bg-[#1c1c20] hover:text-white'
      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-950'
  }`;

  return (
    <div className="animate-pcc-fade space-y-6">
      {/* Page Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1
            className={`text-[30px] font-bold leading-tight tracking-tight sm:text-[34px] ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            Referral Program
          </h1>
          <p className={`mt-1.5 text-[15px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
            Invite friends and earn rewards
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadReferrals(true)}
          disabled={refreshing}
          className={`inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-[13.5px] font-medium transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
            isDark
              ? 'border-white/[0.1] bg-[#111113] text-zinc-300 hover:border-white/[0.2] hover:text-white'
              : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
          }`}
          aria-label="Refresh referral stats"
        >
          <RefreshCw
            className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </header>

      {/* Intro Banner Card */}
      <section className={`${cardClass} p-6 sm:p-7`}>
        <div className="flex items-center gap-2.5">
          <Gift
            className={`h-5 w-5 shrink-0 ${isDark ? 'text-white' : 'text-zinc-950'}`}
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <h2
            className={`text-[18px] font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            Referral Program
          </h2>
        </div>
        <p
          className={`mt-3 max-w-3xl text-[15px] leading-relaxed ${
            isDark ? 'text-zinc-400' : 'text-zinc-600'
          }`}
        >
          Invite friends to join and earn {commissionPct}% of their deposits. When someone you refer
          deposits ${minDeposit} or more, you&apos;ll automatically receive {commissionPct}% of their
          deposit amount added to your account balance.
        </p>
      </section>

      {/* Your Referral Link Card */}
      <section className={`${cardClass} p-6 sm:p-7`}>
        <h2
          className={`text-[20px] font-semibold tracking-tight ${
            isDark ? 'text-white' : 'text-zinc-950'
          }`}
        >
          Your Referral Link
        </h2>
        <p
          className={`mt-2 max-w-2xl text-[14.5px] leading-relaxed ${
            isDark ? 'text-zinc-400' : 'text-zinc-600'
          }`}
        >
          Share this link with your friends. When they register and make a deposit of ${minDeposit}{' '}
          or more, you&apos;ll earn {commissionPct}% of their deposit.
        </p>

        <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[1.5fr_1fr]">
          <div>
            <label
              htmlFor="referral-url-input"
              className={`mb-2 block text-[14px] font-medium ${
                isDark ? 'text-zinc-200' : 'text-zinc-700'
              }`}
            >
              Referral URL
            </label>
            <div className="flex items-center gap-2.5">
              <input
                id="referral-url-input"
                type="text"
                readOnly
                value={referralUrl}
                onFocus={(e) => e.currentTarget.select()}
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => void handleCopy(referralUrl, 'url', 'Referral URL')}
                className={copyBtnClass}
                aria-label="Copy referral URL"
              >
                {copiedField === 'url' ? (
                  <Check className="h-4.5 w-4.5 text-emerald-500" strokeWidth={2.25} />
                ) : (
                  <Copy className="h-4.5 w-4.5" strokeWidth={1.75} />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="referral-code-input"
              className={`mb-2 block text-[14px] font-medium ${
                isDark ? 'text-zinc-200' : 'text-zinc-700'
              }`}
            >
              Referral Code
            </label>
            <div className="flex items-center gap-2.5">
              <input
                id="referral-code-input"
                type="text"
                readOnly
                value={referralCode}
                onFocus={(e) => e.currentTarget.select()}
                className={`${inputClass} font-mono tracking-wider`}
              />
              <button
                type="button"
                onClick={() => void handleCopy(referralCode, 'code', 'Referral code')}
                className={copyBtnClass}
                aria-label="Copy referral code"
              >
                {copiedField === 'code' ? (
                  <Check className="h-4.5 w-4.5 text-emerald-500" strokeWidth={2.25} />
                ) : (
                  <Copy className="h-4.5 w-4.5" strokeWidth={1.75} />
                )}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Metrics Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className={`${cardClass} h-[144px] p-5`}>
              <div className={`h-4 w-28 rounded ${isDark ? 'bg-zinc-800' : 'bg-zinc-200'}`} />
              <div className={`mt-7 h-7 w-20 rounded ${isDark ? 'bg-zinc-800' : 'bg-zinc-200'}`} />
              <div className={`mt-3 h-3.5 w-32 rounded ${isDark ? 'bg-zinc-900' : 'bg-zinc-100'}`} />
            </div>
          ))}
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* Total Referrals */}
          <article className={`${cardClass} flex min-h-[144px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={`text-[14.5px] font-medium ${isDark ? 'text-zinc-200' : 'text-zinc-700'}`}>
                Total Referrals
              </span>
              <Users
                className={`h-4.5 w-4.5 shrink-0 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <div className="mt-5">
              <div
                className={`font-display text-[30px] font-bold leading-none tracking-tight tabular-nums ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                {totalReferrals}
              </div>
              <p className={`mt-2 text-[13.5px] tabular-nums ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                {paidReferrals} paid, {pendingReferrals} pending
              </p>
            </div>
          </article>

          {/* Total Rewards */}
          <article className={`${cardClass} flex min-h-[144px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={`text-[14.5px] font-medium ${isDark ? 'text-zinc-200' : 'text-zinc-700'}`}>
                Total Rewards
              </span>
              <DollarSign
                className={`h-4.5 w-4.5 shrink-0 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <div className="mt-5">
              <div
                className={`font-display text-[30px] font-bold leading-none tracking-tight tabular-nums ${
                  totalRewards > 0
                    ? isDark
                      ? 'text-emerald-400'
                      : 'text-emerald-600'
                    : isDark
                      ? 'text-white'
                      : 'text-zinc-950'
                }`}
              >
                {formatUsd(totalRewards)}
              </div>
              <p className={`mt-2 text-[13.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                Lifetime earnings
              </p>
            </div>
          </article>

          {/* Total Deposits */}
          <article className={`${cardClass} flex min-h-[144px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={`text-[14.5px] font-medium ${isDark ? 'text-zinc-200' : 'text-zinc-700'}`}>
                Total Deposits
              </span>
              <TrendingUp
                className={`h-4.5 w-4.5 shrink-0 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <div className="mt-5">
              <div
                className={`font-display text-[30px] font-bold leading-none tracking-tight tabular-nums ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                {formatUsd(totalDeposits)}
              </div>
              <p className={`mt-2 text-[13.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                From referred users
              </p>
            </div>
          </article>

          {/* Paid Referrals */}
          <article className={`${cardClass} flex min-h-[144px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={`text-[14.5px] font-medium ${isDark ? 'text-zinc-200' : 'text-zinc-700'}`}>
                Paid Referrals
              </span>
              <CheckCircle2
                className={`h-4.5 w-4.5 shrink-0 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <div className="mt-5">
              <div
                className={`font-display text-[30px] font-bold leading-none tracking-tight tabular-nums ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                {paidReferrals}
              </div>
              <p className={`mt-2 text-[13.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                With qualifying deposits
              </p>
            </div>
          </article>
        </section>
      )}

      {/* Referred Users Table (when user has referrals) */}
      {!loading && referredUsers.length > 0 && (
        <section className={`${cardClass} overflow-hidden`}>
          <div
            className={`border-b px-6 py-4 ${
              isDark ? 'border-white/[0.08]' : 'border-zinc-200'
            }`}
          >
            <h2
              className={`text-[17px] font-semibold tracking-tight ${
                isDark ? 'text-white' : 'text-zinc-950'
              }`}
            >
              Your Referrals
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left">
              <thead>
                <tr
                  className={`border-b text-[12px] font-medium tracking-[0.04em] uppercase ${
                    isDark
                      ? 'border-white/[0.06] bg-white/[0.02] text-zinc-400'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-500'
                  }`}
                >
                  <th className="px-6 py-3">User</th>
                  <th className="px-6 py-3">Joined</th>
                  <th className="px-6 py-3">Qualifying Deposits</th>
                  <th className="px-6 py-3">Reward Earned</th>
                  <th className="px-6 py-3">Status</th>
                </tr>
              </thead>
              <tbody
                className={`divide-y text-[14px] ${
                  isDark ? 'divide-white/[0.06] text-zinc-200' : 'divide-zinc-200 text-zinc-800'
                }`}
              >
                {referredUsers.map((refUser) => (
                  <tr key={refUser.id}>
                    <td className="whitespace-nowrap px-6 py-4 font-medium">
                      <span className={isDark ? 'text-white' : 'text-zinc-950'}>
                        {refUser.username}
                      </span>
                    </td>
                    <td
                      className={`whitespace-nowrap px-6 py-4 text-[13px] ${
                        isDark ? 'text-zinc-400' : 'text-zinc-500'
                      }`}
                    >
                      {formatDate(refUser.joinedAt)}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 tabular-nums">
                      {formatUsd(refUser.qualifyingDeposits)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-6 py-4 font-semibold tabular-nums ${
                        refUser.rewardEarned > 0
                          ? isDark
                            ? 'text-emerald-400'
                            : 'text-emerald-600'
                          : isDark
                            ? 'text-zinc-400'
                            : 'text-zinc-500'
                      }`}
                    >
                      {formatUsd(refUser.rewardEarned)}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4">
                      <span
                        className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-[12px] font-medium ${
                          refUser.status === 'Paid'
                            ? isDark
                              ? 'border-emerald-500/25 bg-emerald-500/12 text-emerald-400'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : isDark
                              ? 'border-amber-500/25 bg-amber-500/12 text-amber-400'
                              : 'border-amber-200 bg-amber-50 text-amber-700'
                        }`}
                      >
                        {refUser.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* How It Works Card */}
      <section className={`${cardClass} p-6 sm:p-7`}>
        <h2
          className={`text-[20px] font-semibold tracking-tight ${
            isDark ? 'text-white' : 'text-zinc-950'
          }`}
        >
          How It Works
        </h2>

        <ol className="mt-6 space-y-6">
          <li className="flex items-start gap-4">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold ${
                isDark ? 'bg-white/[0.08] text-white' : 'bg-zinc-100 text-zinc-900'
              }`}
            >
              1
            </span>
            <div className="pt-0.5">
              <h3
                className={`text-[16px] font-semibold ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                Share Your Referral Link
              </h3>
              <p
                className={`mt-1 text-[14.5px] leading-relaxed ${
                  isDark ? 'text-zinc-400' : 'text-zinc-600'
                }`}
              >
                Copy and share your unique referral link with friends, family, or on social media.
              </p>
            </div>
          </li>

          <li className="flex items-start gap-4">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold ${
                isDark ? 'bg-white/[0.08] text-white' : 'bg-zinc-100 text-zinc-900'
              }`}
            >
              2
            </span>
            <div className="pt-0.5">
              <h3
                className={`text-[16px] font-semibold ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                They Register &amp; Deposit
              </h3>
              <p
                className={`mt-1 text-[14.5px] leading-relaxed ${
                  isDark ? 'text-zinc-400' : 'text-zinc-600'
                }`}
              >
                When someone uses your link to register and makes a deposit of ${minDeposit} or
                more, they become your referral.
              </p>
            </div>
          </li>

          <li className="flex items-start gap-4">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold ${
                isDark ? 'bg-white/[0.08] text-white' : 'bg-zinc-100 text-zinc-900'
              }`}
            >
              3
            </span>
            <div className="pt-0.5">
              <h3
                className={`text-[16px] font-semibold ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                You Earn Rewards
              </h3>
              <p
                className={`mt-1 text-[14.5px] leading-relaxed ${
                  isDark ? 'text-zinc-400' : 'text-zinc-600'
                }`}
              >
                Once their deposit is confirmed, you automatically receive {commissionPct}% of their
                deposit amount added to your account balance.
              </p>
            </div>
          </li>
        </ol>

        <div
          className={`my-7 border-t ${isDark ? 'border-white/[0.08]' : 'border-zinc-200'}`}
        />

        {/* Important Notes */}
        <div
          className={`rounded-xl border p-5 sm:p-6 ${
            isDark
              ? 'border-white/[0.06] bg-white/[0.03]'
              : 'border-zinc-200/80 bg-zinc-50'
          }`}
        >
          <h3
            className={`text-[15px] font-semibold ${isDark ? 'text-white' : 'text-zinc-950'}`}
          >
            Important Notes:
          </h3>
          <ul
            className={`mt-3 list-disc space-y-2 pl-5 text-[14px] leading-relaxed ${
              isDark ? 'text-zinc-400' : 'text-zinc-600'
            }`}
          >
            <li>Minimum deposit amount to qualify for referral rewards is ${minDeposit}</li>
            <li>Rewards are automatically added to your balance when deposits are confirmed</li>
            <li>
              You earn {commissionPct}% of each qualifying deposit made by your referrals
            </li>
            <li>Rewards are paid in real-time as deposits are processed</li>
          </ul>
        </div>
      </section>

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
