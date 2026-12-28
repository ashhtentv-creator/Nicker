import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  DollarSign,
  FileText,
  Layers,
  Package,
  ShoppingBag,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import { fetchOrders, fetchTransactions } from '../lib/api';
import { useTheme } from '../lib/theme';
import type { DashboardSection, OrderRecord, TransactionRecord, UserProfile } from '../lib/types';
import { useToast } from './Toast';

type HomeTab = 'overview' | 'purchases' | 'deposits';

interface HomePageProps {
  user: UserProfile;
  onNavigateSection: (section: DashboardSection) => void;
  onOpenLegal: (kind: 'privacy' | 'terms') => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) {
    return 'Good morning';
  }
  if (hour < 18) {
    return 'Good afternoon';
  }
  return 'Good evening';
}

function formatUsd(amount: number): string {
  return `US$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function HomePage({ user, onNavigateSection, onOpenLegal }: HomePageProps) {
  const { isDark } = useTheme();
  const toast = useToast();
  const [tab, setTab] = useState<HomeTab>('overview');
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([fetchOrders(), fetchTransactions()])
      .then(([ordersRes, txRes]) => {
        if (!active) {
          return;
        }
        setOrders(ordersRes.orders);
        setTransactions(txRes.transactions);
      })
      .catch((err) => {
        if (!active) {
          return;
        }
        toast.error(err instanceof Error ? err.message : 'Unable to load account summary.');
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [toast]);

  const metrics = useMemo(() => {
    const singleOrders = orders.filter((o) => o.category === 'singles');
    const logOrders = orders.filter((o) => o.category === 'boxes');
    const bulkOrders = orders.filter((o) => o.category === 'bulk');

    const totalOrders = orders.length;
    const totalSpent = orders.reduce((sum, o) => sum + o.totalPrice, 0);

    const cardsPurchased = singleOrders.reduce((sum, o) => sum + o.quantity, 0);
    const singleSpent = singleOrders.reduce((sum, o) => sum + o.totalPrice, 0);

    const logLines = logOrders.reduce((sum, o) => sum + o.quantity, 0);
    const logSpent = logOrders.reduce((sum, o) => sum + o.totalPrice, 0);

    const bulkCards = bulkOrders.reduce((sum, o) => sum + o.quantity, 0);
    const bulkSpent = bulkOrders.reduce((sum, o) => sum + o.totalPrice, 0);

    const deposits = transactions.filter((t) => t.type === 'deposit' || t.type === 'redeem');
    const paidDeposits = deposits.filter((t) => t.status === 'Completed');
    const pendingDeposits = deposits.filter((t) => t.status !== 'Completed');

    const depositVolume = paidDeposits.reduce((sum, t) => sum + Math.max(0, t.amount), 0);
    const pendingVolume = pendingDeposits.reduce((sum, t) => sum + Math.max(0, t.amount), 0);
    const avgDeposit = paidDeposits.length > 0 ? depositVolume / paidDeposits.length : 0;
    const largestDeposit = paidDeposits.reduce(
      (max, t) => (t.amount > max ? t.amount : max),
      0
    );

    const completedOrders = orders.length;
    const refundedOrders = 0;
    const partialRefundOrders = 0;
    const totalRefunded = 0;

    return {
      totalOrders,
      totalSpent,
      cardsPurchased,
      singleOrdersCount: singleOrders.length,
      singleSpent,
      logOrdersCount: logOrders.length,
      logLines,
      logSpent,
      bulkOrdersCount: bulkOrders.length,
      bulkCards,
      bulkSpent,
      totalDeposits: deposits.length,
      paidDepositsCount: paidDeposits.length,
      pendingDepositsCount: pendingDeposits.length,
      depositVolume,
      pendingVolume,
      avgDeposit,
      largestDeposit,
      completedOrders,
      refundedOrders,
      partialRefundOrders,
      totalRefunded,
    };
  }, [orders, transactions]);

  const cardClass = isDark
    ? 'rounded-2xl border border-white/[0.08] bg-[#111113] transition-colors hover:border-white/[0.14]'
    : 'rounded-2xl border border-zinc-200 bg-white transition-colors hover:border-zinc-300';

  const iconTileClass = isDark
    ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#1a1a1d] text-zinc-200'
    : 'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700';

  const labelClass = isDark ? 'text-[14px] text-zinc-400' : 'text-[14px] text-zinc-500';
  const valueClass = `font-display text-[28px] font-bold leading-none tracking-tight tabular-nums ${
    isDark ? 'text-white' : 'text-zinc-950'
  }`;
  const subClass = `mt-2.5 text-[13px] tabular-nums ${
    isDark ? 'text-zinc-400' : 'text-zinc-500'
  }`;

  const tabs: { id: HomeTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'purchases', label: 'Purchases' },
    { id: 'deposits', label: 'Deposits' },
  ];

  return (
    <div className="animate-pcc-fade space-y-6">
      {/* Hero Banner Card */}
      <section
        className={`relative overflow-hidden rounded-2xl border p-6 sm:p-8 ${
          isDark
            ? 'pcc-dot-grid-dark border-white/[0.1] bg-[#111113]'
            : 'pcc-dot-grid-light border-zinc-200 bg-white'
        }`}
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full blur-[90px] ${
            isDark ? 'bg-red-600/12' : 'bg-red-500/8'
          }`}
        />

        <div className="relative grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px] lg:items-center lg:gap-10">
          {/* Left greeting & CTAs */}
          <div className="min-w-0">
            <p
              className={`text-[13px] font-medium ${
                isDark ? 'text-zinc-400' : 'text-zinc-500'
              }`}
            >
              {getGreeting()}
            </p>

            <h1
              className={`mt-2 text-[30px] font-bold leading-tight tracking-tight sm:text-[36px] ${
                isDark ? 'text-white' : 'text-zinc-950'
              }`}
            >
              Welcome back,{' '}
              <span className={isDark ? 'text-zinc-300' : 'text-zinc-600'}>
                {user.username}
              </span>
            </h1>

            <p
              className={`mt-3 max-w-xl text-[15px] leading-relaxed ${
                isDark ? 'text-zinc-400' : 'text-zinc-600'
              }`}
            >
              Here&apos;s a snapshot of your{' '}
              <span className={isDark ? 'text-zinc-200' : 'text-zinc-900'}>
                PokemonCC<span className="text-red-500">.xyz</span>
              </span>{' '}
              account. Jump back in or pick up where you left off.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateSection('add_funds')}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-red-600 px-5 text-[14px] font-semibold text-white transition-colors hover:bg-red-500 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#111113]"
              >
                <Wallet className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                <span>Add funds</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateSection('singles')}
                className={`inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-[14px] font-medium transition-colors ${
                  isDark
                    ? 'text-zinc-200 hover:bg-white/[0.06] hover:text-white'
                    : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
                }`}
              >
                <span>Explore shop</span>
                <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Right balance spotlight (flat hairline divider on desktop, clean top border on mobile — zero card-in-card border box stacking) */}
          <div
            className={`flex items-center justify-between gap-4 border-t pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0 ${
              isDark ? 'border-white/[0.08]' : 'border-zinc-200'
            }`}
          >
            <div className="min-w-0">
              <div
                className={`text-[12px] font-medium tracking-[0.06em] uppercase ${
                  isDark ? 'text-zinc-400' : 'text-zinc-500'
                }`}
              >
                Available balance
              </div>
              <div
                className={`mt-2 font-display text-[32px] font-bold leading-none tracking-tight tabular-nums ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                {formatUsd(user.balance)}
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('deposit_history')}
                className={`mt-3 inline-flex cursor-pointer items-center gap-1 text-[13px] transition-colors ${
                  isDark
                    ? 'text-zinc-400 hover:text-white'
                    : 'text-zinc-500 hover:text-zinc-950'
                }`}
              >
                <span>View deposit history</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className={iconTileClass} aria-hidden="true">
              <Wallet className="h-5 w-5" strokeWidth={1.75} />
            </div>
          </div>
        </div>
      </section>

      {/* Segmented Tabs: Overview | Purchases | Deposits */}
      <div
        role="tablist"
        aria-label="Account snapshot sections"
        className={`grid w-full grid-cols-3 gap-1 rounded-xl border p-1 sm:inline-grid sm:w-auto sm:min-w-[360px] ${
          isDark
            ? 'border-white/[0.08] bg-[#0e0e10]'
            : 'border-zinc-200 bg-zinc-100'
        }`}
      >
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`h-9 cursor-pointer whitespace-nowrap rounded-lg px-4 text-[13.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                active
                  ? isDark
                    ? 'border border-white/[0.14] bg-[#1a1a1d] text-white'
                    : 'border border-zinc-200 bg-white text-zinc-950 shadow-xs'
                  : isDark
                    ? 'border border-transparent text-zinc-400 hover:text-zinc-200'
                    : 'border border-transparent text-zinc-500 hover:text-zinc-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {loading ? (
        <div
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          aria-busy="true"
        >
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className={`h-[146px] rounded-2xl border p-5 ${
                isDark
                  ? 'border-white/[0.06] bg-[#111113]'
                  : 'border-zinc-200 bg-white'
              }`}
            >
              <div
                className={`h-4 w-28 rounded ${isDark ? 'bg-zinc-800' : 'bg-zinc-200'}`}
              />
              <div
                className={`mt-8 h-7 w-24 rounded ${isDark ? 'bg-zinc-800' : 'bg-zinc-200'}`}
              />
              <div
                className={`mt-3 h-3.5 w-36 rounded ${isDark ? 'bg-zinc-900' : 'bg-zinc-100'}`}
              />
            </div>
          ))}
        </div>
      ) : tab === 'overview' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Current balance */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Current balance</span>
              <div className={iconTileClass} aria-hidden="true">
                <Wallet className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{formatUsd(user.balance)}</div>
              <p className={subClass}>Available to spend</p>
            </div>
          </article>

          {/* Total orders */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Total orders</span>
              <div className={iconTileClass} aria-hidden="true">
                <ShoppingBag className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{metrics.totalOrders}</div>
              <p className={subClass}>
                {metrics.logLines} log lines · {metrics.bulkCards} bulk cards
              </p>
            </div>
          </article>

          {/* Total spent */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Total spent</span>
              <div className={iconTileClass} aria-hidden="true">
                <DollarSign className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{formatUsd(metrics.totalSpent)}</div>
              <p className={subClass}>All time: {formatUsd(metrics.totalSpent)}</p>
            </div>
          </article>

          {/* Cards purchased */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Cards purchased</span>
              <div className={iconTileClass} aria-hidden="true">
                <CreditCard className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{metrics.cardsPurchased}</div>
              <p className={subClass}>Card quantity (not order count)</p>
            </div>
          </article>

          {/* Total deposits */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Total deposits</span>
              <div className={iconTileClass} aria-hidden="true">
                <Wallet className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{metrics.totalDeposits}</div>
              <p className={subClass}>
                {metrics.paidDepositsCount} paid · {metrics.pendingDepositsCount} pending
              </p>
            </div>
          </article>

          {/* Deposit volume */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Deposit volume</span>
              <div className={iconTileClass} aria-hidden="true">
                <TrendingUp className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{formatUsd(metrics.depositVolume)}</div>
              <p className={subClass}>Avg {formatUsd(metrics.avgDeposit)}</p>
            </div>
          </article>

          {/* Order status breakdown */}
          <article className={`${cardClass} p-5 sm:col-span-2 lg:col-span-3`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Order status</span>
              <div className={iconTileClass} aria-hidden="true">
                <Package className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-6">
              <div
                className={`flex items-center justify-between gap-3 py-1 sm:border-r sm:pr-6 ${
                  isDark ? 'sm:border-white/[0.06]' : 'sm:border-zinc-200'
                }`}
              >
                <span className={isDark ? 'text-[14px] text-zinc-400' : 'text-[14px] text-zinc-600'}>
                  Completed
                </span>
                <span
                  className={`font-mono text-[16px] font-semibold tabular-nums ${
                    isDark ? 'text-emerald-400' : 'text-emerald-600'
                  }`}
                >
                  {metrics.completedOrders}
                </span>
              </div>

              <div
                className={`flex items-center justify-between gap-3 py-1 sm:border-r sm:pr-6 ${
                  isDark ? 'sm:border-white/[0.06]' : 'sm:border-zinc-200'
                }`}
              >
                <span className={isDark ? 'text-[14px] text-zinc-400' : 'text-[14px] text-zinc-600'}>
                  Refunded
                </span>
                <span
                  className={`font-mono text-[16px] font-semibold tabular-nums ${
                    isDark ? 'text-red-400' : 'text-red-600'
                  }`}
                >
                  {metrics.refundedOrders}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 py-1">
                <span className={isDark ? 'text-[14px] text-zinc-400' : 'text-[14px] text-zinc-600'}>
                  Partial refund
                </span>
                <span
                  className={`font-mono text-[16px] font-semibold tabular-nums ${
                    isDark ? 'text-amber-400' : 'text-amber-600'
                  }`}
                >
                  {metrics.partialRefundOrders}
                </span>
              </div>
            </div>
          </article>
        </div>
      ) : tab === 'purchases' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Total orders */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Total orders</span>
              <div className={iconTileClass} aria-hidden="true">
                <ShoppingBag className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{metrics.totalOrders}</div>
              <p className={subClass}>All purchases: cards, logs, bulk</p>
            </div>
          </article>

          {/* Total spent */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Total spent</span>
              <div className={iconTileClass} aria-hidden="true">
                <DollarSign className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{formatUsd(metrics.totalSpent)}</div>
              <p className={subClass}>All time: {formatUsd(metrics.totalSpent)}</p>
            </div>
          </article>

          {/* Cards purchased */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Cards purchased</span>
              <div className={iconTileClass} aria-hidden="true">
                <CreditCard className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{metrics.cardsPurchased}</div>
              <p className={subClass}>{metrics.singleOrdersCount} card orders</p>
            </div>
          </article>

          {/* Total refunded */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Total refunded</span>
              <div className={iconTileClass} aria-hidden="true">
                <XCircle className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div
                className={`font-display text-[28px] font-bold leading-none tracking-tight tabular-nums ${
                  isDark ? 'text-red-400' : 'text-red-600'
                }`}
              >
                {formatUsd(metrics.totalRefunded)}
              </div>
              <p className={subClass}>
                {metrics.refundedOrders} full · {metrics.partialRefundOrders} partial (cards)
              </p>
            </div>
          </article>

          {/* Card purchases */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Card purchases</span>
              <div className={iconTileClass} aria-hidden="true">
                <CreditCard className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{metrics.singleOrdersCount}</div>
              <p className={subClass}>
                {metrics.cardsPurchased} cards · {formatUsd(metrics.singleSpent)}
              </p>
            </div>
          </article>

          {/* Log purchases */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Log purchases</span>
              <div className={iconTileClass} aria-hidden="true">
                <FileText className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{metrics.logOrdersCount}</div>
              <p className={subClass}>
                {metrics.logLines} lines · {formatUsd(metrics.logSpent)}
              </p>
            </div>
          </article>

          {/* Bulk purchases */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5 sm:col-span-2 lg:col-span-1`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Bulk purchases</span>
              <div className={iconTileClass} aria-hidden="true">
                <Layers className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{metrics.bulkOrdersCount}</div>
              <p className={subClass}>
                {metrics.bulkCards} cards · {formatUsd(metrics.bulkSpent)}
              </p>
            </div>
          </article>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Total deposits */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Total deposits</span>
              <div className={iconTileClass} aria-hidden="true">
                <Wallet className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{metrics.totalDeposits}</div>
              <p className={subClass}>Wallet top-ups &amp; redeemed codes</p>
            </div>
          </article>

          {/* Paid deposits */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Paid deposits</span>
              <div className={iconTileClass} aria-hidden="true">
                <CheckCircle2 className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div
                className={`font-display text-[28px] font-bold leading-none tracking-tight tabular-nums ${
                  isDark ? 'text-emerald-400' : 'text-emerald-600'
                }`}
              >
                {formatUsd(metrics.depositVolume)}
              </div>
              <p className={subClass}>{metrics.paidDepositsCount} deposits</p>
            </div>
          </article>

          {/* Pending */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Pending</span>
              <div className={iconTileClass} aria-hidden="true">
                <AlertCircle className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div
                className={`font-display text-[28px] font-bold leading-none tracking-tight tabular-nums ${
                  isDark ? 'text-amber-400' : 'text-amber-600'
                }`}
              >
                {formatUsd(metrics.pendingVolume)}
              </div>
              <p className={subClass}>{metrics.pendingDepositsCount} pending</p>
            </div>
          </article>

          {/* Average deposit */}
          <article className={`${cardClass} flex min-h-[148px] flex-col justify-between p-5`}>
            <div className="flex items-start justify-between gap-3">
              <span className={labelClass}>Average deposit</span>
              <div className={iconTileClass} aria-hidden="true">
                <TrendingUp className="h-4.5 w-4.5" strokeWidth={1.75} />
              </div>
            </div>
            <div className="mt-5">
              <div className={valueClass}>{formatUsd(metrics.avgDeposit)}</div>
              <p className={subClass}>Largest: {formatUsd(metrics.largestDeposit)}</p>
            </div>
          </article>
        </div>
      )}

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
