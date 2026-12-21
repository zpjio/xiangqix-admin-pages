import { useEffect, useState } from 'react';
import { RefreshCw, Receipt, SlidersHorizontal } from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import type { AdminBillingOrder, ToastItem } from '../types/admin';
import { BillingSkusPanel } from './BillingSkusPanel';

interface BillingOrdersViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  onInspectUser: (userId: string) => void;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
}

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  pending: {
    label: '待支付',
    cls: 'bg-[var(--xq-amber-soft)] text-[var(--xq-amber)] border-[var(--xq-amber)]/35',
  },
  awaiting_approval: {
    label: '待核销',
    cls: 'bg-[var(--xq-celadon-soft)] text-[var(--xq-celadon)] border-[var(--xq-celadon)]/35',
  },
  paid: {
    label: '已核销',
    cls: 'bg-[var(--xq-jade-soft)] text-[var(--xq-jade)] border-[var(--xq-jade)]/35',
  },
  expired: {
    label: '已超时',
    cls: 'bg-[var(--xq-bg-subtle)] text-[var(--xq-text-muted)] border-[var(--xq-border)]',
  },
  rejected: {
    label: '已驳回',
    cls: 'bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)] border-[var(--xq-crimson)]/35',
  },
  refunded: {
    label: '已退款',
    cls: 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] border-[var(--xq-accent)]/35',
  },
};

function formatTime(ms?: number | null): string {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return String(ms);
  }
}

export function BillingOrdersView({
  api,
  refreshSignal,
  onInspectUser,
  onNotify,
}: BillingOrdersViewProps) {
  const [subTab, setSubTab] = useState<'orders' | 'skus'>('skus');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [orders, setOrders] = useState<AdminBillingOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (subTab !== 'orders') return;
    let alive = true;
    setLoading(true);
    setError(null);
    api
      .getBillingOrders({ status: statusFilter, limit: 120 })
      .then((res) => {
        if (alive) setOrders(res.orders || []);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : '加载订单流水失败');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [api, statusFilter, refreshSignal, subTab]);

  const paidTotalCents = orders
    .filter((o) => o.status === 'paid')
    .reduce((acc, o) => acc + o.amountCents, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--xq-text-primary)] flex items-center gap-2">
            <Receipt className="h-5 w-5 text-[var(--xq-accent)]" />
            <span>订单与 Pro 会员定价</span>
          </h2>
          {subTab === 'orders' && (
            <p className="text-xs text-[var(--xq-text-muted)] mt-0.5 font-mono-num">
              当前列表共 {orders.length} 笔，已核销净额 ¥{(paidTotalCents / 100).toFixed(2)}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setSubTab('skus')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'skus'
                ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)] font-semibold'
                : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>套餐与定价配置</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('orders')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors ${
              subTab === 'orders'
                ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)] font-semibold'
                : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]'
            }`}
          >
            <Receipt className="h-3.5 w-3.5" />
            <span>续费订单流水</span>
          </button>
        </div>
      </div>

      {subTab === 'skus' ? (
        <BillingSkusPanel api={api} refreshSignal={refreshSignal} onNotify={onNotify} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'awaiting_approval', 'paid', 'pending', 'expired'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                  statusFilter === st
                    ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] font-medium'
                    : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)] hover:text-[var(--xq-text-primary)]'
                }`}
              >
                {st === 'all' ? '全部' : STATUS_LABEL[st]?.label ?? st}
              </button>
            ))}
          </div>

          {error && (
            <div className="p-3 rounded-xl border border-[var(--xq-crimson)]/35 bg-[var(--xq-crimson-soft)] text-xs text-[var(--xq-crimson)]">
              {error}
            </div>
          )}

          <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-x-auto">
            {loading ? (
              <div className="py-12 text-center text-xs text-[var(--xq-text-muted)] flex items-center justify-center gap-2">
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>加载订单流水中…</span>
              </div>
            ) : orders.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--xq-text-muted)]">暂无匹配订单记录</div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                    <th className="px-4 py-3 font-medium">商户订单号 / 口令</th>
                    <th className="px-4 py-3 font-medium">用户</th>
                    <th className="px-4 py-3 font-medium">套餐 / 渠道</th>
                    <th className="px-4 py-3 font-medium">金额</th>
                    <th className="px-4 py-3 font-medium">状态</th>
                    <th className="px-4 py-3 font-medium">创建时间 / 核销时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--xq-border)]">
                  {orders.map((order) => {
                    const badge = STATUS_LABEL[order.status] ?? {
                      label: order.status,
                      cls: 'bg-[var(--xq-bg-subtle)] text-[var(--xq-text-muted)] border-[var(--xq-border)]',
                    };
                    return (
                      <tr key={order.orderId} className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-mono-num text-[var(--xq-text-primary)]">{order.outTradeNo}</div>
                          <div className="text-[11px] text-[var(--xq-text-muted)]">
                            口令：{order.remarkCode || '—'} · 网关单号：{order.providerOrderId || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => onInspectUser(order.userId)}
                            className="text-[var(--xq-accent)] hover:underline font-medium cursor-pointer"
                          >
                            {order.userNickname}
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-[var(--xq-text-primary)]">{order.skuName}</div>
                          <div className="text-[11px] text-[var(--xq-text-muted)]">
                            {order.channel === 'alipay' ? '支付宝' : '微信支付'} · {order.planCode}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono-num font-semibold text-[var(--xq-text-primary)]">
                          ¥{order.amountYuan}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium border ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[11px] text-[var(--xq-text-muted)] font-mono-num">
                          <div>创：{formatTime(order.createdAt)}</div>
                          <div>核：{formatTime(order.paidAt)}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
