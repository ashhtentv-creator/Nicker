import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  History,
  Loader2,
  Minus,
  Plus,
  Zap,
} from 'lucide-react';
import QRCode from 'qrcode';
import { addFunds, requestPendingDeposit } from '../lib/api';
import { useTheme } from '../lib/theme';
import type { DashboardSection, UserProfile } from '../lib/types';
import { useToast } from './Toast';

const CASHAPP_CASHTAG = '$PokemonCC';
const CHIME_SIGN = '$PokemonCC';
const PAYPAL_HANDLE = 'payments@pokemoncc.xyz';

type PaymentMethodId = 'cashapp' | 'chime' | 'crypto' | 'paypal';
type ManualMethodId = 'cashapp' | 'chime' | 'paypal';
type CryptoCoinId = 'BTC' | 'LTC' | 'ETH' | 'USDT';

interface ManualMethodConfig {
  label: string;
  recipientLabel: string;
  recipientValue: string;
  recipientCopyLabel: string;
  recipientTextClassDark: string;
  recipientTextClassLight: string;
  senderLabel: string;
  senderPlaceholder: string;
  noteHelper: string;
  senderError: string;
  requiresDollarPrefix: boolean;
}

const MANUAL_METHOD_CONFIG: Record<ManualMethodId, ManualMethodConfig> = {
  cashapp: {
    label: 'Cash App',
    recipientLabel: 'Send Cash App To (Cashtag)',
    recipientValue: CASHAPP_CASHTAG,
    recipientCopyLabel: 'Cashtag',
    recipientTextClassDark: 'text-[#00d632]',
    recipientTextClassLight: 'text-emerald-700',
    senderLabel: 'Your Cashtag',
    senderPlaceholder: '$yourcashtag',
    noteHelper: 'Include this code in the Cash App “For” note so an admin can match your transfer.',
    senderError: 'Enter the Cashtag you sent payment from.',
    requiresDollarPrefix: true,
  },
  chime: {
    label: 'Chime',
    recipientLabel: 'Send Chime To (Chime Sign)',
    recipientValue: CHIME_SIGN,
    recipientCopyLabel: 'Chime Sign',
    recipientTextClassDark: 'text-[#1ec677]',
    recipientTextClassLight: 'text-emerald-700',
    senderLabel: 'Your Chime Sign',
    senderPlaceholder: '$yourchimesign',
    noteHelper: 'Include this code in the Chime payment note so an admin can match your transfer.',
    senderError: 'Enter the Chime Sign you sent payment from.',
    requiresDollarPrefix: true,
  },
  paypal: {
    label: 'PayPal',
    recipientLabel: 'Send PayPal To (Email)',
    recipientValue: PAYPAL_HANDLE,
    recipientCopyLabel: 'PayPal email',
    recipientTextClassDark: 'text-[#4da3ff]',
    recipientTextClassLight: 'text-[#005ea6]',
    senderLabel: 'Your PayPal Email or @username',
    senderPlaceholder: 'you@example.com',
    noteHelper: 'Include this code in the PayPal payment note so an admin can match your transfer.',
    senderError: 'Enter the PayPal email or username you sent payment from.',
    requiresDollarPrefix: false,
  },
};

function isManualMethod(method: PaymentMethodId): method is ManualMethodId {
  return method === 'cashapp' || method === 'chime' || method === 'paypal';
}

interface CryptoCoinSpec {
  id: CryptoCoinId;
  name: string;
  network: string;
  rateUsd: number;
  minUsd: number;
  decimals: number;
  uriScheme: string;
  sampleAddress: string;
  badgeClass: string;
  symbol: string;
}

const CRYPTO_COINS: Record<CryptoCoinId, CryptoCoinSpec> = {
  BTC: {
    id: 'BTC',
    name: 'Bitcoin',
    network: 'btc',
    rateUsd: 47275.3,
    minUsd: 15,
    decimals: 8,
    uriScheme: 'bitcoin',
    sampleAddress: '32HhkhP6vgT5Ymgdihfu4wAftFTiy34vj6',
    badgeClass: 'bg-[#f7931a] text-white',
    symbol: '₿',
  },
  LTC: {
    id: 'LTC',
    name: 'Litecoin',
    network: 'ltc',
    rateUsd: 92.4,
    minUsd: 1,
    decimals: 6,
    uriScheme: 'litecoin',
    sampleAddress: 'ltc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    badgeClass: 'bg-[#345d9d] text-white',
    symbol: 'Ł',
  },
  ETH: {
    id: 'ETH',
    name: 'Ethereum',
    network: 'erc20',
    rateUsd: 2680.5,
    minUsd: 5,
    decimals: 6,
    uriScheme: 'ethereum',
    sampleAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    badgeClass: 'bg-[#627eea] text-white',
    symbol: 'Ξ',
  },
  USDT: {
    id: 'USDT',
    name: 'Tether',
    network: 'trc20',
    rateUsd: 1.0,
    minUsd: 1,
    decimals: 2,
    uriScheme: 'tether',
    sampleAddress: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
    badgeClass: 'bg-[#26a17b] text-white',
    symbol: '₮',
  },
};

interface ActiveInvoice {
  id: string;
  method: PaymentMethodId;
  methodLabel: string;
  amountUsd: number;
  createdAt: number;
  expiresAt: number;
  coin?: CryptoCoinSpec;
  payAmount?: string;
  address?: string;
  qrPayload?: string;
  referenceCode?: string;
  cashtag?: string;
  submittedPending?: boolean;
  completed?: boolean;
}

function generateReferenceCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `PCC-${code}`;
}

const PRESET_AMOUNTS = [15, 25, 50, 100];
const MAX_DEPOSIT = 5000;

function formatUsd(amount: number): string {
  return `US$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatExpiryTimestamp(ms: number): string {
  const date = new Date(ms);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const time = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  return `${year}-${month}-${day}, ${time}`;
}

function generateInvoiceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `inv-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function PaymentIcon({ method }: { method: PaymentMethodId }) {
  if (method === 'cashapp') {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00d632] text-[22px] font-extrabold text-[#052e0d]">
        $
      </div>
    );
  }
  if (method === 'chime') {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1ec677] text-[22px] font-black text-[#052e1c]">
        C
      </div>
    );
  }
  if (method === 'paypal') {
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0070ba] text-[22px] font-black italic text-white">
        P
      </div>
    );
  }
  return (
    <div className="relative flex h-10 w-10 shrink-0 items-center justify-center" aria-hidden="true">
      <span className="flex h-6 w-6 -translate-x-1.5 -translate-y-1.5 items-center justify-center rounded-full bg-[#f7931a] text-[11px] font-bold text-white shadow-sm ring-1 ring-black/20">
        ₿
      </span>
      <span className="absolute right-0.5 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#26a17b] text-[10px] font-bold text-white shadow-sm ring-1 ring-black/20">
        ₮
      </span>
      <span className="absolute bottom-0.5 left-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#eab308] text-[10px] font-bold text-[#1f1600] shadow-sm ring-1 ring-black/20">
        $
      </span>
    </div>
  );
}

interface AddFundsPageProps {
  user: UserProfile;
  onUserChange: (user: UserProfile) => void;
  onNavigateSection: (section: DashboardSection) => void;
  onOpenLegal: (kind: 'privacy' | 'terms') => void;
}

export function AddFundsPage({
  user,
  onUserChange,
  onNavigateSection,
  onOpenLegal,
}: AddFundsPageProps) {
  const { isDark } = useTheme();
  const toast = useToast();

  const [method, setMethod] = useState<PaymentMethodId>('cashapp');
  const [coin, setCoin] = useState<CryptoCoinId>('BTC');
  const [amountText, setAmountText] = useState('15.00');
  const [senderHandle, setSenderHandle] = useState('');
  const [invoice, setInvoice] = useState<ActiveInvoice | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const parsedAmount = Number.parseFloat(amountText);
  const validNumericAmount = Number.isFinite(parsedAmount) ? parsedAmount : 0;

  const minAmount = useMemo(() => {
    if (method === 'crypto') {
      return CRYPTO_COINS[coin].minUsd;
    }
    return 1;
  }, [method, coin]);

  const methodOptions: {
    id: PaymentMethodId;
    label: string;
    subtitle: string;
    hint: string;
  }[] = [
    {
      id: 'cashapp',
      label: 'Cash App',
      subtitle: 'From US$1.00 · Admin approval',
      hint: `Send payment to ${CASHAPP_CASHTAG} and submit your Cashtag. Balance is added once approved by an admin.`,
    },
    {
      id: 'chime',
      label: 'Chime',
      subtitle: 'From US$1.00 · Admin approval',
      hint: `Send payment to ${CHIME_SIGN} and submit your Chime Sign. Balance is added once approved by an admin.`,
    },
    {
      id: 'crypto',
      label: 'Crypto',
      subtitle: 'Any amount · BTC from US$15.00',
      hint: `Generate a ${CRYPTO_COINS[coin].name} (${coin}) deposit invoice and scan the QR code.`,
    },
    {
      id: 'paypal',
      label: 'PayPal',
      subtitle: 'From US$1.00 · Admin approval',
      hint: `Send payment to ${PAYPAL_HANDLE} and submit your PayPal email or username. Balance is added once approved by an admin.`,
    },
  ];

  const selectedMethod = methodOptions.find((m) => m.id === method) ?? methodOptions[0];

  // Keep expiry countdown ticking while an invoice is pending
  useEffect(() => {
    if (!invoice || invoice.completed || invoice.submittedPending) {
      return;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [invoice]);

  // Generate real QR code data URL for crypto invoices
  useEffect(() => {
    let active = true;
    if (!invoice || !invoice.qrPayload) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(invoice.qrPayload, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) {
          setQrDataUrl(url);
        }
      })
      .catch(() => {
        if (active) {
          setQrDataUrl(null);
        }
      });

    return () => {
      active = false;
    };
  }, [invoice]);

  const handleAdjustAmount = (delta: number) => {
    const base = Number.isFinite(parsedAmount) ? parsedAmount : 0;
    const next = Math.min(MAX_DEPOSIT, Math.max(minAmount, Number((base + delta).toFixed(2))));
    setAmountText(next.toFixed(2));
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        toast.success(`${label} copied.`);
        return;
      }
      throw new Error('Clipboard unavailable');
    } catch {
      toast.info(`Select and copy the ${label.toLowerCase()} manually.`);
    }
  };

  const handleCreateInvoice = () => {
    if (!Number.isFinite(parsedAmount) || parsedAmount < minAmount || parsedAmount > MAX_DEPOSIT) {
      toast.error(
        `Enter an amount between ${formatUsd(minAmount)} and ${formatUsd(MAX_DEPOSIT)}.`
      );
      return;
    }

    const amountUsd = Number(parsedAmount.toFixed(2));
    const createdAt = Date.now();
    const expiresAt = createdAt + 10 * 60 * 1000;
    const id = generateInvoiceId();

    if (method === 'crypto') {
      const spec = CRYPTO_COINS[coin];
      // Include slight payer fee (~0.4%) as described in the reference invoice screen
      const grossUsd = amountUsd * 1.004;
      const payAmountNum = grossUsd / spec.rateUsd;
      const payAmount = payAmountNum.toFixed(spec.decimals);
      setInvoice({
        id,
        method,
        methodLabel: `${spec.name} (${spec.id})`,
        amountUsd,
        createdAt,
        expiresAt,
        coin: spec,
        payAmount,
        address: spec.sampleAddress,
        qrPayload: `${spec.uriScheme}:${spec.sampleAddress}?amount=${payAmount}`,
      });
    } else if (isManualMethod(method)) {
      const cfg = MANUAL_METHOD_CONFIG[method];
      setSenderHandle('');
      setInvoice({
        id,
        method,
        methodLabel: cfg.label,
        amountUsd,
        createdAt,
        expiresAt,
        cashtag: cfg.recipientValue,
        referenceCode: generateReferenceCode(),
      });
    }

    setNowMs(createdAt);
    toast.success(
      isManualMethod(method)
        ? `Send ${formatUsd(amountUsd)} to ${MANUAL_METHOD_CONFIG[method].recipientValue} to continue.`
        : 'Deposit invoice created successfully'
    );
  };

  const handleSubmitManualPending = async () => {
    if (!invoice || !isManualMethod(invoice.method) || invoice.submittedPending) {
      return;
    }
    const cfg = MANUAL_METHOD_CONFIG[invoice.method];
    const cleaned = senderHandle.trim();
    const minLen = invoice.method === 'paypal' ? 3 : 2;
    if (cleaned.length < minLen) {
      toast.error(cfg.senderError);
      return;
    }
    const normalizedTag =
      cfg.requiresDollarPrefix && !cleaned.startsWith('$') ? `$${cleaned}` : cleaned;
    setCompleting(true);
    try {
      const res = await requestPendingDeposit({
        amount: invoice.amountUsd,
        method: cfg.label,
        senderTag: normalizedTag,
        referenceId: invoice.referenceCode || invoice.id.slice(0, 8),
      });
      onUserChange(res.user);
      setInvoice((prev) => (prev ? { ...prev, submittedPending: true } : null));
      toast.success(
        `${cfg.label} deposit submitted. Balance will be added once approved by an admin.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to submit deposit request.');
    } finally {
      setCompleting(false);
    }
  };

  const handleCompleteDeposit = async () => {
    if (!invoice || invoice.completed) {
      return;
    }
    setCompleting(true);
    try {
      const res = await addFunds(invoice.amountUsd, invoice.methodLabel);
      onUserChange(res.user);
      setInvoice((prev) => (prev ? { ...prev, completed: true } : null));
      toast.success(`${formatUsd(invoice.amountUsd)} added to your balance.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to complete deposit.');
    } finally {
      setCompleting(false);
    }
  };

  const remainingMs = invoice ? Math.max(0, invoice.expiresAt - nowMs) : 0;
  const remainingMinutes = Math.floor(remainingMs / 60000);
  const remainingSeconds = Math.floor((remainingMs % 60000) / 1000);
  const isExpired = Boolean(
    invoice && !invoice.completed && !invoice.submittedPending && remainingMs === 0
  );

  const cardSurface = isDark
    ? 'rounded-2xl border border-white/[0.08] bg-[#111113]'
    : 'rounded-2xl border border-zinc-200 bg-white';

  const subtlePanel = isDark
    ? 'rounded-xl border border-white/[0.08] bg-[#0b0b0d]'
    : 'rounded-xl border border-zinc-200 bg-zinc-50';

  const inputClass = isDark
    ? 'border-white/[0.1] bg-[#0b0b0d] text-white placeholder-zinc-500 focus:border-white/25'
    : 'border-zinc-200 bg-white text-zinc-950 placeholder-zinc-400 focus:border-zinc-400';

  const ctaLabel = invoice
    ? invoice.completed
      ? 'Deposit completed'
      : invoice.submittedPending
        ? 'Submitted for approval'
        : 'Invoice created'
    : method === 'cashapp'
      ? 'Continue to Cash App'
      : method === 'chime'
        ? 'Continue to Chime'
        : method === 'paypal'
          ? 'Continue to PayPal'
          : `Create ${coin} invoice`;

  return (
    <div className="animate-pcc-fade space-y-6">
      {/* Top Available Balance Summary */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div
            className={`text-[12px] font-medium tracking-[0.06em] uppercase ${
              isDark ? 'text-zinc-400' : 'text-zinc-500'
            }`}
          >
            Available balance
          </div>
          <div
            className={`mt-1.5 font-display text-[32px] font-bold leading-none tracking-tight tabular-nums sm:text-[36px] ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            {formatUsd(user.balance)}
          </div>
          <p className={`mt-2 text-[14px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
            Crypto: any amount (network mins may apply). Bitcoin from US$15.00.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateSection('deposit_history')}
          className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 self-start rounded-xl border px-3.5 text-[13.5px] font-medium transition-colors sm:self-auto ${
            isDark
              ? 'border-white/[0.1] bg-[#111113] text-zinc-200 hover:border-white/25 hover:text-white'
              : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
          }`}
        >
          <History className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span>History</span>
        </button>
      </section>

      {/* Main Content Grid: side-by-side on large screens when an invoice is open */}
      <div
        className={`grid grid-cols-1 gap-6 ${
          invoice ? 'lg:grid-cols-2 lg:items-start' : 'max-w-2xl'
        }`}
      >
        {/* Step 1 & 2: New Deposit Form */}
        <section className={cardSurface}>
          <div
            className={`border-b px-5 py-5 sm:px-6 ${
              isDark ? 'border-white/[0.08]' : 'border-zinc-200'
            }`}
          >
            <h2
              className={`text-[20px] font-bold tracking-tight ${
                isDark ? 'text-white' : 'text-zinc-950'
              }`}
            >
              New deposit
            </h2>
            <p className={`mt-1 text-[13.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
              1. Method, 2. Amount, 3. Confirm payment
            </p>
          </div>

          <div className="space-y-6 p-5 sm:p-6">
            {/* 1. Pay with */}
            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <span
                  className={`text-[14px] font-semibold ${
                    isDark ? 'text-white' : 'text-zinc-950'
                  }`}
                >
                  1. Pay with
                </span>
                <span className={`text-[12.5px] ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>
                  Choose one
                </span>
              </div>

              <div className="space-y-2.5" role="radiogroup" aria-label="Payment method">
                {methodOptions.map((option) => {
                  const selected = method === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={Boolean(invoice)}
                      onClick={() => {
                        setMethod(option.id);
                        if (option.id === 'crypto' && coin === 'BTC' && validNumericAmount < 15) {
                          setAmountText('15.00');
                        }
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition-all ${
                        invoice ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                      } ${
                        selected
                          ? isDark
                            ? 'border-white/60 bg-[#18181b] shadow-[0_0_0_1px_rgba(255,255,255,0.18)]'
                            : 'border-zinc-900 bg-zinc-50 shadow-[0_0_0_1px_rgba(24,24,27,0.15)]'
                          : isDark
                            ? 'border-white/[0.08] bg-[#141416] hover:border-white/[0.18]'
                            : 'border-zinc-200 bg-white hover:border-zinc-300'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <PaymentIcon method={option.id} />
                        <div className="min-w-0">
                          <div
                            className={`truncate text-[15px] font-semibold ${
                              isDark ? 'text-white' : 'text-zinc-950'
                            }`}
                          >
                            {option.label}
                          </div>
                          <div
                            className={`mt-0.5 truncate text-[13px] ${
                              isDark ? 'text-zinc-400' : 'text-zinc-500'
                            }`}
                          >
                            {option.subtitle}
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0">
                        {selected ? (
                          <CheckCircle2
                            className={`h-5 w-5 ${isDark ? 'text-white' : 'text-zinc-950'}`}
                            strokeWidth={2}
                          />
                        ) : (
                          <span
                            className={`block h-5 w-5 rounded-full border ${
                              isDark ? 'border-zinc-700' : 'border-zinc-300'
                            }`}
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Crypto Coin Picker */}
              {method === 'crypto' && (
                <div className="mt-4">
                  <div
                    className={`mb-2 text-[12.5px] font-medium ${
                      isDark ? 'text-zinc-400' : 'text-zinc-500'
                    }`}
                  >
                    Select coin &amp; network
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(Object.keys(CRYPTO_COINS) as CryptoCoinId[]).map((coinId) => {
                      const spec = CRYPTO_COINS[coinId];
                      const activeCoin = coin === coinId;
                      return (
                        <button
                          key={coinId}
                          type="button"
                          disabled={Boolean(invoice)}
                          onClick={() => {
                            setCoin(coinId);
                            if (validNumericAmount < spec.minUsd) {
                              setAmountText(spec.minUsd.toFixed(2));
                            }
                          }}
                          className={`flex h-11 items-center justify-center gap-2 rounded-xl border px-3 text-[13px] font-semibold transition-colors ${
                            invoice ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                          } ${
                            activeCoin
                              ? isDark
                                ? 'border-white/50 bg-[#1e1e22] text-white'
                                : 'border-zinc-900 bg-zinc-900 text-white'
                              : isDark
                                ? 'border-white/[0.08] bg-[#141416] text-zinc-300 hover:border-white/20'
                                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300'
                          }`}
                        >
                          <span
                            className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${spec.badgeClass}`}
                            aria-hidden="true"
                          >
                            {spec.symbol}
                          </span>
                          <span>{spec.id}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className={`mt-4 text-[13.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                {selectedMethod.hint}
              </p>
            </div>

            {/* 2. Amount (USD) */}
            <div>
              <label
                htmlFor="deposit-amount"
                className={`mb-3 block text-[14px] font-semibold ${
                  isDark ? 'text-white' : 'text-zinc-950'
                }`}
              >
                Amount (USD)
              </label>

              <div className="mb-3 flex flex-wrap gap-2">
                {PRESET_AMOUNTS.map((preset) => {
                  const activePreset = Math.abs(validNumericAmount - preset) < 0.005;
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={Boolean(invoice)}
                      onClick={() => setAmountText(preset.toFixed(2))}
                      className={`h-10 rounded-xl border px-3.5 font-mono text-[13px] font-medium tabular-nums transition-colors ${
                        invoice ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                      } ${
                        activePreset
                          ? isDark
                            ? 'border-red-500/80 bg-red-600/15 text-white'
                            : 'border-red-500 bg-red-50 text-red-700'
                          : isDark
                            ? 'border-white/[0.1] bg-[#141416] text-zinc-200 hover:border-white/25'
                            : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                      }`}
                    >
                      {formatUsd(preset)}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(invoice)}
                  onClick={() => handleAdjustAmount(-5)}
                  aria-label="Decrease amount by $5"
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                    invoice ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                  } ${
                    isDark
                      ? 'border-white/[0.1] bg-[#141416] text-zinc-200 hover:border-white/25 hover:text-white'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
                  }`}
                >
                  <Minus className="h-4 w-4" strokeWidth={2} />
                </button>

                <div className="relative min-w-0 flex-1">
                  <span
                    className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-[15px] ${
                      isDark ? 'text-zinc-500' : 'text-zinc-400'
                    }`}
                  >
                    $
                  </span>
                  <input
                    id="deposit-amount"
                    type="number"
                    inputMode="decimal"
                    min={minAmount}
                    max={MAX_DEPOSIT}
                    step="0.01"
                    disabled={Boolean(invoice)}
                    value={amountText}
                    onChange={(e) => setAmountText(e.target.value)}
                    className={`h-12 w-full rounded-xl border pl-8 pr-3.5 font-mono text-[16px] font-medium tabular-nums transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-70 ${inputClass}`}
                  />
                </div>

                <button
                  type="button"
                  disabled={Boolean(invoice)}
                  onClick={() => handleAdjustAmount(5)}
                  aria-label="Increase amount by $5"
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                    invoice ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                  } ${
                    isDark
                      ? 'border-white/[0.1] bg-[#141416] text-zinc-200 hover:border-white/25 hover:text-white'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
                  }`}
                >
                  <Plus className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>

              <p className={`mt-2.5 text-[12.5px] ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                Minimum {formatUsd(minAmount)} for{' '}
                {method === 'crypto' ? coin : selectedMethod.label} · max {formatUsd(MAX_DEPOSIT)}
              </p>
            </div>

            {/* Primary Action Button */}
            <button
              type="button"
              disabled={Boolean(invoice)}
              onClick={handleCreateInvoice}
              className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                invoice
                  ? isDark
                    ? 'cursor-not-allowed bg-zinc-700/70 text-zinc-300'
                    : 'cursor-not-allowed bg-zinc-200 text-zinc-500'
                  : 'cursor-pointer bg-red-600 text-white hover:bg-red-500 active:scale-[0.99]'
              }`}
            >
              <span>{ctaLabel}</span>
              {!invoice && <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />}
            </button>
          </div>
        </section>

        {/* Step 3: Active Invoice / Send Payment Card */}
        {invoice && (
          <section className={`${cardSurface} animate-pcc-fade p-5 sm:p-6`}>
            {/* Invoice Header */}
            <div className="flex items-start gap-3.5">
              {invoice.coin ? (
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[24px] font-bold ${invoice.coin.badgeClass}`}
                  aria-hidden="true"
                >
                  {invoice.coin.symbol}
                </div>
              ) : (
                <PaymentIcon method={invoice.method} />
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {invoice.completed ? (
                      <CheckCircle2
                        className="h-5 w-5 text-emerald-500"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : (
                      <Zap
                        className={`h-4.5 w-4.5 ${isDark ? 'text-white' : 'text-zinc-950'}`}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    )}
                    <h3
                      className={`text-[19px] font-bold tracking-tight ${
                        isDark ? 'text-white' : 'text-zinc-950'
                      }`}
                    >
                      {invoice.completed
                        ? 'Payment received'
                        : invoice.submittedPending
                          ? 'Awaiting admin approval'
                          : 'Send payment'}
                    </h3>
                  </div>

                  <span
                    className={`font-mono text-[11px] font-semibold tracking-[0.06em] uppercase ${
                      invoice.completed
                        ? isDark
                          ? 'text-emerald-400'
                          : 'text-emerald-600'
                        : invoice.submittedPending
                          ? isDark
                            ? 'text-amber-400'
                            : 'text-amber-600'
                          : isExpired
                            ? isDark
                              ? 'text-red-400'
                              : 'text-red-600'
                            : isDark
                              ? 'text-zinc-300'
                              : 'text-zinc-600'
                    }`}
                  >
                    {invoice.completed
                      ? 'PAID'
                      : invoice.submittedPending
                        ? 'PENDING REVIEW'
                        : isExpired
                          ? 'EXPIRED'
                          : 'PENDING'}
                  </span>
                </div>

                <p className={`mt-1 text-[13.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                  {invoice.completed
                    ? `${formatUsd(invoice.amountUsd)} has been credited to your account balance.`
                    : invoice.submittedPending
                      ? `Your ${formatUsd(invoice.amountUsd)} ${invoice.methodLabel} deposit is queued for manual review. An admin will add it to your balance once approved.`
                      : isManualMethod(invoice.method)
                        ? `Send ${formatUsd(invoice.amountUsd)} to ${invoice.cashtag} with the note below, then submit for admin approval.`
                        : invoice.coin
                          ? `Send the exact amount before the invoice expires (${remainingMinutes}:${String(remainingSeconds).padStart(2, '0')})`
                          : `Complete your ${invoice.methodLabel} deposit before it expires (${remainingMinutes}:${String(remainingSeconds).padStart(2, '0')})`}
                </p>
              </div>
            </div>

            {/* + New deposit reset button */}
            <button
              type="button"
              onClick={() => setInvoice(null)}
              className={`mt-5 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border text-[14px] font-medium transition-colors ${
                isDark
                  ? 'border-white/[0.1] bg-[#0b0b0d] text-zinc-200 hover:border-white/25 hover:text-white'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
              }`}
            >
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              <span>New deposit</span>
            </button>

            {/* Invoice Summary Key-Value Rows */}
            <div className={`${subtlePanel} mt-5 space-y-3 p-4 text-[13.5px]`}>
              {invoice.coin && (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>Network:</span>
                    <span className={`font-medium ${isDark ? 'text-white' : 'text-zinc-950'}`}>
                      {invoice.coin.network}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>Coin:</span>
                    <span
                      className={`flex items-center gap-1.5 font-medium ${
                        isDark ? 'text-white' : 'text-zinc-950'
                      }`}
                    >
                      <span
                        className={`flex h-4.5 w-4.5 items-center justify-center rounded-full text-[10px] font-bold ${invoice.coin.badgeClass}`}
                        aria-hidden="true"
                      >
                        {invoice.coin.symbol}
                      </span>
                      {invoice.coin.id}
                    </span>
                  </div>
                </>
              )}

              {!invoice.coin && (
                <div className="flex items-center justify-between gap-3">
                  <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>Method:</span>
                  <span className={`font-medium ${isDark ? 'text-white' : 'text-zinc-950'}`}>
                    {invoice.methodLabel}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>Amount (USD):</span>
                <span
                  className={`font-mono font-medium tabular-nums ${
                    isDark ? 'text-white' : 'text-zinc-950'
                  }`}
                >
                  {formatUsd(invoice.amountUsd)}
                </span>
              </div>

              {invoice.coin && invoice.payAmount && (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>Send exactly:</span>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-mono font-medium tabular-nums ${
                          isDark ? 'text-white' : 'text-zinc-950'
                        }`}
                      >
                        {invoice.payAmount} {invoice.coin.id}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(invoice.payAmount!, 'Pay amount')}
                        aria-label="Copy exact pay amount"
                        className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors ${
                          isDark
                            ? 'text-zinc-400 hover:bg-white/10 hover:text-white'
                            : 'text-zinc-500 hover:bg-zinc-200 hover:text-zinc-950'
                        }`}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>Rate:</span>
                    <span
                      className={`font-mono tabular-nums ${
                        isDark ? 'text-zinc-200' : 'text-zinc-800'
                      }`}
                    >
                      {formatUsd(invoice.coin.rateUsd)} / {invoice.coin.id}
                    </span>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between gap-3">
                <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>Deposit ID:</span>
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className={`truncate font-mono text-[12.5px] ${
                      isDark ? 'text-zinc-200' : 'text-zinc-800'
                    }`}
                  >
                    {invoice.id.slice(0, 18)}...
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(invoice.id, 'Deposit ID')}
                    aria-label="Copy deposit ID"
                    className={`flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors ${
                      isDark
                        ? 'text-zinc-400 hover:bg-white/10 hover:text-white'
                        : 'text-zinc-500 hover:bg-zinc-200 hover:text-zinc-950'
                    }`}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>Expires:</span>
                <span
                  className={`font-mono text-[12.5px] tabular-nums ${
                    isDark ? 'text-zinc-200' : 'text-zinc-800'
                  }`}
                >
                  {formatExpiryTimestamp(invoice.expiresAt)}
                </span>
              </div>
            </div>

            {/* Crypto Address, Pay Amount, QR Code & Warning */}
            {invoice.coin && invoice.address && invoice.payAmount && (
              <div className="mt-5 space-y-5">
                <div>
                  <div
                    className={`mb-2 text-[13.5px] font-medium ${
                      isDark ? 'text-zinc-200' : 'text-zinc-800'
                    }`}
                  >
                    Deposit Address
                  </div>
                  <div className="flex items-stretch gap-2">
                    <div
                      className={`${subtlePanel} min-w-0 flex-1 break-all px-3.5 py-2.5 font-mono text-[13.5px] ${
                        isDark ? 'text-zinc-100' : 'text-zinc-900'
                      }`}
                    >
                      {invoice.address}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(invoice.address!, 'Deposit address')}
                      aria-label="Copy deposit address"
                      className={`flex w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
                        isDark
                          ? 'border-white/[0.1] bg-[#0b0b0d] text-zinc-300 hover:border-white/25 hover:text-white'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:text-zinc-950'
                      }`}
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      toast.info('Block explorer preview is disabled in sandbox mode.')
                    }
                    className={`mt-2 cursor-pointer text-[13px] underline-offset-4 transition-colors hover:underline ${
                      isDark ? 'text-zinc-300 hover:text-white' : 'text-zinc-600 hover:text-zinc-950'
                    }`}
                  >
                    Open in explorer
                  </button>
                </div>

                <div>
                  <div
                    className={`mb-2 text-[13.5px] font-medium ${
                      isDark ? 'text-zinc-200' : 'text-zinc-800'
                    }`}
                  >
                    Pay Amount
                  </div>
                  <div className="flex items-stretch gap-2">
                    <div
                      className={`${subtlePanel} min-w-0 flex-1 px-3.5 py-2.5 font-mono text-[13.5px] tabular-nums ${
                        isDark ? 'text-zinc-100' : 'text-zinc-900'
                      }`}
                    >
                      {invoice.payAmount} {invoice.coin.id}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          `${invoice.payAmount} ${invoice.coin!.id}`,
                          'Pay amount'
                        )
                      }
                      aria-label="Copy pay amount"
                      className={`flex w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
                        isDark
                          ? 'border-white/[0.1] bg-[#0b0b0d] text-zinc-300 hover:border-white/25 hover:text-white'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:text-zinc-950'
                      }`}
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                  <p
                    className={`mt-2.5 text-[12.5px] leading-relaxed ${
                      isDark ? 'text-zinc-400' : 'text-zinc-500'
                    }`}
                  >
                    Your wallet may quote a value slightly above {formatUsd(invoice.amountUsd)}.
                    That extra (~0.4%) is the payment provider&apos;s payer fee and is already
                    included in the amount above - send exactly this amount to fully credit your
                    account.
                  </p>
                </div>

                <div>
                  <div
                    className={`mb-2 text-[13.5px] font-medium ${
                      isDark ? 'text-zinc-200' : 'text-zinc-800'
                    }`}
                  >
                    QR Code
                  </div>
                  <div
                    className={`flex items-center justify-center rounded-2xl border p-5 ${
                      isDark
                        ? 'border-white/[0.08] bg-[#1b1b1e]'
                        : 'border-zinc-200 bg-zinc-50'
                    }`}
                  >
                    {qrDataUrl ? (
                      <div className="rounded-xl bg-white p-2.5 shadow-sm">
                        <img
                          src={qrDataUrl}
                          alt={`${invoice.coin.id} payment QR code`}
                          className="h-[196px] w-[196px] block"
                        />
                      </div>
                    ) : (
                      <div className="flex h-[216px] w-[216px] items-center justify-center">
                        <Loader2 className="h-6 w-6 animate-spin text-zinc-500" />
                      </div>
                    )}
                  </div>
                </div>

                <div
                  className={`rounded-xl border p-4 text-[13px] leading-relaxed ${
                    isDark
                      ? 'border-amber-700/60 bg-amber-950/30 text-amber-200'
                      : 'border-amber-300 bg-amber-50 text-amber-900'
                  }`}
                >
                  <strong className="font-semibold">Important:</strong> Only send{' '}
                  {invoice.coin.id} to this address on the {invoice.coin.network} network. Sending
                  other cryptocurrencies or using the wrong network may result in permanent loss.
                </div>
              </div>
            )}

            {/* Manual Approval Flow: Cash App, Chime, PayPal */}
            {isManualMethod(invoice.method) && invoice.cashtag && (() => {
              const cfg = MANUAL_METHOD_CONFIG[invoice.method];
              return (
                <div className="mt-5 space-y-4">
                  <div>
                    <div
                      className={`mb-2 text-[13.5px] font-medium ${
                        isDark ? 'text-zinc-200' : 'text-zinc-800'
                      }`}
                    >
                      {cfg.recipientLabel}
                    </div>
                    <div className="flex items-stretch gap-2">
                      <div
                        className={`${subtlePanel} flex min-w-0 flex-1 items-center break-all px-3.5 py-2.5 font-mono text-[15px] font-semibold ${
                          isDark ? cfg.recipientTextClassDark : cfg.recipientTextClassLight
                        }`}
                      >
                        {invoice.cashtag}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy(invoice.cashtag!, cfg.recipientCopyLabel)}
                        aria-label={`Copy ${cfg.recipientCopyLabel}`}
                        className={`flex w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
                          isDark
                            ? 'border-white/[0.1] bg-[#0b0b0d] text-zinc-300 hover:border-white/25 hover:text-white'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:text-zinc-950'
                        }`}
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {invoice.referenceCode && (
                    <div>
                      <div
                        className={`mb-2 text-[13.5px] font-medium ${
                          isDark ? 'text-zinc-200' : 'text-zinc-800'
                        }`}
                      >
                        Payment Note (Required)
                      </div>
                      <div className="flex items-stretch gap-2">
                        <div
                          className={`${subtlePanel} flex min-w-0 flex-1 items-center px-3.5 py-2.5 font-mono text-[14px] font-medium ${
                            isDark ? 'text-zinc-100' : 'text-zinc-900'
                          }`}
                        >
                          {invoice.referenceCode}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopy(invoice.referenceCode!, 'Payment note')}
                          aria-label="Copy payment note"
                          className={`flex w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
                            isDark
                              ? 'border-white/[0.1] bg-[#0b0b0d] text-zinc-300 hover:border-white/25 hover:text-white'
                              : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:text-zinc-950'
                          }`}
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                      </div>
                      <p
                        className={`mt-1.5 text-[12.5px] ${
                          isDark ? 'text-zinc-400' : 'text-zinc-500'
                        }`}
                      >
                        {cfg.noteHelper}
                      </p>
                    </div>
                  )}

                  {!invoice.submittedPending && (
                    <div>
                      <label
                        htmlFor="sender-handle"
                        className={`mb-2 block text-[13.5px] font-medium ${
                          isDark ? 'text-zinc-200' : 'text-zinc-800'
                        }`}
                      >
                        {cfg.senderLabel} <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="sender-handle"
                        type="text"
                        value={senderHandle}
                        onChange={(e) => setSenderHandle(e.target.value)}
                        placeholder={cfg.senderPlaceholder}
                        className={`h-11 w-full rounded-xl border px-3.5 font-mono text-[14px] transition-colors focus:outline-none ${inputClass}`}
                      />
                    </div>
                  )}

                  <div
                    className={`rounded-xl border p-4 text-[13px] leading-relaxed ${
                      isDark
                        ? 'border-amber-700/60 bg-amber-950/30 text-amber-200'
                        : 'border-amber-300 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <strong className="font-semibold">Admin approval required:</strong> {cfg.label}{' '}
                    deposits are not credited automatically. Your balance will be added once an admin
                    verifies and approves your payment.
                  </div>
                </div>
              );
            })()}

            {/* Complete / Submit / View History Action */}
            <div className="mt-5">
              {invoice.completed || invoice.submittedPending ? (
                <button
                  type="button"
                  onClick={() => onNavigateSection('deposit_history')}
                  className={`flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl text-[14px] font-semibold transition-colors ${
                    isDark
                      ? 'bg-white text-black hover:bg-zinc-200'
                      : 'bg-zinc-900 text-white hover:bg-zinc-700'
                  }`}
                >
                  <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                  <span>View deposit history</span>
                </button>
              ) : isManualMethod(invoice.method) ? (
                <button
                  type="button"
                  disabled={completing || isExpired}
                  onClick={() => void handleSubmitManualPending()}
                  className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14.5px] font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                    completing || isExpired
                      ? isDark
                        ? 'cursor-not-allowed bg-zinc-700/70 text-zinc-300'
                        : 'cursor-not-allowed bg-zinc-200 text-zinc-500'
                      : 'cursor-pointer bg-red-600 text-white hover:bg-red-500 active:scale-[0.99]'
                  }`}
                >
                  {completing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>
                    {isExpired
                      ? 'Invoice expired'
                      : completing
                        ? 'Submitting request...'
                        : "I've sent payment · Submit for approval"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={completing || isExpired}
                  onClick={() => void handleCompleteDeposit()}
                  className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl text-[14.5px] font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
                    completing || isExpired
                      ? isDark
                        ? 'cursor-not-allowed bg-zinc-700/70 text-zinc-300'
                        : 'cursor-not-allowed bg-zinc-200 text-zinc-500'
                      : 'cursor-pointer bg-red-600 text-white hover:bg-red-500 active:scale-[0.99]'
                  }`}
                >
                  {completing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>
                    {isExpired
                      ? 'Invoice expired'
                      : completing
                        ? 'Confirming deposit...'
                        : `Complete deposit (${formatUsd(invoice.amountUsd)})`}
                  </span>
                </button>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Footer */}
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
