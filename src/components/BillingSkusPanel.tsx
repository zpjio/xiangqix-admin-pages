import { useEffect, useState } from 'react';
import { Crown, Edit3, Plus, RefreshCw, Sparkles, X } from 'lucide-react';
import type { AdminApiClient } from '../services/adminApi';
import type { AdminBillingSku, ToastItem } from '../types/admin';

interface BillingSkusPanelProps {
  api: AdminApiClient;
  refreshSignal: number;
  onNotify: (message: string, tone?: ToastItem['tone']) => void;
}

interface SkuDraft {
  mode: 'create' | 'edit';
  code: string;
  name: string;
  description: string;
  planCode: 'member' | 'member_yearly';
  durationDaysStr: string;
  isLifetime: boolean;
  priceYuanStr: string;
  originalYuanStr: string;
  badge: string;
  recommended: boolean;
  sortOrderStr: string;
  active: boolean;
}

function centsToYuanInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  const yuan = cents / 100;
  return Number.isInteger(yuan) ? String(yuan) : yuan.toFixed(2);
}

function parseYuanToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0) return NaN;
  return Math.round(num * 100);
}

function emptyCreateDraft(): SkuDraft {
  return {
    mode: 'create',
    code: '',
    name: '',
    description: '',
    planCode: 'member_yearly',
    durationDaysStr: '366',
    isLifetime: false,
    priceYuanStr: '',
    originalYuanStr: '',
    badge: '',
    recommended: false,
    sortOrderStr: '50',
    active: true,
  };
}

function draftFromSku(sku: AdminBillingSku): SkuDraft {
  return {
    mode: 'edit',
    code: sku.code,
    name: sku.name,
    description: sku.description,
    planCode: sku.planCode === 'member_yearly' ? 'member_yearly' : 'member',
    durationDaysStr: sku.durationDays !== null ? String(sku.durationDays) : '366',
    isLifetime: sku.durationDays === null,
    priceYuanStr: centsToYuanInput(sku.priceCents),
    originalYuanStr: centsToYuanInput(sku.originalPriceCents),
    badge: sku.badge || '',
    recommended: sku.recommended,
    sortOrderStr: String(sku.sortOrder),
    active: sku.active,
  };
}

export function BillingSkusPanel({ api, refreshSignal, onNotify }: BillingSkusPanelProps) {
  const [skus, setSkus] = useState<AdminBillingSku[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<SkuDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);

  const loadSkus = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getBillingSkus();
      setSkus(res.skus || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载套餐配置失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSkus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, refreshSignal]);

  useEffect(() => {
    if (!draft) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) setDraft(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draft, saving]);

  const handleQuickToggle = async (sku: AdminBillingSku, patch: { active?: boolean; recommended?: boolean }) => {
    setTogglingCode(sku.code);
    try {
      const res = await api.updateBillingSku(sku.code, patch);
      setSkus((prev) => prev.map((item) => (item.code === sku.code ? res.sku : item)));
      onNotify(`已更新「${sku.name}」`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '更新失败', 'error');
    } finally {
      setTogglingCode(null);
    }
  };

  const applyDiscount = (ratio: number | null) => {
    if (!draft) return;
    if (ratio === null) {
      const origCents = parseYuanToCents(draft.originalYuanStr);
      if (origCents && !Number.isNaN(origCents)) {
        setDraft({ ...draft, priceYuanStr: centsToYuanInput(origCents), originalYuanStr: '', badge: '' });
      } else {
        setDraft({ ...draft, originalYuanStr: '', badge: '' });
      }
      return;
    }
    const baseCents =
      parseYuanToCents(draft.originalYuanStr) || parseYuanToCents(draft.priceYuanStr);
    if (!baseCents || Number.isNaN(baseCents)) {
      onNotify('请先输入现价或原价后再应用快捷折扣', 'error');
      return;
    }
    const discounted = Math.max(1, Math.round(baseCents * ratio));
    const discountLabel = Number.isInteger(ratio * 10)
      ? `${ratio * 10}折`
      : `${(ratio * 10).toFixed(1)}折`;
    setDraft({
      ...draft,
      originalYuanStr: centsToYuanInput(baseCents),
      priceYuanStr: centsToYuanInput(discounted),
      badge: `限时${discountLabel}`,
    });
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || saving) return;

    const priceCents = parseYuanToCents(draft.priceYuanStr);
    if (priceCents === null || Number.isNaN(priceCents) || priceCents < 1) {
      onNotify('请输入有效的现价（最低 ¥0.01）', 'error');
      return;
    }

    const origCents = parseYuanToCents(draft.originalYuanStr);
    if (Number.isNaN(origCents)) {
      onNotify('划线原价格式无效', 'error');
      return;
    }
    if (origCents !== null && origCents < priceCents) {
      onNotify('划线原价不能低于当前售价', 'error');
      return;
    }

    let durationDays: number | null = null;
    if (!draft.isLifetime) {
      const parsedDays = Number(draft.durationDaysStr.trim());
      if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 36500) {
        onNotify('有效天数需为 1 ~ 36500 的整数', 'error');
        return;
      }
      durationDays = parsedDays;
    }

    const sortOrder = Number(draft.sortOrderStr.trim() || '0');
    if (!Number.isInteger(sortOrder)) {
      onNotify('排序权重需为整数', 'error');
      return;
    }

    setSaving(true);
    try {
      if (draft.mode === 'create') {
        const res = await api.createBillingSku({
          code: draft.code.trim().toLowerCase(),
          name: draft.name.trim(),
          description: draft.description.trim(),
          planCode: draft.planCode,
          durationDays,
          priceCents,
          originalPriceCents: origCents,
          badge: draft.badge.trim() || null,
          recommended: draft.recommended,
          sortOrder,
          active: draft.active,
        });
        setSkus((prev) => [...prev, res.sku].sort((a, b) => a.sortOrder - b.sortOrder));
        onNotify(`已新建套餐「${res.sku.name}」`, 'success');
      } else {
        const res = await api.updateBillingSku(draft.code, {
          name: draft.name.trim(),
          description: draft.description.trim(),
          planCode: draft.planCode,
          durationDays,
          priceCents,
          originalPriceCents: origCents,
          badge: draft.badge.trim() || null,
          recommended: draft.recommended,
          sortOrder,
          active: draft.active,
        });
        setSkus((prev) =>
          prev
            .map((item) => (item.code === res.sku.code ? res.sku : item))
            .sort((a, b) => a.sortOrder - b.sortOrder),
        );
        onNotify(`「${res.sku.name}」定价已保存并即时生效`, 'success');
      }
      setDraft(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存套餐失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Pricing preview inside modal
  const draftPriceCents = draft ? parseYuanToCents(draft.priceYuanStr) : null;
  const draftOrigCents = draft ? parseYuanToCents(draft.originalYuanStr) : null;
  const draftDays = draft && !draft.isLifetime ? Number(draft.durationDaysStr.trim()) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--xq-text-muted)]">
            修改价格、角标或上下架状态后即时生效于桌面端与 H5 客户端；已生成的在途订单金额不受影响。支持最低 ¥0.01 用于真实支付联调。
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDraft(emptyCreateDraft())}
          className="px-3.5 py-2 rounded-lg bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)] text-xs font-semibold flex items-center gap-1.5 hover:brightness-110 transition-all cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>新建自定义套餐</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-[var(--xq-crimson)]/35 bg-[var(--xq-crimson-soft)] text-xs text-[var(--xq-crimson)]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-xs text-[var(--xq-text-muted)] flex items-center justify-center gap-2">
          <RefreshCw className="h-4 w-4 animate-spin" />
          <span>加载套餐配置中…</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {skus.map((sku) => (
            <div
              key={sku.code}
              className={`rounded-xl border p-4 bg-[var(--xq-bg-surface)] space-y-3 transition-colors ${
                sku.active
                  ? 'border-[var(--xq-border)] hover:border-[var(--xq-border-strong)]'
                  : 'border-[var(--xq-border)] opacity-65'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-[var(--xq-text-primary)]">
                      {sku.name}
                    </span>
                    <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-[var(--xq-bg-elevated)] text-[var(--xq-text-secondary)]">
                      {sku.code}
                    </span>
                    <span
                      title="排序权重（越小越靠前）"
                      className="font-mono-num text-[10px] px-1.5 py-0.5 rounded border border-[var(--xq-border)] text-[var(--xq-text-muted)]"
                    >
                      #{sku.sortOrder}
                    </span>
                    {sku.badge && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded border border-[var(--xq-amber)]/30 bg-[var(--xq-amber-soft)] text-[var(--xq-amber)] font-medium">
                        {sku.badge}
                      </span>
                    )}
                    {sku.recommended && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded border border-[var(--xq-jade)]/30 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)] font-medium flex items-center gap-0.5">
                        <Sparkles className="h-3 w-3" /> 主推
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--xq-text-muted)] mt-1">{sku.description || '—'}</p>
                </div>

                <button
                  type="button"
                  onClick={() => setDraft(draftFromSku(sku))}
                  className="px-2.5 py-1 rounded-lg border border-[var(--xq-border)] text-xs text-[var(--xq-text-secondary)] hover:text-[var(--xq-accent)] hover:border-[var(--xq-accent)] hover:bg-[var(--xq-accent-soft)] flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                >
                  <Edit3 className="h-3 w-3" />
                  <span>调价</span>
                </button>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-2 pt-2.5 border-t border-[var(--xq-border)]">
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-bold font-mono-num text-[var(--xq-accent)]">
                    ¥{centsToYuanInput(sku.priceCents)}
                  </span>
                  {sku.originalPriceCents && sku.originalPriceCents > sku.priceCents && (
                    <span className="text-xs line-through font-mono-num text-[var(--xq-text-muted)]">
                      ¥{centsToYuanInput(sku.originalPriceCents)}
                    </span>
                  )}
                  <span className="text-[11px] text-[var(--xq-text-muted)]">
                    · {sku.durationDays ? `${sku.durationDays} 天` : '永久终身'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 text-[11px]">
                  {sku.includesLinkAutoPlay && (
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--xq-amber)] mr-1">
                      <Crown className="h-3 w-3" /> 含自动下棋
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={togglingCode === sku.code}
                    onClick={() => void handleQuickToggle(sku, { recommended: !sku.recommended })}
                    className={`px-2 py-0.5 rounded-full border font-medium transition-colors cursor-pointer ${
                      sku.recommended
                        ? 'border-[var(--xq-accent)]/40 bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]'
                        : 'border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-muted)] hover:text-[var(--xq-text-primary)]'
                    }`}
                  >
                    {sku.recommended ? '取消主推' : '设为主推'}
                  </button>
                  <button
                    type="button"
                    disabled={togglingCode === sku.code}
                    onClick={() => void handleQuickToggle(sku, { active: !sku.active })}
                    className={`px-2.5 py-0.5 rounded-full border font-medium transition-colors cursor-pointer ${
                      sku.active
                        ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                        : 'border-[var(--xq-border)] bg-[var(--xq-bg-subtle)] text-[var(--xq-text-muted)]'
                    }`}
                  >
                    {sku.active ? '已上架' : '已下架'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {draft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => !saving && setDraft(null)}
        >
          <form
            onSubmit={handleSaveDraft}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-[var(--xq-border-strong)] bg-[var(--xq-bg-surface)] p-5 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--xq-border)] pb-3">
              <h3 className="text-sm font-semibold text-[var(--xq-text-primary)]">
                {draft.mode === 'create' ? '新建会员套餐 SKU' : `调整定价 · ${draft.name}`}
              </h3>
              <button
                type="button"
                onClick={() => !saving && setDraft(null)}
                className="p-1 rounded-lg text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">套餐编码 (SKU Code)</span>
                <input
                  type="text"
                  required
                  disabled={draft.mode === 'edit'}
                  value={draft.code}
                  onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                  placeholder="如 pro_promo_7d"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)] font-mono-num disabled:opacity-60"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">展示名称</span>
                <input
                  type="text"
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="如 Pro 年卡"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">现价（元，支持 ¥0.01）</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={draft.priceYuanStr}
                  onChange={(e) => setDraft({ ...draft, priceYuanStr: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)] font-mono-num"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">划线原价（元，可选）</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={draft.originalYuanStr}
                  onChange={(e) => setDraft({ ...draft, originalYuanStr: e.target.value })}
                  placeholder="留空不显示划线价"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)] font-mono-num"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[var(--xq-text-muted)] mr-1">快捷折扣：</span>
                {[
                  { label: '5 折', ratio: 0.5 },
                  { label: '7 折', ratio: 0.7 },
                  { label: '8 折', ratio: 0.8 },
                  { label: '恢复原价', ratio: null },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => applyDiscount(btn.ratio)}
                    className="px-2.5 py-1 rounded-md border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-secondary)] hover:border-[var(--xq-accent)] hover:text-[var(--xq-text-primary)] transition-colors cursor-pointer"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
              {draftPriceCents && !Number.isNaN(draftPriceCents) && (
                <span className="font-mono-num text-[var(--xq-text-muted)]">
                  {draftOrigCents && !Number.isNaN(draftOrigCents) && draftOrigCents > draftPriceCents
                    ? `${((draftPriceCents / draftOrigCents) * 10).toFixed(1)} 折`
                    : '原价'}
                  {draftDays && draftDays > 0
                    ? ` · 约 ¥${(draftPriceCents / 100 / draftDays).toFixed(2)}/天`
                    : ''}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">角标文案（可选）</span>
                <input
                  type="text"
                  value={draft.badge}
                  onChange={(e) => setDraft({ ...draft, badge: e.target.value })}
                  placeholder="如 5折主推 · 含自动下棋"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">关联权益档位</span>
                <select
                  value={draft.planCode}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      planCode: e.target.value === 'member_yearly' ? 'member_yearly' : 'member',
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]"
                >
                  <option value="member">member（Pro 基础：5000局/5设备）</option>
                  <option value="member_yearly">member_yearly（Pro+：含连线自动下棋）</option>
                </select>
              </label>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[var(--xq-text-secondary)]">
                  <span>有效天数</span>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      className="accent-[var(--xq-accent-bg)]"
                      checked={draft.isLifetime}
                      onChange={(e) => setDraft({ ...draft, isLifetime: e.target.checked })}
                    />
                    <span>永久终身</span>
                  </label>
                </div>
                <input
                  type="number"
                  min="1"
                  max="36500"
                  disabled={draft.isLifetime}
                  value={draft.isLifetime ? '' : draft.durationDaysStr}
                  onChange={(e) => setDraft({ ...draft, durationDaysStr: e.target.value })}
                  placeholder={draft.isLifetime ? '永久有效' : '如 366'}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)] font-mono-num disabled:opacity-50"
                />
              </div>

              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">排序权重（越小越靠前）</span>
                <input
                  type="number"
                  value={draft.sortOrderStr}
                  onChange={(e) => setDraft({ ...draft, sortOrderStr: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)] font-mono-num"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-[var(--xq-text-secondary)]">套餐说明文案</span>
              <input
                type="text"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="展示在用户端套餐卡片底部"
                className="w-full px-3 py-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] text-[var(--xq-text-primary)]"
              />
            </label>

            <div className="flex items-center gap-5 text-xs text-[var(--xq-text-primary)]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-[var(--xq-accent-bg)]"
                  checked={draft.recommended}
                  onChange={(e) => setDraft({ ...draft, recommended: e.target.checked })}
                />
                <span>设为默认推荐（高亮选中）</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-[var(--xq-accent-bg)]"
                  checked={draft.active}
                  onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
                />
                <span>上架销售</span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--xq-border)]">
              <button
                type="button"
                disabled={saving}
                onClick={() => setDraft(null)}
                className="px-4 py-2 rounded-lg border border-[var(--xq-border)] text-xs text-[var(--xq-text-secondary)] hover:text-[var(--xq-text-primary)] cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
              >
                {saving ? '保存中…' : '保存并立即生效'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
