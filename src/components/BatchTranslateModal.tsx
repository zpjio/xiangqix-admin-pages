import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Languages,
  RotateCcw,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { failedSlotKey, groupFailedSlotsByLocale } from '../lib/i18nHelpers';
import type { AdminApiClient } from '../services/adminApi';
import {
  TARGET_LOCALES,
  type I18nEntityType,
  type LocaleCode,
  type ToastItem,
  type TriggerTranslateResultItem,
} from '../types/admin';
import { LOCALE_LABELS } from './LocaleTabsEditor';

type BatchScope = 'selected' | '5' | '20' | '50' | 'all';

const CHUNK_SIZE = 5;

export interface BatchTranslateModalProps {
  open: boolean;
  entityType: I18nEntityType | string;
  entityLabel: string;
  api: AdminApiClient;
  defaultLocales?: LocaleCode[];
  selectedEntityIds?: string[];
  /** Full list of known entity IDs (needed to paginate cleanly when `force = true` without repeating row 1..5). */
  allEntityIds?: string[];
  /** Optional list of entity IDs with missing/stale translations for deterministic non-force pagination. */
  pendingEntityIds?: string[];
  /** Optional hint showing how many items currently have missing/stale translations. */
  pendingEstimate?: number;
  initialScope?: BatchScope;
  onClose: () => void;
  onProgressReload?: () => Promise<void> | void;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
}

export function BatchTranslateModal({
  open,
  entityType,
  entityLabel,
  api,
  defaultLocales,
  selectedEntityIds,
  allEntityIds,
  pendingEntityIds,
  pendingEstimate,
  initialScope,
  onClose,
  onProgressReload,
  onNotify,
}: BatchTranslateModalProps) {
  const selIds = useMemo(() => selectedEntityIds ?? [], [selectedEntityIds]);
  const fullIds = useMemo(() => allEntityIds ?? [], [allEntityIds]);
  const pendingIds = useMemo(() => pendingEntityIds ?? [], [pendingEntityIds]);

  const [scope, setScope] = useState<BatchScope>('20');
  const [locales, setLocales] = useState<LocaleCode[]>(() =>
    defaultLocales && defaultLocales.length > 0 ? defaultLocales : [...TARGET_LOCALES],
  );
  const [force, setForce] = useState(false);
  const [markReviewed, setMarkReviewed] = useState(false);

  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [processedSlots, setProcessedSlots] = useState(0);
  const [plannedSlots, setPlannedSlots] = useState<number | null>(null);
  const [succeededCount, setSucceededCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [chunkIndex, setChunkIndex] = useState(0);
  const [failedItems, setFailedItems] = useState<TriggerTranslateResultItem[]>([]);
  const [retryingKey, setRetryingKey] = useState<string | null>(null);
  const [retryingAll, setRetryingAll] = useState(false);

  const cancelRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    setLocales(
      defaultLocales && defaultLocales.length > 0 ? [...defaultLocales] : [...TARGET_LOCALES],
    );
    if (initialScope && (initialScope !== 'selected' || selIds.length > 0)) {
      setScope(initialScope);
    } else {
      setScope(selIds.length > 0 ? 'selected' : '20');
    }
    setForce(false);
    setMarkReviewed(false);
    setRunning(false);
    setFinished(false);
    setCancelled(false);
    setProcessedSlots(0);
    setPlannedSlots(null);
    setSucceededCount(0);
    setFailedCount(0);
    setChunkIndex(0);
    setFailedItems([]);
    setRetryingKey(null);
    setRetryingAll(false);
    cancelRef.current = false;
  }, [open, defaultLocales, initialScope, selIds.length]);

  useEffect(() => {
    return () => {
      cancelRef.current = true;
      abortRef.current?.abort();
    };
  }, []);

  if (!open) return null;

  const isBusy = running || retryingAll || retryingKey !== null;
  const markStatus: 'machine' | 'reviewed' = markReviewed ? 'reviewed' : 'machine';

  const toggleLocale = (loc: LocaleCode) => {
    setLocales((prev) => {
      if (prev.includes(loc)) {
        return prev.length > 1 ? prev.filter((l) => l !== loc) : prev;
      }
      return [...prev, loc];
    });
  };

  const handleStop = () => {
    cancelRef.current = true;
    abortRef.current?.abort();
    setCancelled(true);
  };

  const upsertFailedItems = (
    current: TriggerTranslateResultItem[],
    incoming: TriggerTranslateResultItem[],
  ): TriggerTranslateResultItem[] => {
    const map = new Map<string, TriggerTranslateResultItem>();
    for (const item of current) {
      map.set(failedSlotKey(item.entityId, item.locale), item);
    }
    for (const item of incoming) {
      map.set(failedSlotKey(item.entityId, item.locale), item);
    }
    return Array.from(map.values());
  };

  const handleStart = async () => {
    if (isBusy || locales.length === 0) return;

    const useExplicitPending =
      scope !== 'selected' && !force && pendingIds.length > 0;
    const useExplicitIds =
      scope === 'selected' || (force && fullIds.length > 0) || useExplicitPending;
    if (force && scope !== 'selected' && fullIds.length === 0) {
      onNotify('当前视图无法获取全量 ID，强制重翻请先勾选具体条目或前往具体列表页操作', 'warning');
      return;
    }

    const explicitSourceIds = useExplicitPending ? pendingIds : fullIds;
    const explicitTargetIds = (() => {
      if (scope === 'selected') return selIds;
      if (scope === 'all') return explicitSourceIds;
      const cap = Number.parseInt(scope, 10);
      return explicitSourceIds.slice(0, cap);
    })();

    const maxItems = (() => {
      if (scope === 'selected') return selIds.length;
      if (scope === 'all') {
        if (useExplicitIds) return explicitTargetIds.length;
        return typeof pendingEstimate === 'number' && pendingEstimate > 0
          ? pendingEstimate
          : 500;
      }
      return Number.parseInt(scope, 10);
    })();

    if (useExplicitIds && explicitTargetIds.length === 0) {
      onNotify('没有可执行翻译的条目', 'warning');
      return;
    }

    setRunning(true);
    setFinished(false);
    setCancelled(false);
    setProcessedSlots(0);
    setSucceededCount(0);
    setFailedCount(0);
    setChunkIndex(0);
    setFailedItems([]);
    cancelRef.current = false;

    const estTotalItems = useExplicitIds
      ? explicitTargetIds.length
      : scope === 'all'
        ? pendingEstimate ?? null
        : maxItems;
    setPlannedSlots(estTotalItems !== null ? estTotalItems * locales.length : null);

    let totalAttempted = 0;
    let totalSucceeded = 0;
    let totalFailed = 0;
    let collectedFailed: TriggerTranslateResultItem[] = [];
    let haltedByCircuitBreaker = false;
    let haltedReason = '';

    let offset = 0;
    let batchNo = 0;
    const seenFailedKeys = new Set<string>();

    try {
      while (!cancelRef.current) {
        let reqBody;
        let currentChunkIds: string[] = [];
        if (useExplicitIds) {
          if (offset >= explicitTargetIds.length) break;
          currentChunkIds = explicitTargetIds.slice(offset, offset + CHUNK_SIZE);
          offset += currentChunkIds.length;
          reqBody = {
            entityType,
            entityIds: currentChunkIds,
            targetLocales: locales,
            force,
            markStatus,
          };
        } else {
          const itemsDoneApprox = Math.floor(offset);
          if (scope !== 'all' && itemsDoneApprox >= maxItems) break;
          const remaining = scope === 'all' ? CHUNK_SIZE : Math.min(CHUNK_SIZE, maxItems - itemsDoneApprox);
          if (remaining <= 0) break;
          offset += remaining;
          reqBody = {
            entityType,
            targetLocales: locales,
            force: false,
            limit: remaining,
            markStatus,
          };
        }

        batchNo += 1;
        setChunkIndex(batchNo);

        const controller = new AbortController();
        abortRef.current = controller;

        let res;
        try {
          res = await api.triggerI18nTranslate(reqBody, controller.signal);
        } catch (err) {
          if (controller.signal.aborted || cancelRef.current) {
            break;
          }
          const msg = err instanceof Error ? err.message : '翻译请求异常';
          if (currentChunkIds.length > 0) {
            const chunkErrors: TriggerTranslateResultItem[] = [];
            for (const cid of currentChunkIds) {
              for (const loc of locales) {
                chunkErrors.push({ entityId: cid, locale: loc, status: 'failed', error: msg });
              }
            }
            totalAttempted += chunkErrors.length;
            totalFailed += chunkErrors.length;
            collectedFailed = upsertFailedItems(collectedFailed, chunkErrors);
            setFailedItems(collectedFailed);
            setProcessedSlots(totalAttempted);
            setFailedCount(totalFailed);
          }
          haltedByCircuitBreaker = true;
          haltedReason = msg;
          break;
        } finally {
          abortRef.current = null;
        }

        if (res.attempted === 0) {
          if (useExplicitIds && offset < explicitTargetIds.length) {
            continue;
          }
          break;
        }

        totalAttempted += res.attempted;
        totalSucceeded += res.succeeded;
        totalFailed += res.failed;

        const batchErrs = res.results.filter((r) => r.status !== 'succeeded');
        const allRepeatedFails =
          !useExplicitIds &&
          batchErrs.length === res.results.length &&
          batchErrs.every((r) => seenFailedKeys.has(failedSlotKey(r.entityId, r.locale)));
        if (batchErrs.length > 0) {
          for (const e of batchErrs) seenFailedKeys.add(failedSlotKey(e.entityId, e.locale));
          collectedFailed = upsertFailedItems(collectedFailed, batchErrs);
          setFailedItems(collectedFailed);
        }

        setProcessedSlots(totalAttempted);
        setSucceededCount(totalSucceeded);
        setFailedCount(totalFailed);

        await onProgressReload?.();

        if (allRepeatedFails || (res.succeeded === 0 && res.failed > 0)) {
          haltedByCircuitBreaker = true;
          haltedReason = batchErrs[0]?.error || '整批翻译均失败，已自动熔断停止';
          break;
        }
      }
    } finally {
      abortRef.current = null;
      setRunning(false);
      setFinished(true);
      await onProgressReload?.();
    }

    if (cancelRef.current) {
      onNotify(
        `已停止翻译任务：已保存成功 ${totalSucceeded} 条${totalFailed > 0 ? `，失败 ${totalFailed} 条（可在弹窗内一键重试）` : ''}`,
        'info',
      );
    } else if (haltedByCircuitBreaker) {
      onNotify(`翻译已自动停止：${haltedReason}（已保留成功 ${totalSucceeded} 条）`, 'error');
    } else if (totalAttempted === 0) {
      onNotify('当前范围内所有目标语种均已是最新译文，无需重复翻译', 'info');
    } else if (totalFailed > 0) {
      const firstErr = collectedFailed[0]?.error;
      onNotify(
        `批量翻译完成：共 ${totalAttempted} 条，成功 ${totalSucceeded} 条，失败 ${totalFailed} 条${firstErr ? `（${firstErr}）` : ''} — 可直接点击「重试失败项」`,
        'warning',
      );
    } else {
      onNotify(`批量 AI 翻译完成：成功入库 ${totalSucceeded} 条译文`, 'success');
    }
  };

  const handleRetryFailed = async (targets: TriggerTranslateResultItem[], singleKey?: string) => {
    if (isBusy || targets.length === 0) return;
    cancelRef.current = false;
    setCancelled(false);
    if (singleKey) {
      setRetryingKey(singleKey);
    } else {
      setRetryingAll(true);
    }

    const chunks = groupFailedSlotsByLocale(targets, CHUNK_SIZE);
    let fixedCount = 0;
    let stillFailedCount = 0;
    let currentFailed = [...failedItems];

    try {
      for (const chunk of chunks) {
        if (cancelRef.current) break;
        const controller = new AbortController();
        abortRef.current = controller;
        try {
          const res = await api.triggerI18nTranslate(
            {
              entityType,
              entityIds: chunk.entityIds,
              targetLocales: [chunk.locale],
              force: true,
              markStatus,
            },
            controller.signal,
          );
          const resolvedKeys = new Set<string>();
          const updatedErrs: TriggerTranslateResultItem[] = [];
          for (const r of res.results) {
            const key = failedSlotKey(r.entityId, r.locale);
            if (r.status === 'succeeded') {
              resolvedKeys.add(key);
              fixedCount += 1;
            } else {
              updatedErrs.push(r);
              stillFailedCount += 1;
            }
          }
          currentFailed = upsertFailedItems(
            currentFailed.filter((item) => !resolvedKeys.has(failedSlotKey(item.entityId, item.locale))),
            updatedErrs,
          );
          setFailedItems(currentFailed);
          setSucceededCount((n) => n + resolvedKeys.size);
          setFailedCount(currentFailed.length);
          await onProgressReload?.();
        } catch (err) {
          if (controller.signal.aborted || cancelRef.current) break;
          const msg = err instanceof Error ? err.message : '重试请求异常';
          const failedBatch = chunk.entityIds.map((entityId) => ({
            entityId,
            locale: chunk.locale,
            status: 'failed',
            error: msg,
          }));
          currentFailed = upsertFailedItems(currentFailed, failedBatch);
          setFailedItems(currentFailed);
          stillFailedCount += failedBatch.length;
        } finally {
          abortRef.current = null;
        }
      }
    } finally {
      abortRef.current = null;
      setRetryingKey(null);
      setRetryingAll(false);
    }

    if (cancelRef.current) {
      onNotify(`已停止重试：本次补回 ${fixedCount} 条`, 'info');
    } else if (stillFailedCount === 0 && fixedCount > 0) {
      onNotify(`失败项全部重试成功（补回 ${fixedCount} 条）`, 'success');
    } else if (fixedCount > 0) {
      onNotify(`重试完成：补回 ${fixedCount} 条，仍有 ${stillFailedCount} 条失败`, 'warning');
    } else {
      const firstErr = currentFailed[0]?.error || '重试仍未通过';
      onNotify(`重试失败：${firstErr}`, 'error');
    }
  };

  const progressPct =
    plannedSlots && plannedSlots > 0
      ? Math.min(100, Math.round((processedSlots / plannedSlots) * 100))
      : running
        ? 50
        : finished
          ? 100
          : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Languages className="h-5 w-5 text-violet-400 shrink-0" />
            <div>
              <h3 className="text-[15px] font-semibold text-[var(--xq-text-primary)]">
                批量 AI 翻译 · {entityLabel}
              </h3>
              <p className="mt-0.5 text-[11px] text-[var(--xq-text-muted)]">
                每批 {CHUNK_SIZE} 条自动分片调度（4 路并发），已完成译文实时落库，可随时停止或单独重试失败项。
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="关闭批量翻译面板"
            className="rounded-lg p-1.5 text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)] disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scope selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--xq-text-secondary)]">执行数量 / 范围</span>
            {typeof pendingEstimate === 'number' && pendingEstimate > 0 && (
              <span className="text-[11px] text-[var(--xq-text-muted)]">
                待补全约 {pendingEstimate} 条
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {selIds.length > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setScope('selected')}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                  scope === 'selected'
                    ? 'border-violet-500/60 bg-violet-500/20 text-violet-200'
                    : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)]'
                }`}
              >
                仅已选 ({selIds.length})
              </button>
            )}
            {(
              [
                { id: '5', label: '试跑 5 条' },
                { id: '20', label: '20 条' },
                { id: '50', label: '50 条' },
                { id: 'all', label: '全部剩余' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={isBusy}
                onClick={() => setScope(opt.id)}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                  scope === opt.id
                    ? 'border-violet-500/60 bg-violet-500/20 text-violet-200'
                    : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Locale selector */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[var(--xq-text-secondary)]">目标语种</span>
          <div className="flex flex-wrap items-center gap-2">
            {TARGET_LOCALES.map((loc) => {
              const active = locales.includes(loc);
              return (
                <button
                  key={loc}
                  type="button"
                  disabled={isBusy}
                  onClick={() => toggleLocale(loc)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                    active
                      ? 'border-violet-500/60 bg-violet-500/20 text-violet-200'
                      : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-muted)]'
                  }`}
                >
                  {LOCALE_LABELS[loc].full}
                </button>
              );
            })}
          </div>
        </div>

        {/* Force overwrite & status graduation options */}
        <div className="space-y-2">
          <label className="flex items-start gap-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-2.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={force}
              disabled={isBusy}
              onChange={(e) => setForce(e.target.checked)}
              className="mt-0.5 accent-violet-500"
            />
            <span className="text-[var(--xq-text-secondary)] leading-relaxed">
              <b className="text-[var(--xq-text-primary)]">强制重翻</b>（覆盖已有译文）
              <span className="block text-[11px] text-[var(--xq-text-muted)]">
                适合优化提示词后重刷已有 AI 译文，建议先选「试跑 5 条 + 强制重翻」抽检满意再跑全部。
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-2.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={markReviewed}
              disabled={isBusy}
              onChange={(e) => setMarkReviewed(e.target.checked)}
              className="mt-0.5 accent-sky-500"
            />
            <span className="text-[var(--xq-text-secondary)] leading-relaxed">
              <b className="text-[var(--xq-text-primary)]">译后标记为「已复核」</b>
              <span className="block text-[11px] text-[var(--xq-text-muted)]">
                不勾选时默认为「AI已译」（violet 标签）；勾选后成功入库的译文将直接标记为「已复核」（sky 标签）。
              </span>
            </span>
          </label>
        </div>

        {/* Progress box */}
        {(running || finished) && (
          <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--xq-text-primary)] flex items-center gap-1.5">
                {running ? (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-violet-400 animate-pulse" />
                    <span>正在执行第 {chunkIndex} 批…</span>
                  </>
                ) : retryingAll ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5 text-violet-400 animate-spin" />
                    <span>正在批量重试失败项…</span>
                  </>
                ) : cancelled ? (
                  <span className="text-amber-400">任务已手动停止（已完成部分已保留）</span>
                ) : failedItems.length > 0 ? (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                    <span>已完成（{failedItems.length} 项失败待重试）</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--xq-jade)]" />
                    <span>翻译任务完成</span>
                  </>
                )}
              </span>
              <span className="font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                {plannedSlots !== null ? `${processedSlots} / ${plannedSlots} 条` : `已处理 ${processedSlots} 条`}
              </span>
            </div>

            <div className="h-2 rounded-full bg-[var(--xq-bg-elevated)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  failedItems.length > 0 && succeededCount === 0
                    ? 'bg-rose-500'
                    : cancelled
                      ? 'bg-amber-400'
                      : 'bg-violet-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex items-center gap-4 text-[11px] font-mono-num">
              <span className="text-[var(--xq-jade)]">成功 {succeededCount}</span>
              <span className={failedItems.length > 0 ? 'text-rose-400' : 'text-[var(--xq-text-muted)]'}>
                待重试失败 {failedItems.length}
              </span>
            </div>

            {failedItems.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-[11px] text-rose-200 divide-y divide-rose-500/20">
                {failedItems.map((err) => {
                  const key = failedSlotKey(err.entityId, err.locale);
                  const isThisRetrying = retryingKey === key;
                  return (
                    <div key={key} className="flex items-start justify-between gap-2 py-1.5 first:pt-0.5 last:pb-0.5">
                      <div className="min-w-0 break-words leading-relaxed">
                        <span className="font-mono text-rose-100">{err.entityId}</span>{' '}
                        <span className="rounded bg-rose-500/25 px-1 py-0.2 font-mono text-[10px]">
                          {err.locale}
                        </span>
                        <div className="text-rose-300/95 break-words mt-0.5">
                          {err.error || '翻译失败（未返回具体错误详情）'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRetryFailed([err], key)}
                        className="shrink-0 inline-flex items-center gap-1 rounded border border-rose-400/40 bg-rose-500/20 px-2 py-1 text-[10px] font-medium text-rose-100 hover:bg-rose-500/30 disabled:opacity-50 cursor-pointer"
                      >
                        <RotateCcw className={`h-2.5 w-2.5 ${isThisRetrying ? 'animate-spin' : ''}`} />
                        <span>{isThisRetrying ? '重试中' : '重试'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--xq-border)]">
          {running || retryingAll ? (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>立即停止（保留已完成）</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[38px] rounded-lg border border-[var(--xq-border)] px-4 py-2 text-xs font-medium text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] cursor-pointer"
              >
                {finished ? '关闭' : '取消'}
              </button>
              {failedItems.length > 0 && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleRetryFailed(failedItems)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/20 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>重试失败项 ({failedItems.length})</span>
                </button>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleStart()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{finished ? '再次执行' : '开始 AI 翻译'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
