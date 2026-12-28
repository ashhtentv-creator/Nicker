import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AtSign,
  Bell,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Monitor,
  Send,
  Share2,
  Shield,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  cancelAccountDeletion,
  changePassword,
  deleteAlert,
  deleteShare,
  fetchAlerts,
  fetchSessions,
  fetchShares,
  requestAccountDeletion,
  revokeAllSessions,
  revokeSession,
  updateRecoveryEmail,
  updateTelegramHandle,
  updateTwoFactor,
} from '../lib/api';
import { useTheme } from '../lib/theme';
import type {
  AlertRecord,
  DashboardSection,
  SessionInfo,
  ShareRecord,
  UserProfile,
} from '../lib/types';
import { useToast } from './Toast';

interface AccountSecurityPageProps {
  user: UserProfile;
  onUserChange: (user: UserProfile) => void;
  onNavigateSection: (section: DashboardSection) => void;
  onSignOut: () => void;
}

type JumpSectionId =
  | 'sec-email'
  | 'sec-password'
  | 'sec-devices'
  | 'sec-alerts'
  | 'sec-shares'
  | 'sec-2fa'
  | 'sec-telegram';

const JUMP_ITEMS: Array<{ id: JumpSectionId; label: string }> = [
  { id: 'sec-email', label: 'Email' },
  { id: 'sec-password', label: 'Password' },
  { id: 'sec-devices', label: 'Devices' },
  { id: 'sec-alerts', label: 'Alerts' },
  { id: 'sec-shares', label: 'Shares' },
  { id: 'sec-2fa', label: '2FA & account' },
  { id: 'sec-telegram', label: 'Telegram' },
];

function parseUserAgent(ua: string): { label: string; isMobile: boolean } {
  const lower = ua.toLowerCase();
  const isMobile =
    lower.includes('iphone') ||
    lower.includes('ipad') ||
    lower.includes('android') ||
    lower.includes('mobile');

  let browser = 'Browser';
  if (lower.includes('edg/')) browser = 'Edge';
  else if (lower.includes('opr/') || lower.includes('opera')) browser = 'Opera';
  else if (lower.includes('chrome/') && !lower.includes('edg/')) browser = 'Chrome';
  else if (lower.includes('firefox/')) browser = 'Firefox';
  else if (lower.includes('safari/') && !lower.includes('chrome/')) browser = 'Safari';

  let os = '';
  if (lower.includes('iphone') || lower.includes('ipad')) os = 'iOS';
  else if (lower.includes('android')) os = 'Android';
  else if (lower.includes('mac os x') || lower.includes('macintosh')) os = 'macOS';
  else if (lower.includes('windows')) os = 'Windows';
  else if (lower.includes('linux')) os = 'Linux';

  if (os) {
    return { label: `${browser} on ${os}`, isMobile };
  }
  return { label: ua && ua !== 'Unknown browser' ? ua.slice(0, 40) : 'Web session', isMobile };
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diffMs)) {
    return iso;
  }
  const absMins = Math.round(Math.abs(diffMs) / 60_000);
  if (diffMs >= 0) {
    if (absMins < 1) return 'Just now';
    if (absMins < 60) return `${absMins} minute${absMins === 1 ? '' : 's'} ago`;
    const hours = Math.round(absMins / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.round(hours / 24);
    return `${days} day${days === 1 ? '' : 's'} ago`;
  }
  if (absMins < 60) return `in ${absMins}m`;
  const hours = Math.round(absMins / 60);
  if (hours < 24) return `in ${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  return `in ${days} day${days === 1 ? '' : 's'}`;
}

export function AccountSecurityPage({
  user,
  onUserChange,
  onNavigateSection,
  onSignOut,
}: AccountSecurityPageProps) {
  const { isDark } = useTheme();
  const toast = useToast();

  const [activeJump, setActiveJump] = useState<JumpSectionId>('sec-email');

  // Email
  const [emailInput, setEmailInput] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);

  // Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  // Sessions
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [confirmSignOutAll, setConfirmSignOutAll] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);

  // Alerts
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [loadingAlerts, setLoadingAlerts] = useState(true);
  const [deletingAlertId, setDeletingAlertId] = useState<string | null>(null);

  // Shares
  const [shares, setShares] = useState<ShareRecord[]>([]);
  const [loadingShares, setLoadingShares] = useState(true);
  const [revokingShareId, setRevokingShareId] = useState<string | null>(null);
  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);

  // 2FA
  const [toggling2FA, setToggling2FA] = useState(false);

  // Telegram
  const [telegramInput, setTelegramInput] = useState(user.telegramHandle ?? '');
  const [savingTelegram, setSavingTelegram] = useState(false);

  // Account deletion request
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletionReason, setDeletionReason] = useState('');
  const [submittingDelete, setSubmittingDelete] = useState(false);

  const loadData = useCallback(async () => {
    setLoadingSessions(true);
    setLoadingAlerts(true);
    setLoadingShares(true);
    try {
      const [sessionsRes, alertsRes, sharesRes] = await Promise.all([
        fetchSessions(),
        fetchAlerts(),
        fetchShares(),
      ]);
      setSessions(sessionsRes.sessions);
      setAlerts(alertsRes.alerts);
      setShares(sharesRes.shares);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load account settings.');
    } finally {
      setLoadingSessions(false);
      setLoadingAlerts(false);
      setLoadingShares(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    setTelegramInput(user.telegramHandle ?? '');
  }, [user.telegramHandle]);

  const handleJumpTo = (id: JumpSectionId) => {
    setActiveJump(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSaveEmail = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = emailInput.trim();
    if (!trimmed || savingEmail) return;
    setSavingEmail(true);
    try {
      const res = await updateRecoveryEmail(trimmed);
      onUserChange(res.user);
      setEmailInput('');
      toast.success('Recovery email saved and locked.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save email.');
    } finally {
      setSavingEmail(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (updatingPassword) return;
    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.error('Fill out all password fields.');
      return;
    }
    if (newPassword.length < 8) {
      toast.error('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New passwords do not match.');
      return;
    }
    setUpdatingPassword(true);
    try {
      const res = await changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success(res.message || 'Password updated. Other devices signed out.');
      const sessionsRes = await fetchSessions();
      setSessions(sessionsRes.sessions);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleClearPasswordForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleRevokeSession = async (session: SessionInfo) => {
    if (session.current) {
      onSignOut();
      return;
    }
    setRevokingSessionId(session.id);
    try {
      await revokeSession(session.id);
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
      toast.success('Device session signed out.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to sign out session.');
    } finally {
      setRevokingSessionId(null);
    }
  };

  const handleSignOutAllDevices = async () => {
    setSigningOutAll(true);
    try {
      await revokeAllSessions();
      toast.success('Signed out of all devices.');
      onSignOut();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to sign out all devices.');
      setSigningOutAll(false);
      setConfirmSignOutAll(false);
    }
  };

  const handleDeleteAlert = async (alertId: string) => {
    setDeletingAlertId(alertId);
    try {
      await deleteAlert(alertId);
      setAlerts((prev) => prev.filter((a) => a.id !== alertId));
      toast.success('Restock alert removed.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to remove alert.');
    } finally {
      setDeletingAlertId(null);
    }
  };

  const handleCopyShareCode = async (share: ShareRecord) => {
    try {
      const shareUrl = `${window.location.origin}/?share=${encodeURIComponent(share.shareCode)}`;
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShareId(share.id);
      toast.success('Share link copied.');
      window.setTimeout(() => {
        setCopiedShareId((curr) => (curr === share.id ? null : curr));
      }, 2000);
    } catch {
      toast.error('Unable to copy link.');
    }
  };

  const handleRevokeShare = async (shareId: string) => {
    setRevokingShareId(shareId);
    try {
      await deleteShare(shareId);
      setShares((prev) => prev.filter((s) => s.id !== shareId));
      toast.success('Share link revoked.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to revoke share link.');
    } finally {
      setRevokingShareId(null);
    }
  };

  const handleToggle2FA = async () => {
    if (!user.email && !user.twoFactorEnabled) {
      toast.error('Add a recovery email above before enabling 2FA.');
      handleJumpTo('sec-email');
      return;
    }
    setToggling2FA(true);
    try {
      const res = await updateTwoFactor(!user.twoFactorEnabled);
      onUserChange(res.user);
      toast.success(
        res.user.twoFactorEnabled
          ? 'Two-factor authentication enabled.'
          : 'Two-factor authentication disabled.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update 2FA setting.');
    } finally {
      setToggling2FA(false);
    }
  };

  const handleSaveTelegram = async (e: FormEvent) => {
    e.preventDefault();
    if (savingTelegram) return;
    setSavingTelegram(true);
    try {
      const res = await updateTelegramHandle(telegramInput.trim() || null);
      onUserChange(res.user);
      toast.success(res.user.telegramHandle ? 'Telegram handle linked.' : 'Telegram unlinked.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update Telegram handle.');
    } finally {
      setSavingTelegram(false);
    }
  };

  const handleSubmitDeletion = async () => {
    setSubmittingDelete(true);
    try {
      const res = await requestAccountDeletion(deletionReason.trim());
      onUserChange(res.user);
      setConfirmDeleteOpen(false);
      setDeletionReason('');
      toast.success('Account deletion request submitted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to submit deletion request.');
    } finally {
      setSubmittingDelete(false);
    }
  };

  const handleCancelDeletion = async () => {
    setSubmittingDelete(true);
    try {
      const res = await cancelAccountDeletion();
      onUserChange(res.user);
      toast.success('Account deletion request cancelled.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to cancel deletion request.');
    } finally {
      setSubmittingDelete(false);
    }
  };

  const cardClass = isDark
    ? 'border-white/[0.1] bg-[#141416]/95'
    : 'border-zinc-200 bg-white shadow-xs';

  const inputClass = isDark
    ? 'border-white/[0.12] bg-[#1c1c1f] text-white placeholder-zinc-500 focus:border-white/30'
    : 'border-zinc-300 bg-zinc-50 text-zinc-950 placeholder-zinc-400 focus:border-zinc-500';

  const primaryBtnClass = isDark
    ? 'bg-zinc-100 text-zinc-950 hover:bg-white disabled:bg-zinc-600/75 disabled:text-zinc-950/70'
    : 'bg-zinc-900 text-white hover:bg-zinc-800 disabled:bg-zinc-300 disabled:text-zinc-500';

  const secondaryBtnClass = isDark
    ? 'border-white/[0.14] bg-transparent text-zinc-100 hover:bg-white/[0.06]'
    : 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100';

  return (
    <div className="animate-pcc-fade mx-auto w-full max-w-3xl space-y-5 pb-12">
      {/* Page Header & Quick-Jump Anchor Bar */}
      <div>
        <h1
          className={`font-display text-[26px] font-bold tracking-tight sm:text-[30px] ${
            isDark ? 'text-white' : 'text-zinc-950'
          }`}
        >
          Account &amp; security
        </h1>
        <p
          className={`mt-1.5 text-[14.5px] leading-relaxed ${
            isDark ? 'text-zinc-400' : 'text-zinc-600'
          }`}
        >
          Password, devices, restock alerts, order share links, two-factor authentication,
          Telegram linking, and account deletion.
        </p>

        <nav
          aria-label="Account settings sections"
          className="mt-5 flex flex-wrap gap-2"
        >
          {JUMP_ITEMS.map((item) => {
            const active = activeJump === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleJumpTo(item.id)}
                className={`cursor-pointer whitespace-nowrap rounded-xl border px-3.5 py-2 text-[13.5px] font-medium transition-colors ${
                  active
                    ? isDark
                      ? 'border-white bg-white/[0.06] text-white'
                      : 'border-zinc-900 bg-zinc-900 text-white'
                    : isDark
                      ? 'border-white/[0.12] bg-[#141416] text-zinc-300 hover:border-white/25 hover:text-white'
                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className={`border-t ${isDark ? 'border-white/[0.08]' : 'border-zinc-200'}`} />

      {/* 1. Add an email */}
      <section
        id="sec-email"
        className={`scroll-mt-24 rounded-2xl border p-5 sm:p-6 ${cardClass}`}
      >
        <div className="flex items-center gap-2.5">
          <AtSign
            className={`h-5 w-5 shrink-0 ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}
            strokeWidth={1.85}
            aria-hidden="true"
          />
          <h2
            className={`text-[18px] font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            {user.email ? 'Recovery email' : 'Add an email'}
          </h2>
        </div>
        <p
          className={`mt-2 text-[14px] leading-relaxed ${
            isDark ? 'text-zinc-400' : 'text-zinc-600'
          }`}
        >
          {user.email
            ? 'Your email is locked in permanently for deposit receipts, password recovery, and 2FA codes.'
            : "Optional but recommended. Enables deposit receipts, forgot-password flow, and 2FA emails. You can only set this once, so make sure it's an inbox you own."}
        </p>

        {user.email ? (
          <div
            className={`mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
              isDark
                ? 'border-white/[0.1] bg-[#0e0e11]'
                : 'border-zinc-200 bg-zinc-50'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <Lock
                className={`h-4 w-4 shrink-0 ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}
                aria-hidden="true"
              />
              <span
                className={`truncate font-mono text-[14px] ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                {user.email}
              </span>
            </div>
            <span
              className={`text-[12.5px] font-medium ${
                isDark ? 'text-emerald-400' : 'text-emerald-700'
              }`}
            >
              Locked permanently
            </span>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSaveEmail(e)} className="mt-5 space-y-3">
            <div>
              <label
                htmlFor="account-email-input"
                className={`mb-2 block text-[14px] font-medium ${
                  isDark ? 'text-zinc-100' : 'text-zinc-900'
                }`}
              >
                Email
              </label>
              <input
                id="account-email-input"
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                className={`h-11 w-full rounded-xl border px-3.5 text-[14.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25 ${inputClass}`}
              />
              <p className={`mt-2 text-[12.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                Only trusted email providers are accepted. Emails set here are locked in
                permanently.
              </p>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={!emailInput.trim() || savingEmail}
                className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold transition-colors disabled:cursor-not-allowed ${primaryBtnClass}`}
              >
                {savingEmail ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Mail className="h-4 w-4" strokeWidth={1.85} />
                )}
                <span>{savingEmail ? 'Saving...' : 'Save email'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* 2. Change password */}
      <section
        id="sec-password"
        className={`scroll-mt-24 rounded-2xl border p-5 sm:p-6 ${cardClass}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <KeyRound
              className={`h-5 w-5 shrink-0 ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}
              strokeWidth={1.85}
              aria-hidden="true"
            />
            <h2
              className={`text-[18px] font-semibold tracking-tight ${
                isDark ? 'text-white' : 'text-zinc-950'
              }`}
            >
              Change password
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowPasswords((prev) => !prev)}
            className={`inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] font-medium transition-colors ${
              isDark ? 'text-zinc-400 hover:text-zinc-100' : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span>{showPasswords ? 'Hide' : 'Show'}</span>
          </button>
        </div>

        <p
          className={`mt-2 text-[14px] leading-relaxed ${
            isDark ? 'text-zinc-400' : 'text-zinc-600'
          }`}
        >
          Update your password to keep your account secure. Changing it signs other devices out and
          keeps this one signed in.
        </p>

        <form onSubmit={(e) => void handleChangePassword(e)} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="current-password"
              className={`mb-1.5 block text-[14px] font-medium ${
                isDark ? 'text-zinc-100' : 'text-zinc-900'
              }`}
            >
              Current password
            </label>
            <input
              id="current-password"
              type={showPasswords ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              autoComplete="current-password"
              className={`h-11 w-full rounded-xl border px-3.5 text-[14.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25 ${inputClass}`}
            />
          </div>

          <div>
            <label
              htmlFor="new-password"
              className={`mb-1.5 block text-[14px] font-medium ${
                isDark ? 'text-zinc-100' : 'text-zinc-900'
              }`}
            >
              New password
            </label>
            <input
              id="new-password"
              type={showPasswords ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters"
              autoComplete="new-password"
              className={`h-11 w-full rounded-xl border px-3.5 text-[14.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25 ${inputClass}`}
            />
          </div>

          <div>
            <label
              htmlFor="confirm-new-password"
              className={`mb-1.5 block text-[14px] font-medium ${
                isDark ? 'text-zinc-100' : 'text-zinc-900'
              }`}
            >
              Confirm new password
            </label>
            <input
              id="confirm-new-password"
              type={showPasswords ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              autoComplete="new-password"
              className={`h-11 w-full rounded-xl border px-3.5 text-[14.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25 ${inputClass}`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={updatingPassword || !currentPassword || !newPassword || !confirmPassword}
              className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-semibold transition-colors disabled:cursor-not-allowed ${primaryBtnClass}`}
            >
              {updatingPassword && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{updatingPassword ? 'Updating...' : 'Update password'}</span>
            </button>
            <button
              type="button"
              onClick={handleClearPasswordForm}
              className={`inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border px-4 text-[14px] font-medium transition-colors ${secondaryBtnClass}`}
            >
              Clear
            </button>
          </div>
        </form>
      </section>

      {/* 3. Devices & sessions */}
      <section
        id="sec-devices"
        className={`scroll-mt-24 rounded-2xl border p-5 sm:p-6 ${cardClass}`}
      >
        <div className="flex items-center gap-2.5">
          <Monitor
            className={`h-5 w-5 shrink-0 ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}
            strokeWidth={1.85}
            aria-hidden="true"
          />
          <h2
            className={`text-[18px] font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            Devices &amp; sessions
          </h2>
        </div>
        <p
          className={`mt-2 text-[14px] leading-relaxed ${
            isDark ? 'text-zinc-400' : 'text-zinc-600'
          }`}
        >
          Each login is a device session. Sign out a phone, browser, or every device at once. Up to
          20 active sessions.
        </p>

        {/* Sign out all devices */}
        <div className="mt-4">
          {confirmSignOutAll ? (
            <div
              className={`flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                isDark
                  ? 'border-red-500/35 bg-red-950/20'
                  : 'border-red-200 bg-red-50'
              }`}
            >
              <span className={`text-[13.5px] ${isDark ? 'text-red-200' : 'text-red-800'}`}>
                This will sign out all devices, including this one.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={signingOutAll}
                  onClick={() => void handleSignOutAllDevices()}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-60"
                >
                  {signingOutAll && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Confirm</span>
                </button>
                <button
                  type="button"
                  disabled={signingOutAll}
                  onClick={() => setConfirmSignOutAll(false)}
                  className={`inline-flex h-9 cursor-pointer items-center rounded-lg border px-3 text-[13px] font-medium ${secondaryBtnClass}`}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmSignOutAll(true)}
              className={`inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 text-[14px] font-medium transition-colors sm:w-auto ${
                isDark
                  ? 'border-white/[0.12] bg-[#0e0e11] text-red-400 hover:border-red-500/40 hover:bg-red-950/20'
                  : 'border-zinc-200 bg-white text-red-600 hover:border-red-300 hover:bg-red-50'
              }`}
            >
              <LogOut className="h-4 w-4" strokeWidth={1.85} />
              <span>Sign out all devices</span>
            </button>
          )}
        </div>

        {/* Sessions List */}
        <div className="mt-4 space-y-3">
          {loadingSessions ? (
            <div
              className={`h-24 animate-pulse rounded-xl border ${
                isDark ? 'border-white/[0.08] bg-[#0e0e11]' : 'border-zinc-200 bg-zinc-100'
              }`}
            />
          ) : sessions.length === 0 ? (
            <div
              className={`rounded-xl border border-dashed px-4 py-8 text-center text-[13.5px] ${
                isDark ? 'border-white/[0.12] text-zinc-400' : 'border-zinc-300 text-zinc-500'
              }`}
            >
              No active sessions found.
            </div>
          ) : (
            sessions.map((session) => {
              const parsed = parseUserAgent(session.userAgent);
              const busy = revokingSessionId === session.id;
              return (
                <div
                  key={session.id}
                  className={`rounded-xl border p-4 ${
                    isDark
                      ? 'border-white/[0.1] bg-[#0f0f12]'
                      : 'border-zinc-200 bg-zinc-50/70'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                        isDark
                          ? 'border-white/[0.12] bg-[#1a1a1f] text-zinc-200'
                          : 'border-zinc-200 bg-white text-zinc-700'
                      }`}
                      aria-hidden="true"
                    >
                      {parsed.isMobile ? (
                        <Smartphone className="h-5 w-5" strokeWidth={1.75} />
                      ) : (
                        <Laptop className="h-5 w-5" strokeWidth={1.75} />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[15px] font-semibold ${
                            isDark ? 'text-white' : 'text-zinc-950'
                          }`}
                        >
                          {parsed.label}
                        </span>
                        {session.current && (
                          <span
                            className={`inline-flex items-center gap-1 text-[12px] font-medium ${
                              isDark ? 'text-zinc-200' : 'text-zinc-800'
                            }`}
                          >
                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                            This device
                          </span>
                        )}
                      </div>

                      <div
                        className={`mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] tabular-nums ${
                          isDark ? 'text-zinc-400' : 'text-zinc-500'
                        }`}
                      >
                        <span>Signed in {formatRelativeTime(session.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Expires {formatRelativeTime(session.expiresAt)}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevokeSession(session)}
                    className={`mt-3.5 inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border text-[13.5px] font-medium transition-colors disabled:opacity-50 ${
                      isDark
                        ? 'border-white/[0.12] bg-transparent text-red-400 hover:border-red-500/40 hover:bg-red-950/20'
                        : 'border-zinc-200 bg-white text-red-600 hover:border-red-300 hover:bg-red-50'
                    }`}
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <LogOut className="h-4 w-4" strokeWidth={1.85} />
                    )}
                    <span>Sign out</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 4. Restock alerts */}
      <section
        id="sec-alerts"
        className={`scroll-mt-24 rounded-2xl border p-5 sm:p-6 ${cardClass}`}
      >
        <div className="flex items-center gap-2.5">
          <Bell
            className={`h-5 w-5 shrink-0 ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}
            strokeWidth={1.85}
            aria-hidden="true"
          />
          <h2
            className={`text-[18px] font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            Restock alerts
          </h2>
        </div>
        <p
          className={`mt-2 text-[14px] leading-relaxed ${
            isDark ? 'text-zinc-400' : 'text-zinc-600'
          }`}
        >
          We&apos;ll notify you once when an out-of-stock product is restocked. You can subscribe
          again later if it sells out.
        </p>

        <div className="mt-5">
          {loadingAlerts ? (
            <div
              className={`h-24 animate-pulse rounded-xl border ${
                isDark ? 'border-white/[0.08] bg-[#0e0e11]' : 'border-zinc-200 bg-zinc-100'
              }`}
            />
          ) : alerts.length === 0 ? (
            <div
              className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-5 py-9 text-center ${
                isDark
                  ? 'border-white/[0.14] bg-[#0d0d10]/70'
                  : 'border-zinc-300 bg-zinc-50/70'
              }`}
            >
              <p
                className={`text-[14.5px] font-medium ${
                  isDark ? 'text-zinc-300' : 'text-zinc-700'
                }`}
              >
                No active restock alerts.
              </p>
              <p className={`mt-1 text-[13px] ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                On sold-out products, tap Notify me.
              </p>
              <button
                type="button"
                onClick={() => onNavigateSection('binder')}
                className={`mt-4 inline-flex h-9 cursor-pointer items-center justify-center rounded-xl border px-4 text-[13.5px] font-medium transition-colors ${secondaryBtnClass}`}
              >
                Browse products
              </button>
            </div>
          ) : (
            <ul className={`divide-y rounded-xl border ${isDark ? 'divide-white/[0.08] border-white/[0.1] bg-[#0f0f12]' : 'divide-zinc-200 border-zinc-200 bg-zinc-50/50'}`}>
              {alerts.map((alert) => (
                <li
                  key={alert.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div
                      className={`truncate text-[14px] font-medium ${
                        isDark ? 'text-white' : 'text-zinc-950'
                      }`}
                    >
                      {alert.query}
                    </div>
                    <div className={`text-[12px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                      {alert.category} · Added {formatRelativeTime(alert.createdAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={deletingAlertId === alert.id}
                    onClick={() => void handleDeleteAlert(alert.id)}
                    className={`inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg border px-2.5 text-[12px] font-medium transition-colors ${
                      isDark
                        ? 'border-white/[0.1] text-red-400 hover:bg-red-950/30'
                        : 'border-zinc-200 text-red-600 hover:bg-red-50'
                    }`}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 5. Order share links */}
      <section
        id="sec-shares"
        className={`scroll-mt-24 rounded-2xl border p-5 sm:p-6 ${cardClass}`}
      >
        <div className="flex items-center gap-2.5">
          <Share2
            className={`h-5 w-5 shrink-0 ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}
            strokeWidth={1.85}
            aria-hidden="true"
          />
          <h2
            className={`text-[18px] font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            Order share links
          </h2>
        </div>
        <p
          className={`mt-2 text-[14px] leading-relaxed ${
            isDark ? 'text-zinc-400' : 'text-zinc-600'
          }`}
        >
          Temporary links to open delivered goods on another device. Revoke anytime. Never post
          these in public chats.
        </p>

        <div className="mt-5">
          {loadingShares ? (
            <div
              className={`h-24 animate-pulse rounded-xl border ${
                isDark ? 'border-white/[0.08] bg-[#0e0e11]' : 'border-zinc-200 bg-zinc-100'
              }`}
            />
          ) : shares.length === 0 ? (
            <div
              className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-5 py-9 text-center ${
                isDark
                  ? 'border-white/[0.14] bg-[#0d0d10]/70'
                  : 'border-zinc-300 bg-zinc-50/70'
              }`}
            >
              <p
                className={`text-[14.5px] font-medium ${
                  isDark ? 'text-zinc-300' : 'text-zinc-700'
                }`}
              >
                No active share links.
              </p>
              <p className={`mt-1 text-[13px] ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                After checkout, use Share to phone on a fulfilled order.
              </p>
            </div>
          ) : (
            <ul className={`divide-y rounded-xl border ${isDark ? 'divide-white/[0.08] border-white/[0.1] bg-[#0f0f12]' : 'divide-zinc-200 border-zinc-200 bg-zinc-50/50'}`}>
              {shares.map((share) => (
                <li
                  key={share.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div
                      className={`truncate text-[14px] font-medium ${
                        isDark ? 'text-white' : 'text-zinc-950'
                      }`}
                    >
                      {share.label}
                    </div>
                    <div
                      className={`font-mono text-[12px] ${
                        isDark ? 'text-zinc-400' : 'text-zinc-500'
                      }`}
                    >
                      {share.shareCode} · {share.scope}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyShareCode(share)}
                      className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium ${secondaryBtnClass}`}
                    >
                      {copiedShareId === share.id ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedShareId === share.id ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={revokingShareId === share.id}
                      onClick={() => void handleRevokeShare(share.id)}
                      className={`inline-flex h-8 cursor-pointer items-center rounded-lg border px-2.5 text-[12px] font-medium ${
                        isDark
                          ? 'border-white/[0.1] text-red-400 hover:bg-red-950/30'
                          : 'border-zinc-200 text-red-600 hover:bg-red-50'
                      }`}
                    >
                      Revoke
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 6. Two-factor authentication */}
      <section
        id="sec-2fa"
        className={`scroll-mt-24 rounded-2xl border p-5 sm:p-6 ${cardClass}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Shield
              className={`h-5 w-5 shrink-0 ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}
              strokeWidth={1.85}
              aria-hidden="true"
            />
            <h2
              className={`text-[18px] font-semibold tracking-tight ${
                isDark ? 'text-white' : 'text-zinc-950'
              }`}
            >
              Two-factor authentication
            </h2>
          </div>

          {user.twoFactorEnabled && (
            <span
              className={`text-[12.5px] font-medium ${
                isDark ? 'text-emerald-400' : 'text-emerald-700'
              }`}
            >
              Enabled
            </span>
          )}
        </div>

        <p
          className={`mt-2 text-[14px] leading-relaxed ${
            isDark ? 'text-zinc-400' : 'text-zinc-600'
          }`}
        >
          Add an extra layer of security by requiring a code from your email when signing in.
        </p>

        <div className="mt-5">
          <button
            type="button"
            disabled={toggling2FA}
            onClick={() => void handleToggle2FA()}
            className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-semibold transition-colors disabled:opacity-60 ${
              user.twoFactorEnabled ? `border ${secondaryBtnClass}` : primaryBtnClass
            }`}
          >
            {toggling2FA && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{user.twoFactorEnabled ? 'Disable 2FA' : 'Enable 2FA'}</span>
          </button>

          {!user.email && !user.twoFactorEnabled && (
            <p className={`mt-2.5 text-[12.5px] ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
              Save a recovery email first to turn on email 2FA.
            </p>
          )}
        </div>
      </section>

      {/* 7. Delete account request */}
      <section className={`rounded-2xl border p-5 sm:p-6 ${cardClass}`}>
        <div className="flex items-center gap-2.5">
          <Trash2
            className={`h-5 w-5 shrink-0 ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}
            strokeWidth={1.85}
            aria-hidden="true"
          />
          <h2
            className={`text-[18px] font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            Delete account request
          </h2>
        </div>

        <p
          className={`mt-2 text-[14px] leading-relaxed ${
            isDark ? 'text-zinc-400' : 'text-zinc-600'
          }`}
        >
          Request permanent deletion of your account. An admin will review your request; once
          approved, your account will be deactivated and marked as deleted.
        </p>

        <div className="mt-5">
          {user.deletionRequestedAt ? (
            <div
              className={`space-y-3 rounded-xl border p-4 ${
                isDark
                  ? 'border-red-500/35 bg-red-950/20'
                  : 'border-red-200 bg-red-50'
              }`}
            >
              <div className={`text-[14px] font-medium ${isDark ? 'text-red-200' : 'text-red-800'}`}>
                Deletion request submitted {formatRelativeTime(user.deletionRequestedAt)} and is
                pending admin review.
              </div>
              {user.deletionReason && (
                <p className={`text-[13px] ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>
                  Reason: {user.deletionReason}
                </p>
              )}
              <button
                type="button"
                disabled={submittingDelete}
                onClick={() => void handleCancelDeletion()}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-[13px] font-medium ${secondaryBtnClass}`}
              >
                {submittingDelete && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Cancel request</span>
              </button>
            </div>
          ) : confirmDeleteOpen ? (
            <div
              className={`space-y-3 rounded-xl border p-4 ${
                isDark
                  ? 'border-red-500/30 bg-[#1a1011]'
                  : 'border-red-200 bg-red-50/70'
              }`}
            >
              <div>
                <label
                  htmlFor="delete-reason-input"
                  className={`mb-1.5 block text-[13.5px] font-medium ${
                    isDark ? 'text-zinc-100' : 'text-zinc-900'
                  }`}
                >
                  Reason (optional)
                </label>
                <textarea
                  id="delete-reason-input"
                  rows={2}
                  maxLength={300}
                  value={deletionReason}
                  onChange={(e) => setDeletionReason(e.target.value)}
                  placeholder="Let us know why you're closing your account..."
                  className={`w-full resize-none rounded-xl border px-3 py-2 text-[13.5px] focus:outline-none ${inputClass}`}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={submittingDelete}
                  onClick={() => void handleSubmitDeletion()}
                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#9e4747] px-4 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#b25050] disabled:opacity-60"
                >
                  {submittingDelete && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Confirm deletion request</span>
                </button>
                <button
                  type="button"
                  disabled={submittingDelete}
                  onClick={() => setConfirmDeleteOpen(false)}
                  className={`inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border px-4 text-[13.5px] font-medium ${secondaryBtnClass}`}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl bg-[#9e4747] px-4 text-[14px] font-medium text-white transition-colors hover:bg-[#b25050]"
            >
              Request account deletion
            </button>
          )}
        </div>
      </section>

      {/* 8. Telegram linking */}
      <section
        id="sec-telegram"
        className={`scroll-mt-24 rounded-2xl border p-5 sm:p-6 ${cardClass}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Send
              className={`h-5 w-5 shrink-0 ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}
              strokeWidth={1.85}
              aria-hidden="true"
            />
            <h2
              className={`text-[18px] font-semibold tracking-tight ${
                isDark ? 'text-white' : 'text-zinc-950'
              }`}
            >
              Telegram linking
            </h2>
          </div>

          {user.telegramHandle && (
            <span
              className={`font-mono text-[12.5px] font-medium ${
                isDark ? 'text-emerald-400' : 'text-emerald-700'
              }`}
            >
              {user.telegramHandle}
            </span>
          )}
        </div>

        <p
          className={`mt-2 text-[14px] leading-relaxed ${
            isDark ? 'text-zinc-400' : 'text-zinc-600'
          }`}
        >
          Link your Telegram username to receive account updates and faster support follow-ups.
        </p>

        <form onSubmit={(e) => void handleSaveTelegram(e)} className="mt-5 space-y-3">
          <div>
            <label
              htmlFor="telegram-handle-input"
              className={`mb-1.5 block text-[14px] font-medium ${
                isDark ? 'text-zinc-100' : 'text-zinc-900'
              }`}
            >
              Telegram username
            </label>
            <input
              id="telegram-handle-input"
              type="text"
              value={telegramInput}
              onChange={(e) => setTelegramInput(e.target.value)}
              placeholder="@username"
              maxLength={33}
              className={`h-11 w-full rounded-xl border px-3.5 text-[14.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25 ${inputClass}`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={savingTelegram || telegramInput.trim() === (user.telegramHandle ?? '')}
              className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold transition-colors disabled:cursor-not-allowed ${primaryBtnClass}`}
            >
              {savingTelegram && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{user.telegramHandle ? 'Update handle' : 'Link Telegram'}</span>
            </button>

            {user.telegramHandle && (
              <button
                type="button"
                disabled={savingTelegram}
                onClick={async () => {
                  setSavingTelegram(true);
                  try {
                    const res = await updateTelegramHandle(null);
                    onUserChange(res.user);
                    setTelegramInput('');
                    toast.success('Telegram handle unlinked.');
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : 'Unable to unlink Telegram.');
                  } finally {
                    setSavingTelegram(false);
                  }
                }}
                className={`inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border px-4 text-[13.5px] font-medium transition-colors ${secondaryBtnClass}`}
              >
                Unlink
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
