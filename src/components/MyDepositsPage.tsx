import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  RefreshCw,
  Search,
  Wallet,
} from 'lucide-react';
import { fetchTransactions } from '../lib/api';
import { useTheme } from '../lib/theme';
import type { DashboardSection, TransactionRecord } from '../lib/types';
import { useToast } from './Toast';

interface MyDepositsPageProps {
  onNavigateSection: (section: DashboardSection) => void;
  onOpenLegal: (kind: 'privacy' | 'terms') => void;
}

type ColumnKey =
  | 'kind'
  | 'orderId'
  | 'depositId'
  | 'amount'
  | 'status'
  | 'txnId'
  | 'createdAt';

interface ColumnDef {
  key: ColumnKey;
  label: string;
}

const COLUMNS: ColumnDef[] = [
  { key: 'kind', label: 'Kind' },
  { key: 'orderId', label: 'OrderId' },
  { key: 'depositId', label: 'DepositId' },
  { key: 'amount', label: 'Amount' },
  { key: 'status', label: 'Status' },
  { key: 'txnId', label: 'Txn_id' },
  { key: 'createdAt', label: 'CreatedAt' },
];

type DepositStatusOption =
  | 'All Statuses'
  | 'New'
  | 'Waiting'
  | 'Paying'
  | 'Paid'
  | 'Manual Accept'
  | 'Underpaid'
  | 'Refunding'
  | 'Refunded'
  | 'Expired'
  | 'Pending'
  | 'Failed'
  | 'Cancelled';

const STATUS_OPTIONS: DepositStatusOption[] = [
  'All Statuses',
  'New',
  'Waiting',
  'Paying',
  'Paid',
  'Manual Accept',
  'Underpaid',
  'Refunding',
  'Refunded',
  'Expired',
  'Pending',
  'Failed',
  'Cancelled',
];

type DepositDisplayStatus = Exclude<DepositStatusOption, 'All Statuses'>;

interface DepositRow {
  id: string;
  kind: string;
  orderId: string;
  depositId: string;
  amount: number;
  status: DepositDisplayStatus;
  txnId: string;
  senderTag?: string;
  description: string;
  createdAt: string;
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

function inferKind(tx: TransactionRecord): string {
  if (tx.method && tx.method.trim()) {
    return tx.method.trim();
  }
  if (tx.type === 'redeem') {
    return 'Promo Code';
  }
  const desc = tx.description.toLowerCase();
  if (desc.includes('cash app')) return 'Cash App';
  if (desc.includes('chime')) return 'Chime';
  if (desc.includes('paypal')) return 'PayPal';
  if (
    desc.includes('btc') ||
    desc.includes('bitcoin') ||
    desc.includes('ltc') ||
    desc.includes('litecoin') ||
    desc.includes('eth') ||
    desc.includes('ethereum') ||
    desc.includes('usdt') ||
    desc.includes('crypto')
  ) {
    return 'Crypto';
  }
  const parenMatch = tx.description.match(/\(([^)]+)\)/);
  if (parenMatch?.[1] && !parenMatch[1].toLowerCase().includes('awaiting')) {
    return parenMatch[1];
  }
  return 'Deposit';
}

function mapStatus(status: TransactionRecord['status']): DepositDisplayStatus {
  if (status === 'Completed') return 'Paid';
  if (status === 'Rejected') return 'Failed';
  return 'Pending';
}

function statusBadgeClasses(status: DepositDisplayStatus, isDark: boolean): string {
  switch (status) {
    case 'Paid':
    case 'Manual Accept':
      return isDark
        ? 'bg-emerald-500/12 text-emerald-400 border-emerald-500/25'
        : 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Pending':
    case 'Waiting':
    case 'Paying':
    case 'New':
    case 'Underpaid':
    case 'Refunding':
      return isDark
        ? 'bg-amber-500/12 text-amber-400 border-amber-500/25'
        : 'bg-amber-50 text-amber-700 border-amber-200';
    case 'Failed':
    case 'Expired':
    case 'Cancelled':
    case 'Refunded':
    default:
      return isDark
        ? 'bg-red-500/12 text-red-400 border-red-500/25'
        : 'bg-red-50 text-red-700 border-red-200';
  }
}

export function MyDepositsPage({ onNavigateSection, onOpenLegal }: MyDepositsPageProps) {
  const { isDark } = useTheme();
  const toast = useToast();

  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<DepositStatusOption>('All Statuses');
  const [visibleColumns, setVisibleColumns] = useState<Record<ColumnKey, boolean>>({
    kind: true,
    orderId: true,
    depositId: true,
    amount: true,
    status: true,
    txnId: true,
    createdAt: true,
  });

  const [columnsOpen, setColumnsOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const columnsRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);

  const loadDeposits = async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const res = await fetchTransactions();
      setTransactions(res.transactions);
      if (isManualRefresh) {
        toast.success('Deposit history updated.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load deposit history.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadDeposits(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (columnsRef.current && !columnsRef.current.contains(target)) {
        setColumnsOpen(false);
      }
      if (statusRef.current && !statusRef.current.contains(target)) {
        setStatusOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setColumnsOpen(false);
        setStatusOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const allDeposits: DepositRow[] = useMemo(() => {
    return transactions
      .filter((tx) => tx.type === 'deposit' || tx.type === 'redeem')
      .map((tx) => {
        const orderId = tx.referenceId?.trim() || `ORD-${tx.id.slice(0, 8).toUpperCase()}`;
        const txnId = tx.referenceId?.trim() || tx.senderTag?.trim() || '—';
        return {
          id: tx.id,
          kind: inferKind(tx),
          orderId,
          depositId: tx.id,
          amount: Math.max(0, tx.amount),
          status: mapStatus(tx.status),
          txnId,
          senderTag: tx.senderTag,
          description: tx.description,
          createdAt: tx.createdAt,
        };
      });
  }, [transactions]);

  const filteredDeposits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDeposits.filter((row) => {
      if (statusFilter !== 'All Statuses' && row.status !== statusFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        row.orderId.toLowerCase().includes(q) ||
        row.depositId.toLowerCase().includes(q) ||
        row.txnId.toLowerCase().includes(q) ||
        row.kind.toLowerCase().includes(q) ||
        (row.senderTag ? row.senderTag.toLowerCase().includes(q) : false)
      );
    });
  }, [allDeposits, search, statusFilter]);

  const activeColumns = useMemo(
    () => COLUMNS.filter((col) => visibleColumns[col.key]),
    [visibleColumns]
  );

  const toggleColumn = (key: ColumnKey) => {
    setVisibleColumns((prev) => {
      const nextValue = !prev[key];
      const currentCount = Object.values(prev).filter(Boolean).length;
      if (!nextValue && currentCount <= 1) {
        toast.info('At least one column must stay visible.');
        return prev;
      }
      return { ...prev, [key]: nextValue };
    });
  };

  const handleCopy = async (value: string, label: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(`${label} copied.`);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1600);
    } catch {
      toast.info(`${label}: ${value}`);
    }
  };

  const hasFilters = search.trim().length > 0 || statusFilter !== 'All Statuses';

  const triggerButtonClass = `inline-flex h-11 cursor-pointer items-center justify-between gap-2.5 whitespace-nowrap rounded-xl border px-4 text-[14px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
    isDark
      ? 'border-white/[0.12] bg-[#0e0e10] text-zinc-100 hover:border-white/[0.22] hover:bg-[#151518]'
      : 'border-zinc-200 bg-white text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50'
  }`;

  const menuClass = `absolute left-0 top-[calc(100%+6px)] z-30 min-w-[200px] overflow-hidden rounded-xl border py-1.5 shadow-2xl ${
    isDark
      ? 'border-white/[0.12] bg-[#141417] text-zinc-100 shadow-black/70'
      : 'border-zinc-200 bg-white text-zinc-900 shadow-zinc-300/60'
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
            My Deposits
          </h1>
          <p className={`mt-1.5 text-[15px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
            View and manage your deposit history
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadDeposits(true)}
            disabled={refreshing}
            className={`inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-[13.5px] font-medium transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
              isDark
                ? 'border-white/[0.1] bg-[#111113] text-zinc-300 hover:border-white/[0.2] hover:text-white'
                : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
            }`}
            aria-label="Refresh deposit history"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSection('add_funds')}
            className="inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl bg-red-600 px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-red-500 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            <Wallet className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>Add funds</span>
          </button>
        </div>
      </header>

      {/* Controls: Columns, Search, Status Filter */}
      <section className="flex flex-col gap-4 md:flex-row md:items-end">
        {/* Columns Dropdown */}
        <div ref={columnsRef} className="relative w-fit">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={columnsOpen}
            onClick={() => {
              setColumnsOpen((prev) => !prev);
              setStatusOpen(false);
            }}
            className={triggerButtonClass}
          >
            <span>Columns</span>
            <ChevronDown
              className={`h-4 w-4 text-zinc-400 transition-transform duration-150 ${
                columnsOpen ? 'rotate-180' : ''
              }`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>

          {columnsOpen && (
            <div role="menu" aria-label="Toggle table columns" className={menuClass}>
              {COLUMNS.map((col) => {
                const checked = visibleColumns[col.key];
                return (
                  <button
                    key={col.key}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={checked}
                    onClick={() => toggleColumn(col.key)}
                    className={`flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left text-[14px] transition-colors ${
                      isDark
                        ? 'text-zinc-100 hover:bg-white/[0.06]'
                        : 'text-zinc-800 hover:bg-zinc-100'
                    }`}
                  >
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                      {checked && (
                        <Check
                          className={`h-4 w-4 ${isDark ? 'text-white' : 'text-zinc-900'}`}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span>{col.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Search Input */}
        <div className="w-full md:flex-1">
          <label
            htmlFor="deposit-search"
            className={`mb-2 block text-[14px] font-medium ${
              isDark ? 'text-zinc-200' : 'text-zinc-700'
            }`}
          >
            Search
          </label>
          <div className="relative">
            <Search
              className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
                isDark ? 'text-zinc-500' : 'text-zinc-400'
              }`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              id="deposit-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by order ID..."
              className={`h-11 w-full rounded-xl border pl-10 pr-4 text-[14px] transition-colors focus:outline-none focus:ring-2 focus:ring-red-500/40 ${
                isDark
                  ? 'border-white/[0.12] bg-[#0e0e10] text-white placeholder:text-zinc-500 focus:border-red-500/60'
                  : 'border-zinc-200 bg-white text-zinc-950 placeholder:text-zinc-400 focus:border-red-500/60'
              }`}
            />
          </div>
        </div>

        {/* Status Filter Dropdown */}
        <div ref={statusRef} className="relative w-fit">
          <span
            className={`mb-2 block text-[14px] font-medium ${
              isDark ? 'text-zinc-200' : 'text-zinc-700'
            }`}
          >
            Status Filter
          </span>
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={statusOpen}
            onClick={() => {
              setStatusOpen((prev) => !prev);
              setColumnsOpen(false);
            }}
            className={`${triggerButtonClass} min-w-[168px]`}
          >
            <span>{statusFilter}</span>
            <ChevronDown
              className={`h-4 w-4 text-zinc-400 transition-transform duration-150 ${
                statusOpen ? 'rotate-180' : ''
              }`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>

          {statusOpen && (
            <div
              role="listbox"
              aria-label="Filter deposits by status"
              className={`${menuClass} max-h-72 overflow-y-auto md:left-auto md:right-0`}
            >
              {STATUS_OPTIONS.map((option) => {
                const selected = statusFilter === option;
                return (
                  <button
                    key={option}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      setStatusFilter(option);
                      setStatusOpen(false);
                    }}
                    className={`flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-left text-[14px] transition-colors ${
                      selected
                        ? isDark
                          ? 'bg-zinc-600/70 font-medium text-white'
                          : 'bg-zinc-200 font-medium text-zinc-950'
                        : isDark
                          ? 'text-zinc-100 hover:bg-white/[0.06]'
                          : 'text-zinc-800 hover:bg-zinc-100'
                    }`}
                  >
                    <span>{option}</span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Deposits Container */}
      <section
        className={`overflow-hidden rounded-2xl border ${
          isDark
            ? 'border-white/[0.09] bg-[#0d0d10]'
            : 'border-zinc-200 bg-white'
        }`}
      >
        {loading ? (
          <div className="space-y-3 p-5" aria-busy="true">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className={`h-12 w-full rounded-xl ${isDark ? 'bg-white/[0.04]' : 'bg-zinc-100'}`}
              />
            ))}
          </div>
        ) : filteredDeposits.length === 0 ? (
          <div className="flex min-h-[210px] flex-col items-center justify-center px-6 py-14 text-center">
            <h2
              className={`text-[21px] font-semibold tracking-tight ${
                isDark ? 'text-white' : 'text-zinc-950'
              }`}
            >
              No deposits found
            </h2>
            <p className={`mt-2 text-[14.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
              {hasFilters && allDeposits.length > 0
                ? 'No deposits match your current search or status filter.'
                : "You haven't made any deposits yet."}
            </p>
            {hasFilters && allDeposits.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('All Statuses');
                }}
                className={`mt-5 inline-flex h-9 cursor-pointer items-center justify-center rounded-lg border px-4 text-[13px] font-medium transition-colors ${
                  isDark
                    ? 'border-white/[0.12] bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08] hover:text-white'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
                }`}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left">
              <thead>
                <tr
                  className={`border-b text-[12px] font-medium tracking-[0.04em] uppercase ${
                    isDark
                      ? 'border-white/[0.08] bg-white/[0.02] text-zinc-400'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-500'
                  }`}
                >
                  {activeColumns.map((col) => (
                    <th key={col.key} scope="col" className="whitespace-nowrap px-5 py-3.5">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody
                className={`divide-y text-[14px] ${
                  isDark ? 'divide-white/[0.06] text-zinc-200' : 'divide-zinc-200 text-zinc-800'
                }`}
              >
                {filteredDeposits.map((row) => (
                  <tr
                    key={row.id}
                    className={`transition-colors ${
                      isDark ? 'hover:bg-white/[0.025]' : 'hover:bg-zinc-50/80'
                    }`}
                  >
                    {activeColumns.map((col) => {
                      switch (col.key) {
                        case 'kind':
                          return (
                            <td key={col.key} className="whitespace-nowrap px-5 py-4 font-medium">
                              <span className={isDark ? 'text-white' : 'text-zinc-950'}>
                                {row.kind}
                              </span>
                            </td>
                          );
                        case 'orderId':
                          return (
                            <td key={col.key} className="whitespace-nowrap px-5 py-4 font-mono text-[13px]">
                              <div className="flex items-center gap-2">
                                <span>{row.orderId}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopy(row.orderId, 'Order ID', `order-${row.id}`)
                                  }
                                  className={`cursor-pointer rounded p-1 transition-colors ${
                                    isDark
                                      ? 'text-zinc-500 hover:bg-white/[0.08] hover:text-white'
                                      : 'text-zinc-400 hover:bg-zinc-200 hover:text-zinc-900'
                                  }`}
                                  aria-label={`Copy Order ID ${row.orderId}`}
                                >
                                  {copiedKey === `order-${row.id}` ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            </td>
                          );
                        case 'depositId': {
                          const shortId =
                            row.depositId.length > 14
                              ? `${row.depositId.slice(0, 8)}...${row.depositId.slice(-4)}`
                              : row.depositId;
                          return (
                            <td key={col.key} className="whitespace-nowrap px-5 py-4 font-mono text-[13px]">
                              <div className="flex items-center gap-2">
                                <span
                                  className={isDark ? 'text-zinc-300' : 'text-zinc-600'}
                                  title={row.depositId}
                                >
                                  {shortId}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopy(row.depositId, 'Deposit ID', `dep-${row.id}`)
                                  }
                                  className={`cursor-pointer rounded p-1 transition-colors ${
                                    isDark
                                      ? 'text-zinc-500 hover:bg-white/[0.08] hover:text-white'
                                      : 'text-zinc-400 hover:bg-zinc-200 hover:text-zinc-900'
                                  }`}
                                  aria-label={`Copy Deposit ID ${row.depositId}`}
                                >
                                  {copiedKey === `dep-${row.id}` ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            </td>
                          );
                        }
                        case 'amount':
                          return (
                            <td
                              key={col.key}
                              className={`whitespace-nowrap px-5 py-4 font-semibold tabular-nums ${
                                isDark ? 'text-white' : 'text-zinc-950'
                              }`}
                            >
                              {formatUsd(row.amount)}
                            </td>
                          );
                        case 'status':
                          return (
                            <td key={col.key} className="whitespace-nowrap px-5 py-4">
                              <span
                                className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-[12px] font-medium ${statusBadgeClasses(
                                  row.status,
                                  isDark
                                )}`}
                              >
                                {row.status}
                              </span>
                            </td>
                          );
                        case 'txnId':
                          return (
                            <td
                              key={col.key}
                              className={`whitespace-nowrap px-5 py-4 font-mono text-[13px] ${
                                isDark ? 'text-zinc-300' : 'text-zinc-600'
                              }`}
                            >
                              {row.txnId !== '—' ? (
                                <div className="flex items-center gap-2">
                                  <span>{row.txnId}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopy(row.txnId, 'Txn ID', `txn-${row.id}`)
                                    }
                                    className={`cursor-pointer rounded p-1 transition-colors ${
                                      isDark
                                        ? 'text-zinc-500 hover:bg-white/[0.08] hover:text-white'
                                        : 'text-zinc-400 hover:bg-zinc-200 hover:text-zinc-900'
                                    }`}
                                    aria-label={`Copy Txn ID ${row.txnId}`}
                                  >
                                    {copiedKey === `txn-${row.id}` ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                </div>
                              ) : (
                                <span className={isDark ? 'text-zinc-600' : 'text-zinc-400'}>—</span>
                              )}
                            </td>
                          );
                        case 'createdAt':
                          return (
                            <td
                              key={col.key}
                              className={`whitespace-nowrap px-5 py-4 text-[13px] tabular-nums ${
                                isDark ? 'text-zinc-400' : 'text-zinc-500'
                              }`}
                            >
                              {formatDateTime(row.createdAt)}
                            </td>
                          );
                        default:
                          return null;
                      }
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
