import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CircleDot,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import {
  fetchTickets,
  replyToTicket,
  updateTicketStatus,
  type TicketAttachmentUpload,
} from '../lib/api';
import { useTheme } from '../lib/theme';
import {
  formatFileSize,
  isSafeTicketImageUrl,
  processTicketImageFiles,
  TICKET_MAX_ATTACHMENTS,
} from '../lib/ticketAttachments';
import type {
  TicketAttachment,
  TicketLimitSummary,
  TicketRecord,
  TicketStatus,
  UserProfile,
} from '../lib/types';
import { useToast } from './Toast';

interface MyTicketsPageProps {
  user: UserProfile;
  initialTicketId?: string | null;
  onClearInitialTicket?: () => void;
  onUserChange: (user: UserProfile) => void;
  onCreateTicket: () => void;
}

type StatusFilter = 'All' | TicketStatus;

const STATUS_FILTERS: StatusFilter[] = ['All', 'Open', 'Resolved', 'Closed'];
const REPLY_MAX = 2000;

interface PendingAttachment extends TicketAttachmentUpload {
  tempId: string;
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

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function StatusLabel({ status, isDark }: { status: TicketStatus; isDark: boolean }) {
  if (status === 'Open') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium ${
          isDark ? 'text-amber-400' : 'text-amber-700'
        }`}
      >
        <CircleDot className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        Open
      </span>
    );
  }
  if (status === 'Resolved') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium ${
          isDark ? 'text-emerald-400' : 'text-emerald-700'
        }`}
      >
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
        Resolved
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium ${
        isDark ? 'text-zinc-400' : 'text-zinc-600'
      }`}
    >
      <XCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
      Closed
    </span>
  );
}

function AttachmentGallery({
  attachments,
  isDark,
  onPreview,
}: {
  attachments: TicketAttachment[];
  isDark: boolean;
  onPreview: (img: { url: string; name: string }) => void;
}) {
  const safeImages = attachments.filter((att) => isSafeTicketImageUrl(att.dataUrl));
  if (safeImages.length === 0) {
    return null;
  }
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {safeImages.map((img) => (
        <button
          key={img.id}
          type="button"
          onClick={() => onPreview({ url: img.dataUrl, name: img.name })}
          className={`group overflow-hidden rounded-xl border text-left transition-colors ${
            isDark
              ? 'border-white/[0.1] bg-[#0c0c0f] hover:border-white/25'
              : 'border-zinc-200 bg-zinc-50 hover:border-zinc-400'
          }`}
        >
          <img
            src={img.dataUrl}
            alt={img.name}
            referrerPolicy="no-referrer"
            className="h-24 w-full object-cover"
          />
          <div className="flex items-center justify-between gap-2 px-2 py-1">
            <span
              className={`truncate text-[11px] ${
                isDark ? 'text-zinc-400 group-hover:text-zinc-200' : 'text-zinc-600'
              }`}
            >
              {img.name}
            </span>
            <span className="shrink-0 font-mono text-[10px] text-zinc-500 tabular-nums">
              {formatFileSize(img.size)}
            </span>
          </div>
        </button>
      ))}
    </div>
  );
}

export function MyTicketsPage({
  user,
  initialTicketId,
  onClearInitialTicket,
  onUserChange,
  onCreateTicket,
}: MyTicketsPageProps) {
  const { isDark } = useTheme();
  const toast = useToast();

  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [limit, setLimit] = useState<TicketLimitSummary>({
    maxPer24h: 5,
    usedLast24h: 0,
    remaining: 5,
    nextSlotAt: null,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialTicketId ?? null);

  const [replyText, setReplyText] = useState('');
  const [replyAttachments, setReplyAttachments] = useState<PendingAttachment[]>([]);
  const [sendingReply, setSendingReply] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [previewImg, setPreviewImg] = useState<{ url: string; name: string } | null>(null);

  const replyFileInputRef = useRef<HTMLInputElement | null>(null);

  const loadTickets = useCallback(
    async (isManual = false) => {
      if (isManual) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await fetchTickets();
        setTickets(res.tickets);
        if (res.limit) {
          setLimit(res.limit);
        }
        if (isManual) {
          toast.success('Tickets updated.');
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Unable to load tickets.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    void loadTickets(false);
  }, [loadTickets]);

  useEffect(() => {
    if (initialTicketId) {
      setSelectedTicketId(initialTicketId);
      onClearInitialTicket?.();
    }
  }, [initialTicketId, onClearInitialTicket]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPreviewImg(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  const counts = useMemo(() => {
    let open = 0;
    let resolved = 0;
    let closed = 0;
    for (const t of tickets) {
      if (t.status === 'Open') open += 1;
      else if (t.status === 'Resolved') resolved += 1;
      else if (t.status === 'Closed') closed += 1;
    }
    return { total: tickets.length, open, resolved, closed };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((ticket) => {
      if (statusFilter !== 'All' && ticket.status !== statusFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        ticket.subject.toLowerCase().includes(q) ||
        ticket.message.toLowerCase().includes(q) ||
        ticket.category.toLowerCase().includes(q) ||
        (ticket.ticketNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [tickets, searchQuery, statusFilter]);

  const activeTicket = useMemo(() => {
    if (!selectedTicketId) {
      return null;
    }
    return tickets.find((t) => t.id === selectedTicketId) ?? null;
  }, [tickets, selectedTicketId]);

  const handleReplyFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const { files } = event.target;
    if (!files || files.length === 0) {
      return;
    }
    const result = await processTicketImageFiles(files, replyAttachments.length);
    if (result.accepted.length > 0) {
      setReplyAttachments((prev) =>
        [...prev, ...result.accepted].slice(0, TICKET_MAX_ATTACHMENTS)
      );
    }
    if (result.errors.length > 0) {
      toast.error(result.errors[0]);
    }
    event.target.value = '';
  };

  const handleSendReply = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeTicket || sendingReply) {
      return;
    }
    const trimmed = replyText.trim();
    if (!trimmed && replyAttachments.length === 0) {
      return;
    }
    setSendingReply(true);
    try {
      const res = await replyToTicket(activeTicket.id, {
        message: trimmed,
        attachments: replyAttachments.map(({ name, mimeType, size, dataUrl }) => ({
          name,
          mimeType,
          size,
          dataUrl,
        })),
      });
      setTickets((prev) =>
        prev.map((t) => (t.id === res.ticket.id ? res.ticket : t))
      );
      onUserChange(res.user);
      setReplyText('');
      setReplyAttachments([]);
      toast.success('Reply sent.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleToggleStatus = async (nextStatus: TicketStatus) => {
    if (!activeTicket || updatingStatus) {
      return;
    }
    setUpdatingStatus(true);
    try {
      const res = await updateTicketStatus(activeTicket.id, nextStatus);
      setTickets((prev) =>
        prev.map((t) => (t.id === res.ticket.id ? res.ticket : t))
      );
      onUserChange(res.user);
      toast.success(nextStatus === 'Closed' ? 'Ticket closed.' : 'Ticket reopened.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update ticket status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const surfaceCard = isDark
    ? 'border-white/[0.1] bg-[#141416]/95'
    : 'border-zinc-200 bg-white shadow-xs';

  const inputBase = isDark
    ? 'border-white/[0.12] bg-[#0f0f12] text-white placeholder-zinc-500 focus:border-white/25'
    : 'border-zinc-300 bg-white text-zinc-950 placeholder-zinc-400 focus:border-zinc-500';

  const hasOpenThread = Boolean(activeTicket);

  return (
    <div className="animate-pcc-fade space-y-5 pb-10">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1
            className={`font-display text-[26px] font-bold tracking-tight sm:text-[30px] ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            My Tickets
          </h1>
          <p className={`mt-1 text-[14.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
            View your support requests, track replies, and follow up with staff.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => void loadTickets(true)}
            className={`inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-[13.5px] font-medium transition-colors disabled:opacity-50 ${
              isDark
                ? 'border-white/[0.12] bg-[#141416] text-zinc-200 hover:border-white/25 hover:text-white'
                : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-950'
            }`}
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={onCreateTicket}
            className={`inline-flex h-10 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl px-4 text-[13.5px] font-semibold transition-colors ${
              isDark
                ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                : 'bg-zinc-900 text-white hover:bg-zinc-800'
            }`}
          >
            <MessageSquarePlus className="h-4 w-4 shrink-0" />
            <span>Create Ticket</span>
          </button>
        </div>
      </div>

      {/* Compact Unboxed Summary Line */}
      <div
        className={`flex flex-wrap items-center gap-x-5 gap-y-2 border-y py-3 text-[13px] ${
          isDark ? 'border-white/[0.08] text-zinc-400' : 'border-zinc-200 text-zinc-600'
        }`}
      >
        <span>
          Total{' '}
          <strong
            className={`ml-1 font-mono font-semibold tabular-nums ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            {counts.total}
          </strong>
        </span>
        <span aria-hidden="true" className={isDark ? 'text-zinc-700' : 'text-zinc-300'}>
          ·
        </span>
        <span>
          Open{' '}
          <strong
            className={`ml-1 font-mono font-semibold tabular-nums ${
              isDark ? 'text-amber-400' : 'text-amber-700'
            }`}
          >
            {counts.open}
          </strong>
        </span>
        <span aria-hidden="true" className={isDark ? 'text-zinc-700' : 'text-zinc-300'}>
          ·
        </span>
        <span>
          Resolved{' '}
          <strong
            className={`ml-1 font-mono font-semibold tabular-nums ${
              isDark ? 'text-emerald-400' : 'text-emerald-700'
            }`}
          >
            {counts.resolved}
          </strong>
        </span>
        <span aria-hidden="true" className={isDark ? 'text-zinc-700' : 'text-zinc-300'}>
          ·
        </span>
        <span>
          Closed{' '}
          <strong
            className={`ml-1 font-mono font-semibold tabular-nums ${
              isDark ? 'text-zinc-300' : 'text-zinc-800'
            }`}
          >
            {counts.closed}
          </strong>
        </span>
        <span aria-hidden="true" className={isDark ? 'text-zinc-700' : 'text-zinc-300'}>
          ·
        </span>
        <span>
          24h allowance{' '}
          <strong
            className={`ml-1 font-mono font-semibold tabular-nums ${
              limit.remaining === 0
                ? isDark
                  ? 'text-red-400'
                  : 'text-red-700'
                : isDark
                  ? 'text-zinc-200'
                  : 'text-zinc-900'
            }`}
          >
            {limit.remaining}/{limit.maxPer24h}
          </strong>
        </span>
      </div>

      {/* Search & Filter Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by subject, ID, or type..."
            aria-label="Search tickets"
            className={`h-10 w-full rounded-xl border pl-9 pr-3 text-[13.5px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/20 ${inputBase}`}
          />
        </div>

        <div
          role="tablist"
          aria-label="Filter tickets by status"
          className={`inline-flex w-fit items-center gap-1 rounded-xl border p-1 ${
            isDark ? 'border-white/[0.08] bg-[#121215]' : 'border-zinc-200 bg-zinc-100'
          }`}
        >
          {STATUS_FILTERS.map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(status)}
                className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                  active
                    ? isDark
                      ? 'bg-zinc-800 text-white shadow-xs'
                      : 'bg-white text-zinc-950 shadow-xs'
                    : isDark
                      ? 'text-zinc-400 hover:text-zinc-100'
                      : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {status}
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading State */}
      {loading ? (
        <div className={`overflow-hidden rounded-2xl border ${surfaceCard}`}>
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className={`flex items-center justify-between gap-4 border-b p-4 last:border-b-0 ${
                isDark ? 'border-white/[0.06]' : 'border-zinc-100'
              }`}
            >
              <div className="space-y-2">
                <div
                  className={`h-4 w-48 animate-pulse rounded ${
                    isDark ? 'bg-zinc-800' : 'bg-zinc-200'
                  }`}
                />
                <div
                  className={`h-3 w-32 animate-pulse rounded ${
                    isDark ? 'bg-zinc-800/70' : 'bg-zinc-200/70'
                  }`}
                />
              </div>
              <div
                className={`h-4 w-16 animate-pulse rounded ${
                  isDark ? 'bg-zinc-800' : 'bg-zinc-200'
                }`}
              />
            </div>
          ))}
        </div>
      ) : tickets.length === 0 ? (
        /* Empty Account State */
        <div
          className={`flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-16 text-center ${
            isDark
              ? 'border-white/[0.12] bg-[#101013]/80'
              : 'border-zinc-300 bg-white'
          }`}
        >
          <div
            className={`mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border ${
              isDark
                ? 'border-white/[0.1] bg-[#18181b] text-zinc-400'
                : 'border-zinc-200 bg-zinc-50 text-zinc-500'
            }`}
          >
            <MessageSquareText className="h-5.5 w-5.5" strokeWidth={1.75} />
          </div>
          <h2
            className={`text-[18px] font-semibold ${isDark ? 'text-white' : 'text-zinc-950'}`}
          >
            No tickets yet
          </h2>
          <p
            className={`mt-1.5 max-w-md text-[14px] ${
              isDark ? 'text-zinc-400' : 'text-zinc-600'
            }`}
          >
            Need help with an order, balance deposit, or account question? Open a support ticket
            and staff will respond in the thread.
          </p>
          <button
            type="button"
            onClick={onCreateTicket}
            className={`mt-6 inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-5 text-[14px] font-semibold transition-colors ${
              isDark
                ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                : 'bg-zinc-900 text-white hover:bg-zinc-800'
            }`}
          >
            <MessageSquarePlus className="h-4 w-4" />
            <span>Create Ticket</span>
          </button>
        </div>
      ) : (
        /* Master-Detail Ticket List & Thread View */
        <div className="grid gap-4 lg:grid-cols-[minmax(0,360px)_1fr] lg:items-start">
          {/* Ticket List Panel */}
          <div
            className={`overflow-hidden rounded-2xl border ${surfaceCard} ${
              hasOpenThread ? 'hidden lg:block' : 'block'
            }`}
          >
            {filteredTickets.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className={`text-[14px] ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
                  No tickets match your current filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('All');
                  }}
                  className={`mt-3 cursor-pointer text-[13px] font-medium underline underline-offset-4 ${
                    isDark ? 'text-zinc-200 hover:text-white' : 'text-zinc-800 hover:text-black'
                  }`}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <ul
                className={`divide-y ${isDark ? 'divide-white/[0.07]' : 'divide-zinc-200/80'}`}
              >
                {filteredTickets.map((ticket) => {
                  const selected = ticket.id === activeTicket?.id;
                  const replyCount = ticket.replies?.length ?? 0;
                  return (
                    <li key={ticket.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTicketId(ticket.id);
                          setReplyText('');
                          setReplyAttachments([]);
                        }}
                        className={`block w-full cursor-pointer px-4 py-3.5 text-left transition-colors ${
                          selected
                            ? isDark
                              ? 'bg-white/[0.08]'
                              : 'bg-zinc-100'
                            : isDark
                              ? 'hover:bg-white/[0.04]'
                              : 'hover:bg-zinc-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`font-mono text-[11.5px] font-medium tabular-nums ${
                              isDark ? 'text-zinc-400' : 'text-zinc-500'
                            }`}
                          >
                            {ticket.ticketNumber || `TKT-${ticket.id.slice(0, 6).toUpperCase()}`}
                          </span>
                          <StatusLabel status={ticket.status} isDark={isDark} />
                        </div>

                        <div
                          className={`mt-1.5 truncate text-[14.5px] font-semibold ${
                            isDark ? 'text-white' : 'text-zinc-950'
                          }`}
                        >
                          {ticket.subject}
                        </div>

                        <div
                          className={`mt-1.5 flex items-center gap-2 text-[12px] ${
                            isDark ? 'text-zinc-400' : 'text-zinc-500'
                          }`}
                        >
                          <span className="truncate">{ticket.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0 tabular-nums">
                            {formatShortDate(ticket.updatedAt || ticket.createdAt)}
                          </span>
                          {replyCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0 font-mono tabular-nums">
                                {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Ticket Thread Detail Panel */}
          <div
            className={`rounded-2xl border ${surfaceCard} ${
              hasOpenThread ? 'block' : 'hidden lg:block'
            }`}
          >
            {!activeTicket ? (
              <div className="flex min-h-[340px] flex-col items-center justify-center px-6 py-14 text-center">
                <MessageSquareText
                  className={`h-8 w-8 ${isDark ? 'text-zinc-600' : 'text-zinc-400'}`}
                  strokeWidth={1.5}
                />
                <p
                  className={`mt-3 text-[15px] font-medium ${
                    isDark ? 'text-zinc-300' : 'text-zinc-700'
                  }`}
                >
                  Select a ticket to view the conversation
                </p>
                <p className={`mt-1 text-[13px] ${isDark ? 'text-zinc-500' : 'text-zinc-500'}`}>
                  Read replies, attach screenshots, or close resolved tickets.
                </p>
              </div>
            ) : (
              <div className="flex flex-col">
                {/* Thread Header */}
                <div
                  className={`border-b p-5 ${
                    isDark ? 'border-white/[0.08]' : 'border-zinc-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedTicketId(null)}
                        aria-label="Back to ticket list"
                        className={`mt-0.5 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border lg:hidden ${
                          isDark
                            ? 'border-white/[0.1] text-zinc-300 hover:bg-white/[0.06]'
                            : 'border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <ArrowLeft className="h-4 w-4" />
                      </button>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px]">
                          <span
                            className={`font-mono font-medium tabular-nums ${
                              isDark ? 'text-zinc-400' : 'text-zinc-500'
                            }`}
                          >
                            {activeTicket.ticketNumber ||
                              `TKT-${activeTicket.id.slice(0, 6).toUpperCase()}`}
                          </span>
                          <span aria-hidden="true" className="text-zinc-600">
                            ·
                          </span>
                          <span className={isDark ? 'text-zinc-400' : 'text-zinc-600'}>
                            {activeTicket.category}
                          </span>
                          <span aria-hidden="true" className="text-zinc-600">
                            ·
                          </span>
                          <StatusLabel status={activeTicket.status} isDark={isDark} />
                        </div>

                        <h2
                          className={`mt-2 text-[20px] font-semibold tracking-tight ${
                            isDark ? 'text-white' : 'text-zinc-950'
                          }`}
                        >
                          {activeTicket.subject}
                        </h2>

                        <div
                          className={`mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] ${
                            isDark ? 'text-zinc-400' : 'text-zinc-500'
                          }`}
                        >
                          <span>Opened {formatDateTime(activeTicket.createdAt)}</span>
                          {activeTicket.relatedOrderLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[12px]">
                                Order: {activeTicket.relatedOrderLabel}
                              </span>
                            </>
                          )}
                          {activeTicket.relatedDepositLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[12px]">
                                Deposit: {activeTicket.relatedDepositLabel}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() =>
                        void handleToggleStatus(
                          activeTicket.status === 'Closed' ? 'Open' : 'Closed'
                        )
                      }
                      className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-[12.5px] font-medium transition-colors disabled:opacity-50 ${
                        isDark
                          ? 'border-white/[0.12] text-zinc-200 hover:border-white/25 hover:bg-white/[0.06] hover:text-white'
                          : 'border-zinc-300 text-zinc-700 hover:border-zinc-400 hover:bg-zinc-100 hover:text-zinc-950'
                      }`}
                    >
                      {activeTicket.status === 'Closed' ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Reopen</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Close ticket</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Thread Messages */}
                <div
                  className={`divide-y px-5 ${
                    isDark ? 'divide-white/[0.07]' : 'divide-zinc-200/80'
                  }`}
                >
                  {/* Initial ticket message */}
                  <div className="py-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                      <span
                        className={`font-semibold ${isDark ? 'text-white' : 'text-zinc-950'}`}
                      >
                        {user.username}{' '}
                        <span
                          className={`ml-1 font-normal ${
                            isDark ? 'text-zinc-400' : 'text-zinc-500'
                          }`}
                        >
                          (You)
                        </span>
                      </span>
                      <span
                        className={`font-mono text-[11.5px] tabular-nums ${
                          isDark ? 'text-zinc-500' : 'text-zinc-500'
                        }`}
                      >
                        {formatDateTime(activeTicket.createdAt)}
                      </span>
                    </div>
                    <p
                      className={`mt-2.5 whitespace-pre-wrap text-[14.5px] leading-relaxed ${
                        isDark ? 'text-zinc-200' : 'text-zinc-800'
                      }`}
                    >
                      {activeTicket.message}
                    </p>
                    <AttachmentGallery
                      attachments={activeTicket.attachments ?? []}
                      isDark={isDark}
                      onPreview={setPreviewImg}
                    />
                  </div>

                  {/* Replies */}
                  {(activeTicket.replies ?? []).map((reply) => {
                    const isStaff = reply.sender === 'staff';
                    return (
                      <div key={reply.id} className="py-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                          <span
                            className={`font-semibold ${
                              isStaff
                                ? isDark
                                  ? 'text-emerald-400'
                                  : 'text-emerald-700'
                                : isDark
                                  ? 'text-white'
                                  : 'text-zinc-950'
                            }`}
                          >
                            {reply.senderName}
                            {!isStaff && (
                              <span
                                className={`ml-1 font-normal ${
                                  isDark ? 'text-zinc-400' : 'text-zinc-500'
                                }`}
                              >
                                (You)
                              </span>
                            )}
                          </span>
                          <span className="font-mono text-[11.5px] text-zinc-500 tabular-nums">
                            {formatDateTime(reply.createdAt)}
                          </span>
                        </div>
                        {reply.body && (
                          <p
                            className={`mt-2.5 whitespace-pre-wrap text-[14.5px] leading-relaxed ${
                              isDark ? 'text-zinc-200' : 'text-zinc-800'
                            }`}
                          >
                            {reply.body}
                          </p>
                        )}
                        <AttachmentGallery
                          attachments={reply.attachments ?? []}
                          isDark={isDark}
                          onPreview={setPreviewImg}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Reply Composer */}
                <div
                  className={`border-t p-5 ${
                    isDark ? 'border-white/[0.08] bg-[#101013]/60' : 'border-zinc-200 bg-zinc-50/70'
                  }`}
                >
                  {activeTicket.status === 'Closed' ? (
                    <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                      <p className={`text-[13.5px] ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
                        This ticket is closed. Reopen it to send another message.
                      </p>
                      <button
                        type="button"
                        disabled={updatingStatus}
                        onClick={() => void handleToggleStatus('Open')}
                        className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-[13px] font-medium transition-colors ${
                          isDark
                            ? 'border-white/[0.14] text-zinc-100 hover:bg-white/[0.06]'
                            : 'border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100'
                        }`}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Reopen ticket</span>
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={(e) => void handleSendReply(e)} className="space-y-3">
                      <label htmlFor="ticket-reply-input" className="sr-only">
                        Reply message
                      </label>
                      <textarea
                        id="ticket-reply-input"
                        rows={3}
                        maxLength={REPLY_MAX}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write a follow-up message..."
                        className={`w-full resize-y rounded-xl border px-3.5 py-2.5 text-[14px] leading-relaxed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/20 ${inputBase}`}
                      />

                      <input
                        ref={replyFileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/gif,image/webp"
                        multiple
                        onChange={(e) => void handleReplyFiles(e)}
                        className="hidden"
                      />

                      {replyAttachments.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {replyAttachments.map((file) => (
                            <div
                              key={file.tempId}
                              className={`flex items-center gap-2 rounded-lg border py-1 pl-1.5 pr-2 ${
                                isDark
                                  ? 'border-white/[0.12] bg-[#16161a]'
                                  : 'border-zinc-200 bg-white'
                              }`}
                            >
                              <img
                                src={file.dataUrl}
                                alt={file.name}
                                className="h-8 w-8 rounded object-cover"
                              />
                              <span className="max-w-[120px] truncate text-[12px]">
                                {file.name}
                              </span>
                              <button
                                type="button"
                                aria-label={`Remove ${file.name}`}
                                onClick={() =>
                                  setReplyAttachments((prev) =>
                                    prev.filter((item) => item.tempId !== file.tempId)
                                  )
                                }
                                className="cursor-pointer text-zinc-400 hover:text-red-400"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <button
                          type="button"
                          disabled={replyAttachments.length >= TICKET_MAX_ATTACHMENTS}
                          onClick={() => replyFileInputRef.current?.click()}
                          className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition-colors disabled:opacity-50 ${
                            isDark
                              ? 'border-white/[0.12] text-zinc-200 hover:border-white/25 hover:bg-white/[0.06]'
                              : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400 hover:bg-zinc-100'
                          }`}
                        >
                          <ImagePlus className="h-4 w-4" />
                          <span>Add images</span>
                        </button>

                        <button
                          type="submit"
                          disabled={
                            sendingReply ||
                            (replyText.trim().length === 0 && replyAttachments.length === 0)
                          }
                          className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg px-4 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                            isDark
                              ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                              : 'bg-zinc-900 text-white hover:bg-zinc-800'
                          }`}
                        >
                          {sendingReply ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Send className="h-3.5 w-3.5" />
                          )}
                          <span>{sendingReply ? 'Sending...' : 'Send reply'}</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lightbox Image Modal */}
      {previewImg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewImg.name}`}
          onClick={() => setPreviewImg(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-black p-2"
          >
            <button
              type="button"
              onClick={() => setPreviewImg(null)}
              aria-label="Close preview"
              className="absolute right-3 top-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white hover:bg-white/20"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={previewImg.url}
              alt={previewImg.name}
              className="max-h-[82vh] max-w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
