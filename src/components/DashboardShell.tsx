import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  ChevronRight,
  CreditCard,
  History,
  Home,
  Layers,
  LogOut,
  Menu,
  MessageSquarePlus,
  MessageSquareText,
  Moon,
  MoreVertical,
  Plus,
  ReceiptText,
  ScrollText,
  Search,
  Share2,
  Shield,
  ShieldCheck,
  Sun,
  Ticket,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { fetchAdminStatus } from '../lib/api';
import { useTheme } from '../lib/theme';
import type {
  DashboardSection,
  PageVisibilitySettings,
  SiteSettings,
  UserProfile,
} from '../lib/types';
import { PokeballIcon } from './PokeballLogo';

interface NavItemConfig {
  id: DashboardSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  hiddenForUsers?: boolean;
}

interface NavGroupConfig {
  title: string;
  items: NavItemConfig[];
}

export const SECTION_TITLES: Record<DashboardSection, string> = {
  home: 'Home',
  notifications: 'Notifications',
  favorites: 'Favorites',
  add_funds: 'Add funds',
  deposit_history: 'Deposit history',
  referrals: 'Referral program',
  redeem: 'Redeem code',
  binder: 'Buy Logs',
  singles: 'Buy Cards',
  boxes: 'Booster boxes',
  bulk: 'Bulk lots',
  single_orders: 'Single orders',
  bulk_orders: 'Bulk orders',
  box_orders: 'Log Orders',
  set_lookup: 'Set Lookup',
  grade_estimator: 'Grade Estimator',
  create_ticket: 'Create Ticket',
  my_tickets: 'My Tickets',
  support: 'Support',
  account: 'Account & security',
  admin: 'Admin Panel',
};

interface DashboardShellProps {
  user: UserProfile;
  activeSection: DashboardSection;
  siteSettings?: SiteSettings;
  onSelectSection: (section: DashboardSection) => void;
  onQuickAddCard: () => void;
  onSignOut: () => void;
  children: React.ReactNode;
}

export function DashboardShell({
  user,
  activeSection,
  siteSettings,
  onSelectSection,
  onQuickAddCard,
  onSignOut,
  children,
}: DashboardShellProps) {
  const { isDark, toggleTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [showAdminNav, setShowAdminNav] = useState(Boolean(user.isAdmin));

  useEffect(() => {
    if (user.isAdmin) {
      setShowAdminNav(true);
      return;
    }
    let active = true;
    fetchAdminStatus()
      .then((status) => {
        if (active) {
          setShowAdminNav(Boolean(status.isAdmin || status.canClaim));
        }
      })
      .catch(() => {
        if (active) setShowAdminNav(false);
      });
    return () => {
      active = false;
    };
  }, [user.isAdmin]);

  const navGroups: NavGroupConfig[] = useMemo(() => {
    const pages = siteSettings?.pages;
    const isPageVisible = (id: DashboardSection): boolean => {
      if (!pages) return true;
      if (id in pages) {
        return pages[id as keyof PageVisibilitySettings] !== false;
      }
      return true;
    };

    const rawGroups: NavGroupConfig[] = [
      {
        title: 'Navigation',
        items: [{ id: 'home', label: 'Home', icon: Home }],
      },
      {
        title: 'Finance',
        items: [
          { id: 'add_funds', label: 'Add funds', icon: Wallet },
          { id: 'deposit_history', label: 'Deposit history', icon: History },
          { id: 'referrals', label: 'Referral program', icon: Share2 },
          { id: 'redeem', label: 'Redeem code', icon: Ticket },
        ],
      },
      {
        title: 'Shopping',
        items: [
          { id: 'binder', label: 'Buy Logs', icon: Layers },
          { id: 'singles', label: 'Buy Cards', icon: CreditCard },
          { id: 'bulk', label: 'Bulk lots', icon: Box },
        ],
      },
      {
        title: 'My Orders',
        items: [
          { id: 'single_orders', label: 'Single orders', icon: ReceiptText },
          { id: 'bulk_orders', label: 'Bulk orders', icon: Box },
          { id: 'box_orders', label: 'Log Orders', icon: ScrollText },
        ],
      },
      {
        title: 'Tickets',
        items: [
          { id: 'create_ticket', label: 'Create Ticket', icon: MessageSquarePlus },
          { id: 'my_tickets', label: 'My Tickets', icon: MessageSquareText },
        ],
      },
      {
        title: 'Settings',
        items: [
          { id: 'account', label: 'Account & security', icon: ShieldCheck },
        ],
      },
      ...(showAdminNav
        ? [
            {
              title: 'Admin',
              items: [
                {
                  id: 'admin' as DashboardSection,
                  label: user.isAdmin ? 'Admin Panel' : 'Admin Setup',
                  icon: Shield,
                },
              ],
            },
          ]
        : []),
    ];

    return rawGroups
      .map((group) => ({
        ...group,
        items: group.items
          .map((item) => ({ ...item, hiddenForUsers: !isPageVisible(item.id) }))
          .filter((item) => user.isAdmin || !item.hiddenForUsers),
      }))
      .filter((group) => group.items.length > 0);
  }, [showAdminNav, user.isAdmin, siteSettings]);

  const filteredGroups = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    if (!q) {
      return navGroups;
    }
    return navGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            item.label.toLowerCase().includes(q) || group.title.toLowerCase().includes(q)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [navGroups, navSearch]);

  const initials = user.username.slice(0, 2).toUpperCase();

  const handleSelect = (id: DashboardSection) => {
    onSelectSection(id);
    setDrawerOpen(false);
    setProfileMenuOpen(false);
    setTopMenuOpen(false);
  };

  const renderSidebarContent = (isMobile: boolean) => (
    <div
      className={`flex h-full flex-col transition-colors duration-150 ${
        isDark ? 'bg-[#141414] text-zinc-100' : 'bg-white text-zinc-900'
      }`}
    >
      {/* Top Brand Header Card & Search */}
      <div
        className={`shrink-0 border-b p-3 pb-3.5 ${
          isDark ? 'border-white/[0.08]' : 'border-zinc-200'
        }`}
      >
        <div className="flex items-start gap-1.5">
          <button
            type="button"
            onClick={() => handleSelect('home')}
            className={`flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left transition-colors ${
              isDark
                ? 'border-white/[0.08] bg-[#1a1a1a] hover:border-white/[0.15]'
                : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300'
            }`}
          >
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border ${
                isDark ? 'border-white/[0.14] bg-black' : 'border-zinc-200 bg-white'
              }`}
            >
              <PokeballIcon size={26} />
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              <div
                className={`truncate font-display text-[14px] font-bold tracking-[0.03em] ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                POKEMONCC<span className="text-red-500">.XYZ</span>
              </div>
              <div
                className={`mt-1 flex items-center gap-1.5 truncate text-[13px] ${
                  isDark ? 'text-zinc-400' : 'text-zinc-500'
                }`}
              >
                <span>Welcome back</span>
                <span aria-hidden="true">👋</span>
              </div>
            </div>
          </button>

          {isMobile && (
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation menu"
              className={`mt-0.5 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border transition-colors ${
                isDark
                  ? 'border-white/[0.07] bg-[#1f1f1f] text-zinc-200 hover:border-white/20 hover:text-white'
                  : 'border-zinc-200 bg-zinc-100 text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
              }`}
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          )}
        </div>

        {/* Search input */}
        <div className="relative mt-3">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filteredGroups[0]?.items[0]) {
                handleSelect(filteredGroups[0].items[0].id);
                setNavSearch('');
              }
            }}
            placeholder="Search..."
            aria-label="Search navigation"
            className={`h-10 w-full rounded-[10px] border pl-9 pr-3 text-[14px] placeholder-zinc-500 transition-colors focus:outline-none ${
              isDark
                ? 'border-white/[0.09] bg-[#171717] text-white focus:border-white/25'
                : 'border-zinc-200 bg-zinc-50 text-zinc-900 focus:border-zinc-400'
            }`}
          />
        </div>
      </div>

      {/* Scrollable Navigation Groups */}
      <nav
        aria-label="Dashboard navigation"
        className="flex-1 overflow-y-auto px-3 pb-4 pt-2"
      >
        {filteredGroups.length === 0 ? (
          <p className="px-3 py-6 text-center text-[13px] text-zinc-500">
            No matching sections.
          </p>
        ) : (
          <div className="space-y-4">
            {filteredGroups.map((group, groupIndex) => (
              <div
                key={group.title}
                className={
                  groupIndex > 0
                    ? `border-t pt-4 ${isDark ? 'border-zinc-800/75' : 'border-zinc-200'}`
                    : ''
                }
              >
                <div className="mb-2 px-3 text-[11px] font-medium tracking-[0.08em] text-zinc-500 uppercase">
                  {group.title}
                </div>
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeSection === item.id;
                    return (
                      <li key={item.id} className="relative">
                        {active && (
                          <span
                            className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-red-500"
                            aria-hidden="true"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => handleSelect(item.id)}
                          aria-current={active ? 'page' : undefined}
                          className={`flex min-h-[42px] w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-[14px] font-medium transition-colors ${
                            active
                              ? isDark
                                ? 'border border-zinc-700/80 bg-gradient-to-r from-zinc-800/95 via-zinc-800/75 to-zinc-800/45 text-white shadow-sm'
                                : 'border border-zinc-200 bg-zinc-100 text-zinc-950 shadow-xs'
                              : isDark
                                ? 'border border-transparent text-zinc-300 hover:bg-zinc-800/45 hover:text-white'
                                : 'border border-transparent text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            <Icon
                              className={`h-[18px] w-[18px] shrink-0 ${
                                active
                                  ? isDark
                                    ? 'text-white'
                                    : 'text-zinc-950'
                                  : isDark
                                    ? 'text-zinc-400'
                                    : 'text-zinc-500'
                              }`}
                            />
                            <span className="truncate whitespace-nowrap">{item.label}</span>
                          </span>
                          {item.hiddenForUsers ? (
                            <span className="shrink-0 text-[10.5px] font-medium text-zinc-500">
                              Hidden
                            </span>
                          ) : item.badge !== undefined ? (
                            <span className="shrink-0 font-mono text-[11px] font-medium text-red-500 tabular-nums">
                              {item.badge}
                            </span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </nav>

      {/* Pinned Bottom User Profile Footer */}
      <div
        className={`relative shrink-0 border-t p-3 ${
          isDark ? 'border-zinc-800/80 bg-[#0e0e11]' : 'border-zinc-200 bg-zinc-50'
        }`}
      >
        {profileMenuOpen && (
          <div
            className={`animate-pcc-fade absolute bottom-[72px] left-3 right-3 z-50 rounded-xl border p-1.5 shadow-xl ${
              isDark ? 'border-zinc-700/90 bg-[#18181b]' : 'border-zinc-200 bg-white'
            }`}
            role="menu"
          >
            <button
              type="button"
              onClick={() => handleSelect('account')}
              className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] transition-colors ${
                isDark
                  ? 'text-zinc-200 hover:bg-zinc-800 hover:text-white'
                  : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
              }`}
              role="menuitem"
            >
              <User className="h-4 w-4 text-zinc-400" />
              Account &amp; security
            </button>
            <button
              type="button"
              onClick={() => handleSelect('binder')}
              className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] transition-colors ${
                isDark
                  ? 'text-zinc-200 hover:bg-zinc-800 hover:text-white'
                  : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
              }`}
              role="menuitem"
            >
              <Layers className="h-4 w-4 text-zinc-400" />
              Buy Logs
            </button>
            <div className={`my-1 border-t ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`} />
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                onSignOut();
              }}
              className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] transition-colors ${
                isDark
                  ? 'text-red-400 hover:bg-red-950/60 hover:text-red-300'
                  : 'text-red-600 hover:bg-red-50 hover:text-red-700'
              }`}
              role="menuitem"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSelect('account')}
            className={`flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg p-1 text-left transition-colors ${
              isDark ? 'hover:bg-zinc-800/40' : 'hover:bg-zinc-200/60'
            }`}
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                isDark ? 'border-zinc-700/80 bg-[#09090b]' : 'border-zinc-200 bg-white'
              }`}
            >
              <PokeballIcon size={24} />
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              <div
                className={`truncate text-[13.5px] font-semibold ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                {user.username}
              </div>
              <div
                className={`mt-0.5 truncate font-mono text-[11px] tabular-nums ${
                  isDark ? 'text-zinc-400' : 'text-zinc-500'
                }`}
              >
                Balance: ${user.balance.toFixed(2)}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setProfileMenuOpen((prev) => !prev)}
            aria-label="Account actions"
            className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors ${
              isDark
                ? 'text-zinc-400 hover:bg-zinc-800 hover:text-white'
                : 'text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-950'
            }`}
          >
            <MoreVertical className="h-4.5 w-4.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`relative z-10 flex min-h-screen w-full transition-colors duration-150 ${
        isDark ? 'bg-black text-white' : 'bg-[#f4f4f5] text-zinc-950'
      }`}
    >
      {/* Desktop persistent sidebar */}
      <aside
        className={`hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:w-[276px] lg:shrink-0 lg:border-r ${
          isDark ? 'lg:border-white/[0.08]' : 'lg:border-zinc-200'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            className={`relative z-10 h-full w-[288px] max-w-[77vw] border-r shadow-2xl ${
              isDark ? 'border-white/[0.08]' : 'border-zinc-200'
            }`}
          >
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header
          className={`sticky top-0 z-30 flex h-[60px] shrink-0 items-center justify-between gap-2.5 border-b px-3.5 backdrop-blur-md transition-colors duration-150 sm:h-16 sm:px-6 ${
            isDark
              ? 'border-white/[0.08] bg-black/95'
              : 'border-zinc-200 bg-white/95'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className={`flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-[9px] border transition-colors lg:hidden ${
                isDark
                  ? 'border-white/[0.1] bg-[#0a0a0a] text-zinc-300 hover:border-white/25 hover:text-white'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
              }`}
            >
              <Menu className="h-4.5 w-4.5" strokeWidth={1.75} />
            </button>

            <div className="flex min-w-0 items-center gap-1.5 text-[14px]">
              <button
                type="button"
                onClick={() => handleSelect('home')}
                className={`hidden cursor-pointer whitespace-nowrap transition-colors sm:inline ${
                  isDark ? 'text-zinc-400 hover:text-white' : 'text-zinc-500 hover:text-zinc-950'
                }`}
              >
                PokemonCC<span className="text-red-500">.xyz</span>
              </button>
              <ChevronRight
                className={`hidden h-4 w-4 shrink-0 sm:inline ${
                  isDark ? 'text-zinc-600' : 'text-zinc-400'
                }`}
                aria-hidden="true"
              />
              <span
                className={`truncate font-semibold ${isDark ? 'text-white' : 'text-zinc-950'}`}
              >
                {SECTION_TITLES[activeSection]}
              </span>
            </div>
          </div>

          {/* Right compact controls: balance, theme toggle, + quick add, avatar */}
          <div className="relative flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => handleSelect('add_funds')}
              title="Add funds"
              aria-label={`Balance $${user.balance.toFixed(2)}. Add funds`}
              className={`flex h-[34px] cursor-pointer items-center gap-1.5 rounded-[9px] border px-2.5 font-mono text-[12.5px] font-medium tabular-nums transition-colors ${
                isDark
                  ? 'border-white/[0.1] bg-[#0a0a0a] text-zinc-100 hover:border-white/25 hover:text-white'
                  : 'border-zinc-200 bg-white text-zinc-900 hover:border-zinc-300'
              }`}
            >
              <Wallet
                className={`h-3.5 w-3.5 shrink-0 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>${user.balance.toFixed(2)}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className={`flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-[9px] border transition-colors ${
                isDark
                  ? 'border-white/[0.1] bg-[#0a0a0a] text-zinc-300 hover:border-white/25 hover:text-white'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
              }`}
            >
              {isDark ? (
                <Sun className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>

            <button
              type="button"
              onClick={onQuickAddCard}
              title="Add funds or card"
              aria-label="Quick add"
              className={`flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-[9px] border transition-colors ${
                isDark
                  ? 'border-white/[0.1] bg-[#0a0a0a] text-zinc-300 hover:border-white/25 hover:text-white'
                  : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
              }`}
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={() => setTopMenuOpen((prev) => !prev)}
              aria-label="Open profile menu"
              className={`flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full text-[14px] font-medium tracking-[0.02em] transition-colors focus:outline-none focus-visible:ring-2 ${
                isDark
                  ? 'bg-[#9e9e9e] text-[#111111] hover:bg-[#b5b5b5] focus-visible:ring-white/40'
                  : 'bg-zinc-900 text-white hover:bg-zinc-700 focus-visible:ring-zinc-400'
              }`}
            >
              {initials}
            </button>

            {topMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setTopMenuOpen(false)}
                  aria-hidden="true"
                />
                <div
                  className={`animate-pcc-fade absolute right-0 top-12 z-40 w-52 rounded-xl border p-1.5 shadow-xl ${
                    isDark ? 'border-zinc-800 bg-[#151518]' : 'border-zinc-200 bg-white'
                  }`}
                  role="menu"
                >
                  <div
                    className={`border-b px-3 py-2 ${
                      isDark ? 'border-zinc-800' : 'border-zinc-200'
                    }`}
                  >
                    <div
                      className={`truncate text-[13px] font-semibold ${
                        isDark ? 'text-white' : 'text-zinc-950'
                      }`}
                    >
                      {user.username}
                    </div>
                    <div
                      className={`font-mono text-[11px] tabular-nums ${
                        isDark ? 'text-zinc-400' : 'text-zinc-500'
                      }`}
                    >
                      ${user.balance.toFixed(2)} balance
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelect('add_funds')}
                    className={`mt-1 flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] ${
                      isDark
                        ? 'text-zinc-200 hover:bg-zinc-800'
                        : 'text-zinc-700 hover:bg-zinc-100'
                    }`}
                    role="menuitem"
                  >
                    <Wallet className="h-4 w-4 text-zinc-400" />
                    Add funds
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelect('account')}
                    className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] ${
                      isDark
                        ? 'text-zinc-200 hover:bg-zinc-800'
                        : 'text-zinc-700 hover:bg-zinc-100'
                    }`}
                    role="menuitem"
                  >
                    <ShieldCheck className="h-4 w-4 text-zinc-400" />
                    Account &amp; security
                  </button>
                  <div
                    className={`my-1 border-t ${isDark ? 'border-zinc-800' : 'border-zinc-200'}`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setTopMenuOpen(false);
                      onSignOut();
                    }}
                    className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] ${
                      isDark
                        ? 'text-red-400 hover:bg-red-950/60'
                        : 'text-red-600 hover:bg-red-50'
                    }`}
                    role="menuitem"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
