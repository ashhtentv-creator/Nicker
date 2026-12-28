import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ImagePlus,
  Loader2,
  Timer,
  X,
} from 'lucide-react';
import {
  createTicket,
  fetchOrders,
  fetchTickets,
  fetchTransactions,
  type TicketAttachmentUpload,
} from '../lib/api';
import { useTheme } from '../lib/theme';
import {
  formatFileSize,
  processTicketImageFiles,
  TICKET_MAX_ATTACHMENTS,
} from '../lib/ticketAttachments';
import type {
  CatalogCategory,
  OrderRecord,
  TicketCategory,
  TicketLimitSummary,
  TransactionRecord,
  UserProfile,
} from '../lib/types';
import { useToast } from './Toast';

interface CreateTicketPageProps {
  user: UserProfile;
  onUserChange: (user: UserProfile) => void;
  onCancel: () => void;
  onTicketCreated: (ticketId: string) => void;
}

type SelectableTicketType =
  | 'Card order'
  | 'Log purchase'
  | 'Bulk card purchase'
  | 'Balance deposit / payment'
  | 'General';

interface TicketTypeOption {
  value: SelectableTicketType;
  label: string;
  orderCategory?: CatalogCategory;
  requiresDeposit?: boolean;
}

const TICKET_TYPE_OPTIONS: TicketTypeOption[] = [
  { value: 'Card order', label: 'Card order', orderCategory: 'singles' },
  { value: 'Log purchase', label: 'Log purchase', orderCategory: 'boxes' },
  { value: 'Bulk card purchase', label: 'Bulk card purchase', orderCategory: 'bulk' },
  { value: 'Balance deposit / payment', label: 'Balance deposit / payment', requiresDeposit: true },
  { value: 'General', label: 'General' },
];

const SUBJECT_MAX = 200;
const MESSAGE_MAX = 2000;

interface PendingAttachment extends TicketAttachmentUpload {
  tempId: string;
}

function formatUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortDate(iso: string): string {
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

export function CreateTicketPage({
  onUserChange,
  onCancel,
  onTicketCreated,
}: CreateTicketPageProps) {
  const { isDark } = useTheme();
  const toast = useToast();

  const [ticketType, setTicketType] = useState<SelectableTicketType>('Card order');
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [selectedDepositId, setSelectedDepositId] = useState<string>('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [previewUrl, setPreviewUrl] = useState<{ url: string; name: string } | null>(null);

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [deposits, setDeposits] = useState<TransactionRecord[]>([]);
  const [limit, setLimit] = useState<TicketLimitSummary>({
    maxPer24h: 5,
    usedLast24h: 0,
    remaining: 5,
    nextSlotAt: null,
  });
  const [loadingContext, setLoadingContext] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [linkMenuOpen, setLinkMenuOpen] = useState(false);

  const typeMenuRef = useRef<HTMLDivElement | null>(null);
  const linkMenuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingContext(true);
    Promise.all([fetchOrders(), fetchTransactions(), fetchTickets()])
      .then(([ordersRes, txRes, ticketsRes]) => {
        if (!active) {
          return;
        }
        setOrders(ordersRes.orders);
        setDeposits(txRes.transactions.filter((tx) => tx.type === 'deposit'));
        if (ticketsRes.limit) {
          setLimit(ticketsRes.limit);
        }
      })
      .catch((err) => {
        if (!active) {
          return;
        }
        toast.error(err instanceof Error ? err.message : 'Unable to load ticket options.');
      })
      .finally(() => {
        if (active) {
          setLoadingContext(false);
        }
      });

    return () => {
      active = false;
    };
  }, [toast]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (typeMenuRef.current && !typeMenuRef.current.contains(target)) {
        setTypeMenuOpen(false);
      }
      if (linkMenuRef.current && !linkMenuRef.current.contains(target)) {
        setLinkMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTypeMenuOpen(false);
        setLinkMenuOpen(false);
        setPreviewUrl(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const activeTypeConfig = useMemo(
    () => TICKET_TYPE_OPTIONS.find((opt) => opt.value === ticketType) ?? TICKET_TYPE_OPTIONS[0],
    [ticketType]
  );

  const matchingOrders = useMemo(() => {
    if (!activeTypeConfig.orderCategory) {
      return [];
    }
    return orders.filter((order) => order.category === activeTypeConfig.orderCategory);
  }, [activeTypeConfig.orderCategory, orders]);

  const selectedOrder = useMemo(
    () => matchingOrders.find((order) => order.id === selectedOrderId) ?? null,
    [matchingOrders, selectedOrderId]
  );

  const selectedDeposit = useMemo(
    () => deposits.find((tx) => tx.id === selectedDepositId) ?? null,
    [deposits, selectedDepositId]
  );

  const requiresOrder = Boolean(activeTypeConfig.orderCategory);
  const requiresDeposit = Boolean(activeTypeConfig.requiresDeposit);
  const limitReached = limit.remaining <= 0;

  const trimmedSubject = subject.trim();
  const trimmedMessage = message.trim();

  const missingLink =
    (requiresOrder && !selectedOrderId) || (requiresDeposit && !selectedDepositId);

  const canSubmit =
    !submitting &&
    !limitReached &&
    trimmedSubject.length > 0 &&
    trimmedMessage.length > 0 &&
    !missingLink;

  const handleSelectType = (nextType: SelectableTicketType) => {
    setTicketType(nextType);
    setSelectedOrderId('');
    setSelectedDepositId('');
    setTypeMenuOpen(false);
    setLinkMenuOpen(false);
  };

  const handleFilesSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const { files } = event.target;
    if (!files || files.length === 0) {
      return;
    }
    const result = await processTicketImageFiles(files, attachments.length);
    if (result.accepted.length > 0) {
      setAttachments((prev) => [...prev, ...result.accepted].slice(0, TICKET_MAX_ATTACHMENTS));
    }
    if (result.errors.length > 0) {
      toast.error(result.errors[0]);
    }
    event.target.value = '';
  };

  const handleRemoveAttachment = (tempId: string) => {
    setAttachments((prev) => prev.filter((item) => item.tempId !== tempId));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        category: ticketType as TicketCategory,
        subject: trimmedSubject,
        message: trimmedMessage,
        relatedOrderId: requiresOrder ? selectedOrderId || null : null,
        relatedDepositId: requiresDeposit ? selectedDepositId || null : null,
        attachments: attachments.map(({ name, mimeType, size, dataUrl }) => ({
          name,
          mimeType,
          size,
          dataUrl,
        })),
      };
      const res = await createTicket(payload);
      setLimit(res.limit);
      onUserChange(res.user);
      toast.success(`Support ticket ${res.ticket.ticketNumber || ''} created.`);
      onTicketCreated(res.ticket.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputBase = isDark
    ? 'border-white/[0.12] bg-[#141416] text-white placeholder-zinc-500 focus:border-white/30'
    : 'border-zinc-300 bg-white text-zinc-950 placeholder-zinc-400 focus:border-zinc-500';

  const dropdownPanel = isDark
    ? 'border-white/[0.12] bg-[#121215] shadow-2xl shadow-black/60'
    : 'border-zinc-200 bg-white shadow-xl shadow-zinc-300/40';

  return (
    <div className="animate-pcc-fade mx-auto w-full max-w-2xl space-y-5 pb-10">
      {/* Page Header */}
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Back to My Tickets"
          className={`mt-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
            isDark
              ? 'border-transparent text-zinc-300 hover:border-white/[0.1] hover:bg-white/[0.05] hover:text-white'
              : 'border-transparent text-zinc-600 hover:border-zinc-200 hover:bg-zinc-200/70 hover:text-zinc-950'
          }`}
        >
          <ArrowLeft className="h-4.5 w-4.5" strokeWidth={2} />
        </button>
        <div className="min-w-0">
          <h1
            className={`font-display text-[26px] font-bold tracking-tight sm:text-[30px] ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            Create Support Ticket
          </h1>
          <p
            className={`mt-1.5 text-[14.5px] leading-relaxed ${
              isDark ? 'text-zinc-400' : 'text-zinc-600'
            }`}
          >
            Open a ticket for an order, log or bulk purchase, a balance deposit, or a general
            question. Staff will respond in the ticket thread.
          </p>
        </div>
      </div>

      {/* Rolling 24-hour Ticket Limit Banner */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 ${
          limitReached
            ? isDark
              ? 'border-red-500/40 bg-red-950/20'
              : 'border-red-300 bg-red-50'
            : isDark
              ? 'border-amber-500/35 bg-[#120e05]'
              : 'border-amber-300 bg-amber-50/90'
        }`}
      >
        <div
          className={`mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl border ${
            limitReached
              ? isDark
                ? 'border-red-500/35 bg-red-950/60 text-red-400'
                : 'border-red-200 bg-red-100 text-red-600'
              : isDark
                ? 'border-amber-500/35 bg-amber-950/45 text-amber-400'
                : 'border-amber-200 bg-amber-100 text-amber-700'
          }`}
          aria-hidden="true"
        >
          <Timer className="h-5 w-5" strokeWidth={1.85} />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2
            className={`text-[15px] font-semibold ${isDark ? 'text-white' : 'text-zinc-950'}`}
          >
            New ticket limit
          </h2>
          <span
            className={`font-mono text-[12px] font-medium tracking-[0.04em] tabular-nums ${
              limitReached
                ? isDark
                  ? 'text-red-400'
                  : 'text-red-700'
                : isDark
                  ? 'text-amber-400'
                  : 'text-amber-700'
            }`}
          >
            {limit.maxPer24h} / 24H
          </span>
          {limit.usedLast24h > 0 && (
            <span
              className={`font-mono text-[12px] tabular-nums ${
                isDark ? 'text-zinc-400' : 'text-zinc-600'
              }`}
            >
              · {limit.remaining} remaining
            </span>
          )}
        </div>

        <p
          className={`mt-1.5 text-[14px] leading-relaxed ${
            isDark ? 'text-zinc-300' : 'text-zinc-700'
          }`}
        >
          You can open up to <strong className="font-semibold">{limit.maxPer24h} new tickets</strong>{' '}
          per rolling 24-hour period. Repeated abuse of this system may result in a ban.
        </p>

        {limitReached && limit.nextSlotAt && (
          <p className={`mt-2 text-[13px] ${isDark ? 'text-red-300' : 'text-red-700'}`}>
            Limit reached. Your next slot opens{' '}
            {new Date(limit.nextSlotAt).toLocaleString('en-US', {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}
            .
          </p>
        )}
      </div>

      {/* Main Ticket Information Form Card */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className={`rounded-2xl border p-5 sm:p-6 ${
          isDark
            ? 'border-white/[0.1] bg-[#141416]/95'
            : 'border-zinc-200 bg-white shadow-xs'
        }`}
      >
        <div>
          <h2
            className={`text-[18px] font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            Ticket Information
          </h2>
          <p
            className={`mt-1.5 text-[13.5px] leading-relaxed ${
              isDark ? 'text-zinc-400' : 'text-zinc-600'
            }`}
          >
            Choose the ticket type, link the relevant purchase or deposit when required, then
            describe the issue. Keep the subject short; put details in the message.
          </p>
        </div>

        <div className="mt-6 space-y-5">
          {/* Ticket Type Dropdown */}
          <div ref={typeMenuRef} className="relative">
            <label
              htmlFor="ticket-type-trigger"
              className={`mb-2 block text-[14px] font-medium ${
                isDark ? 'text-zinc-100' : 'text-zinc-900'
              }`}
            >
              Ticket Type <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>*</span>
            </label>
            <button
              id="ticket-type-trigger"
              type="button"
              aria-haspopup="listbox"
              aria-expanded={typeMenuOpen}
              onClick={() => {
                setTypeMenuOpen((prev) => !prev);
                setLinkMenuOpen(false);
              }}
              className={`flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 text-left text-[14.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25 ${inputBase}`}
            >
              <span className="truncate">{activeTypeConfig.label}</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                  typeMenuOpen ? 'rotate-180' : ''
                } ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}
                aria-hidden="true"
              />
            </button>

            {typeMenuOpen && (
              <div
                role="listbox"
                aria-label="Ticket Type"
                className={`animate-pcc-fade absolute left-0 right-0 z-30 mt-2 overflow-hidden rounded-xl border p-1.5 ${dropdownPanel}`}
              >
                {TICKET_TYPE_OPTIONS.map((option) => {
                  const selected = option.value === ticketType;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => handleSelectType(option.value)}
                      className={`flex w-full cursor-pointer items-center rounded-lg px-3.5 py-2.5 text-left text-[14.5px] transition-colors ${
                        selected
                          ? isDark
                            ? 'bg-white text-zinc-950 font-medium'
                            : 'bg-zinc-900 text-white font-medium'
                          : isDark
                            ? 'text-zinc-100 hover:bg-white/[0.08]'
                            : 'text-zinc-800 hover:bg-zinc-100'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Conditional Select Order / Select Deposit Dropdown */}
          {(requiresOrder || requiresDeposit) && (
            <div ref={linkMenuRef} className="relative">
              <label
                htmlFor="ticket-link-trigger"
                className={`mb-2 block text-[14px] font-medium ${
                  isDark ? 'text-zinc-100' : 'text-zinc-900'
                }`}
              >
                {requiresOrder ? 'Select Order' : 'Select Deposit'}{' '}
                <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>*</span>
              </label>
              <button
                id="ticket-link-trigger"
                type="button"
                aria-haspopup="listbox"
                aria-expanded={linkMenuOpen}
                onClick={() => {
                  setLinkMenuOpen((prev) => !prev);
                  setTypeMenuOpen(false);
                }}
                className={`flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 text-left text-[14.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25 ${inputBase}`}
              >
                <span
                  className={`truncate ${
                    (requiresOrder && selectedOrder) || (requiresDeposit && selectedDeposit)
                      ? isDark
                        ? 'text-white'
                        : 'text-zinc-950'
                      : isDark
                        ? 'text-zinc-400'
                        : 'text-zinc-500'
                  }`}
                >
                  {requiresOrder
                    ? selectedOrder
                      ? `${selectedOrder.itemName} · ${formatUsd(selectedOrder.totalPrice)}`
                      : 'Select an order'
                    : selectedDeposit
                      ? `${selectedDeposit.referenceId || selectedDeposit.id.slice(0, 8)} · ${formatUsd(selectedDeposit.amount)}`
                      : 'Select a deposit'}
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                    linkMenuOpen ? 'rotate-180' : ''
                  } ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}
                  aria-hidden="true"
                />
              </button>

              {linkMenuOpen && (
                <div
                  role="listbox"
                  aria-label={requiresOrder ? 'Select Order' : 'Select Deposit'}
                  className={`animate-pcc-fade absolute left-0 right-0 z-30 mt-2 max-h-64 overflow-y-auto rounded-xl border p-1.5 ${dropdownPanel}`}
                >
                  {loadingContext ? (
                    <div className="flex items-center justify-center gap-2 py-5 text-[13.5px] text-zinc-400">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading...
                    </div>
                  ) : requiresOrder ? (
                    matchingOrders.length === 0 ? (
                      <div
                        className={`py-5 text-center text-[14px] ${
                          isDark ? 'text-zinc-400' : 'text-zinc-500'
                        }`}
                      >
                        No orders found
                      </div>
                    ) : (
                      matchingOrders.map((order) => {
                        const selected = order.id === selectedOrderId;
                        return (
                          <button
                            key={order.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              setSelectedOrderId(order.id);
                              setLinkMenuOpen(false);
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-left transition-colors ${
                              selected
                                ? isDark
                                  ? 'bg-white text-zinc-950'
                                  : 'bg-zinc-900 text-white'
                                : isDark
                                  ? 'text-zinc-100 hover:bg-white/[0.08]'
                                  : 'text-zinc-800 hover:bg-zinc-100'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate text-[14px] font-medium">
                                {order.itemName}
                              </div>
                              <div
                                className={`text-[12px] ${
                                  selected
                                    ? isDark
                                      ? 'text-zinc-700'
                                      : 'text-zinc-300'
                                    : isDark
                                      ? 'text-zinc-400'
                                      : 'text-zinc-500'
                                }`}
                              >
                                Qty {order.quantity} · {formatShortDate(order.createdAt)}
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-[13px] font-medium tabular-nums">
                              {formatUsd(order.totalPrice)}
                            </span>
                          </button>
                        );
                      })
                    )
                  ) : deposits.length === 0 ? (
                    <div
                      className={`py-5 text-center text-[14px] ${
                        isDark ? 'text-zinc-400' : 'text-zinc-500'
                      }`}
                    >
                      No deposits found
                    </div>
                  ) : (
                    deposits.map((tx) => {
                      const selected = tx.id === selectedDepositId;
                      return (
                        <button
                          key={tx.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            setSelectedDepositId(tx.id);
                            setLinkMenuOpen(false);
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-left transition-colors ${
                            selected
                              ? isDark
                                ? 'bg-white text-zinc-950'
                                : 'bg-zinc-900 text-white'
                              : isDark
                                ? 'text-zinc-100 hover:bg-white/[0.08]'
                                : 'text-zinc-800 hover:bg-zinc-100'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[14px] font-medium">
                              {tx.referenceId || tx.id.slice(0, 8)}
                            </div>
                            <div
                              className={`text-[12px] ${
                                selected
                                  ? isDark
                                    ? 'text-zinc-700'
                                    : 'text-zinc-300'
                                  : isDark
                                    ? 'text-zinc-400'
                                    : 'text-zinc-500'
                              }`}
                            >
                              {tx.status} · {formatShortDate(tx.createdAt)}
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[13px] font-medium tabular-nums">
                            {formatUsd(tx.amount)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {!loadingContext &&
                ((requiresOrder && matchingOrders.length === 0) ||
                  (requiresDeposit && deposits.length === 0)) && (
                  <p className={`mt-1.5 text-[12.5px] ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                    No {requiresOrder ? 'matching orders' : 'deposits'} on this account yet. Switch
                    Ticket Type to <span className="font-medium">General</span> to submit without
                    linking a record.
                  </p>
                )}
            </div>
          )}

          {/* Subject */}
          <div>
            <label
              htmlFor="ticket-subject"
              className={`mb-2 block text-[14px] font-medium ${
                isDark ? 'text-zinc-100' : 'text-zinc-900'
              }`}
            >
              Subject <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>*</span>
            </label>
            <input
              id="ticket-subject"
              type="text"
              value={subject}
              maxLength={SUBJECT_MAX}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Issue with my order"
              className={`h-11 w-full rounded-xl border px-3.5 text-[14.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25 ${inputBase}`}
            />
            <div
              className={`mt-1.5 font-mono text-[12px] tabular-nums ${
                isDark ? 'text-zinc-400' : 'text-zinc-500'
              }`}
            >
              {subject.length}/{SUBJECT_MAX} characters
            </div>
          </div>

          {/* Message */}
          <div>
            <label
              htmlFor="ticket-message"
              className={`mb-2 block text-[14px] font-medium ${
                isDark ? 'text-zinc-100' : 'text-zinc-900'
              }`}
            >
              Message <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>*</span>
            </label>
            <textarea
              id="ticket-message"
              rows={4}
              value={message}
              maxLength={MESSAGE_MAX}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe the issue you're experiencing in detail..."
              className={`w-full resize-y rounded-xl border px-3.5 py-3 text-[14.5px] leading-relaxed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/25 ${inputBase}`}
            />
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[12.5px]">
              <span className={isDark ? 'text-zinc-400' : 'text-zinc-500'}>
                Provide as much detail as possible to help us assist you quickly.
              </span>
              <span
                className={`shrink-0 font-mono text-[11.5px] tabular-nums ${
                  isDark ? 'text-zinc-500' : 'text-zinc-400'
                }`}
              >
                {message.length}/{MESSAGE_MAX}
              </span>
            </div>
          </div>

          {/* Screenshots (optional) */}
          <div>
            <div
              className={`text-[14px] font-medium ${isDark ? 'text-zinc-100' : 'text-zinc-900'}`}
            >
              Screenshots (optional)
            </div>
            <p className={`mt-1 text-[12.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>
              Up to {TICKET_MAX_ATTACHMENTS} images · max 900 KiB each · JPEG, PNG, GIF, WebP
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              multiple
              onChange={(e) => void handleFilesSelected(e)}
              className="hidden"
            />

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={attachments.length >= TICKET_MAX_ATTACHMENTS}
                onClick={() => fileInputRef.current?.click()}
                className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-4 text-[13.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  isDark
                    ? 'border-white/[0.14] bg-[#1a1a1d] text-zinc-100 hover:border-white/25 hover:bg-[#222226]'
                    : 'border-zinc-300 bg-zinc-50 text-zinc-900 hover:border-zinc-400 hover:bg-zinc-100'
                }`}
              >
                <ImagePlus className="h-4 w-4 shrink-0" strokeWidth={1.85} />
                <span>Add images</span>
              </button>
              {attachments.length > 0 && (
                <span
                  className={`font-mono text-[12px] tabular-nums ${
                    isDark ? 'text-zinc-400' : 'text-zinc-500'
                  }`}
                >
                  {attachments.length}/{TICKET_MAX_ATTACHMENTS} attached
                </span>
              )}
            </div>

            {attachments.length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {attachments.map((file) => (
                  <div
                    key={file.tempId}
                    className={`group relative overflow-hidden rounded-xl border ${
                      isDark ? 'border-white/[0.1] bg-[#0e0e11]' : 'border-zinc-200 bg-zinc-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewUrl({ url: file.dataUrl, name: file.name })}
                      className="block h-24 w-full cursor-pointer overflow-hidden"
                      aria-label={`Preview ${file.name}`}
                    >
                      <img
                        src={file.dataUrl}
                        alt={file.name}
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveAttachment(file.tempId)}
                      aria-label={`Remove ${file.name}`}
                      className="absolute right-1.5 top-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white transition-colors hover:bg-red-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                    <div className="flex items-center justify-between gap-2 px-2 py-1.5">
                      <span
                        className={`truncate text-[11.5px] ${
                          isDark ? 'text-zinc-300' : 'text-zinc-700'
                        }`}
                      >
                        {file.name}
                      </span>
                      <span className="shrink-0 font-mono text-[10.5px] text-zinc-500 tabular-nums">
                        {formatFileSize(file.size)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Form Actions */}
        <div
          className={`mt-7 flex flex-col gap-2.5 pt-5 border-t sm:flex-row-reverse sm:justify-start ${
            isDark ? 'border-white/[0.08]' : 'border-zinc-200'
          }`}
        >
          <button
            type="submit"
            disabled={!canSubmit}
            className={`inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-[14px] font-semibold transition-colors disabled:cursor-not-allowed sm:w-auto sm:min-w-[160px] ${
              isDark
                ? 'bg-zinc-100 text-zinc-950 hover:bg-white disabled:bg-zinc-600/80 disabled:text-zinc-950/75'
                : 'bg-zinc-900 text-white hover:bg-zinc-800 disabled:bg-zinc-300 disabled:text-zinc-500'
            }`}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{submitting ? 'Creating...' : 'Create Ticket'}</span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            className={`inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-xl border px-5 text-[14px] font-medium transition-colors sm:w-auto ${
              isDark
                ? 'border-white/[0.14] bg-transparent text-zinc-100 hover:bg-white/[0.06]'
                : 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-100'
            }`}
          >
            Cancel
          </button>
        </div>
      </form>

      {/* Lightbox Preview Modal */}
      {previewUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewUrl.name}`}
          onClick={() => setPreviewUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-black p-2"
          >
            <button
              type="button"
              onClick={() => setPreviewUrl(null)}
              aria-label="Close preview"
              className="absolute right-3 top-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={previewUrl.url}
              alt={previewUrl.name}
              className="max-h-[82vh] max-w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
