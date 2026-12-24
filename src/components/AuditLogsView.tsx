import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { classifyAuditCategory, classifyAuditRisk } from '../lib/adminLogic';
import { formatDateTime, truncateId } from '../lib/format';
import type { AdminApiClient } from '../services/adminApi';
import type { AuditCategory, AuditLogEntry, ToastItem } from '../types/admin';

interface AuditLogsViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  initialAnomaliesOnly?: boolean;
  onClearInitialAnomalies?: () => void;
  initialQuery?: string;
  onClearInitialQuery?: () => void;
  onInspectUser: (userId: string) => void;
  onNotify?: (message: string, tone?: ToastItem['tone']) => void;
}

const PAGE_SIZE = 50;

const CATEGORY_OPTIONS: { id: AuditCategory; label: string }[] = [
  { id: 'all', label: '全部动作' },
  { id: 'auth', label: '登录鉴权' },
  { id: 'entitlement', label: '会员权益' },
  { id: 'billing', label: '订单与商业化' },
  { id: 'risk', label: '账号风控' },
  { id: 'redeem', label: '兑换码' },
  { id: 'messages', label: '消息推送' },
  { id: 'content', label: '内容发布' },
  { id: 'sync', label: '云数据' },
];

const CATEGORY_LABEL_MAP: Record<Exclude<AuditCategory, 'all'>, string> = {
  auth: '登录鉴权',
  entitlement: '会员权益',
  billing: '商业化',
  risk: '账号风控',
  redeem: '兑换码',
  messages: '消息推送',
  content: '内容发布',
  sync: '云数据',
};

export function AuditLogsView({
  api,
  refreshSignal,
  initialAnomaliesOnly = false,
  onClearInitialAnomalies,
  initialQuery = '',
  onClearInitialQuery,
  onInspectUser,
  onNotify,
}: AuditLogsViewProps) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [anomalyCount, setAnomalyCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [category, setCategory] = useState<AuditCategory>('all');
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery.trim());
  const [anomaliesOnly, setAnomaliesOnly] = useState(initialAnomaliesOnly);
  const [page, setPage] = useState(1);

  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  useEffect(() => {
    if (initialAnomaliesOnly) {
      setAnomaliesOnly(true);
      setPage(1);
      onClearInitialAnomalies?.();
    }
  }, [initialAnomaliesOnly, onClearInitialAnomalies]);

  useEffect(() => {
    if (initialQuery) {
      setQueryInput(initialQuery);
      setDebouncedQuery(initialQuery.trim());
      setPage(1);
      onClearInitialQuery?.();
    }
  }, [initialQuery, onClearInitialQuery]);

  useEffect(() => {
    setPage(1);
  }, [category, debouncedQuery, anomaliesOnly]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAuditLogs({
        q: debouncedQuery || undefined,
        category: category === 'all' ? undefined : category,
        anomaliesOnly: anomaliesOnly || undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      });
      const rows = res.logs || [];
      setLogs(rows);
      setTotal(typeof res.total === 'number' ? res.total : rows.length);
      setAnomalyCount(
        typeof res.anomalyCount === 'number'
          ? res.anomalyCount
          : rows.filter((l) => classifyAuditRisk(l.action) !== 'normal').length,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载安全审计日志失败');
    } finally {
      setLoading(false);
    }
  }, [api, category, debouncedQuery, anomaliesOnly, page]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs, refreshSignal]);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify?.(`已复制${label}`, 'success');
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1600);
    } catch {
      onNotify?.('复制失败，请手动复制', 'error');
    }
  };

  const renderSeverity = (action: string) => {
    const level = classifyAuditRisk(action);
    if (level === 'anomaly') {
      return <span className="text-[12px] font-semibold text-[var(--xq-crimson)]">异常拦截</span>;
    }
    if (level === 'sensitive') {
      return <span className="text-[12px] font-semibold text-[var(--xq-amber)]">高危变更</span>;
    }
    return <span className="text-[12px] text-[var(--xq-text-muted)]">常规操作</span>;
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(total, page * PAGE_SIZE);
  const hasActiveFilters = category !== 'all' || anomaliesOnly || Boolean(queryInput.trim());

  const resetFilters = () => {
    setCategory('all');
    setAnomaliesOnly(false);
    setQueryInput('');
    setDebouncedQuery('');
    setPage(1);
  };

  return (
    <div className="space-y-4">
      {/* Multi-dimensional Server-Side Filter Bar */}
      <section
        aria-label="安全审计日志筛选"
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--xq-text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              aria-label="按来源 IP、用户 UUID、动作、ID 或详情搜索审计日志"
              placeholder="全库搜索来源 IP / 用户 UUID / Action / 日志 ID / 详情 JSON..."
              className="font-mono-num w-full min-h-[42px] md:min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-9 pr-8 py-2 text-[13px]"
            />
            {queryInput && (
              <button
                type="button"
                onClick={() => {
                  setQueryInput('');
                  setDebouncedQuery('');
                }}
                aria-label="清空搜索"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-pressed={anomaliesOnly}
              onClick={() => setAnomaliesOnly((v) => !v)}
              className={`min-h-[42px] md:min-h-[38px] inline-flex items-center justify-center gap-2 rounded-lg border px-3.5 text-[12px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                anomaliesOnly
                  ? 'border-[var(--xq-crimson)] bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
                  : 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-crimson)]/60'
              }`}
            >
              <ShieldAlert className="h-4 w-4" />
              <span>仅看异常与高危（{anomalyCount.toLocaleString()}）</span>
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => void loadLogs()}
              title="刷新审计日志"
              className="min-h-[42px] md:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">刷新</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="按审计分类筛选"
            className="flex flex-wrap gap-1 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5"
          >
            {CATEGORY_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`min-h-[32px] rounded-md px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  category === c.id
                    ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                    : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 font-mono-num text-[12px] text-[var(--xq-text-muted)]">
            <span>
              共 {total.toLocaleString()} 条（当前 {rangeStart}–{rangeEnd}）
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-[var(--xq-accent)] hover:underline cursor-pointer"
              >
                重置筛选
              </button>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-[var(--xq-crimson)]/40 bg-[var(--xq-bg-surface)] p-5 text-center text-[13px] text-[var(--xq-crimson)]">
          {error}
        </div>
      )}

      {/* Desktop / Tablet Table */}
      {!error && (
        <section
          aria-label="安全审计日志表格"
          className="hidden md:block rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden"
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/50 text-[12px] text-[var(--xq-text-muted)] whitespace-nowrap">
                  <th className="py-2.5 px-4 text-left font-medium">ID</th>
                  <th className="py-2.5 px-3 text-left font-medium">时间</th>
                  <th className="py-2.5 px-3 text-left font-medium">风险 / 分类</th>
                  <th className="py-2.5 px-3 text-left font-medium">执行者 / 动作</th>
                  <th className="py-2.5 px-3 text-left font-medium">目标用户 UUID</th>
                  <th className="py-2.5 px-3 text-left font-medium">来源 IP</th>
                  <th className="py-2.5 px-4 text-right font-medium">详情</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--xq-border)]">
                {loading && logs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[var(--xq-text-muted)]">
                      加载审计日志中...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-[var(--xq-text-muted)]">
                      暂无符合当前筛选条件的审计日志
                    </td>
                  </tr>
                ) : (
                  logs.map((l) => {
                    const risk = classifyAuditRisk(l.action);
                    const cat = classifyAuditCategory(l.action);
                    const ip = l.ip || String(l.detail?.clientIp || '');
                    const isExpanded = expandedIds.has(l.id);
                    const jsonText = JSON.stringify(l.detail, null, 2);
                    return (
                      <tr
                        key={l.id}
                        className={
                          risk === 'anomaly'
                            ? 'bg-[var(--xq-crimson-soft)]/55'
                            : 'hover:bg-[var(--xq-bg-elevated)]/40'
                        }
                      >
                        <td className="py-2.5 px-4 font-mono-num text-[12px] text-[var(--xq-text-muted)] align-top whitespace-nowrap">
                          #{l.id}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-text-muted)] whitespace-nowrap align-top">
                          {formatDateTime(l.createdAt)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap align-top">
                          <div>{renderSeverity(l.action)}</div>
                          <div className="mt-0.5 text-[11px] text-[var(--xq-text-muted)]">
                            {CATEGORY_LABEL_MAP[cat]}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <button
                            type="button"
                            onClick={() => setQueryInput(l.action)}
                            title={`按动作 ${l.action} 筛选`}
                            className="font-mono-num font-semibold text-[var(--xq-text-primary)] hover:text-[var(--xq-accent)] hover:underline text-left cursor-pointer"
                          >
                            {l.action}
                          </button>
                          <div className="text-[11px] text-[var(--xq-text-muted)]">
                            actor: {l.actor}
                          </div>
                          {isExpanded && (
                            <div className="mt-2 relative max-w-lg">
                              <pre className="font-mono-num rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-2.5 pr-16 text-[11px] whitespace-pre-wrap break-all">
                                {jsonText}
                              </pre>
                              <button
                                type="button"
                                onClick={() => void handleCopy(`json-${l.id}`, jsonText, 'JSON 详情')}
                                className="absolute right-2 top-2 inline-flex items-center gap-1 rounded border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2 py-0.5 text-[10px] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] cursor-pointer"
                              >
                                {copiedKey === `json-${l.id}` ? (
                                  <>
                                    <Check className="h-3 w-3 text-[var(--xq-jade)]" />
                                    <span>已复制</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3 w-3" />
                                    <span>复制</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px] align-top whitespace-nowrap">
                          {l.userId ? (
                            <button
                              type="button"
                              onClick={() => onInspectUser(l.userId!)}
                              className="text-[var(--xq-celadon)] hover:underline text-left cursor-pointer"
                              title={`打开用户 ${l.userId} 档案`}
                            >
                              {truncateId(l.userId, 10, 4)}
                            </button>
                          ) : (
                            <span className="text-[var(--xq-text-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px] align-top whitespace-nowrap">
                          {ip ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setQueryInput(ip)}
                                className="text-[var(--xq-text-primary)] hover:text-[var(--xq-accent)] hover:underline cursor-pointer"
                                title={`按来源 IP ${ip} 筛选`}
                              >
                                {ip}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCopy(`ip-${l.id}`, ip, 'IP 地址')}
                                aria-label={`复制 IP ${ip}`}
                                className="text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
                              >
                                {copiedKey === `ip-${l.id}` ? (
                                  <Check className="h-3 w-3 text-[var(--xq-jade)]" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[var(--xq-text-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right align-top">
                          <button
                            type="button"
                            onClick={() => toggleExpand(l.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-border)] px-2.5 py-1 text-[12px] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] whitespace-nowrap cursor-pointer"
                          >
                            <span>{isExpanded ? '收起' : 'JSON'}</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Mobile Cards (< md) */}
      {!error && (
        <section aria-label="安全审计日志卡片列表" className="md:hidden space-y-2.5">
          {loading && logs.length === 0 ? (
            <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] py-10 text-center text-[13px] text-[var(--xq-text-muted)]">
              加载审计日志中...
            </div>
          ) : logs.length === 0 ? (
            <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] py-10 text-center text-[13px] text-[var(--xq-text-muted)]">
              暂无符合当前筛选条件的审计日志
            </div>
          ) : (
            logs.map((l) => {
              const risk = classifyAuditRisk(l.action);
              const cat = classifyAuditCategory(l.action);
              const ip = l.ip || String(l.detail?.clientIp || '');
              const isExpanded = expandedIds.has(l.id);
              const jsonText = JSON.stringify(l.detail, null, 2);
              return (
                <article
                  key={l.id}
                  className={`rounded-xl border p-4 space-y-2 ${
                    risk === 'anomaly'
                      ? 'border-[var(--xq-crimson)]/45 bg-[var(--xq-crimson-soft)]/50'
                      : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {renderSeverity(l.action)}
                      <span className="font-mono-num text-[13px] font-semibold text-[var(--xq-text-primary)] truncate">
                        {l.action}
                      </span>
                    </div>
                    <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)] shrink-0">
                      #{l.id}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                    <span>{formatDateTime(l.createdAt)}</span>
                    <span>·</span>
                    <span>{CATEGORY_LABEL_MAP[cat]}</span>
                    <span>·</span>
                    <span>actor {l.actor}</span>
                    {ip && (
                      <>
                        <span>·</span>
                        <button
                          type="button"
                          onClick={() => setQueryInput(ip)}
                          className="text-[var(--xq-text-primary)] underline decoration-dotted cursor-pointer"
                        >
                          IP {ip}
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {l.userId ? (
                      <button
                        type="button"
                        onClick={() => onInspectUser(l.userId!)}
                        className="font-mono-num text-[12px] text-[var(--xq-celadon)] cursor-pointer"
                      >
                        用户 {truncateId(l.userId, 10, 4)}
                      </button>
                    ) : (
                      <span className="text-[11px] text-[var(--xq-text-muted)]">系统级事件</span>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleExpand(l.id)}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-elevated)] px-3 text-[12px] cursor-pointer"
                    >
                      <span>{isExpanded ? '收起 JSON' : '展开详情'}</span>
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="relative">
                      <pre className="font-mono-num rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3 text-[11px] whitespace-pre-wrap break-all">
                        {jsonText}
                      </pre>
                      <button
                        type="button"
                        onClick={() => void handleCopy(`m-json-${l.id}`, jsonText, 'JSON 详情')}
                        className="mt-1.5 inline-flex items-center gap-1 rounded border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2.5 py-1 text-[11px] text-[var(--xq-text-secondary)] cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                        <span>{copiedKey === `m-json-${l.id}` ? '已复制' : '复制 JSON'}</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      )}

      {/* Server-side Pagination */}
      {!error && total > PAGE_SIZE && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-4 py-3 text-[12px]">
          <span className="font-mono-num text-[var(--xq-text-muted)]">
            第 {page} / {totalPages} 页 · 共 {total.toLocaleString()} 条
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>上一页</span>
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] disabled:opacity-40 cursor-pointer"
            >
              <span>下一页</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
