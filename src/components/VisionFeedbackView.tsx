import { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  Filter,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import type {
  NotifyVisionFeedbackResponse,
  ToastItem,
  VisionFeedbackAppStat,
  VisionFeedbackItem,
  VisionFeedbackStatus,
} from '../types/admin';
import { ResponsiveDrawer } from './ResponsiveDrawer';
import { XiangqiMiniBoard } from './XiangqiMiniBoard';

interface VisionFeedbackViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  onInspectUser: (userId: string) => void;
  onNotify: (msg: string, tone?: ToastItem['tone']) => void;
}

const PAGE_SIZE = 30;

const STATUS_META: Record<
  VisionFeedbackStatus,
  { label: string; cls: string }
> = {
  pending: {
    label: '待处理',
    cls: 'border-[var(--xq-amber)]/40 bg-[var(--xq-amber)]/12 text-[var(--xq-amber)]',
  },
  reviewed: {
    label: '已复核',
    cls: 'border-[var(--xq-accent)]/40 bg-[var(--xq-accent)]/12 text-[var(--xq-accent)]',
  },
  exported: {
    label: '已导出',
    cls: 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)]',
  },
  fixed: {
    label: '已修复',
    cls: 'border-[var(--xq-jade)]/40 bg-[var(--xq-jade)]/12 text-[var(--xq-jade)]',
  },
  ignored: {
    label: '已忽略',
    cls: 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-muted)]',
  },
};

const SOURCE_LABELS: Record<string, string> = {
  link_calibrate: '连线校准',
  link_live: '连线实时',
  recognize_image: '图片识局',
};

function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function VisionFeedbackView({
  api,
  refreshSignal,
  onInspectUser,
  onNotify,
}: VisionFeedbackViewProps) {
  const [items, setItems] = useState<VisionFeedbackItem[]>([]);
  const [total, setTotal] = useState(0);
  const [appStats, setAppStats] = useState<VisionFeedbackAppStat[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [appFilter, setAppFilter] = useState<string>('');
  const [appFilterInput, setAppFilterInput] = useState<string>('');
  const [page, setPage] = useState(0);

  // Batch selection & actions
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchVersion, setBatchVersion] = useState<string>('');
  const [batchUpdating, setBatchUpdating] = useState(false);

  // Detail drawer state
  const [selected, setSelected] = useState<VisionFeedbackItem | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [boardTab, setBoardTab] = useState<'predicted' | 'corrected'>('predicted');
  const [editStatus, setEditStatus] = useState<VisionFeedbackStatus>('pending');
  const [editFixedVersion, setEditFixedVersion] = useState('');
  const [editMarkNotified, setEditMarkNotified] = useState(false);
  const [savingDetail, setSavingDetail] = useState(false);

  // Batch notify panel state
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [notifyVersion, setNotifyVersion] = useState('');
  const [notifyAppName, setNotifyAppName] = useState('');
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyBody, setNotifyBody] = useState('');
  const [notifyPreview, setNotifyPreview] = useState<NotifyVisionFeedbackResponse | null>(null);
  const [notifying, setNotifying] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getVisionFeedback({
        status: statusFilter === 'all' ? undefined : statusFilter,
        appName: appFilter.trim() || undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      });
      setItems(res.items || []);
      setTotal(res.total || 0);
      setAppStats(res.appStats || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载视觉识别反馈失败');
    } finally {
      setLoading(false);
    }
  }, [api, statusFilter, appFilter, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (appFilterInput.trim() !== appFilter) {
        setAppFilter(appFilterInput.trim());
        setPage(0);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [appFilterInput, appFilter]);

  useEffect(() => {
    setSelectedIds([]);
  }, [statusFilter, appFilter, page]);

  useEffect(() => {
    void loadList();
  }, [loadList, refreshSignal]);

  const openDetail = useCallback((item: VisionFeedbackItem) => {
    setSelected(item);
    setEditStatus((item.status as VisionFeedbackStatus) || 'pending');
    setEditFixedVersion(item.fixedInModelVersion || '');
    setEditMarkNotified(Boolean(item.notifiedAt));
    setBoardTab(item.correctedFen ? 'corrected' : 'predicted');
  }, []);

  useEffect(() => {
    if (!selected) {
      setImageDataUrl(null);
      setImageError(null);
      setImageLoading(false);
      return;
    }
    let cancelled = false;
    setImageLoading(true);
    setImageError(null);
    setImageDataUrl(null);
    api
      .getVisionFeedbackImageDataUrl(selected.id)
      .then((url) => {
        if (!cancelled) setImageDataUrl(url);
      })
      .catch((err) => {
        if (!cancelled) {
          setImageError(err instanceof Error ? err.message : '加载样本图片失败');
        }
      })
      .finally(() => {
        if (!cancelled) setImageLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api, selected]);

  const handleSaveDetail = async () => {
    if (!selected || savingDetail) return;
    setSavingDetail(true);
    try {
      await api.updateVisionFeedback(selected.id, {
        status: editStatus,
        fixedInModelVersion: editFixedVersion.trim() || undefined,
        markNotified: editMarkNotified && !selected.notifiedAt ? true : undefined,
      });
      onNotify('样本审核状态已更新', 'success');
      setSelected((prev) =>
        prev
          ? {
              ...prev,
              status: editStatus,
              fixedInModelVersion: editFixedVersion.trim() || prev.fixedInModelVersion,
              notifiedAt:
                editMarkNotified && !prev.notifiedAt ? new Date().toISOString() : prev.notifiedAt,
            }
          : null,
      );
      await loadList();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新状态失败', 'error');
    } finally {
      setSavingDetail(false);
    }
  };

  const handleExportNdjson = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const trimmedApp = appFilter.trim();
      const content = await api.exportVisionFeedbackNdjson({
        status: statusFilter === 'all' ? undefined : statusFilter,
        appName: trimmedApp || undefined,
        limit: 2000,
      });
      const blob = new Blob([content], { type: 'application/x-ndjson;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const day = new Date().toISOString().slice(0, 10);
      const appSlug = trimmedApp
        ? `-${trimmedApp.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]+/g, '_').slice(0, 24)}`
        : '';
      a.href = url;
      a.download = `vision-feedback-${statusFilter}${appSlug}-${day}.ndjson`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      const lineCount = content.trim() ? content.trim().split('\n').length : 0;
      const scopeHint = trimmedApp ? `（应用：${trimmedApp}）` : '';
      onNotify(`已导出 ${lineCount} 条识别反馈样本${scopeHint}（NDJSON）`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导出失败', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleRunNotify = async (dryRun: boolean) => {
    const ver = notifyVersion.trim();
    if (!ver) {
      onNotify('请先填写已发布的模型版本号（如 v2.1）', 'error');
      return;
    }
    setNotifying(true);
    try {
      const res = await api.notifyVisionFeedback({
        modelVersion: ver,
        appName: notifyAppName.trim() || undefined,
        title: notifyTitle.trim() || undefined,
        body: notifyBody.trim() || undefined,
        dryRun,
      });
      setNotifyPreview(res);
      if (dryRun) {
        onNotify(
          `预演完成：将通知 ${res.notifiedUsers} 位用户（关联 ${res.updatedSamples} 条已修复样本）`,
          'info',
        );
      } else {
        onNotify(
          `站内信已发送：共通知 ${res.notifiedUsers} 位用户，已标记 ${res.updatedSamples} 条样本`,
          'success',
        );
        await loadList();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '发送通知失败', 'error');
    } finally {
      setNotifying(false);
    }
  };

  const handleBatchUpdate = async (status: VisionFeedbackStatus) => {
    if (selectedIds.length === 0 || batchUpdating) return;
    setBatchUpdating(true);
    try {
      const res = await api.batchUpdateVisionFeedback({
        ids: selectedIds,
        status,
        fixedInModelVersion: status === 'fixed' && batchVersion.trim() ? batchVersion.trim() : undefined,
      });
      onNotify(
        `已批量将 ${res.updatedCount} 条样本标记为「${STATUS_META[status].label}」`,
        'success',
      );
      setSelectedIds([]);
      await loadList();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批量更新失败', 'error');
    } finally {
      setBatchUpdating(false);
    }
  };

  const allPageSelected =
    items.length > 0 && items.every((it) => selectedIds.includes(it.id));

  const toggleSelectAllPage = () => {
    if (allPageSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((it) => it.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const selectedIndex = selected ? items.findIndex((it) => it.id === selected.id) : -1;
  const appStatsTotal = appStats.reduce((sum, st) => sum + st.count, 0);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const activeBoardFen =
    boardTab === 'corrected' && selected?.correctedFen
      ? selected.correctedFen
      : selected?.predictedFen || '';

  return (
    <div className="space-y-4">
      {/* 顶部标题与操作栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--xq-text-primary)]">
            视觉识别反馈样本
          </h2>
          <p className="text-[12px] text-[var(--xq-text-muted)] mt-0.5">
            审阅用户上报的棋盘裁剪图与纠错 FEN，导出训练集并在模型升级后批量发送站内信通知
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setNotifyOpen((v) => !v);
              setNotifyPreview(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
              notifyOpen
                ? 'border-[var(--xq-accent)] bg-[var(--xq-accent)]/15 text-[var(--xq-accent)]'
                : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)]'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>模型升级通知</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportNdjson()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] transition-colors cursor-pointer disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>导出 NDJSON</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadList()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>刷新</span>
          </button>
        </div>
      </div>

      {/* 批量发版通知折叠卡片 */}
      {notifyOpen && (
        <div className="rounded-xl border border-[var(--xq-accent)]/35 bg-[var(--xq-bg-surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--xq-text-primary)]">
              <Sparkles className="h-4 w-4 text-[var(--xq-accent)]" />
              <span>模型升级批量站内信通知</span>
            </div>
            <span className="text-[11px] text-[var(--xq-text-muted)]">
              仅通知状态为「已修复」且尚未通知的去重用户
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
            <label className="space-y-1">
              <span className="text-[var(--xq-text-secondary)]">模型版本号 *</span>
              <input
                type="text"
                value={notifyVersion}
                onChange={(e) => {
                  setNotifyVersion(e.target.value);
                  setNotifyPreview(null);
                }}
                placeholder="例如 v2.1"
                className="w-full rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 py-1.5 text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--xq-text-secondary)]">限定外部应用（留空为全部）</span>
              <input
                type="text"
                value={notifyAppName}
                onChange={(e) => {
                  setNotifyAppName(e.target.value);
                  setNotifyPreview(null);
                }}
                placeholder="例如 WeChat / 天天象棋"
                className="w-full rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 py-1.5 text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[var(--xq-text-secondary)]">自定义标题（可选）</span>
              <input
                type="text"
                value={notifyTitle}
                onChange={(e) => setNotifyTitle(e.target.value)}
                placeholder="留空使用默认升级标题"
                className="w-full rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 py-1.5 text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
              />
            </label>
          </div>

          <label className="block space-y-1 text-[12px]">
            <span className="text-[var(--xq-text-secondary)]">自定义正文（可选）</span>
            <textarea
              rows={2}
              value={notifyBody}
              onChange={(e) => setNotifyBody(e.target.value)}
              placeholder="留空将自动生成带版本号与来源应用的感谢通知文案"
              className="w-full rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 py-1.5 text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="text-[12px] text-[var(--xq-text-secondary)]">
              {notifyPreview ? (
                <span>
                  {notifyPreview.dryRun ? '预演结果' : '已发送'}：触达{' '}
                  <strong className="text-[var(--xq-text-primary)]">
                    {notifyPreview.notifiedUsers}
                  </strong>{' '}
                  位用户，关联{' '}
                  <strong className="text-[var(--xq-text-primary)]">
                    {notifyPreview.updatedSamples}
                  </strong>{' '}
                  条样本
                </span>
              ) : (
                <span className="text-[var(--xq-text-muted)]">
                  建议先点击「预演统计」核对触达人数后再正式发送
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={notifying || !notifyVersion.trim()}
                onClick={() => void handleRunNotify(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] cursor-pointer disabled:opacity-45"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>预演统计</span>
              </button>
              <button
                type="button"
                disabled={notifying || !notifyVersion.trim()}
                onClick={() => void handleRunNotify(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--xq-accent)] px-3.5 py-1.5 text-[12px] font-medium text-white hover:brightness-110 cursor-pointer disabled:opacity-45"
              >
                {notifying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>确认发送站内信</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 按外部应用聚合统计标签条 */}
      {appStats.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-2.5 text-[12px]">
          <span className="text-[11px] font-medium text-[var(--xq-text-muted)] mr-1">
            高频来源：
          </span>
          <button
            type="button"
            onClick={() => {
              setAppFilter('');
              setAppFilterInput('');
              setPage(0);
            }}
            className={`rounded-md border px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
              !appFilter
                ? 'border-[var(--xq-accent)] bg-[var(--xq-accent)]/15 text-[var(--xq-accent)] font-medium'
                : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]'
            }`}
          >
            全部 ({appStatsTotal || total})
          </button>
          {appStats.map((st) => {
            const active = appFilter === st.appName;
            return (
              <button
                key={st.appName || '(未标注)'}
                type="button"
                onClick={() => {
                  const nextApp = active ? '' : st.appName;
                  setAppFilter(nextApp);
                  setAppFilterInput(nextApp);
                  setPage(0);
                }}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-mono-num transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--xq-accent)] bg-[var(--xq-accent)]/15 text-[var(--xq-accent)] font-medium'
                    : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)]'
                }`}
              >
                {st.appName || '(未标注)'} · {st.count}
              </button>
            );
          })}
        </div>
      )}

      {/* 状态与来源筛选条 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-2.5 text-[12px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <Filter className="h-3.5 w-3.5 text-[var(--xq-text-muted)] mr-0.5" />
          {(
            [
              { id: 'all', label: '全部状态' },
              { id: 'pending', label: '待处理' },
              { id: 'reviewed', label: '已复核' },
              { id: 'exported', label: '已导出' },
              { id: 'fixed', label: '已修复' },
              { id: 'ignored', label: '已忽略' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setStatusFilter(opt.id);
                setPage(0);
              }}
              className={`rounded-md px-2.5 py-1 text-[11px] transition-colors cursor-pointer ${
                statusFilter === opt.id
                  ? 'bg-[var(--xq-accent)] text-white font-medium'
                  : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-canvas)] hover:text-[var(--xq-text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <input
              type="text"
              value={appFilterInput}
              onChange={(e) => setAppFilterInput(e.target.value)}
              placeholder="按外部应用名过滤…"
              className="w-44 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] pl-2.5 pr-7 py-1 text-[12px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
            />
            {appFilterInput && (
              <button
                type="button"
                aria-label="清空应用筛选"
                onClick={() => {
                  setAppFilterInput('');
                  setAppFilter('');
                  setPage(0);
                }}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <span className="text-[11px] text-[var(--xq-text-muted)] font-mono-num">
            共 {total} 条
          </span>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] px-4 py-3 text-[12px] text-[var(--xq-crimson)]">
          {error}
        </div>
      )}

      {/* 批量操作条 */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--xq-accent)]/40 bg-[var(--xq-accent)]/8 px-3.5 py-2.5 text-[12px]">
          <span className="font-medium text-[var(--xq-text-primary)]">
            已选择 <span className="font-mono-num text-[var(--xq-accent)]">{selectedIds.length}</span> 条样本
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={batchVersion}
              onChange={(e) => setBatchVersion(e.target.value)}
              placeholder="修复版本（如 v2.1）"
              className="w-32 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2 py-1 text-[11px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
            />
            <button
              type="button"
              disabled={batchUpdating}
              onClick={() => void handleBatchUpdate('reviewed')}
              className="rounded-md border border-[var(--xq-accent)]/40 bg-[var(--xq-bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--xq-accent)] hover:bg-[var(--xq-accent)]/12 cursor-pointer disabled:opacity-50"
            >
              标为已复核
            </button>
            <button
              type="button"
              disabled={batchUpdating}
              onClick={() => void handleBatchUpdate('exported')}
              className="rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] cursor-pointer disabled:opacity-50"
            >
              标为已导出
            </button>
            <button
              type="button"
              disabled={batchUpdating}
              onClick={() => void handleBatchUpdate('fixed')}
              className="rounded-md border border-[var(--xq-jade)]/40 bg-[var(--xq-bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--xq-jade)] hover:bg-[var(--xq-jade)]/12 cursor-pointer disabled:opacity-50"
            >
              标为已修复
            </button>
            <button
              type="button"
              disabled={batchUpdating}
              onClick={() => void handleBatchUpdate('ignored')}
              className="rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2.5 py-1 text-[11px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] cursor-pointer disabled:opacity-50"
            >
              标为已忽略
            </button>
            <button
              type="button"
              disabled={batchUpdating}
              onClick={() => setSelectedIds([])}
              className="text-[11px] text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)] cursor-pointer"
            >
              取消选择
            </button>
          </div>
        </div>
      )}

      {/* 样本列表 */}
      <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/60 text-[11px] text-[var(--xq-text-muted)]">
                <th className="py-2.5 pl-3 pr-1 w-9">
                  <input
                    type="checkbox"
                    aria-label="全选本页样本"
                    checked={allPageSelected}
                    onChange={toggleSelectAllPage}
                    className="rounded border-[var(--xq-border)] cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3 font-medium">提交时间</th>
                <th className="py-2.5 px-3 font-medium">外部应用 / 来源</th>
                <th className="py-2.5 px-3 font-medium">置信度 / 纠错</th>
                <th className="py-2.5 px-3 font-medium">状态</th>
                <th className="py-2.5 px-3 font-medium">修复版本 / 通知</th>
                <th className="py-2.5 px-3 font-medium">用户</th>
                <th className="py-2.5 px-3 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--xq-border)]">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[var(--xq-text-muted)]">
                    <Loader2 className="h-4 w-4 animate-spin inline mr-1.5" />
                    正在加载样本列表…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[var(--xq-text-muted)]">
                    暂无符合条件的识别反馈样本
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const st =
                    STATUS_META[(item.status as VisionFeedbackStatus) || 'pending'] ||
                    STATUS_META.pending;
                  const isSelected = selected?.id === item.id;
                  return (
                    <tr
                      key={item.id}
                      onClick={() => openDetail(item)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--xq-accent)]/10'
                          : 'hover:bg-[var(--xq-bg-canvas)]/60'
                      }`}
                    >
                      <td
                        className="py-2.5 pl-3 pr-1 w-9"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`选择样本 ${item.id.slice(0, 8)}`}
                          checked={selectedIds.includes(item.id)}
                          onChange={() => toggleSelectOne(item.id)}
                          className="rounded border-[var(--xq-border)] cursor-pointer"
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-[var(--xq-text-secondary)] whitespace-nowrap">
                        <div>{formatTime(item.createdAt)}</div>
                        <div className="text-[10px] text-[var(--xq-text-muted)]">
                          {formatBytes(item.imageBytes)} · {item.platform || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[var(--xq-text-primary)]">
                          {item.appName || '(未标注)'}
                        </div>
                        <div className="text-[10px] text-[var(--xq-text-muted)]">
                          {SOURCE_LABELS[item.source] || item.source}
                          {item.modelId ? ` · ${item.modelId}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={
                              item.confidencePct != null && item.confidencePct < 85
                                ? 'text-[var(--xq-amber)] font-medium'
                                : 'text-[var(--xq-text-primary)]'
                            }
                          >
                            {item.confidencePct != null ? `${item.confidencePct}%` : '—'}
                          </span>
                          {item.correctedFen && (
                            <span className="rounded px-1.5 py-0.5 text-[10px] bg-[var(--xq-jade)]/15 text-[var(--xq-jade)]">
                              含纠错
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${st.cls}`}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] whitespace-nowrap">
                        <div className="font-mono-num text-[var(--xq-text-primary)]">
                          {item.fixedInModelVersion || '—'}
                        </div>
                        <div className="text-[10px] text-[var(--xq-text-muted)]">
                          {item.notifiedAt ? (
                            <span className="text-[var(--xq-jade)] inline-flex items-center gap-0.5">
                              <CheckCircle2 className="h-3 w-3" />
                              已通知
                            </span>
                          ) : (
                            '未通知'
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-[11px]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectUser(item.userId);
                          }}
                          className="inline-flex items-center gap-1 text-[var(--xq-accent)] hover:underline cursor-pointer"
                          title={item.userId}
                        >
                          <span>{item.userId.slice(0, 8)}</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetail(item);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2 py-1 text-[11px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] cursor-pointer"
                        >
                          <ImageIcon className="h-3 w-3" />
                          <span>审阅</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* 分页栏 */}
        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[var(--xq-border)] px-3 py-2 text-[12px] text-[var(--xq-text-secondary)]">
            <span className="font-mono-num">
              第 {page + 1} / {totalPages} 页
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 0 || loading}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="rounded-md border border-[var(--xq-border)] px-2.5 py-1 text-[11px] hover:border-[var(--xq-accent)] cursor-pointer disabled:opacity-40"
              >
                上一页
              </button>
              <button
                type="button"
                disabled={page + 1 >= totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-[var(--xq-border)] px-2.5 py-1 text-[11px] hover:border-[var(--xq-accent)] cursor-pointer disabled:opacity-40"
              >
                下一页
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 右侧样本审阅抽屉 */}
      <ResponsiveDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `样本审阅 · ${selected.appName || '(未标注应用)'}` : '样本审阅'}
        subtitle={
          selected
            ? `${SOURCE_LABELS[selected.source] || selected.source} · ${formatTime(selected.createdAt)} · ${formatBytes(selected.imageBytes)}`
            : undefined
        }
        widthClass="md:w-[680px]"
        footer={
          selected ? (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onInspectUser(selected.userId)}
                className="inline-flex items-center gap-1 text-[12px] text-[var(--xq-accent)] hover:underline cursor-pointer"
              >
                <span>查看上报用户 ({selected.userId.slice(0, 8)})</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="上一条样本"
                  disabled={selectedIndex <= 0}
                  onClick={() => {
                    if (selectedIndex > 0) openDetail(items[selectedIndex - 1]);
                  }}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--xq-border)] px-2.5 py-1.5 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] cursor-pointer disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>上一条</span>
                </button>
                <button
                  type="button"
                  aria-label="下一条样本"
                  disabled={selectedIndex < 0 || selectedIndex >= items.length - 1}
                  onClick={() => {
                    if (selectedIndex >= 0 && selectedIndex < items.length - 1) {
                      openDetail(items[selectedIndex + 1]);
                    }
                  }}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--xq-border)] px-2.5 py-1.5 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] cursor-pointer disabled:opacity-40"
                >
                  <span>下一条</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="rounded-lg border border-[var(--xq-border)] px-3 py-1.5 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] cursor-pointer"
                >
                  关闭
                </button>
                <button
                  type="button"
                  disabled={savingDetail}
                  onClick={() => void handleSaveDetail()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--xq-accent)] px-4 py-1.5 text-[12px] font-medium text-white hover:brightness-110 cursor-pointer disabled:opacity-50"
                >
                  {savingDetail && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>保存审核状态</span>
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        {selected && (
          <div className="space-y-4 text-[12px]">
            {/* 原图 vs 识别棋盘对照 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[var(--xq-text-muted)]">
                  <span>上报棋盘裁剪图</span>
                  <span className="font-mono-num">{selected.orientation || '—'}</span>
                </div>
                <div className="min-h-[240px] flex items-center justify-center rounded-lg bg-black/20 overflow-hidden">
                  {imageLoading ? (
                    <div className="text-[var(--xq-text-muted)] flex items-center gap-1.5">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>加载图片中…</span>
                    </div>
                  ) : imageError ? (
                    <div className="px-3 text-center text-[var(--xq-crimson)]">{imageError}</div>
                  ) : imageDataUrl ? (
                    <img
                      src={imageDataUrl}
                      alt="用户上报棋盘样本"
                      className="max-h-[300px] max-w-full object-contain rounded"
                    />
                  ) : (
                    <span className="text-[var(--xq-text-muted)]">无图片</span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="text-[var(--xq-text-muted)]">盘面还原对照</span>
                  <div className="inline-flex rounded-md border border-[var(--xq-border)] p-0.5 bg-[var(--xq-bg-surface)]">
                    <button
                      type="button"
                      onClick={() => setBoardTab('predicted')}
                      className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                        boardTab === 'predicted'
                          ? 'bg-[var(--xq-accent)] text-white font-medium'
                          : 'text-[var(--xq-text-secondary)]'
                      }`}
                    >
                      模型识别
                    </button>
                    {selected.correctedFen && (
                      <button
                        type="button"
                        onClick={() => setBoardTab('corrected')}
                        className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                          boardTab === 'corrected'
                            ? 'bg-[var(--xq-jade)] text-white font-medium'
                            : 'text-[var(--xq-text-secondary)]'
                        }`}
                      >
                        用户纠错
                      </button>
                    )}
                  </div>
                </div>
                {activeBoardFen ? (
                  <XiangqiMiniBoard fen={activeBoardFen} />
                ) : (
                  <div className="min-h-[240px] flex items-center justify-center text-[var(--xq-text-muted)]">
                    无可用 FEN 盘面
                  </div>
                )}
              </div>
            </div>

            {/* FEN 原文与元数据 */}
            <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3 space-y-2">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div>
                  <div className="text-[var(--xq-text-muted)]">置信度</div>
                  <div className="font-mono-num font-medium text-[var(--xq-text-primary)]">
                    {selected.confidencePct != null ? `${selected.confidencePct}%` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--xq-text-muted)]">模型 ID</div>
                  <div className="font-mono-num text-[var(--xq-text-primary)] truncate">
                    {selected.modelId || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--xq-text-muted)]">客户端版本</div>
                  <div className="font-mono-num text-[var(--xq-text-primary)]">
                    {selected.platform || '—'} / {selected.appVersion || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[var(--xq-text-muted)]">通知时间</div>
                  <div className="font-mono-num text-[var(--xq-text-primary)]">
                    {formatTime(selected.notifiedAt)}
                  </div>
                </div>
              </div>

              <div className="space-y-1 pt-1 border-t border-[var(--xq-border)]">
                <div className="text-[11px] text-[var(--xq-text-muted)]">模型识别 FEN</div>
                <code className="block rounded bg-[var(--xq-bg-surface)] px-2 py-1 text-[11px] font-mono-num text-[var(--xq-text-primary)] break-all">
                  {selected.predictedFen || '（空）'}
                </code>
              </div>

              {selected.correctedFen && (
                <div className="space-y-1">
                  <div className="text-[11px] text-[var(--xq-jade)]">用户纠错 FEN</div>
                  <code className="block rounded bg-[var(--xq-bg-surface)] px-2 py-1 text-[11px] font-mono-num text-[var(--xq-jade)] break-all">
                    {selected.correctedFen}
                  </code>
                </div>
              )}

              {selected.note && (
                <div className="space-y-1">
                  <div className="text-[11px] text-[var(--xq-text-muted)]">用户备注</div>
                  <div className="text-[var(--xq-text-primary)]">{selected.note}</div>
                </div>
              )}

              <div className="text-[10px] font-mono-num text-[var(--xq-text-muted)] break-all pt-1">
                OSS Key: {selected.ossKey}
              </div>
            </div>

            {/* 审核状态编辑 */}
            <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3 space-y-3">
              <div className="text-[12px] font-semibold text-[var(--xq-text-primary)]">
                审核与修复标记
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--xq-text-secondary)]">样本状态</span>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as VisionFeedbackStatus)}
                    className="w-full rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2.5 py-1.5 text-[12px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
                  >
                    <option value="pending">待处理 (pending)</option>
                    <option value="reviewed">已复核 (reviewed)</option>
                    <option value="exported">已导出 (exported)</option>
                    <option value="fixed">已修复 (fixed)</option>
                    <option value="ignored">已忽略 (ignored)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-[var(--xq-text-secondary)]">
                    修复于模型版本（标记 fixed 时建议填写）
                  </span>
                  <input
                    type="text"
                    value={editFixedVersion}
                    onChange={(e) => setEditFixedVersion(e.target.value)}
                    placeholder="例如 v2.1"
                    className="w-full rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-2.5 py-1.5 text-[12px] text-[var(--xq-text-primary)] focus:border-[var(--xq-accent)] focus:outline-none"
                  />
                </label>
              </div>

              <label className="inline-flex items-center gap-2 text-[12px] text-[var(--xq-text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={editMarkNotified}
                  disabled={Boolean(selected.notifiedAt)}
                  onChange={(e) => setEditMarkNotified(e.target.checked)}
                  className="rounded border-[var(--xq-border)]"
                />
                <span>
                  {selected.notifiedAt
                    ? `已于 ${formatTime(selected.notifiedAt)} 标记为已通知`
                    : '手动标记为已通知（若使用上方「模型升级通知」批量发站内信则无需勾选）'}
                </span>
              </label>
            </div>
          </div>
        )}
      </ResponsiveDrawer>
    </div>
  );
}
