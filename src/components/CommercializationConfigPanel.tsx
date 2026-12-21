import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  Edit3,
  Handshake,
  Layers,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  TicketPercent,
  X,
} from 'lucide-react';
import {
  createCommercializationApi,
  type AdminAffiliateCommissionDto,
  type AdminAffiliatePartnerDto,
  type AdminBillingCouponDto,
  type AdminPlanDto,
  type ExpiryReminderRunStats,
} from '../services/commercializationApi';

export interface CommercializationConfigPanelProps {
  apiBase?: string;
  token?: string | null;
  onNotify?: (message: string, kind?: 'success' | 'error') => void;
}

type SubTab = 'plans' | 'coupons' | 'affiliates' | 'reminders';

const INPUT_CLS =
  'w-full rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-2 text-xs text-[var(--xq-text-primary)] placeholder:text-[var(--xq-text-muted)] focus:border-[var(--xq-accent)] focus:outline-none transition-colors';

const PRIMARY_BTN_CLS =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--xq-accent-bg)] px-4 py-2 text-xs font-semibold text-[var(--xq-accent-fg)] hover:brightness-110 transition-all disabled:opacity-50 cursor-pointer';

const SECONDARY_BTN_CLS =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--xq-text-secondary)] hover:border-[var(--xq-border-strong)] hover:text-[var(--xq-text-primary)] transition-colors disabled:opacity-50 cursor-pointer';

function centsToYuan(cents: number): string {
  return `¥${(cents / 100).toFixed(2)}`;
}

function commissionStatusBadge(status: string): { label: string; cls: string } {
  switch (status) {
    case 'settled':
    case 'paid':
      return {
        label: '已结算',
        cls: 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]',
      };
    case 'pending':
      return {
        label: '待结算',
        cls: 'border-[var(--xq-amber)]/35 bg-[var(--xq-amber-soft)] text-[var(--xq-amber)]',
      };
    case 'void':
    case 'refunded':
    case 'cancelled':
      return {
        label: '已作废',
        cls: 'border-[var(--xq-crimson)]/35 bg-[var(--xq-crimson-soft)] text-[var(--xq-crimson)]',
      };
    default:
      return {
        label: status,
        cls: 'border-[var(--xq-border)] bg-[var(--xq-bg-subtle)] text-[var(--xq-text-muted)]',
      };
  }
}

export const CommercializationConfigPanel: React.FC<CommercializationConfigPanelProps> = ({
  apiBase,
  token,
  onNotify,
}) => {
  const api = useMemo(() => createCommercializationApi({ apiBase, token }), [apiBase, token]);
  const [tab, setTab] = useState<SubTab>('plans');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Plans state
  const [plans, setPlans] = useState<AdminPlanDto[]>([]);
  const [editingPlan, setEditingPlan] = useState<AdminPlanDto | null>(null);

  // Coupons state
  const [coupons, setCoupons] = useState<AdminBillingCouponDto[]>([]);
  const [couponCode, setCouponCode] = useState('');
  const [couponDesc, setCouponDesc] = useState('');
  const [couponType, setCouponType] = useState<'fixed_cents' | 'percent_off'>('fixed_cents');
  const [couponValue, setCouponValue] = useState(500);
  const [couponMinCents, setCouponMinCents] = useState(0);
  const [couponMaxUses, setCouponMaxUses] = useState('');
  const [couponPerUser, setCouponPerUser] = useState(1);
  const [couponTag, setCouponTag] = useState('');

  // Affiliates state
  const [affiliates, setAffiliates] = useState<AdminAffiliatePartnerDto[]>([]);
  const [commissions, setCommissions] = useState<AdminAffiliateCommissionDto[]>([]);
  const [affCode, setAffCode] = useState('');
  const [affName, setAffName] = useState('');
  const [affChannel, setAffChannel] = useState('');
  const [affCoupon, setAffCoupon] = useState('');
  const [affBps, setAffBps] = useState(2000);
  const [affNotes, setAffNotes] = useState('');

  // Expiry reminder state
  const [reminderStats, setReminderStats] = useState<ExpiryReminderRunStats | null>(null);

  const notify = (msg: string, kind: 'success' | 'error' = 'success') => {
    if (kind === 'error') {
      setErrorMsg(msg);
      setStatusMsg(null);
    } else {
      setStatusMsg(msg);
      setErrorMsg(null);
    }
    onNotify?.(msg, kind);
  };

  const loadCurrentTab = async (target: SubTab = tab) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (target === 'plans') {
        const list = await api.listPlans();
        setPlans(list);
      } else if (target === 'coupons') {
        setCoupons(await api.listCoupons());
      } else if (target === 'affiliates') {
        const [a, c] = await Promise.all([api.listAffiliates(), api.listAffiliateCommissions()]);
        setAffiliates(a);
        setCommissions(c);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCurrentTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    if (
      !window.confirm(
        `确认保存档位「${editingPlan.code}」的配额修改？保存后将实时同步到桌面端权益目录。`,
      )
    ) {
      return;
    }
    setLoading(true);
    try {
      await api.updatePlan(editingPlan.code, {
        name: editingPlan.name,
        active: editingPlan.code === 'free' ? true : editingPlan.active,
        features: editingPlan.features,
      });
      setEditingPlan(null);
      await loadCurrentTab('plans');
      notify(`档位 ${editingPlan.code} 已更新`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.createCoupon({
        code: couponCode.trim().toUpperCase(),
        description: couponDesc.trim(),
        discountType: couponType,
        discountValue: Number(couponValue),
        minAmountCents: Number(couponMinCents),
        skuCodes: [],
        maxUses: couponMaxUses.trim() ? Number(couponMaxUses) : null,
        perUserLimit: Number(couponPerUser),
        campaignTag: couponTag.trim(),
      });
      setCouponCode('');
      setCouponDesc('');
      setCouponTag('');
      await loadCurrentTab('coupons');
      notify('优惠码创建成功');
    } catch (err) {
      notify(err instanceof Error ? err.message : '创建优惠码失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleUpsertAffiliate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.upsertAffiliate({
        code: affCode.trim().toUpperCase(),
        partnerName: affName.trim(),
        downloadChannelCode: affChannel.trim() || null,
        couponCode: affCoupon.trim().toUpperCase() || null,
        commissionBps: Number(affBps),
        enabled: true,
        notes: affNotes.trim() || null,
      });
      setAffCode('');
      setAffName('');
      setAffChannel('');
      setAffCoupon('');
      setAffNotes('');
      await loadCurrentTab('affiliates');
      notify('分销合作方已保存');
    } catch (err) {
      notify(err instanceof Error ? err.message : '保存合作方失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleRunReminders = async () => {
    if (!window.confirm('确认立即执行一次温和到期站内信扫描？（同一提醒周期具备幂等去重，不会重复打扰）')) {
      return;
    }
    setLoading(true);
    try {
      const stats = await api.runExpiryReminders();
      setReminderStats(stats);
      notify(`扫描完成：检查 ${stats.scannedUsers} 位临期用户，新发送 ${stats.sentMessages} 条站内信`);
    } catch (err) {
      notify(err instanceof Error ? err.message : '执行失败', 'error');
    } finally {
      setLoading(false);
    }
  };

  const affiliateTotals = useMemo(() => {
    return affiliates.reduce(
      (acc, a) => ({
        orders: acc.orders + (a.totalOrders || 0),
        pendingCents: acc.pendingCents + (a.pendingCommissionCents || 0),
        settledCents: acc.settledCents + (a.settledCommissionCents || 0),
      }),
      { orders: 0, pendingCents: 0, settledCents: 0 },
    );
  }, [affiliates]);

  const subTabs: { key: SubTab; label: string; icon: typeof Layers }[] = [
    { key: 'plans', label: '套餐档位配额', icon: Layers },
    { key: 'coupons', label: '优惠码管理', icon: TicketPercent },
    { key: 'affiliates', label: '主播 CPS 分销', icon: Handshake },
    { key: 'reminders', label: '温和到期提醒', icon: BellRing },
  ];

  return (
    <div className="space-y-5">
      {/* 顶部标题与分段切换 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--xq-text-primary)] flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-[var(--xq-accent)]" />
            <span>档位与推广配置</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--xq-text-muted)]">
            管理会员权益配额、优惠码核销、主播 CPS 分销结算与会员临期提醒
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-1 text-xs">
            {subTabs.map(({ key, label, icon: Icon }) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[var(--xq-accent-bg)] text-[var(--xq-accent-fg)] font-semibold'
                      : 'text-[var(--xq-text-secondary)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadCurrentTab(tab)}
            className={SECONDARY_BTN_CLS}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{loading ? '同步中…' : '刷新'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] px-3.5 py-2.5 text-xs text-[var(--xq-jade)]">
          <span>{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="关闭提示"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--xq-crimson)]/35 bg-[var(--xq-crimson-soft)] px-3.5 py-2.5 text-xs text-[var(--xq-crimson)]">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="关闭错误提示"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 1. 套餐档位配额 */}
      {tab === 'plans' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                  <th className="px-4 py-3 font-medium">档位编码</th>
                  <th className="px-4 py-3 font-medium">显示名称</th>
                  <th className="px-4 py-3 font-medium">云棋谱上限</th>
                  <th className="px-4 py-3 font-medium">设备数</th>
                  <th className="px-4 py-3 font-medium">AI 识谱 / 日</th>
                  <th className="px-4 py-3 font-medium">AI 教练 / 日</th>
                  <th className="px-4 py-3 font-medium">高级能力</th>
                  <th className="px-4 py-3 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--xq-border)]">
                {plans.map((p) => {
                  const isEditing = editingPlan?.code === p.code;
                  return (
                    <tr
                      key={p.code}
                      className={`transition-colors ${
                        isEditing
                          ? 'bg-[var(--xq-accent-soft)]'
                          : 'hover:bg-[var(--xq-bg-elevated)]/50'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <span className="font-mono-num rounded bg-[var(--xq-bg-elevated)] px-2 py-0.5 font-semibold text-[var(--xq-text-primary)]">
                          {p.code}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-[var(--xq-text-primary)]">{p.name}</td>
                      <td className="px-4 py-3 font-mono-num text-[var(--xq-text-primary)]">
                        {p.features.maxSyncedGames.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-[var(--xq-text-primary)]">
                        {p.features.maxDevices}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-[var(--xq-text-primary)]">
                        {p.features.visionDaily}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-[var(--xq-text-primary)]">
                        {p.features.aiCoachDaily}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                              p.features.linkAutoPlay
                                ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                                : 'border-[var(--xq-border)] bg-[var(--xq-bg-subtle)] text-[var(--xq-text-muted)]'
                            }`}
                          >
                            {p.features.linkAutoPlay && <Check className="h-3 w-3" />}
                            自动下棋
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                              p.features.liveBroadcast
                                ? 'border-[var(--xq-celadon)]/35 bg-[var(--xq-celadon-soft)] text-[var(--xq-celadon)]'
                                : 'border-[var(--xq-border)] bg-[var(--xq-bg-subtle)] text-[var(--xq-text-muted)]'
                            }`}
                          >
                            {p.features.liveBroadcast && <Check className="h-3 w-3" />}
                            数字人直播
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setEditingPlan(structuredClone(p))}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--xq-border)] px-2.5 py-1 text-xs font-medium text-[var(--xq-accent)] hover:border-[var(--xq-accent)] hover:bg-[var(--xq-accent-soft)] transition-colors cursor-pointer"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>编辑配额</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {plans.length === 0 && !loading && (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-[var(--xq-text-muted)]">
                      暂无档位配置数据
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {editingPlan && (
            <form
              onSubmit={handleSavePlan}
              className="space-y-4 rounded-xl border border-[var(--xq-accent)]/45 bg-[var(--xq-bg-surface)] p-5 text-xs"
            >
              <div className="flex items-center justify-between border-b border-[var(--xq-border)] pb-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--xq-text-primary)]">
                    编辑档位配额
                  </span>
                  <code className="font-mono-num rounded bg-[var(--xq-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--xq-accent)]">
                    {editingPlan.code}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingPlan(null)}
                  className="rounded-lg p-1 text-[var(--xq-text-muted)] hover:bg-[var(--xq-bg-elevated)] hover:text-[var(--xq-text-primary)] cursor-pointer"
                  aria-label="关闭编辑"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3.5 md:grid-cols-4">
                <label className="space-y-1.5">
                  <span className="text-[var(--xq-text-secondary)]">显示名称</span>
                  <input
                    className={INPUT_CLS}
                    value={editingPlan.name}
                    onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[var(--xq-text-secondary)]">云棋谱上限</span>
                  <input
                    type="number"
                    min={1}
                    className={`${INPUT_CLS} font-mono-num`}
                    value={editingPlan.features.maxSyncedGames}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, maxSyncedGames: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[var(--xq-text-secondary)]">最大设备数</span>
                  <input
                    type="number"
                    min={1}
                    className={`${INPUT_CLS} font-mono-num`}
                    value={editingPlan.features.maxDevices}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, maxDevices: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[var(--xq-text-secondary)]">快照保留天数</span>
                  <input
                    type="number"
                    min={1}
                    className={`${INPUT_CLS} font-mono-num`}
                    value={editingPlan.features.snapshotDays}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, snapshotDays: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[var(--xq-text-secondary)]">AI 识谱 / 日</span>
                  <input
                    type="number"
                    min={0}
                    className={`${INPUT_CLS} font-mono-num`}
                    value={editingPlan.features.visionDaily}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, visionDaily: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-[var(--xq-text-secondary)]">AI 教练 / 日</span>
                  <input
                    type="number"
                    min={0}
                    className={`${INPUT_CLS} font-mono-num`}
                    value={editingPlan.features.aiCoachDaily}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, aiCoachDaily: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-2 self-end cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-[var(--xq-accent-bg)]"
                    checked={editingPlan.features.linkAutoPlay}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, linkAutoPlay: e.target.checked },
                      })
                    }
                  />
                  <span className="text-[var(--xq-text-primary)]">允许连线自动下棋</span>
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-[var(--xq-border)] bg-[var(--xq-bg-canvas)] px-3 py-2 self-end cursor-pointer">
                  <input
                    type="checkbox"
                    className="accent-[var(--xq-accent-bg)]"
                    checked={editingPlan.features.liveBroadcast}
                    onChange={(e) =>
                      setEditingPlan({
                        ...editingPlan,
                        features: { ...editingPlan.features, liveBroadcast: e.target.checked },
                      })
                    }
                  />
                  <span className="text-[var(--xq-text-primary)]">允许数字人直播</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[var(--xq-border)] pt-3">
                <button
                  type="button"
                  onClick={() => setEditingPlan(null)}
                  className={SECONDARY_BTN_CLS}
                >
                  取消
                </button>
                <button type="submit" disabled={loading} className={PRIMARY_BTN_CLS}>
                  {loading ? '保存中…' : '保存档位配置'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 2. 优惠码管理 */}
      {tab === 'coupons' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateCoupon}
            className="space-y-4 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 text-xs"
          >
            <div className="flex items-center justify-between border-b border-[var(--xq-border)] pb-2.5">
              <span className="text-sm font-semibold text-[var(--xq-text-primary)]">新建优惠码</span>
              <span className="text-[11px] text-[var(--xq-text-muted)]">
                支持立减金额（分）或折扣百分比
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">优惠码 *</span>
                <input
                  required
                  placeholder="如 QIPU2026"
                  className={`${INPUT_CLS} font-mono-num uppercase`}
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">说明文案</span>
                <input
                  placeholder="如 棋友专享立减 ¥5"
                  className={INPUT_CLS}
                  value={couponDesc}
                  onChange={(e) => setCouponDesc(e.target.value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">优惠类型</span>
                <select
                  className={INPUT_CLS}
                  value={couponType}
                  onChange={(e) => setCouponType(e.target.value as 'fixed_cents' | 'percent_off')}
                >
                  <option value="fixed_cents">直减金额（分）</option>
                  <option value="percent_off">折扣百分比（1-99）</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">
                  {couponType === 'fixed_cents' ? '立减金额（分）*' : '折扣比例（1-99%）*'}
                </span>
                <input
                  type="number"
                  min={1}
                  required
                  className={`${INPUT_CLS} font-mono-num`}
                  value={couponValue}
                  onChange={(e) => setCouponValue(Number(e.target.value))}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">使用门槛（分，0 不限）</span>
                <input
                  type="number"
                  min={0}
                  className={`${INPUT_CLS} font-mono-num`}
                  value={couponMinCents}
                  onChange={(e) => setCouponMinCents(Number(e.target.value))}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">总限量（留空不限）</span>
                <input
                  type="number"
                  min={1}
                  placeholder="不限"
                  className={`${INPUT_CLS} font-mono-num`}
                  value={couponMaxUses}
                  onChange={(e) => setCouponMaxUses(e.target.value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">单用户限领次数</span>
                <input
                  type="number"
                  min={1}
                  className={`${INPUT_CLS} font-mono-num`}
                  value={couponPerUser}
                  onChange={(e) => setCouponPerUser(Number(e.target.value))}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">活动标签（可选）</span>
                <input
                  placeholder="如 2026_spring"
                  className={INPUT_CLS}
                  value={couponTag}
                  onChange={(e) => setCouponTag(e.target.value)}
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={loading} className={PRIMARY_BTN_CLS}>
                <Plus className="h-3.5 w-3.5" />
                <span>新建优惠码</span>
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                  <th className="px-4 py-3 font-medium">优惠码</th>
                  <th className="px-4 py-3 font-medium">优惠规则</th>
                  <th className="px-4 py-3 font-medium">已核销 / 限量</th>
                  <th className="px-4 py-3 font-medium">活动标签</th>
                  <th className="px-4 py-3 font-medium">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--xq-border)]">
                {coupons.map((c) => (
                  <tr key={c.id} className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors">
                    <td className="px-4 py-3">
                      <span className="font-mono-num rounded bg-[var(--xq-bg-elevated)] px-2 py-0.5 font-semibold text-[var(--xq-text-primary)]">
                        {c.code}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--xq-text-primary)]">
                      <span className="font-semibold text-[var(--xq-accent)]">
                        {c.discountType === 'fixed_cents'
                          ? `立减 ${centsToYuan(c.discountValue)}`
                          : `减 ${c.discountValue}%`}
                      </span>
                      {c.minAmountCents > 0 && (
                        <span className="ml-1 text-[var(--xq-text-muted)]">
                          （满 {centsToYuan(c.minAmountCents)}）
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono-num text-[var(--xq-text-primary)]">
                      {c.usedCount} / {c.maxUses ?? '不限'}
                    </td>
                    <td className="px-4 py-3 text-[var(--xq-text-secondary)]">
                      {c.campaignTag || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          c.active
                            ? 'border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] text-[var(--xq-jade)]'
                            : 'border-[var(--xq-border)] bg-[var(--xq-bg-subtle)] text-[var(--xq-text-muted)]'
                        }`}
                      >
                        {c.active ? '启用' : '停用'}
                      </span>
                    </td>
                  </tr>
                ))}
                {coupons.length === 0 && !loading && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[var(--xq-text-muted)]">
                      暂无优惠码记录
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. 主播 CPS 分销 */}
      {tab === 'affiliates' && (
        <div className="space-y-4">
          {/* 分销汇总 KPI 条 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
              <div className="text-[12px] text-[var(--xq-text-muted)]">分销合作方 / 有效订单</div>
              <div className="mt-1.5 flex items-baseline gap-2 font-mono-num">
                <span className="text-2xl font-semibold text-[var(--xq-text-primary)]">
                  {affiliates.length}
                </span>
                <span className="text-xs text-[var(--xq-text-muted)]">
                  位 · 共 {affiliateTotals.orders.toLocaleString()} 单
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
              <div className="text-[12px] text-[var(--xq-text-muted)]">待结算佣金</div>
              <div className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--xq-amber)]">
                {centsToYuan(affiliateTotals.pendingCents)}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4">
              <div className="text-[12px] text-[var(--xq-text-muted)]">累计已结算佣金</div>
              <div className="mt-1.5 font-mono-num text-2xl font-semibold text-[var(--xq-jade)]">
                {centsToYuan(affiliateTotals.settledCents)}
              </div>
            </div>
          </div>

          <form
            onSubmit={handleUpsertAffiliate}
            className="space-y-4 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-4 sm:p-5 text-xs"
          >
            <div className="flex items-center justify-between border-b border-[var(--xq-border)] pb-2.5">
              <span className="text-sm font-semibold text-[var(--xq-text-primary)]">
                新增 / 更新分销合作方
              </span>
              <span className="text-[11px] text-[var(--xq-text-muted)]">
                支持绑定下载渠道码或专属优惠码自动归因
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">合作方编码 *</span>
                <input
                  required
                  placeholder="如 KOL_WANG"
                  className={`${INPUT_CLS} font-mono-num uppercase`}
                  value={affCode}
                  onChange={(e) => setAffCode(e.target.value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">主播 / 渠道名称 *</span>
                <input
                  required
                  placeholder="如 王老师象棋直播间"
                  className={INPUT_CLS}
                  value={affName}
                  onChange={(e) => setAffName(e.target.value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">
                  佣金万分比（当前 {(affBps / 100).toFixed(1)}%）
                </span>
                <input
                  type="number"
                  min={0}
                  max={5000}
                  placeholder="2000 = 20%"
                  className={`${INPUT_CLS} font-mono-num`}
                  value={affBps}
                  onChange={(e) => setAffBps(Number(e.target.value))}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">绑定下载渠道码（可选）</span>
                <input
                  placeholder="如 douyin_wang"
                  className={`${INPUT_CLS} font-mono-num`}
                  value={affChannel}
                  onChange={(e) => setAffChannel(e.target.value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">绑定专属优惠码（可选）</span>
                <input
                  placeholder="如 WANG2026"
                  className={`${INPUT_CLS} font-mono-num uppercase`}
                  value={affCoupon}
                  onChange={(e) => setAffCoupon(e.target.value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--xq-text-secondary)]">备注（可选）</span>
                <input
                  placeholder="结算周期或联系方式"
                  className={INPUT_CLS}
                  value={affNotes}
                  onChange={(e) => setAffNotes(e.target.value)}
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={loading} className={PRIMARY_BTN_CLS}>
                <Plus className="h-3.5 w-3.5" />
                <span>保存分销合作方</span>
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                  <th className="px-4 py-3 font-medium">合作方编码</th>
                  <th className="px-4 py-3 font-medium">主播 / 渠道名称</th>
                  <th className="px-4 py-3 font-medium">绑定优惠码 / 渠道码</th>
                  <th className="px-4 py-3 font-medium">佣金比例</th>
                  <th className="px-4 py-3 font-medium">有效单数</th>
                  <th className="px-4 py-3 font-medium">待结算 / 已结算</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--xq-border)]">
                {affiliates.map((a) => (
                  <tr key={a.code} className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors">
                    <td className="px-4 py-3">
                      <span className="font-mono-num rounded bg-[var(--xq-bg-elevated)] px-2 py-0.5 font-semibold text-[var(--xq-text-primary)]">
                        {a.code}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--xq-text-primary)]">
                      {a.partnerName}
                    </td>
                    <td className="px-4 py-3 font-mono-num text-[var(--xq-text-secondary)]">
                      {a.couponCode || '—'} / {a.downloadChannelCode || '—'}
                    </td>
                    <td className="px-4 py-3 font-mono-num font-semibold text-[var(--xq-accent)]">
                      {(a.commissionBps / 100).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 font-mono-num text-[var(--xq-text-primary)]">
                      {a.totalOrders}
                    </td>
                    <td className="px-4 py-3 font-mono-num">
                      <span className="font-medium text-[var(--xq-amber)]">
                        {centsToYuan(a.pendingCommissionCents)}
                      </span>
                      <span className="mx-1 text-[var(--xq-text-muted)]">/</span>
                      <span className="font-medium text-[var(--xq-jade)]">
                        {centsToYuan(a.settledCommissionCents)}
                      </span>
                    </td>
                  </tr>
                ))}
                {affiliates.length === 0 && !loading && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[var(--xq-text-muted)]">
                      暂无分销合作方，可在上方表单添加首位推广主播
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {commissions.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)]">
              <div className="border-b border-[var(--xq-border)] px-4 py-3 text-xs font-semibold text-[var(--xq-text-primary)]">
                最近分销佣金明细（前 30 条）
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--xq-border)] bg-[var(--xq-bg-elevated)]/60 text-[var(--xq-text-muted)]">
                    <th className="px-4 py-2.5 font-medium">合作方</th>
                    <th className="px-4 py-2.5 font-medium">订单金额</th>
                    <th className="px-4 py-2.5 font-medium">归因佣金</th>
                    <th className="px-4 py-2.5 font-medium">状态</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--xq-border)]">
                  {commissions.slice(0, 30).map((cm) => {
                    const badge = commissionStatusBadge(cm.status);
                    return (
                      <tr
                        key={cm.id}
                        className="hover:bg-[var(--xq-bg-elevated)]/50 transition-colors"
                      >
                        <td className="px-4 py-2.5 font-mono-num font-medium text-[var(--xq-text-primary)]">
                          {cm.partnerCode}
                        </td>
                        <td className="px-4 py-2.5 font-mono-num text-[var(--xq-text-secondary)]">
                          {centsToYuan(cm.orderAmountCents)}
                        </td>
                        <td className="px-4 py-2.5 font-mono-num font-semibold text-[var(--xq-accent)]">
                          {centsToYuan(cm.commissionCents)}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. 温和到期提醒 */}
      {tab === 'reminders' && (
        <div className="space-y-4 rounded-xl border border-[var(--xq-border)] bg-[var(--xq-bg-surface)] p-5 text-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--xq-accent-soft)] text-[var(--xq-accent)]">
              <BellRing className="h-4 w-4" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[var(--xq-text-primary)]">
                会员到期温和站内信扫描
              </h3>
              <p className="leading-relaxed text-[var(--xq-text-secondary)]">
                扫描 7 天内即将到期的试用与付费会员（自动跳过终身版），按「试用剩 2 天 / 会员剩 7、3、1 天」发送无弹窗温和站内信，内置幂等去重，可随时手动触发或接入每日 Cron。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleRunReminders()}
              className={PRIMARY_BTN_CLS}
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>{loading ? '扫描中…' : '立即扫描并发送到期提醒'}</span>
            </button>

            {reminderStats && (
              <div className="rounded-lg border border-[var(--xq-jade)]/35 bg-[var(--xq-jade-soft)] px-3 py-1.5 text-xs font-medium text-[var(--xq-jade)]">
                最近执行：扫描 {reminderStats.scannedUsers} 人，新发送 {reminderStats.sentMessages} 条提醒
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
