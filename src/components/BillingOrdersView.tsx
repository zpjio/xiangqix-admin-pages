import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Receipt,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import type { AdminBillingOrder, AdminBillingOrdersStats, ToastItem } from '../types/admin';
import { BillingSkusPanel } from './BillingSkusPanel';

interface BillingOrdersViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  initialSubTab?: 'orders' | 'skus';
  initialStatusFilter?: string;
  onClearInitialFilters?: () => void;
  onInspectUser: (userId: string) => void;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
}

const PAGE_SIZE = 50;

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

const STATUS_FILTER_LIST = [
  'all',
  'awaiting_approval',
  'paid',
  'pending',
  'expired',
  'rejected',
  'refunded',
] as const;

function formatTime(ms?: number | null): string {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return String(ms);
  }
}

function formatChannel(ch: string): string {
  if (ch === 'alipay') return '支付宝';
  if (ch === 'wechat') return '微信支付';
  return ch;
}

export function BillingOrdersView({
  api,
  refreshSignal,
  initialSubTab,
  initialStatusFilter,
  onClearInitialFilters,
  onInspectUser,
  onNotify,
}: BillingOrdersViewProps) {
  const [subTab, setSubTab] = useState<'orders' | 'skus'>(initialSubTab || 'skus');
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter || 'all');

  useEffect(() => {
    let applied = false;
    if (initialSubTab) {
      setSubTab(initialSubTab);
      applied = true;
    }
    if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
      setPage(1);
      applied = true;
    }
    if (applied) {
      onClearInitialFilters?.();
    }
  }, [initialSubTab, initialStatusFilter, onClearInitialFilters]);
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [queryInput, setQueryInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);

  const [orders, setOrders] = useState<AdminBillingOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<AdminBillingOrdersStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedTradeNo, setCopiedTradeNo] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const loadOrders = useCallback(async () => {
    if (subTab !== 'orders') return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getBillingOrders({
        status: statusFilter,
        channel: channelFilter,
        q: debouncedQuery || undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      });
      setOrders(res.orders || []);
      setTotal(typeof res.total === 'number' ? res.total : (res.orders || []).length);
      if (res.stats) setStats(res.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载订单流水失败');
    } finally {
      setLoading(false);
    }
  }, [api, statusFilter, channelFilter, debouncedQuery, page, subTab]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders, refreshSignal]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTradeNo(text);
      setTimeout(() => setCopiedTradeNo((prev) => (prev === text ? null : prev)), 1600);
    } catch {
      onNotify('剪贴板写入失败，请手动复制', 'warning');
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = Boolean(statusFilter !== 'all' || channelFilter !== 'all' || queryInput.trim());

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--xq-text-primary)] flex items-center gap-2">
            <Receipt className="h-5 w-5 text-[var(--xq-accent)]" />
            <span>订单与 Pro 会员定价</span>
          </h2>
          <p className="text-xs text-[var(--xq-text-muted)] mt-0.5">
            {subTab === 'skus'
              ? '管理会员套餐 SKU 定价、折扣角标、主推位与上下架状态'
              : '检索续费订单、对账核销流水与优惠码抵扣明细'}
          </p>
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
          {/* Global Order KPI Strip */}
          {stats && (
            <section aria-label="订单统计概览" className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setPage(1);
                }}
                className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  statusFilter === 'all'
                    ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)]'
                    : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] hover:border-[var(--xq-border-strong)]'
                }`}
              >
                <div className="text-[11px] text-[var(--xq-text-muted)]">全部订单</div>
                <div className="mt-1 font-mono-num text-[20px] font-semibold text-[var(--xq-text-primary)]">
                  {stats.totalOrders}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatusFilter('paid');
                  setPage(1);
                }}
                className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  statusFilter === 'paid'
                    ? 'border-[var(--xq-jade)] bg-[var(--xq-jade-soft)]'
                    : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] hover:border-[var(--xq-border-strong)]'
                }`}
              >
                <div className="text-[11px] text-[var(--xq-text-muted)]">已核销营收（{stats.paidOrders} 笔）</div>
                <div className="mt-1 font-mono-num text-[20px] font-semibold text-[var(--xq-jade)]">
                  ¥{(stats.paidAmountCents / 100).toFixed(2)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatusFilter('awaiting_approval');
                  setPage(1);
                }}
                className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  statusFilter === 'awaiting_approval'
                    ? 'border-[var(--xq-celadon)] bg-[var(--xq-celadon-soft)]'
                    : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] hover:border-[var(--xq-border-strong)]'
                }`}
              >
                <div className="text-[11px] text-[var(--xq-text-muted)]">待核销订单</div>
                <div
                  className={`mt-1 font-mono-num text-[20px] font-semibold ${
                    stats.awaitingApprovalOrders > 0
                      ? 'text-[var(--xq-celadon)]'
                      : 'text-[var(--xq-text-primary)]'
                  }`}
                >
                  {stats.awaitingApprovalOrders}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatusFilter('pending');
                  setPage(1);
                }}
                className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  statusFilter === 'pending'
                    ? 'border-[var(--xq-amber)] bg-[var(--xq-amber-soft)]'
                    : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] hover:border-[var(--xq-border-strong)]'
                }`}
              >
                <div className="text-[11px] text-[var(--xq-text-muted)]">待支付订单</div>
                <div
                  className={`mt-1 font-mono-num text-[20px] font-semibold ${
                    stats.pendingOrders > 0 ? 'text-[var(--xq-amber)]' : 'text-[var(--xq-text-primary)]'
                  }`}
                >
                  {stats.pendingOrders}
                </div>
              </button>
            </section>
          )}

          {/* Search & Filters Toolbar */}
          <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--xq-text-muted)]" />
                <input
                  type="search"
                  value={queryInput}
                  onChange={(e) => {
                    setQueryInput(e.target.value);
                    setPage(1);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setDebouncedQuery(queryInput.trim());
                      setPage(1);
                    }
                  }}
                  placeholder="搜索商户订单号 / 网关单号 / 口令 / 优惠码 / 用户昵称或 UUID"
                  className="w-full min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-9 pr-8 py-2 text-xs text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none"
                />
                {queryInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setQueryInput('');
                      setDebouncedQuery('');
                      setPage(1);
                    }}
                    aria-label="清空搜索"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="支付渠道筛选"
                  className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5 text-xs"
                >
                  {[
                    { val: 'all', label: '全部渠道' },
                    { val: 'wechat', label: '微信支付' },
                    { val: 'alipay', label: '支付宝' },
                  ].map((ch) => (
                    <button
                      key={ch.val}
                      type="button"
                      onClick={() => {
                        setChannelFilter(ch.val);
                        setPage(1);
                      }}
                      className={`min-h-[32px] rounded-md px-2.5 font-medium transition-colors cursor-pointer ${
                        channelFilter === ch.val
                          ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                          : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadOrders()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-xs text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>刷新</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--xq-border)]/70">
              <div className="flex flex-wrap items-center gap-1.5">
                {STATUS_FILTER_LIST.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setStatusFilter(st);
                      setPage(1);
                    }}
                    className={`min-h-[30px] px-2.5 rounded-md text-xs border transition-colors cursor-pointer ${
                      statusFilter === st
                        ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] font-medium'
                        : 'border-transparent bg-[var(--xq-bg-canvas)] text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                    }`}
                  >
                    {st === 'all' ? '全部状态' : STATUS_LABEL[st]?.label ?? st}
                  </button>
                ))}
                {hasFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('all');
                      setChannelFilter('all');
                      setQueryInput('');
                      setDebouncedQuery('');
                      setPage(1);
                    }}
                    className="min-h-[30px] px-2 text-xs text-[var(--xq-text-muted)] hover:text-[var(--xq-accent)] cursor-pointer"
                  >
                    重置筛选
                  </button>
                )}
              </div>

              <span className="font-mono-num text-xs text-[var(--xq-text-muted)]">
                共匹配 {total} 笔订单
                {totalPages > 1 ? ` · 第 ${page}/${totalPages} 页` : ''}
              </span>
            </div>
          </section>

          {error && (
            <div className="p-3 rounded-xl border border-[var(--xq-crimson)]/35 bg-[var(--xq-crimson-soft)] text-xs text-[var(--xq-crimson)]">
              {error}
            </div>
          )}

          {/* Desktop Table */}
          <div className="hidden md:block rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-x-auto">
            {loading && orders.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--xq-text-muted)] flex items-center justify-center gap-2">
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>加载订单流水中…</span>
              </div>
            ) : orders.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--xq-text-muted)]">
                暂无匹配订单记录
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                    <th className="px-4 py-3 font-medium">商户订单号 / 口令</th>
                    <th className="px-4 py-3 font-medium">用户</th>
                    <th className="px-4 py-3 font-medium">套餐 / 渠道</th>
                    <th className="px-4 py-3 font-medium">实付金额</th>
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
                          <div className="flex items-center gap-1.5 font-mono-num text-[var(--xq-text-primary)]">
                            <span>{order.outTradeNo}</span>
                            <button
                              type="button"
                              onClick={() => void handleCopy(order.outTradeNo)}
                              aria-label="复制商户订单号"
                              className="rounded p-0.5 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
                            >
                              {copiedTradeNo === order.outTradeNo ? (
                                <Check className="h-3 w-3 text-[var(--xq-jade)]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                          <div className="text-[11px] text-[var(--xq-text-muted)] mt-0.5">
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
                            {formatChannel(order.channel)} · {order.planCode}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono-num">
                          <div className="font-semibold text-[var(--xq-text-primary)]">¥{order.amountYuan}</div>
                          {order.couponCode && (
                            <div className="text-[11px] text-[var(--xq-jade)]">
                              券 {order.couponCode}
                              {order.discountCents ? ` (-¥${(order.discountCents / 100).toFixed(2)})` : ''}
                            </div>
                          )}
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

          {/* Mobile Card List */}
          <div className="md:hidden space-y-2.5">
            {loading && orders.length === 0 ? (
              <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] py-10 text-center text-xs text-[var(--xq-text-muted)]">
                加载订单流水中…
              </div>
            ) : orders.length === 0 ? (
              <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] py-10 text-center text-xs text-[var(--xq-text-muted)]">
                暂无匹配订单记录
              </div>
            ) : (
              orders.map((order) => {
                const badge = STATUS_LABEL[order.status] ?? {
                  label: order.status,
                  cls: 'bg-[var(--xq-bg-subtle)] text-[var(--xq-text-muted)] border-[var(--xq-border)]',
                };
                return (
                  <article
                    key={order.orderId}
                    className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--xq-text-primary)] truncate">
                          {order.skuName} · {formatChannel(order.channel)}
                        </div>
                        <button
                          type="button"
                          onClick={() => onInspectUser(order.userId)}
                          className="mt-0.5 text-[var(--xq-accent)] hover:underline font-medium"
                        >
                          {order.userNickname}
                        </button>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono-num text-sm font-semibold text-[var(--xq-text-primary)]">
                          ¥{order.amountYuan}
                        </div>
                        <span className={`mt-1 inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium border ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                    </div>
                    <div className="font-mono-num text-[11px] text-[var(--xq-text-muted)] break-all">
                      单号：{order.outTradeNo}
                      {order.couponCode ? ` · 券 ${order.couponCode}` : ''}
                    </div>
                    <div className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                      创：{formatTime(order.createdAt)} · 核：{formatTime(order.paidAt)}
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Pagination */}
          {(total > PAGE_SIZE || page > 1) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-4 py-2.5 text-xs">
              <span className="font-mono-num text-[var(--xq-text-muted)]">
                第 {page} / {totalPages} 页 · 共 {total} 笔（每页 {PAGE_SIZE} 条）
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-xs text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>上一页</span>
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-2.5 text-xs text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 cursor-pointer"
                >
                  <span>下一页</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
