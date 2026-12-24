import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, ExternalLink, Eye, Search, Trash2, X } from 'lucide-react';
import { getHardDeleteConfirmToken } from '../lib/adminLogic';
import {
  formatBytes,
  formatDateTime,
  formatEntityTypeLabel,
  truncateId,
} from '../lib/format';
import type { AdminApiClient } from '../services/adminApi';
import type {
  SyncEntityType,
  SyncRecordDetail,
  SyncRecordSummary,
  ToastItem,
} from '../types/admin';
import { ConfirmDialog, type ConfirmDialogProps } from './ConfirmDialog';
import { ResponsiveDrawer } from './ResponsiveDrawer';
import { SelectDropdown, type SelectOption } from './SelectDropdown';
import { XiangqiMiniBoard } from './XiangqiMiniBoard';

interface SyncRecordsViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  initialUserFilter?: string;
  onClearInitialUserFilter?: () => void;
  onInspectUser?: (userId: string) => void;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
  onDataMutated: () => void;
}

const ENTITY_OPTIONS: SelectOption[] = [
  { value: '', label: '全部类型', badgeText: 'ALL' },
  { value: 'game', label: '棋谱', badgeText: 'game', badgeTone: 'accent' },
  { value: 'folder', label: '专题夹', badgeText: 'folder' },
  { value: 'bookmark', label: '收藏', badgeText: 'bookmark' },
  { value: 'mistake_card', label: '错题卡', badgeText: 'mistake_card', badgeTone: 'amber' },
  { value: 'pref', label: '偏好', badgeText: 'pref' },
  { value: 'kv', label: '进度统计', badgeText: 'kv' },
];

export function SyncRecordsView({
  api,
  refreshSignal,
  initialUserFilter = '',
  onClearInitialUserFilter,
  onInspectUser,
  onNotify,
  onDataMutated,
}: SyncRecordsViewProps) {
  const PAGE_SIZE = 50;
  const [userFilterInput, setUserFilterInput] = useState(initialUserFilter);
  const [userFilter, setUserFilter] = useState(initialUserFilter);
  const [entityType, setEntityType] = useState('');
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [records, setRecords] = useState<SyncRecordSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Inspector Drawer state
  const [inspectKey, setInspectKey] = useState<{
    userId: string;
    entityType: SyncEntityType;
    entityId: string;
  } | null>(null);
  const [inspectDetail, setInspectDetail] = useState<SyncRecordDetail | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [payloadTab, setPayloadTab] = useState<'pgn' | 'json'>('pgn');
  const [jsonSearch, setJsonSearch] = useState('');
  const [copiedFlag, setCopiedFlag] = useState<string | null>(null);

  // Delete confirmation dialog
  const [confirmState, setConfirmState] = useState<Omit<ConfirmDialogProps, 'onCancel'> | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  useEffect(() => {
    if (initialUserFilter) {
      setUserFilterInput(initialUserFilter);
      setUserFilter(initialUserFilter);
      setPage(0);
      onClearInitialUserFilter?.();
    }
  }, [initialUserFilter, onClearInitialUserFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (userFilterInput.trim() !== userFilter) {
        setUserFilter(userFilterInput.trim());
        setPage(0);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [userFilterInput, userFilter]);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = userFilter.trim();
      const res = await api.getSyncRecords({
        q: q || undefined,
        entityType: entityType || undefined,
        includeDeleted,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      });
      const list = res.records || [];
      setRecords(list);
      setTotal(typeof res.total === 'number' ? res.total : list.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载云端同步数据失败');
    } finally {
      setLoading(false);
    }
  }, [api, userFilter, entityType, includeDeleted, page]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords, refreshSignal]);

  const openInspector = async (rec: SyncRecordSummary) => {
    setInspectKey({
      userId: rec.userId,
      entityType: rec.entityType,
      entityId: rec.entityId,
    });
    setInspectDetail(null);
    setInspectLoading(true);
    setJsonSearch('');
    try {
      const detail = await api.getSyncRecordDetail(rec.userId, rec.entityType, rec.entityId);
      setInspectDetail(detail);
      setPayloadTab(detail.payload?.pgn ? 'pgn' : 'json');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '读取同步记录详情失败', 'error');
      setInspectKey(null);
    } finally {
      setInspectLoading(false);
    }
  };

  const requestDelete = (rec: SyncRecordSummary, hard: boolean) => {
    const token = getHardDeleteConfirmToken(rec.entityId);
    setConfirmState({
      open: true,
      title: hard ? '高危确认：物理彻底删除云端记录' : '确认软删除（生成同步墓碑）',
      description: hard
        ? `即将永久删除「${rec.titlePreview || rec.entityId}」，删除后不可恢复。`
        : `将为「${rec.titlePreview || rec.entityId}」标记软删除，用户端下次同步时将自动移除对应条目。`,
      impacts: [
        `所属用户：${rec.nickname} (${truncateId(rec.userId, 8, 4)})`,
        `实体定位：${rec.entityType} / ${rec.entityId}`,
        `当前版本：v${rec.serverVersion} · 大小 ${formatBytes(rec.payloadBytes)}`,
      ],
      danger: hard,
      confirmLabel: hard ? '确认物理彻底删除' : '确认标记软删除',
      requireInputText: hard ? token : undefined,
      requireInputLabel: hard ? '请输入实体 ID 末 6 位字符以解锁物理删除：' : undefined,
      onConfirm: async () => {
        setConfirmLoading(true);
        try {
          await api.deleteSyncRecord(rec.userId, rec.entityType, rec.entityId, hard);
          onNotify(
            hard
              ? `已物理删除记录 ${rec.entityId}`
              : `已为 ${rec.entityId} 标记软删除墓碑`,
            'success',
          );
          setConfirmState(null);
          if (
            inspectKey &&
            inspectKey.userId === rec.userId &&
            inspectKey.entityId === rec.entityId
          ) {
            setInspectKey(null);
            setInspectDetail(null);
          }
          await loadRecords();
          onDataMutated();
        } catch (err) {
          onNotify(err instanceof Error ? err.message : '删除同步记录失败', 'error');
        } finally {
          setConfirmLoading(false);
        }
      },
    });
  };

  const handleCopy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFlag(label);
      setTimeout(() => setCopiedFlag((p) => (p === label ? null : p)), 1800);
    } catch {
      onNotify('复制失败，请手动选中复制', 'warning');
    }
  };

  const filteredJsonLines = useMemo(() => {
    if (!inspectDetail) return [];
    const formatted = JSON.stringify(inspectDetail.payload, null, 2);
    const lines = formatted.split('\n');
    const q = jsonSearch.trim().toLowerCase();
    if (!q) return lines.map((line, i) => ({ no: i + 1, line, matched: false }));
    return lines
      .map((line, i) => ({ no: i + 1, line, matched: line.toLowerCase().includes(q) }))
      .filter((x) => x.matched);
  }, [inspectDetail, jsonSearch]);

  const hasFilters = Boolean(userFilterInput.trim() || userFilter.trim() || entityType || includeDeleted);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <section
        aria-label="云端同步数据筛选"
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
              value={userFilterInput}
              onChange={(e) => setUserFilterInput(e.target.value)}
              aria-label="按用户 UUID、昵称、实体 ID 或设备 ID 筛选云端同步记录"
              placeholder="按用户 UUID、昵称、实体 ID 或设备 ID 筛选..."
              className="font-mono-num w-full min-h-[42px] md:min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] pl-9 pr-8 py-2 text-[13px]"
            />
            {userFilterInput && (
              <button
                type="button"
                onClick={() => {
                  setUserFilterInput('');
                  setUserFilter('');
                  setPage(0);
                }}
                aria-label="清空用户筛选"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <SelectDropdown
              ariaLabel="按实体类型筛选"
              value={entityType}
              options={ENTITY_OPTIONS}
              onChange={(val) => { setEntityType(val); setPage(0); }}
              minMenuWidth={224}
              className="w-full sm:w-[184px]"
            />

            <label className="inline-flex min-h-[42px] md:min-h-[38px] items-center gap-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 text-[12px] text-[var(--xq-text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeDeleted}
                onChange={(e) => { setIncludeDeleted(e.target.checked); setPage(0); }}
                className="h-4 w-4 accent-[var(--xq-accent-bg)]"
              />
              <span>含已删除墓碑</span>
            </label>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setUserFilterInput('');
                  setUserFilter('');
                  setEntityType('');
                  setIncludeDeleted(false);
                  setPage(0);
                }}
                className="min-h-[36px] px-2 text-[12px] text-[var(--xq-text-muted)] hover:text-[var(--xq-accent)]"
              >
                重置
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-[12px] text-[var(--xq-text-muted)]">
          <span className="font-mono-num">共检索到 {total.toLocaleString()} 条同步实体{total > PAGE_SIZE ? `（第 ${page + 1}/${totalPages} 页）` : ''}</span>
          <span className="hidden md:inline">棋谱记录支持打开微型象棋盘步进核验</span>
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
          aria-label="云端同步数据表格"
          className="hidden md:block rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden"
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/50 text-[12px] text-[var(--xq-text-muted)] whitespace-nowrap">
                  <th className="py-2.5 px-4 text-left font-medium">所属用户</th>
                  <th className="py-2.5 px-3 text-left font-medium">类型 / Entity ID</th>
                  <th className="py-2.5 px-3 text-left font-medium">标题摘要 / 指纹</th>
                  <th className="py-2.5 px-3 text-right font-medium">版本</th>
                  <th className="py-2.5 px-3 text-right font-medium">大小</th>
                  <th className="py-2.5 px-3 text-left font-medium">来源设备</th>
                  <th className="py-2.5 px-3 text-left font-medium">更新时间</th>
                  <th className="py-2.5 px-4 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--xq-border)]">
                {loading && records.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[var(--xq-text-muted)]">
                      加载中...
                    </td>
                  </tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[var(--xq-text-muted)]">
                      暂无匹配的云端同步记录
                    </td>
                  </tr>
                ) : (
                  records.map((r) => {
                    const isSelected =
                      inspectKey?.userId === r.userId &&
                      inspectKey?.entityType === r.entityType &&
                      inspectKey?.entityId === r.entityId;
                    return (
                      <tr
                        key={`${r.userId}-${r.entityType}-${r.entityId}`}
                        onClick={() => openInspector(r)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[var(--xq-accent-soft)]'
                            : 'hover:bg-[var(--xq-bg-elevated)]/50'
                        }`}
                      >
                        <td
                          className="py-2.5 px-4"
                          onClick={(e) => {
                            if (onInspectUser) e.stopPropagation();
                          }}
                        >
                          <div className="font-medium text-[var(--xq-text-primary)]">{r.nickname}</div>
                          {onInspectUser ? (
                            <button
                              type="button"
                              onClick={() => onInspectUser(r.userId)}
                              title={`查看用户 ${r.userId}`}
                              className="inline-flex items-center gap-1 font-mono-num text-[11px] text-[var(--xq-accent)] hover:underline cursor-pointer"
                            >
                              <span>{truncateId(r.userId, 8, 4)}</span>
                              <ExternalLink className="h-3 w-3" />
                            </button>
                          ) : (
                            <div className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                              {truncateId(r.userId, 8, 4)}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-[12px] font-medium text-[var(--xq-celadon)]">
                            {formatEntityTypeLabel(r.entityType)}
                          </div>
                          <div className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                            {r.entityId}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 max-w-[280px]">
                          <div className="truncate text-[var(--xq-text-primary)]">
                            {r.titlePreview || '—'}
                            {r.deleted && (
                              <span className="ml-2 text-[11px] font-semibold text-[var(--xq-amber)]">
                                · 已删除墓碑
                              </span>
                            )}
                          </div>
                          <div className="font-mono-num text-[11px] text-[var(--xq-text-muted)] truncate">
                            {r.fingerprint}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-[12px]">
                          v{r.serverVersion}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num text-[12px]">
                          {formatBytes(r.payloadBytes)}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-text-secondary)]">
                          {r.deviceId}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-text-muted)] whitespace-nowrap">
                          {formatDateTime(r.updatedAt)}
                        </td>
                        <td
                          className="py-2.5 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openInspector(r)}
                              aria-label={`检视 ${r.entityId}`}
                              className="rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] whitespace-nowrap"
                            >
                              检视
                            </button>
                            {!r.deleted && (
                              <button
                                type="button"
                                onClick={() => requestDelete(r, false)}
                                aria-label={`软删除 ${r.entityId}`}
                                className="rounded-md border border-[var(--xq-amber)]/45 bg-[var(--xq-amber-soft)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--xq-amber)] hover:brightness-110 whitespace-nowrap"
                              >
                                软删
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => requestDelete(r, true)}
                              aria-label={`物理删除 ${r.entityId}`}
                              className="rounded-md border border-[var(--xq-crimson)]/45 bg-[var(--xq-crimson-soft)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--xq-crimson)] hover:brightness-110 whitespace-nowrap"
                            >
                              物理删
                            </button>
                          </div>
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
        <section aria-label="云端同步记录卡片列表" className="md:hidden space-y-3">
          {records.length === 0 ? (
            <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] py-10 text-center text-[13px] text-[var(--xq-text-muted)]">
              暂无匹配的云端同步记录
            </div>
          ) : (
            records.map((r) => (
              <article
                key={`${r.userId}-${r.entityType}-${r.entityId}`}
                className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[var(--xq-text-primary)] break-words">
                      {r.titlePreview || r.entityId}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px]">
                      <span className="font-medium text-[var(--xq-celadon)]">
                        {formatEntityTypeLabel(r.entityType)}
                      </span>
                      <span className="text-[var(--xq-text-muted)]">·</span>
                      <span className="text-[var(--xq-text-secondary)]">{r.nickname}</span>
                      {r.deleted && (
                        <>
                          <span className="text-[var(--xq-text-muted)]">·</span>
                          <span className="font-semibold text-[var(--xq-amber)]">已删除墓碑</span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="font-mono-num text-[12px] text-[var(--xq-text-muted)] shrink-0">
                    v{r.serverVersion}
                  </span>
                </div>

                <div className="font-mono-num text-[11px] text-[var(--xq-text-muted)] flex flex-wrap gap-x-2">
                  <span>{r.entityId}</span>
                  <span>·</span>
                  <span>{formatBytes(r.payloadBytes)}</span>
                  <span>·</span>
                  <span>{r.deviceId}</span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openInspector(r)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-elevated)] text-[12px] font-medium"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>检视</span>
                  </button>
                  {!r.deleted ? (
                    <button
                      type="button"
                      onClick={() => requestDelete(r, false)}
                      className="min-h-[44px] rounded-lg border border-[var(--xq-amber)]/45 bg-[var(--xq-amber-soft)] text-[12px] font-medium text-[var(--xq-amber)]"
                    >
                      软删
                    </button>
                  ) : (
                    <div className="min-h-[44px] flex items-center justify-center text-[11px] text-[var(--xq-text-muted)]">
                      已是墓碑
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => requestDelete(r, true)}
                    className="min-h-[44px] rounded-lg border border-[var(--xq-crimson)]/45 bg-[var(--xq-crimson-soft)] text-[12px] font-medium text-[var(--xq-crimson)]"
                  >
                    物理删
                  </button>
                </div>
              </article>
            ))
          )}
        </section>
      )}

      {/* Pagination Bar */}
      {!error && total > PAGE_SIZE && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-4 py-2.5 text-[12px] text-[var(--xq-text-secondary)]">
          <span className="font-mono-num">
            共 {total.toLocaleString()} 条 · 第 {page + 1} / {totalPages} 页
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 0 || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>上一页</span>
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-2.5 text-[12px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)] disabled:opacity-40"
            >
              <span>下一页</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Cloud Sync Record Inspector Drawer (640px Desktop / Bottom Sheet Mobile) */}
      <ResponsiveDrawer
        open={Boolean(inspectKey)}
        onClose={() => {
          setInspectKey(null);
          setInspectDetail(null);
        }}
        title={
          inspectDetail
            ? `${formatEntityTypeLabel(inspectDetail.entityType)}检视 · ${inspectDetail.titlePreview || inspectDetail.entityId}`
            : '读取云端记录详情...'
        }
        subtitle={
          inspectDetail
            ? `${inspectDetail.entityId} · v${inspectDetail.serverVersion} · ${formatBytes(inspectDetail.payloadBytes)}`
            : undefined
        }
        widthClass="md:w-[640px]"
        footer={
          inspectDetail && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                来源设备 {inspectDetail.deviceId} · 更新于 {formatDateTime(inspectDetail.updatedAt)}
              </span>
              <div className="flex items-center gap-2">
                {!inspectDetail.deleted && (
                  <button
                    type="button"
                    onClick={() => requestDelete(inspectDetail, false)}
                    className="min-h-[40px] md:min-h-[34px] rounded-lg border border-[var(--xq-amber)]/45 bg-[var(--xq-amber-soft)] px-3 text-[12px] font-medium text-[var(--xq-amber)]"
                  >
                    软删墓碑
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => requestDelete(inspectDetail, true)}
                  className="min-h-[40px] md:min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-[var(--xq-crimson)]/45 bg-[var(--xq-crimson-soft)] px-3 text-[12px] font-semibold text-[var(--xq-crimson)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>物理删除</span>
                </button>
              </div>
            </div>
          )
        }
      >
        {inspectLoading || !inspectDetail ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-64 rounded-lg bg-[var(--xq-bg-elevated)]" />
            <div className="h-40 rounded-lg bg-[var(--xq-bg-elevated)]" />
          </div>
        ) : (
          <>
            {/* Embedded Mini Xiangqi Board for Game / FEN records */}
            {(inspectDetail.entityType === 'game' ||
              Boolean(inspectDetail.payload?.pgn) ||
              Boolean(inspectDetail.payload?.fen)) && (
              <XiangqiMiniBoard
                pgn={inspectDetail.payload?.pgn}
                fen={inspectDetail.payload?.fen}
                moves={inspectDetail.payload?.moves}
                redFallback={inspectDetail.payload?.red}
                blackFallback={inspectDetail.payload?.black}
              />
            )}

            {/* PGN / JSON Payload Switcher */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="净荷内容视图"
                  className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5"
                >
                  {inspectDetail.payload?.pgn && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={payloadTab === 'pgn'}
                      onClick={() => setPayloadTab('pgn')}
                      className={`min-h-[32px] rounded-md px-3 text-[12px] font-medium ${
                        payloadTab === 'pgn'
                          ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                          : 'text-[var(--xq-text-muted)]'
                      }`}
                    >
                      棋谱 PGN 原文
                    </button>
                  )}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={payloadTab === 'json'}
                    onClick={() => setPayloadTab('json')}
                    className={`min-h-[32px] rounded-md px-3 text-[12px] font-medium ${
                      payloadTab === 'json'
                        ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                        : 'text-[var(--xq-text-muted)]'
                    }`}
                  >
                    完整 JSON 净荷
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      payloadTab,
                      payloadTab === 'pgn' && inspectDetail.payload?.pgn
                        ? inspectDetail.payload.pgn
                        : JSON.stringify(inspectDetail.payload, null, 2),
                    )
                  }
                  className="inline-flex items-center gap-1 text-[12px] text-[var(--xq-text-secondary)] hover:text-[var(--xq-accent)]"
                >
                  {copiedFlag === payloadTab ? (
                    <Check className="h-3.5 w-3.5 text-[var(--xq-jade)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedFlag === payloadTab ? '已复制' : '复制内容'}</span>
                </button>
              </div>

              {payloadTab === 'pgn' && inspectDetail.payload?.pgn ? (
                <pre className="font-mono-num rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3.5 text-[12px] leading-relaxed overflow-x-auto whitespace-pre-wrap break-all max-h-72 overflow-y-auto">
                  {inspectDetail.payload.pgn}
                </pre>
              ) : (
                <div className="space-y-2">
                  <input
                    type="search"
                    value={jsonSearch}
                    onChange={(e) => setJsonSearch(e.target.value)}
                    aria-label="检索 JSON 净荷字段"
                    placeholder="检索 JSON 键名或字段值..."
                    className="font-mono-num w-full min-h-[36px] rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[12px]"
                  />
                  <div className="font-mono-num rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3 text-[12px] leading-relaxed max-h-72 overflow-auto">
                    {filteredJsonLines.length === 0 ? (
                      <div className="py-4 text-center text-[var(--xq-text-muted)]">
                        未检索到匹配的 JSON 行
                      </div>
                    ) : (
                      filteredJsonLines.map((item) => (
                        <div
                          key={item.no}
                          className={`flex gap-3 whitespace-pre-wrap break-all ${
                            item.matched ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]' : ''
                          }`}
                        >
                          <span className="select-none text-[11px] text-[var(--xq-text-muted)] w-6 text-right shrink-0">
                            {item.no}
                          </span>
                          <span>{item.line}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </ResponsiveDrawer>

      {confirmState && (
        <ConfirmDialog
          {...confirmState}
          loading={confirmLoading}
          onCancel={() => !confirmLoading && setConfirmState(null)}
        />
      )}
    </div>
  );
}
