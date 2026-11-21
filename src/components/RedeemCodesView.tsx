import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FlaskConical,
  KeyRound,
  Send,
  X,
} from 'lucide-react';
import {
  aggregateCodeBatches,
  buildCodesCsv,
  normalizeRedeemCode,
} from '../lib/adminLogic';
import { formatDateShort, formatDateTime, truncateId } from '../lib/format';
import type { AdminApiClient } from '../services/adminApi';
import type {
  AdminUserSummary,
  GenerateCodesResponse,
  RedeemCodeRecord,
  RedeemSimulateResponse,
  RedemptionRecord,
  ToastItem,
} from '../types/admin';
import { ConfirmDialog } from './ConfirmDialog';
import { SelectDropdown, type SelectOption } from './SelectDropdown';

interface RedeemCodesViewProps {
  api: AdminApiClient;
  refreshSignal: number;
  onInspectUser: (userId: string) => void;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
  onDataMutated: () => void;
}

type SubView = 'ledger' | 'redemptions' | 'simulator';

export function RedeemCodesView({
  api,
  refreshSignal,
  onInspectUser,
  onNotify,
  onDataMutated,
}: RedeemCodesViewProps) {
  const [subView, setSubView] = useState<SubView>('ledger');
  const [batchFilter, setBatchFilter] = useState('');
  const [codes, setCodes] = useState<RedeemCodeRecord[]>([]);
  const [redemptions, setRedemptions] = useState<RedemptionRecord[]>([]);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Batch generator state
  const [genBatch, setGenBatch] = useState('earlybird-202611');
  const [genDuration, setGenDuration] = useState(365);
  const [genCount, setGenCount] = useState(5);
  const [genMaxUses, setGenMaxUses] = useState(1);
  const [genExpireDays, setGenExpireDays] = useState('');
  const [generating, setGenerating] = useState(false);

  // One-Time Plaintext Vault
  const [vault, setVault] = useState<GenerateCodesResponse | null>(null);
  const [vaultCopied, setVaultCopied] = useState(false);
  const [vaultDownloaded, setVaultDownloaded] = useState(false);
  const [vaultCloseConfirm, setVaultCloseConfirm] = useState(false);

  // /v1/redeem Simulator state
  const [simCode, setSimCode] = useState('');
  const [simUserId, setSimUserId] = useState('');
  const [simLiveToken, setSimLiveToken] = useState('');
  const [simLoading, setSimLoading] = useState(false);
  const [simResult, setSimResult] = useState<RedeemSimulateResponse | null>(null);
  const [simError, setSimError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [codeRes, userRes] = await Promise.all([
        api.getRedeemCodes({ batch: batchFilter.trim() || undefined }),
        api.getUsers({}),
      ]);
      setCodes(codeRes.codes || []);
      setRedemptions(codeRes.redemptions || []);
      setUsers(userRes.users || []);
      setSimUserId((prev) => {
        if (prev && userRes.users.some((u) => u.userId === prev)) return prev;
        const freeUser = userRes.users.find((u) => u.planCode === 'free' && u.status === 'active');
        return freeUser?.userId || userRes.users[0]?.userId || '';
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载兑换码记录失败');
    } finally {
      setLoading(false);
    }
  }, [api, batchFilter]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshSignal]);

  const batches = useMemo(() => aggregateCodeBatches(codes), [codes]);
  const demoHints = useMemo(() => api.getDemoCodesHint?.() || [], [api, codes, redemptions]);
  const simUserOptions = useMemo<SelectOption[]>(
    () =>
      users.map((u) => ({
        value: u.userId,
        label: u.nickname,
        description: truncateId(u.userId, 8, 4),
        badgeText: `${u.planCode === 'member' ? '会员' : '免费'}${u.status === 'banned' ? ' · 已封禁' : ''}`,
        badgeTone:
          u.status === 'banned'
            ? 'crimson'
            : u.planCode === 'member'
              ? 'accent'
              : 'muted',
      })),
    [users],
  );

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
    setGenerating(true);
    try {
      const res = await api.generateRedeemCodes({
        batch: cleanedBatch,
        planCode: 'member',
        durationDays: Math.floor(genDuration),
        count: Math.floor(genCount),
        maxUses: Math.floor(genMaxUses),
        expiresInDays: genExpireDays.trim() ? Number(genExpireDays) : undefined,
      });
      setVault(res);
      setVaultCopied(false);
      setVaultDownloaded(false);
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
        userId: simUserId || undefined,
        clientBearerToken: simLiveToken.trim() || undefined,
      });
      setSimResult(res);
      onNotify(`核销成功：${res.nickname} 获赠 ${res.durationDays} 天会员`, 'success');
      await loadData();
      onDataMutated();
    } catch (err) {
      setSimError(err instanceof Error ? err.message : '核销请求被拒绝');
    } finally {
      setSimLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Batch Code Generator Workbench */}
      <section
        aria-label="批量生成会员兑换码"
        className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[var(--xq-border)]">
          <h2 className="text-[15px] font-semibold text-[var(--xq-text-primary)]">
            批量生成会员兑换码
          </h2>
          <span className="text-[12px] text-[var(--xq-text-muted)]">
            明文仅在生成当次展示 · 库内仅落盘 SHA-256 哈希
          </span>
        </div>

        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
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
                value={genBatch}
                onChange={(e) => setGenBatch(e.target.value)}
                placeholder="如 earlybird-202611"
                className="font-mono-num w-full min-h-[42px] md:min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[13px]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="gen-duration-input"
                  className="text-[12px] text-[var(--xq-text-secondary)]"
                >
                  会员天数
                </label>
                <div className="flex items-center gap-1.5 text-[11px] font-mono-num">
                  {[30, 90, 365].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setGenDuration(d)}
                      className={`hover:text-[var(--xq-accent)] ${
                        genDuration === d ? 'text-[var(--xq-accent)] font-semibold' : 'text-[var(--xq-text-muted)]'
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
                className="font-mono-num w-full min-h-[42px] md:min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[13px]"
              />
            </div>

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
                className="font-mono-num w-full min-h-[42px] md:min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[13px]"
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
                className="font-mono-num w-full min-h-[42px] md:min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[13px]"
              />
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
                placeholder="留空永不过期"
                className="font-mono-num w-full min-h-[42px] md:min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[13px]"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-[12px] text-[var(--xq-text-muted)]">
              即将签发 <strong className="font-mono-num text-[var(--xq-text-primary)]">{genCount || 0}</strong>{' '}
              张 ×{' '}
              <strong className="font-mono-num text-[var(--xq-text-primary)]">{genDuration || 0}</strong>{' '}
              天会员码，总核销上限{' '}
              <strong className="font-mono-num text-[var(--xq-text-primary)]">
                {(genCount || 0) * (genMaxUses || 0)}
              </strong>{' '}
              次。
            </p>
            <button
              type="submit"
              disabled={generating}
              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50 whitespace-nowrap"
            >
              <KeyRound className="h-4 w-4" />
              <span>{generating ? '正在生成...' : '立即生成兑换码'}</span>
            </button>
          </div>
        </form>

        {/* One-Time Plaintext Vault */}
        {vault && (
          <div
            aria-label="一次性明文保险箱"
            className="mt-4 rounded-xl border border-[var(--xq-amber)]/50 bg-[var(--xq-bg-canvas)] p-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2 text-[13px]">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--xq-amber)] mt-0.5" />
                <div>
                  <span className="font-semibold text-[var(--xq-amber)]">
                    一次性明文保险箱（批次 {vault.batch} · 共 {vault.codes.length} 张）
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
                className="min-h-[40px] sm:min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-jade)]/45 bg-[var(--xq-jade-soft)] px-3 text-[12px] font-semibold text-[var(--xq-jade)]"
              >
                {vaultCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{vaultCopied ? '已复制全部' : '一键复制全部'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="min-h-[40px] sm:min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-3 text-[12px] font-semibold text-[var(--xq-accent-fg)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{vaultDownloaded ? '已下载 CSV' : '下载 CSV'}</span>
              </button>
              {vault.codes[0] && (
                <button
                  type="button"
                  onClick={() => handleSendToSimulator(vault.codes[0])}
                  className="min-h-[40px] sm:min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-3 text-[12px] font-medium text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)]"
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  <span>送入核销模拟器测试</span>
                </button>
              )}
            </div>

            <pre className="font-mono-num max-h-48 overflow-y-auto rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-3 text-[12px] leading-relaxed text-[var(--xq-text-primary)] select-all">
              {vault.codes.join('\n')}
            </pre>
          </div>
        )}
      </section>

      {/* Batch Progress Board */}
      <section aria-label="批次核销进度看板" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-[var(--xq-text-primary)]">
            批次核销看板（点击批次筛选明细）
          </h2>
          {batchFilter && (
            <button
              type="button"
              onClick={() => setBatchFilter('')}
              className="text-[12px] text-[var(--xq-accent)] hover:underline"
            >
              清除批次筛选（{batchFilter}）
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {batches.map((b) => {
            const active = batchFilter === b.batch;
            return (
              <button
                key={b.batch}
                type="button"
                onClick={() => setBatchFilter(active ? '' : b.batch)}
                className={`text-left rounded-xl border p-3.5 transition-colors ${
                  active
                    ? 'border-[var(--xq-accent)] bg-[var(--xq-accent-soft)]'
                    : 'border-[var(--xq-border)] bg-[var(--xq-bg-surface)] hover:border-[var(--xq-border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-[13px] font-semibold text-[var(--xq-text-primary)] truncate">
                    {b.batch}
                  </span>
                  <span className="font-mono-num text-[12px] text-[var(--xq-accent)] shrink-0">
                    {b.ratePercent}%
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono-num text-[12px] text-[var(--xq-text-secondary)]">
                  <span>
                    已核销 {b.totalUsed} / {b.totalCapacity}
                  </span>
                  <span>
                    {b.codeCount} 码 · {b.durationDays} 天
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--xq-bg-elevated)]">
                  <div
                    className="h-full rounded-full bg-[var(--xq-accent-bg)]"
                    style={{ width: `${Math.min(100, b.ratePercent)}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Sub-view Switcher: Ledger / Redemptions / /v1/redeem Simulator */}
      <section className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--xq-border)] p-3.5 sm:px-5">
          <div
            role="tablist"
            aria-label="兑换码明细与核销模拟器"
            className="inline-flex rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-0.5 self-start overflow-x-auto max-w-full"
          >
            {[
              { id: 'ledger' as const, label: `兑换码台账 (${codes.length})` },
              { id: 'redemptions' as const, label: `核销明细 (${redemptions.length})` },
              { id: 'simulator' as const, label: '核销模拟器 /v1/redeem' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={subView === t.id}
                onClick={() => setSubView(t.id)}
                className={`min-h-[36px] rounded-md px-3 text-[12px] font-medium transition-colors whitespace-nowrap ${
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
              onChange={(e) => setBatchFilter(e.target.value)}
              aria-label="按批次号筛选"
              placeholder="按批次号筛选..."
              className="font-mono-num w-full sm:w-56 min-h-[38px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-1.5 text-[12px]"
            />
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
                    <th className="py-2.5 px-4 text-left font-medium">兑换码 ID</th>
                    <th className="py-2.5 px-3 text-left font-medium">批次标识</th>
                    <th className="py-2.5 px-3 text-left font-medium">方案 / 天数</th>
                    <th className="py-2.5 px-3 text-right font-medium">已用 / 上限</th>
                    <th className="py-2.5 px-3 text-left font-medium">过期时间</th>
                    <th className="py-2.5 px-4 text-left font-medium">创建时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--xq-border)]">
                  {loading && codes.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[var(--xq-text-muted)]">
                        加载中...
                      </td>
                    </tr>
                  ) : codes.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-[var(--xq-text-muted)]">
                        暂无匹配的兑换码记录
                      </td>
                    </tr>
                  ) : (
                    codes.map((c) => {
                      const exhausted = c.usedCount >= c.maxUses;
                      return (
                        <tr key={c.id} className="hover:bg-[var(--xq-bg-elevated)]/40 whitespace-nowrap">
                          <td className="py-2.5 px-4 font-mono-num text-[12px] text-[var(--xq-text-primary)]">
                            {c.id}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-celadon)]">
                            {c.batch}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[12px]">
                            {c.planCode === 'member' ? '象棋X 会员' : c.planCode} · {c.durationDays} 天
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono-num text-[12px] ${
                              exhausted ? 'text-[var(--xq-text-muted)]' : 'text-[var(--xq-jade)] font-medium'
                            }`}
                          >
                            {c.usedCount} / {c.maxUses}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                            {c.expiresAt ? formatDateShort(c.expiresAt) : '永不过期'}
                          </td>
                          <td className="py-2.5 px-4 font-mono-num text-[12px] text-[var(--xq-text-muted)]">
                            {formatDateTime(c.createdAt)}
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
                codes.map((c) => (
                  <div key={c.id} className="p-4 space-y-1.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num font-semibold text-[var(--xq-text-primary)]">
                        {c.id}
                      </span>
                      <span className="font-mono-num text-[var(--xq-celadon)]">{c.batch}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 font-mono-num text-[var(--xq-text-secondary)]">
                      <span>{c.durationDays} 天会员</span>
                      <span>·</span>
                      <span>
                        已用 {c.usedCount} / {c.maxUses}
                      </span>
                      <span>·</span>
                      <span>{c.expiresAt ? `至 ${formatDateShort(c.expiresAt)}` : '永不过期'}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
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
                    <th className="py-2.5 px-3 text-left font-medium">兑换码 ID</th>
                    <th className="py-2.5 px-4 text-left font-medium">核销时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--xq-border)]">
                  {redemptions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-[var(--xq-text-muted)]">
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
                        <td className="py-2.5 px-3 font-mono-num text-[12px]">{r.codeId}</td>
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
                      {r.codeId} · {formatDateTime(r.redeemedAt)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {/* Tab 3: Interactive /v1/redeem Client Simulator */}
        {subView === 'simulator' && (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="text-[12px] text-[var(--xq-text-secondary)]">
              还原客户端开启 <span className="font-mono-num">XQS_FLAG_REDEEM_UI_ENABLED=true</span> 后的{' '}
              <span className="font-mono-num">POST /v1/redeem</span> 完整校验闭环（格式归一、SHA-256 哈希查库、次数/封禁拦截、权益自动顺延与审计追记）。
            </div>

            {api.mode === 'mock' && demoHints.length > 0 && (
              <div className="rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] p-3 text-[12px]">
                <div className="text-[11px] text-[var(--xq-text-muted)] mb-2">
                  可用演示兑换码（点击一键填入）：
                </div>
                <div className="flex flex-wrap gap-2">
                  {demoHints.map((h) => (
                    <button
                      key={h.code}
                      type="button"
                      onClick={() => setSimCode(h.code)}
                      className="font-mono-num min-h-[34px] rounded-md border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] px-2.5 py-1 text-[12px] text-[var(--xq-text-primary)] hover:border-[var(--xq-accent)]"
                    >
                      {h.code} ({h.durationDays}天)
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSimulateRedeem} className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              {api.mode === 'mock' ? (
                <div className="lg:col-span-5">
                  <label
                    id="sim-user-select-label"
                    htmlFor="sim-user-select"
                    className="block text-[12px] text-[var(--xq-text-secondary)] mb-1"
                  >
                    选择模拟核销用户
                  </label>
                  <SelectDropdown
                    id="sim-user-select"
                    ariaLabelledBy="sim-user-select-label"
                    value={simUserId}
                    options={simUserOptions}
                    onChange={setSimUserId}
                    placeholder="请选择测试用户..."
                    emptyText="暂无可选测试用户"
                    triggerClassName="min-h-[42px] md:min-h-[42px]"
                  />
                </div>
              ) : (
                <div className="lg:col-span-5">
                  <label
                    htmlFor="sim-live-token"
                    className="block text-[12px] text-[var(--xq-text-secondary)] mb-1"
                  >
                    客户端用户 Bearer Token（实时模式）
                  </label>
                  <input
                    id="sim-live-token"
                    type="password"
                    value={simLiveToken}
                    onChange={(e) => setSimLiveToken(e.target.value)}
                    placeholder="粘贴目标测试账号的客户端 Access Token"
                    className="font-mono-num w-full min-h-[42px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px]"
                  />
                </div>
              )}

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
                  className="font-mono-num w-full min-h-[42px] rounded-lg border border-[var(--xq-border-strong)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-[13px] uppercase"
                />
              </div>

              <div className="lg:col-span-2">
                <button
                  type="submit"
                  disabled={simLoading}
                  className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-4 text-[13px] font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{simLoading ? '校验中...' : '模拟核销'}</span>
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
                    POST /v1/redeem 核销成功 · +{simResult.durationDays} 天会员权益已入账
                  </span>
                  <button
                    type="button"
                    onClick={() => onInspectUser(simResult.userId)}
                    className="text-[var(--xq-accent)] hover:underline"
                  >
                    打开「{simResult.nickname}」档案核对
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono-num text-[var(--xq-text-secondary)]">
                  <div>批次：{simResult.batch}</div>
                  <div>SHA-256 前缀：{simResult.codeHashPreview}…</div>
                  <div>
                    原到期：{simResult.previousExpiresAt ? formatDateShort(simResult.previousExpiresAt) : '免费版'}
                  </div>
                  <div className="text-[var(--xq-jade)]">
                    顺延至：{formatDateShort(simResult.newExpiresAt)}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={vaultCloseConfirm}
        title="尚未复制或导出明文兑换码"
        description="明文兑换码仅在本次生成时展示一次，数据库仅保存不可逆 SHA-256 哈希。确认直接关闭保险箱吗？"
        danger
        confirmLabel="确认放弃并关闭"
        cancelLabel="返回保存"
        onConfirm={() => {
          setVaultCloseConfirm(false);
          setVault(null);
        }}
        onCancel={() => setVaultCloseConfirm(false)}
      />
    </div>
  );
}
