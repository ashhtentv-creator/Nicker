import { useState } from 'react';
import { useTheme } from '../lib/theme';
import type { DashboardSection, UserProfile } from '../lib/types';
import { AccountSecurityPage } from './AccountSecurityPage';
import { AddFundsPage } from './AddFundsPage';
import { BuyLogsPage } from './BuyLogsPage';
import { CreateTicketPage } from './CreateTicketPage';
import { DashboardShell, SECTION_TITLES } from './DashboardShell';
import { HomePage } from './HomePage';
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

  const navigateSection = (next: DashboardSection) => {
    setSection(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  return (
    <DashboardShell
      user={user}
      activeSection={section}
      onSelectSection={navigateSection}
      onQuickAddCard={() => navigateSection('binder')}
      onSignOut={onSignOut}
    >
      {section === 'home' ? (
        <HomePage
          user={user}
          onNavigateSection={navigateSection}
          onOpenLegal={(kind) => onOpenLegal?.(kind)}
        />
      ) : section === 'add_funds' ? (
        <AddFundsPage
          user={user}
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
        />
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
