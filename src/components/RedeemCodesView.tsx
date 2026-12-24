import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FlaskConical,
  KeyRound,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  aggregateCodeBatches,
  buildCodesCsv,
  getRedeemCodeStatus,
  normalizeRedeemCode,
} from '../lib/adminLogic';
import { formatDateShort, formatDateTime, truncateId } from '../lib/format';
import type { AdminApiClient } from '../services/adminApi';
import type {
  BatchSummary,
  GenerateCodesResponse,
  PlanCode,
  RedeemCodeDerivedStatus,
  RedeemCodeRecord,
  RedeemCodeStatusFilter,
  RedeemSimulateResponse,
  RedemptionRecord,
  ToastItem,
} from '../types/admin';
import { ConfirmDialog } from './ConfirmDialog';
import { ResponsiveDrawer } from './ResponsiveDrawer';

interface RedeemCodesViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  onInspectUser: (userId: string) => void;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
  onDataMutated: () => void;
}

type SubView = 'ledger' | 'redemptions' | 'simulator';

type PendingAction =
  | { kind: 'revoke-single'; code: RedeemCodeRecord }
  | { kind: 'delete-single'; code: RedeemCodeRecord }
  | { kind: 'revoke-selected'; ids: string[] }
  | { kind: 'delete-selected'; ids: string[] }
  | { kind: 'revoke-batch'; batch: BatchSummary }
  | { kind: 'delete-batch'; batch: BatchSummary };

const PAGE_SIZE = 100;

const STATUS_FILTER_OPTIONS: { id: RedeemCodeStatusFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'active', label: '可用' },
  { id: 'unused', label: '未核销' },
  { id: 'exhausted', label: '已领完' },
  { id: 'expired', label: '已过期' },
  { id: 'revoked', label: '已作废' },
];

function formatPlanLabel(planCode?: string): string {
  if (planCode === 'member_yearly') return 'Pro 年卡/终身';
  if (planCode === 'member') return 'Pro 会员';
  return planCode || 'Pro 会员';
}

function getDefaultBatchName(): string {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  return `promo-${ym}`;
}

function StatusBadge({ status }: { status: RedeemCodeDerivedStatus }) {
  const cfg: Record<RedeemCodeDerivedStatus, { label: string; cls: string }> = {
    active: {
      label: '可用',
      cls: 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]',
    },
    exhausted: {
      label: '已领完',
      cls: 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-elevated)] text-[var(--xq-text-muted)]',
    },
    expired: {
      label: '已过期',
      cls: 'border-[var(--xq-amber)]/40 bg-[var(--xq-amber)]/10 text-[var(--xq-amber)]',
    },
    revoked: {
      label: '已作废',
      cls: 'border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]',
    },
  };
  const item = cfg[status];
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${item.cls}`}
    >
      {item.label}
    </span>
  );
}

export function RedeemCodesView({
  api,
  refreshSignal,
  onInspectUser,
  onNotify,
  onDataMutated,
}: RedeemCodesViewProps) {
  const [subView, setSubView] = useState<SubView>('ledger');
  const [batchFilter, setBatchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<RedeemCodeStatusFilter>('all');
  const [page, setPage] = useState(1);
  const [codes, setCodes] = useState<RedeemCodeRecord[]>([]);
  const [totalCodes, setTotalCodes] = useState<number>(0);
  const [redemptions, setRedemptions] = useState<RedemptionRecord[]>([]);
  const [serverBatches, setServerBatches] = useState<BatchSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Selection & mutation state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [mutating, setMutating] = useState(false);

  // Batch generator drawer state
  const [genDrawerOpen, setGenDrawerOpen] = useState(false);
  const [genBatch, setGenBatch] = useState(getDefaultBatchName);
  const [genPlanCode, setGenPlanCode] = useState<PlanCode>('member');
  const [genDuration, setGenDuration] = useState(30);
  const [genCount, setGenCount] = useState(5);
  const [genMaxUses, setGenMaxUses] = useState(1);
  const [genExpireDays, setGenExpireDays] = useState('');
  const [generating, setGenerating] = useState(false);

  // One-Time Plaintext Vault
  const [vault, setVault] = useState<GenerateCodesResponse | null>(null);
  const [vaultCopied, setVaultCopied] = useState(false);
  const [vaultDownloaded, setVaultDownloaded] = useState(false);
  const [vaultCloseConfirm, setVaultCloseConfirm] = useState(false);

  // Redeem verification state
  const [simCode, setSimCode] = useState('');
  const [simLiveToken, setSimLiveToken] = useState('');
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<RedeemSimulateResponse | null>(null);
  const [simError, setSimError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const codeRes = await api.getRedeemCodes({
        batch: batchFilter.trim() || undefined,
        status: statusFilter,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      });
      const fetchedCodes = codeRes.codes || [];
      const nextTotal = typeof codeRes.total === 'number' ? codeRes.total : fetchedCodes.length;
      if (fetchedCodes.length === 0 && page > 1 && nextTotal > 0) {
        setPage(Math.max(1, Math.ceil(nextTotal / PAGE_SIZE)));
        return;
      }
      setCodes(fetchedCodes);
      setTotalCodes(nextTotal);
      setRedemptions(codeRes.redemptions || []);
      setServerBatches(Array.isArray(codeRes.batches) ? codeRes.batches : null);
      setSelectedIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载兑换码记录失败');
    } finally {
      setLoading(false);
    }
  }, [api, batchFilter, statusFilter, page]);

  const totalPages = Math.max(1, Math.ceil(totalCodes / PAGE_SIZE));

  const updateBatchFilter = useCallback((next: string) => {
    setBatchFilter(next);
    setPage(1);
  }, []);

  const updateStatusFilter = useCallback((next: RedeemCodeStatusFilter) => {
    setStatusFilter(next);
    setPage(1);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const batches = useMemo(
    () => (serverBatches !== null ? serverBatches : aggregateCodeBatches(codes)),
    [serverBatches, codes],
  );

  // Aggregate KPI metrics from server-side batches (all records, not just current page)
  const kpi = useMemo(() => {
    let totalCodeCount = 0;
    let totalUnused = 0;
    let totalUsed = 0;
    let totalActiveCapacity = 0;
    let totalInactive = 0;
    for (const b of batches) {
      totalCodeCount += b.codeCount;
      totalUnused += b.unusedCount ?? 0;
      totalUsed += b.totalUsed;
      totalActiveCapacity += b.activeCapacity ?? b.totalCapacity;
      totalInactive += (b.revokedCount ?? 0) + (b.expiredCount ?? 0);
    }
    const rate =
      totalActiveCapacity > 0
        ? Math.round((totalUsed / totalActiveCapacity) * 1000) / 10
        : 0;
    return {
      totalCodeCount,
      totalUnused,
      totalUsed,
      totalActiveCapacity,
      totalInactive,
      rate,
    };
  }, [batches]);

  // Selectable codes on current page (any code that can still be revoked or deleted)
  const selectableCodes = useMemo(
    () =>
      codes.filter(
        (c) => c.usedCount === 0 || (!c.revokedAt && c.usedCount < c.maxUses),
      ),
    [codes],
  );

  const selectedRecords = useMemo(
    () => codes.filter((c) => selectedIds.has(c.id)),
    [codes, selectedIds],
  );

  const selectedDeletableIds = useMemo(
    () => selectedRecords.filter((c) => c.usedCount === 0).map((c) => c.id),
    [selectedRecords],
  );

  const selectedRevocableIds = useMemo(
    () =>
      selectedRecords
        .filter((c) => !c.revokedAt && c.usedCount < c.maxUses)
        .map((c) => c.id),
    [selectedRecords],
  );

  const allSelectableChecked =
    selectableCodes.length > 0 &&
    selectableCodes.every((c) => selectedIds.has(c.id));

  const toggleSelectAll = () => {
    if (allSelectableChecked) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(selectableCodes.map((c) => c.id)));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      onNotify('已复制兑换码 ID', 'info');
    } catch {
      onNotify('复制失败', 'warning');
    }
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedBatch = genBatch.trim();
    if (!cleanedBatch) {
      onNotify('请填写批次标识', 'error');
      return;
    }
    if (genCount < 1 || genCount > 200) {
      onNotify('单次生成张数需在 1 ~ 200 之间', 'error');
      return;
    }
    if (genDuration < 1 || genDuration > 36500) {
      onNotify('会员有效天数需在 1 ~ 36500 之间', 'error');
      return;
    }
    setGenerating(true);
    try {
      const res = await api.generateRedeemCodes({
        batch: cleanedBatch,
        planCode: genPlanCode,
        durationDays: Math.floor(genDuration),
        count: Math.floor(genCount),
        maxUses: Math.floor(genMaxUses),
        expiresInDays: genExpireDays.trim() ? Number(genExpireDays) : undefined,
      });
      setVault(res);
      setVaultCopied(false);
      setVaultDownloaded(false);
      setGenDrawerOpen(false);
      onNotify(`已成功生成 ${res.codes.length} 张兑换码（批次：${res.batch}）`, 'success');
      await loadData();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批量生成兑换码失败', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyVault = async () => {
    if (!vault) return;
    try {
      await navigator.clipboard.writeText(vault.codes.join('\n'));
      setVaultCopied(true);
      onNotify('已复制全部明文兑换码到剪贴板', 'success');
    } catch {
      onNotify('剪贴板复制失败，请使用下载 CSV', 'warning');
    }
  };

  const handleDownloadCsv = () => {
    if (!vault) return;
    const csv = buildCodesCsv({
      codes: vault.codes,
      batch: vault.batch,
      durationDays: vault.durationDays,
      maxUses: vault.maxUses,
      expiresAt: vault.expiresAt,
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `xiangqix-codes-${vault.batch}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setVaultDownloaded(true);
    onNotify('已导出 UTF-8 CSV 兑换码清单', 'success');
  };

  const handleSendToSimulator = (code: string) => {
    setSimCode(code);
    setSimResult(null);
    setSimError(null);
    setSubView('simulator');
  };

  const handleRequestCloseVault = () => {
    if (!vaultCopied && !vaultDownloaded) {
      setVaultCloseConfirm(true);
      return;
    }
    setVault(null);
  };

  const handleExecutePendingAction = async () => {
    if (!pendingAction) return;
    setMutating(true);
    try {
      if (pendingAction.kind === 'revoke-single') {
        await api.revokeRedeemCode(pendingAction.code.id);
        onNotify(`已作废兑换码 ${truncateId(pendingAction.code.id, 8, 4)}`, 'success');
      } else if (pendingAction.kind === 'delete-single') {
        await api.deleteRedeemCode(pendingAction.code.id);
        onNotify(`已删除未核销兑换码 ${truncateId(pendingAction.code.id, 8, 4)}`, 'success');
      } else if (pendingAction.kind === 'revoke-selected') {
        const res = await api.batchActionRedeemCodes({
          action: 'revoke',
          codeIds: pendingAction.ids,
        });
        onNotify(
          `批量作废完成：已作废 ${res.affected} 张${res.skipped > 0 ? `，跳过 ${res.skipped} 张` : ''}`,
          'success',
        );
      } else if (pendingAction.kind === 'delete-selected') {
        const res = await api.batchActionRedeemCodes({
          action: 'delete',
          codeIds: pendingAction.ids,
        });
        onNotify(
          `批量删除完成：已删除 ${res.affected} 张未核销码${res.skipped > 0 ? `，保留 ${res.skipped} 张已核销码` : ''}`,
          'success',
        );
      } else if (pendingAction.kind === 'revoke-batch') {
        const res = await api.batchActionRedeemCodes({
          action: 'revoke',
          batch: pendingAction.batch.batch,
        });
        onNotify(
          `批次「${pendingAction.batch.batch}」已作废 ${res.affected} 张可用码`,
          'success',
        );
      } else if (pendingAction.kind === 'delete-batch') {
        const res = await api.batchActionRedeemCodes({
          action: 'delete',
          batch: pendingAction.batch.batch,
        });
        onNotify(
          `批次「${pendingAction.batch.batch}」已清理 ${res.affected} 张未核销码${res.skipped > 0 ? `，保留 ${res.skipped} 张已核销记录` : ''}`,
          'success',
        );
        if (batchFilter === pendingAction.batch.batch && res.skipped === 0) {
          updateBatchFilter('');
        }
      }
      setPendingAction(null);
      await loadData();
      onDataMutated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '操作执行失败', 'error');
    } finally {
      setMutating(false);
    }
  };

  const handleSimulateRedeem = async (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeRedeemCode(simCode);
    if (!normalized) {
      setSimError('请输入待核销的兑换码');
      return;
    }
    setSimCode(normalized);
    setSimLoading(true);
    setSimError(null);
    setSimResult(null);
    try {
      const res = await api.simulateRedeem({
        code: normalized,
        clientBearerToken: simLiveToken.trim() || undefined,
      });
      setSimResult(res);
      onNotify(
        `核销成功：${formatPlanLabel(res.planCode)}${res.newExpiresAt ? `，有效期至 ${formatDateShort(res.newExpiresAt)}` : ''}`,
        'success',
      );
      await loadData();
      onDataMutated();
    } catch (err) {
      setSimError(err instanceof Error ? err.message : '核销请求被拒绝');
    } finally {
      setSimLoading(false);
    }
  };

  const confirmDialogConfig = useMemo(() => {
    if (!pendingAction) return null;
    switch (pendingAction.kind) {
      case 'revoke-single':
        return {
          title: '确认作废该兑换码？',
          description: `批次「${pendingAction.code.batch}」的兑换码 ${truncateId(pendingAction.code.id, 8, 4)} 将立即失效，无法继续核销；已有核销记录和审计日志将保留。`,
          confirmLabel: '确认作废',
          danger: true,
        };
      case 'delete-single':
        return {
          title: '确认永久删除未核销兑换码？',
          description: `将从数据库永久移除批次「${pendingAction.code.batch}」下的未核销兑换码 ${truncateId(pendingAction.code.id, 8, 4)}，删除后不可恢复。`,
          confirmLabel: '确认删除',
          danger: true,
        };
      case 'revoke-selected':
        return {
          title: `确认批量作废 ${pendingAction.ids.length} 张兑换码？`,
          description: '选中的可用兑换码将立即作废并停止核销，已核销记录不受影响。',
          confirmLabel: '批量作废',
          danger: true,
        };
      case 'delete-selected':
        return {
          title: `确认批量删除 ${pendingAction.ids.length} 张未核销兑换码？`,
          description: '仅会永久删除未核销（已用 0 次）的兑换码，已核销记录会自动跳过并保留。',
          confirmLabel: '批量删除',
          danger: true,
        };
      case 'revoke-batch':
        return {
          title: `确认作废批次「${pendingAction.batch.batch}」剩余可用码？`,
          description: '该批次下所有尚未领完的兑换码将立即失效，已核销用户权益与历史记录不受影响。',
          confirmLabel: '作废该批次',
          danger: true,
        };
      case 'delete-batch':
        return {
          title: `确认清理批次「${pendingAction.batch.batch}」未核销码？`,
          description: `将永久删除该批次中全部 ${pendingAction.batch.unusedCount ?? 0} 张未核销兑换码；已产生核销的兑换码会自动保留。`,
          confirmLabel: '清理未核销码',
          danger: true,
        };
    }
  }, [pendingAction]);

  return (
    <div className="space-y-5">
      {/* Top Header + Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-[var(--xq-text-primary)]">
            会员兑换码管理
          </h2>
          <p className="mt-0.5 text-[12px] text-[var(--xq-text-muted)]">
            签发 Pro / 年卡兑换码、跟踪批次核销进度，支持作废停用或清理未核销记录。
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>刷新</span>
          </button>
          <button
            type="button"
            onClick={() => setGenDrawerOpen(true)}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-4 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>生成兑换码</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <section aria-label="兑换码概览指标" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5">
          <div className="text-[11px] text-[var(--xq-text-muted)]">总签发码数 / 有效额度</div>
          <div className="mt-1 font-mono-num text-[20px] font-semibold text-[var(--xq-text-primary)]">
            {kpi.totalCodeCount}
            <span className="ml-1.5 text-[12px] font-normal text-[var(--xq-text-muted)]">
              / {kpi.totalActiveCapacity} 次
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5">
          <div className="text-[11px] text-[var(--xq-text-muted)]">未核销（可清理）</div>
          <div className="mt-1 font-mono-num text-[20px] font-semibold text-[var(--xq-jade)]">
            {kpi.totalUnused}
            <span className="ml-1 text-[12px] font-normal text-[var(--xq-text-muted)]">张</span>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5">
          <div className="text-[11px] text-[var(--xq-text-muted)]">累计已核销</div>
          <div className="mt-1 flex items-baseline gap-2 font-mono-num">
            <span className="text-[20px] font-semibold text-[var(--xq-accent)]">
              {kpi.totalUsed}
            </span>
            <span className="text-[12px] text-[var(--xq-text-secondary)]">
              核销率 {kpi.rate}%
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3.5">
          <div className="text-[11px] text-[var(--xq-text-muted)]">已作废 / 已过期</div>
          <div className="mt-1 font-mono-num text-[20px] font-semibold text-[var(--xq-text-secondary)]">
            {kpi.totalInactive}
            <span className="ml-1 text-[12px] font-normal text-[var(--xq-text-muted)]">张</span>
          </div>
        </div>
      </section>

      {/* One-Time Plaintext Vault (Pinned when active) */}
      {vault && (
        <section
          aria-label="一次性明文保险箱"
          className="rounded-xl border border-[var(--xq-amber)]/50 bg-[var(--xq-bg-surface)] p-4 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2 text-[13px]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--xq-amber)] mt-0.5" />
              <div>
                <span className="font-semibold text-[var(--xq-amber)]">
                  一次性明文保险箱（批次 {vault.batch} · {formatPlanLabel(vault.planCode)} · 共 {vault.codes.length} 张）
                </span>
                <span className="block sm:inline sm:ml-2 text-[12px] text-[var(--xq-text-muted)]">
                  关闭后无法再次找回明文，请立即复制或导出 CSV
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRequestCloseVault}
              aria-label="收起明文保险箱"
              className="self-end sm:self-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
              <span>收起</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyVault}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-jade)]/45 bg-[var(--xq-jade-soft)] px-3 text-[12px] font-semibold text-[var(--xq-jade)]"
            >
              {vaultCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{vaultCopied ? '已复制全部' : '一键复制全部'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3 text-[12px] font-semibold text-[var(--xq-accent-fg)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{vaultDownloaded ? '已下载 CSV' : '下载 CSV'}</span>
            </button>
            {vault.codes[0] && (
              <button
                type="button"
                onClick={() => handleSendToSimulator(vault.codes[0])}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)]"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span>送入核销测试</span>
              </button>
            )}
          </div>

          <pre className="font-mono-num max-h-48 overflow-y-auto rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3 text-[12px] leading-relaxed text-[var(--xq-text-primary)] select-all">
            {vault.codes.join('\n')}
          </pre>
        </section>
      )}

      {/* Batch Progress Board */}
      {batches.length > 0 && (
        <section aria-label="批次核销进度看板" className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-[var(--xq-text-primary)]">
              批次看板（{batches.length} 个批次 · 点击卡片筛选明细）
            </h3>
            {batchFilter && (
              <button
                type="button"
                onClick={() => updateBatchFilter('')}
                className="text-[12px] text-[var(--xq-accent)] hover:underline"
              >
                清除批次筛选（{batchFilter}）
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {batches.map((b) => {
              const active = batchFilter === b.batch;
              const activeCap = b.activeCapacity ?? b.totalCapacity;
              const hasUnused = (b.unusedCount ?? 0) > 0;
              const hasRemaining = activeCap > b.totalUsed;
              return (
                <div
                  key={b.batch}
                  className={`rounded-xl border p-3.5 transition-colors flex flex-col justify-between gap-2.5 ${
                    active
                      ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)]'
                      : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] hover:border-[var(--xq-border-strong)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => updateBatchFilter(active ? '' : b.batch)}
                    className="text-left w-full space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[13px] font-semibold text-[var(--xq-text-primary)] truncate">
                        {b.batch}
                      </span>
                      <span className="font-mono-num text-[12px] text-[var(--xq-accent)] shrink-0">
                        {b.ratePercent}%
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1 font-mono-num text-[11px] text-[var(--xq-text-secondary)]">
                      <span>
                        {formatPlanLabel(b.planCode)} · {b.durationDays} 天
                      </span>
                      <span>
                        已核销 {b.totalUsed} / {activeCap}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--xq-bg-elevated)]">
                      <div
                        className="h-full rounded-full bg-[var(--xq-accent-bg)]"
                        style={{ width: `${Math.min(100, b.ratePercent)}%` }}
                      />
                    </div>
                  </button>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--xq-border)]/70 text-[11px]">
                    <span className="font-mono-num text-[var(--xq-text-muted)]">
                      共 {b.codeCount} 码
                      {typeof b.unusedCount === 'number' ? ` · 未用 ${b.unusedCount}` : ''}
                      {(b.revokedCount ?? 0) > 0 ? ` · 作废 ${b.revokedCount}` : ''}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {hasRemaining && (
                        <button
                          type="button"
                          onClick={() => setPendingAction({ kind: 'revoke-batch', batch: b })}
                          className="text-[var(--xq-amber)] hover:underline"
                          title="作废该批次下所有剩余可用码"
                        >
                          废弃剩余
                        </button>
                      )}
                      {hasUnused && (
                        <button
                          type="button"
                          onClick={() => setPendingAction({ kind: 'delete-batch', batch: b })}
                          className="text-[var(--xq-crimson)] hover:underline"
                          title="删除该批次下全部未核销码"
                        >
                          清理未用
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Sub-view Switcher: Ledger / Redemptions / /v1/redeem Simulator */}
      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[var(--xq-border)] p-3.5 sm:px-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="兑换码明细与核销测试"
              className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5 self-start overflow-x-auto max-w-full"
            >
              {[
                { id: 'ledger' as const, label: `兑换码台账 (${totalCodes})` },
                { id: 'redemptions' as const, label: `核销明细 (${redemptions.length})` },
                { id: 'simulator' as const, label: '核销测试' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={subView === t.id}
                  onClick={() => setSubView(t.id)}
                  className={`min-h-[34px] rounded-md px-3 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    subView === t.id
                      ? 'bg-[var(--xq-bg-surface)] text-[var(--xq-accent)] border border-[var(--xq-border)]'
                      : 'text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {subView !== 'simulator' && (
              <input
                type="search"
                value={batchFilter}
                onChange={(e) => updateBatchFilter(e.target.value)}
                aria-label="按批次号筛选"
                placeholder="按批次号精确筛选..."
                className="font-mono-num w-full sm:w-56 min-h-[36px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[12px]"
              />
            )}
          </div>

          {/* Status Filter Pills + Bulk Action Toolbar (Ledger only) */}
          {subView === 'ledger' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {STATUS_FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateStatusFilter(opt.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      statusFilter === opt.id
                        ? 'bg-[var(--xq-accent-soft)] text-[var(--xq-accent)] border border-[var(--xq-accent)]/40'
                        : 'border border-transparent bg-[var(--xq-bg-canvas)] text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {selectedIds.size > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="text-[var(--xq-text-secondary)]">
                    已选 <strong className="font-mono-num text-[var(--xq-text-primary)]">{selectedIds.size}</strong> 项
                  </span>
                  {selectedRevocableIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAction({
                          kind: 'revoke-selected',
                          ids: selectedRevocableIds,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-amber)]/45 bg-[var(--xq-amber)]/10 px-2.5 py-1 text-[11px] font-medium text-[var(--xq-amber)] hover:brightness-110"
                    >
                      <Ban className="h-3 w-3" />
                      <span>批量废弃 ({selectedRevocableIds.length})</span>
                    </button>
                  )}
                  {selectedDeletableIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAction({
                          kind: 'delete-selected',
                          ids: selectedDeletableIds,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--xq-crimson)]/45 bg-[var(--xq-crimson-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--xq-crimson)] hover:brightness-110"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>批量删除未核销 ({selectedDeletableIds.length})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="text-[11px] text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]"
                  >
                    取消
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {error && (
          <div className="p-6 text-center text-[13px] text-[var(--xq-crimson)]">{error}</div>
        )}

        {/* Tab 1: Codes Ledger */}
        {!error && subView === 'ledger' && (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/50 text-[12px] text-[var(--xq-text-muted)] whitespace-nowrap">
                    <th className="py-2.5 pl-4 pr-2 text-left w-9">
                      <input
                        type="checkbox"
                        aria-label="全选当前页可操作兑换码"
                        checked={allSelectableChecked}
                        disabled={selectableCodes.length === 0}
                        onChange={toggleSelectAll}
                        className="h-3.5 w-3.5 rounded accent-[var(--xq-accent)]"
                      />
                    </th>
                    <th className="py-2.5 px-3 text-left font-medium">兑换码 ID</th>
                    <th className="py-2.5 px-3 text-left font-medium">批次标识</th>
                    <th className="py-2.5 px-3 text-left font-medium">方案 / 天数</th>
                    <th className="py-2.5 px-3 text-left font-medium">状态</th>
                    <th className="py-2.5 px-3 text-right font-medium">已用 / 上限</th>
                    <th className="py-2.5 px-3 text-left font-medium">过期时间</th>
                    <th className="py-2.5 px-3 text-left font-medium">创建时间</th>
                    <th className="py-2.5 pl-3 pr-4 text-right font-medium">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--xq-border)]">
                  {loading && codes.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-[var(--xq-text-muted)]">
                        加载中...
                      </td>
                    </tr>
                  ) : codes.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-[var(--xq-text-muted)]">
                        暂无匹配的兑换码记录
                      </td>
                    </tr>
                  ) : (
                    codes.map((c) => {
                      const status = getRedeemCodeStatus(c);
                      const canRevoke = !c.revokedAt && c.usedCount < c.maxUses;
                      const canDelete = c.usedCount === 0;
                      const selectable = canRevoke || canDelete;
                      return (
                        <tr
                          key={c.id}
                          className="hover:bg-[var(--xq-bg-elevated)]/40 whitespace-nowrap"
                        >
                          <td className="py-2.5 pl-4 pr-2">
                            <input
                              type="checkbox"
                              aria-label={`选择兑换码 ${c.id}`}
                              checked={selectedIds.has(c.id)}
                              disabled={!selectable}
                              onChange={() => toggleSelectOne(c.id)}
                              className="h-3.5 w-3.5 rounded accent-[var(--xq-accent)] disabled:opacity-30"
                            />
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-text-primary)]">
                            <button
                              type="button"
                              onClick={() => handleCopyId(c.id)}
                              title={`点击复制完整 ID: ${c.id}`}
                              className="inline-flex items-center gap-1 hover:text-[var(--xq-accent)]"
                            >
                              <span>{truncateId(c.id, 8, 4)}</span>
                              <Copy className="h-3 w-3 opacity-50" />
                            </button>
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-celadon)]">
                            {c.batch}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[12px]">
                            {formatPlanLabel(c.planCode)} · {c.durationDays} 天
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusBadge status={status} />
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono-num text-[12px] ${
                              status === 'active'
                                ? 'text-[var(--xq-jade)] font-medium'
                                : 'text-[var(--xq-text-muted)]'
                            }`}
                          >
                            {c.usedCount} / {c.maxUses}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                            {c.expiresAt ? formatDateShort(c.expiresAt) : '永不过期'}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                            {formatDateTime(c.createdAt)}
                          </td>
                          <td className="py-2.5 pl-3 pr-4 text-right">
                            <div className="inline-flex items-center justify-end gap-2 text-[12px]">
                              {canRevoke && (
                                <button
                                  type="button"
                                  onClick={() => setPendingAction({ kind: 'revoke-single', code: c })}
                                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[var(--xq-amber)] hover:bg-[var(--xq-amber)]/10"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  <span>废弃</span>
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setPendingAction({ kind: 'delete-single', code: c })}
                                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[var(--xq-crimson)] hover:bg-[var(--xq-crimson-soft)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>删除</span>
                                </button>
                              )}
                              {!canRevoke && !canDelete && (
                                <span className="text-[11px] text-[var(--xq-text-muted)]">
                                  已核销锁定
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[var(--xq-border)]">
              {codes.length === 0 ? (
                <div className="py-8 text-center text-[13px] text-[var(--xq-text-muted)]">
                  暂无匹配的兑换码记录
                </div>
              ) : (
                codes.map((c) => {
                  const status = getRedeemCodeStatus(c);
                  const canRevoke = !c.revokedAt && c.usedCount < c.maxUses;
                  const canDelete = c.usedCount === 0;
                  return (
                    <div key={c.id} className="p-4 space-y-2 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <StatusBadge status={status} />
                          <span className="font-mono-num font-semibold text-[var(--xq-text-primary)] truncate">
                            {truncateId(c.id, 8, 4)}
                          </span>
                        </div>
                        <span className="font-mono-num text-[var(--xq-celadon)] shrink-0">
                          {c.batch}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 font-mono-num text-[var(--xq-text-secondary)]">
                        <span>
                          {formatPlanLabel(c.planCode)} · {c.durationDays} 天
                        </span>
                        <span>·</span>
                        <span>
                          已用 {c.usedCount} / {c.maxUses}
                        </span>
                        <span>·</span>
                        <span>{c.expiresAt ? `至 ${formatDateShort(c.expiresAt)}` : '永不过期'}</span>
                      </div>
                      {(canRevoke || canDelete) && (
                        <div className="flex items-center justify-end gap-3 pt-1">
                          {canRevoke && (
                            <button
                              type="button"
                              onClick={() => setPendingAction({ kind: 'revoke-single', code: c })}
                              className="inline-flex items-center gap-1 text-[var(--xq-amber)]"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>废弃</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setPendingAction({ kind: 'delete-single', code: c })}
                              className="inline-flex items-center gap-1 text-[var(--xq-crimson)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>删除</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {totalCodes > PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/40 px-4 py-3 text-[12px]">
                <span className="font-mono-num text-[var(--xq-text-muted)]">
                  第 <strong className="text-[var(--xq-text-primary)]">{page}</strong> / {totalPages} 页 · 共{' '}
                  <strong className="text-[var(--xq-text-primary)]">{totalCodes}</strong> 条（当前页 {codes.length} 条）
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={loading || page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>上一页</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading || page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 text-[12px] font-medium text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] disabled:opacity-40"
                  >
                    <span>下一页</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Tab 2: Redemptions */}
        {!error && subView === 'redemptions' && (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-canvas)]/50 text-[12px] text-[var(--xq-text-muted)] whitespace-nowrap">
                    <th className="py-2.5 px-4 text-left font-medium">核销用户</th>
                    <th className="py-2.5 px-3 text-left font-medium">批次</th>
                    <th className="py-2.5 px-3 text-left font-medium">方案 / 天数</th>
                    <th className="py-2.5 px-3 text-left font-medium">兑换码 ID</th>
                    <th className="py-2.5 px-4 text-left font-medium">核销时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--xq-border)]">
                  {redemptions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-[var(--xq-text-muted)]">
                        暂无核销记录
                      </td>
                    </tr>
                  ) : (
                    redemptions.map((r, i) => (
                      <tr key={r.id || `${r.codeId}-${i}`} className="hover:bg-[var(--xq-bg-elevated)]/40">
                        <td className="py-2.5 px-4">
                          <button
                            type="button"
                            onClick={() => onInspectUser(r.userId)}
                            className="text-left group"
                          >
                            <span className="font-semibold text-[var(--xq-text-primary)] group-hover:text-[var(--xq-accent)] transition-colors">
                              {r.nickname}
                            </span>
                            <span className="ml-2 font-mono-num text-[11px] text-[var(--xq-text-muted)]">
                              {truncateId(r.userId, 8, 4)}
                            </span>
                          </button>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-celadon)]">
                          {r.batch}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-text-secondary)]">
                          {formatPlanLabel(r.planCode)}
                          {r.durationDays ? ` · ${r.durationDays} 天` : ''}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-[12px]">
                          {truncateId(r.codeId, 8, 4)}
                        </td>
                        <td className="py-2.5 px-4 font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                          {formatDateTime(r.redeemedAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-[var(--xq-border)]">
              {redemptions.length === 0 ? (
                <div className="py-8 text-center text-[13px] text-[var(--xq-text-muted)]">
                  暂无核销记录
                </div>
              ) : (
                redemptions.map((r, i) => (
                  <div key={r.id || `${r.codeId}-${i}`} className="p-4 space-y-1.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectUser(r.userId)}
                        className="font-semibold text-[var(--xq-accent)] text-left"
                      >
                        {r.nickname}
                      </button>
                      <span className="font-mono-num text-[var(--xq-celadon)]">{r.batch}</span>
                    </div>
                    <div className="font-mono-num text-[var(--xq-text-muted)]">
                      {formatPlanLabel(r.planCode)}
                      {r.durationDays ? ` · ${r.durationDays} 天` : ''} · {truncateId(r.codeId, 8, 4)} · {formatDateTime(r.redeemedAt)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {/* Tab 3: Redeem Verification */}
        {subView === 'simulator' && (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="text-[12px] text-[var(--xq-text-secondary)]">
              直接调用线上 <code className="font-mono-num">POST /v1/redeem</code>，验证兑换码核销校验与会员到期顺延结果。
            </div>

            <form onSubmit={handleSimulateRedeem} className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-5">
                <label
                  htmlFor="sim-live-token"
                  className="block text-[12px] text-[var(--xq-text-secondary)] mb-1"
                >
                  目标用户 Bearer Token
                </label>
                <input
                  id="sim-live-token"
                  type="password"
                  value={simLiveToken}
                  onChange={(e) => setSimLiveToken(e.target.value)}
                  placeholder="粘贴目标测试账号的 Access Token"
                  className="font-mono-num w-full min-h-[40px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px]"
                />
              </div>

              <div className="lg:col-span-5">
                <label
                  htmlFor="sim-code-input"
                  className="block text-[12px] text-[var(--xq-text-secondary)] mb-1"
                >
                  兑换码明文（自动格式化为 XQX-XXXX-XXXX-XXXX）
                </label>
                <input
                  id="sim-code-input"
                  type="text"
                  required
                  value={simCode}
                  onChange={(e) => setSimCode(e.target.value)}
                  placeholder="XQX-XXXX-XXXX-XXXX"
                  className="font-mono-num w-full min-h-[40px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px] uppercase"
                />
              </div>

              <div className="lg:col-span-2">
                <button
                  type="submit"
                  disabled={simLoading}
                  className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-4 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{simLoading ? '校验中...' : '执行核销'}</span>
                </button>
              </div>
            </form>

            {simError && (
              <div
                role="alert"
                className="rounded-lg border border-[var(--xq-crimson)]/40 bg-[var(--xq-crimson-soft)] p-3.5 text-[13px] text-[var(--xq-crimson)]"
              >
                {simError}
              </div>
            )}

            {simResult && (
              <div className="rounded-lg border border-[var(--xq-jade)]/45 bg-[var(--xq-bg-canvas)] p-4 space-y-2 text-[12px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--xq-jade)]">
                    核销成功 · {formatPlanLabel(simResult.planCode)} 权益已入账
                  </span>
                  {simResult.userId && (
                    <button
                      type="button"
                      onClick={() => onInspectUser(simResult.userId!)}
                      className="text-[var(--xq-accent)] hover:underline"
                    >
                      打开用户档案核对
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 font-mono-num text-[var(--xq-text-secondary)]">
                  <div>生效方案：{formatPlanLabel(simResult.planCode)}</div>
                  <div>SHA-256 前缀：{simResult.codeHashPreview}…</div>
                  <div className="text-[var(--xq-jade)]">
                    到期时间：{simResult.newExpiresAt ? formatDateShort(simResult.newExpiresAt) : '永久有效'}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Batch Generator Drawer */}
      <ResponsiveDrawer
        open={genDrawerOpen}
        onClose={() => setGenDrawerOpen(false)}
        title="批量生成会员兑换码"
        subtitle="明文仅在生成后展示一次，数据库只保存 SHA-256 哈希"
        widthClass="md:w-[460px]"
      >
        <form id="generate-redeem-codes-form" onSubmit={handleGenerate} className="space-y-4">
          <div>
            <label
              htmlFor="gen-batch-input"
              className="block text-[12px] text-[var(--xq-text-secondary)] mb-1"
            >
              批次标识
            </label>
            <input
              id="gen-batch-input"
              type="text"
              required
              maxLength={64}
              value={genBatch}
              onChange={(e) => setGenBatch(e.target.value)}
              placeholder="如 promo-202612"
              className="font-mono-num w-full min-h-[40px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[13px]"
            />
          </div>

          <div>
            <label className="block text-[12px] text-[var(--xq-text-secondary)] mb-1.5">
              会员方案
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                {
                  code: 'member' as const,
                  title: 'Pro 会员',
                  desc: '标准 Pro 权益',
                },
                {
                  code: 'member_yearly' as const,
                  title: 'Pro 年卡/终身',
                  desc: '含桌面连线自动下棋',
                },
              ].map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setGenPlanCode(opt.code)}
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    genPlanCode === opt.code
                      ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)]'
                      : 'border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] hover:border-[var(--xq-accent)]/50'
                  }`}
                >
                  <div className="text-[12px] font-semibold text-[var(--xq-text-primary)]">
                    {opt.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--xq-text-muted)]">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="gen-duration-input"
                className="text-[12px] text-[var(--xq-text-secondary)]"
              >
                会员天数
              </label>
              <div className="flex items-center gap-2 text-[11px] font-mono-num">
                {[7, 30, 90, 365].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setGenDuration(d)}
                    className={`hover:text-[var(--xq-accent)] ${
                      genDuration === d
                        ? 'text-[var(--xq-accent)] font-semibold'
                        : 'text-[var(--xq-text-muted)]'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>
            <input
              id="gen-duration-input"
              type="number"
              min={1}
              max={36500}
              required
              value={genDuration}
              onChange={(e) => setGenDuration(Number(e.target.value))}
              className="font-mono-num w-full min-h-[40px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[13px]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="gen-count-input"
                className="block text-[12px] text-[var(--xq-text-secondary)] mb-1"
              >
                生成张数（1~200）
              </label>
              <input
                id="gen-count-input"
                type="number"
                min={1}
                max={200}
                required
                value={genCount}
                onChange={(e) => setGenCount(Number(e.target.value))}
                className="font-mono-num w-full min-h-[40px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[13px]"
              />
            </div>

            <div>
              <label
                htmlFor="gen-maxuses-input"
                className="block text-[12px] text-[var(--xq-text-secondary)] mb-1"
              >
                单码可用次数
              </label>
              <input
                id="gen-maxuses-input"
                type="number"
                min={1}
                max={10000}
                required
                value={genMaxUses}
                onChange={(e) => setGenMaxUses(Number(e.target.value))}
                className="font-mono-num w-full min-h-[40px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[13px]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="gen-expire-input"
              className="block text-[12px] text-[var(--xq-text-secondary)] mb-1"
            >
              兑换有效期（天，可选）
            </label>
            <input
              id="gen-expire-input"
              type="number"
              min={1}
              max={3650}
              value={genExpireDays}
              onChange={(e) => setGenExpireDays(e.target.value)}
              placeholder="留空则永不过期"
              className="font-mono-num w-full min-h-[40px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[13px]"
            />
          </div>

          <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3 text-[12px] text-[var(--xq-text-secondary)]">
            即将签发{' '}
            <strong className="font-mono-num text-[var(--xq-text-primary)]">{genCount || 0}</strong>{' '}
            张{' '}
            <strong className="text-[var(--xq-text-primary)]">{formatPlanLabel(genPlanCode)}</strong>{' '}
            ×{' '}
            <strong className="font-mono-num text-[var(--xq-text-primary)]">{genDuration || 0}</strong>{' '}
            天兑换码，总核销上限{' '}
            <strong className="font-mono-num text-[var(--xq-text-primary)]">
              {(genCount || 0) * (genMaxUses || 0)}
            </strong>{' '}
            次。
          </div>

          <button
            type="submit"
            disabled={generating}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            <span>{generating ? '正在生成...' : '立即生成兑换码'}</span>
          </button>
        </form>
      </ResponsiveDrawer>

      {/* Confirm Vault Close */}
      <ConfirmDialog
        open={vaultCloseConfirm}
        title="尚未复制或导出明文兑换码"
        description="明文兑换码仅在本次生成时展示一次，关闭后无法再次查看。确认直接关闭吗？"
        danger
        confirmLabel="确认放弃并关闭"
        cancelLabel="返回保存"
        onConfirm={() => {
          setVaultCloseConfirm(false);
          setVault(null);
        }}
        onCancel={() => setVaultCloseConfirm(false)}
      />

      {/* Confirm Revoke / Delete Action */}
      <ConfirmDialog
        open={Boolean(pendingAction && confirmDialogConfig)}
        title={confirmDialogConfig?.title || ''}
        description={confirmDialogConfig?.description || ''}
        danger={confirmDialogConfig?.danger}
        confirmLabel={confirmDialogConfig?.confirmLabel || '确认'}
        loading={mutating}
        onConfirm={handleExecutePendingAction}
        onCancel={() => {
          if (!mutating) setPendingAction(null);
        }}
      />
    </div>
  );
}
