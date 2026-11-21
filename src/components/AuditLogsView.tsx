import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search, ShieldAlert, X } from 'lucide-react';
import { classifyAuditRisk, filterAuditLogs } from '../lib/adminLogic';
import { formatDateTime, truncateId } from '../lib/format';
import type { AdminApiClient } from '../services/adminApi';
import type { AuditCategory, AuditLogEntry } from '../types/admin';

interface AuditLogsViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  initialAnomaliesOnly?: boolean;
  onClearInitialAnomalies?: () => void;
  onInspectUser: (userId: string) => void;
}

const CATEGORY_OPTIONS: { id: AuditCategory; label: string }[] = [
  { id: 'all', label: '全部动作' },
  { id: 'auth', label: '登录鉴权' },
  { id: 'entitlement', label: '会员权益' },
  { id: 'risk', label: '账号风控' },
  { id: 'redeem', label: '兑换码' },
  { id: 'sync', label: '云数据' },
  { id: 'content', label: '内容发布' },
];

export function AuditLogsView({
  api,
  refreshSignal,
  initialAnomaliesOnly = false,
  onClearInitialAnomalies,
  onInspectUser,
}: AuditLogsViewProps) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [category, setCategory] = useState<AuditCategory>('all');
  const [query, setQuery] = useState('');
  const [anomaliesOnly, setAnomaliesOnly] = useState(initialAnomaliesOnly);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  useEffect(() => {
    if (initialAnomaliesOnly) {
      setAnomaliesOnly(true);
      onClearInitialAnomalies?.();
    }
  }, [initialAnomaliesOnly, onClearInitialAnomalies]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAuditLogs(120);
      setLogs(res.logs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载安全审计日志失败');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs, refreshSignal]);

  const filtered = useMemo(
    () => filterAuditLogs(logs, { category, query, anomaliesOnly }),
    [logs, category, query, anomaliesOnly],
  );

  const anomalyCount = useMemo(
    () => logs.filter((l) => classifyAuditRisk(l.action) !== 'normal').length,
    [logs],
  );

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

  return (
    <div className="space-y-4">
      {/* Multi-dimensional Filter Bar */}
      <section
        aria-label="安全审计日志筛选"
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--xq-text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="按来源 IP、用户 UUID、动作或详情搜索审计日志"
              placeholder="搜索来源 IP / 目标用户 UUID / Action / 详情..."
              className="font-mono-num w-full min-h-[42px] md:min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-9 pr-8 py-2 text-[13px]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="清空搜索"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            aria-pressed={anomaliesOnly}
            onClick={() => setAnomaliesOnly((v) => !v)}
            className={`min-h-[42px] md:min-h-[38px] inline-flex items-center justify-center gap-2 rounded-lg border px-3.5 text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
              anomaliesOnly
                ? 'border-[var(--xq-crimson)] bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]'
                : 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-crimson)]/60'
            }`}
          >
            <ShieldAlert className="h-4 w-4" />
            <span>仅看异常与高危事件（{anomalyCount}）</span>
          </button>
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
                className={`min-h-[32px] rounded-md px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                  category === c.id
                    ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                    : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
            展示 {filtered.length} / {logs.length} 条 · 点击 IP 可按同源下钻
          </span>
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
                  <th className="py-2.5 px-3 text-left font-medium">风险级别</th>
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
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-[var(--xq-text-muted)]">
                      暂无符合当前筛选条件的审计日志
                    </td>
                  </tr>
                ) : (
                  filtered.map((l) => {
                    const risk = classifyAuditRisk(l.action);
                    const ip = l.ip || String(l.detail?.clientIp || '');
                    const isExpanded = expandedId === l.id;
                    return (
                      <tr
                        key={l.id}
                        className={
                          risk === 'anomaly'
                            ? 'bg-[var(--xq-crimson-soft)]/55'
                            : 'hover:bg-[var(--xq-bg-elevated)]/40'
                        }
                      >
                        <td className="py-2.5 px-4 font-mono-num text-[12px] text-[var(--xq-text-muted)] align-top">
                          #{l.id}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-text-muted)] whitespace-nowrap align-top">
                          {formatDateTime(l.createdAt)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap align-top">
                          {renderSeverity(l.action)}
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <div className="font-mono-num font-semibold text-[var(--xq-text-primary)]">
                            {l.action}
                          </div>
                          <div className="text-[11px] text-[var(--xq-text-muted)]">
                            actor: {l.actor}
                          </div>
                          {isExpanded && (
                            <pre className="mt-2 font-mono-num rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-2.5 text-[11px] whitespace-pre-wrap break-all max-w-lg">
                              {JSON.stringify(l.detail, null, 2)}
                            </pre>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px] align-top">
                          {l.userId ? (
                            <button
                              type="button"
                              onClick={() => onInspectUser(l.userId!)}
                              className="text-[var(--xq-celadon)] hover:underline text-left"
                              title={`打开用户 ${l.userId} 档案`}
                            >
                              {truncateId(l.userId, 10, 4)}
                            </button>
                          ) : (
                            <span className="text-[var(--xq-text-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px] align-top">
                          {ip ? (
                            <button
                              type="button"
                              onClick={() => setQuery(ip)}
                              className="text-[var(--xq-text-primary)] hover:text-[var(--xq-accent)] hover:underline"
                              title={`按来源 IP ${ip} 筛选`}
                            >
                              {ip}
                            </button>
                          ) : (
                            <span className="text-[var(--xq-text-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right align-top">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : l.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-border)] px-2.5 py-1 text-[12px] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] whitespace-nowrap"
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
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] py-10 text-center text-[13px] text-[var(--xq-text-muted)]">
              暂无符合当前筛选条件的审计日志
            </div>
          ) : (
            filtered.map((l) => {
              const risk = classifyAuditRisk(l.action);
              const ip = l.ip || String(l.detail?.clientIp || '');
              const isExpanded = expandedId === l.id;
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
                    <span>actor {l.actor}</span>
                    {ip && (
                      <>
                        <span>·</span>
                        <button
                          type="button"
                          onClick={() => setQuery(ip)}
                          className="text-[var(--xq-text-primary)] underline decoration-dotted"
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
                        className="font-mono-num text-[12px] text-[var(--xq-celadon)]"
                      >
                        用户 {truncateId(l.userId, 10, 4)}
                      </button>
                    ) : (
                      <span className="text-[11px] text-[var(--xq-text-muted)]">系统级事件</span>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : l.id)}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-elevated)] px-3 text-[12px]"
                    >
                      <span>{isExpanded ? '收起 JSON' : '展开详情'}</span>
                    </button>
                  </div>

                  {isExpanded && (
                    <pre className="font-mono-num rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3 text-[11px] whitespace-pre-wrap break-all">
                      {JSON.stringify(l.detail, null, 2)}
                    </pre>
                  )}
                </article>
              );
            })
          )}
        </section>
      )}
    </div>
  );
}
