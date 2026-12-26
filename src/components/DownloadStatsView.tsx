import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Globe,
  HelpCircle,
  Layers,
  Search,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { formatDateTime } from '../lib/format';
import type { AdminApiClient } from '../services/adminApi';
import type {
  DownloadCategory,
  DownloadDayStat,
  DownloadFileStat,
  DownloadStats,
  ToastItem,
} from '../types/admin';
import { DownloadChannelView } from './DownloadChannelView';

interface DownloadStatsViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  onNotify?: (message: string, tone?: ToastItem['tone']) => void;
}

const WINDOW_OPTIONS = [7, 30, 90, 365] as const;

const CATEGORY_OPTIONS: { id: DownloadCategory; label: string }[] = [
  { id: 'installers', label: '安装包' },
  { id: 'weights', label: 'AI 权重' },
  { id: 'all', label: '全部对象' },
];

type TrendPlatformFilter = 'all' | 'windows' | 'macos' | 'linux' | 'other';

const PLATFORM_SERIES: {
  id: 'windows' | 'macos' | 'linux' | 'other';
  label: string;
  shortLabel: string;
  fill: string;
  dotClass: string;
}[] = [
  { id: 'windows', label: 'Windows', shortLabel: 'Win', fill: '#0ea5e9', dotClass: 'bg-sky-500' },
  {
    id: 'macos',
    label: 'macOS',
    shortLabel: 'macOS',
    fill: 'var(--xq-accent-bg)',
    dotClass: 'bg-[var(--xq-accent-bg)]',
  },
  { id: 'linux', label: 'Linux', shortLabel: 'Linux', fill: 'var(--xq-jade)', dotClass: 'bg-[var(--xq-jade)]' },
  {
    id: 'other',
    label: '其他',
    shortLabel: '其他',
    fill: 'var(--xq-text-muted)',
    dotClass: 'bg-[var(--xq-text-muted)]',
  },
];

function bucketPlatformCounts(
  byPlatform?: Record<string, number>,
): Record<'windows' | 'macos' | 'linux' | 'other', number> {
  const buckets = { windows: 0, macos: 0, linux: 0, other: 0 };
  if (!byPlatform) return buckets;
  for (const [key, value] of Object.entries(byPlatform)) {
    const n = Number(value) || 0;
    if (key === 'windows' || key === 'macos' || key === 'linux' || key === 'other') {
      buckets[key] += n;
    } else {
      buckets.other += n;
    }
  }
  return buckets;
}

const PLATFORM_ROWS: { id: string; label: string; barClass: string }[] = [
  { id: 'windows', label: 'Windows', barClass: 'bg-sky-500' },
  { id: 'macos', label: 'macOS', barClass: 'bg-[var(--xq-accent-bg)]' },
  { id: 'linux', label: 'Linux', barClass: 'bg-[var(--xq-jade)]' },
  { id: 'other', label: '其他', barClass: 'bg-[var(--xq-text-muted)]/60' },
];

const SOURCE_ROWS: { id: string; label: string; hint: string; barClass: string }[] = [
  { id: 'website', label: '官网下载', hint: 'xiangqix.com', barClass: 'bg-[var(--xq-accent-bg)]' },
  { id: 'desktop', label: '桌面端更新', hint: '应用内升级', barClass: 'bg-[var(--xq-jade)]' },
  { id: 'cdn', label: 'CDN 加速', hint: '302 跳转', barClass: 'bg-amber-500' },
  { id: 'other', label: '直链 / 其他', hint: '无 Referer 或外部引用', barClass: 'bg-[var(--xq-text-muted)]/60' },
];

function fileNameOf(key: string): string {
  return key.split('/').pop() || key;
}

function versionOfKey(key: string): string {
  if (key.startsWith('dl/')) {
    const parts = key.split('/');
    if (parts.length >= 3 && parts[1]) return parts[1];
  }
  if (key.startsWith('xqnn/')) {
    const parts = key.split('/');
    if (parts.length >= 3 && parts[1]) return parts[1];
  }
  return '其他';
}

function percentNum(count: number, total: number): number {
  if (total <= 0) return 0;
  return (count / total) * 100;
}

function percentStr(count: number, total: number): string {
  return percentNum(count, total).toFixed(1);
}

function shortDayLabel(day: string): string {
  // YYYY-MM-DD -> MM-DD
  return day.length >= 10 ? day.slice(5) : day;
}

interface VersionGroup {
  version: string;
  count: number;
  lastAt: number;
  files: DownloadFileStat[];
}

export function DownloadStatsView({
  api,
  refreshSignal,
  onNotify,
}: DownloadStatsViewProps) {
  const [days, setDays] = useState<number>(30);
  const [category, setCategory] = useState<DownloadCategory>('installers');
  const [stats, setStats] = useState<DownloadStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);
  const [trendPlatform, setTrendPlatform] = useState<TrendPlatformFilter>('all');
  const [fileQuery, setFileQuery] = useState('');
  const [expandedVersions, setExpandedVersions] = useState<Record<string, boolean>>({});

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDownloadStats(days, category);
      setStats(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载下载统计失败');
    } finally {
      setLoading(false);
    }
  }, [api, days, category]);

  useEffect(() => {
    loadStats();
  }, [loadStats, refreshSignal]);

  const byDay = stats?.byDay ?? [];
  const total = stats?.total ?? 0;
  const uniqueIps = stats?.uniqueIps ?? 0;
  const today = stats?.today ?? 0;
  const yesterday = stats?.yesterday ?? 0;
  const busy = loading && !stats;

  const dayCountForChart = useCallback(
    (d: DownloadDayStat): number => {
      if (trendPlatform === 'all') return d.count;
      return bucketPlatformCounts(d.byPlatform)[trendPlatform];
    },
    [trendPlatform],
  );

  const chartMaxDayCount = useMemo(
    () => byDay.reduce((max, d) => Math.max(max, dayCountForChart(d)), 0),
    [byDay, dayCountForChart],
  );
  const chartPeakDay = useMemo(
    () =>
      byDay.reduce<{ day: string; count: number } | null>((best, d) => {
        const val = dayCountForChart(d);
        if (!best || val > best.count) return { day: d.day, count: val };
        return best;
      }, null),
    [byDay, dayCountForChart],
  );
  const selectedPlatformMeta = useMemo(
    () =>
      trendPlatform === 'all'
        ? null
        : PLATFORM_SERIES.find((p) => p.id === trendPlatform) ?? null,
    [trendPlatform],
  );
  const maxDayCount = useMemo(
    () => byDay.reduce((max, d) => Math.max(max, d.count), 0),
    [byDay],
  );
  const avgPerDay = useMemo(
    () => (byDay.length > 0 ? total / byDay.length : 0),
    [total, byDay.length],
  );
  const todayDeltaPct = useMemo(() => {
    if (yesterday <= 0) return today > 0 ? 100 : 0;
    return Math.round(((today - yesterday) / yesterday) * 100);
  }, [today, yesterday]);

  const platformCount = useMemo(() => {
    const map = new Map<string, number>();
    (stats?.byPlatform ?? []).forEach((p) => map.set(p.platform, p.count));
    return map;
  }, [stats]);

  const sourceCount = useMemo(() => {
    const map = new Map<string, number>();
    (stats?.bySource ?? []).forEach((s) => map.set(s.source, s.count));
    return map;
  }, [stats]);

  const filteredFiles = useMemo(() => {
    const q = fileQuery.trim().toLowerCase();
    const list = stats?.byFile ?? [];
    if (!q) return list;
    return list.filter((f) => f.fileKey.toLowerCase().includes(q));
  }, [stats, fileQuery]);

  const versionGroups = useMemo<VersionGroup[]>(() => {
    const map = new Map<string, VersionGroup>();
    for (const f of filteredFiles) {
      const ver = versionOfKey(f.fileKey);
      const existing = map.get(ver);
      if (existing) {
        existing.count += f.count;
        existing.lastAt = Math.max(existing.lastAt, f.lastAt);
        existing.files.push(f);
      } else {
        map.set(ver, {
          version: ver,
          count: f.count,
          lastAt: f.lastAt,
          files: [f],
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [filteredFiles]);

  // 默认展开前 2 个最高下载量版本
  useEffect(() => {
    if (versionGroups.length === 0) return;
    setExpandedVersions((prev) => {
      const next = { ...prev };
      versionGroups.slice(0, 2).forEach((g) => {
        if (next[g.version] === undefined) next[g.version] = true;
      });
      return next;
    });
  }, [versionGroups]);

  const globalVersionSummary = useMemo(() => {
    if (stats?.byVersion && stats.byVersion.length > 0) {
      return {
        count: stats.byVersion.length,
        topVersion: stats.byVersion[0].version,
        topCount: stats.byVersion[0].count,
      };
    }
    const map = new Map<string, number>();
    for (const f of stats?.byFile ?? []) {
      const ver = versionOfKey(f.fileKey);
      map.set(ver, (map.get(ver) ?? 0) + f.count);
    }
    const sorted = Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
    return {
      count: sorted.length,
      topVersion: sorted[0]?.[0] ?? null,
      topCount: sorted[0]?.[1] ?? 0,
    };
  }, [stats]);

  const handleExportFilesCsv = () => {
    const csvCell = (val: unknown): string => {
      const s = String(val ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['版本', '对象路径', '文件名', '下载次数', '占比(%)', '最近下载时间'];
    const rows = filteredFiles.map((f) => [
      versionOfKey(f.fileKey),
      f.fileKey,
      fileNameOf(f.fileKey),
      f.count,
      percentStr(f.count, total),
      new Date(f.lastAt).toISOString(),
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `download-stats-${category}-${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.(`已导出 ${filteredFiles.length} 条下载文件明细 CSV`, 'success');
  };

  const toggleVersion = (version: string) => {
    setExpandedVersions((prev) => ({ ...prev, [version]: !prev[version] }));
  };

  // SVG 趋势图参数
  const chartW = 860;
  const chartH = 190;
  const padL = 36;
  const padR = 12;
  const padT = 16;
  const padB = 26;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const yCeiling = Math.max(4, Math.ceil(chartMaxDayCount * 1.15));

  const xTickStep = useMemo(() => {
    const n = byDay.length;
    if (n <= 10) return 1;
    if (n <= 31) return 5;
    if (n <= 95) return 14;
    return 45;
  }, [byDay.length]);

  const hoveredPoint = hoveredDayIdx !== null ? byDay[hoveredDayIdx] ?? null : null;

  return (
    <div className="space-y-4">
      {/* 顶部：下载通道管理条 */}
      <DownloadChannelView api={api} refreshSignal={refreshSignal} onNotify={onNotify} />

      {/* 统一筛选栏：分类切换 + 窗口选择 + 口径提示 */}
      <section
        aria-label="下载统计筛选"
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3.5 py-3 sm:px-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {/* 分类分段切换 */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="下载对象分类"
              className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5"
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={category === opt.id}
                  onClick={() => setCategory(opt.id)}
                  className={`min-h-[32px] rounded-md px-3 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    category === opt.id
                      ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)] font-semibold'
                      : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <span
              title="按北京时间 (UTC+8) 完整自然日统计；ECS 直连仅在安装包流完整传输结束后计数，CDN 302 与同 IP+文件 10 分钟内失败重试合并去重；HEAD 预检与 206 续传不重复计数。"
              className="inline-flex items-center gap-1 text-[11px] text-[var(--xq-text-muted)] cursor-help select-none"
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">UTC+8 · 10 分钟去重</span>
            </span>
          </div>

          {/* 窗口天数切换 */}
          <div
            role="group"
            aria-label="选择统计窗口天数"
            className="inline-flex flex-wrap gap-0.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5 self-start sm:self-auto"
          >
            {WINDOW_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={days === option}
                onClick={() => setDays(option)}
                className={`min-h-[32px] rounded-md px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                  days === option
                    ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)] font-semibold'
                    : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                }`}
              >
                近 {option} 天
              </button>
            ))}
          </div>
        </div>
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

      {/* 4 张核心 KPI 卡片 */}
      <section aria-label="下载核心指标" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="flex items-center gap-1.5 text-[12px] text-[var(--xq-text-muted)]">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>窗口总下载量</span>
          </div>
          <div className="font-mono-num mt-2 text-[26px] font-bold leading-none text-[var(--xq-accent)]">
            {busy ? '…' : total.toLocaleString()}
          </div>
          <div className="font-mono-num mt-2 text-[11px] text-[var(--xq-text-muted)]">
            日均 {avgPerDay.toFixed(1)} · 峰值 {maxDayCount.toLocaleString()}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="flex items-center gap-1.5 text-[12px] text-[var(--xq-text-muted)]">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>独立 IP（估算 UV）</span>
          </div>
          <div className="font-mono-num mt-2 text-[26px] font-bold leading-none">
            {busy ? '…' : uniqueIps.toLocaleString()}
          </div>
          <div className="font-mono-num mt-2 text-[11px] text-[var(--xq-text-muted)]">
            {uniqueIps > 0 ? `人均 ${(total / uniqueIps).toFixed(2)} 次` : '窗口内无独立 IP'}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="flex items-center justify-between text-[12px] text-[var(--xq-text-muted)]">
            <span>今日下载</span>
            {!busy && (today > 0 || yesterday > 0) && (
              <span
                className={`font-mono-num inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  todayDeltaPct >= 0
                    ? 'bg-[var(--xq-jade)]/15 text-[var(--xq-jade)]'
                    : 'bg-[var(--xq-crimson)]/15 text-[var(--xq-crimson)]'
                }`}
              >
                {todayDeltaPct >= 0 ? (
                  <TrendingUp className="h-2.5 w-2.5" aria-hidden="true" />
                ) : (
                  <TrendingDown className="h-2.5 w-2.5" aria-hidden="true" />
                )}
                {todayDeltaPct >= 0 ? `+${todayDeltaPct}%` : `${todayDeltaPct}%`}
              </span>
            )}
          </div>
          <div className="font-mono-num mt-2 text-[26px] font-bold leading-none">
            {busy ? '…' : today.toLocaleString()}
          </div>
          <div className="font-mono-num mt-2 text-[11px] text-[var(--xq-text-muted)]">
            昨日 {yesterday.toLocaleString()} 次（UTC+8）
          </div>
        </div>

        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
          <div className="flex items-center gap-1.5 text-[12px] text-[var(--xq-text-muted)]">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>活跃版本 / 文件</span>
          </div>
          <div className="font-mono-num mt-2 text-[26px] font-bold leading-none">
            {busy ? '…' : `${globalVersionSummary.count}`}
            <span className="ml-1.5 text-[13px] font-normal text-[var(--xq-text-muted)]">
              / {stats?.byFile.length ?? 0} 文件
            </span>
          </div>
          <div className="mt-2 text-[11px] text-[var(--xq-text-muted)] truncate">
            {globalVersionSummary.topVersion
              ? `主力 ${globalVersionSummary.topVersion}（${percentStr(globalVersionSummary.topCount, total)}%）`
              : '暂无活跃版本'}
          </div>
        </div>
      </section>

      {/* 全宽 SVG 每日趋势图 */}
      <section
        aria-label="每日下载趋势图"
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden"
      >
        <div className="flex flex-col gap-2 border-b border-[var(--xq-border)] px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-[13px] font-semibold">每日下载趋势</h2>
              <span className="text-[11px] text-[var(--xq-text-muted)]">北京时间（UTC+8）</span>
            </div>
            <div className="font-mono-num text-[12px] text-[var(--xq-text-secondary)]">
              {hoveredPoint ? (
                selectedPlatformMeta ? (
                  <span>
                    {hoveredPoint.day}（{selectedPlatformMeta.label}）：
                    <strong className="text-[var(--xq-accent)]">
                      {dayCountForChart(hoveredPoint).toLocaleString()}
                    </strong>{' '}
                    次
                  </span>
                ) : (
                  <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span>
                      {hoveredPoint.day}：共{' '}
                      <strong className="text-[var(--xq-accent)]">
                        {hoveredPoint.count.toLocaleString()}
                      </strong>{' '}
                      次
                    </span>
                    {hoveredPoint.byPlatform &&
                      (() => {
                        const buckets = bucketPlatformCounts(hoveredPoint.byPlatform);
                        const active = PLATFORM_SERIES.filter((p) => buckets[p.id] > 0);
                        if (active.length === 0) return null;
                        return (
                          <span className="inline-flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--xq-text-muted)]">
                            {active.map((p) => (
                              <span key={p.id} className="inline-flex items-center gap-1">
                                <span
                                  className={`inline-block h-2 w-2 rounded-full ${p.dotClass}`}
                                  aria-hidden="true"
                                />
                                <span>
                                  {p.shortLabel} {buckets[p.id].toLocaleString()}
                                </span>
                              </span>
                            ))}
                          </span>
                        );
                      })()}
                  </span>
                )
              ) : chartPeakDay && chartPeakDay.count > 0 ? (
                <span className="text-[var(--xq-text-muted)]">
                  峰值 {chartPeakDay.day}
                  {selectedPlatformMeta ? ` · ${selectedPlatformMeta.shortLabel}` : ''}（
                  {chartPeakDay.count.toLocaleString()} 次）
                </span>
              ) : (
                <span className="text-[var(--xq-text-muted)]">暂无峰值</span>
              )}
            </div>
          </div>

          <div
            role="group"
            aria-label="按平台筛选趋势图"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              aria-pressed={trendPlatform === 'all'}
              onClick={() => setTrendPlatform('all')}
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                trendPlatform === 'all'
                  ? 'border-[var(--xq-accent)]/50 bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                  : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
              }`}
            >
              全部（堆叠）
            </button>
            {PLATFORM_SERIES.map((p) => {
              const active = trendPlatform === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTrendPlatform((prev) => (prev === p.id ? 'all' : p.id))}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'border-[var(--xq-accent)]/50 bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                      : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${p.dotClass}`}
                    aria-hidden="true"
                  />
                  <span>{p.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-3 py-3 sm:px-4">
          {busy ? (
            <div className="py-12 text-center text-[13px] text-[var(--xq-text-muted)]">
              加载下载趋势中...
            </div>
          ) : byDay.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[var(--xq-text-muted)]">
              窗口内暂无趋势数据
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartW} ${chartH}`}
                className="w-full min-w-[520px] h-[190px] select-none"
                role="img"
                aria-label={`近 ${byDay.length} 天每日下载趋势${selectedPlatformMeta ? `（${selectedPlatformMeta.label}）` : '（按平台堆叠）'}柱状图`}
                onMouseLeave={() => setHoveredDayIdx(null)}
              >
                {/* 水平参考线 */}
                {[0, 0.5, 1].map((ratio) => {
                  const y = padT + plotH * (1 - ratio);
                  const val = Math.round(yCeiling * ratio);
                  return (
                    <g key={ratio}>
                      <line
                        x1={padL}
                        x2={chartW - padR}
                        y1={y}
                        y2={y}
                        stroke="var(--xq-border)"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 6}
                        y={y + 3.5}
                        textAnchor="end"
                        fill="var(--xq-text-muted)"
                        fontSize={10}
                        className="font-mono-num"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* 柱体 + 悬停热区 */}
                {byDay.map((d, idx) => {
                  const slotW = plotW / byDay.length;
                  const barW = Math.max(2, Math.min(24, slotW * 0.68));
                  const x = padL + idx * slotW + (slotW - barW) / 2;
                  const isHovered = hoveredDayIdx === idx;
                  const showTick =
                    idx === 0 || idx === byDay.length - 1 || idx % xTickStep === 0;
                  const radius = Math.min(3, barW / 2);

                  const hasBreakdown =
                    trendPlatform === 'all' &&
                    d.byPlatform &&
                    Object.keys(d.byPlatform).length > 0;
                  const buckets = hasBreakdown ? bucketPlatformCounts(d.byPlatform) : null;
                  const totalVal = dayCountForChart(d);

                  const stackedRects: { id: string; y: number; h: number; fill: string; isTop: boolean }[] = [];
                  if (buckets && totalVal > 0) {
                    const activeSeries = PLATFORM_SERIES.filter((p) => buckets[p.id] > 0);
                    const rawTotalH = yCeiling > 0 ? (totalVal / yCeiling) * plotH : 0;
                    const displayTotalH = Math.max(2, rawTotalH);
                    const scale = rawTotalH > 0 ? displayTotalH / rawTotalH : 1;
                    let cursorY = padT + plotH;
                    activeSeries.forEach((p, sIdx) => {
                      const segH = (buckets[p.id] / yCeiling) * plotH * scale;
                      cursorY -= segH;
                      stackedRects.push({
                        id: p.id,
                        y: cursorY,
                        h: Math.max(0.5, segH),
                        fill: p.fill,
                        isTop: sIdx === activeSeries.length - 1,
                      });
                    });
                  }

                  const singleH = yCeiling > 0 ? (totalVal / yCeiling) * plotH : 0;
                  const singleY = padT + plotH - singleH;
                  const singleFill = selectedPlatformMeta
                    ? selectedPlatformMeta.fill
                    : isHovered
                      ? 'var(--xq-accent)'
                      : 'var(--xq-accent-bg)';

                  return (
                    <g
                      key={d.day}
                      onMouseEnter={() => setHoveredDayIdx(idx)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={padL + idx * slotW}
                        y={padT}
                        width={slotW}
                        height={plotH}
                        fill={isHovered ? 'var(--xq-bg-elevated)' : 'transparent'}
                        opacity={isHovered ? 0.55 : 0}
                      />
                      {stackedRects.length > 0 ? (
                        stackedRects.map((seg) => (
                          <rect
                            key={seg.id}
                            x={x}
                            y={seg.y}
                            width={barW}
                            height={seg.h}
                            rx={seg.isTop ? radius : 0}
                            fill={seg.fill}
                            opacity={isHovered ? 1 : 0.88}
                          />
                        ))
                      ) : (
                        <rect
                          x={x}
                          y={totalVal > 0 ? Math.min(singleY, padT + plotH - 2) : padT + plotH}
                          width={barW}
                          height={totalVal > 0 ? Math.max(2, singleH) : 0}
                          rx={radius}
                          fill={singleFill}
                          opacity={isHovered ? 1 : 0.85}
                        />
                      )}
                      {showTick && (
                        <text
                          x={padL + idx * slotW + slotW / 2}
                          y={chartH - 6}
                          textAnchor="middle"
                          fill={isHovered ? 'var(--xq-text-primary)' : 'var(--xq-text-muted)'}
                          fontSize={10}
                          className="font-mono-num"
                        >
                          {shortDayLabel(d.day)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>
      </section>

      {/* 双列分布：平台分布 + 来源/通道分布 */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section
          aria-label="下载平台分布"
          className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-[var(--xq-border)] px-4 py-3">
            <h2 className="text-[13px] font-semibold">平台分布</h2>
            <span
              title="优先按安装包扩展名（.dmg/.exe/.AppImage 等）识别，无已知扩展名时回退 User-Agent。"
              className="text-[11px] text-[var(--xq-text-muted)] cursor-help"
            >
              按扩展名优先识别
            </span>
          </div>
          <div className="divide-y divide-[var(--xq-border)]">
            {PLATFORM_ROWS.map((row) => {
              const count = platformCount.get(row.id) ?? 0;
              const pct = percentStr(count, total);
              return (
                <div key={row.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3 text-[12px]">
                    <span className="font-medium">{row.label}</span>
                    <span className="font-mono-num text-[var(--xq-text-secondary)]">
                      {count.toLocaleString()} 次 · {pct}%
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--xq-bg-elevated)]">
                    <div
                      className={`h-full rounded-full ${row.barClass} transition-[width] duration-300`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section
          aria-label="下载来源与通道分布"
          className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-[var(--xq-border)] px-4 py-3">
            <div className="flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-[var(--xq-text-muted)]" aria-hidden="true" />
              <h2 className="text-[13px] font-semibold">来源与通道分布</h2>
            </div>
            <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
              合计 {total.toLocaleString()} 次
            </span>
          </div>
          <div className="divide-y divide-[var(--xq-border)]">
            {SOURCE_ROWS.map((row) => {
              const count = sourceCount.get(row.id) ?? 0;
              const pct = percentStr(count, total);
              return (
                <div key={row.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3 text-[12px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium whitespace-nowrap">{row.label}</span>
                      <span className="text-[11px] text-[var(--xq-text-muted)] truncate">
                        {row.hint}
                      </span>
                    </div>
                    <span className="font-mono-num text-[var(--xq-text-secondary)] whitespace-nowrap">
                      {count.toLocaleString()} 次 · {pct}%
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--xq-bg-elevated)]">
                    <div
                      className={`h-full rounded-full ${row.barClass} transition-[width] duration-300`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* 按版本分组的可折叠文件明细 */}
      <section
        aria-label="按版本与文件聚合下载次数"
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-[var(--xq-border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-[13px] font-semibold">版本与文件明细</h2>
            <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)]">
              {versionGroups.length} 组 · {filteredFiles.length} 个文件
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-[240px]">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--xq-text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={fileQuery}
                onChange={(e) => setFileQuery(e.target.value)}
                placeholder="筛选版本号或文件名…"
                className="w-full rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-8 pr-3 py-1.5 text-[12px] text-[var(--xq-text-primary)] outline-none focus:border-[var(--xq-accent)]"
              />
            </div>
            <button
              type="button"
              disabled={filteredFiles.length === 0}
              onClick={handleExportFilesCsv}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>导出 CSV</span>
            </button>
          </div>
        </div>

        {busy ? (
          <div className="py-10 text-center text-[13px] text-[var(--xq-text-muted)]">
            加载下载明细中...
          </div>
        ) : versionGroups.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[var(--xq-text-muted)]">
            {fileQuery.trim() ? '没有匹配的文件记录' : '窗口内暂无下载记录'}
          </div>
        ) : (
          <div className="divide-y divide-[var(--xq-border)]">
            {versionGroups.map((group) => {
              const isOpen = Boolean(fileQuery.trim()) || Boolean(expandedVersions[group.version]);
              const share = percentStr(group.count, total);
              return (
                <div key={group.version}>
                  <button
                    type="button"
                    onClick={() => toggleVersion(group.version)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--xq-bg-elevated)]/40 transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[var(--xq-text-muted)]" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--xq-text-muted)]" />
                      )}
                      <span className="font-mono-num rounded-md bg-[var(--xq-accent-soft)] px-2 py-0.5 text-[12px] font-semibold text-[var(--xq-accent)]">
                        {group.version}
                      </span>
                      <span className="text-[12px] text-[var(--xq-text-muted)]">
                        {group.files.length} 个文件
                      </span>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <span className="font-mono-num text-[12px] font-semibold text-[var(--xq-text-primary)]">
                        {group.count.toLocaleString()} 次
                        <span className="ml-1.5 font-normal text-[var(--xq-text-muted)]">
                          ({share}%)
                        </span>
                      </span>
                      <span className="hidden sm:inline font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                        {formatDateTime(group.lastAt)}
                      </span>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="overflow-x-auto border-t border-[var(--xq-border)]/70 bg-[var(--xq-bg-canvas)]/35">
                      <table className="w-full border-collapse text-[12px]">
                        <thead>
                          <tr className="border-b border-[var(--xq-border)]/70 text-[11px] text-[var(--xq-text-muted)] whitespace-nowrap">
                            <th className="py-2 pl-10 pr-3 text-left font-medium">文件名</th>
                            <th className="py-2 px-3 text-left font-medium hidden md:table-cell">
                              Object Key
                            </th>
                            <th className="py-2 px-3 text-right font-medium">占比</th>
                            <th className="py-2 px-3 text-right font-medium">次数</th>
                            <th className="py-2 pl-3 pr-4 text-right font-medium">最近下载</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--xq-border)]/50">
                          {group.files.map((item) => (
                            <tr
                              key={item.fileKey}
                              className="hover:bg-[var(--xq-bg-elevated)]/40"
                            >
                              <td className="py-2 pl-10 pr-3 font-medium text-[var(--xq-text-primary)] whitespace-nowrap">
                                {fileNameOf(item.fileKey)}
                              </td>
                              <td
                                title={item.fileKey}
                                className="font-mono-num py-2 px-3 text-[11px] text-[var(--xq-text-muted)] max-w-[360px] truncate hidden md:table-cell"
                              >
                                {item.fileKey}
                              </td>
                              <td className="font-mono-num py-2 px-3 text-right text-[var(--xq-text-muted)] whitespace-nowrap">
                                {percentStr(item.count, total)}%
                              </td>
                              <td className="font-mono-num py-2 px-3 text-right font-semibold text-[var(--xq-accent)] whitespace-nowrap">
                                {item.count.toLocaleString()}
                              </td>
                              <td className="font-mono-num py-2 pl-3 pr-4 text-right text-[11px] text-[var(--xq-text-muted)] whitespace-nowrap">
                                {formatDateTime(item.lastAt)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
