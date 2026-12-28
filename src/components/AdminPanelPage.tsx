import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  claimAdminAccess,
  fetchAdminDeposits,
  fetchAdminLogCoupons,
  fetchAdminLogProducts,
  fetchAdminOverview,
  fetchAdminRedeemCodes,
  fetchAdminSiteSettings,
  fetchAdminStatus,
  fetchAdminTickets,
  fetchAdminUsers,
} from '../lib/api';
import { useTheme } from '../lib/theme';
import {
  DEFAULT_SITE_SETTINGS,
  type AdminDepositRow,
  type AdminLogCouponRow,
  type AdminOverview,
  type AdminRedeemCodeRow,
  type AdminStatusResponse,
  type AdminTicketRow,
  type AdminUserRow,
  type LogProductRecord,
  type SiteSettings,
  type UserProfile,
} from '../lib/types';
import { useToast } from './Toast';
import { AdminCatalogTab } from './admin/AdminCatalogTab';
import { AdminDepositsTab } from './admin/AdminDepositsTab';
import { AdminRedeemCodesTab } from './admin/AdminRedeemCodesTab';
import { AdminSettingsTab } from './admin/AdminSettingsTab';
import { AdminTicketsTab } from './admin/AdminTicketsTab';
import { AdminUsersTab } from './admin/AdminUsersTab';

interface AdminPanelPageProps {
  user: UserProfile;
  onUserChange: (user: UserProfile) => void;
  onSiteSettingsChange?: (settings: SiteSettings) => void;
  onBackHome: () => void;
}

type AdminTab = 'overview' | 'deposits' | 'codes' | 'catalog' | 'tickets' | 'users' | 'settings';

const TABS: Array<{ id: AdminTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'deposits', label: 'Deposits' },
  { id: 'codes', label: 'Redeem codes' },
  { id: 'catalog', label: 'Products & coupons' },
  { id: 'tickets', label: 'Tickets' },
  { id: 'users', label: 'Users' },
  { id: 'settings', label: 'Settings' },
];

export function AdminPanelPage({
  user,
  onUserChange,
  onSiteSettingsChange,
  onBackHome,
}: AdminPanelPageProps) {
  const { isDark } = useTheme();
  const toast = useToast();

  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [setupCode, setSetupCode] = useState('');
  const [claiming, setClaiming] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [deposits, setDeposits] = useState<AdminDepositRow[]>([]);
  const [codes, setCodes] = useState<AdminRedeemCodeRow[]>([]);
  const [products, setProducts] = useState<LogProductRecord[]>([]);
  const [coupons, setCoupons] = useState<AdminLogCouponRow[]>([]);
  const [tickets, setTickets] = useState<AdminTicketRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);

  const loadAdminData = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      else setLoading(true);

      try {
        const [ov, dep, cd, prod, cpn, tkt, usr, st] = await Promise.all([
          fetchAdminOverview(),
          fetchAdminDeposits(),
          fetchAdminRedeemCodes(),
          fetchAdminLogProducts(),
          fetchAdminLogCoupons(),
          fetchAdminTickets(),
          fetchAdminUsers(),
          fetchAdminSiteSettings(),
        ]);
        setOverview(ov);
        setDeposits(dep.deposits);
        setCodes(cd.codes);
        setProducts(prod.products);
        setCoupons(cpn.coupons);
        setTickets(tkt.tickets);
        setUsers(usr.users);
        setSiteSettings(st.settings);
        onSiteSettingsChange?.(st.settings);
        if (isManual) {
          toast.success('Admin panel refreshed.');
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Unable to load admin data.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast, onSiteSettingsChange]
  );

  useEffect(() => {
    let active = true;
    if (user.isAdmin) {
      void loadAdminData(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    fetchAdminStatus()
      .then((status) => {
        if (!active) return;
        setAdminStatus(status);
      })
      .catch((err) => {
        if (!active) return;
        toast.error(err instanceof Error ? err.message : 'Unable to check admin access.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user.isAdmin, loadAdminData, toast]);

  const handleClaim = async (e: FormEvent) => {
    e.preventDefault();
    setClaiming(true);
    try {
      const res = await claimAdminAccess(setupCode.trim());
      onUserChange(res.user);
      setSetupCode('');
      toast.success('Admin access unlocked.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to claim admin access.');
    } finally {
      setClaiming(false);
    }
  };

  const cardClass = isDark
    ? 'border-white/[0.1] bg-[#141416]/95'
    : 'border-zinc-200 bg-white shadow-xs';
  const inputClass = isDark
    ? 'border-white/[0.12] bg-[#0f0f12] text-white placeholder-zinc-500 focus:border-white/25'
    : 'border-zinc-300 bg-white text-zinc-950 placeholder-zinc-400 focus:border-zinc-500';

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" aria-label="Loading admin panel" />
      </div>
    );
  }

  if (!user.isAdmin) {
    return (
      <div className="animate-pcc-fade mx-auto max-w-lg py-10">
        <div className={`rounded-2xl border p-6 sm:p-8 ${cardClass}`}>
          <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-950/35 text-amber-400">
            <ShieldCheck className="h-5.5 w-5.5" />
          </div>

          {adminStatus?.canClaim ? (
            <>
              <h1 className="font-display text-[22px] font-bold tracking-tight">
                Set up Admin Panel
              </h1>
              <p className={`mt-2 text-[14px] leading-relaxed ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
                {adminStatus.setupCodeRequired
                  ? 'Enter your configured admin setup code to grant this account access to the Admin Panel.'
                  : 'No admin account has been claimed yet. Claim first-run admin access on this signed-in account to manage deposits, redeem codes, products, tickets, and users.'}
              </p>

              <form onSubmit={(e) => void handleClaim(e)} className="mt-5 space-y-4">
                {adminStatus.setupCodeRequired && (
                  <input
                    type="password"
                    value={setupCode}
                    onChange={(e) => setSetupCode(e.target.value)}
                    placeholder="Admin setup code"
                    className={`h-11 w-full rounded-xl border px-3.5 text-[14px] focus:outline-none ${inputClass}`}
                  />
                )}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={claiming || (adminStatus.setupCodeRequired && !setupCode.trim())}
                    className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-5 text-[14px] font-semibold disabled:opacity-50 ${
                      isDark
                        ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                        : 'bg-zinc-900 text-white hover:bg-zinc-800'
                    }`}
                  >
                    {claiming && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Claim admin access</span>
                  </button>
                  <button
                    type="button"
                    onClick={onBackHome}
                    className={`inline-flex h-10 cursor-pointer items-center rounded-xl border px-4 text-[14px] font-medium ${
                      isDark
                        ? 'border-white/[0.14] text-zinc-200 hover:bg-white/[0.06]'
                        : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <h1 className="font-display text-[22px] font-bold tracking-tight">
                Admin access required
              </h1>
              <p className={`mt-2 text-[14px] ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
                This panel is restricted to administrators.
              </p>
              <button
                type="button"
                onClick={onBackHome}
                className={`mt-5 inline-flex h-10 cursor-pointer items-center rounded-xl border px-4 text-[14px] font-medium ${
                  isDark
                    ? 'border-white/[0.14] text-zinc-200 hover:bg-white/[0.06]'
                    : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                Back to Home
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="animate-pcc-fade space-y-5 pb-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1
            className={`font-display text-[26px] font-bold tracking-tight sm:text-[30px] ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            Admin Panel
          </h1>
          <p className={`mt-1 text-[14.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
            Review deposits, manage redeem codes, catalog products, coupons, tickets, and accounts.
          </p>
        </div>

        <button
          type="button"
          disabled={refreshing}
          onClick={() => void loadAdminData(true)}
          className={`inline-flex h-10 w-fit cursor-pointer items-center gap-2 rounded-xl border px-4 text-[13.5px] font-medium transition-colors disabled:opacity-50 ${
            isDark
              ? 'border-white/[0.12] bg-[#141416] text-zinc-200 hover:border-white/25 hover:text-white'
              : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-950'
          }`}
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Section Tabs */}
      <nav
        aria-label="Admin panel sections"
        className="flex flex-wrap gap-2"
      >
        {TABS.map((item) => {
          const active = tab === item.id;
          let count: number | null = null;
          if (item.id === 'deposits' && overview?.pendingDepositsCount) count = overview.pendingDepositsCount;
          if (item.id === 'tickets' && overview?.openTicketsCount) count = overview.openTicketsCount;
          if (item.id === 'users' && overview?.deletionRequestsCount) count = overview.deletionRequestsCount;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`cursor-pointer whitespace-nowrap rounded-xl border px-3.5 py-2 text-[13.5px] font-medium transition-colors ${
                active
                  ? isDark
                    ? 'border-white bg-white/[0.08] text-white'
                    : 'border-zinc-900 bg-zinc-900 text-white'
                  : isDark
                    ? 'border-white/[0.12] bg-[#141416] text-zinc-300 hover:border-white/25 hover:text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
              }`}
            >
              {item.label}
              {count !== null && count > 0 && (
                <span className="ml-2 font-mono text-[12px] text-amber-400 tabular-nums">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {tab === 'overview' && overview && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              label: 'Pending deposits',
              value: `${overview.pendingDepositsCount}`,
              sub: `$${overview.pendingDepositsVolume.toFixed(2)} awaiting review`,
              target: 'deposits' as AdminTab,
            },
            {
              label: 'Open tickets',
              value: `${overview.openTicketsCount}`,
              sub: 'Waiting for staff reply or close',
              target: 'tickets' as AdminTab,
            },
            {
              label: 'Deletion requests',
              value: `${overview.deletionRequestsCount}`,
              sub: 'Pending account closures',
              target: 'users' as AdminTab,
            },
            {
              label: 'Approved deposits',
              value: `$${overview.approvedDepositsVolume.toFixed(2)}`,
              sub: `${overview.totalOrdersCount} total orders placed`,
              target: 'deposits' as AdminTab,
            },
            {
              label: 'Catalog products',
              value: `${overview.activeProductsCount}`,
              sub: `${overview.totalProductsCount} total · ${overview.activeCouponsCount} active coupons`,
              target: 'catalog' as AdminTab,
            },
            {
              label: 'Users & codes',
              value: `${overview.totalUsersCount}`,
              sub: `${overview.activeRedeemCodesCount} active redeem codes`,
              target: 'codes' as AdminTab,
            },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={() => setTab(stat.target)}
              className={`cursor-pointer rounded-2xl border p-5 text-left transition-colors hover:border-white/25 ${cardClass}`}
            >
              <div className={`text-[13px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                {stat.label}
              </div>
              <div
                className={`mt-2 font-mono text-[26px] font-semibold tabular-nums ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                {stat.value}
              </div>
              <div className={`mt-1 text-[12.5px] ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                {stat.sub}
              </div>
            </button>
          ))}
        </div>
      )}

      {tab === 'deposits' && (
        <AdminDepositsTab
          deposits={deposits}
          onUpdated={(next) => {
            setDeposits((prev) => prev.map((d) => (d.id === next.id ? next : d)));
            void fetchAdminOverview().then(setOverview).catch(() => undefined);
          }}
        />
      )}

      {tab === 'codes' && (
        <AdminRedeemCodesTab
          codes={codes}
          onCodesChange={(next) => {
            setCodes(next);
            void fetchAdminOverview().then(setOverview).catch(() => undefined);
          }}
        />
      )}

      {tab === 'catalog' && (
        <AdminCatalogTab
          products={products}
          coupons={coupons}
          onProductsChange={(next) => {
            setProducts(next);
            void fetchAdminOverview().then(setOverview).catch(() => undefined);
          }}
          onCouponsChange={(next) => {
            setCoupons(next);
            void fetchAdminOverview().then(setOverview).catch(() => undefined);
          }}
        />
      )}

      {tab === 'tickets' && (
        <AdminTicketsTab
          tickets={tickets}
          onTicketUpdated={(next) => {
            setTickets((prev) => prev.map((t) => (t.id === next.id ? next : t)));
            void fetchAdminOverview().then(setOverview).catch(() => undefined);
          }}
        />
      )}

      {tab === 'users' && (
        <AdminUsersTab
          currentUserId={user.id}
          users={users}
          onRefresh={async () => {
            const [usrRes, ov] = await Promise.all([fetchAdminUsers(), fetchAdminOverview()]);
            setUsers(usrRes.users);
            setOverview(ov);
          }}
        />
      )}

      {tab === 'settings' && (
        <AdminSettingsTab
          settings={siteSettings}
          onSettingsChange={(next) => {
            setSiteSettings(next);
            onSiteSettingsChange?.(next);
          }}
        />
      )}
    </div>
  );
}
