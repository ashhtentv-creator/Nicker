import { useEffect, useState } from 'react';
import { Copy, Download, Loader2, ScrollText } from 'lucide-react';
import { fetchOrders } from '../lib/api';
import { useTheme } from '../lib/theme';
import type { OrderRecord } from '../lib/types';
import { useToast } from './Toast';

interface LogOrdersPageProps {
  onBrowseLogs: () => void;
}

function downloadDeliveryTxt(order: OrderRecord): void {
  const items = order.deliveredItems ?? [];
  if (items.length === 0) return;
  const blob = new Blob([items.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `order-${order.id.slice(0, 8).toLowerCase()}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function LogOrdersPage({ onBrowseLogs }: LogOrdersPageProps) {
  const { isDark } = useTheme();
  const toast = useToast();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchOrders('boxes')
      .then((res) => {
        if (!active) return;
        setOrders(res.orders);
        if (res.orders.length > 0) {
          setExpandedId(res.orders[0].id);
        }
      })
      .catch((err) => {
        if (!active) return;
        toast.error(err instanceof Error ? err.message : 'Unable to load orders.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [toast]);

  const handleCopyAll = async (items: string[]) => {
    try {
      await navigator.clipboard.writeText(items.join('\n'));
      toast.success('Delivery content copied.');
    } catch {
      toast.error('Unable to copy to clipboard.');
    }
  };

  const cardClass = isDark
    ? 'border-white/[0.1] bg-[#141416]/95'
    : 'border-zinc-200 bg-white shadow-xs';

  return (
    <div className="animate-pcc-fade space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1
            className={`text-[24px] font-semibold tracking-tight ${
              isDark ? 'text-white' : 'text-zinc-950'
            }`}
          >
            Log Orders
          </h1>
          <p className={`mt-1 text-[14px] ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
            View, copy, and download delivered content from your completed purchases.
          </p>
        </div>
        <button
          type="button"
          onClick={onBrowseLogs}
          className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-[13.5px] font-semibold ${
            isDark
              ? 'bg-zinc-100 text-zinc-950 hover:bg-white'
              : 'bg-zinc-900 text-white hover:bg-zinc-800'
          }`}
        >
          <ScrollText className="h-4 w-4" />
          <span>Browse products</span>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
        </div>
      ) : orders.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed px-6 py-16 text-center ${
            isDark ? 'border-white/[0.12] text-zinc-400' : 'border-zinc-300 text-zinc-600'
          }`}
        >
          <p className="text-[14.5px] font-medium">No log orders yet.</p>
          <p className="mt-1 text-[13px] text-zinc-500">
            Completed purchases and their delivered items will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const delivered = order.deliveredItems ?? [];
            const isExpanded = expandedId === order.id;
            return (
              <div key={order.id} className={`rounded-2xl border ${cardClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[15px] font-semibold ${
                          isDark ? 'text-white' : 'text-zinc-950'
                        }`}
                      >
                        {order.itemName}
                      </span>
                      <span className="font-mono text-[12px] text-zinc-500">
                        #{order.id.slice(0, 8).toUpperCase()}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12.5px] text-zinc-500 tabular-nums">
                      <span>{order.quantity}× unit{order.quantity === 1 ? '' : 's'}</span>
                      <span className="font-mono">${order.totalPrice.toFixed(2)}</span>
                      <span>{new Date(order.createdAt).toLocaleString()}</span>
                      <span
                        className={
                          delivered.length > 0
                            ? isDark
                              ? 'text-emerald-400'
                              : 'text-emerald-700'
                            : undefined
                        }
                      >
                        {delivered.length > 0
                          ? `${delivered.length} delivered`
                          : 'Manual fulfillment'}
                      </span>
                    </div>
                  </div>

                  {delivered.length > 0 && (
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyAll(delivered)}
                        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium ${
                          isDark
                            ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                            : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy all</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadDeliveryTxt(order)}
                        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium ${
                          isDark
                            ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                            : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download .txt</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : order.id)}
                        className={`h-8 cursor-pointer rounded-lg border px-2.5 text-[12px] font-medium ${
                          isDark
                            ? 'border-white/[0.12] text-zinc-200 hover:bg-white/[0.06]'
                            : 'border-zinc-300 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        {isExpanded ? 'Hide' : 'View'}
                      </button>
                    </div>
                  )}
                </div>

                {isExpanded && delivered.length > 0 && (
                  <div
                    className={`border-t px-4 py-3 ${
                      isDark ? 'border-white/[0.08]' : 'border-zinc-200'
                    }`}
                  >
                    <pre
                      className={`max-h-72 overflow-auto rounded-xl border p-3 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap break-all ${
                        isDark
                          ? 'border-white/[0.08] bg-[#0f0f12] text-zinc-100'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-900'
                      }`}
                    >
                      {delivered.join('\n')}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
