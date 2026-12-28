import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  ImagePlus,
  Loader2,
  MessageSquareText,
  Search,
  Send,
  X,
} from 'lucide-react';
import {
  replyToTicket,
  updateTicketStatus,
  type TicketAttachmentUpload,
} from '../../lib/api';
import { useTheme } from '../../lib/theme';
import {
  formatFileSize,
  isSafeTicketImageUrl,
  processTicketImageFiles,
  TICKET_MAX_ATTACHMENTS,
} from '../../lib/ticketAttachments';
import type { AdminTicketRow, TicketAttachment, TicketStatus } from '../../lib/types';
import { useToast } from '../Toast';

interface AdminTicketsTabProps {
  tickets: AdminTicketRow[];
  onTicketUpdated: (ticket: AdminTicketRow) => void;
}

type StatusFilter = 'Open' | 'Resolved' | 'Closed' | 'All';
const FILTERS: StatusFilter[] = ['Open', 'Resolved', 'Closed', 'All'];

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function ImageGrid({
  attachments,
  onPreview,
}: {
  attachments: TicketAttachment[];
  onPreview: (img: { url: string; name: string }) => void;
}) {
  const safe = attachments.filter((a) => isSafeTicketImageUrl(a.dataUrl));
  if (safe.length === 0) return null;
  return (
    <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {safe.map((img) => (
        <button
          key={img.id}
          type="button"
          onClick={() => onPreview({ url: img.dataUrl, name: img.name })}
          className="overflow-hidden rounded-lg border border-white/10 text-left"
        >
          <img
            src={img.dataUrl}
            alt={img.name}
            referrerPolicy="no-referrer"
            className="h-20 w-full object-cover"
          />
          <div className="flex items-center justify-between gap-1 px-2 py-1 text-[10.5px] text-zinc-400">
            <span className="truncate">{img.name}</span>
            <span className="shrink-0 font-mono tabular-nums">{formatFileSize(img.size)}</span>
          </div>
        </button>
      ))}
    </div>
  );
}

export function AdminTicketsTab({ tickets, onTicketUpdated }: AdminTicketsTabProps) {
  const { isDark } = useTheme();
  const toast = useToast();

  const [filter, setFilter] = useState<StatusFilter>('Open');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyFiles, setReplyFiles] = useState<Array<TicketAttachmentUpload & { tempId: string }>>([]);
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [previewImg, setPreviewImg] = useState<{ url: string; name: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((t) => {
      if (filter !== 'All' && t.status !== filter) return false;
      if (!q) return true;
      return (
        t.subject.toLowerCase().includes(q) ||
        t.username.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.ticketNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [tickets, filter, query]);

  const activeTicket = useMemo(
    () => (selectedId ? tickets.find((t) => t.id === selectedId) ?? null : null),
    [tickets, selectedId]
  );

  const handleFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    const result = await processTicketImageFiles(e.target.files, replyFiles.length);
    if (result.accepted.length > 0) {
      setReplyFiles((prev) => [...prev, ...result.accepted].slice(0, TICKET_MAX_ATTACHMENTS));
    }
    if (result.errors.length > 0) {
      toast.error(result.errors[0]);
    }
    e.target.value = '';
  };

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeTicket || sending) return;
    const trimmed = replyText.trim();
    if (!trimmed && replyFiles.length === 0) return;
    setSending(true);
    try {
      const res = await replyToTicket(activeTicket.id, {
        message: trimmed,
        attachments: replyFiles.map(({ name, mimeType, size, dataUrl }) => ({
          name,
          mimeType,
          size,
          dataUrl,
        })),
      });
      onTicketUpdated({
        ...res.ticket,
        username: activeTicket.username,
        userEmail: activeTicket.userEmail,
      });
      setReplyText('');
      setReplyFiles([]);
      toast.success('Staff reply sent.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setSending(false);
    }
  };

  const handleStatusChange = async (status: TicketStatus) => {
    if (!activeTicket || updatingStatus || activeTicket.status === status) return;
    setUpdatingStatus(true);
    try {
      const res = await updateTicketStatus(activeTicket.id, status);
      onTicketUpdated({
        ...res.ticket,
        username: activeTicket.username,
        userEmail: activeTicket.userEmail,
      });
      toast.success(`Ticket marked ${status}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to update ticket status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const cardClass = isDark
    ? 'border-white/[0.1] bg-[#141416]/95'
    : 'border-zinc-200 bg-white shadow-xs';
  const inputClass = isDark
    ? 'border-white/[0.12] bg-[#0f0f12] text-white placeholder-zinc-500 focus:border-white/25'
    : 'border-zinc-300 bg-white text-zinc-950 placeholder-zinc-400 focus:border-zinc-500';

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ticket ID, username, subject..."
            className={`h-10 w-full rounded-xl border pl-9 pr-3 text-[13.5px] focus:outline-none ${inputClass}`}
          />
        </div>

        <div
          role="tablist"
          className={`inline-flex w-fit items-center gap-1 rounded-xl border p-1 ${
            isDark ? 'border-white/[0.08] bg-[#121215]' : 'border-zinc-200 bg-zinc-100'
          }`}
        >
          {FILTERS.map((f) => {
            const active = filter === f;
            return (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f)}
                className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                  active
                    ? isDark
                      ? 'bg-zinc-800 text-white'
                      : 'bg-white text-zinc-950 shadow-xs'
                    : isDark
                      ? 'text-zinc-400 hover:text-white'
                      : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {f}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr] lg:items-start">
        <div
          className={`overflow-hidden rounded-2xl border ${cardClass} ${
            activeTicket ? 'hidden lg:block' : 'block'
          }`}
        >
          {filtered.length === 0 ? (
            <div className="px-5 py-12 text-center text-[13.5px] text-zinc-500">
              No {filter === 'All' ? '' : filter.toLowerCase() + ' '}tickets found.
            </div>
          ) : (
            <ul className={`divide-y ${isDark ? 'divide-white/[0.07]' : 'divide-zinc-200'}`}>
              {filtered.map((t) => {
                const selected = t.id === activeTicket?.id;
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(t.id);
                        setReplyText('');
                        setReplyFiles([]);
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
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="font-mono text-zinc-400 tabular-nums">
                          {t.ticketNumber || t.id.slice(0, 6).toUpperCase()} · {t.username}
                        </span>
                        <span
                          className={`font-medium ${
                            t.status === 'Open'
                              ? isDark
                                ? 'text-amber-400'
                                : 'text-amber-700'
                              : t.status === 'Resolved'
                                ? isDark
                                  ? 'text-emerald-400'
                                  : 'text-emerald-700'
                                : 'text-zinc-500'
                          }`}
                        >
                          {t.status}
                        </span>
                      </div>
                      <div className="mt-1 truncate text-[14px] font-semibold">{t.subject}</div>
                      <div className="mt-1 text-[12px] text-zinc-500">
                        {t.category} · {formatDateTime(t.updatedAt || t.createdAt)}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div
          className={`rounded-2xl border ${cardClass} ${
            activeTicket ? 'block' : 'hidden lg:block'
          }`}
        >
          {!activeTicket ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center px-6 py-12 text-center text-zinc-500">
              <MessageSquareText className="h-7 w-7 opacity-60" />
              <p className="mt-2.5 text-[14px]">Select a support ticket to reply.</p>
            </div>
          ) : (
            <div>
              <div
                className={`border-b p-5 ${isDark ? 'border-white/[0.08]' : 'border-zinc-200'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSelectedId(null)}
                      aria-label="Back to ticket queue"
                      className={`mt-0.5 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border lg:hidden ${
                        isDark ? 'border-white/[0.12]' : 'border-zinc-300'
                      }`}
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="text-[12px] text-zinc-400">
                        <span className="font-mono">{activeTicket.ticketNumber}</span> ·{' '}
                        {activeTicket.username} · {activeTicket.category}
                      </div>
                      <h3 className="mt-1 text-[18px] font-semibold">{activeTicket.subject}</h3>
                      {(activeTicket.relatedOrderLabel || activeTicket.relatedDepositLabel) && (
                        <div className="mt-1 font-mono text-[12px] text-zinc-400">
                          {activeTicket.relatedOrderLabel
                            ? `Order: ${activeTicket.relatedOrderLabel}`
                            : `Deposit: ${activeTicket.relatedDepositLabel}`}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {(['Open', 'Resolved', 'Closed'] as TicketStatus[]).map((status) => (
                      <button
                        key={status}
                        type="button"
                        disabled={updatingStatus}
                        onClick={() => void handleStatusChange(status)}
                        className={`h-8 cursor-pointer rounded-lg border px-2.5 text-[12px] font-medium transition-colors ${
                          activeTicket.status === status
                            ? isDark
                              ? 'border-white bg-white text-zinc-950'
                              : 'border-zinc-900 bg-zinc-900 text-white'
                            : isDark
                              ? 'border-white/[0.12] text-zinc-300 hover:bg-white/[0.06]'
                              : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className={`divide-y px-5 ${isDark ? 'divide-white/[0.07]' : 'divide-zinc-200'}`}>
                <div className="py-4">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-semibold">{activeTicket.username}</span>
                    <span className="font-mono text-[11.5px] text-zinc-500 tabular-nums">
                      {formatDateTime(activeTicket.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed">
                    {activeTicket.message}
                  </p>
                  <ImageGrid
                    attachments={activeTicket.attachments ?? []}
                    onPreview={setPreviewImg}
                  />
                </div>

                {(activeTicket.replies ?? []).map((reply) => (
                  <div key={reply.id} className="py-4">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span
                        className={`font-semibold ${
                          reply.sender === 'staff'
                            ? isDark
                              ? 'text-emerald-400'
                              : 'text-emerald-700'
                            : ''
                        }`}
                      >
                        {reply.senderName}
                      </span>
                      <span className="font-mono text-[11.5px] text-zinc-500 tabular-nums">
                        {formatDateTime(reply.createdAt)}
                      </span>
                    </div>
                    {reply.body && (
                      <p className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed">
                        {reply.body}
                      </p>
                    )}
                    <ImageGrid attachments={reply.attachments ?? []} onPreview={setPreviewImg} />
                  </div>
                ))}
              </div>

              <form
                onSubmit={(e) => void handleSendReply(e)}
                className={`space-y-3 border-t p-5 ${
                  isDark ? 'border-white/[0.08] bg-[#101013]/60' : 'border-zinc-200 bg-zinc-50'
                }`}
              >
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a staff reply..."
                  className={`w-full resize-y rounded-xl border px-3.5 py-2.5 text-[14px] focus:outline-none ${inputClass}`}
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  multiple
                  onChange={(e) => void handleFiles(e)}
                  className="hidden"
                />
                {replyFiles.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {replyFiles.map((f) => (
                      <div
                        key={f.tempId}
                        className="flex items-center gap-2 rounded-lg border border-white/15 px-2 py-1 text-[12px]"
                      >
                        <img src={f.dataUrl} alt={f.name} className="h-7 w-7 rounded object-cover" />
                        <span className="max-w-[110px] truncate">{f.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setReplyFiles((prev) => prev.filter((item) => item.tempId !== f.tempId))
                          }
                          className="cursor-pointer text-zinc-400 hover:text-red-400"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium ${
                      isDark
                        ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                        : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100'
                    }`}
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span>Add images</span>
                  </button>
                  <button
                    type="submit"
                    disabled={sending || (!replyText.trim() && replyFiles.length === 0)}
                    className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg px-4 text-[13px] font-semibold disabled:opacity-50 ${
                      isDark
                        ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
                        : 'bg-zinc-900 text-white hover:bg-zinc-800'
                    }`}
                  >
                    {sending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>Send staff reply</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>

      {previewImg && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewImg(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-4xl rounded-2xl border border-white/15 bg-black p-2"
          >
            <button
              type="button"
              onClick={() => setPreviewImg(null)}
              className="absolute right-3 top-3 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/75 text-white"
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
