import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import { fetchNowPaymentsConfig, updateAdminSiteSettings } from '../../lib/api';
import { useTheme } from '../../lib/theme';
import type {
  NowPaymentsConfigStatus,
  PageVisibilitySettings,
  SiteSettings,
} from '../../lib/types';
import { useToast } from '../Toast';

interface AdminSettingsTabProps {
  settings: SiteSettings;
  onSettingsChange: (settings: SiteSettings) => void;
}

const PAGE_GROUPS: Array<{
  title: string;
  items: Array<{ key: keyof PageVisibilitySettings; label: string }>;
}> = [
  {
    title: 'Finance',
    items: [
      { key: 'add_funds', label: 'Add funds' },
      { key: 'deposit_history', label: 'Deposit history' },
      { key: 'referrals', label: 'Referral program' },
      { key: 'redeem', label: 'Redeem code' },
    ],
  },
  {
    title: 'Shopping',
    items: [
      { key: 'binder', label: 'Buy Logs' },
      { key: 'singles', label: 'Buy Cards' },
      { key: 'bulk', label: 'Bulk lots' },
    ],
  },
  {
    title: 'My Orders',
    items: [
      { key: 'single_orders', label: 'Single orders' },
      { key: 'bulk_orders', label: 'Bulk orders' },
      { key: 'box_orders', label: 'Log Orders' },
    ],
  },
  {
    title: 'Tickets',
    items: [
      { key: 'create_ticket', label: 'Create Ticket' },
      { key: 'my_tickets', label: 'My Tickets' },
    ],
  },
];

function cloneSettings(s: SiteSettings): SiteSettings {
  return {
    pages: { ...s.pages },
    payments: {
      cashapp: { ...s.payments.cashapp },
      chime: { ...s.payments.chime },
      paypal: { ...s.payments.paypal },
      crypto: { ...s.payments.crypto },
    },
    feesAndLimits: { ...s.feesAndLimits },
    updatedAt: s.updatedAt,
  };
}

export function AdminSettingsTab({ settings, onSettingsChange }: AdminSettingsTabProps) {
  const { isDark } = useTheme();
  const toast = useToast();
  const [draft, setDraft] = useState<SiteSettings>(() => cloneSettings(settings));
  const [saving, setSaving] = useState(false);
  const [npStatus, setNpStatus] = useState<NowPaymentsConfigStatus | null>(null);

  useEffect(() => {
    setDraft(cloneSettings(settings));
  }, [settings]);

  useEffect(() => {
    let active = true;
    fetchNowPaymentsConfig()
      .then((res) => {
        if (active) setNpStatus(res);
      })
      .catch(() => {
        if (active) setNpStatus(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const isDirty =
    JSON.stringify({
      pages: draft.pages,
      payments: draft.payments,
      feesAndLimits: draft.feesAndLimits,
    }) !==
    JSON.stringify({
      pages: settings.pages,
      payments: settings.payments,
      feesAndLimits: settings.feesAndLimits,
    });

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const f = draft.feesAndLimits;
    if (f.minDepositUsd > f.maxDepositUsd) {
      toast.error('Minimum deposit cannot exceed maximum deposit.');
      return;
    }
    if (f.btcMinDepositUsd > f.maxDepositUsd) {
      toast.error('BTC minimum deposit cannot exceed maximum deposit.');
      return;
    }
    setSaving(true);
    try {
      const res = await updateAdminSiteSettings(draft);
      onSettingsChange(res.settings);
      setDraft(cloneSettings(res.settings));
      toast.success('Site settings saved.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const cardClass = isDark
    ? 'border-white/[0.1] bg-[#141416]/95'
    : 'border-zinc-200 bg-white shadow-xs';
  const inputClass = isDark
    ? 'border-white/[0.12] bg-[#0f0f12] text-white placeholder-zinc-500 focus:border-white/25'
    : 'border-zinc-300 bg-white text-zinc-950 placeholder-zinc-400 focus:border-zinc-500';
  const labelClass = isDark ? 'text-zinc-300' : 'text-zinc-700';

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
      {/* Page Visibility */}
      <section className={`space-y-4 rounded-2xl border p-5 ${cardClass}`}>
        <div>
          <h2 className={`text-[16px] font-semibold ${isDark ? 'text-white' : 'text-zinc-950'}`}>
            Page visibility
          </h2>
          <p className="mt-1 text-[13px] text-zinc-500">
            Show or hide sections from the sidebar for regular users. Home, Account &amp; security,
            and Admin Panel always remain accessible.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PAGE_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2.5">
              <div className="text-[11.5px] font-semibold tracking-[0.06em] text-zinc-500 uppercase">
                {group.title}
              </div>
              <div className="space-y-2">
                {group.items.map((item) => {
                  const checked = draft.pages[item.key];
                  return (
                    <label
                      key={item.key}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[13px] transition-colors ${
                        isDark
                          ? 'border-white/[0.08] bg-[#0f0f12] hover:border-white/20'
                          : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300'
                      }`}
                    >
                      <span className={checked ? '' : 'text-zinc-500 line-through'}>
                        {item.label}
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            pages: { ...prev.pages, [item.key]: e.target.checked },
                          }))
                        }
                        className="h-4 w-4 rounded accent-emerald-500"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Payment Methods & Tags */}
      <section className={`space-y-4 rounded-2xl border p-5 ${cardClass}`}>
        <div>
          <h2 className={`text-[16px] font-semibold ${isDark ? 'text-white' : 'text-zinc-950'}`}>
            Payment methods &amp; tags
          </h2>
          <p className="mt-1 text-[13px] text-zinc-500">
            Enable or disable deposit methods and update the recipient tags or wallet addresses
            shown on Add funds.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {(
            [
              { key: 'cashapp', title: 'Cash App', placeholder: '$YourCashtag', label: 'Cashtag' },
              { key: 'chime', title: 'Chime', placeholder: '$YourChimeSign', label: 'Chime Sign' },
              { key: 'paypal', title: 'PayPal', placeholder: 'you@example.com', label: 'PayPal email / handle' },
            ] as const
          ).map((m) => (
            <div
              key={m.key}
              className={`space-y-2.5 rounded-xl border p-3.5 ${
                isDark ? 'border-white/[0.08] bg-[#0f0f12]' : 'border-zinc-200 bg-zinc-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold">{m.title}</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-zinc-500">
                  <input
                    type="checkbox"
                    checked={draft.payments[m.key].enabled}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        payments: {
                          ...prev.payments,
                          [m.key]: { ...prev.payments[m.key], enabled: e.target.checked },
                        },
                      }))
                    }
                    className="h-4 w-4 rounded accent-emerald-500"
                  />
                  <span>{draft.payments[m.key].enabled ? 'Enabled' : 'Disabled'}</span>
                </label>
              </div>
              <label className={`block text-[12px] ${labelClass}`}>
                {m.label}
                <input
                  type="text"
                  maxLength={120}
                  value={draft.payments[m.key].tag}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      payments: {
                        ...prev.payments,
                        [m.key]: { ...prev.payments[m.key], tag: e.target.value },
                      },
                    }))
                  }
                  placeholder={m.placeholder}
                  className={`mt-1 h-9 w-full rounded-lg border px-2.5 font-mono text-[13px] focus:outline-none ${inputClass}`}
                />
              </label>
            </div>
          ))}
        </div>

        <div
          className={`space-y-3 rounded-xl border p-3.5 ${
            isDark ? 'border-white/[0.08] bg-[#0f0f12]' : 'border-zinc-200 bg-zinc-50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-semibold">Crypto deposit addresses</span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-zinc-500">
              <input
                type="checkbox"
                checked={draft.payments.crypto.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    payments: {
                      ...prev.payments,
                      crypto: { ...prev.payments.crypto, enabled: e.target.checked },
                    },
                  }))
                }
                className="h-4 w-4 rounded accent-emerald-500"
              />
              <span>{draft.payments.crypto.enabled ? 'Enabled' : 'Disabled'}</span>
            </label>
          </div>
          {npStatus && (
            <div
              className={`rounded-lg border px-3 py-2 text-[12px] leading-relaxed ${
                npStatus.configured
                  ? isDark
                    ? 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : isDark
                    ? 'border-amber-500/30 bg-amber-950/20 text-amber-200'
                    : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              <strong>NOWPayments ({npStatus.sandbox ? 'Sandbox' : 'Live'}):</strong>{' '}
              API key {npStatus.configured ? 'configured' : 'not set'} · IPN webhook secret{' '}
              {npStatus.ipnConfigured ? 'configured' : 'not set'}. When configured, live deposit
              addresses are generated automatically via environment variables; fallback addresses
              below are retained for reference.
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                { key: 'btcAddress', label: 'Bitcoin (BTC) address' },
                { key: 'ltcAddress', label: 'Litecoin (LTC) address' },
                { key: 'ethAddress', label: 'Ethereum (ETH / ERC-20) address' },
                { key: 'usdtAddress', label: 'Tether (USDT / TRC-20) address' },
              ] as const
            ).map((addr) => (
              <label key={addr.key} className={`block text-[12px] ${labelClass}`}>
                {addr.label}
                <input
                  type="text"
                  maxLength={140}
                  value={draft.payments.crypto[addr.key]}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      payments: {
                        ...prev.payments,
                        crypto: { ...prev.payments.crypto, [addr.key]: e.target.value },
                      },
                    }))
                  }
                  className={`mt-1 h-9 w-full rounded-lg border px-2.5 font-mono text-[12.5px] focus:outline-none ${inputClass}`}
                />
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* Fees & Minimums */}
      <section className={`space-y-4 rounded-2xl border p-5 ${cardClass}`}>
        <div>
          <h2 className={`text-[16px] font-semibold ${isDark ? 'text-white' : 'text-zinc-950'}`}>
            Fees &amp; minimums
          </h2>
          <p className="mt-1 text-[13px] text-zinc-500">
            Deposit limits, processing fees, and referral reward rules enforced by the server.
          </p>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              {
                key: 'minDepositUsd',
                label: 'Minimum deposit ($)',
                step: '0.01',
                min: '0.01',
                max: '100000',
              },
              {
                key: 'maxDepositUsd',
                label: 'Maximum deposit ($)',
                step: '1',
                min: '1',
                max: '1000000',
              },
              {
                key: 'btcMinDepositUsd',
                label: 'BTC minimum ($)',
                step: '0.01',
                min: '0',
                max: '1000000',
              },
              {
                key: 'cryptoFeePercent',
                label: 'Crypto fee (%)',
                step: '0.1',
                min: '0',
                max: '50',
              },
              {
                key: 'manualDepositFeePercent',
                label: 'Manual method fee (%)',
                step: '0.1',
                min: '0',
                max: '50',
              },
              {
                key: 'referralMinDepositUsd',
                label: 'Referral min deposit ($)',
                step: '1',
                min: '0',
                max: '1000000',
              },
              {
                key: 'referralCommissionPercent',
                label: 'Referral commission (%)',
                step: '0.1',
                min: '0',
                max: '50',
              },
            ] as const
          ).map((field) => (
            <label key={field.key} className={`block text-[12.5px] font-medium ${labelClass}`}>
              {field.label}
              <input
                type="number"
                step={field.step}
                min={field.min}
                max={field.max}
                value={draft.feesAndLimits[field.key]}
                onChange={(e) => {
                  const val = e.target.value === '' ? 0 : Number(e.target.value);
                  setDraft((prev) => ({
                    ...prev,
                    feesAndLimits: { ...prev.feesAndLimits, [field.key]: val },
                  }));
                }}
                className={`mt-1 h-10 w-full rounded-xl border px-3 font-mono text-[13.5px] tabular-nums focus:outline-none ${inputClass}`}
              />
            </label>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-[12.5px] text-zinc-500">
          {settings.updatedAt
            ? `Last updated ${new Date(settings.updatedAt).toLocaleString()}`
            : 'Using default site settings'}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!isDirty || saving}
            onClick={() => setDraft(cloneSettings(settings))}
            className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-[13.5px] font-medium disabled:opacity-45 ${
              isDark
                ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            <RotateCcw className="h-4 w-4" />
            <span>Discard</span>
          </button>
          <button
            type="submit"
            disabled={!isDirty || saving}
            className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold disabled:opacity-45 ${
              isDark
                ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                : 'bg-zinc-900 text-white hover:bg-zinc-800'
            }`}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>Save settings</span>
          </button>
        </div>
      </div>
    </form>
  );
}
