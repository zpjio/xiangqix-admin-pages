import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { formatDateTime } from '../lib/format';
import type { AdminApiClient } from '../services/adminApi';
import type { DownloadStats } from '../types/admin';
import { DownloadChannelView } from './DownloadChannelView';

interface DownloadStatsViewProps {
  api: AdminApiClient;
  refreshSignal: number;
}

const WINDOW_OPTIONS = [7, 30, 90, 365] as const;

const PLATFORM_ROWS: { id: string; label: string }[] = [
  { id: 'macos', label: 'macOS' },
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
  { id: 'other', label: '其他' },
];

function fileNameOf(key: string): string {
  return key.split('/').pop() || key;
}

function percentOf(count: number, total: number): string {
  if (total <= 0) return '0.0';
  return ((count / total) * 100).toFixed(1);
}

export function DownloadStatsView({ api, refreshSignal }: DownloadStatsViewProps) {
  const [days, setDays] = useState<number>(30);
  const [stats, setStats] = useState<DownloadStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDownloadStats(days);
      setStats(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载下载统计失败');
    } finally {
      setLoading(false);
    }
  }, [api, days]);

  useEffect(() => {
    loadStats();
  }, [loadStats, refreshSignal]);

  const byDay = stats?.byDay ?? [];
  const maxDayCount = useMemo(
    () => byDay.reduce((max, d) => Math.max(max, d.count), 0),
    [byDay],
  );
  const platformCount = useMemo(() => {
    const map = new Map<string, number>();
    (stats?.byPlatform ?? []).forEach((p) => map.set(p.platform, p.count));
    return map;
  }, [stats]);

  const total = stats?.total ?? 0;
  const busy = loading && !stats;

  return (
    <div className="space-y-4">
      {/* 下载通道切换开关 */}
      <DownloadChannelView api={api} refreshSignal={refreshSignal} />

      {/* 窗口选择 */}
      <section
        aria-label="下载统计筛选"
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5 sm:p-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[12px] text-[var(--xq-text-muted)]">统计窗口</span>
            <div
              role="group"
              aria-label="选择统计窗口天数"
              className="flex flex-wrap gap-0.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5"
            >
              {WINDOW_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={days === option}
                  onClick={() => setDays(option)}
                  className={`min-h-[32px] rounded-md px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    days === option
                      ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                      : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  近 {option} 天
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={loadStats}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>刷新数据</span>
          </button>
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-[var(--xq-text-muted)]">
          口径：GET /v1/download 且 OSS 返回 200 记一次；HEAD 预检与 206 续传不重复计数，同 IP+文件 3 秒去重。
        </p>
      </section>

      {error && (
        <div className="rounded-xl border border-[var(--xq-crimson)]/40 bg-[var(--xq-bg-surface)] p-5 text-center text-[13px] text-[var(--xq-crimson)]">
          {error}
          <button
            type="button"
            onClick={loadStats}
            className="ml-3 underline underline-offset-2 hover:no-underline"
          >
            重试
          </button>
        </div>
      )}

      {/* 汇总卡 */}
      <section
        aria-label="下载总数汇总"
        className="grid grid-cols-1 sm:grid-cols-3 gap-3"
      >
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="flex items-center gap-2 text-[12px] text-[var(--xq-text-muted)]">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>窗口内总下载次数</span>
          </div>
          <div className="font-mono-num mt-2 text-[28px] font-bold leading-none text-[var(--xq-accent)]">
            {busy ? '…' : total.toLocaleString()}
          </div>
          <div className="mt-2 text-[12px] text-[var(--xq-text-muted)]">近 {stats?.days ?? days} 天</div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="text-[12px] text-[var(--xq-text-muted)]">有下载记录的天数</div>
          <div className="font-mono-num mt-2 text-[28px] font-bold leading-none">
            {busy ? '…' : byDay.filter((d) => d.count > 0).length}
          </div>
          <div className="mt-2 text-[12px] text-[var(--xq-text-muted)]">
            覆盖 {byDay.length} 个自然日
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="text-[12px] text-[var(--xq-text-muted)]">单日峰值</div>
          <div className="font-mono-num mt-2 text-[28px] font-bold leading-none">
            {busy ? '…' : maxDayCount.toLocaleString()}
          </div>
          <div className="mt-2 text-[12px] text-[var(--xq-text-muted)]">次 / 天</div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* 近 N 天趋势：纯 CSS 条形，无图表库 */}
        <section
          aria-label="每日下载趋势"
          className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-[var(--xq-border)] px-4 py-3">
            <h2 className="text-[13px] font-semibold">每日下载趋势</h2>
            <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
              峰值 {maxDayCount} 次
            </span>
          </div>
          <div className="max-h-[360px] overflow-y-auto px-4 py-3">
            {busy ? (
              <p className="py-8 text-center text-[13px] text-[var(--xq-text-muted)]">加载下载统计中...</p>
            ) : byDay.length === 0 ? (
              <p className="py-8 text-center text-[13px] text-[var(--xq-text-muted)]">暂无趋势数据</p>
            ) : (
              <div className="space-y-1.5" role="img" aria-label="按天下载次数条形图">
                {byDay.map((d) => (
                  <div key={d.day} className="flex items-center gap-2">
                    <span className="font-mono-num w-[76px] shrink-0 text-[11px] text-[var(--xq-text-muted)]">
                      {d.day}
                    </span>
                    <div className="h-3 flex-1 overflow-hidden rounded-sm bg-[var(--xq-bg-elevated)]">
                      <div
                        className="h-full rounded-sm bg-[var(--xq-accent-bg)] transition-[width] duration-300"
                        style={{ width: maxDayCount > 0 ? `${(d.count / maxDayCount) * 100}%` : '0%' }}
                      />
                    </div>
                    <span className="font-mono-num w-[42px] shrink-0 text-right text-[11px] text-[var(--xq-text-secondary)]">
                      {d.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 平台分布 */}
        <section
          aria-label="下载平台分布"
          className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-[var(--xq-border)] px-4 py-3">
            <h2 className="text-[13px] font-semibold">平台分布</h2>
            <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
              合计 {total} 次
            </span>
          </div>
          <div className="divide-y divide-[var(--xq-border)]">
            {PLATFORM_ROWS.map((row) => {
              const count = platformCount.get(row.id) ?? 0;
              const pct = percentOf(count, total);
              return (
                <div key={row.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3 text-[12px]">
                    <span className="font-medium">{row.label}</span>
                    <span className="font-mono-num text-[var(--xq-text-muted)]">
                      {count} 次 · {pct}%
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-sm bg-[var(--xq-bg-elevated)]">
                    <div
                      className="h-full rounded-sm bg-[var(--xq-jade)] transition-[width] duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="border-t border-[var(--xq-border)] px-4 py-3 text-[12px] leading-relaxed text-[var(--xq-text-muted)]">
            平台由 User-Agent 推断；桌面端自定义 UA 无系统信息时按安装包扩展名兜底。
          </p>
        </section>
      </div>

      {/* 按文件聚合 */}
      <section
        aria-label="按文件聚合下载次数"
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-[var(--xq-border)] px-4 py-3">
          <h2 className="text-[13px] font-semibold">按文件聚合</h2>
          <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
            Top {stats?.byFile.length ?? 0}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/50 text-[12px] text-[var(--xq-text-muted)] whitespace-nowrap">
                <th className="py-2.5 px-4 text-left font-medium">文件名</th>
                <th className="py-2.5 px-3 text-left font-medium">完整 object key</th>
                <th className="py-2.5 px-3 text-right font-medium">次数</th>
                <th className="py-2.5 px-4 text-right font-medium">最近下载</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--xq-border)]">
              {busy ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-[var(--xq-text-muted)]">
                    加载下载统计中...
                  </td>
                </tr>
              ) : (stats?.byFile.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-[var(--xq-text-muted)]">
                    窗口内暂无下载记录
                  </td>
                </tr>
              ) : (
                stats?.byFile.map((item) => (
                  <tr key={item.fileKey} className="hover:bg-[var(--xq-bg-elevated)]/40">
                    <td className="py-2.5 px-4 font-medium whitespace-nowrap">
                      {fileNameOf(item.fileKey)}
                    </td>
                    <td className="font-mono-num py-2.5 px-3 text-[12px] text-[var(--xq-text-muted)] max-w-[420px] truncate">
                      {item.fileKey}
                    </td>
                    <td className="font-mono-num py-2.5 px-3 text-right font-semibold text-[var(--xq-accent)]">
                      {item.count}
                    </td>
                    <td className="font-mono-num py-2.5 px-4 text-right text-[12px] text-[var(--xq-text-muted)] whitespace-nowrap">
                      {formatDateTime(item.lastAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
