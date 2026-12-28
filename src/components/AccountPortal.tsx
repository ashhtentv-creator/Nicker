import { useEffect, useState } from 'react';
import { fetchSiteSettings } from '../lib/api';
import { useTheme } from '../lib/theme';
import {
  DEFAULT_SITE_SETTINGS,
  type DashboardSection,
  type PageVisibilitySettings,
  type SiteSettings,
  type UserProfile,
} from '../lib/types';
import { AccountSecurityPage } from './AccountSecurityPage';
import { AddFundsPage } from './AddFundsPage';
import { AdminPanelPage } from './AdminPanelPage';
import { BuyLogsPage } from './BuyLogsPage';
import { CreateTicketPage } from './CreateTicketPage';
import { DashboardShell, SECTION_TITLES } from './DashboardShell';
import { HomePage } from './HomePage';
import { LogOrdersPage } from './LogOrdersPage';
import { MyDepositsPage } from './MyDepositsPage';
import { MyTicketsPage } from './MyTicketsPage';
import { RedeemCodePage } from './RedeemCodePage';
import { ReferralsPage } from './ReferralsPage';

interface AccountPortalProps {
  user: UserProfile;
  onUserChange: (user: UserProfile) => void;
  onSignOut: () => void;
  onOpenLegal?: (kind: 'privacy' | 'terms') => void;
}

export function AccountPortal({ user, onUserChange, onSignOut, onOpenLegal }: AccountPortalProps) {
  const { isDark } = useTheme();
  const [section, setSection] = useState<DashboardSection>('home');
  const [focusTicketId, setFocusTicketId] = useState<string | null>(null);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);

  useEffect(() => {
    let active = true;
    fetchSiteSettings()
      .then((res) => {
        if (active) setSiteSettings(res.settings);
      })
      .catch(() => {
        // Keep default settings if unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const navigateSection = (next: DashboardSection) => {
    setSection(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const isSectionHiddenForUser =
    !user.isAdmin &&
    section in siteSettings.pages &&
    siteSettings.pages[section as keyof PageVisibilitySettings] === false;

  return (
    <DashboardShell
      user={user}
      activeSection={section}
      siteSettings={siteSettings}
      onSelectSection={navigateSection}
      onQuickAddCard={() => navigateSection('binder')}
      onSignOut={onSignOut}
    >
      {isSectionHiddenForUser ? (
        <div
          className={`flex min-h-[60vh] flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-16 text-center transition-colors duration-150 ${
            isDark
              ? 'border-zinc-800/80 bg-[#0d0d10]/60'
              : 'border-zinc-300 bg-white'
          }`}
        >
          <h1
            className={`text-[22px] font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            {SECTION_TITLES[section]} is currently unavailable
          </h1>
          <p className="mt-2 text-[14px] text-zinc-500">
            This page has been hidden by an administrator.
          </p>
          <button
            type="button"
            onClick={() => navigateSection('home')}
            className={`mt-5 inline-flex h-10 cursor-pointer items-center rounded-xl px-4 text-[13.5px] font-semibold ${
              isDark
                ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                : 'bg-zinc-900 text-white hover:bg-zinc-800'
            }`}
          >
            Back to Home
          </button>
        </div>
      ) : section === 'home' ? (
        <HomePage
          user={user}
          onNavigateSection={navigateSection}
          onOpenLegal={(kind) => onOpenLegal?.(kind)}
        />
      ) : section === 'add_funds' ? (
        <AddFundsPage
          user={user}
          siteSettings={siteSettings}
          onUserChange={onUserChange}
          onNavigateSection={navigateSection}
          onOpenLegal={(kind) => onOpenLegal?.(kind)}
        />
      ) : section === 'deposit_history' ? (
        <MyDepositsPage
          onNavigateSection={navigateSection}
          onOpenLegal={(kind) => onOpenLegal?.(kind)}
        />
      ) : section === 'referrals' ? (
        <ReferralsPage
          user={user}
          onUserChange={onUserChange}
          onOpenLegal={(kind) => onOpenLegal?.(kind)}
        />
      ) : section === 'redeem' ? (
        <RedeemCodePage
          user={user}
          onUserChange={onUserChange}
          onOpenLegal={(kind) => onOpenLegal?.(kind)}
        />
      ) : section === 'binder' ? (
        <BuyLogsPage
          user={user}
          onUserChange={onUserChange}
          onOpenOrders={() => navigateSection('box_orders')}
        />
      ) : section === 'box_orders' ? (
        <LogOrdersPage onBrowseLogs={() => navigateSection('binder')} />
      ) : section === 'create_ticket' ? (
        <CreateTicketPage
          user={user}
          onUserChange={onUserChange}
          onCancel={() => navigateSection('my_tickets')}
          onTicketCreated={(ticketId) => {
            setFocusTicketId(ticketId);
            navigateSection('my_tickets');
          }}
        />
      ) : section === 'my_tickets' ? (
        <MyTicketsPage
          user={user}
          initialTicketId={focusTicketId}
          onClearInitialTicket={() => setFocusTicketId(null)}
          onUserChange={onUserChange}
          onCreateTicket={() => navigateSection('create_ticket')}
        />
      ) : section === 'account' ? (
        <AccountSecurityPage
          user={user}
          onUserChange={onUserChange}
          onNavigateSection={navigateSection}
          onSignOut={onSignOut}
        />
      ) : section === 'admin' ? (
        <AdminPanelPage
          user={user}
          onUserChange={onUserChange}
          onSiteSettingsChange={setSiteSettings}
          onBackHome={() => navigateSection('home')}
        />
      ) : (
        <div
          className={`flex min-h-[60vh] flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-16 text-center transition-colors duration-150 ${
            isDark
              ? 'border-zinc-800/80 bg-[#0d0d10]/60'
              : 'border-zinc-300 bg-white'
          }`}
        >
          <h1
            className={`text-[22px] font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            {SECTION_TITLES[section]}
          </h1>
          <p className="mt-2 text-[14px] text-zinc-500">
            This page is currently empty.
          </p>
        </div>
      )}
    </DashboardShell>
  );
}
